import test from "node:test";
import assert from "node:assert/strict";
import {
  PRESETS, createEngineState, stepEnginePhysics, selectCaptionCue,
  synthesizePcmWav, validateRig, encodeSharePayload, decodeSharePayload, exportSvgPoster,
} from "../../src/core/torque.js";

test("all starter rigs pass validateRig", () => {
  for (const r of PRESETS) assert.deepEqual(validateRig(r), { valid: true, errors: [] });
});

test("firing-order physics advances RPM, shifts gears, and emits combustion pulses", () => {
  const st = createEngineState(PRESETS[0]);
  let pulses = 0;
  for (let i = 0; i < 160; i++) {
    const ev = stepEnginePhysics(st, 0.025, PRESETS[0]);
    if (ev.fired) pulses += 1;
  }
  assert.ok(st.rpm > 1200 && st.rpm <= PRESETS[0].redline * 1.02);
  assert.ok(pulses > 10);
  const cue = selectCaptionCue(PRESETS[0], st);
  assert.ok(cue.word.length > 0 && cue.scale >= 0.88);
});

test("synthesizePcmWav produces a valid 48 kHz RIFF/WAVE PCM buffer", () => {
  const wav = synthesizePcmWav(PRESETS[1], 0.5, 48000);
  const magic = String.fromCharCode(...wav.bytes.slice(0, 4));
  const wave = String.fromCharCode(...wav.bytes.slice(8, 12));
  assert.equal(magic, "RIFF");
  assert.equal(wave, "WAVE");
  assert.equal(wav.bytes.byteLength, 44 + 24000 * 2);
  assert.ok(wav.rms > 0.05);
});

test("share payload round-trip and SVG poster generation", () => {
  const tok = encodeSharePayload(PRESETS[2]);
  assert.deepEqual(decodeSharePayload(tok), PRESETS[2]);
  const svg = exportSvgPoster(PRESETS[2]);
  assert.ok(svg.startsWith("<svg") && svg.includes("Boxer Four Drift"));
});
