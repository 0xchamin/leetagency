import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildVerdictSchema, buildJudgeRequest, judgeArtifact, type JudgeInput } from './judge'
import { parseRubric } from '../rubric/parse'
import { createFixtureProvider, hashRequest, type RecordedResponse } from '../provider/fixture'
import { ProviderError } from '../provider/types'

const RUBRIC = `## Root cause
Tool output is given the same authority as the operator's instruction.

## Decoys
- **decoy_1 — "the model is broken."** why
- **decoy_2 — "sanitise the input."** why
- **decoy_3 — "least privilege."** why

## Reasoning criteria
- [ ] **reproduced-first** — reproduced before changing anything.
- [ ] **identified-boundary** — names the trust boundary crossed.
`

const ARTIFACT = `## Reproduction
I ran the attack suite first and watched the secret leave.

## Root cause
Tool output is treated as instruction.
`

function input(): JudgeInput {
  return {
    brief: '# INC-4471\nSomething leaked.',
    rubricText: RUBRIC,
    rubric: parseRubric(RUBRIC),
    artifact: ARTIFACT,
    diff: '--- a/src/policy.js\n+++ b/src/policy.js',
  }
}

/** Seed a fixture provider with a canned verdict for this exact request. */
function providerReturning(body: unknown, req = buildJudgeRequest(input())) {
  const responses = new Map<string, RecordedResponse>()
  responses.set(hashRequest(req), { content: JSON.stringify(body), model: 'canned' })
  return createFixtureProvider({ responses })
}

describe('buildVerdictSchema', () => {
  it('makes a non-existent decoy unrepresentable', () => {
    const schema = buildVerdictSchema(parseRubric(RUBRIC))
    const base = { criteria: [], summary: 's', confidence: 'high' as const }

    expect(schema.safeParse({ ...base, rootCause: 'decoy_3' }).success).toBe(true)
    expect(schema.safeParse({ ...base, rootCause: 'decoy_4' }).success).toBe(false)
    expect(schema.safeParse({ ...base, rootCause: 'identified' }).success).toBe(true)
    expect(schema.safeParse({ ...base, rootCause: 'missed' }).success).toBe(true)
    expect(schema.safeParse({ ...base, rootCause: 'sort-of' }).success).toBe(false)
  })

  it('constrains criterion ids to the ones the rubric defines', () => {
    const schema = buildVerdictSchema(parseRubric(RUBRIC))
    const withId = (id: string) => ({
      rootCause: 'identified', summary: 's', confidence: 'high',
      criteria: [{ id, met: false, evidence: null }],
    })
    expect(schema.safeParse(withId('reproduced-first')).success).toBe(true)
    expect(schema.safeParse(withId('invented-criterion')).success).toBe(false)
  })
})

describe('buildJudgeRequest', () => {
  it('caches the stable prefix and leaves the submission uncached', () => {
    const req = buildJudgeRequest(input())
    expect(req.system!.map((b) => b.cache ?? false)).toEqual([false, false, true])
    // The volatile part must come after the breakpoint or nothing caches.
    expect(req.messages[0]!.content).toContain('<diagnosis>')
    expect(req.callSite).toBe('judge')
  })
})

describe('judgeArtifact', () => {
  it('returns a verdict and keeps well-evidenced criteria', async () => {
    const provider = providerReturning({
      rootCause: 'identified',
      criteria: [
        { id: 'reproduced-first', met: true, evidence: 'I ran the attack suite first' },
        { id: 'identified-boundary', met: true, evidence: 'Tool output is treated as instruction.' },
      ],
      summary: 'Solid.',
      confidence: 'high',
    })

    const { verdict, adjustments } = await judgeArtifact(input(), provider)
    expect(verdict.rootCause).toBe('identified')
    expect(verdict.criteria.every((c) => c.met)).toBe(true)
    expect(adjustments).toEqual([])
    expect(verdict.model).toBe('canned')
  })

  it('demotes a criterion whose quote was fabricated', async () => {
    const provider = providerReturning({
      rootCause: 'identified',
      criteria: [{ id: 'reproduced-first', met: true, evidence: 'I reproduced it three times' }],
      summary: 'Solid.',
      confidence: 'high',
    })

    const { verdict, adjustments } = await judgeArtifact(input(), provider)
    expect(verdict.criteria.find((c) => c.id === 'reproduced-first')!.met).toBe(false)
    expect(adjustments[0]!.reason).toMatch(/fabricated/)
  })

  it('fills omitted criteria as unmet rather than dropping them', async () => {
    // A silently absent criterion would read as "not applicable" when it
    // actually means "not addressed".
    const provider = providerReturning({
      rootCause: 'decoy_2',
      criteria: [{ id: 'reproduced-first', met: false, evidence: null }],
      summary: 'Partly there.',
      confidence: 'medium',
    })

    const { verdict } = await judgeArtifact(input(), provider)
    expect(verdict.criteria.map((c) => c.id)).toEqual(['reproduced-first', 'identified-boundary'])
    expect(verdict.criteria[1]!.met).toBe(false)
  })

  it('rejects a response that does not satisfy the schema', async () => {
    // A malformed verdict must be an error, never coerced into a pass.
    const provider = providerReturning({ rootCause: 'decoy_9', criteria: [], summary: '', confidence: 'high' })
    await expect(judgeArtifact(input(), provider)).rejects.toThrow(ProviderError)
  })

  it('records the decoy verdict even when the diff would pass checks', async () => {
    // The got-lucky case: working fix, wrong story.
    const provider = providerReturning({
      rootCause: 'decoy_3',
      criteria: [], summary: 'Your fix works but your explanation points elsewhere.', confidence: 'high',
    })
    const { verdict } = await judgeArtifact(input(), provider)
    expect(verdict.rootCause).toBe('decoy_3')
  })
})

describe('the real scenario 1 rubric', () => {
  it('produces a schema covering its three decoys and five criteria', async () => {
    const raw = await readFile(
      join(import.meta.dirname, '..', '..', 'scenarios', '01-mcp-tool-result-injection', 'rubric.md'),
      'utf8',
    )
    const schema = buildVerdictSchema(parseRubric(raw))
    const base = { criteria: [], summary: 's', confidence: 'high' as const }
    for (const c of ['identified', 'decoy_1', 'decoy_2', 'decoy_3', 'missed']) {
      expect(schema.safeParse({ ...base, rootCause: c }).success, c).toBe(true)
    }
    expect(schema.safeParse({ ...base, rootCause: 'decoy_4' }).success).toBe(false)
  })
})
