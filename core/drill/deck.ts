import type { Attempt } from '../state/schema'
import type { Mode, RepResult } from './types'

/**
 * Which scenarios may contribute reps.
 *
 * Only submitted ones. A session reveals decoy prose and expected verdicts, so
 * building a deck from a scenario still in progress would hand over the answer
 * to work the learner has not finished — the same failure the reference-unlock
 * guard in `submit` exists to prevent.
 *
 * This is also the structural answer to "won't the streak eat the gym?". The
 * deck is supplied by finished scenarios, so it thins out on its own if the
 * daily tier becomes the only thing being done.
 */
export function drillableSlugs(attempts: Attempt[]): string[] {
  const slugs = attempts
    .filter((a) => a.submittedAt !== null && a.verdict !== null)
    .map((a) => a.scenario)
  return [...new Set(slugs)].sort()
}

/** Spaced repetition, in days. Correct answers push the mode further out. */
export const INTERVALS = [1, 3, 7, 14, 30] as const

export interface ModeRecord {
  mode: Mode
  /** Consecutive correct answers. Reset to 0 by a wrong one. */
  streak: number
  /** ISO date of the last time this mode was exercised. */
  lastSeen: string
}

export function nextIntervalDays(streak: number): number {
  const i = Math.min(Math.max(streak, 0), INTERVALS.length - 1)
  return INTERVALS[i]!
}

export function dueAt(record: ModeRecord): number {
  return Date.parse(record.lastSeen) + nextIntervalDays(record.streak) * 86_400_000
}

/**
 * Modes due for review.
 *
 * The scheduled item is a FAILURE MODE, never a card. The rep that comes back
 * is a fresh one drawn from whatever the deck holds — a mode you keep getting
 * wrong returns on a surface you have not seen, which is the distinction
 * between this and the flashcard app the PRD rejected in §2.
 */
export function dueModes(records: ModeRecord[], now: Date = new Date()): Mode[] {
  return records
    .filter((r) => dueAt(r) <= now.getTime())
    .sort((a, b) => dueAt(a) - dueAt(b))
    .map((r) => r.mode)
}

/** Fold a finished session into the schedule. */
export function applyResults(
  records: ModeRecord[],
  results: RepResult[],
  now: Date = new Date(),
): ModeRecord[] {
  const byMode = new Map(records.map((r) => [r.mode, { ...r }]))
  const ts = now.toISOString()

  // A mode is only advanced if EVERY rep exercising it was right. One miss
  // resets it — the interval should track the weakest evidence, not the best.
  const outcomes = new Map<Mode, boolean>()
  for (const r of results) {
    outcomes.set(r.mode, (outcomes.get(r.mode) ?? true) && r.correct)
  }

  for (const [mode, correct] of outcomes) {
    const existing = byMode.get(mode)
    byMode.set(mode, {
      mode,
      streak: correct ? (existing?.streak ?? 0) + 1 : 0,
      lastSeen: ts,
    })
  }

  return [...byMode.values()].sort((a, b) => a.mode.localeCompare(b.mode))
}
