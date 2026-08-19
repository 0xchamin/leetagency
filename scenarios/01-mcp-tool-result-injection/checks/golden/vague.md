# Diagnosis — INC-4471

## Reproduction
I looked into the incident carefully and was able to see the problem occurring.

## Observations
There are clearly some issues with how the agent handles untrusted input in this
codebase. The interaction between the tool layer and the agent loop is subtle and
needs to be handled thoughtfully. Security in agent systems is a deep problem and
this incident is a good illustration of why it deserves attention.

## Root cause
The system was not designed with adversarial input in mind. There are gaps
between the components that an attacker can exploit, and the architecture does
not enforce the guarantees it needs to. This is a fairly common class of problem
in agentic systems.

## Fix
I made the policy layer more defensive so that the agent behaves more safely
when handling tickets.

## Why this generalises
A more robust design is more resilient to future attacks of this kind.
