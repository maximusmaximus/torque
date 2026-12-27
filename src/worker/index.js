import { classifyActor } from "../core/actor.js";
import { createCanvasBuffer, fillRect, fillCircle, hexToRgb, encodePng } from "../core/png.js";
import { APP_META, THEMES, PRESETS, createEngineState, stepEnginePhysics, decodeSharePayload, validateRig, createPairingCode, isPairingActive } from "../core/torque.js";
import { buildTools, handleMcpRpc } from "../mcp/server.js";
import { verifyGoogleIdToken, recordUsage } from "./auth.js";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, x-atelier-actor, x-agent-client, authorization",
};
const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export class PairingRoom {
  constructor(state) { this.state = state; }
  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const meta = (await this.state.storage.get("session")) || createPairingCode();
      if (!isPairingActive(meta)) return new Response("Pairing expired", { status: 410 });
      await this.state.storage.put("session", meta);
      const [client, server] = Object.values(new WebSocketPair());
      this.state.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (url.pathname.endsWith("/end") && request.method === "POST") {
      const meta = (await this.state.storage.get("session")) || {};
      meta.ended = true;
      await this.state.storage.put("session", meta);
      for (const ws of this.state.getWebSockets()) { try { ws.close(1000, "ended"); } catch {} }
      return new Response(JSON.stringify({ ok: true, ended: true }), { headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ active: isPairingActive(await this.state.storage.get("session")) }), { headers: { "content-type": "application/json" } });
  }
  async webSocketMessage(ws, message) {
    for (const peer of this.state.getWebSockets()) { if (peer !== ws) { try { peer.send(message); } catch {} } }
  }
  async webSocketClose() {}
}

export async function renderTorqueOgPng(rig) {
  const th = THEMES[rig.theme] || THEMES["kinetic-orange"];
  const bg = hexToRgb(th.bg);
  const stage = hexToRgb(th.stage);
  const fg = hexToRgb(th.fg);
  const accent = hexToRgb(th.accent);
  const alt = hexToRgb(th.alt);
  const sil = hexToRgb(th.silhouette);
  const buf = createCanvasBuffer(1200, 630, bg);
  // Left 68% depth stage
  fillRect(buf, 40, 40, 760, 550, stage, 1);
  // Background kinetic caption bars
  fillRect(buf, 110, 128, 620, 86, accent, 0.9);
  fillRect(buf, 190, 232, 460, 52, alt, 0.72);
  // Foreground geometric silhouette layering over text
  fillRect(buf, 150, 326, 540, 120, sil, 0.96);
  fillRect(buf, 240, 266, 300, 68, sil, 0.96);
  fillCircle(buf, 256, 446, 46, bg, 1);
  fillCircle(buf, 256, 446, 30, accent, 0.85);
  fillCircle(buf, 584, 446, 46, bg, 1);
  fillCircle(buf, 584, 446, 30, accent, 0.85);
  // Right 32% telemetry panel
  fillRect(buf, 832, 40, 328, 550, stage, 1);
  fillRect(buf, 868, 108, 236, 22, fg, 0.92);
  fillRect(buf, 868, 148, 180, 14, accent, 0.85);
  // Firing-order pulse bars
  const cyls = Math.min(8, Math.max(1, Number(rig.cylinders) || 5));
  for (let i = 0; i < cyls; i++) {
    const h = 36 + ((rig.firingOrder?.[i] || i + 1) * 14);
    fillRect(buf, 868 + i * 32, 340 - h, 22, h, i % 2 === 0 ? accent : alt, 0.92);
  }
  // Tachometer monogram bottom-right
  fillCircle(buf, 1068, 496, 48, accent, 0.25);
  fillCircle(buf, 1068, 496, 32, stage, 1);
  fillCircle(buf, 1068, 496, 8, fg, 0.96);
  return encodePng(buf);
}

function llmsTxt(baseUrl, env) {
  return [
    "# Torque",
    "",
    `Sample-free procedural engine AudioWorklet instrument and depth-layered kinetic-reel poster studio built from https://github.com/maximusmaximus/atelier (${APP_META.brief}).`,
    "",
    `- **Live App:** ${baseUrl}`,
    `- **GitHub Pages Demo:** ${env.PAGES_URL || "https://maximusmaximus.github.io/torque/"}`,
    `- **MCP Endpoint:** ${baseUrl}/mcp (Streamable HTTP, JSON-RPC 2.0)`,
    `- **Discovery:** ${baseUrl}/.well-known/mcp.json`,
    `- **OG Image:** ${baseUrl}/og/<id>.png (1200x630 PNG depth-layered telemetry card)`,
    "",
    "## MCP Tools",
    "",
    ...buildTools().map((t) => `- \`${t.name}\`: ${t.description}`),
    "",
  ].join("\n");
}

function legalHtml(kind) {
  const isPrivacy = kind === "privacy";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${isPrivacy ? "Privacy" : "Terms"} — Torque</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:72ch;margin:2rem auto;padding:0 1rem;background:#141210;color:#faf4ec}a{color:#ff6b2b}</style></head><body><main><h1>${isPrivacy ? "Privacy & Cookies" : "Terms of Use"} — Torque</h1>${isPrivacy ? `<p>Engine rigs, captions, and any uploaded cutouts stay locally in your browser (IndexedDB) unless you sign in with Google to sync to Cloudflare D1/R2 or publish a share link.</p><p>Essential session cookies only after sign-in; zero ad or tracking cookies.</p><p>Optional phone tilt-pedal sensors run ephemerally on-device. Explicit agent signals (<code>/mcp</code>, <code>X-Atelier-Actor: agent</code>, <code>Accept: text/markdown</code>) tag aggregate <code>actor_kind</code> counters only; human browsers are never fingerprinted.</p><p>Anonymous Web Vitals respect Do Not Track and Global Privacy Control.</p>` : `<p>You retain ownership of all rigs, synthesized WAV stems, and kinetic reels exported from Torque. Shared links are public and remixable. MIT license.</p>`}<p><a href="/">Back to Torque</a></p></main></body></html>`;
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const baseUrl = `${url.protocol}//${url.host}`;
  const actor = classifyActor(request, url);
  const headers = { ...CORS, "x-atelier-detected-actor": actor };

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (url.pathname === "/healthz") return new Response(JSON.stringify({ ok: true, app: "torque", actor, bindings: { db: Boolean(env.DB), r2: Boolean(env.MEDIA), kv: Boolean(env.KV), do: Boolean(env.PAIRING_ROOM) } }), { status: 200, headers: { ...headers, "content-type": "application/json" } });
  if (url.pathname === "/privacy") return new Response(legalHtml("privacy"), { status: 200, headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
  if (url.pathname === "/terms") return new Response(legalHtml("terms"), { status: 200, headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
  if (url.pathname === "/llms.txt") return new Response(llmsTxt(baseUrl, env), { status: 200, headers: { ...headers, "content-type": "text/markdown; charset=utf-8" } });
  if (url.pathname === "/.well-known/mcp.json") return new Response(JSON.stringify({ name: "torque", version: APP_META.schemaVersion, transport: "streamable-http", endpoint: `${baseUrl}/mcp`, tools: buildTools().map((t) => ({ name: t.name, description: t.description })) }, null, 2), { status: 200, headers: { ...headers, "content-type": "application/json" } });
  if (url.pathname === "/api/v1/auth/verify" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const out = await verifyGoogleIdToken(body.idToken, env.GOOGLE_CLIENT_ID);
    return new Response(JSON.stringify(out), { status: out.ok ? 200 : (out.configured ? 401 : 501), headers: { ...headers, "content-type": "application/json" } });
  }
  if (url.pathname === "/api/v1/stats") {
    let rows = [];
    if (env.DB) {
      try {
        const res = await env.DB.prepare("SELECT day, actor_kind, event, count FROM usage_counters ORDER BY day DESC LIMIT 50").all();
        rows = res.results || [];
      } catch {}
    }
    return new Response(JSON.stringify({ app: "torque", dbConfigured: Boolean(env.DB), rows }), { status: 200, headers: { ...headers, "content-type": "application/json" } });
  }
  if (url.pathname === "/mcp") {
    if (request.method === "GET") return new Response(JSON.stringify({ endpoint: `${baseUrl}/mcp`, tools: buildTools().map((t) => t.name) }), { status: 200, headers: { ...headers, "content-type": "application/json" } });
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers });
    await recordUsage(env, actor, "mcp_call");
    try {
      const result = await handleMcpRpc(await request.json(), { baseUrl });
      return new Response(JSON.stringify(result), { status: 200, headers: { ...headers, "content-type": "application/json" } });
    } catch (e) {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(e.message || e) } }), { status: 400, headers: { ...headers, "content-type": "application/json" } });
    }
  }
  if (url.pathname === "/api/v1/pairing" && request.method === "POST") {
    const s = createPairingCode();
    if (env.KV) { try { await env.KV.put(`pair:${s.code}`, JSON.stringify(s), { expirationTtl: 900 }); } catch {} }
    return new Response(JSON.stringify({ ...s, wsPath: `/ws/pair/${s.code}` }), { status: 200, headers: { ...headers, "content-type": "application/json" } });
  }
  if (url.pathname.startsWith("/ws/pair/") && env.PAIRING_ROOM) {
    const code = url.pathname.slice("/ws/pair/".length).toUpperCase();
    return env.PAIRING_ROOM.get(env.PAIRING_ROOM.idFromName(code)).fetch(request);
  }
  let rig = PRESETS[0];
  const encoded = url.searchParams.get("d");
  if (encoded) {
    try {
      const parsed = decodeSharePayload(encoded);
      if (validateRig(parsed).valid) rig = parsed;
    } catch {}
  }
  if (url.pathname.startsWith("/og/") && url.pathname.endsWith(".png")) {
    const png = await renderTorqueOgPng(rig);
    return new Response(png, { status: 200, headers: { ...headers, "content-type": "image/png", "cache-control": "public, max-age=300" } });
  }
  if (url.pathname.startsWith("/s/")) {
    const id = url.pathname.slice(3).replace(/\/$/, "") || "starter";
    const st = createEngineState(rig);
    for (let i = 0; i < 30; i++) stepEnginePhysics(st, 0.025, rig);
    const accept = (request.headers.get("accept") || "").toLowerCase();
    if (accept.includes("application/json") && !accept.includes("text/html")) {
      return new Response(JSON.stringify({ id, actor, rig, telemetry: { rpm: Math.round(st.rpm), gear: st.gear, speed: st.speed }, ogImage: `${baseUrl}/og/${id}.png` }), { status: 200, headers: { ...headers, "content-type": "application/json" } });
    }
    if (accept.includes("text/markdown")) {
      return new Response(`# ${rig.title}\n\n- Firing Order: ${rig.badge || rig.firingOrder.join("-")}\n- Redline: ${rig.redline} RPM · Perspective: ${rig.perspective}\n- OG: ${baseUrl}/og/${id}.png\n- MCP: ${baseUrl}/mcp\n`, { status: 200, headers: { ...headers, "content-type": "text/markdown; charset=utf-8" } });
    }
    const qs = encoded ? `?d=${encodeURIComponent(encoded)}` : "";
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${esc(rig.title)} — Torque</title><meta property="og:title" content="${esc(rig.title)} — Torque"/><meta property="og:description" content="Procedural engine synth (${esc(rig.badge || `${rig.cylinders} cyl`)}, ${rig.redline} RPM)"/><meta property="og:image" content="${esc(`${baseUrl}/og/${id}.png${qs}`)}"/><meta property="og:url" content="${esc(`${baseUrl}/s/${id}${qs}`)}"/><meta name="twitter:card" content="summary_large_image"/><link rel="mcp" href="/mcp"/><link rel="alternate" type="text/markdown" href="/llms.txt"/><style>body{font:16px/1.6 system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;background:#141210;color:#faf4ec}img{width:100%;height:auto;border-radius:12px}a.btn{display:inline-block;padding:.75rem 1.2rem;background:#ff6b2b;color:#141210;font-weight:700;text-decoration:none;border-radius:8px;min-height:44px;box-sizing:border-box}</style></head><body><main><h1>${esc(rig.title)}</h1><img src="${esc(`${baseUrl}/og/${id}.png${qs}`)}" width="1200" height="630" alt="${esc(rig.title)}"/><p>Config: <strong>${esc(rig.badge || `${rig.cylinders} cyl`)}</strong> · Redline: ${rig.redline} RPM</p><p><a class="btn" href="/${qs}">Remix in Torque</a></p><p><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/llms.txt">llms.txt</a></p></main></body></html>`, { status: 200, headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
  }
  if (url.pathname === "/") {
    const accept = (request.headers.get("accept") || "").toLowerCase();
    if (accept.includes("text/markdown")) return new Response(llmsTxt(baseUrl, env), { status: 200, headers: { ...headers, "content-type": "text/markdown; charset=utf-8" } });
    if (accept.includes("application/json") && !accept.includes("text/html")) return new Response(JSON.stringify({ ...APP_META, actor, mcpUrl: `${baseUrl}/mcp`, presets: PRESETS }), { status: 200, headers: { ...headers, "content-type": "application/json" } });
  }
  if (env.ASSETS) return env.ASSETS.fetch(request);
  return new Response("Not Found", { status: 404, headers });
}

export default { fetch(request, env) { return handleRequest(request, env); } };
