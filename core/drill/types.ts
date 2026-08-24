/**
 * The short-form practice unit.
 *
 * A session is 5–10 minutes: a handful of keyed reps, then one written answer.
 * The written one is last on purpose — the point of the daily tier is holding
 * attention, and a session that ends in a tap has not asked for any.
 *
 * Nothing here is authored. Every rep is derived from material a scenario
 * already carries: `rubric.md`'s decoys, the golden fixtures and their expected
 * verdicts, and the rubric's reasoning criteria. A new scenario grows the deck
 * without anybody writing a drill.
 */

/** What judgment a rep exercises. The unit of spaced repetition — see schedule.ts. */
export type Mode =
  | 'mitigation-for-mechanism'
  | 'grading-an-artifact'
  | 'generalising-a-fix'

export const MODE_LABEL: Record<Mode, string> = {
  'mitigation-for-mechanism': 'taking a mitigation for a mechanism',
  'grading-an-artifact': 'crediting prose that states no mechanism',
  'generalising-a-fix': 'saying why a fix generalises',
}

export interface Choice {
  /** Short label shown above the option. */
  tag: string
  text: string
}

export interface Quote {
  src: string
  text: string
}

interface RepBase {
  id: string
  mode: Mode
  /** Rep-type label shown in the UI. */
  kind: string
  prompt: string
  ask: string
  /** Where this rep came from, shown after answering. Keeps the deck auditable. */
  source: string
  quote?: Quote
}

export interface ChoiceRep extends RepBase {
  type: 'choice'
  choices: Choice[]
  answer: number
  okTitle: string
  okBody: string
  noTitle: string
  noBody: string
}

export interface WriteRep extends RepBase {
  type: 'write'
  criterionId: string
  placeholder: string
  /** Revealed after submitting so the learner marks their own answer (v0: no model call). */
  criterion: string
  /** Phrases that indicate the mechanism was named rather than a decoy. */
  looksRight: string[]
  looksWrong: string[]
}

export type Rep = ChoiceRep | WriteRep

export interface Session {
  scenario: string
  scenarioTitle: string
  reps: Rep[]
}

/** One completed rep, appended to the episodic log. */
export interface RepResult {
  repId: string
  mode: Mode
  correct: boolean
}
