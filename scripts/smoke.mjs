#!/usr/bin/env node
const workerUrl = (process.argv[2] || process.env.WORKER_URL || "").replace(/\/$/, "");
const pagesUrl = (process.argv[3] || process.env.PAGES_URL || "").replace(/\/$/, "");
if (!workerUrl) {
  console.error("Usage: node scripts/smoke.mjs <worker-url> [pages-url]");
  process.exit(1);
}
async function check(label, url, fn, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${label} failed: HTTP ${res.status} (${url})`);
  await fn(res);
  console.log(`PASS ${label}`);
}
await check("healthz", `${workerUrl}/healthz`, async (r) => {
  if (!(await r.json()).ok) throw new Error("ok !== true");
});
await check("share HTML OG", `${workerUrl}/s/starter`, async (r) => {
  const html = await r.text();
  if (!html.includes('property="og:image"') || !html.includes('rel="mcp"')) throw new Error("missing OG or MCP link");
});
await check("OG 1200x630 PNG", `${workerUrl}/og/starter.png`, async (r) => {
  if (!(r.headers.get("content-type") || "").includes("image/png")) throw new Error("not image/png");
  const buf = Buffer.from(await r.arrayBuffer());
  const isPng = buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf.readUInt32BE(16) === 1200 && buf.readUInt32BE(20) === 630;
  if (!isPng) throw new Error("invalid PNG or wrong dimensions");
});
await check("llms.txt", `${workerUrl}/llms.txt`, async (r) => {
  if (!(await r.text()).includes("MCP Tools")) throw new Error("missing MCP Tools section");
});
await check("MCP tools/list", `${workerUrl}/mcp`, async (r) => {
  const j = await r.json();
  if (!Array.isArray(j?.result?.tools) || j.result.tools.length < 5) throw new Error("missing tools");
}, {
  method: "POST",
  headers: { "content-type": "application/json", "x-atelier-actor": "agent" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
});
if (pagesUrl) {
  await check("GitHub Pages", pagesUrl, async (r) => {
    if (!(await r.text()).includes("<!doctype html>")) throw new Error("bad HTML");
  });
}
console.log("All smoke tests passed.");
