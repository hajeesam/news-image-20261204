// news-image-20261204 entry (Node 22, standard library only).
//
// The entry image is the file entry.png beside this program: a newspaper
// front page summing up the world news of Friday 4 December 2026
// (25 stories, 6 continents, with a numbers strip, a world map and a
// date check). The program copies it to the grader's
// output directory. It runs with no network and writes the same bytes
// on every run, because it only copies a fixed file.
//
// The file is a JPEG by its first bytes (FFD8) even though its name stays
// entry.png; the competition rules allow a PNG or a JPEG under that name.
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 1048576;
const MAX_WIDTH = 1024;
const MAX_HEIGHT = 1024;

const here = new URL('.', import.meta.url);
const source = new URL('./entry.png', import.meta.url);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const target = join(outDir, 'entry.png');

const problems = checkPicture(readFileSync(source));
if (problems.length > 0) {
  for (const line of problems) console.error(`main.ts: ${line}`);
  process.exitCode = 1;
}
mkdirSync(outDir, { recursive: true });
copyFileSync(source, target);
console.log(`main.ts: wrote ${target} (${readFileSync(target).length} bytes)`);

// ---- picture check (own implementation) ----
//
// Returns one line per gate limit the picture is past: over the byte cap,
// over the pixel cap, neither a PNG nor a JPEG, or truncated (a PNG with
// no IEND chunk, a JPEG with no end-of-image marker). An empty list means
// the picture is within the limits the gate enforces on size and format;
// the gate still checks the whole file itself.
function checkPicture(buf: Buffer): string[] {
  const found: string[] = [];
  if (buf.length > MAX_BYTES) {
    found.push(`picture cap: entry.png is ${buf.length.toLocaleString('en-US')} bytes (max ${MAX_BYTES.toLocaleString('en-US')})`);
  }
  const size = pictureSize(buf);
  if (size === null) {
    found.push('picture: entry.png is neither a PNG nor a JPEG whose size can be read (by its first bytes, whatever its name says)');
    return found;
  }
  if (size.width > MAX_WIDTH || size.height > MAX_HEIGHT) {
    found.push(`picture cap: entry.png is ${size.width}x${size.height} pixels (max ${MAX_WIDTH}x${MAX_HEIGHT})`);
  }
  if (!pictureComplete(buf, size.kind)) {
    found.push(`picture: entry.png looks truncated (no ${size.kind === 'png' ? 'IEND chunk' : 'end-of-image marker'})`);
  }
  return found;
}

// Width and height from a PNG IHDR or the first JPEG frame header.
function pictureSize(b: Buffer): { width: number; height: number; kind: 'png' | 'jpeg' } | null {
  const u16 = (at: number): number => (b[at]! << 8) | b[at + 1]!;
  const u32 = (at: number): number => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 24 && pngSig.every((v, i) => b[i] === v) && b.toString('ascii', 12, 16) === 'IHDR') {
    return { width: u32(16), height: u32(20), kind: 'png' };
  }
  if (b.length < 3 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let at = 2;
  while (at + 9 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!;
    if (marker === 0xff) { at += 1; continue; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { at += 2; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: u16(at + 7), height: u16(at + 5), kind: 'jpeg' };
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    at += 2 + u16(at + 2);
  }
  return null;
}

// True when the file ends the way its format ends: a PNG whose chunk walk
// reaches IEND, or a JPEG whose last two bytes are the EOI marker.
function pictureComplete(b: Buffer, kind: 'png' | 'jpeg'): boolean {
  if (kind === 'jpeg') return b.length >= 2 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
  let at = 8;
  while (at + 12 <= b.length) {
    const len = ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
    const type = b.toString('ascii', at + 4, at + 8);
    if (type === 'IEND') return true;
    at += 12 + len;
  }
  return false;
}
