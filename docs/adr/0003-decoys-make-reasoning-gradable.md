# ADR 0003 — Decoys are the reasoning-grading mechanism

**Status:** accepted · 2026-08-18

## Context
"Evaluate the reasoning" is easy to say and hard to make concrete. An LLM judging free prose against vague criteria produces agreeable, low-signal verdicts — and the specific failure this project targets is *false confidence*, which agreeable grading actively manufactures.

## Decision
Every scenario's hidden rubric names the true root cause **and** 2+ plausible decoys. The verdict reports `rootCause: identified | decoy_N | missed`.

## Consequences
- Reasoning grading becomes a discrimination task with a known answer key, not an essay score.
- The got-lucky case is catchable: checks green + `decoy_2` named means the fix worked for reasons the author does not understand.
- Authoring cost rises — plausible decoys must come from real wrong answers, not invented ones. A decoy nobody would believe tests nothing.
- Decoys are never revealed, even post-submit. Revealing them would train pattern-matching on this scenario's list instead of causal reasoning.
- Testable: fixture artifacts naming each decoy must be rejected. If the judge accepts one, the product's central claim is hollow.
