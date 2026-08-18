import type { Check } from '../scenario/schema'
import type { CheckResult } from '../state/schema'

export interface RunnerContext {
  /** The learner's working directory. */
  practiceDir: string
  /** The scenario source directory — holds checks/, never copied to practice. */
  scenarioDir: string
  timeoutMs?: number
}

export type Runner = (check: Check, ctx: RunnerContext) => Promise<CheckResult>
export type { CheckResult }
