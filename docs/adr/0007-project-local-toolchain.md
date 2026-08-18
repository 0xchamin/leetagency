# ADR 0007 — Project-local toolchain, nothing installed machine-wide

**Status:** accepted · 2026-08-18

## Context
The machine had no Node and no container or VM runtime — no Docker, OrbStack, colima, Lima or UTM. The requirement was an isolated dev environment with no machine-wide installs.

These two facts are in tension: every container or VM runtime is itself a machine-wide install, so a "real VM" could not be reached without violating the constraint it was meant to satisfy.

## Decision
Node lives in `.tooling/node` inside the repo, downloaded and checksum-verified by `scripts/bootstrap.sh`, reached only through the `./dev` wrapper. `npm_config_prefix` is pinned inside the repo so even `-g` installs stay contained.

## Consequences
- Zero machine-wide footprint. Nothing touches `/opt/homebrew`, `/usr/local` or `~`; deleting the repo removes every trace. Verified: `which node` still reports not found.
- No prerequisites — works on a machine with nothing installed.
- Reproducible: `.tooling/` is git-ignored and rebuilt by `bootstrap.sh`, checksum-verified against `SHASUMS256.txt`.
- **This is package isolation, not kernel isolation.** It is not a VM. Processes run as the user, on the host filesystem, with normal network access.
- That distinction becomes load-bearing later: practice environments run real processes, and scenario 1 deliberately ships a vulnerable MCP server. Locally that is acceptable — it is the user's own machine, running code they chose to fetch. Hosted (PRD §13) it is not, and containerised per-tenant execution becomes mandatory there.
- Revisit if a scenario ever needs isolation for correctness rather than convenience.
