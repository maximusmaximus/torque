# Traceability Matrix — Torque

Brief: `maximusmaximus/atelier/research/2026-12-24-torque.md`

| Family | Status | Evidence |
| --- | --- | --- |
| NAME | Pass | Single-word lowercase name `torque`, Inspired by credited in `README.md` |
| UI | Pass | Responsive 390/820/1440 grid, >=44px controls, axe WCAG 2.2 AA dark + light tokens |
| INFO | Pass | Top-right `.info-btn` on all 5 modules, `Escape` closes popover, verified in E2E |
| DATA | Pass | IndexedDB autosave, `.torque.json` + `.txt` import/export, 48 kHz WAV bounce, Google hook |
| SHARE | Pass | `/s/<id>` HTML + OG meta + JSON/MD negotiation, deterministic 1200x630 `/og/<id>.png` |
| PAGES | Pass | `build:pages` static demo with banner linking to full Cloudflare Worker app |
| SENS | Pass | Opt-in tilt pedal + sliders/keyboard/Autopilot fallback; KV + DO `PairingRoom` |
| LOGO | Pass | Inline animated tachometer dial SVG with `prefers-reduced-motion: reduce` |
| PERF | Pass | Pure zero-dep core, bundle budget gate (<200 KB gz), DNT/GPC disclosed |
| CF | Pass | Workers + D1 (`torque-db`) + R2 (`torque-media`) + KV (`TORQUE_KV`) + DO (`PairingRoom`) |
| PRIV | Pass | `/privacy`, `/terms`, zero ad cookies, explicit non-fingerprinting `actor_kind` |
| TEST | Pass | Unit (`tests/unit/torque.test.mjs`), E2E+axe (`tests/e2e/app.spec.mjs`), `smoke.mjs` |
| HYG | Pass | `scripts/check-hygiene.mjs` + `secret-shield` pre-commit scan |
| MCP | Pass | Remote `/mcp` + offline `mcp:stdio` (8 tools), `llms.txt`, `server.json`, `glama.json`, `gemini-extension.json` |
| AGENT | Pass | Explicit `X-Atelier-Actor` / `/mcp` / `Accept` attribution, zero browser fingerprinting |
