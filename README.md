# Torque

Playable sample-free procedural engine synth and depth-layered kinetic-reel poster studio. Built from the [`maximusmaximus/atelier`](https://github.com/maximusmaximus/atelier) specification (`research/2026-12-24-torque.md`).

- **Live Cloudflare Worker:** https://torque.maxinfeld-artshow.workers.dev
- **GitHub Pages Demo (local-first):** https://maximusmaximus.github.io/torque/
- **MCP Endpoint:** https://torque.maxinfeld-artshow.workers.dev/mcp
- **Discovery:** [`llms.txt`](./llms.txt) · `/.well-known/mcp.json` · [`server.json`](./server.json)

## Quick Start

```bash
npm ci
npm run dev
```

## Checks & Tests

```bash
npm run check       # hygiene + unit tests + vite build + bundle budget
npm run test:e2e    # Playwright mobile/tablet/desktop + axe WCAG 2.2 AA
npm run smoke https://torque.maxinfeld-artshow.workers.dev https://maximusmaximus.github.io/torque/
```

## Agent & MCP Usage

Remote Streamable HTTP MCP (`JSON-RPC 2.0`):

```json
{
  "mcpServers": {
    "torque": {
      "url": "https://torque.maxinfeld-artshow.workers.dev/mcp"
    }
  }
}
```

Offline stdio MCP:

```bash
npm run mcp:stdio
```

## Inspired by

Ideas only — no code, binaries, or audio assets copied:

- [Meenic/firing-order](https://github.com/Meenic/firing-order) (MIT — sample-free procedural mechanical audio synthesis ideas only)
- [aminulzisan/kinetic-reel-editor](https://github.com/aminulzisan/kinetic-reel-editor) (MIT — depth-layered kinetic typography reel ideas only)

## Privacy

Rigs, captions, and any uploaded cutout images stay locally in your browser (IndexedDB). Optional phone tilt-pedal sensors run ephemerally on-device. See `/privacy` and `/terms`.
