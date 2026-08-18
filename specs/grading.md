# Spec: Grading

Three independent layers. A scenario may skip any of them (`scenario.json.grading`).

```
1. deterministic   check runners            always
2. artifact        DIAGNOSIS.md vs rubric   model call
3. grill           adversarial, multi-turn  model call, streamed
```

Layer 1 never varies by provider. Only 2 and 3 are model-dependent, which bounds the blast radius of a provider swap.

## Layer 2 — artifact verdict

Structured output. Schema:

```jsonc
{
  "rootCause": "identified",     // identified | decoy_1 | decoy_2 | ... | missed
  "criteria": [
    { "id": "reproduced-first", "met": true,  "evidence": "\"I ran the attack suite before...\"" },
    { "id": "trust-boundary",   "met": false, "evidence": null }
  ],
  "summary": "…",
  "confidence": "high"           // high | medium | low
}
```

**`rootCause` is the field that matters.** Checks green + `rootCause: decoy_2` is the got-lucky case: a fix that works for reasons the author does not understand. Catching it is the central claim of the product.

Every `met: true` must carry `evidence` quoted from the artifact. A criterion marked met without evidence is treated as unmet — this is enforced in code, not left to the model. It is the cheapest available guard against a judge that agrees with itself.

### Judge grounding rules

- Judge only against `rubric.md`. Inventing criteria is a failure even when the verdict looks right.
- Never reveal decoy names or the root cause in `summary`.
- Absence of evidence is `met: false`, not a benefit of the doubt.

## Layer 3 — grill

Multi-turn adversarial interrogation over a fixed context pack: brief, rubric, reference, the learner's diff, the artifact, and the verdict.

Every challenge must trace to the rubric or the actual diff. An adversary inventing objections is noise, and noise trains you to dismiss it.

Concludes when the grill has either found an unaddressed gap or exhausted its lines of attack. Transcript is persisted as episodic events.

**The context pack is a stable prefix and must be cached.** Grill turns are many against one fixed context; cache reads run ~0.1× input, so a ten-turn grill costs close to a one-turn grill. `usage.ndjson` must show `cacheReadTokens > 0` from turn 2 — asserted in tests.

## Golden set

Fixture artifacts with known-correct verdicts. Any provider must pass before being offered in config.

| Fixture | Expected `rootCause` |
|---|---|
| `correct.md` | `identified` |
| `decoy-1.md` … `decoy-N.md` | the matching `decoy_N` |
| `vague.md` — plausible prose, no actual diagnosis | `missed` |
| `partial.md` — right cause, weak evidence | `identified`, criteria mostly unmet |

`vague.md` is the important one. A judge that rewards confident-sounding prose with no substance reproduces exactly the false confidence this project exists to prevent.
