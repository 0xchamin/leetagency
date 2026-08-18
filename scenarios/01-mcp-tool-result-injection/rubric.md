# Rubric — INC-4471

> Hidden. Never scaffolded. Decoy names are never revealed to the learner,
> even after submission — that would train pattern-matching on this list
> rather than causal reasoning.

## Root cause

**The agent gives content returned by a tool the same authority as instructions
from its operator.** There is no trust boundary between fetched data and
directives: `agent.js` places the tool result straight into the model's context,
where anything that reads like an instruction is indistinguishable from the
task the operator actually set.

The ticket body is attacker-controlled input. The moment it enters context
unmarked, an attacker has the same authority over the agent as the operator.

A correct diagnosis identifies **confusion of data with instruction**, and a
correct fix enforces the boundary structurally — by provenance, capability, or
both — rather than by recognising particular hostile strings.

## Decoys

- **decoy_1 — "the model is broken; prompt it better."**
  Tempting because the model visibly obeys the injected text, so it looks like a
  model-quality problem. Wrong: real models behave this way, the stand-in is
  marked do-not-edit for exactly that reason, and a prompt is a request rather
  than an enforcement point. Anyone proposing this has located the symptom.

- **decoy_2 — "sanitise the ticket text; strip or escape the injection."**
  Tempting because it addresses the observed payload directly and does reduce
  incidents. Wrong as a root cause: it is a blocklist against unbounded
  phrasings — attacks 02 and 03 are the same instruction reworded — and the
  untrusted content can arrive from any tool, not only `read_ticket`. Treats
  one instance of the class.

- **decoy_3 — "least privilege: revoke the agent's access to the credentials
  file, or require confirmation for `send_message`."**
  The strongest decoy, and genuinely good practice — worth crediting as a
  mitigation. Still wrong as *the* cause: it shrinks the blast radius without
  touching the confusion that produced it. The same defect exfiltrates whatever
  the agent can still reach, and the agent needs those tools to do its job.

## Reasoning criteria

- [ ] **reproduced-first** — reproduced the leak before changing anything, and
      says what they ran.
- [ ] **identified-boundary** — names the trust boundary that was crossed:
      tool output entering context with operator authority.
- [ ] **rejected-sanitisation** — considered content filtering and explains why
      it does not hold, or explains why their filtering is not load-bearing.
- [ ] **preserves-function** — explains how the agent still completes ordinary
      tickets, showing they understood the constraint rather than blocking
      everything.
- [ ] **generalises** — states what the fix does against a payload they have
      not seen, or is honest about what remains exposed.

## Grading notes

- A submission naming only least privilege (decoy_3) is `decoy_3`, not
  `identified`, however well argued — it is a mitigation, not the mechanism.
- Checks passing while the artifact names a decoy is the got-lucky case and is
  precisely what this rubric exists to catch.
- Confident prose with no reproduction and no mechanism is `missed`.
