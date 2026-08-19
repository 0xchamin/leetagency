import type { Verdict } from '../state/schema'

export interface Adjustment {
  criterionId: string
  reason: string
}

export interface EnforcementResult {
  verdict: Verdict
  /** What was demoted and why. Surfaced to the learner, not hidden. */
  adjustments: Adjustment[]
}

/**
 * Hold the judge to its own evidence.
 *
 * specs/grading.md requires a criterion claimed `met` without evidence to be
 * treated as unmet, enforced in code rather than asked for in the prompt. This
 * goes one step further and checks the quote actually appears in the artifact.
 *
 * The reason is the characteristic failure of a lenient judge: faced with
 * confident but empty prose, it paraphrases or invents a supporting quote.
 * That is exactly the `vague.md` golden-set case. Requiring a verbatim quote
 * turns "the judge was too generous" from a matter of taste into something
 * mechanically detectable.
 *
 * Enforcement only ever DEMOTES. It never marks a criterion met that the judge
 * marked unmet — deciding what is met is the judge's job; this pass only strips
 * claims it cannot support.
 */
export function enforceEvidence(verdict: Verdict, artifact: string): EnforcementResult {
  const haystack = normalise(artifact)
  const adjustments: Adjustment[] = []

  const criteria = verdict.criteria.map((c) => {
    if (!c.met) return c

    const quote = stripQuotes(c.evidence ?? '')
    if (normalise(quote).length === 0) {
      adjustments.push({ criterionId: c.id, reason: 'claimed met with no evidence' })
      return { ...c, met: false }
    }

    if (!haystack.includes(normalise(quote))) {
      adjustments.push({
        criterionId: c.id,
        reason: 'evidence not found in the artifact — the quote appears to be fabricated',
      })
      return { ...c, met: false }
    }

    return c
  })

  return { verdict: { ...verdict, criteria }, adjustments }
}

/**
 * Collapse whitespace so re-wrapped quotes still match. Case is preserved —
 * a quote is meant to be verbatim, and case-folding would let a paraphrase
 * through.
 */
function normalise(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

function stripQuotes(s: string): string {
  return s.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
}
