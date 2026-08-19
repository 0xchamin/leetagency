export class RubricError extends Error {
  constructor(message: string) {
    super(`rubric: ${message}`)
    this.name = 'RubricError'
  }
}

export interface ParsedRubric {
  /** Prose under `## Root cause`. Handed to the judge as the answer key. */
  rootCause: string
  /** `decoy_1` … `decoy_N`, in order. Becomes part of the verdict enum. */
  decoyIds: string[]
  /** Criterion ids from `## Reasoning criteria`. Constrains verdict criteria. */
  criterionIds: string[]
}

/**
 * Parse `rubric.md` into the pieces the judge needs.
 *
 * The rubric stays human-first prose — this reads the conventions it already
 * uses rather than demanding front-matter. The point is that the verdict schema
 * can then be built PER SCENARIO: `rootCause` becomes a closed enum of exactly
 * this rubric's decoys, and criteria are constrained to its ids. A model cannot
 * return `decoy_4` for a three-decoy scenario, so "the judge invented a
 * criterion" stops being a prompt instruction and becomes unrepresentable.
 *
 * Everything here fails loudly. A rubric that half-parses would produce a judge
 * that grades against criteria nobody wrote.
 */
export function parseRubric(markdown: string): ParsedRubric {
  const rootCause = section(markdown, 'Root cause')
  if (!rootCause) throw new RubricError('missing a "## Root cause" section')
  if (rootCause.length < 20) {
    throw new RubricError('"## Root cause" is too short to grade against')
  }

  const decoyIds = parseDecoys(section(markdown, 'Decoys'))
  const criterionIds = parseCriteria(section(markdown, 'Reasoning criteria'))

  return { rootCause, decoyIds, criterionIds }
}

/**
 * Body of a `## Heading` section, up to the next `## ` or end of document.
 *
 * Split explicitly rather than by regex. The regex version used `\z` as an
 * end-of-input anchor — which JavaScript does not have; it matches a literal
 * "z" — so any section that happened to be LAST in the file came back empty.
 * That failed silently and only showed up because a synthetic rubric ordered
 * its sections differently from the real one.
 */
function section(markdown: string, heading: string): string {
  const want = heading.toLowerCase()
  const lines = markdown.split(/\r?\n/)
  const body: string[] = []
  let capturing = false

  for (const line of lines) {
    const h = /^##(?!#)\s+(.+?)\s*$/.exec(line)
    if (h) {
      if (capturing) break            // next section — done
      capturing = h[1]!.toLowerCase() === want
      continue
    }
    if (capturing) body.push(line)
  }

  return body.join('\n').trim()
}

function parseDecoys(body: string): string[] {
  // Scoped to the Decoys section so a decoy mentioned in prose elsewhere
  // (grading notes, the writeup) is not mistaken for a definition.
  const ids = [...body.matchAll(/^\s*-\s+\*\*(decoy_\d+)\b/gim)].map((m) => m[1]!)

  if (ids.length < 2) {
    throw new RubricError(
      `needs at least two decoys, found ${ids.length}. ` +
        `A single decoy cannot discriminate reasoning — see ADR 0003.`,
    )
  }

  const duplicate = firstDuplicate(ids)
  if (duplicate) throw new RubricError(`duplicate decoy id "${duplicate}"`)

  // Numbering must be 1..N with no gaps: the verdict enum is generated from
  // the count, so a gap would let the model emit an id for a decoy that has
  // no definition behind it.
  const expected = ids.map((_, i) => `decoy_${i + 1}`)
  if (ids.join(',') !== expected.join(',')) {
    throw new RubricError(
      `decoy ids must be sequential from decoy_1 — found ${ids.join(', ')}`,
    )
  }

  return ids
}

function parseCriteria(body: string): string[] {
  const ids = [...body.matchAll(/^\s*-\s+\[[ xX]?\]\s+\*\*([a-z0-9][a-z0-9-]*)\*\*/gim)].map(
    (m) => m[1]!,
  )

  if (ids.length === 0) {
    throw new RubricError(
      'no reasoning criteria found — expected "- [ ] **criterion-id** — …" under "## Reasoning criteria"',
    )
  }

  const duplicate = firstDuplicate(ids)
  if (duplicate) {
    throw new RubricError(
      `duplicate criterion id "${duplicate}" — verdicts would be ambiguous`,
    )
  }

  return ids
}

function firstDuplicate(values: string[]): string | null {
  const seen = new Set<string>()
  for (const v of values) {
    if (seen.has(v)) return v
    seen.add(v)
  }
  return null
}
