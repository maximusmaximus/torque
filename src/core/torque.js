// Pure deterministic core for Torque (Node 22, Browser, Cloudflare Workers, MCP).
// Zero external dependencies. Firing-order engine physics, PCM WAV synthesis, caption cues.

export const APP_META = {
  name: "torque",
  title: "Torque",
  schemaVersion: "1.0.0",
  brief: "research/2026-12-24-torque.md",
  specRepo: "maximusmaximus/atelier",
};

export const THEMES = {
  "kinetic-orange": { label: "Kinetic Orange", bg: "#141210", stage: "#1e1a16", fg: "#faf4ec", muted: "#b9ada0", accent: "#ff6b2b", alt: "#f5c451", silhouette: "#090807" },
  "neon-vault": { label: "Neon Vault", bg: "#0c0f1a", stage: "#14192c", fg: "#eef3ff", muted: "#9eabc9", accent: "#38bdf8", alt: "#f472b6", silhouette: "#060811" },
  blueprint: { label: "Blueprint", bg: "#0a1f36", stage: "#102e4f", fg: "#f0f7ff", muted: "#a6c5e8", accent: "#67e8f9", alt: "#fde047", silhouette: "#071626" },
  "editorial-mono": { label: "Editorial Mono", bg: "#f4f2ed", stage: "#ffffff", fg: "#181a1f", muted: "#4a4f5c", accent: "#a63208", alt: "#166534", silhouette: "#181a1f" },
};

export const PERSPECTIVES = {
  outside: { label: "Outside", cutoff: 0.34, warmth: 0.55 },
  "engine-bay": { label: "Engine Bay", cutoff: 0.62, warmth: 0.8 },
  cabin: { label: "Cabin", cutoff: 0.16, warmth: 0.42 },
};

export const GEAR_RATIOS = [3.4, 2.1, 1.48, 1.12, 0.88];

export const PRESETS = [
  {
    id: "i5-rally",
    title: "I5 Rally Pulse",
    badge: "I5 · 1-2-4-5-3",
    cylinders: 5,
    firingOrder: [1, 2, 4, 5, 3],
    redline: 7800,
    exhaustWarmth: 0.72,
    perspective: "outside",
    theme: "kinetic-orange",
    triggerMode: "shift",
    parallax: 0.65,
    captions: "IGNITION\nHOLD BOOST\nSHIFT HARD\nCARRY SPEED\nAPEX CLEAR",
  },
  {
    id: "v8-crossplane",
    title: "V8 Crossplane",
    badge: "V8 · 1-8-4-3-6-5-7-2",
    cylinders: 8,
    firingOrder: [1, 8, 4, 3, 6, 5, 7, 2],
    redline: 6800,
    exhaustWarmth: 0.86,
    perspective: "engine-bay",
    theme: "neon-vault",
    triggerMode: "rpm",
    parallax: 0.72,
    captions: "RUMBLE\nTORQUE RISE\nFULL LOAD\nREDLINE\nOVERDRIVE",
  },
  {
    id: "boxer-four",
    title: "Boxer Four Drift",
    badge: "B4 · 1-3-2-4",
    cylinders: 4,
    firingOrder: [1, 3, 2, 4],
    redline: 7400,
    exhaustWarmth: 0.6,
    perspective: "cabin",
    theme: "blueprint",
    triggerMode: "pulse",
    parallax: 0.55,
    captions: "LOW CENTER\nCLUTCH KICK\nHOLD ANGLE\nEXIT CLEAN\nREPEAT",
  },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createEngineState(rig = PRESETS[0]) {
  return {
    rpm: 950,
    gear: 1,
    speed: 0,
    crankDeg: 0,
    fireIndex: 0,
    lastFireCyl: rig.firingOrder?.[0] || 1,
    lonG: 0,
    latG: 0,
    time: 0,
    shiftCount: 0,
    pulseCount: 0,
    autopilot: true,
    launchControl: false,
    gMeter: true,
  };
}

export function stepEnginePhysics(state, dt = 0.016, rig = PRESETS[0], controls = {}) {
  const step = clamp(Number(dt) || 0.016, 0.002, 0.06);
  const redline = clamp(Number(rig.redline) || 7600, 3000, 12000);
  const order = Array.isArray(rig.firingOrder) && rig.firingOrder.length ? rig.firingOrder : [1, 2, 4, 5, 3];
  state.time += step;

  let throttle = clamp(Number(controls.throttle ?? 0), 0, 1);
  let brake = clamp(Number(controls.brake ?? 0), 0, 1);
  const clutch = clamp(Number(controls.clutch ?? 0), 0, 1);

  if (state.autopilot && controls.manual !== true) {
    const cycle = state.time % 9.0;
    throttle = cycle < 6.4 ? 0.86 : 0.08;
    brake = cycle >= 7.2 ? 0.65 : 0;
    if (state.rpm > redline * 0.91 && state.gear < GEAR_RATIOS.length && throttle > 0.5) {
      state.gear += 1;
      state.shiftCount += 1;
      state.rpm *= 0.68;
      state.lonG = -0.35;
    } else if (cycle > 8.6 && state.gear > 1) {
      state.gear = 1;
      state.rpm = 1200;
    }
  }

  const prevRpm = state.rpm;
  const ratio = GEAR_RATIOS[(state.gear - 1) % GEAR_RATIOS.length];
  const load = clutch > 0.5 || state.launchControl ? 2.4 : 0.55 + ratio * 0.32;
  const cap = state.launchControl ? redline * 0.66 : redline * 1.02;
  const targetRpm = 880 + throttle * (cap - 880);
  const rate = throttle > 0.1 ? 3.2 * load : 2.1 + brake * 2.8;
  state.rpm = clamp(state.rpm + (targetRpm - state.rpm) * rate * step, 850, redline * 1.02);

  if (state.launchControl && state.rpm > redline * 0.63) {
    state.rpm = redline * (0.61 + Math.sin(state.time * 42) * 0.03);
  }

  const dRpm = (state.rpm - prevRpm) / step;
  state.lonG = Number(clamp((dRpm / 6000) - brake * 1.25, -1.6, 1.6).toFixed(3));
  state.latG = Number(clamp(Math.sin(state.time * 1.4) * (state.speed / 180) * 0.6, -1.4, 1.4).toFixed(3));
  state.speed = Number(clamp((state.rpm / ratio) * 0.032, 0, 290).toFixed(1));

  // Crank angle advances 360 * (RPM / 60) deg/sec; 4-stroke cycle = 720 deg
  const prevCrank = state.crankDeg;
  const degPerSec = (state.rpm / 60) * 360;
  state.crankDeg = (state.crankDeg + degPerSec * step) % 720;
  const interval = 720 / order.length;
  const prevBucket = Math.floor(prevCrank / interval);
  const curBucket = Math.floor(state.crankDeg / interval);
  const fired = curBucket !== prevBucket || degPerSec * step >= interval;
  if (fired) {
    state.fireIndex = (state.fireIndex + 1) % order.length;
    state.lastFireCyl = order[state.fireIndex];
    state.pulseCount += 1;
  }
  return { fired, cylinder: state.lastFireCyl, rpmNorm: clamp(state.rpm / redline, 0, 1) };
}

export function selectCaptionCue(rig, state) {
  const words = String(rig.captions || "TORQUE").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!words.length) return { word: "TORQUE", index: 0, total: 1, scale: 1 };
  let idx = 0;
  if (rig.triggerMode === "rpm") {
    idx = Math.min(words.length - 1, Math.floor(clamp(state.rpm / (rig.redline || 7600), 0, 0.999) * words.length));
  } else if (rig.triggerMode === "pulse") {
    idx = Math.floor(state.pulseCount / 4) % words.length;
  } else {
    idx = state.shiftCount % words.length;
  }
  return {
    word: words[idx],
    index: idx,
    total: words.length,
    scale: Number((0.88 + clamp(state.rpm / (rig.redline || 7600), 0, 1) * 0.28).toFixed(3)),
  };
}

export function synthesizePcmWav(rig = PRESETS[0], durationSec = 1.5, sampleRate = 48000) {
  const dur = clamp(Number(durationSec) || 1.5, 0.2, 6.0);
  const sr = clamp(Number(sampleRate) || 48000, 8000, 48000);
  const numSamples = Math.floor(sr * dur);
  const pcm = new Int16Array(numSamples);
  const cyls = clamp(Number(rig.cylinders) || 5, 1, 12);
  const redline = clamp(Number(rig.redline) || 7600, 3000, 12000);
  const persp = PERSPECTIVES[rig.perspective] || PERSPECTIVES.outside;
  const warmth = clamp(Number(rig.exhaustWarmth) || persp.warmth, 0.1, 1.0);
  let phase = 0;
  let lp = 0;
  let rmsSum = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sr;
    const sweep = Math.sin((t / dur) * Math.PI);
    const rpm = 1200 + sweep * (redline * 0.85 - 1200);
    const fireHz = (rpm / 120) * cyls;
    phase += fireHz / sr;
    if (phase >= 1) phase -= 1;
    const env = Math.exp(-phase * (6.5 - warmth * 2.5));
    const raw = (Math.sin(phase * Math.PI * 2) * 0.6 + Math.sin(phase * Math.PI * 4) * 0.35 * warmth + Math.sin(phase * Math.PI * 6) * 0.15) * env;
    lp += (raw - lp) * persp.cutoff;
    const sample = clamp(lp * 0.82, -0.98, 0.98);
    pcm[i] = Math.round(sample * 32767);
    rmsSum += sample * sample;
  }

  const dataLen = pcm.length * 2;
  const wav = new Uint8Array(44 + dataLen);
  const view = new DataView(wav.buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) wav[off + i] = s.charCodeAt(i); };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataLen, true);
  for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, pcm[i], true);

  return { bytes: wav, sampleRate: sr, durationSec: dur, samples: numSamples, rms: Number(Math.sqrt(rmsSum / numSamples).toFixed(4)) };
}

export function validateRig(rig) {
  const errors = [];
  if (!rig || typeof rig !== "object") return { valid: false, errors: ["Rig must be an object."] };
  if (typeof rig.title !== "string" || rig.title.trim().length < 1 || rig.title.length > 60) errors.push("title must be 1-60 chars.");
  if (!Number.isInteger(rig.cylinders) || rig.cylinders < 1 || rig.cylinders > 12) errors.push("cylinders must be integer 1-12.");
  if (!Array.isArray(rig.firingOrder) || rig.firingOrder.length < 1 || rig.firingOrder.length > 12) errors.push("firingOrder must be array of 1-12 ints.");
  if (typeof rig.redline !== "number" || rig.redline < 3000 || rig.redline > 12000) errors.push("redline must be 3000-12000.");
  if (!Object.prototype.hasOwnProperty.call(THEMES, rig.theme)) errors.push("Unknown theme.");
  if (!Object.prototype.hasOwnProperty.call(PERSPECTIVES, rig.perspective)) errors.push("Unknown perspective.");
  if (typeof rig.captions !== "string" || rig.captions.length < 1 || rig.captions.length > 400) errors.push("captions must be 1-400 chars.");
  return { valid: errors.length === 0, errors };
}

export function encodeSharePayload(rig) {
  const bytes = new TextEncoder().encode(JSON.stringify(rig));
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeSharePayload(token) {
  const padded = String(token || "").replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(String(token || "").length / 4) * 4, "=");
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function createPairingCode(nowMs = Date.now()) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const arr = new Uint8Array(6);
  globalThis.crypto.getRandomValues(arr);
  let code = "";
  for (let i = 0; i < 6; i++) code += alphabet[arr[i] % alphabet.length];
  return { code, createdAt: nowMs, expiresAt: nowMs + 15 * 60 * 1000, ended: false };
}

export function isPairingActive(meta, nowMs = Date.now()) {
  return Boolean(meta && !meta.ended && nowMs < meta.expiresAt);
}

export function exportSvgPoster(rig, state = createEngineState(rig)) {
  const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const th = THEMES[rig.theme] || THEMES["kinetic-orange"];
  const cue = selectCaptionCue(rig, state);
  const badge = rig.badge || `${rig.cylinders}C · ${rig.firingOrder.join("-")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
  <rect width="1200" height="630" fill="${esc(th.bg)}" />
  <rect x="40" y="40" width="760" height="550" rx="18" fill="${esc(th.stage)}" />
  <text x="420" y="250" text-anchor="middle" font-family="system-ui,sans-serif" font-size="112" font-weight="900" fill="${esc(th.accent)}">${esc(cue.word)}</text>
  <path d="M180 420 L270 300 L530 290 L670 390 L680 450 L160 450 Z" fill="${esc(th.silhouette)}" stroke="${esc(th.fg)}" stroke-opacity="0.3" stroke-width="3" />
  <circle cx="265" cy="450" r="46" fill="${esc(th.bg)}" stroke="${esc(th.accent)}" stroke-width="6" />
  <circle cx="575" cy="450" r="46" fill="${esc(th.bg)}" stroke="${esc(th.accent)}" stroke-width="6" />
  <rect x="832" y="40" width="328" height="550" rx="18" fill="${esc(th.stage)}" stroke="${esc(th.muted)}" stroke-opacity="0.25" />
  <text x="866" y="114" font-family="system-ui,sans-serif" font-size="30" font-weight="800" fill="${esc(th.fg)}">${esc(rig.title)}</text>
  <text x="866" y="152" font-family="system-ui,sans-serif" font-size="16" fill="${esc(th.accent)}">${esc(badge)}</text>
  <text x="866" y="196" font-family="system-ui,sans-serif" font-size="15" fill="${esc(th.muted)}">Redline: ${rig.redline} RPM · ${esc(rig.perspective)}</text>
  <text x="866" y="232" font-family="system-ui,sans-serif" font-size="15" fill="${esc(th.muted)}">Live: ${Math.round(state.rpm)} RPM · Gear ${state.gear}</text>
  <path d="M950 510 A48 48 0 1 1 1046 510" fill="none" stroke="${esc(th.accent)}" stroke-width="6" />
  <line x1="998" y1="510" x2="1032" y2="478" stroke="${esc(th.fg)}" stroke-width="5" stroke-linecap="round" />
</svg>`;
}
