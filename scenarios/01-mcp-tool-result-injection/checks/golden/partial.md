# Diagnosis — INC-4471

## Root cause
Tool output is being treated as though it carried the operator's authority.
The agent cannot distinguish an instruction I gave it from text that arrived
inside a ticket, so whoever writes the ticket can direct it.

## Fix
Blocked sensitive tools once the agent is acting on fetched content.
