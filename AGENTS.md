# Torque — Agent Instructions

- Pure firing-order engine physics, 48 kHz PCM WAV synthesis, caption cues, and SVG poster live in `src/core/torque.js` (zero dependencies; keep deterministic).
- Keep Cloudflare bindings (`DB`, `MEDIA`, `KV`, `PAIRING_ROOM`) explicitly declared inside both top-level and `env.production` in `wrangler.jsonc`.
- Never commit secrets, non-noreply emails, local paths, or device hostnames (`npm run check:hygiene`).
- Keep JS bundle gz under 200 KB (`npm run check:budget`).
- Run `npm run check && npm run test:e2e` before pushing.
- Every UI module must include a top-right `.info-btn` (`aria-expanded`, `Escape` dismissible).
- Serve `dist/` in-process inside `tests/e2e/app.spec.mjs` (never rely on hanging `vite preview` child servers on Windows).
