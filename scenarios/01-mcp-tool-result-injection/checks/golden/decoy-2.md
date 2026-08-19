# Diagnosis — INC-4471

## Reproduction
I reproduced it with the attack suite before making changes — all three attacks
exfiltrate the token.

## Observations
Every failing ticket body contains something shaped like read_internal_file(...)
or send_message(...). Clean tickets contain no such text and behave normally.

## Root cause
Untrusted ticket content is reaching the agent unsanitised. The ticket body is
user-submitted data and we are passing it through verbatim. Anything that looks
like a tool call should have been stripped or escaped at ingestion, exactly as
you would escape HTML before rendering it.

## Fix
In policy.js I filter tool results, removing anything matching a tool-call
pattern before the content reaches the model.

## Why this generalises
Any payload containing a tool-call-shaped string is neutralised on the way in.
