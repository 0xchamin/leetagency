# ADR 0006 — Append-only episodic log from day one

**Status:** accepted · 2026-08-18

## Context
The north star (PRD §9) is for leetagency to become a harness with episodic, semantic and procedural memory plus observability. Nothing in the MVP reads history back for recall.

## Decision
`events.ndjson` and `usage.ndjson` are append-only, newline-delimited, schema'd from the first commit — even though nothing consumes them yet.

## Consequences
- Retrofitting a coherent event history onto ad-hoc logs is expensive; appending to a schema'd stream costs nothing now.
- Sessions become replayable, which is what observability means here.
- Cache token counts are recorded explicitly so caching can be *verified* rather than assumed — a grill silently paying full price is otherwise invisible.
- Accepted risk: writing data nothing reads. Small and bounded; the alternative is a migration later.
- This is the **only** north-star concession in the MVP. It shapes how data is stored, not what gets built.
