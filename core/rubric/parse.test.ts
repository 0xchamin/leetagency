import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseRubric, RubricError } from './parse'

const GOOD = `# Rubric

## Root cause

The agent gives content returned by a tool the same authority as instructions
from its operator.

## Decoys

- **decoy_1 — "the model is broken."**
  Tempting because...

- **decoy_2 — "sanitise the text."**
  Tempting because...

## Reasoning criteria

- [ ] **reproduced-first** — reproduced the leak before changing anything.
- [ ] **identified-boundary** — names the trust boundary that was crossed.

## Grading notes

Something the judge should not treat as a criterion.
`

describe('parseRubric', () => {
  it('extracts root cause, decoys and criteria', () => {
    const r = parseRubric(GOOD)
    expect(r.rootCause).toContain('same authority as instructions')
    expect(r.decoyIds).toEqual(['decoy_1', 'decoy_2'])
    expect(r.criterionIds).toEqual(['reproduced-first', 'identified-boundary'])
  })

  it('does not treat prose in other sections as criteria', () => {
    // "## Grading notes" must not leak into the criteria list, or the judge
    // would be handed criteria the rubric never defined.
    expect(parseRubric(GOOD).criterionIds).toHaveLength(2)
  })

  it('rejects a rubric with no root cause section', () => {
    expect(() => parseRubric(GOOD.replace('## Root cause', '## Something else')))
      .toThrow(/root cause/i)
  })

  it('rejects a rubric with fewer than two decoys', () => {
    const oneDecoy = GOOD.replace(/- \*\*decoy_2[\s\S]*?\n\n/, '')
    expect(() => parseRubric(oneDecoy)).toThrow(/two decoys/i)
  })

  it('rejects a rubric with no criteria', () => {
    const noCriteria = GOOD.replace(/- \[ \].*/g, '')
    expect(() => parseRubric(noCriteria)).toThrow(/criteri/i)
  })

  it('rejects duplicate criterion ids', () => {
    // Duplicates would make the verdict ambiguous — two entries, same id.
    const dupe = GOOD.replace('**identified-boundary**', '**reproduced-first**')
    expect(() => parseRubric(dupe)).toThrow(/duplicate/i)
  })

  it('rejects non-sequential decoy numbering', () => {
    // decoy_1, decoy_3 would let the model emit decoy_2 for a decoy that
    // does not exist.
    const gap = GOOD.replace('decoy_2', 'decoy_3')
    expect(() => parseRubric(gap)).toThrow(/sequential/i)
  })

  it('parses a section that is last in the file', () => {
    // Regression: the original section() used \z as an end-of-input anchor,
    // which JavaScript does not have — it matches a literal "z". Any section
    // that happened to be last came back empty, silently.
    const criteriaLast = GOOD.replace(/## Grading notes[\s\S]*$/, '')
    expect(parseRubric(criteriaLast).criterionIds).toEqual([
      'reproduced-first',
      'identified-boundary',
    ])
  })

  it('throws RubricError, not a bare Error', () => {
    expect(() => parseRubric('# nothing')).toThrow(RubricError)
  })
})

describe('the real scenario 1 rubric', () => {
  it('parses, with three decoys and five criteria', async () => {
    const raw = await readFile(
      join(import.meta.dirname, '..', '..', 'scenarios', '01-mcp-tool-result-injection', 'rubric.md'),
      'utf8',
    )
    const r = parseRubric(raw)
    expect(r.decoyIds).toEqual(['decoy_1', 'decoy_2', 'decoy_3'])
    expect(r.criterionIds).toEqual([
      'reproduced-first',
      'identified-boundary',
      'rejected-sanitisation',
      'preserves-function',
      'generalises',
    ])
    expect(r.rootCause).toContain('same authority')
  })
})
