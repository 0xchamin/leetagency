/**
 * Single source of truth for scenario visibility.
 *
 * Both the scaffolder and the CI leak test read these lists. Keeping them in
 * one place is deliberate: if they drifted, the scaffolder could start copying
 * something the leak test no longer checks for, and a leak is silent — it
 * turns the exercise into copying without any test going red.
 *
 * See specs/scenario.md § "Visibility is load-bearing".
 */

/** Copied verbatim into the learner's practice directory. */
export const SCAFFOLDED_PATHS = ['BRIEF.md', 'template'] as const

/** Never copied. Not after submit, not ever. */
export const HIDDEN_PATHS = ['checks', 'rubric.md', 'reference'] as const

/** Readable by the learner only after submitting. */
export const UNLOCKED_ON_SUBMIT = ['reference'] as const

export function isHiddenPath(relPath: string): boolean {
  const head = relPath.split('/')[0]
  return HIDDEN_PATHS.some((h) => h === head)
}
