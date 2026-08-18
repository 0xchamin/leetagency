# ADR 0001 — Local-first, single user

**Status:** accepted · 2026-08-18

## Context
The obvious default for a "practice platform" is a hosted multi-user web app. That brings auth, multi-tenancy, per-user isolation, untrusted code execution, and hosting cost.

## Decision
MVP is local-first and single-user. leetagency runs on the practitioner's machine, beside their `mincha_brain` clone.

## Consequences
- **The untrusted-execution problem disappears.** One user running their own code on their own machine needs no sandbox. Earlier drafts spent most of their complexity budget here.
- Real environments become possible: real deps, real processes, real failure.
- No auth, no tenancy, no hosting in the MVP.
- Practising from a phone is out. Accepted.
- Hosted multi-user stays reachable via ADR 0002's `core/` seam — a new adapter plus auth, not a rewrite.
