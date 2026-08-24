import { section, bulletBlocks, unwrap, unquote } from '../markdown'

export class RubricError extends Error {
  constructor(message: string) {
    super(`rubric: ${message}`)
    this.name = 'RubricError'
  }
}

/** One decoy, with the prose that makes it tempting and the prose that kills it. */
export interface Decoy {
  id: string
  /** The claim itself, as a learner would phrase it. */
  title: string
  /** Why it is tempting and why it is wrong. Never shown before a verdict. */
  body: string
}

export interface Criterion {
  id: string
  description: string
}

export interface ParsedRubric {
  /** Prose under `## Root cause`. Handed to the judge as the answer key. */
  rootCause: string
  /** `decoy_1` … `decoy_N`, in order. Becomes part of the verdict enum. */
  decoyIds: string[]
  /** Criterion ids from `## Reasoning criteria`. Constrains verdict criteria. */
  criterionIds: string[]
  /**
   * The same decoys and criteria with their prose attached.
   *
   * The judge only needs the ids — it reads the rubric verbatim. The drill
   * builder needs the text, because a rep is built out of a decoy's own claim
   * rather than out of anything separately authored.
   */
  decoys: Decoy[]
  criteria: Criterion[]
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

  const decoys = parseDecoys(section(markdown, 'Decoys'))
  const criteria = parseCriteria(section(markdown, 'Reasoning criteria'))

  return {
    rootCause,
    decoyIds: decoys.map((d) => d.id),
    criterionIds: criteria.map((c) => c.id),
    decoys,
    criteria,
  }
}

function parseDecoys(body: string): Decoy[] {
  // Scoped to the Decoys section so a decoy mentioned in prose elsewhere
  // (grading notes, the writeup) is not mistaken for a definition.
  //
  // Blocks rather than lines: decoy_3's title in scenario 1 wraps onto a
  // second line, and a line-oriented parse silently drops half of it.
  const decoys: Decoy[] = []
  for (const block of bulletBlocks(body, /\*\*decoy_\d+/)) {
    const m = /^\*\*(decoy_\d+)\s*[—–-]?\s*([\s\S]*?)\*\*([\s\S]*)$/.exec(block)
    if (!m) continue
    decoys.push({
      id: m[1]!,
      title: unquote(unwrap(m[2] ?? '')),
      body: unwrap(m[3] ?? ''),
    })
  }

  const ids = decoys.map((d) => d.id)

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

  return decoys
}

function parseCriteria(body: string): Criterion[] {
  const criteria: Criterion[] = []
  for (const block of bulletBlocks(body, /\[[ xX]?\]\s*\*\*[a-z0-9]/)) {
    const m = /^\[[ xX]?\]\s*\*\*([a-z0-9][a-z0-9-]*)\*\*\s*[—–-]?\s*([\s\S]*)$/.exec(block)
    if (!m) continue
    criteria.push({ id: m[1]!, description: unwrap(m[2] ?? '') })
  }

  const ids = criteria.map((c) => c.id)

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

  return criteria
}

function firstDuplicate(values: string[]): string | null {
  const seen = new Set<string>()
  for (const v of values) {
    if (seen.has(v)) return v
    seen.add(v)
  }
  return null
}
