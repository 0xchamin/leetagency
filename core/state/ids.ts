import { randomBytes } from 'node:crypto'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // Crockford base32: no I, L, O, U

function encode(n: number, len: number): string {
  let out = ''
  for (let i = len - 1; i >= 0; i--) {
    out = ALPHABET[n % 32] + out
    n = Math.floor(n / 32)
  }
  return out
}

let lastMs = 0
let lastRandom = ''

/**
 * ULID-style identifier: time-sortable, collision-resistant, no dependency.
 *
 * Sortability is the point. Attempt and event IDs sort chronologically as
 * plain strings, so the episodic log can be ordered without parsing
 * timestamps — which matters once anything replays it (ADR 0006).
 *
 * Within the same millisecond the random suffix is incremented rather than
 * redrawn, so IDs minted in a tight loop still sort in creation order.
 */
export function newId(prefix: string): string {
  const now = Date.now()
  if (now === lastMs && lastRandom) {
    lastRandom = increment(lastRandom)
  } else {
    lastMs = now
    lastRandom = randomChars(16)
  }
  return `${prefix}_${encode(now, 10)}${lastRandom}`
}

function randomChars(len: number): string {
  const bytes = randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i]! % 32]
  return out
}

function increment(s: string): string {
  const chars = s.split('')
  for (let i = chars.length - 1; i >= 0; i--) {
    const idx = ALPHABET.indexOf(chars[i]!)
    if (idx < 31) {
      chars[i] = ALPHABET[idx + 1]!
      return chars.join('')
    }
    chars[i] = ALPHABET[0]!
  }
  return chars.join('') // wrapped; astronomically unlikely, still ordered
}
