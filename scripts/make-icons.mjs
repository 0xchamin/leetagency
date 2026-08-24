#!/usr/bin/env node
/**
 * Generate the PWA icons into public/.
 *
 * Hand-rolled rather than pulled from an image library, for the same reason
 * .tooling/node exists (ADR 0007): the repo installs nothing it does not need,
 * and an icon is a few hundred bytes of geometry. Output is committed; this
 * script only has to run when the mark changes.
 *
 *   ./dev node scripts/make-icons.mjs
 */
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public')

const INK = [0x16, 0x1a, 0x21, 0xff]
const AMBER = [0xe8, 0xa3, 0x17, 0xff]

// ---- PNG encoding ----------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** rgba: Uint8Array of size*size*4 */
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8    // bit depth
  ihdr[9] = 6    // colour type: RGBA
  ihdr[10] = 0   // deflate
  ihdr[11] = 0   // adaptive filtering
  ihdr[12] = 0   // no interlace

  // Each scanline is prefixed with its filter byte. Filter 0 (none) keeps this
  // readable; deflate does the compressing.
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    const at = y * (size * 4 + 1)
    raw[at] = 0
    rgba.copy ? rgba.copy(raw, at + 1, y * size * 4, (y + 1) * size * 4)
      : Buffer.from(rgba).copy(raw, at + 1, y * size * 4, (y + 1) * size * 4)
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---- the mark --------------------------------------------------------

/**
 * An amber diamond on ink — the same ◆ the streak chip uses.
 *
 * Sized to 46% of the canvas so it sits well inside the 80% safe zone that
 * Android's maskable crop and iOS's squircle both assume. Supersampled 3×3,
 * since a hard-edged diamond at 192px looks like a staircase otherwise.
 */
function render(size) {
  const px = Buffer.alloc(size * size * 4)
  const c = (size - 1) / 2
  const r = size * 0.23
  const S = 3

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const px_ = x + (sx + 0.5) / S - 0.5
          const py_ = y + (sy + 0.5) / S - 0.5
          if (Math.abs(px_ - c) / r + Math.abs(py_ - c) / r <= 1) hits++
        }
      }
      const a = hits / (S * S)
      const at = (y * size + x) * 4
      for (let ch = 0; ch < 3; ch++) {
        px[at + ch] = Math.round(INK[ch] * (1 - a) + AMBER[ch] * a)
      }
      px[at + 3] = 0xff
    }
  }
  return px
}

mkdirSync(OUT, { recursive: true })

for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-icon.png', 180],
]) {
  const file = join(OUT, name)
  writeFileSync(file, encodePng(size, render(size)))
  console.log('wrote public/' + name + ' (' + size + '×' + size + ')')
}
