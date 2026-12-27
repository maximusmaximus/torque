import { APP_META, THEMES, PERSPECTIVES, PRESETS, createEngineState, stepEnginePhysics, selectCaptionCue, synthesizePcmWav, validateRig, encodeSharePayload } from "../core/torque.js";

export function buildTools() {
  return [
    { name: "torque_info", description: "Return Torque metadata, endpoints, and procedural engine synth capabilities.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
    { name: "torque_list_presets", description: "List starter engine rigs, visual themes, and microphone perspectives.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
    { name: "torque_step_physics", description: "Advance the firing-order engine RPM, gear, and g-meter physics solver.", inputSchema: { type: "object", properties: { rig: { type: "object" }, ticks: { type: "integer", minimum: 1, maximum: 300 }, throttle: { type: "number" } }, additionalProperties: false } },
    { name: "torque_caption_cue", description: "Resolve the active beat/RPM/shift-locked kinetic caption cue for a rig.", inputSchema: { type: "object", properties: { rig: { type: "object" }, rpm: { type: "number" }, gear: { type: "integer" } }, additionalProperties: false } },
    { name: "torque_generate_wav_meta", description: "Synthesize a sample-free 48 kHz PCM WAV buffer and return duration, byte size, and RMS telemetry.", inputSchema: { type: "object", properties: { rig: { type: "object" }, durationSec: { type: "number", minimum: 0.2, maximum: 4.0 } }, additionalProperties: false } },
    { name: "torque_validate_rig", description: "Validate a .torque.json rig and caption reel bundle.", inputSchema: { type: "object", required: ["rig"], properties: { rig: { type: "object" } }, additionalProperties: false } },
    { name: "torque_create_draft", description: "Encode a validated rig into a remixable share URL + 1200x630 OG card (actor_kind=agent).", inputSchema: { type: "object", required: ["rig"], properties: { rig: { type: "object" } }, additionalProperties: false } },
    { name: "torque_export_spec", description: "Export a starter .torque.json rig bundle.", inputSchema: { type: "object", properties: { presetId: { type: "string" } }, additionalProperties: false } },
  ];
}

export async function handleMcpRpc(body, { baseUrl = "https://torque.maxinfeld-artshow.workers.dev" } = {}) {
  const id = body?.id ?? null;
  const method = body?.method;
  const params = body?.params || {};
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

  if (method === "initialize") return ok({ protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: { name: "torque", version: APP_META.schemaVersion } });
  if (method === "notifications/initialized") return ok({});
  if (method === "tools/list") return ok({ tools: buildTools() });
  if (method === "tools/call") {
    const args = params.arguments || {};
    const wrap = (payload) => ok({ content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: payload });
    if (params.name === "torque_info") return wrap({ ...APP_META, mcpUrl: `${baseUrl}/mcp`, llmsUrl: `${baseUrl}/llms.txt`, actorKind: "agent" });
    if (params.name === "torque_list_presets") return wrap({ presets: PRESETS, themes: Object.keys(THEMES), perspectives: Object.keys(PERSPECTIVES) });
    if (params.name === "torque_step_physics") {
      const rig = args.rig || PRESETS[0];
      const check = validateRig(rig);
      if (!check.valid) return err(-32602, check.errors.join("; "));
      const state = createEngineState(rig);
      const ticks = Math.max(1, Math.min(300, Number(args.ticks) || 40));
      for (let i = 0; i < ticks; i++) {
        stepEnginePhysics(state, 0.025, rig, args.throttle !== undefined ? { manual: true, throttle: args.throttle } : {});
      }
      return wrap({ rpm: Math.round(state.rpm), gear: state.gear, speed: state.speed, lonG: state.lonG, latG: state.latG, pulseCount: state.pulseCount, cue: selectCaptionCue(rig, state) });
    }
    if (params.name === "torque_caption_cue") {
      const rig = args.rig || PRESETS[0];
      const state = createEngineState(rig);
      if (args.rpm) state.rpm = Number(args.rpm);
      if (args.gear) state.shiftCount = Number(args.gear) - 1;
      return wrap(selectCaptionCue(rig, state));
    }
    if (params.name === "torque_generate_wav_meta") {
      const rig = args.rig || PRESETS[0];
      const wav = synthesizePcmWav(rig, args.durationSec ?? 1.0, 48000);
      return wrap({ byteLength: wav.bytes.byteLength, sampleRate: wav.sampleRate, durationSec: wav.durationSec, samples: wav.samples, rms: wav.rms });
    }
    if (params.name === "torque_validate_rig") return wrap(validateRig(args.rig));
    if (params.name === "torque_create_draft") {
      const check = validateRig(args.rig);
      if (!check.valid) return err(-32602, check.errors.join("; "));
      const token = encodeSharePayload(args.rig);
      return wrap({ actorKind: "agent", draftToken: token, shareUrl: `${baseUrl}/s/starter?d=${token}`, ogUrl: `${baseUrl}/og/starter.png?d=${token}` });
    }
    if (params.name === "torque_export_spec") {
      const preset = PRESETS.find((p) => p.id === args.presetId) || PRESETS[0];
      return wrap({ schemaVersion: APP_META.schemaVersion, actorKind: "agent", rig: preset });
    }
    return err(-32601, `Unknown tool: ${params.name}`);
  }
  return err(-32601, `Unsupported method: ${method}`);
}
