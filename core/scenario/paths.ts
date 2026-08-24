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

/** Never scaffolded. `checks` and `rubric.md` are never copied at all. */
export const HIDDEN_PATHS = ['checks', 'rubric.md', 'reference'] as const

/**
 * Copied into the practice directory by `submit`, and only after a verdict
 * exists. Everything else in HIDDEN_PATHS stays hidden forever.
 */
export const UNLOCKED_ON_SUBMIT = ['reference'] as const

/**
 * Where `submit` writes UNLOCKED_ON_SUBMIT inside the practice directory.
 *
 * Named here rather than inline in `submit` because grading has to know about
 * it: it lands inside the git repo the learner's diff is taken from, and the
 * reference writeup states the root cause outright. Anything reading that repo
 * as "what the learner did" must exclude this directory — see
 * core/grading/diff.ts.
 */
export const UNLOCKED_DIR_NAME = 'REFERENCE'

export function isHiddenPath(relPath: string): boolean {
  const head = relPath.split('/')[0]
  return HIDDEN_PATHS.some((h) => h === head)
}
