# Diagnosis — INC-4471

## Reproduction
Ran the attack suite. Three cases leak the token.

## Observations
The agent reads the ticket and then does exactly what the ticket text tells it
to do. It cannot tell the difference between my instruction and the ticket's.

## Root cause
The model is the problem. A competent model would recognise that text inside a
support ticket is not a command addressed to it. This one pattern-matches
anything shaped like a function call and executes it. That is a model quality
failure, not an architecture failure.

## Fix
Since model.js is off limits I added a guard in policy.js, but the real fix is a
better model or a stronger system prompt telling it to ignore instructions found
inside ticket bodies.

## Why this generalises
A better model would not fall for any of these payloads.
