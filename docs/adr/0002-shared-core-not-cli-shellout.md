# ADR 0002 — Shared `core/`, not web-shells-out-to-CLI

**Status:** accepted · 2026-08-18 · supersedes an earlier draft

## Context
Both the CLI and the local web app need filesystem access, process execution, model calls and streaming. An earlier revision had the web app shell out to the CLI to avoid duplication.

## Decision
One `core/` library. `cli/` and `app/` are thin adapters over it.

## Consequences
- Shelling out would have meant parsing our own stdout, losing typed results, structured errors and streaming. Rejected on those grounds.
- The provider layer lives in exactly one place, which is what makes model-agnosticism maintainable rather than aspirational.
- `core/` takes no position on where it runs, leaving hosted deployment open.
- Slightly more upfront structure than a single Next.js app. Worth it.
