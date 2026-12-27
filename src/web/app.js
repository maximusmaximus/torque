import {
  THEMES, PERSPECTIVES, PRESETS, GEAR_RATIOS, createEngineState, stepEnginePhysics,
  selectCaptionCue, synthesizePcmWav, validateRig, encodeSharePayload, decodeSharePayload,
  exportSvgPoster,
} from "../core/torque.js";

const $ = (id) => document.getElementById(id);
const IS_PAGES = Boolean(import.meta.env?.VITE_PAGES_MODE) || location.hostname.endsWith("github.io");
const DB_NAME = "torque-db";
const STORE = "rigs";

let rig = structuredClone(PRESETS[0]);
let state = createEngineState(rig);
let manualThrottle = 0;
let manualBrake = 0;
let audioOn = false;
let audioCtx = null;
let cutoutImg = null;
let keys = new Set();

function openDb() {
  return new Promise((resolve) => {
    if (!("indexedDB" in window)) return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function saveLocal(key, val) {
  const db = await openDb();
  if (db) {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(val, key);
      db.close();
      return;
    } catch {}
  }
  try { localStorage.setItem(`torque:${key}`, JSON.stringify(val)); } catch {}
}

async function loadLocal(key) {
  const db = await openDb();
  if (db) {
    try {
      const out = await new Promise((res) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => res(req.result ?? null);
        req.onerror = () => res(null);
      });
      db.close();
      if (out !== null) return out;
    } catch {}
  }
  try { const raw = localStorage.getItem(`torque:${key}`); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

function triggerCombustionPulse(rpmNorm) {
  if (!audioOn) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const persp = PERSPECTIVES[rig.perspective] || PERSPECTIVES.outside;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const filt = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();
    osc.type = "sawtooth";
    const baseFreq = 38 + rpmNorm * (rig.cylinders * 26);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.06);
    filt.type = "lowpass";
    filt.frequency.setValueAtTime(220 + persp.cutoff * 1800, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.045 * (0.45 + rig.exhaustWarmth * 0.55), now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  } catch {}
}

function syncUi() {
  $("txt-captions").value = rig.captions;
  $("sel-trigger").value = rig.triggerMode || "shift";
  $("sel-theme").value = rig.theme;
  $("sel-persp").value = rig.perspective;
  $("rng-redline").value = String(rig.redline);
  $("lbl-redline").textContent = String(rig.redline);
  $("rng-warmth").value = String(rig.exhaustWarmth);
  $("lbl-warmth").textContent = rig.exhaustWarmth.toFixed(2);
  $("rng-parallax").value = String(rig.parallax ?? 0.65);
  $("lbl-parallax").textContent = (rig.parallax ?? 0.65).toFixed(2);
  $("firing-badge").textContent = `Firing Order: ${rig.badge || `${rig.cylinders}C · ${rig.firingOrder.join("-")}`}`;
  $("btn-autopilot").setAttribute("aria-pressed", String(state.autopilot));
  $("btn-launch").setAttribute("aria-pressed", String(state.launchControl));
  $("btn-gmeter").setAttribute("aria-pressed", String(state.gMeter));
}

function drawStage() {
  const c = $("stage-canvas");
  const ctx = c.getContext("2d");
  const w = c.width;
  const h = c.height;
  const th = THEMES[rig.theme] || THEMES["kinetic-orange"];
  const cue = selectCaptionCue(rig, state);
  const rpmNorm = Math.min(1, state.rpm / (rig.redline || 7600));
  const pxShift = state.latG * 22 * (rig.parallax ?? 0.65);

  ctx.fillStyle = th.stage;
  ctx.fillRect(0, 0, w, h);

  // Speed line backdrop
  ctx.strokeStyle = th.muted;
  ctx.globalAlpha = 0.12 + rpmNorm * 0.18;
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const y = 44 + i * 48;
    const off = ((state.time * (180 + rpmNorm * 420) + i * 110) % (w + 180)) - 180;
    ctx.beginPath();
    ctx.moveTo(off, y);
    ctx.lineTo(off + 90 + rpmNorm * 90, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Depth-layered kinetic caption BEHIND silhouette
  ctx.save();
  ctx.translate(w / 2 - pxShift, h * 0.43);
  ctx.scale(cue.scale, cue.scale);
  ctx.font = `900 ${Math.round(88 + rpmNorm * 22)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = state.launchControl ? th.alt : th.accent;
  ctx.fillText(cue.word, 0, 0);
  ctx.restore();

  // Foreground subject (local cutout image OR crisp geometric chassis silhouette)
  ctx.save();
  ctx.translate(pxShift * 0.5, 0);
  if (cutoutImg) {
    const ratio = Math.min(340 / cutoutImg.width, 280 / cutoutImg.height);
    const dw = cutoutImg.width * ratio;
    const dh = cutoutImg.height * ratio;
    ctx.drawImage(cutoutImg, (w - dw) / 2, h - dh - 20, dw, dh);
  } else {
    ctx.fillStyle = th.silhouette;
    ctx.strokeStyle = th.fg;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.moveTo(140, 326);
    ctx.lineTo(225, 224);
    ctx.lineTo(495, 214);
    ctx.lineTo(626, 294);
    ctx.lineTo(640, 344);
    ctx.lineTo(124, 344);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.34;
    ctx.stroke();
    ctx.globalAlpha = 1;
    [232, 540].forEach((wx) => {
      ctx.beginPath(); ctx.arc(wx, 344, 42, 0, Math.PI * 2); ctx.fillStyle = th.bg; ctx.fill();
      ctx.beginPath(); ctx.arc(wx, 344, 28, 0, Math.PI * 2); ctx.strokeStyle = th.accent; ctx.lineWidth = 6; ctx.stroke();
      ctx.save(); ctx.translate(wx, 344); ctx.rotate(state.time * (2 + state.speed * 0.08));
      ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.moveTo(0, -18); ctx.lineTo(0, 18);
      ctx.strokeStyle = th.fg; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore();
    });
  }
  ctx.restore();

  // Bottom RPM bar
  ctx.fillStyle = th.bg;
  ctx.fillRect(36, h - 30, w - 72, 12);
  ctx.fillStyle = rpmNorm > 0.88 ? th.alt : th.accent;
  ctx.fillRect(36, h - 30, Math.round((w - 72) * rpmNorm), 12);

  // Firing-order indicator dots top-left
  rig.firingOrder.forEach((cyl, i) => {
    const active = i === state.fireIndex;
    ctx.beginPath();
    ctx.arc(48 + i * 26, 40, active ? 9 : 6, 0, Math.PI * 2);
    ctx.fillStyle = active ? th.accent : th.muted;
    ctx.globalAlpha = active ? 1 : 0.35;
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Optional G-Meter overlay top-right
  if (state.gMeter) {
    const gx = w - 68;
    const gy = 58;
    ctx.beginPath(); ctx.arc(gx, gy, 32, 0, Math.PI * 2);
    ctx.fillStyle = th.bg; ctx.fill();
    ctx.strokeStyle = th.muted; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(gx + state.latG * 16, gy - state.lonG * 14, 6, 0, Math.PI * 2);
    ctx.fillStyle = th.accent; ctx.fill();
  }
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function initInfoPopovers() {
  const closeAll = (exceptBtn) => {
    document.querySelectorAll(".info-btn").forEach((btn) => {
      if (btn === exceptBtn) return;
      btn.setAttribute("aria-expanded", "false");
      const pop = $(btn.getAttribute("aria-controls"));
      if (pop) pop.hidden = true;
    });
  };
  document.querySelectorAll(".info-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const expanded = btn.getAttribute("aria-expanded") === "true";
      closeAll(btn);
      btn.setAttribute("aria-expanded", String(!expanded));
      const pop = $(btn.getAttribute("aria-controls"));
      if (pop) pop.hidden = expanded;
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAll(null);
    const k = e.key.toLowerCase();
    if (document.activeElement?.tagName === "TEXTAREA") return;
    keys.add(k);
    if (k === "x") state.gear = Math.min(GEAR_RATIOS.length, state.gear + 1), state.shiftCount += 1;
    if (k === "z") state.gear = Math.max(1, state.gear - 1);
  });
  document.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
}

function bindEvents() {
  const selPreset = $("sel-preset");
  for (const p of PRESETS) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.title;
    selPreset.append(opt);
  }
  selPreset.addEventListener("change", () => {
    rig = structuredClone(PRESETS.find((p) => p.id === selPreset.value) || PRESETS[0]);
    state = createEngineState(rig);
    syncUi();
    saveLocal("current", rig);
  });

  $("sel-persp").addEventListener("change", () => { rig.perspective = $("sel-persp").value; saveLocal("current", rig); });
  $("sel-theme").addEventListener("change", () => { rig.theme = $("sel-theme").value; saveLocal("current", rig); });
  $("sel-trigger").addEventListener("change", () => { rig.triggerMode = $("sel-trigger").value; saveLocal("current", rig); });
  $("txt-captions").addEventListener("input", () => { rig.captions = $("txt-captions").value; saveLocal("current", rig); });

  $("rng-redline").addEventListener("input", () => { rig.redline = Number($("rng-redline").value); $("lbl-redline").textContent = String(rig.redline); saveLocal("current", rig); });
  $("rng-warmth").addEventListener("input", () => { rig.exhaustWarmth = Number($("rng-warmth").value); $("lbl-warmth").textContent = rig.exhaustWarmth.toFixed(2); saveLocal("current", rig); });
  $("rng-parallax").addEventListener("input", () => { rig.parallax = Number($("rng-parallax").value); $("lbl-parallax").textContent = rig.parallax.toFixed(2); saveLocal("current", rig); });

  $("rng-throttle").addEventListener("input", () => {
    state.autopilot = false;
    $("btn-autopilot").setAttribute("aria-pressed", "false");
    manualThrottle = Number($("rng-throttle").value);
    $("lbl-throttle").textContent = `${Math.round(manualThrottle * 100)}%`;
  });
  $("rng-brake").addEventListener("input", () => {
    state.autopilot = false;
    $("btn-autopilot").setAttribute("aria-pressed", "false");
    manualBrake = Number($("rng-brake").value);
    $("lbl-brake").textContent = `${Math.round(manualBrake * 100)}%`;
  });

  $("btn-down").addEventListener("click", () => { state.gear = Math.max(1, state.gear - 1); });
  $("btn-up").addEventListener("click", () => { state.gear = Math.min(GEAR_RATIOS.length, state.gear + 1); state.shiftCount += 1; });
  $("btn-launch").addEventListener("click", () => { state.launchControl = !state.launchControl; $("btn-launch").setAttribute("aria-pressed", String(state.launchControl)); });
  $("btn-autopilot").addEventListener("click", () => { state.autopilot = !state.autopilot; $("btn-autopilot").setAttribute("aria-pressed", String(state.autopilot)); });
  $("btn-gmeter").addEventListener("click", () => { state.gMeter = !state.gMeter; $("btn-gmeter").setAttribute("aria-pressed", String(state.gMeter)); });
  $("btn-audio").addEventListener("click", () => {
    audioOn = !audioOn;
    $("btn-audio").setAttribute("aria-pressed", String(audioOn));
    $("btn-audio").textContent = audioOn ? "Mute Engine Audio" : "Start Engine Audio";
    if (audioOn) triggerCombustionPulse(0.3);
  });

  $("btn-tilt").addEventListener("click", async () => {
    if (typeof DeviceOrientationEvent === "undefined") { $("export-note").textContent = "Tilt sensor unavailable — use Throttle/Brake sliders or W/S keys."; return; }
    try {
      if (typeof DeviceOrientationEvent.requestPermission === "function") await DeviceOrientationEvent.requestPermission();
      window.addEventListener("deviceorientation", (ev) => {
        if (ev.beta == null) return;
        state.autopilot = false;
        $("btn-autopilot").setAttribute("aria-pressed", "false");
        manualThrottle = Math.max(0, Math.min(1, (45 - ev.beta) / 35));
        manualBrake = Math.max(0, Math.min(1, (ev.beta - 55) / 30));
      });
      $("btn-tilt").setAttribute("aria-pressed", "true");
      $("export-note").textContent = "On-device tilt pedal active (never uploaded).";
    } catch { $("export-note").textContent = "Tilt permission declined — sliders & Autopilot always work."; }
  });

  $("inp-cutout").addEventListener("change", (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => { cutoutImg = img; $("export-note").textContent = "Loaded local cutout (stays on-device)."; };
    img.src = URL.createObjectURL(f);
  });

  $("btn-wav").addEventListener("click", () => {
    const wav = synthesizePcmWav(rig, 2.0, 48000);
    downloadBlob(`${rig.id || "torque"}-48khz.wav`, new Blob([wav.bytes], { type: "audio/wav" }));
    $("export-note").textContent = `Bounced 2.0s 48 kHz WAV (${(wav.bytes.byteLength / 1024).toFixed(0)} KB, RMS ${wav.rms}).`;
  });
  $("btn-png").addEventListener("click", () => $("stage-canvas").toBlob((b) => { if (b) downloadBlob(`${rig.id || "torque"}.png`, b); }, "image/png"));
  $("btn-svg").addEventListener("click", () => downloadBlob(`${rig.id || "torque"}.svg`, new Blob([exportSvgPoster(rig, state)], { type: "image/svg+xml" })));
  $("btn-reel").addEventListener("click", () => {
    const c = $("stage-canvas");
    if (typeof c.captureStream !== "function" || typeof MediaRecorder === "undefined") { $("export-note").textContent = "WebM capture unsupported here — export PNG or WAV instead."; return; }
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm" });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => { downloadBlob(`${rig.id || "torque"}-reel.webm`, new Blob(chunks, { type: "video/webm" })); $("export-note").textContent = "Saved 4s WebM kinetic reel."; };
    rec.start();
    $("export-note").textContent = "Recording 4s kinetic reel…";
    setTimeout(() => rec.stop(), 4000);
  });
  $("btn-json").addEventListener("click", () => downloadBlob(`${rig.id || "torque"}.torque.json`, new Blob([JSON.stringify({ schemaVersion: "1.0.0", rig }, null, 2)], { type: "application/json" })));
  $("inp-import").addEventListener("change", async (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    const raw = await f.text();
    if (f.name.endsWith(".json")) {
      try {
        const cand = JSON.parse(raw).rig || JSON.parse(raw);
        const check = validateRig(cand);
        if (!check.valid) { $("export-note").textContent = `Invalid JSON: ${check.errors[0]}`; return; }
        rig = cand; state = createEngineState(rig); syncUi(); saveLocal("current", rig);
        $("export-note").textContent = `Imported "${rig.title}".`;
      } catch { $("export-note").textContent = "Could not parse JSON rig."; }
    } else {
      rig.captions = raw.slice(0, 400); syncUi(); saveLocal("current", rig);
      $("export-note").textContent = `Imported captions (${f.name}).`;
    }
  });
  $("btn-pair").addEventListener("click", async () => {
    if (IS_PAGES) { $("export-note").textContent = "Phone pedal pairing requires the Cloudflare Worker app."; return; }
    try {
      const res = await fetch("/api/v1/pairing", { method: "POST" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      $("export-note").textContent = `Pairing code: ${data.code} (valid 15m · ${data.wsPath})`;
    } catch { $("export-note").textContent = "Pairing service unavailable in local preview."; }
  });
  $("btn-share").addEventListener("click", () => {
    const url = `${location.origin}/s/starter?d=${encodeSharePayload(rig)}`;
    $("export-note").textContent = "Share link ready (copied if clipboard allowed).";
    if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
  });
}

async function boot() {
  const start = performance.now();
  if (IS_PAGES) $("pages-banner").hidden = false;
  const tok = new URLSearchParams(location.search).get("d");
  if (tok) {
    try {
      const parsed = decodeSharePayload(tok);
      if (validateRig(parsed).valid) rig = parsed;
    } catch {}
  } else {
    const saved = await loadLocal("current");
    if (saved && validateRig(saved).valid) rig = saved;
  }
  state = createEngineState(rig);
  initInfoPopovers();
  bindEvents();
  syncUi();
  drawStage();

  let frame = 0;
  let lastTs = performance.now();
  const loop = (ts) => {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    const isKey = keys.has("w") || keys.has("s") || keys.has(" ");
    if (isKey) { state.autopilot = false; $("btn-autopilot").setAttribute("aria-pressed", "false"); }
    const controls = state.autopilot ? {} : {
      manual: true,
      throttle: keys.has("w") ? 1 : manualThrottle,
      brake: keys.has("s") ? 1 : manualBrake,
      clutch: keys.has(" ") ? 1 : 0,
    };
    const ev = stepEnginePhysics(state, dt, rig, controls);
    if (ev.fired && frame % 2 === 0) triggerCombustionPulse(ev.rpmNorm);
    drawStage();
    frame += 1;
    if (frame % 6 === 0) {
      $("status-line").textContent = `${Math.round(state.rpm)} RPM · G${state.gear} · ${state.speed} km/h`;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  setTimeout(() => $("boot-loader").classList.add("hidden"), Math.max(0, 260 - (performance.now() - start)));
}

boot();
