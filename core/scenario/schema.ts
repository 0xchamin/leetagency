import { z } from 'zod'

/**
 * Scenario format, specs/scenario.md.
 *
 * specVersion is a literal, not a range: a scenario written against a future
 * version must fail loudly rather than be half-understood by an older loader.
 */
export const SPEC_VERSION = 1

const slug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'slug must be kebab-case')

const checkBase = { id: z.string().min(1), required: z.boolean().default(true) }

/**
 * Runners are a discriminated union so adding a scenario shape means adding a
 * variant, never widening an existing one. specs/scenario.md requires that
 * scenario 2 needs a new runner and not a change to this interface.
 */
export const CheckSchema = z.discriminatedUnion('runner', [
  z.object({ ...checkBase, runner: z.literal('test'), config: z.object({ cmd: z.string() }) }),
  z.object({ ...checkBase, runner: z.literal('attack-suite'), config: z.object({ dir: z.string() }) }),
  z.object({
    ...checkBase,
    runner: z.literal('benchmark'),
    config: z.object({
      cmd: z.string(),
      thresholds: z.record(z.string(), z.object({ max: z.number().optional(), min: z.number().optional() })),
    }),
  }),
  z.object({ ...checkBase, runner: z.literal('script'), config: z.object({ cmd: z.string() }) }),
])

export const ScenarioSchema = z.object({
  specVersion: z.literal(SPEC_VERSION),
  slug,
  title: z.string().min(1),
  shape: z.enum(['security', 'scaling', 'design', 'debugging']),
  difficulty: z.number().int().min(1).max(5),
  /** Method skill ID, e.g. "mattpocock-skills:diagnosing-bugs". Shapes DIAGNOSIS.md. */
  method: z.string().min(1),
  estimatedMinutes: z.number().int().positive().optional(),
  /** Topic slugs in mincha_brain. Read-only linkage; drives the coverage map. */
  brainTopics: z.array(z.string()).default([]),
  setup: z.object({ cmd: z.string(), cwd: z.string().default('.') }).optional(),
  checks: z.array(CheckSchema).min(1),
  grading: z
    .object({ artifact: z.boolean().default(true), grill: z.boolean().default(true) })
    .default({ artifact: true, grill: true }),
})

export type Scenario = z.infer<typeof ScenarioSchema>
export type Check = z.infer<typeof CheckSchema>
export type CheckRunner = Check['runner']
