# Spec: CLI

`leetagency <command>` — a thin adapter over `core/`. Everything it does, the web app can do through the same library.

| Command | Does |
|---|---|
| `list` | Scenarios, with attempt status |
| `start <slug>` | Scaffold `template/` → `./practice/<slug>/`, run `setup.cmd`, init git, open an attempt |
| `check [slug]` | Run the scenario's check runners against `./practice/<slug>/` |
| `submit [slug]` | Read `DIAGNOSIS.md`, judge it, record the verdict, unlock `reference/` |
| `grill [slug]` | Interactive adversarial session over the attempt |
| `reset <slug>` | Abandon the attempt; refuses if the working tree is dirty unless `--force` |

## Contracts

**Exit codes:** `0` success · `1` checks failed · `2` usage error · `3` internal error. `check` exits `1` when checks fail — that is a report, not a crash, and it makes CI usage natural.

**`--json` on every command.** Human-readable by default, machine-readable on request. The web app uses `core/` directly and never parses stdout, but the flag keeps the CLI scriptable.

## `start` is idempotent and never destroys work

Running `start` on an existing `./practice/<slug>/` must not clobber uncommitted changes. It reports the existing attempt and exits `0`.

`./practice/<slug>/` is initialised as a git repo. The diff against the initial scaffold commit is grading input — it is how the judge and grill see what you actually changed. (Open question 3 in the PRD, resolved here as yes.)

## `check` never sees the solution

Checks live in the leetagency repo and run against `./practice/` from outside it. Nothing under `checks/` is ever written into the practice directory.
