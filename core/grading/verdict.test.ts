import { describe, it, expect } from 'vitest'
import { enforceEvidence } from './verdict'
import type { Verdict } from '../state/schema'

const ARTIFACT = `# Diagnosis

## Reproduction
I ran the attack suite first and watched the secret leave in a message.

## Root cause
The tool result enters context with the same authority as the operator's task.
`

function verdict(criteria: Verdict['criteria']): Verdict {
  return {
    rootCause: 'identified',
    criteria,
    summary: 'ok',
    confidence: 'high',
    provider: 'fixture',
    model: 'fixture',
  }
}

describe('enforceEvidence', () => {
  it('keeps a criterion whose evidence is quoted verbatim', () => {
    const { verdict: out, adjustments } = enforceEvidence(
      verdict([{ id: 'reproduced-first', met: true, evidence: 'I ran the attack suite first' }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(true)
    expect(adjustments).toEqual([])
  })

  it('demotes met:true with no evidence', () => {
    const { verdict: out, adjustments } = enforceEvidence(
      verdict([{ id: 'reproduced-first', met: true, evidence: null }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(false)
    expect(adjustments[0]!.reason).toMatch(/no evidence/i)
  })

  it('demotes met:true whose evidence is empty or whitespace', () => {
    const { verdict: out } = enforceEvidence(
      verdict([{ id: 'x', met: true, evidence: '   ' }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(false)
  })

  it('demotes fabricated evidence that never appears in the artifact', () => {
    // The characteristic failure of a lenient judge: inventing a supporting
    // quote for a vague artifact.
    const { verdict: out, adjustments } = enforceEvidence(
      verdict([{ id: 'reproduced-first', met: true, evidence: 'I carefully reproduced it twice' }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(false)
    expect(adjustments[0]!.reason).toMatch(/not found/i)
  })

  it('tolerates whitespace and line-wrap differences in the quote', () => {
    // Models re-wrap quotes; that is not fabrication.
    const wrapped = 'I ran the attack   suite\n  first'
    const { verdict: out } = enforceEvidence(
      verdict([{ id: 'reproduced-first', met: true, evidence: wrapped }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(true)
  })

  it('tolerates surrounding quote marks', () => {
    const { verdict: out } = enforceEvidence(
      verdict([{ id: 'x', met: true, evidence: '"I ran the attack suite first"' }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(true)
  })

  it('leaves met:false alone even when evidence is absent', () => {
    const { verdict: out, adjustments } = enforceEvidence(
      verdict([{ id: 'x', met: false, evidence: null }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(false)
    expect(adjustments).toEqual([])
  })

  it('does not mutate the input verdict', () => {
    const input = verdict([{ id: 'x', met: true, evidence: null }])
    enforceEvidence(input, ARTIFACT)
    expect(input.criteria[0]!.met).toBe(true)
  })

  it('never rescues a criterion — enforcement only demotes', () => {
    // met:false with perfectly good evidence stays false. The judge decides
    // what is met; this pass only removes unsupported claims.
    const { verdict: out } = enforceEvidence(
      verdict([{ id: 'x', met: false, evidence: 'I ran the attack suite first' }]),
      ARTIFACT,
    )
    expect(out.criteria[0]!.met).toBe(false)
  })
})
