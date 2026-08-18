import { z } from 'zod'

/**
 * Event types are an OPEN set, deliberately.
 *
 * New types append; existing ones never change meaning. A reader encountering
 * an unknown type must skip it rather than fail — otherwise an old build
 * cannot read a log written by a newer one, and the episodic log stops being
 * durable (ADR 0006).
 */
export const EVENT_TYPES = [
  'scaffolded',
  'check_run',
  'artifact_submitted',
  'verdict',
  'grill_turn',
  'reference_unlocked',
  'reset',
] as const

export const EventSchema = z.object({
  id: z.string(),
  ts: z.iso.datetime(),
  attemptId: z.string(),
  scenario: z.string(),
  type: z.string(), // intentionally not an enum — see above
  data: z.record(z.string(), z.unknown()).default({}),
})
export type Event = z.infer<typeof EventSchema>
export type KnownEventType = (typeof EVENT_TYPES)[number]

export const CheckResultSchema = z.object({
  id: z.string(),
  runner: z.string(),
  passed: z.boolean(),
  required: z.boolean(),
  detail: z.record(z.string(), z.unknown()).default({}),
})
export type CheckResult = z.infer<typeof CheckResultSchema>

export const CheckRunSchema = z.object({
  ts: z.iso.datetime(),
  results: z.array(CheckResultSchema),
  passed: z.boolean(),
})
export type CheckRun = z.infer<typeof CheckRunSchema>

export const VerdictSchema = z.object({
  /** identified | decoy_N | missed — see specs/grading.md. The field that matters. */
  rootCause: z.string(),
  criteria: z.array(
    z.object({
      id: z.string(),
      met: z.boolean(),
      /** Required when met. Enforced in code, not left to the model. */
      evidence: z.string().nullable(),
    }),
  ),
  summary: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  provider: z.string(),
  model: z.string(),
})
export type Verdict = z.infer<typeof VerdictSchema>

export const AttemptSchema = z.object({
  id: z.string(),
  scenario: z.string(),
  startedAt: z.iso.datetime(),
  submittedAt: z.iso.datetime().nullable().default(null),
  practiceDir: z.string(),
  checkRuns: z.array(CheckRunSchema).default([]),
  artifact: z.string().nullable().default(null),
  verdict: VerdictSchema.nullable().default(null),
  grill: z
    .object({
      turns: z.array(z.object({ role: z.enum(['grill', 'learner']), text: z.string(), ts: z.iso.datetime() })),
      concluded: z.boolean(),
    })
    .default({ turns: [], concluded: false }),
  abandonedAt: z.iso.datetime().nullable().default(null),
})
export type Attempt = z.infer<typeof AttemptSchema>

export const UsageSchema = z.object({
  ts: z.iso.datetime(),
  attemptId: z.string().nullable(),
  callSite: z.enum(['judge', 'grill', 'authoring']),
  provider: z.string(),
  model: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  /** Recorded explicitly so caching can be verified, not assumed. */
  cacheReadTokens: z.number().int().nonnegative().default(0),
  cacheCreationTokens: z.number().int().nonnegative().default(0),
})
export type UsageRecord = z.infer<typeof UsageSchema>
