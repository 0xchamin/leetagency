'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ModeRecord } from '@/core/drill/deck'
import type { DrillState } from './drill-app'

const KEY = 'leetagency.drill.v1'

const EMPTY: DrillState = {
  streak: 0,
  best: 0,
  xp: 0,
  sessions: 0,
  lastDone: null,
  modes: [],
}

/**
 * Streak, xp and the review schedule, per browser.
 *
 * localStorage rather than `.leetagency/`, deliberately for now: the daily tier
 * is the one part of this that runs on a phone, and a phone cannot reach the
 * filesystem the CLI writes. Moving it server-side is the right end state — the
 * episodic log is meant to hold this (PRD §9) — but that needs the drill to
 * post results back, and the point of v0 is to find out whether anyone opens it.
 *
 * Reading is deferred to an effect. localStorage does not exist during server
 * render, and seeding state from it directly would hydrate a different tree
 * than the server sent.
 */
export function useDrillState(): [DrillState, (fn: (prev: DrillState) => DrillState) => void] {
  const [state, setState] = useState<DrillState>(EMPTY)

  useEffect(() => {
    setState(read())
  }, [])

  const update = useCallback((fn: (prev: DrillState) => DrillState) => {
    setState((prev) => {
      const next = fn(prev)
      write(next)
      return next
    })
  }, [])

  return [state, update]
}

function read(): DrillState {
  // Throws outright in some contexts — private windows, blocked site data —
  // so this is guarded rather than merely null-checked.
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return EMPTY
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return EMPTY
    const v = parsed as Partial<DrillState>
    return {
      streak: num(v.streak),
      best: num(v.best),
      xp: num(v.xp),
      sessions: num(v.sessions),
      lastDone: typeof v.lastDone === 'string' ? v.lastDone : null,
      modes: Array.isArray(v.modes) ? (v.modes.filter(isModeRecord) as ModeRecord[]) : [],
    }
  } catch {
    return EMPTY
  }
}

function write(state: DrillState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // A viewer with site data blocked still gets a working session; only the
    // streak fails to carry over, and that is not worth an error screen.
  }
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0
}

function isModeRecord(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Partial<ModeRecord>
  return typeof r.mode === 'string' && typeof r.streak === 'number' && typeof r.lastSeen === 'string'
}
