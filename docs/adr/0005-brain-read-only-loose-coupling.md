# ADR 0005 — `mincha_brain` is read-only and loosely coupled

**Status:** accepted · 2026-08-18 · supersedes an earlier draft

## Context
`mincha_brain` holds the knowledge. An earlier revision proposed parsing its `LEARNING.md` schema to auto-generate exercises. That was wrong on two counts: `LEARNING.md` is guidance for a human reader, not a machine schema, and generated drills produce recall practice rather than the judgment this project targets.

## Decision
leetagency **reads** the brain and never writes to it. Coupling is by topic slug only. No `LEARNING.md` parsing. The seam is a coverage map: which topics have been studied but never practised.

## Consequences
- The brain's contract stays sovereign — it has `validate.py` enforcing it in CI, and a second tool mutating the vault invites breakage.
- leetagency runs standalone; `BRAIN_PATH` unset degrades to no coverage map, nothing else.
- Scenarios stay hand-authored from real systems. Provenance may come from the brain; content does not.
- Auto-generation is not foreclosed, but it comes only after hand-authored scenarios establish a quality bar to hold it to.
