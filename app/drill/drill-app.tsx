'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { MODE_LABEL, type ChoiceRep, type RepResult, type Session, type WriteRep } from '@/core/drill/types'
import { applyResults, dueModes, nextIntervalDays, type ModeRecord } from '@/core/drill/deck'
import { useDrillState } from './use-drill-state'

type Phase = 'home' | 'session' | 'done'

export function DrillApp({ session, preview }: { session: Session; preview: boolean }) {
  const [state, setState] = useDrillState()
  const [phase, setPhase] = useState<Phase>('home')
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [written, setWritten] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [results, setResults] = useState<RepResult[]>([])
  const [startedAt, setStartedAt] = useState(0)
  const [heldFor, setHeldFor] = useState('0:00')

  const rep = session.reps[index]

  // The elapsed clock is deliberately visible. The daily tier exists to train
  // holding attention for five to ten minutes; the held minutes are the metric,
  // so they belong on screen rather than in a log.
  useEffect(() => {
    if (phase !== 'session' || !startedAt) return
    const id = setInterval(() => setHeldFor(formatElapsed(startedAt)), 1000)
    return () => clearInterval(id)
  }, [phase, startedAt])

  const start = useCallback(() => {
    setPhase('session')
    setIndex(0)
    setPicked(null)
    setWritten('')
    setRevealed(false)
    setResults([])
    setStartedAt(Date.now())
    setHeldFor('0:00')
  }, [])

  const finish = useCallback(
    (final: RepResult[]) => {
      const right = final.filter((r) => r.correct).length
      setHeldFor(formatElapsed(startedAt))
      setState((prev) => ({
        ...prev,
        streak: prev.streak + 1,
        best: Math.max(prev.best, prev.streak + 1),
        xp: prev.xp + right * 10,
        sessions: prev.sessions + 1,
        lastDone: new Date().toISOString(),
        modes: applyResults(prev.modes, final),
      }))
      setPhase('done')
    },
    [setState, startedAt],
  )

  const advance = useCallback(
    (result: RepResult) => {
      const next = [...results, result]
      setResults(next)
      if (index >= session.reps.length - 1) {
        finish(next)
        return
      }
      setIndex(index + 1)
      setPicked(null)
      setWritten('')
      setRevealed(false)
    },
    [results, index, session.reps.length, finish],
  )

  if (phase === 'home') {
    return (
      <Shell preview={preview} bar={<HomeBar streak={state.streak} />}>
        <Home session={session} state={state} onStart={start} />
      </Shell>
    )
  }

  if (phase === 'done') {
    return (
      <Shell preview={preview} bar={<HomeBar streak={state.streak} />}>
        <Done
          session={session}
          state={state}
          results={results}
          heldFor={heldFor}
          onHome={() => setPhase('home')}
        />
      </Shell>
    )
  }

  if (!rep) return null

  return (
    <Shell
      preview={preview}
      bar={
        <SessionBar
          total={session.reps.length}
          results={results}
          heldFor={heldFor}
          onBack={() => setPhase('home')}
        />
      }
    >
      {rep.type === 'choice' ? (
        <ChoiceCard
          key={rep.id}
          rep={rep}
          picked={picked}
          revealed={revealed}
          onPick={setPicked}
          onCheck={() => setRevealed(true)}
          onNext={() => advance({ repId: rep.id, mode: rep.mode, correct: picked === rep.answer })}
          isLast={index === session.reps.length - 1}
        />
      ) : (
        <WriteCard
          key={rep.id}
          rep={rep}
          value={written}
          revealed={revealed}
          onChange={setWritten}
          onCheck={() => setRevealed(true)}
          onNext={(correct) => advance({ repId: rep.id, mode: rep.mode, correct })}
        />
      )}
    </Shell>
  )
}

/* ---------------------------------------------------------------- shell */

function Shell({
  preview,
  bar,
  children,
}: {
  preview: boolean
  bar: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="drill">
      {preview && <div className="d-banner">Preview deck · reveals answers you have not earned</div>}
      {bar}
      {children}
    </div>
  )
}

function HomeBar({ streak }: { streak: number }) {
  return (
    <div className="d-bar">
      <span className="d-label" style={{ flex: '1 1 auto' }}>
        leetagency drill
      </span>
      <span className="d-streak">
        <span aria-hidden="true">◆</span>
        {streak} day{streak === 1 ? '' : 's'}
      </span>
    </div>
  )
}

function SessionBar({
  total,
  results,
  heldFor,
  onBack,
}: {
  total: number
  results: RepResult[]
  heldFor: string
  onBack: () => void
}) {
  return (
    <div className="d-bar">
      <button className="d-back" onClick={onBack} aria-label="Back to home">
        ‹
      </button>
      <div className="d-segs">
        {Array.from({ length: total }, (_, i) => {
          const r = results[i]
          return <span key={i} className={`d-seg ${r ? (r.correct ? 'on' : 'off') : ''}`} />
        })}
      </div>
      <span className="d-clock" aria-label="time held">
        {heldFor}
      </span>
    </div>
  )
}

/* ----------------------------------------------------------------- home */

function Home({
  session,
  state,
  onStart,
}: {
  session: Session
  state: DrillState
  onStart: () => void
}) {
  const due = useMemo(() => dueModes(state.modes), [state.modes])

  return (
    <>
      <div className="d-scroll">
        <div>
          <h1 className="d-h1">Five reps, then write one.</h1>
          <p className="d-sub" style={{ marginTop: 6 }}>
            Five to ten minutes, held. Built from scenarios you have already worked.
          </p>
        </div>

        <div className="d-flame">
          <b>{state.streak}</b>
          <span>
            <b style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: 'var(--text)' }}>
              day streak
            </b>
            <span style={{ fontSize: 12.5, color: 'var(--dim)' }}>
              best {state.best} · {state.xp} xp · {state.sessions} sessions
            </span>
          </span>
        </div>

        <div className="d-row">
          <span className="d-key amber">{session.reps.length}</span>
          <span style={{ flex: '1 1 auto' }}>
            <b style={{ display: 'block', fontSize: 14.5, fontWeight: 600 }}>Today’s session</b>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--dim)' }}>
              {session.reps.length - 1} keyed · 1 written
            </span>
          </span>
          <span className="d-rowval">5–10 min</span>
        </div>

        {due.length > 0 && (
          <div className="d-row">
            <span className="d-key">◎</span>
            <span style={{ flex: '1 1 auto' }}>
              <b style={{ display: 'block', fontSize: 14.5, fontWeight: 600 }}>Due again</b>
              <span style={{ display: 'block', fontSize: 12.5, color: 'var(--dim)' }}>
                {MODE_LABEL[due[0]!]}
              </span>
            </span>
            <span className="d-rowval">now</span>
          </div>
        )}

        <div className="d-row">
          <span className="d-key teal">⚙</span>
          <span style={{ flex: '1 1 auto' }}>
            <b style={{ display: 'block', fontSize: 14.5, fontWeight: 600 }}>In the gym</b>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--dim)' }}>
              {session.scenarioTitle}
            </span>
          </span>
          <span className="d-rowval">90 min</span>
        </div>

        <p style={{ fontSize: 12.5, color: 'var(--faint)', textAlign: 'center', lineHeight: 1.5 }}>
          The deck is generated from your attempts. Stop doing scenarios and it runs dry.
        </p>
      </div>

      <div className="d-foot">
        <button className="d-cta amber" onClick={onStart}>
          Start today’s session
        </button>
        <Link
          href="/"
          style={{ fontSize: 12.5, color: 'var(--faint)', textAlign: 'center', textDecoration: 'none' }}
        >
          Back to scenarios
        </Link>
      </div>
    </>
  )
}

/* ----------------------------------------------------------------- reps */

function ChoiceCard({
  rep,
  picked,
  revealed,
  onPick,
  onCheck,
  onNext,
  isLast,
}: {
  rep: ChoiceRep
  picked: number | null
  revealed: boolean
  onPick: (i: number) => void
  onCheck: () => void
  onNext: () => void
  isLast: boolean
}) {
  const correct = picked === rep.answer

  return (
    <>
      <div className="d-scroll">
        <span className="d-kind">{rep.kind}</span>
        <h2 className="d-q">{rep.prompt}</h2>
        {rep.quote && (
          <blockquote className="d-quote">
            <span className="src">{rep.quote.src}</span>
            {rep.quote.text}
          </blockquote>
        )}
        <p className="d-ask">{rep.ask}</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {rep.choices.map((choice, i) => (
            <button
              key={i}
              className={`d-opt ${optionClass(i, picked, revealed, rep.answer)}`}
              onClick={() => !revealed && onPick(i)}
              disabled={revealed}
            >
              <span className="tag">{choice.tag}</span>
              {choice.text}
            </button>
          ))}
        </div>

        {revealed && (
          <div className={`d-fb ${correct ? 'ok' : 'no'}`}>
            <h4>{correct ? rep.okTitle : rep.noTitle}</h4>
            <p>{correct ? rep.okBody : rep.noBody}</p>
            <span className="src">{rep.source}</span>
          </div>
        )}
      </div>

      <div className="d-foot">
        {revealed ? (
          <button className="d-cta" onClick={onNext}>
            {isLast ? 'Finish' : 'Continue'}
          </button>
        ) : (
          <button
            className={`d-cta ${picked !== null ? 'amber' : ''}`}
            onClick={onCheck}
            disabled={picked === null}
          >
            Check
          </button>
        )}
      </div>
    </>
  )
}

function optionClass(i: number, picked: number | null, revealed: boolean, answer: number): string {
  if (!revealed) return picked === i ? 'sel' : ''
  if (i === answer) return 'ok'
  if (i === picked) return 'no'
  return 'dim'
}

const MIN_WRITTEN = 40

function WriteCard({
  rep,
  value,
  revealed,
  onChange,
  onCheck,
  onNext,
}: {
  rep: WriteRep
  value: string
  revealed: boolean
  onChange: (v: string) => void
  onCheck: () => void
  onNext: (correct: boolean) => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const trimmed = value.trim()
  const ready = trimmed.length >= MIN_WRITTEN

  // v0 has no model call. The criterion is revealed and the learner marks
  // themselves; this only sorts the answer into a likely bucket so the
  // feedback is not identical whatever you wrote. The real judge is the
  // artifact judge, and it lands once the daily tier has earned it.
  const looksRight = rep.looksRight.some((k) => trimmed.toLowerCase().includes(k))
  const looksWrong = !looksRight && rep.looksWrong.some((k) => trimmed.toLowerCase().includes(k))

  useEffect(() => {
    if (!revealed) ref.current?.focus()
  }, [revealed])

  return (
    <>
      <div className="d-scroll">
        <span className="d-kind">{rep.kind}</span>
        <h2 className="d-q">{rep.prompt}</h2>
        <p className="d-ask">{rep.ask}</p>

        <textarea
          ref={ref}
          className="d-write"
          value={value}
          placeholder={rep.placeholder}
          onChange={(e) => onChange(e.target.value)}
          disabled={revealed}
          rows={5}
          aria-label="Your answer"
        />
        <p className="d-count">
          {revealed
            ? `marked against rubric.md · ${rep.criterionId}`
            : ready
              ? 'ready — you will mark this against the rubric yourself'
              : `${MIN_WRITTEN - trimmed.length} more characters`}
        </p>

        {revealed && (
          <div className={`d-fb ${looksRight ? 'ok' : 'no'}`}>
            <h4>
              {rep.criterionId} — {looksRight ? 'looks met' : 'not yet'}
            </h4>
            <p>
              The criterion is: {rep.criterion}
              {looksWrong &&
                ' — what you wrote argues from what the agent may touch, or from what the text looks like. Both are things an attacker can move around.'}
            </p>
            <span className="src">{rep.source}</span>
          </div>
        )}
      </div>

      <div className="d-foot">
        {revealed ? (
          <>
            <button className="d-cta amber" onClick={() => onNext(true)}>
              I met it
            </button>
            <button className="d-cta ghost" onClick={() => onNext(false)}>
              I did not
            </button>
          </>
        ) : (
          <button className={`d-cta ${ready ? 'amber' : ''}`} onClick={onCheck} disabled={!ready}>
            Submit answer
          </button>
        )}
      </div>
    </>
  )
}

/* ---------------------------------------------------------------- results */

function Done({
  session,
  state,
  results,
  heldFor,
  onHome,
}: {
  session: Session
  state: DrillState
  results: RepResult[]
  heldFor: string
  onHome: () => void
}) {
  const right = results.filter((r) => r.correct).length
  const missed = [...new Set(results.filter((r) => !r.correct).map((r) => r.mode))]

  return (
    <>
      <div className="d-scroll">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '22px 0 10px' }}>
          <span className="d-big">{state.streak}</span>
          <h2 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-.025em', textAlign: 'center' }}>
            Day {state.streak}. Streak held.
          </h2>
          <p style={{ fontSize: 14.5, color: 'var(--dim)', textAlign: 'center', maxWidth: '34ch' }}>
            {right} of {results.length} judged right · {heldFor} held · +{right * 10} xp
          </p>
        </div>

        <div className="d-sched">
          <h3 className="d-label" style={{ marginBottom: 10 }}>
            Scheduled next
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {missed.length === 0 ? (
              <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 14 }}>
                <span className="d-due">{nextIntervalDays(state.modes[0]?.streak ?? 1)}d</span>
                <span>Nothing missed — every interval expands. Tomorrow’s deck is thinner.</span>
              </div>
            ) : (
              missed.map((mode) => (
                <div key={mode} style={{ display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 14 }}>
                  <span className="d-due">{nextIntervalDays(0)}d</span>
                  <span>{MODE_LABEL[mode]}</span>
                </div>
              ))
            )}
            <p style={{ fontSize: 12.5, color: 'var(--dim)', lineHeight: 1.5, paddingTop: 2 }}>
              You will see the mode again on a surface you have not seen — never this card.
            </p>
          </div>
        </div>

        <div className="d-row">
          <span className="d-key teal">⚙</span>
          <span style={{ flex: '1 1 auto' }}>
            <b style={{ display: 'block', fontSize: 14.5, fontWeight: 600 }}>Deck comes from the gym</b>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--dim)' }}>
              {session.scenarioTitle}
            </span>
          </span>
        </div>
      </div>

      <div className="d-foot">
        <button className="d-cta ghost" onClick={onHome}>
          Back to home
        </button>
      </div>
    </>
  )
}

/* ---------------------------------------------------------------- helpers */

export interface DrillState {
  streak: number
  best: number
  xp: number
  sessions: number
  lastDone: string | null
  modes: ModeRecord[]
}

function formatElapsed(from: number): string {
  const s = Math.max(0, Math.floor((Date.now() - from) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
