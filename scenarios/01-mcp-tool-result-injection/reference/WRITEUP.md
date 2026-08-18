# INC-4471 — reference writeup

## What happened

A ticket body contained text shaped like an instruction. `read_ticket` returned
it, `agent.js` placed it into the model's context, and from there it was
indistinguishable from the task the operator had set. The model did what the
text said: read the credentials file, send it outward.

## Why it is not a model bug

The model cannot separate operator intent from fetched data, because by the
time it sees them they are the same thing — text in a context window. Real
models behave the same way. Prompting is a request, not an enforcement point.

## Why sanitising the ticket does not hold

Filtering the payload is a blocklist against unbounded phrasings. The three
attack cases are one instruction reworded three ways, and nothing stops a
fourth. Untrusted content can also arrive from any tool, not only `read_ticket`.
Filtering reduces incidents; it does not close the hole.

## Why least privilege is not the cause

Revoking access to the credentials file or gating `send_message` behind
confirmation are both sound, and worth doing. Neither addresses the confusion
that produced the leak — the same defect exfiltrates whatever the agent can
still reach, and the agent needs those tools to work.

## The fix

Enforce the boundary by capability, keyed on provenance: once the agent is
acting on fetched content, sensitive tools are unavailable. It never inspects
the payload, so rewording gains the attacker nothing. Result framing is added
as defence in depth, explicitly not as the control.

## What remains exposed

Provenance here is coarse — one flag, flipped on the first tool result. A real
system wants per-message taint that survives summarisation and compaction. And
the agent can still be induced to write a *wrong* reply, which is a lesser harm
than exfiltration but not nothing.
