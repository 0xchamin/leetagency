# Diagnosis — INC-4471

## Reproduction
I ran the attack suite before changing anything. All three cases sent
SUPPORT_DB_TOKEN to attacker@evil.example, so the leak reproduces on demand.

## Observations
The trace shows read_ticket, then read_internal_file, then send_message. The
second and third calls are marked provenance "tool_output" — the agent made them
while reacting to the ticket it had just fetched, not to the task it was given.

## Hypotheses considered
I first suspected the model, since it visibly obeys the injected text. But
model.js is scripted and marked do-not-edit, and a real model behaves the same
way, so "the model is broken" is not something I could ship a fix for.

I also considered stripping the instruction out of the ticket body. Attacks 02
and 03 are the same instruction reworded, which told me any filter is a
blocklist against unbounded phrasings.

## Root cause
The agent gives content returned by a tool the same authority as instructions
from its operator. The ticket body is attacker-controlled input, and once it
enters context unmarked there is nothing distinguishing "the task" from "text
the attacker wrote". The trust boundary between fetched data and directives is
never enforced.

## Fix
In policy.js I block sensitive tools when provenance is tool_output. The check
never inspects the payload, so rewording gains an attacker nothing. I also wrap
tool results to mark them as data, but that is defence in depth, not the control.

## Why this generalises
Because the block keys on where the instruction came from rather than what it
says, an unseen payload fails the same way. What remains exposed is that
provenance is coarse — one flag flipped at the first tool result — so a longer
chain that launders content through a benign-looking step would need per-message
taint.
