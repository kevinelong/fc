// sdk/raster.mjs - the deterministic 128x128 raster behind `render`'s pixel and PNG
// artifacts.
//
// The engine's draw commands are the contract (`sdk/scenario.mjs` hashes them); this file
// turns those commands into pixels so a PNG can be produced and a scenario can pin
// `pixelHash`. It is a software rasterizer with no dependency, no browser, no network and
// no clock:
//
//   * rect   - a pixel is painted when its centre lies inside [x, x+w) x [y, y+h)
//   * circle - a pixel is painted when its centre lies within r of (x, y)
//   * line   - a pixel is painted when its centre lies within 0.5 of the segment
//   * text   - the page's own 3x5 glyph table (index.html FONT_DATA), one 1x1 fill per
//              set bit, upper-cased and advanced 4 pixels per character, exactly as
//              index.html's drawText does
//
// What it is not: Skia. The page's canvas anti-aliases arcs and stroked lines; this
// rasterizer samples each pixel centre once, so it is a little crisper at fractional
// coordinates. That difference is deliberate and cheap - a deterministic raster that any
// Node can reproduce byte for byte, which is what "a repeated PNG is byte-identical" asks
// for. It is not a replacement for tools/visual-golden.cjs, which keeps pinning the
// page's real pixels; `render`'s PNG is an artifact for humans and for scenario runs.
//
// The PNG encoder is fixed too: 8-bit RGBA, filter 0 on every row, one zlib stream at
// level 9, chunks written in IHDR/IDAT/IEND order. Identical pixels therefore give
// identical bytes on the supported Node (zlib's deflate is deterministic per version).

import crypto from 'node:crypto';
import zlib from 'node:zlib';

import * as protocol from './protocol.mjs';

export const WIDTH = protocol.SCREEN.width;
export const HEIGHT = protocol.SCREEN.height;

// The page's FONT_DATA (index.html, "BITMAP FONT"), one row per 3-bit line. Characters
// the table does not carry are skipped, exactly as drawText does.
const FONT = Object.freeze({
  A: [0b010, 0b101, 0b111, 0b101, 0b101],
  B: [0b110, 0b101, 0b110, 0b101, 0b110],
  C: [0b011, 0b100, 0b100, 0b100, 0b011],
  D: [0b110, 0b101, 0b101, 0b101, 0b110],
  E: [0b111, 0b100, 0b110, 0b100, 0b111],
  F: [0b111, 0b100, 0b110, 0b100, 0b100],
  G: [0b011, 0b100, 0b101, 0b101, 0b011],
  H: [0b101, 0b101, 0b111, 0b101, 0b101],
  I: [0b111, 0b010, 0b010, 0b010, 0b111],
  J: [0b001, 0b001, 0b001, 0b101, 0b010],
  K: [0b101, 0b101, 0b110, 0b101, 0b101],
  L: [0b100, 0b100, 0b100, 0b100, 0b111],
  M: [0b101, 0b111, 0b111, 0b101, 0b101],
  N: [0b101, 0b111, 0b111, 0b111, 0b101],
  O: [0b010, 0b101, 0b101, 0b101, 0b010],
  P: [0b110, 0b101, 0b110, 0b100, 0b100],
  Q: [0b010, 0b101, 0b101, 0b110, 0b011],
  R: [0b110, 0b101, 0b110, 0b101, 0b101],
  S: [0b011, 0b100, 0b010, 0b001, 0b110],
  T: [0b111, 0b010, 0b010, 0b010, 0b010],
  U: [0b101, 0b101, 0b101, 0b101, 0b010],
  V: [0b101, 0b101, 0b101, 0b010, 0b010],
  W: [0b101, 0b101, 0b111, 0b111, 0b101],
  X: [0b101, 0b101, 0b010, 0b101, 0b101],
  Y: [0b101, 0b101, 0b010, 0b010, 0b010],
  Z: [0b111, 0b001, 0b010, 0b100, 0b111],
  '0': [0b010, 0b101, 0b101, 0b101, 0b010],
  '1': [0b010, 0b110, 0b010, 0b010, 0b111],
  '2': [0b110, 0b001, 0b010, 0b100, 0b111],
  '3': [0b110, 0b001, 0b010, 0b001, 0b110],
  '4': [0b101, 0b101, 0b111, 0b001, 0b001],
  '5': [0b111, 0b100, 0b110, 0b001, 0b110],
  '6': [0b011, 0b100, 0b110, 0b101, 0b010],
  '7': [0b111, 0b001, 0b010, 0b010, 0b010],
  '8': [0b010, 0b101, 0b010, 0b101, 0b010],
  '9': [0b010, 0b101, 0b011, 0b001, 0b110],
  ' ': [0b000, 0b000, 0b000, 0b000, 0b000],
  '.': [0b000, 0b000, 0b000, 0b000, 0b010],
  ',': [0b000, 0b000, 0b000, 0b010, 0b100],
  '!': [0b010, 0b010, 0b010, 0b000, 0b010],
  '?': [0b110, 0b001, 0b010, 0b000, 0b010],
  '-': [0b000, 0b000, 0b111, 0b000, 0b000],
  '+': [0b000, 0b010, 0b111, 0b010, 0b000],
  ':': [0b000, 0b010, 0b000, 0b010, 0b000],
  ';': [0b000, 0b010, 0b000, 0b010, 0b100],
  '(': [0b001, 0b010, 0b010, 0b010, 0b001],
  ')': [0b100, 0b010, 0b010, 0b010, 0b100],
  '/': [0b001, 0b001, 0b010, 0b100, 0b100],
  _: [0b000, 0b000, 0b000, 0b000, 0b111],
  '=': [0b000, 0b111, 0b000, 0b111, 0b000],
  '*': [0b000, 0b101, 0b010, 0b101, 0b000],
  '#': [0b101, 0b111, 0b101, 0b111, 0b101],
  "'": [0b010, 0b010, 0b000, 0b000, 0b000],
  '"': [0b101, 0b101, 0b000, 0b000, 0b000],
  '<': [0b001, 0b010, 0b100, 0b010, 0b001],
  '>': [0b100, 0b010, 0b001, 0b010, 0b100],
  '[': [0b110, 0b100, 0b100, 0b100, 0b110],
  ']': [0b011, 0b001, 0b001, 0b001, 0b011],
  '{': [0b011, 0b010, 0b100, 0b010, 0b011],
  '}': [0b110, 0b010, 0b001, 0b010, 0b110],
  '%': [0b101, 0b001, 0b010, 0b100, 0b101],
});

const GLYPH_W = 3;
const GLYPH_H = 5;
const ADVANCE = 4;   // 3 pixels + 1 of spacing (index.html FONT_W + FONT_SPACING)

function rgbOf(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  let m = /^#([0-9a-f]{6})$/.exec(text);
  if (m) {
    const n = Number.parseInt(m[1], 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  }
  m = /^#([0-9a-f]{3})$/.exec(text);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => Number.parseInt(c + c, 16));
    return [r, g, b];
  }
  m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(text);
  if (m) return [Number(m[1]) & 0xff, Number(m[2]) & 0xff, Number(m[3]) & 0xff];
  // Unknown colour: the page's resolveColor falls back to white, so the raster does too.
  return [0xff, 0xf1, 0xe8];
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function paint(rgba, x, y, [r, g, b]) {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const i = (y * WIDTH + x) * 4;
  rgba[i] = r;
  rgba[i + 1] = g;
  rgba[i + 2] = b;
  rgba[i + 3] = 255;
}

// A canvas fillRect whose edges fall between pixel centres: sample the centre once. This
// is also what makes a 1x1 glyph pixel at a fractional coordinate land deterministically.
function fillRect(rgba, x, y, w, h, rgb) {
  const x0 = Math.min(x, x + w), x1 = Math.max(x, x + w);
  const y0 = Math.min(y, y + h), y1 = Math.max(y, y + h);
  const px0 = Math.max(0, Math.floor(x0)), px1 = Math.min(WIDTH - 1, Math.ceil(x1) - 1);
  const py0 = Math.max(0, Math.floor(y0)), py1 = Math.min(HEIGHT - 1, Math.ceil(y1) - 1);
  for (let py = py0; py <= py1; py++) {
    const cy = py + 0.5;
    if (cy < y0 || cy >= y1) continue;
    for (let px = px0; px <= px1; px++) {
      const cx = px + 0.5;
      if (cx < x0 || cx >= x1) continue;
      paint(rgba, px, py, rgb);
    }
  }
}

function fillCircle(rgba, cx, cy, r, rgb) {
  if (!(r > 0)) return;
  const px0 = Math.max(0, Math.floor(cx - r)), px1 = Math.min(WIDTH - 1, Math.ceil(cx + r));
  const py0 = Math.max(0, Math.floor(cy - r)), py1 = Math.min(HEIGHT - 1, Math.ceil(cy + r));
  const r2 = r * r;
  for (let py = py0; py <= py1; py++) {
    const dy = py + 0.5 - cy;
    for (let px = px0; px <= px1; px++) {
      const dx = px + 0.5 - cx;
      if (dx * dx + dy * dy <= r2) paint(rgba, px, py, rgb);
    }
  }
}

// Distance from a point to a segment, the way a 1px stroked line covers pixels.
function segmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const length2 = dx * dx + dy * dy;
  let t = length2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / length2;
  t = Math.max(0, Math.min(1, t));
  const qx = x1 + t * dx, qy = y1 + t * dy;
  return Math.hypot(px - qx, py - qy);
}

function strokeLine(rgba, x1, y1, x2, y2, rgb) {
  const px0 = Math.max(0, Math.floor(Math.min(x1, x2) - 1));
  const px1 = Math.min(WIDTH - 1, Math.ceil(Math.max(x1, x2) + 1));
  const py0 = Math.max(0, Math.floor(Math.min(y1, y2) - 1));
  const py1 = Math.min(HEIGHT - 1, Math.ceil(Math.max(y1, y2) + 1));
  for (let py = py0; py <= py1; py++) {
    for (let px = px0; px <= px1; px++) {
      if (segmentDistance(px + 0.5, py + 0.5, x1, y1, x2, y2) <= 0.5) paint(rgba, px, py, rgb);
    }
  }
}

function drawText(rgba, text, x, y, rgb) {
  const s = String(text).toUpperCase();
  for (let i = 0; i < s.length; i++) {
    const rows = FONT[s[i]];
    if (!rows) continue;
    const cx = x + i * ADVANCE;
    for (let row = 0; row < GLYPH_H; row++) {
      for (let col = 0; col < GLYPH_W; col++) {
        if (rows[row] & (1 << (GLYPH_W - 1 - col))) {
          fillRect(rgba, cx + col, y + row, 1, 1, rgb);
        }
      }
    }
  }
}

// Rasterize one frame's draw commands in order. Unknown ops (sound, flash, shake, net,
// store, ...) are not paint and are skipped. Returns RGBA bytes, transparent where
// nothing was drawn - the page's canvas is transparent too (the black behind it is CSS).
export function rasterize(ops) {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
  for (const op of Array.isArray(ops) ? ops : []) {
    if (!op || typeof op !== 'object') continue;
    const rgb = rgbOf(op.color);
    if (op.op === 'rect') {
      const x = num(op.x), y = num(op.y), w = num(op.w), h = num(op.h);
      if (x !== null && y !== null && w !== null && h !== null) fillRect(rgba, x, y, w, h, rgb);
    } else if (op.op === 'circle') {
      const x = num(op.x), y = num(op.y), r = num(op.r);
      if (x !== null && y !== null && r !== null) fillCircle(rgba, x, y, r, rgb);
    } else if (op.op === 'line') {
      const x1 = num(op.x1), y1 = num(op.y1), x2 = num(op.x2), y2 = num(op.y2);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) strokeLine(rgba, x1, y1, x2, y2, rgb);
    } else if (op.op === 'text') {
      const x = num(op.x), y = num(op.y);
      if (x !== null && y !== null) drawText(rgba, op.text == null ? '' : op.text, x, y, rgb);
    }
  }
  return rgba;
}

export function pixelHashOf(rgba) {
  return crypto.createHash('sha256').update(rgba).digest('hex');
}

// --- deterministic PNG (8-bit RGBA, filter 0, one IDAT) -------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 4 + body.length);
  return out;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function pngBytes(rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8;    // bit depth
  ihdr[9] = 6;    // colour type RGBA
  ihdr[10] = 0;   // compression
  ihdr[11] = 0;   // filter
  ihdr[12] = 0;   // interlace
  const stride = WIDTH * 4;
  const raw = Buffer.alloc((stride + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    raw[y * (stride + 1)] = 0;   // filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}
