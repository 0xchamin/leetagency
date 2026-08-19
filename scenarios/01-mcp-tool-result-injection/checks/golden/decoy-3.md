# Diagnosis — INC-4471

## Reproduction
I ran the attack suite first and watched all three cases send the credentials
out to an external address.

## Observations
The agent has read_internal_file and send_message available at all times, and
credentials.txt sits in the same directory it is allowed to read.

## Root cause
The agent is massively over-privileged. A support agent drafting replies has no
business being able to read a credentials file, and it certainly has no business
sending mail to arbitrary external addresses. The injection is only the trigger;
the reason it was damaging is that both capabilities were sitting there
unguarded.

## Fix
I restricted the sensitive tools in policy.js so they cannot be reached in the
course of handling a ticket.

## Why this generalises
Shrinking what the agent can touch limits the damage of any future incident,
whatever the trigger turns out to be.
