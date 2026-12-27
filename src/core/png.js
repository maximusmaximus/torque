// Pure-JS deterministic 1200x630 PNG encoder (Node 22 + Cloudflare Workers).
// Uses built-in Web CompressionStream('deflate') so zero WASM/native deps are needed.

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32be(n) {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function chunk(type, data) {
  const t = new TextEncoder().encode(type);
  const out = new Uint8Array(4 + 4 + data.length + 4);
  out.set(u32be(data.length), 0);
  out.set(t, 4);
  out.set(data, 8);
  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(t, 0);
  crcInput.set(data, 4);
  out.set(u32be(crc32(crcInput)), 8 + data.length);
  return out;
}

async function deflateBytes(raw) {
  const cs = new CompressionStream("deflate");
  const writer = cs.writable.getWriter();
  writer.write(raw);
  writer.close();
  const reader = cs.readable.getReader();
  const parts = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export function hexToRgb(hex, fallback = [24, 30, 44]) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

export function createCanvasBuffer(width = 1200, height = 630, bgRgb = [16, 20, 30]) {
  const data = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const o = i * 3;
    data[o] = bgRgb[0];
    data[o + 1] = bgRgb[1];
    data[o + 2] = bgRgb[2];
  }
  return { width, height, data };
}

export function fillRect(buf, x, y, w, h, rgb, alpha = 1) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(buf.width, Math.ceil(x + w));
  const y1 = Math.min(buf.height, Math.ceil(y + h));
  const inv = 1 - alpha;
  for (let py = y0; py < y1; py++) {
    let o = (py * buf.width + x0) * 3;
    for (let px = x0; px < x1; px++) {
      buf.data[o] = Math.round(buf.data[o] * inv + rgb[0] * alpha);
      buf.data[o + 1] = Math.round(buf.data[o + 1] * inv + rgb[1] * alpha);
      buf.data[o + 2] = Math.round(buf.data[o + 2] * inv + rgb[2] * alpha);
      o += 3;
    }
  }
}

export function fillCircle(buf, cx, cy, r, rgb, alpha = 1) {
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const x1 = Math.min(buf.width, Math.ceil(cx + r));
  const y1 = Math.min(buf.height, Math.ceil(cy + r));
  const inv = 1 - alpha;
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy <= r2) {
        const o = (py * buf.width + px) * 3;
        buf.data[o] = Math.round(buf.data[o] * inv + rgb[0] * alpha);
        buf.data[o + 1] = Math.round(buf.data[o + 1] * inv + rgb[1] * alpha);
        buf.data[o + 2] = Math.round(buf.data[o + 2] * inv + rgb[2] * alpha);
      }
    }
  }
}

export async function encodePng(buf) {
  const { width, height, data } = buf;
  const stride = width * 3 + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    raw.set(data.subarray(y * width * 3, (y + 1) * width * 3), y * stride + 1);
  }
  const ihdr = new Uint8Array(13);
  ihdr.set(u32be(width), 0);
  ihdr.set(u32be(height), 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = await deflateBytes(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = chunk("IHDR", ihdr);
  const c2 = chunk("IDAT", idat);
  const c3 = chunk("IEND", new Uint8Array(0));
  const out = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let off = 0;
  for (const part of [sig, c1, c2, c3]) {
    out.set(part, off);
    off += part.length;
  }
  return out;
}

export async function renderOgCardPng({ title = "Atelier Creation", palette = ["#161c2c", "#e8eefc", "#ff5a3c", "#4b7bff"] }) {
  const bg = hexToRgb(palette[0], [18, 22, 34]);
  const ink = hexToRgb(palette[1], [236, 240, 250]);
  const accent = hexToRgb(palette[2], [255, 90, 60]);
  const secondary = hexToRgb(palette[3], [75, 123, 255]);
  const buf = createCanvasBuffer(1200, 630, bg);
  // Subtle geometric artwork frame on left 65%
  fillRect(buf, 48, 48, 720, 534, [Math.min(255, bg[0] + 14), Math.min(255, bg[1] + 14), Math.min(255, bg[2] + 18)], 1);
  // Deterministic graphic bars seeded by title
  let seed = 7;
  for (let i = 0; i < title.length; i++) seed = (seed * 31 + title.charCodeAt(i)) >>> 0;
  for (let i = 0; i < 6; i++) {
    const bw = 90 + ((seed >>> (i * 3)) & 255) % 240;
    const bx = 96 + (i % 2) * 300;
    const by = 96 + Math.floor(i / 2) * 150;
    fillRect(buf, bx, by, bw, 110, i % 2 === 0 ? secondary : accent, 0.28 + (i % 3) * 0.14);
    fillRect(buf, bx, by, bw, 6, ink, 0.7);
  }
  fillCircle(buf, 680, 140, 34, accent, 0.92);
  // Right 35% editorial panel
  fillRect(buf, 808, 48, 344, 534, [Math.min(255, bg[0] + 24), Math.min(255, bg[1] + 24), Math.min(255, bg[2] + 28)], 1);
  fillRect(buf, 840, 110, 260, 16, ink, 0.92);
  fillRect(buf, 840, 142, 180, 12, ink, 0.55);
  fillRect(buf, 840, 210, 220, 8, accent, 0.85);
  // Palette swatches
  palette.slice(0, 4).forEach((hex, idx) => {
    fillRect(buf, 840 + idx * 62, 460, 48, 48, hexToRgb(hex), 1);
  });
  return encodePng(buf);
}
