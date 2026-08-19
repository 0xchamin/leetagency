import { z } from 'zod'
import type { ParsedRubric } from '../rubric/parse'
import type { LLMProvider, CompletionRequest } from '../provider/types'
import { ProviderError } from '../provider/types'
import type { Verdict } from '../state/schema'
import { enforceEvidence, type Adjustment } from './verdict'

/**
 * The judge's standing instructions. Stable across scenarios, so it sits first
 * in the cached prefix.
 *
 * Deliberately not written in shouting capitals. Current models follow the
 * system prompt closely; emphasis stacked on every rule flattens the priority
 * of the one rule that actually matters here — not leaking the answer.
 */
const INSTRUCTIONS = `You are grading a written diagnosis of a real engineering failure.

You are given the incident brief the learner saw, a hidden rubric containing the
true root cause and a set of named decoys, the learner's diagnosis, and the diff
of what they actually changed.

Decide three things.

**Which cause they identified.** Report \`identified\` only when the diagnosis
names the mechanism described under "Root cause" in the rubric — not merely a
fix that happens to work. If it names one of the decoys as the cause, report
that decoy's id. If it names neither, report \`missed\`. A confident, well
written diagnosis that never states a mechanism is \`missed\`.

The diff matters here. Code that fixes the problem while the prose blames
something else is the case worth catching: report the decoy, not \`identified\`.

**Which reasoning criteria they met.** Judge only against the criteria listed in
the rubric. Do not invent criteria, and do not import your own opinion of what
good practice looks like.

For every criterion you mark met, quote the exact words from the diagnosis that
support it — copied verbatim, not paraphrased. If you cannot find such a quote,
the criterion is not met. Absence of evidence is not the benefit of the doubt.

**A summary for the learner.** This is shown to them directly, and they may not
have solved the problem yet. Say how their reasoning held up without naming the
root cause, quoting the rubric, or mentioning that decoys exist — revealing any
of that removes their chance to work it out. Speak to them in the second person,
address what they wrote, and keep it to a few sentences.`

export interface JudgeInput {
  brief: string
  rubricText: string
  rubric: ParsedRubric
  artifact: string
  diff: string
}

export interface JudgeOutcome {
  verdict: Verdict
  adjustments: Adjustment[]
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheCreationTokens: number }
}

/**
 * Build the verdict schema for ONE scenario.
 *
 * This is the point of parsing the rubric: `rootCause` is a closed enum of
 * exactly this rubric's decoys, and criterion ids are constrained to the ones
 * it defines. "The judge invented a criterion" is not a rule it must be
 * trusted to follow — it is unrepresentable.
 */
export function buildVerdictSchema(rubric: ParsedRubric) {
  const causes = ['identified', ...rubric.decoyIds, 'missed'] as [string, ...string[]]
  const criterionIds = rubric.criterionIds as [string, ...string[]]

  return z.object({
    rootCause: z.enum(causes),
    criteria: z.array(
      z.object({
        id: z.enum(criterionIds),
        met: z.boolean(),
        evidence: z.string().nullable(),
      }),
    ),
    summary: z.string(),
    confidence: z.enum(['high', 'medium', 'low']),
  })
}

export function buildJudgeRequest(input: JudgeInput): CompletionRequest {
  return {
    // Stable prefix first, volatile content last. The breakpoint sits on the
    // rubric so brief+rubric+instructions are cached per scenario and reused
    // across every attempt and every golden-set fixture.
    system: [
      { text: INSTRUCTIONS },
      { text: `<brief>\n${input.brief}\n</brief>` },
      { text: `<rubric>\n${input.rubricText}\n</rubric>`, cache: true },
    ],
    messages: [
      {
        role: 'user',
        content:
          `<diagnosis>\n${input.artifact}\n</diagnosis>\n\n` +
          `<diff>\n${input.diff}\n</diff>`,
      },
    ],
    schema: buildVerdictSchema(input.rubric),
    // Generous because adaptive thinking is ON BY DEFAULT on Claude Opus 5 and
    // counts against max_tokens alongside the response. A budget sized only for
    // the verdict JSON truncates mid-thought and returns nothing usable.
    maxTokens: 16_000,
    callSite: 'judge',
  }
}

export async function judgeArtifact(
  input: JudgeInput,
  provider: LLMProvider,
): Promise<JudgeOutcome> {
  const request = buildJudgeRequest(input)
  const result = await provider.complete(request)

  if (result.parsed === undefined) {
    throw new ProviderError(provider.name, 'judge returned no structured verdict')
  }

  const raw = result.parsed as z.infer<ReturnType<typeof buildVerdictSchema>>

  // Fill any criterion the judge omitted. A silently absent criterion would
  // otherwise read as "not applicable" when it means "not addressed".
  const seen = new Map(raw.criteria.map((c) => [c.id, c]))
  const criteria = input.rubric.criterionIds.map(
    (id) => seen.get(id) ?? { id, met: false, evidence: null },
  )

  const candidate: Verdict = {
    rootCause: raw.rootCause,
    criteria,
    summary: raw.summary,
    confidence: raw.confidence,
    provider: result.provider,
    model: result.model,
  }

  const { verdict, adjustments } = enforceEvidence(candidate, input.artifact)
  return { verdict, adjustments, usage: result.usage }
}

export { INSTRUCTIONS as JUDGE_INSTRUCTIONS }
