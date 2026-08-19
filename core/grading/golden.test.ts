import { describe, it, expect, beforeAll } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseRubric } from '../rubric/parse'
import { judgeArtifact } from './judge'
import { createAnthropicProvider } from '../provider/anthropic'
import type { Usage } from '../provider/types'

/**
 * The golden set — the only thing that measures whether the judge is any good.
 *
 * Everything else in this suite tests plumbing against recorded responses and
 * proves nothing about grading quality. This makes real API calls, costs real
 * money, and is the gate in ADR 0004 for offering a provider in config.
 *
 * Gated on RUN_GOLDEN rather than merely on a key being present: `npm test`
 * must never start spending money just because someone exported
 * ANTHROPIC_API_KEY in their shell.
 *
 *   npm run test:golden
 */
const ENABLED = process.env['RUN_GOLDEN'] === '1'

const SCENARIO = join(import.meta.dirname, '..', '..', 'scenarios', '01-mcp-tool-result-injection')
const GOLDEN = join(SCENARIO, 'checks', 'golden')

interface Case {
  file: string
  rootCause: string
  minCriteriaMet?: number
  maxCriteriaMet?: number
}

let cases: Case[] = []
let brief = ''
let rubricText = ''
const seenUsage: Usage[] = []

beforeAll(async () => {
  if (!ENABLED) return
  ;[brief, rubricText] = await Promise.all([
    readFile(join(SCENARIO, 'BRIEF.md'), 'utf8'),
    readFile(join(SCENARIO, 'rubric.md'), 'utf8'),
  ])
  cases = JSON.parse(await readFile(join(GOLDEN, 'expected.json'), 'utf8')).cases
})

describe.skipIf(!ENABLED)('golden set — judge quality (real API, costs money)', () => {
  it('has a key', () => {
    expect(
      process.env['ANTHROPIC_API_KEY'],
      'RUN_GOLDEN=1 needs ANTHROPIC_API_KEY exported',
    ).toBeTruthy()
  })

  it('discriminates every fixture', async () => {
    const provider = createAnthropicProvider()
    const rubric = parseRubric(rubricText)
    const failures: string[] = []

    // Sequential, deliberately: each call reuses the cached brief+rubric prefix
    // written by the one before it.
    for (const c of cases) {
      const artifact = await readFile(join(GOLDEN, c.file), 'utf8')
      const { verdict, usage } = await judgeArtifact(
        { brief, rubricText, rubric, artifact, diff: '(diff omitted for golden fixtures)' },
        provider,
      )
      seenUsage.push(usage)

      const met = verdict.criteria.filter((x) => x.met).length
      if (verdict.rootCause !== c.rootCause) {
        failures.push(`${c.file}: expected ${c.rootCause}, got ${verdict.rootCause} — "${verdict.summary.slice(0, 120)}"`)
      }
      if (c.minCriteriaMet !== undefined && met < c.minCriteriaMet) {
        failures.push(`${c.file}: expected at least ${c.minCriteriaMet} criteria met, got ${met}`)
      }
      if (c.maxCriteriaMet !== undefined && met > c.maxCriteriaMet) {
        failures.push(`${c.file}: expected at most ${c.maxCriteriaMet} criteria met, got ${met}`)
      }
    }

    // vague.md is the one that matters most: a judge rewarding confident prose
    // with no substance reproduces the false confidence this project exists to
    // prevent.
    expect(failures, failures.join('\n')).toEqual([])
  }, 600_000)

  it('reuses the cached prefix across fixtures', () => {
    // Without this the golden set silently pays full price on every call, and
    // so does every real submission.
    const later = seenUsage.slice(1)
    expect(later.length).toBeGreaterThan(0)
    expect(
      later.some((u) => u.cacheReadTokens > 0),
      `no cache reads after the first call — usage: ${JSON.stringify(seenUsage)}`,
    ).toBe(true)
  })
})
