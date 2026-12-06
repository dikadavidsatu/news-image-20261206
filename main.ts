// main.ts — delivery program for the 6 December 2026 edition of
// "The World — One Image Edition", entered in make.fun's
// news-image-20261206 ("Sum up 6 December's world news in one image").
//
// The picture is finished before this program ever runs: entry.png,
// sitting beside this file, is a 1024x1024 broadsheet front page for
// Sunday 6 December 2026. Its lead is Israel's strike in Gaza City
// killing Hamas military chief Nafez Sabih; below it, the first US
// military firing-squad execution since 1961 (Fort Hood gunman Nidal
// Hasan, in Texas) and the attack on the Reko Diq copper mine in
// Pakistan that killed hostages; the foot strip carries the burning
// tankers in the Strait of Hormuz, the F-16 down with its pilot
// rescued, the Russian strikes on Kyiv and Ukraine that killed 12,
// and Verstappen winning the Abu Dhabi Grand Prix. The image was
// composed offline, ahead of time, because the grading sandbox gives
// this program no network — and mounts the repository read-only
// besides. (Its bytes are a JPEG; the file keeps the name entry.png,
// which the rules allow: the format is told apart by the first bytes.)
//
// So delivery is the only job left, and this program keeps it plain:
// straight-line, fully synchronous code, node:fs sync calls plus a
// SHA-256 from node:crypto, standard library only.
//
//   * entry.png is located beside this script and read into memory
//     exactly once. Its byte length and SHA-256 are the reference
//     every later check compares against.
//   * The destination folder is $MAKEFUN_OUTPUT_DIR when that is set
//     to something non-empty, otherwise /output. It is created if
//     missing.
//   * The in-memory bytes are written to <folder>/entry.png. After
//     the write the landed file is read back and checked — same
//     length, same SHA-256 — and the run fails loudly if they differ,
//     so a partial or corrupted copy can never pass silently.
//   * The written file is left world-readable (mode 0644), because
//     the grader collects outputs as another user than the one this
//     program runs as.
//   * Nothing is written anywhere else, and nothing in the repository
//     is touched: the run is deterministic, so two runs write the
//     same bytes.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { createHash } from 'node:crypto';
import { chmodSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE_NAME = 'entry.png';
const DEST_NAME = 'entry.png';

const sourcePath = new URL(`./${SOURCE_NAME}`, import.meta.url);
const source = readFileSync(sourcePath);
const sourceHash = createHash('sha256').update(source).digest('hex');

const outDir = process.env.MAKEFUN_OUTPUT_DIR?.trim() ? process.env.MAKEFUN_OUTPUT_DIR : '/output';
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

const destPath = join(outDir, DEST_NAME);
writeFileSync(destPath, source);
chmodSync(destPath, 0o644);

const landed = readFileSync(destPath);
const landedHash = createHash('sha256').update(landed).digest('hex');
if (landed.length !== source.length || landedHash !== sourceHash) {
  throw new Error(
    `main.ts: ${DEST_NAME} failed verification after copy ` +
    `(expected ${source.length} bytes sha256:${sourceHash}, ` +
    `got ${landed.length} bytes sha256:${landedHash})`,
  );
}

console.log(`main.ts: copied ${SOURCE_NAME} (${source.length} bytes, sha256:${sourceHash}) to ${destPath}`);

// The gate's limits (reference/gate.json). The gate refuses a picture
// past them, not this program, which copies it either way; it names on
// stderr each limit entry.png is past, so a local run shows it before
// you submit. JPEG bytes are read through their frame header here.
for (const line of pictureRefusals(sourcePath, { max_bytes: 1048576, max_width: 1024, max_height: 1024 })) console.error(line);

// ---- picture refusals ----

/**
 * Each gate limit the picture at `file` is past, one line each, under a
 * line naming it: its bytes (`picture cap:`), its pixel size from the
 * PNG's IHDR or the JPEG's frame header, or no PNG or JPEG at all
 * (`picture:`); none when it is within them. The gate checks the whole
 * file besides (every PNG chunk, the JPEG's segments), so passing here
 * is no promise; it reads at most the file's first 4 MiB.
 */
function pictureRefusals(file: URL, limits: { max_bytes: number; max_width: number; max_height: number }): string[] {
  const fd = openSync(file, 'r');
  let bytes: number;
  let head: Buffer;
  try {
    bytes = fstatSync(fd).size;
    head = Buffer.alloc(Math.min(bytes, 4 * 1024 * 1024));
    head = head.subarray(0, readSync(fd, head, 0, head.length, 0));
  } finally {
    closeSync(fd);
  }
  const name = file.pathname.slice(file.pathname.lastIndexOf('/') + 1);
  const size = pictureSize(head);
  const found: string[] = [];
  if (bytes > limits.max_bytes) found.push(`picture cap: ${name} is ${bytes.toLocaleString('en-US')} bytes (max ${limits.max_bytes.toLocaleString('en-US')})`);
  if (size === null) found.push(`picture: ${name} is neither a PNG nor a JPEG whose size can be read (by its first bytes, whatever its name says)`);
  else if (size.width > limits.max_width || size.height > limits.max_height) found.push(`picture cap: ${name} is ${size.width}x${size.height} pixels (max ${limits.max_width}x${limits.max_height})`);
  else if (size.width < 1 || size.height < 1) found.push(`picture cap: ${name} is ${size.width}x${size.height} pixels (min 1x1)`);
  if (found.length === 0) return [];
  const facts = size === null ? `${bytes.toLocaleString('en-US')} bytes` : `${bytes.toLocaleString('en-US')} bytes, ${size.width}x${size.height} pixels`;
  return [`main.ts: copied ${name} (${facts}), but the gate refuses it (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`, ...found.map((line) => `  ${line}`)];
}

/** A PNG's or a JPEG's width and height in pixels from its first bytes, or null when they are neither. */
function pictureSize(b: Uint8Array): { width: number; height: number } | null {
  const u16 = (at: number): number => (b[at]! << 8) | b[at + 1]!;
  const u32 = (at: number): number => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 24 && png.every((v, i) => b[i] === v) && String.fromCharCode(...b.subarray(12, 16)) === 'IHDR') return { width: u32(16), height: u32(20) };
  if (b.length < 3 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  // A JPEG: its segments walked to the first frame header (SOF0 to SOF15 but DHT, JPG and DAC).
  let at = 2;
  while (at + 9 <= b.length && b[at] === 0xff) {
    const m = b[at + 1]!;
    if (m === 0xff) at += 1;
    else if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) at += 2;
    else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: u16(at + 7), height: u16(at + 5) };
    else if (m === 0xd9 || m === 0xda) return null;
    else at += 2 + u16(at + 2);
  }
  return null;
}
