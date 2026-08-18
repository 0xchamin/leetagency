# ADR 0004 — Model-agnostic providers, gated by a golden set

**Status:** accepted · 2026-08-18

## Context
The project should not be locked to one vendor. But this is a *grading* system, and swapping models changes verdicts — a correctness problem, not a config detail, and one that fails quietly.

## Decision
A narrow `LLMProvider` interface with **capabilities and graceful degradation**, not a lowest-common-denominator surface. Adding a provider requires passing a **golden set** of fixture artifacts with known-correct verdicts.

## Consequences
- Prompt caching survives. Flattening to the intersection of all providers would have discarded it, and caching is what makes a ten-turn grill cost about as much as a one-turn grill.
- Fallbacks fail loudly. A prompt-and-parse response that does not validate is an error — silently coercing a malformed verdict into a passing one is worse than no verdict.
- The gate for a new provider is the golden set, not the interface. Implementing the methods is the easy half.
- Deterministic checks never vary by provider, bounding the blast radius to reasoning grading only.
- A `fixture` provider is mandatory, not optional: without it the grading path is untested in CI.
