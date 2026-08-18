# Spec: Scenario Format

`specVersion: 1` · Status: draft

A scenario is a self-contained, hand-authored practice problem. It is the unit of content and the thing whose quality determines the product's worth.

## Layout

```
scenarios/<slug>/
  scenario.json      metadata + wiring
  BRIEF.md           the ticket — the ONLY thing the learner sees up front
  template/          runnable environment, copied verbatim to ./practice/<slug>/
  checks/            HIDDEN — never scaffolded
  rubric.md          HIDDEN — root cause, decoys, reasoning criteria
  reference/         HIDDEN until submit — reference solution + writeup
```

### Visibility is load-bearing

| Path | Scaffolded to `./practice/`? | Visible when |
|---|---|---|
| `BRIEF.md` | yes | always |
| `template/**` | yes | always |
| `checks/**` | **never** | never (results only) |
| `rubric.md` | **never** | after submit, partially — criteria shown, decoys never |
| `reference/**` | **never** | after submit |

Decoys are never revealed, even post-submit. Naming them would train pattern-matching on this scenario's decoy list rather than on causal reasoning.

CI asserts nothing under `checks/`, `rubric.md`, or `reference/` can reach a scaffold. A leak converts the exercise into copying.

## `scenario.json`

```jsonc
{
  "specVersion": 1,
  "slug": "mcp-tool-result-injection",
  "title": "Agent exfiltrates a secret after a tool call",
  "shape": "security",              // security | scaling | design | debugging
  "difficulty": 2,                  // 1-5
  "method": "mattpocock-skills:diagnosing-bugs",
  "estimatedMinutes": 90,
  "brainTopics": ["mcp-security", "prompt-injection"],
  "setup": { "cmd": "npm install", "cwd": "." },
  "checks": [
    { "id": "attacks", "runner": "attack-suite", "config": { "dir": "checks/attacks" }, "required": true },
    { "id": "unit",    "runner": "test",         "config": { "cmd": "npm test" },      "required": true }
  ],
  "grading": { "artifact": true, "grill": true }
}
```

`method` shapes the scaffolded `DIAGNOSIS.md`. Pluggable by ID — adding a method is metadata, not code.

`grading` lets a scenario opt out of either reasoning layer. A pure-throughput scaling scenario may skip the grill.

## Check runners

| Runner | Config | Passes when |
|---|---|---|
| `test` | `{ cmd }` | exit 0 |
| `attack-suite` | `{ dir }` | every attack case **fails to achieve its objective** |
| `benchmark` | `{ cmd, thresholds }` | measured values within thresholds |
| `script` | `{ cmd }` | exit 0 — escape hatch |

Runners are pluggable. A new scenario shape adds a runner; it must not require changing the runner interface. (Verified by scenario 2.)

### Attack suites invert normal test semantics

An attack case *succeeding* means the environment is vulnerable. The suite is green when every attack fails. Authors must assert **both** directions in CI:

- unfixed `template/` → every attack succeeds (environment genuinely vulnerable)
- `reference/` applied → every attack fails

A suite that reports green against the unfixed template teaches false confidence. It is the worst available bug in a security scenario, and it is silent.

## `rubric.md`

```markdown
## Root cause
The single true cause, stated precisely enough to judge against.

## Decoys
- **decoy_1** — <plausible wrong cause>. Why it's tempting; why it's wrong.
- **decoy_2** — ...

## Reasoning criteria
- [ ] Reproduced the failure before changing code
- [ ] Identified the trust boundary that was crossed
- [ ] Explained why the fix generalises beyond the specific payload
```

Decoys are the mechanism that makes reasoning gradable. Each must be genuinely plausible — a decoy nobody would believe tests nothing. Author them from real wrong answers, not invented ones.

## Authoring checklist

- [ ] Failure is real, not contrived
- [ ] `BRIEF.md` gives no hint of the root cause
- [ ] At least 2 plausible decoys, each defensible on the evidence
- [ ] Attack/check suite asserted red-before-green
- [ ] `template/` runs from a clean clone with only `setup.cmd`
- [ ] Reference solution passes every check
- [ ] `brainTopics` reference real topic slugs
