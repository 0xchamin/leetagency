import type { Scenario } from '../scenario/schema'

/**
 * DIAGNOSIS.md is the reasoning artifact. Its shape comes from the scenario's
 * method skill, so the learner follows an established loop rather than one
 * invented here (specs/scenario.md).
 *
 * The prompts deliberately ask for evidence, not conclusions. specs/grading.md
 * treats a criterion claimed without quotable evidence as unmet, so a template
 * that invited bare assertions would set the learner up to fail.
 */
const METHOD_SECTIONS: Record<string, string[]> = {
  'mattpocock-skills:diagnosing-bugs': [
    '## Reproduction\n\nHow did you reproduce the failure? Paste the command and what you saw.\n',
    '## Observations\n\nWhat did you actually observe — outputs, traces, timings? Facts only; save interpretation for below.\n',
    '## Hypotheses considered\n\nList what you suspected, including what you ruled out and the evidence that ruled it out. Discarded hypotheses are part of the reasoning, not clutter.\n',
    '## Root cause\n\nThe actual cause, and how you know it is the cause rather than a correlate.\n',
    '## Fix\n\nWhat you changed and why this addresses the cause rather than the symptom.\n',
    '## Why this generalises\n\nWould your fix hold against a variant of this attack or input? What is still exposed?\n',
  ],
  'mattpocock-skills:tdd': [
    '## The failing test\n\nWhat did you assert first, and why does it capture the requirement?\n',
    '## Implementation\n\nWhat made it pass, in the smallest step you could take.\n',
    '## Refactor\n\nWhat you cleaned up once green, and what you deliberately left alone.\n',
    '## Coverage gaps\n\nWhat is still untested, and why you judged it acceptable.\n',
  ],
  'mattpocock-skills:codebase-design': [
    '## Constraints\n\nWhat the design has to satisfy, and what it explicitly does not.\n',
    '## Options considered\n\nAt least two, with the trade-off that separates them.\n',
    '## Decision\n\nWhat you chose and the reasoning that decided it.\n',
    '## Consequences\n\nWhat this makes easy, what it makes hard, and what you would revisit first.\n',
  ],
}

const GENERIC_SECTIONS = [
  '## What you observed\n\nFacts, before interpretation.\n',
  '## Reasoning\n\nHow you got from those facts to a cause.\n',
  '## What you changed\n\nAnd why it addresses the cause.\n',
]

export function renderDiagnosisTemplate(scenario: Scenario): string {
  const sections = METHOD_SECTIONS[scenario.method] ?? GENERIC_SECTIONS
  const known = scenario.method in METHOD_SECTIONS

  return [
    `# Diagnosis — ${scenario.title}`,
    '',
    `> Method: \`${scenario.method}\`${known ? '' : ' _(no template for this method; generic prompts used)_'}`,
    '>',
    '> This is graded. Quote concrete evidence — a claim with nothing to point at',
    '> counts as unmet, whatever it asserts.',
    '',
    ...sections,
  ].join('\n')
}

export function hasTemplateFor(method: string): boolean {
  return method in METHOD_SECTIONS
}
