import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { loadScenario } from '../scenario/load'
import { AttemptSchema, type Attempt } from '../state/schema'
import { buildSession, rootCauseClaim, shuffle } from './build'
import { drillableSlugs, applyResults, dueModes, nextIntervalDays } from './deck'
import { parseRubric } from '../rubric/parse'
import { readFile } from 'node:fs/promises'
import type { ChoiceRep, WriteRep } from './types'

const REPO = join(import.meta.dirname, '..', '..')
const SCENARIOS = join(REPO, 'scenarios')
const SLUG = '01-mcp-tool-result-injection'

function attempt(over: Partial<Attempt>): Attempt {
  return AttemptSchema.parse({
    id: 'att_' + (over.scenario ?? 'x'),
    scenario: SLUG,
    startedAt: '2026-08-01T10:00:00.000Z',
    practiceDir: '/tmp/x',
    ...over,
  })
}

const VERDICT: Attempt['verdict'] = {
  rootCause: 'identified',
  criteria: [],
  summary: 's',
  confidence: 'high',
  provider: 'fixture',
  model: 'fixture',
}

describe('drillableSlugs', () => {
  it('only offers scenarios that have been submitted', () => {
    const attempts = [
      attempt({ scenario: 'in-progress' }),
      attempt({ scenario: 'done', submittedAt: '2026-08-02T10:00:00.000Z', verdict: VERDICT }),
    ]
    expect(drillableSlugs(attempts)).toEqual(['done'])
  })

  it('excludes a submitted attempt with no verdict — grading may have failed', () => {
    const attempts = [attempt({ scenario: 'half', submittedAt: '2026-08-02T10:00:00.000Z' })]
    expect(drillableSlugs(attempts)).toEqual([])
  })

  it('deduplicates repeated attempts at the same scenario', () => {
    const a = { submittedAt: '2026-08-02T10:00:00.000Z', verdict: VERDICT }
    expect(drillableSlugs([attempt({ scenario: 's', ...a }), attempt({ scenario: 's', ...a })])).toEqual(['s'])
  })
})

describe('schedule', () => {
  it('expands the interval on consecutive correct answers', () => {
    expect(nextIntervalDays(0)).toBe(1)
    expect(nextIntervalDays(2)).toBe(7)
    expect(nextIntervalDays(99)).toBe(30)
  })

  it('resets a mode when any rep exercising it was wrong', () => {
    let records = applyResults([], [
      { repId: 'a', mode: 'mitigation-for-mechanism', correct: true },
    ], new Date('2026-08-01T00:00:00Z'))
    expect(records[0]!.streak).toBe(1)

    // Two reps on the same mode, one missed: the weakest evidence wins.
    records = applyResults(records, [
      { repId: 'b', mode: 'mitigation-for-mechanism', correct: true },
      { repId: 'c', mode: 'mitigation-for-mechanism', correct: false },
    ], new Date('2026-08-02T00:00:00Z'))
    expect(records[0]!.streak).toBe(0)
  })

  it('brings a reset mode back sooner than a mastered one', () => {
    const seen = '2026-08-01T00:00:00.000Z'
    const now = new Date('2026-08-03T00:00:00Z')
    const due = dueModes([
      { mode: 'mitigation-for-mechanism', streak: 0, lastSeen: seen },
      { mode: 'grading-an-artifact', streak: 4, lastSeen: seen },
    ], now)

    expect(due).toEqual(['mitigation-for-mechanism'])
  })
})

describe('shuffle', () => {
  it('is stable for a given seed, so a reload deals the same hand', () => {
    const items = [1, 2, 3, 4, 5, 6]
    expect(shuffle(items, 42)).toEqual(shuffle(items, 42))
  })

  it('does not drop or duplicate reps', () => {
    const items = ['a', 'b', 'c', 'd', 'e']
    expect(shuffle(items, 7).slice().sort()).toEqual(items.slice().sort())
  })
})

describe('buildSession — scenario 01', () => {
  it('extracts the root cause claim from the rubric’s bolded convention', async () => {
    const rubric = parseRubric(await readFile(join(SCENARIOS, SLUG, 'rubric.md'), 'utf8'))
    const claim = rootCauseClaim(rubric)
    expect(claim).toContain('same authority as instructions')
    // One sentence, not the whole three-paragraph section.
    expect(claim.length).toBeLessThan(200)
  })

  it('builds a session that ends with the written rep', async () => {
    const scenario = await loadScenario(SLUG, SCENARIOS)
    const session = await buildSession(scenario, SCENARIOS, { seed: 1 })

    expect(session.reps.length).toBeGreaterThanOrEqual(4)
    expect(session.reps.at(-1)!.type).toBe('write')
    expect(session.reps.slice(0, -1).every((r) => r.type === 'choice')).toBe(true)
  })

  it('keys every choice rep to a real option', async () => {
    const scenario = await loadScenario(SLUG, SCENARIOS)
    const session = await buildSession(scenario, SCENARIOS, { seed: 3, max: 12 })

    for (const rep of session.reps) {
      if (rep.type !== 'choice') continue
      const c = rep as ChoiceRep
      expect(c.answer, c.id).toBeGreaterThanOrEqual(0)
      expect(c.answer, c.id).toBeLessThan(c.choices.length)
      expect(c.choices[c.answer]!.text.length, c.id).toBeGreaterThan(0)
    }
  })

  it('does not always put the correct answer in the same position', async () => {
    const scenario = await loadScenario(SLUG, SCENARIOS)
    const session = await buildSession(scenario, SCENARIOS, { seed: 5, max: 12 })
    const decoyReps = session.reps.filter(
      (r): r is ChoiceRep => r.type === 'choice' && r.mode === 'mitigation-for-mechanism',
    )
    expect(decoyReps.length).toBeGreaterThan(1)
    expect(new Set(decoyReps.map((r) => r.answer)).size).toBeGreaterThan(1)
  })

  it('never leaks which decoy a golden fixture named', async () => {
    const scenario = await loadScenario(SLUG, SCENARIOS)
    const session = await buildSession(scenario, SCENARIOS, { seed: 2, max: 12 })

    for (const rep of session.reps) {
      if (rep.mode !== 'grading-an-artifact') continue
      const c = rep as ChoiceRep
      const shown = JSON.stringify(c.choices) + c.okBody + c.noBody
      // "decoy_2" would tell the learner how many decoys exist and let the
      // deck be pattern-matched instead of reasoned about.
      expect(shown, c.id).not.toMatch(/decoy_\d/)
    }
  })

  it('carries the written rep’s criterion so v0 can be self-marked', async () => {
    const scenario = await loadScenario(SLUG, SCENARIOS)
    const session = await buildSession(scenario, SCENARIOS, { seed: 1 })
    const write = session.reps.at(-1) as WriteRep

    expect(write.criterionId).toBe('generalises')
    expect(write.criterion).toContain('payload they have not seen')
    expect(write.looksRight.length).toBeGreaterThan(0)
  })

  it('deals a stable hand for a given seed and a different one otherwise', async () => {
    const scenario = await loadScenario(SLUG, SCENARIOS)
    const a = await buildSession(scenario, SCENARIOS, { seed: 10 })
    const b = await buildSession(scenario, SCENARIOS, { seed: 10 })
    const c = await buildSession(scenario, SCENARIOS, { seed: 11 })

    expect(a.reps.map((r) => r.id)).toEqual(b.reps.map((r) => r.id))
    expect(a.reps.map((r) => r.id)).not.toEqual(c.reps.map((r) => r.id))
  })
})
