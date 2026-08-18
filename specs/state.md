# Spec: On-Disk State

`.leetagency/` at the repo root. Git-ignored. JSON — inspectable and diffable.

```
.leetagency/
  config.json          provider selection, BRAIN_PATH override
  attempts/
    <attempt-id>.json  one file per attempt (append-only within the file)
  events.ndjson        append-only episodic log — never rewritten
  usage.ndjson         append-only per-model-call accounting
```

## Append-only is a hard rule

`events.ndjson` and `usage.ndjson` are **append-only, newline-delimited, and never rewritten in place.**

This is the substrate for the episodic-memory north star (PRD §9). Retrofitting a coherent event history onto ad-hoc logs is expensive; appending to a schema'd stream from day one costs nothing now. It also makes every session replayable, which is what observability means here.

Nothing in the MVP reads these back for recall. They are written correctly anyway.

## Event

```jsonc
{
  "ts": "2026-08-18T09:14:22.481Z",
  "attemptId": "att_01J...",
  "scenario": "mcp-tool-result-injection",
  "type": "scaffolded",   // scaffolded | check_run | artifact_submitted
                          // | verdict | grill_turn | reference_unlocked | reset
  "data": { }             // type-specific, additive only
}
```

`type` is an open set — new types append, existing ones never change meaning.

## Attempt

```jsonc
{
  "id": "att_01J...",
  "scenario": "mcp-tool-result-injection",
  "startedAt": "...",
  "submittedAt": null,
  "practiceDir": "./practice/mcp-tool-result-injection",
  "checkRuns": [ { "ts": "...", "results": [ { "id": "attacks", "passed": false, "detail": {} } ] } ],
  "artifact": null,
  "verdict": null,
  "grill": { "turns": [], "concluded": false }
}
```

Multiple attempts per scenario are expected and are signal, not failure — the diff between attempt 1 and attempt 3 is the learning.

## Usage

```jsonc
{
  "ts": "...", "attemptId": "att_01J...", "callSite": "judge",  // judge | grill | authoring
  "provider": "anthropic", "model": "claude-opus-5",
  "inputTokens": 12043, "outputTokens": 811,
  "cacheReadTokens": 11200, "cacheCreationTokens": 0
}
```

Cache fields are recorded explicitly so caching can be *verified* rather than assumed. A grill whose `cacheReadTokens` stays zero across turns is silently paying full price — invisible without this.
