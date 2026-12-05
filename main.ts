// news-image-20261204 entry (Node 22, standard library only).
//
// The entry image is drawn entirely by this program: a newspaper front
// page summing up the world news of Friday 4 December 2026 — 29 stories
// from six continents, with a numbers strip, three big cards, ten
// numbered small cards, a world map whose pins 1-13 match the numbered
// stories, 16 more stories, and a date check that leaves out 3 December
// news. Every scene is drawn with code (rectangles, lines, circles),
// never a photograph. The program renders at 2x and downsamples to
// 1024x1024, then writes a PNG to $MAKEFUN_OUTPUT_DIR/entry.png
// (or /output/entry.png) using only node:fs, node:path and node:zlib.
// Text uses a stroke font defined below, so no system font is needed.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;
const SS = 2; // supersample factor: render at 2048, downsample to 1024
const IW = W * SS;
const IH = H * SS;
const MAX_BYTES = 1048576;

// ---- palette ----
type RGB = [number, number, number];
const PAPER: RGB = [250, 247, 239];
const INK: RGB = [17, 17, 17];
const SOFT: RGB = [51, 51, 51];
const GRAY: RGB = [107, 114, 128];
const NAVY: RGB = [22, 35, 63];
const NAVY_LIGHT: RGB = [203, 213, 225];
const GOLD: RGB = [201, 162, 39];
const RED: RGB = [185, 28, 28];
const GREEN: RGB = [21, 128, 61];
const BLUE: RGB = [29, 78, 216];
const AMBER: RGB = [180, 83, 9];
const RULE: RGB = [209, 213, 219];
const LAND: RGB = [217, 201, 163];
const WHITE: RGB = [255, 255, 255];

// ---- canvas (internal 2048x2048, coordinates in 1024-space) ----
const buf = new Uint8Array(IW * IH * 3);
for (let i = 0; i < IW * IH; i++) {
  buf[i * 3] = PAPER[0];
  buf[i * 3 + 1] = PAPER[1];
  buf[i * 3 + 2] = PAPER[2];
}

function px(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= IW || y >= IH) return;
  const i = (y * IW + x) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

// Filled rectangle; x, y, w, h in 1024-space.
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x * SS));
  const y0 = Math.max(0, Math.round(y * SS));
  const x1 = Math.min(IW, Math.round((x + w) * SS));
  const y1 = Math.min(IH, Math.round((y + h) * SS));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * IW + xx) * 3;
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
    }
  }
}

function hline(x: number, y: number, w: number, c: RGB, t = 1): void {
  fillRect(x, y - t / 2, w, t, c);
}

function vline(x: number, y: number, h: number, c: RGB, t = 1): void {
  fillRect(x - t / 2, y, t, h, c);
}

// Rectangle outline; t in 1024-space pixels.
function rect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}

// Thick line (Bresenham, square brush); t in 1024-space pixels.
function line(x1: number, y1: number, x2: number, y2: number, c: RGB, t = 1): void {
  const X1 = Math.round(x1 * SS);
  const Y1 = Math.round(y1 * SS);
  const X2 = Math.round(x2 * SS);
  const Y2 = Math.round(y2 * SS);
  const ti = Math.max(1, Math.round(t * SS));
  const r = Math.floor(ti / 2);
  const dx = Math.abs(X2 - X1);
  const dy = Math.abs(Y2 - Y1);
  const sx = X1 < X2 ? 1 : -1;
  const sy = Y1 < Y2 ? 1 : -1;
  let err = dx - dy;
  let x = X1;
  let y = Y1;
  for (let guard = 0; guard < 100000; guard++) {
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) px(x + ox, y + oy, c);
    }
    if (x === X2 && y === Y2) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  const R = Math.round(r * SS);
  const CX = Math.round(cx * SS);
  const CY = Math.round(cy * SS);
  for (let y = -R; y <= R; y++) {
    const half = Math.floor(Math.sqrt(R * R - y * y));
    for (let x = -half; x <= half; x++) px(CX + x, CY + y, c);
  }
}

function ringCircle(cx: number, cy: number, r: number, c: RGB, t = 1): void {
  const R = Math.round(r * SS);
  const CX = Math.round(cx * SS);
  const CY = Math.round(cy * SS);
  const ti = Math.max(1, Math.round(t * SS));
  for (let a = 0; a < 360; a += 1) {
    const rad = (a * Math.PI) / 180;
    for (let k = 0; k < ti; k++) {
      const rr = R - k;
      px(Math.round(CX + rr * Math.cos(rad)), Math.round(CY + rr * Math.sin(rad)), c);
    }
  }
}

// ---- stroke font ----
//
// Each glyph is a list of segments on a 5-wide by 9-tall grid
// (x 0-4, y 0-8; cap top 0, baseline 6, descenders to 8), written as
// space-separated 4-digit codes x1y1x2y2. A degenerate segment (same
// point twice) draws a dot. Advance is 6 units, space is 4 units.
const GLYPHS: Record<string, string> = {
  A: '0620 2046 1434',
  B: '0006 0030 0333 0636 3041 4142 4233 3344 4445 4536',
  C: '4010 1001 0105 0516 1646',
  D: '0006 0030 3041 4145 4536 3606',
  E: '0006 0040 0333 0646',
  F: '0006 0040 0333',
  G: '4010 1001 0105 0516 1646 4644 4424',
  H: '0006 4046 0343',
  I: '0040 2026 0646',
  J: '1040 4046 4616 1605',
  K: '0006 4003 0346',
  L: '0006 0646',
  M: '0006 0022 2240 4046',
  N: '0006 0046 4046',
  O: '1030 3041 4145 4535 3501 0110',
  P: '0006 0030 3041 4143 4303',
  Q: '1030 3041 4145 4535 3501 0110 3446',
  R: '0006 0030 3041 4143 4303 0346',
  S: '3010 1001 0103 0333 3344 4446 4616',
  T: '0040 2026',
  U: '0005 0516 1636 3645 4540',
  V: '0024 2440',
  W: '0006 0624 2446 4640',
  X: '0046 4006',
  Y: '0023 4023 2326',
  Z: '0040 4006 0646',
  a: '1232 3243 4346 4616 1605 0503 0312',
  b: '0006 0333 3344 4446 4616 1605',
  c: '3212 1203 0305 0516 1636',
  d: '1232 3243 4346 4616 1605 0503 0312 4046',
  e: '3212 1203 0305 0516 1636 0444 4433',
  f: '1120 2026 0333',
  g: '1232 3243 4346 4616 1605 0503 0312 4448 4838',
  h: '0006 0323 2334 3446',
  i: '2020 2226',
  j: '3030 3238 3828',
  k: '0006 4204 0446',
  l: '2026',
  m: '0206 2226 4346 0222 2243',
  n: '0206 0222 2243 4346',
  o: '1232 3243 4345 4536 3616 1605 0503 0312',
  p: '0208 0333 3344 4446 4616 1605',
  q: '1232 3243 4346 4616 1605 0503 0312 4248',
  r: '0206 0232 3243',
  s: '3212 1203 0304 0334 3445 4546 4616',
  t: '2126 0333 2636',
  u: '0205 0516 1636 3645 4542',
  v: '0224 2442',
  w: '0206 0624 2446 4642',
  x: '0246 4206',
  y: '0224 2442 2428 2818',
  z: '0242 4206 0646',
  '0': '1030 3041 4145 4535 3501 0110',
  '1': '1120 2026 1636',
  '2': '1030 3041 4142 4233 3306 0646',
  '3': '0030 3041 4142 4233 3344 4445 4536 3606',
  '4': '3004 0444 3036',
  '5': '0040 0003 0333 3344 4445 4536 3606',
  '6': '4020 2011 1103 0305 0516 1636 3644 4433 3313',
  '7': '0040 4016',
  '8': '1030 3041 4142 4233 3313 1302 0201 0110 3344 4445 4536 3616 1605 0504 0413',
  '9': '1030 3041 4143 4333 3313 1302 0201 0110 4346 4636',
  '.': '2626',
  ',': '2626 2637',
  ':': '2222 2525',
  ';': '2222 2526 2637',
  "'": '2012',
  '"': '2012 4012',
  '!': '2024 2626',
  '?': '1030 3041 4142 4233 3324 2425 2626',
  '-': '0343',
  '(': '3021 2103 0115 1536',
  ')': '1021 2133 3325 2516',
  '/': '0640',
  '%': '0640 1111 3333',
  $: '2026 4111 1102 0203 0333 3444 4445 4515',
  '°': '2030 3041 4142 4232 3222 2221 2120',
  '+': '2125 0343',
  '=': '0242 0245',
  '•': '3333',
  _: '0646',
  '|': '2026',
  '\\': '0046',
};

const CHAR_ADV = 6; // glyph advance, in font units
const SPACE_ADV = 4; // space advance, in font units

function textWidth(text: string, scale: number, tracking = 0): number {
  let w = 0;
  for (const ch of text) {
    w += (ch === ' ' ? SPACE_ADV : CHAR_ADV) * scale + tracking;
  }
  return w - tracking;
}

// Draw text; x, y are the top-left of the cap-height row, in 1024-space.
function drawText(x: number, y: number, text: string, scale: number, c: RGB, tracking = 0): void {
  const t = Math.max(1, Math.round(scale * SS * 0.65));
  let cx = x;
  for (const ch of text) {
    if (ch !== ' ') {
      const segs = GLYPHS[ch];
      if (segs === undefined) throw new Error(`main.ts: no glyph for ${JSON.stringify(ch)} in ${JSON.stringify(text)}`);
      for (const seg of segs.split(' ')) {
        const x1 = Number(seg[0]);
        const y1 = Number(seg[1]);
        const x2 = Number(seg[2]);
        const y2 = Number(seg[3]);
        line(cx + x1 * scale, y + y1 * scale, cx + x2 * scale, y + y2 * scale, c, t / SS);
      }
    }
    cx += (ch === ' ' ? SPACE_ADV : CHAR_ADV) * scale + tracking;
  }
}

function drawTextCentered(cx: number, y: number, text: string, scale: number, c: RGB, tracking = 0): void {
  drawText(cx - textWidth(text, scale, tracking) / 2, y, text, scale, c, tracking);
}

function drawTextRight(x: number, y: number, text: string, scale: number, c: RGB, tracking = 0): void {
  drawText(x - textWidth(text, scale, tracking), y, text, scale, c, tracking);
}

// Greedy word wrap; returns lines that fit maxWidth (1024-space).
function wrapText(text: string, maxWidth: number, scale: number, tracking = 0): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const trial = cur === '' ? w : `${cur} ${w}`;
    if (textWidth(trial, scale, tracking) <= maxWidth || cur === '') {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

function drawLines(x: number, y: number, lines: string[], scale: number, c: RGB, lineH: number, tracking = 0): void {
  lines.forEach((ln, i) => drawText(x, y + i * lineH, ln, scale, c, tracking));
}

// ---- PNG encode (stdlib zlib) ----

const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// Downsample the 2x buffer to 1024x1024 and encode a PNG.
function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * IW + (x * SS + dx)) * 3;
          r += buf[i]!;
          g += buf[i + 1]!;
          b += buf[i + 2]!;
        }
      }
      const o = y * (1 + W * 3) + 1 + x * 3;
      raw[o] = Math.round(r / (SS * SS));
      raw[o + 1] = Math.round(g / (SS * SS));
      raw[o + 2] = Math.round(b / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// Same gates the old entry checked: byte cap, pixel cap, complete PNG.
function checkPicture(b: Buffer): string[] {
  const found: string[] = [];
  if (b.length > MAX_BYTES) {
    found.push(`picture cap: entry.png is ${b.length.toLocaleString('en-US')} bytes (max ${MAX_BYTES.toLocaleString('en-US')})`);
  }
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || !pngSig.every((v, i) => b[i] === v) || b.toString('ascii', 12, 16) !== 'IHDR') {
    found.push('picture: entry.png is not a PNG');
    return found;
  }
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  if (w > W || h > H) found.push(`picture cap: entry.png is ${w}x${h} pixels (max ${W}x${H})`);
  if (b.toString('ascii', b.length - 8, b.length - 4) !== 'IEND') {
    found.push('picture: entry.png looks truncated (no IEND chunk)');
  }
  return found;
}

// ---- badges ----

type Status = 'CONFIRMED' | 'OFFICIAL' | 'REPORTED' | 'CLAIM';
const BADGE_COLOR: Record<Status, RGB> = {
  CONFIRMED: GREEN,
  OFFICIAL: BLUE,
  REPORTED: AMBER,
  CLAIM: RED,
};

// Small pill: white status text on a colored rectangle.
function drawBadge(x: number, y: number, status: Status): number {
  const pad = 5;
  const h = 15;
  const w = textWidth(status, 1.5) + pad * 2;
  fillRect(x, y, w, h, BADGE_COLOR[status]);
  drawText(x + pad, y + 2.5, status, 1.5, WHITE);
  return w;
}

// ---- story data (29 stories, all dated Friday 4 December 2026) ----

interface Story {
  n: number;
  kicker: string;
  headline: string;
  body: string;
  source: string;
  status: Status;
  pin: [number, number]; // map grid col, row (68 x 28)
}

const BIG: Story[] = [
  {
    n: 1,
    kicker: 'UKRAINE - WAR',
    headline: 'KYIV MOURNS 13 KILLED IN STRIKES',
    body: "Kyiv mourns 13 killed in strikes on 2-3 Dec. Berlin summons Moscow's envoy; more IRIS-T missiles pledged.",
    source: 'Reuters',
    status: 'CONFIRMED',
    pin: [40, 5],
  },
  {
    n: 2,
    kicker: 'US - JOBS',
    headline: 'US PAYROLLS FALL 6,000 IN NOVEMBER',
    body: 'Payrolls fall 6,000 in Nov, far short of the 90,000 forecast. Jobless rate 4.0%; claims at a 57-year low.',
    source: 'BLS • Reuters',
    status: 'OFFICIAL',
    pin: [19, 8],
  },
  {
    n: 3,
    kicker: 'IRAN - HORMUZ',
    headline: 'IRAN CLAIMS 3 MORE TANKERS HIT MINES',
    body: 'Guards claim three tankers exploded overnight; no ship named. A US blockade has turned back 160 vessels.',
    source: 'Reuters',
    status: 'CLAIM',
    pin: [45, 10],
  },
];

const SMALL: Story[] = [
  {
    n: 4,
    kicker: 'INDIA - ECONOMY',
    headline: 'India hikes repo rate to 6%',
    body: 'Repo rate up to 6%; growth outlook raised to 7.5%.',
    source: 'Reuters',
    status: 'OFFICIAL',
    pin: [49, 10],
  },
  {
    n: 5,
    kicker: 'US - TECH',
    headline: 'Huang admits chip smuggling',
    body: 'Admits AI chips were smuggled to China in the Senate.',
    source: 'Reuters',
    status: 'CONFIRMED',
    pin: [11, 8],
  },
  {
    n: 6,
    kicker: 'N. KOREA - CHINA',
    headline: 'Kim home by train at dawn',
    body: 'Home by armoured train at dawn after his China visit.',
    source: 'KCNA',
    status: 'CONFIRMED',
    pin: [55, 7],
  },
  {
    n: 7,
    kicker: 'PHILIPPINES',
    headline: 'Sara Duterte takes the stand',
    body: 'VP testifies at her own impeachment trial in Manila.',
    source: 'Philstar',
    status: 'CONFIRMED',
    pin: [57, 13],
  },
  {
    n: 8,
    kicker: 'SAUDI ARABIA',
    headline: 'Saudis down Houthi missile',
    body: 'Missile downed over Riyadh for a second night running.',
    source: 'Yahoo',
    status: 'REPORTED',
    pin: [41, 12],
  },
  {
    n: 9,
    kicker: 'ITALY - LABOUR',
    headline: 'Italy strike stops trains',
    body: 'Unions walk out; trains, ports and schools hit.',
    source: 'Particle',
    status: 'CONFIRMED',
    pin: [36, 7],
  },
  {
    n: 10,
    kicker: 'AUSTRALIA',
    headline: "Sydney's first big heatwave",
    body: 'Total fire bans; 41.7° at Sydney Airport.',
    source: 'SMH',
    status: 'CONFIRMED',
    pin: [63, 23],
  },
  {
    n: 11,
    kicker: 'US - MARKETS',
    headline: 'AI stocks slide on OpenAI',
    body: 'WSJ: OpenAI revenue about 20% below its internal goal.',
    source: 'WSJ',
    status: 'REPORTED',
    pin: [21, 6],
  },
  {
    n: 12,
    kicker: 'KOREA - MARKETS',
    headline: 'Kospi tumbles 5% in a day',
    body: 'Down 5% to 5,241; Nikkei off 2.7% as AI fears spread.',
    source: 'JoongAng',
    status: 'CONFIRMED',
    pin: [57, 9],
  },
  {
    n: 13,
    kicker: 'US - COURTS',
    headline: 'Bolton jailed for six months',
    body: 'Six months in prison and a $2.25m fine over secrets.',
    source: 'AP',
    status: 'CONFIRMED',
    pin: [22, 9],
  },
];

interface AlsoItem {
  n: number;
  headline: string;
  source: string;
  status: Status;
}

const ALSO: AlsoItem[] = [
  { n: 14, headline: 'Yoon term cut to 23 years', source: 'Reuters', status: 'CONFIRMED' },
  { n: 15, headline: 'Nepal flood toll hits 5,366', source: 'IBC', status: 'CONFIRMED' },
  { n: 16, headline: 'El Nino strongest on record', source: 'WMO', status: 'REPORTED' },
  { n: 17, headline: 'Bitcoin sinks below $50,000', source: 'AP', status: 'REPORTED' },
  { n: 18, headline: 'Brent $91.44, down 1.6%', source: 'Yahoo', status: 'CONFIRMED' },
  { n: 19, headline: 'F1 Abu Dhabi practice opens', source: 'AP', status: 'CONFIRMED' },
  { n: 20, headline: 'Mercosur summit in Montevideo', source: 'MercoPress', status: 'CONFIRMED' },
  { n: 21, headline: 'Farewell to Chameleone', source: 'Tuko', status: 'CONFIRMED' },
  { n: 22, headline: 'Chess: Sindarov leads 5-3', source: 'Chess.com', status: 'CONFIRMED' },
  { n: 23, headline: 'Ethiopia turns presidential', source: 'AP', status: 'CONFIRMED' },
  { n: 24, headline: 'Vucic party boycotts vote', source: 'euronews', status: 'CONFIRMED' },
  { n: 25, headline: 'Woolworths misled shoppers', source: 'AAP', status: 'CONFIRMED' },
  { n: 26, headline: 'Syria navy chief killed', source: 'AFP', status: 'CLAIM' },
  { n: 27, headline: 'Rubio to meet European aides', source: 'Reuters', status: 'REPORTED' },
  { n: 28, headline: 'Hanukkah first candle lit', source: 'AP', status: 'CONFIRMED' },
  { n: 29, headline: 'COSAFA U-17 cup opens', source: 'COSAFA', status: 'CONFIRMED' },
];

const NUMBERS: [string, string][] = [
  ['-6,000', 'US jobs added'],
  ['4.0%', 'US jobless rate'],
  ['5,366', 'Nepal flood dead'],
  ['6%', 'India repo rate'],
  ['41.7°C', 'Sydney Airport'],
];

// World map land runs: per row (0-27), [colStart, colEnd] pairs on a 68-col grid.
const MAP_ROWS: [number, number][][] = [
  [[8, 15], [20, 22], [42, 63]],
  [[3, 6], [7, 16], [20, 22], [37, 39], [41, 64]],
  [[3, 6], [7, 16], [19, 21], [36, 38], [39, 65]],
  [[6, 17], [19, 20], [36, 38], [39, 65]],
  [[7, 17], [33, 39], [40, 65]],
  [[7, 17], [33, 39], [42, 62]],
  [[8, 17], [33, 39], [42, 60]],
  [[8, 17], [33, 38], [40, 44], [45, 58], [60, 61]],
  [[9, 18], [33, 38], [40, 46], [50, 57], [59, 61]],
  [[9, 18], [31, 39], [41, 46], [48, 57]],
  [[9, 12], [31, 40], [41, 45], [47, 50], [52, 57]],
  [[10, 13], [31, 40], [42, 44], [47, 49], [52, 56]],
  [[11, 13], [32, 40], [48, 48], [53, 56]],
  [[19, 26], [32, 39], [53, 58]],
  [[19, 26], [33, 38], [54, 58]],
  [[19, 26], [34, 38], [55, 59]],
  [[20, 26], [35, 38], [56, 62]],
  [[20, 25], [35, 37], [60, 63]],
  [[20, 24], [35, 37], [57, 63]],
  [[21, 24], [36, 37], [56, 64]],
  [[21, 23], [56, 64]],
  [[21, 23], [57, 64], [65, 66]],
  [[22, 23], [58, 63], [65, 65]],
  [[22, 23]],
  [[22, 22]],
  [[22, 22]],
  [],
  [],
];

// ---- drawn scenes (flat vector illustrations, no photographs) ----

const SKY: RGB = [219, 234, 254];
const SLATE: RGB = [51, 65, 85];
const STEEL: RGB = [100, 116, 139];
const SAND: RGB = [254, 243, 199];
const MIST: RGB = [241, 245, 249];
const SEA: RGB = [37, 99, 235];
const WOOD: RGB = [146, 64, 14];
const LEAF: RGB = [20, 83, 45];
const SUN: RGB = [249, 115, 22];
const GOLDL: RGB = [251, 191, 36];

function sceneKyiv(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  fillCircle(x + 40, y + 12, 6, WHITE);
  fillCircle(x + 58, y + 10, 8, WHITE);
  fillCircle(x + 252, y + 14, 7, WHITE);
  const b: [number, number, number][] = [
    [18, 30, 26], [48, 22, 20], [72, 34, 30], [106, 26, 24],
    [198, 30, 26], [228, 20, 22], [254, 32, 28], [286, 28, 22],
  ];
  for (const [bx, by, bw] of b) fillRect(x + bx, y + by, bw, h - by, SLATE);
  fillRect(x + 56, y + 28, 4, 5, GOLDL);
  fillRect(x + 84, y + 40, 4, 5, GOLDL);
  fillRect(x + 114, y + 32, 4, 5, GOLDL);
  fillRect(x + 236, y + 26, 4, 5, GOLDL);
  fillRect(x + 264, y + 38, 4, 5, GOLDL);
  vline(x + 160, y + 8, h - 8, INK, 2);
  fillRect(x + 160, y + 14, 22, 7, [37, 99, 235]);
  fillRect(x + 160, y + 21, 22, 7, [250, 204, 21]);
}

function sceneJobs(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, MIST);
  hline(x + 24, y + 40, w - 48, INK, 2);
  const heights = [30, 26, 22, 18];
  heights.forEach((bh, i) => {
    fillRect(x + 30 + i * 38, y + 40 - bh, 24, bh, STEEL);
  });
  fillRect(x + 30 + 4 * 38, y + 40, 24, 12, RED);
  line(x + 250, y + 12, x + 292, y + 34, RED, 3);
  line(x + 292, y + 34, x + 280, y + 34, RED, 3);
  line(x + 292, y + 34, x + 292, y + 22, RED, 3);
}

function sceneHormuz(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, 22, SKY);
  fillRect(x, y + 22, w, h - 22, SEA);
  hline(x + 12, y + 30, 30, WHITE, 1);
  hline(x + 240, y + 40, 30, WHITE, 1);
  hline(x + 120, y + 50, 30, WHITE, 1);
  fillRect(x + 55, y + 22, 20, 8, SUN);
  fillRect(x + 80, y + 22, 20, 8, GREEN);
  fillRect(x + 105, y + 22, 20, 8, GOLDL);
  fillRect(x + 165, y + 20, 18, 10, WHITE);
  fillRect(x + 40, y + 30, 150, 12, [31, 41, 55]);
  fillRect(x + 40, y + 42, 150, 3, RED);
  fillCircle(x + 232, y + 16, 8, SUN);
  fillCircle(x + 232, y + 16, 4, GOLDL);
  line(x + 232, y + 2, x + 232, y + 30, RED, 2);
  line(x + 218, y + 16, x + 246, y + 16, RED, 2);
  fillCircle(x + 214, y + 8, 5, STEEL);
  fillCircle(x + 244, y + 6, 6, STEEL);
}

function sceneBank(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SAND);
  line(x + 30, y + 18, x + 90, y + 6, WOOD, 2);
  line(x + 90, y + 6, x + 150, y + 18, WOOD, 2);
  fillRect(x + 30, y + 16, 120, 4, WOOD);
  for (const cx of [40, 70, 100, 130]) fillRect(x + cx, y + 20, 8, 24, [120, 113, 108]);
  fillRect(x + 30, y + 44, 120, 8, [120, 113, 108]);
  line(x + 200, y + 44, x + 262, y + 14, RED, 3);
  line(x + 262, y + 14, x + 248, y + 14, RED, 3);
  line(x + 262, y + 14, x + 262, y + 28, RED, 3);
  fillRect(x + 200, y + 40, 10, 6, STEEL);
  fillRect(x + 216, y + 34, 10, 12, STEEL);
  fillRect(x + 232, y + 28, 10, 18, STEEL);
}

function sceneChip(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [224, 231, 255]);
  fillRect(x + 120, y + 12, 60, 32, [31, 41, 55]);
  fillRect(x + 132, y + 20, 36, 16, [55, 65, 81]);
  for (const px2 of [128, 144, 160, 172]) {
    fillRect(x + px2, y + 6, 5, 6, GOLDL);
    fillRect(x + px2, y + 44, 5, 6, GOLDL);
  }
  for (const py of [18, 28, 38]) {
    fillRect(x + 112, y + py, 8, 5, GOLDL);
    fillRect(x + 180, y + py, 8, 5, GOLDL);
  }
  line(x + 210, y + 42, x + 248, y + 12, RED, 3);
  line(x + 248, y + 12, x + 234, y + 12, RED, 3);
  line(x + 248, y + 12, x + 248, y + 26, RED, 3);
}

function sceneTrain(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [224, 242, 254]);
  hline(x + 20, y + 46, w - 40, INK, 2);
  hline(x + 20, y + 52, w - 40, INK, 2);
  fillRect(x + 60, y + 16, 180, 28, LEAF);
  fillRect(x + 60, y + 16, 180, 4, [22, 101, 52]);
  for (const wx of [72, 104, 136, 168, 200]) fillRect(x + wx, y + 22, 16, 10, [186, 230, 253]);
  fillCircle(x + 90, y + 48, 5, INK);
  fillCircle(x + 210, y + 48, 5, INK);
  fillRect(x + 240, y + 16, 6, 28, GOLDL);
}

function sceneGavel(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, MIST);
  fillRect(x + 130, y + 42, 60, 8, WOOD);
  fillRect(x + 118, y + 18, 46, 12, WOOD);
  line(x + 164, y + 24, x + 202, y + 44, WOOD, 4);
  hline(x + 110, y + 12, 20, STEEL, 2);
  hline(x + 210, y + 12, 20, STEEL, 2);
}

function sceneMissile(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  fillCircle(x + 60, y + 12, 6, WHITE);
  fillCircle(x + 76, y + 10, 8, WHITE);
  fillRect(x + 150, y + 18, 10, 26, WHITE);
  line(x + 150, y + 18, x + 155, y + 8, RED, 2);
  line(x + 160, y + 18, x + 155, y + 8, RED, 2);
  fillRect(x + 146, y + 40, 18, 4, RED);
  vline(x + 155, y + 44, 8, STEEL, 2);
  fillCircle(x + 224, y + 14, 7, SUN);
  fillCircle(x + 224, y + 14, 4, GOLDL);
  line(x + 224, y + 2, x + 224, y + 26, RED, 2);
  line(x + 212, y + 14, x + 236, y + 14, RED, 2);
}

function sceneStrike(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, MIST);
  fillRect(x + 110, y + 14, 90, 32, [31, 41, 55]);
  fillRect(x + 120, y + 20, 70, 12, [186, 230, 253]);
  fillCircle(x + 126, y + 40, 3, GOLDL);
  fillCircle(x + 184, y + 40, 3, GOLDL);
  line(x + 100, y + 50, x + 210, y + 8, RED, 4);
}

function sceneSun(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SAND);
  fillCircle(x + 90, y + 26, 12, SUN);
  for (let a = 0; a < 8; a++) {
    const rad = (a * Math.PI) / 4;
    line(x + 90 + 16 * Math.cos(rad), y + 26 + 16 * Math.sin(rad), x + 90 + 23 * Math.cos(rad), y + 26 + 23 * Math.sin(rad), SUN, 2);
  }
  fillRect(x + 220, y + 12, 10, 30, WHITE);
  rect(x + 220, y + 12, 10, 30, INK, 1);
  fillRect(x + 222, y + 26, 6, 14, RED);
  fillCircle(x + 225, y + 44, 7, RED);
}

function sceneAI(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, MIST);
  fillRect(x + 20, y + 30, 24, 24, [31, 41, 55]);
  for (const px2 of [26, 34, 42]) {
    fillRect(x + px2, y + 26, 4, 4, GOLDL);
    fillRect(x + px2, y + 52, 4, 4, GOLDL);
  }
  vline(x + 80, y + 10, 40, INK, 2);
  hline(x + 80, y + 50, w - 100, INK, 2);
  line(x + 90, y + 16, x + 140, y + 24, RED, 3);
  line(x + 140, y + 24, x + 190, y + 20, RED, 3);
  line(x + 190, y + 20, x + 250, y + 36, RED, 3);
  line(x + 250, y + 36, x + 292, y + 46, RED, 3);
  line(x + 292, y + 46, x + 280, y + 46, RED, 3);
  line(x + 292, y + 46, x + 292, y + 34, RED, 3);
}

function sceneCandles(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, MIST);
  hline(x + 24, y + 28, w - 48, INK, 2);
  // [x, bodyTop, bodyHeight, color]; green bodies rise to the line, red fall below it.
  const candles: [number, number, number, RGB][] = [
    [40, 14, 14, GREEN], [80, 10, 18, GREEN], [120, 28, 12, RED], [160, 16, 12, GREEN], [200, 28, 18, RED],
  ];
  for (const [cx, top, bh, col] of candles) {
    vline(x + cx + 9, y + top - 6, 6, INK, 1);
    vline(x + cx + 9, y + top + bh, 6, INK, 1);
    fillRect(x + cx, y + top, 18, bh, col);
  }
}

function sceneBars(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [229, 231, 235]);
  for (let i = 0; i < 5; i++) fillRect(x + 60 + i * 22, y + 8, 10, 40, [31, 41, 55]);
  ringCircle(x + 210, y + 26, 8, GOLD, 2);
  fillRect(x + 198, y + 26, 24, 18, GOLD);
  fillRect(x + 208, y + 32, 4, 6, INK);
}

const SCENES: Record<number, (x: number, y: number, w: number, h: number) => void> = {
  1: sceneKyiv,
  2: sceneJobs,
  3: sceneHormuz,
  4: sceneBank,
  5: sceneChip,
  6: sceneTrain,
  7: sceneGavel,
  8: sceneMissile,
  9: sceneStrike,
  10: sceneSun,
  11: sceneAI,
  12: sceneCandles,
  13: sceneBars,
};

// ---- layout ----

const MX = 22; // left margin
const RX = 1002; // right edge
const CW = RX - MX; // content width 980

function drawNumberBadge(x: number, y: number, n: number): void {
  fillRect(x, y, 20, 20, RED);
  const s = String(n);
  const scale = n < 10 ? 1.5 : 1.2;
  drawText(x + (20 - textWidth(s, scale)) / 2, y + (20 - 7 * scale) / 2, s, scale, WHITE);
}

function drawSourceBadgeRow(x: number, y: number, w: number, source: string, status: Status): void {
  drawText(x, y + 2, source, 1.5, GRAY);
  const bw = textWidth(status, 1.5) + 10;
  drawBadge(x + w - bw, y, status);
}

function drawBigCard(x: number, y: number, w: number, h: number, s: Story): void {
  rect(x, y, w, h, INK, 1);
  SCENES[s.n]!(x + 1, y + 1, w - 2, 52);
  hline(x, y + 53, w, INK, 1);
  // Number circle at the top-left corner, like the small cards' badges.
  fillCircle(x + 18, y + 18, 11, RED);
  ringCircle(x + 18, y + 18, 11, WHITE, 1);
  const num = String(s.n);
  drawText(x + 18 - textWidth(num, 1.5) / 2, y + 18 - (7 * 1.5) / 2, num, 1.5, WHITE);
  drawText(x + 8, y + 59, s.kicker, 1.75, RED, 1);
  const head = wrapText(s.headline, w - 16, 2.75);
  drawLines(x + 8, y + 74, head, 2.75, INK, 25);
  const body = wrapText(s.body, w - 16, 1.75);
  drawLines(x + 8, y + 128, body, 1.75, SOFT, 16);
  drawSourceBadgeRow(x + 8, y + 198, w - 16, s.source, s.status);
}

function drawSmallCard(x: number, y: number, w: number, h: number, s: Story): void {
  rect(x, y, w, h, INK, 1);
  drawNumberBadge(x + 8, y + 8, s.n);
  drawText(x + 34, y + 12, s.kicker, 1.5, RED);
  const head = wrapText(s.headline, w - 16, 2);
  drawLines(x + 8, y + 34, head, 2, INK, 18);
  const body = wrapText(s.body, w - 16, 1.5);
  drawLines(x + 8, y + 74, body, 1.5, SOFT, 13.5);
  drawSourceBadgeRow(x + 8, y + 116, w - 16, s.source, s.status);
}

function drawMap(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, INK, 1);
  drawTextCentered(x + w / 2, y + 10, 'WHERE IT HAPPENED - PINS 1-13', 2, INK, 1);
  hline(x + 8, y + 30, w - 16, RULE, 1);
  const mapX = x + 8;
  const mapY = y + 36;
  const cell = (w - 16) / 68;
  const mapH = 28 * cell;
  for (let r = 0; r < 28; r++) {
    for (const [c0, c1] of MAP_ROWS[r]!) {
      fillRect(mapX + c0 * cell, mapY + r * cell, (c1 - c0 + 1) * cell, cell, LAND);
    }
  }
  for (const s of [...BIG, ...SMALL]) {
    const [col, row] = s.pin;
    const cx = mapX + (col + 0.5) * cell;
    const cy = mapY + (row + 0.5) * cell;
    fillCircle(cx, cy, 6.5, RED);
    ringCircle(cx, cy, 6.5, WHITE, 1);
    const num = String(s.n);
    const scale = s.n < 10 ? 1.4 : 1.1;
    drawText(cx - textWidth(num, scale) / 2, cy - (7 * scale) / 2, num, scale, WHITE);
  }
  drawTextCentered(x + w / 2, y + h - 48, 'Pins 1-13 match the numbered stories.', 1.5, GRAY);
  drawTextCentered(x + w / 2, y + h - 33, 'Six continents, one day.', 1.5, GRAY);
  drawTextCentered(x + w / 2, y + h - 18, 'Pin positions are approximate.', 1.5, GRAY);
}

function drawAlso(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, INK, 1);
  drawTextCentered(x + w / 2, y + 10, 'ALSO ON FRIDAY 4 DECEMBER - 16 MORE', 2, INK, 1);
  hline(x + 8, y + 30, w - 16, RULE, 1);
  const colW = (w - 20) / 2;
  const colX = [x + 10, x + 10 + colW];
  ALSO.forEach((item, i) => {
    const col = Math.floor(i / 8);
    const row = i % 8;
    const ix = colX[col]!;
    const iy = y + 26 + row * 28;
    drawText(ix, iy, `${item.n}`, 1.5, RED);
    drawText(ix + 27, iy, item.headline, 1.5, INK);
    drawText(ix + 27, iy + 14, item.source, 1.5, GRAY);
    const sw = textWidth(item.source, 1.5);
    drawText(ix + 27 + sw, iy + 14, ' • ', 1.5, GRAY);
    drawText(ix + 27 + sw + textWidth(' • ', 1.5), iy + 14, item.status, 1.5, BADGE_COLOR[item.status]);
    void colW;
  });
}

// ---- main ----

function main(): void {
  rect(10, 10, W - 20, H - 20, INK, 2);

  // Masthead.
  fillRect(MX, 22, CW, 100, NAVY);
  drawTextCentered(MX + CW / 2, 30, 'THE WORLD IN ONE DAY', 2, GOLD, 4);
  drawTextCentered(MX + CW / 2, 48, 'Friday 4 December 2026', 6, WHITE);
  drawTextCentered(
    MX + CW / 2,
    98,
    'Kyiv mourns 13 dead • US payrolls fall 6,000 • Iran claims more tankers hit • Bolton jailed',
    1.5,
    NAVY_LIGHT,
  );
  fillRect(MX, 122, CW, 3, RED);

  // Numbers strip.
  drawText(MX, 138, 'FRIDAY', 2, INK, 1);
  drawText(MX, 154, 'IN NUMBERS', 2, INK, 1);
  vline(MX + 144, 132, 48, RULE, 1);
  const cellW = (RX - (MX + 150)) / NUMBERS.length;
  NUMBERS.forEach(([num, label], i) => {
    const cx = MX + 150 + i * cellW;
    if (i > 0) vline(cx, 132, 48, RULE, 1);
    drawText(cx + 10, 136, num, 3, num.startsWith('-') ? RED : INK);
    drawText(cx + 10, 162, label, 1.5, GRAY);
  });
  hline(MX, 184, CW, INK, 1);

  // Big cards.
  const bigW = 320;
  BIG.forEach((s, i) => {
    drawBigCard(MX + i * (bigW + 10), 188, bigW, 216, s);
  });

  // Small cards: 5 columns x 2 rows.
  const smallW = 188;
  SMALL.forEach((s, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    drawSmallCard(MX + col * (smallW + 10), 412 + row * 142, smallW, 134, s);
  });

  // Map + also list.
  drawMap(MX, 696, 380, 250);
  drawAlso(MX + 392, 696, CW - 392, 250);

  // Footer date check.
  fillRect(MX, 954, CW, 54, NAVY);
  drawTextCentered(
    MX + CW / 2,
    960,
    "DATE CHECK - NOT 4 DECEMBER: Bitcoin's first 14% plunge (3 Dec) • Gonzalez lands in Caracas (3 Dec)",
    1.5,
    WHITE,
  );
  drawTextCentered(
    MX + CW / 2,
    974,
    'Every story above happened or was first reported on Friday 4 December 2026 (any time zone).',
    1.5,
    NAVY_LIGHT,
  );
  drawTextCentered(
    MX + CW / 2,
    988,
    'Scenes drawn, not photos. CONFIRMED 2+ outlets • OFFICIAL authority • REPORTED one outlet • CLAIM unverified',
    1.5,
    NAVY_LIGHT,
  );

  const png = encodePng();
  const problems = checkPicture(png);
  if (problems.length > 0) {
    for (const line of problems) console.error(`main.ts: ${line}`);
    process.exitCode = 1;
    return;
  }
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  const target = join(outDir, 'entry.png');
  writeFileSync(target, png);
  const total = BIG.length + SMALL.length + ALSO.length;
  console.log(`main.ts: wrote ${target} (${png.length} bytes, ${total} stories, 1024x1024 PNG)`);
}

main();
