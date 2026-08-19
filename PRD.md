# leetagency — Product Requirements

> **Living document.** Updated as decisions land, not written once and abandoned.
> Status: `draft` · Rev 4 · Last updated 2026-08-19 · Changelog at the bottom.

---

## 1. Problem

Learning AI engineering has a verification gap. You can read deeply about MCP at scale, agent security, or memory architectures and still not know whether you could diagnose a real failure in one. Reading produces recognition; it does not produce capability, and the two feel identical from the inside.

Existing options don't close the gap:

- **Tutorials and sample apps** teach a happy path someone else already debugged. You end up able to rebuild their demo, not to handle a system that breaks in a way nobody wrote down.
- **Courses and quizzes** test recall, which is the wrong target. Knowing the definition of a confused-deputy attack is not the same as spotting one in a running agent.
- **Real work** teaches properly, but only covers what your job happens to require, and the feedback loop is measured in months.

The specific failure this project attacks: **passing a test does not prove you understood the failure.** You can fix a symptom, get green checks, and walk away with false confidence — which is worse than not practising, because it inoculates you against learning the thing later.

## 2. What leetagency is

A **local gym for real AI engineering problems.**

You get a real, runnable environment on your machine and a realistic brief — a ticket, an incident, a design request. You do the actual work in your own editor with your own tools. You are then evaluated on two axes:

1. **Outcome** — deterministic checks: tests, attack suites, measured thresholds.
2. **Reasoning** — a written diagnosis judged against a rubric, then an adversarial grilling of your decisions.

The second axis is the point. It is what separates this from a test runner.

### What it is not

- **Not sample apps.** No "build a toy RAG pipeline." Real systems and real failure modes.
- **Not a flashcard app.** Spaced-repetition recall was explicitly considered and rejected; the target is judgment, not retention.
- **Not a course.** There is no fixed curriculum. Scenarios track what is actually worth practising.
- **Not a sandbox.** The environment is real and runs on your machine.

## 3. Users

**Primary: a single practitioner (the author), local-first.** This is a deliberate constraint, not a placeholder. It removes auth, multi-tenancy, untrusted code execution, and hosting from the MVP, and each of those would otherwise dominate the build.

Hosted multi-user is a plausible later direction — see §13 for its shape and unit economics. The architecture leaves room for it (§7) but the MVP does not pay for it.

## 4. Principles

1. **Fidelity over convenience.** A scenario that is realistic and awkward beats one that is tidy and fake.
2. **Reasoning is the product.** Outcome checks are table stakes; the reasoning assessment is the differentiator.
3. **Catch false confidence.** Every design choice is weighed against: does this let someone pass without understanding?
4. **Hand-authored quality first.** Generation comes only after there is a standard to hold it to.
5. **Contracts in Markdown.** Specs and decisions are human-readable, versioned files — mirroring `mincha_brain`'s "convention, not application" ethos.
6. **Model-agnostic by construction.** Claude today, any provider later, without a rewrite.
7. **Room for improvement.** Versioned specs and pluggable seams over premature lock-in.

## 5. The practice loop

```
browse (web)  →  leetagency start <slug>   scaffolds ./practice/<slug>/
                     ↓
              work it in your own editor, with your own agent
                     ↓
              write DIAGNOSIS.md as you go        ← the reasoning artifact
                     ↓
              leetagency check                    ← deterministic: tests, attacks, benchmarks
                     ↓
              leetagency submit                   ← artifact judged against rubric
                     ↓
              grilling session                    ← adversarial interrogation of decisions
                     ↓
              results + reference solution unlock, linked to brain topics
```

Four properties the design must hold:

| Property | Why |
|---|---|
| **The environment is real** | Real deps, real processes, real failure. One user running their own code, so untrusted execution is a non-problem. |
| **Checks are hidden** | They live in the leetagency repo and run against `./practice/` from outside. Scaffolded alongside your work, you would code to the test. |
| **Rubrics encode the root cause *and* named decoys** | This is what makes "right reasoning" gradable rather than vibes. Checks green + artifact naming a decoy is the got-lucky case, and catching it is the whole point. |
| **Reasoning assessed twice, differently** | The artifact catches wrong causal stories; the grill catches what you only *sound* confident about. Neither alone suffices. |

## 6. Relationship to `mincha_brain`

`mincha_brain` is the knowledge side: it ingests real sources into corroborated claims and compounding topic notes. leetagency is the skill side.

**The coupling is deliberately loose.** leetagency reads the brain and never writes to it — the brain has `validate.py` enforcing its contract in CI, and a second tool mutating the vault invites breakage. `LEARNING.md` is treated as guidance for a human, not a schema to parse.

The seam is a **coverage map**: which topics you have studied but never practised. That is the honest, useful integration, and it is one screen rather than a parser.

## 7. Architecture

### Does it need a backend? Yes — a local one

Four independent forcing functions:

1. API keys must never reach the browser.
2. Filesystem access — `./practice/`, `.leetagency/`, `BRAIN_PATH`, scenario dirs.
3. Process execution — running checks spawns processes.
4. Streaming — the grill is a multi-turn session.

It is **not a separate service**: Next.js API routes in the same local Node process. "Backend" means localhost, not deployed infrastructure.

### Shared core

```
core/       scenario loading, check runners, grading, provider layer, state
cli/        argument parsing → core
app/        Next.js; API routes → core
```

The CLI and the web app are thin adapters over one library. The alternative — the web app shelling out to the CLI — loses typed results, structured errors and streaming, and ends in parsing your own stdout.

`core/` takes no position on where it runs, so hosted deployment later is a new adapter plus auth, not a rewrite.

### State on disk

Both the CLI and web app read and write state, so it cannot live in the browser. JSON under `.leetagency/` — inspectable and diffable. SQLite is the upgrade path if it ever gets slow; for one user it will not.

## 8. Model agnosticism

Only three call sites touch a model: the artifact judge, the grill, and optional authoring assist. Small surface, easy to keep clean.

**Capabilities with graceful degradation, not lowest common denominator.** Flattening to the intersection of all providers would discard prompt caching, which is what makes a ten-turn grill cost about as much as a one-turn grill.

| Capability | Anthropic | Fallback when absent |
|---|---|---|
| Structured output | `output_config.format` | Prompt-and-parse + schema validation + retry |
| Prompt caching | Explicit `cache_control` breakpoints | None — correctness unaffected, cost rises |
| Extended thinking | Adaptive | Omit |
| Streaming | SSE | Buffer and emit once |

### Known risk: grading drift

Swapping models in a *grading* system changes verdicts. That is a correctness problem, not a config detail, and it is the most likely thing to bite quietly.

**Mitigation:** a golden set — fixture artifacts with known-correct verdicts (right diagnosis, each decoy, a vague non-answer) that any enabled provider must pass before being offered in config.

The deterministic half is immune: tests, attack suites and benchmarks never vary by provider. Only reasoning grading is model-dependent, which bounds the blast radius.

## 9. North star: leetagency becomes the thing it teaches

Long term, leetagency should itself be a harness with **episodic, semantic and procedural memory, and real observability** — so the tool you practise agent engineering on is a working specimen of agent engineering, openable and inspectable.

These are not bolted-on later phases. Each names something the MVP already needs; the work is to shape that data deliberately now.

| Faculty | What it is here | MVP | Later |
|---|---|---|---|
| **Episodic** | What happened: attempts, diffs, verdicts, grill transcripts — time-indexed | Attempt history recorded | Harness recalls it: *"last time you blamed the transport layer"* |
| **Semantic** | Distilled concepts: topics, root causes, decoys, mastery | Brain topic links + coverage map | Real mastery model; semantic store largely delegated to `mincha_brain` |
| **Procedural** | How to do things: method skills, eventually *your* habits | Method skills drive the artifact template | Harness notices patterns — *"you skip reproducing before fixing"* — and adapts |
| **Observability** | Traces, token/cost accounting, auditable grading, drift | Verdicts cite criteria; usage recorded | Full loop traces, inspectable memory, replayable sessions — a teaching surface itself |

**Constraint, stated so it can be held to:** nothing in MVP scope is justified by this section. It shapes *how* MVP data is stored — episodic records append-only and schema'd, verdicts carrying evidence, usage recorded per call — not *what* gets built. Those three are expensive to retrofit; recall and adaptation on top of them are not.

## 10. Scope

### MVP

- Spec-first contracts (`specs/`, `docs/adr/`)
- `core`: scenario loader + validator, state, check runners, provider layer
- CLI: `start`, `check`, `submit`, `grill`, `reset`
- Artifact judge with root-cause/decoy verdict + golden set
- Grill session over a cached context pack
- Web app: scenario list, attempt history, artifacts, grill transcripts, brain coverage map
- **Two scenarios of deliberately different shapes:**
  1. MCP tool-result injection (security, red → blue)
  2. Tool-count scaling under a context budget (measured thresholds)

Two scenarios, not one — with only the injection scenario, the check-runner abstraction would quietly overfit to attack suites.

### Explicitly later

Hosted/multi-user · additional providers · scenario generation · mastery model · procedural adaptation · full agent-loop tracing · leetagency exposed as an MCP server

### Non-goals

Being a course · certification · a hosted SaaS · a code sandbox · content volume over content fidelity

## 11. Success criteria

The MVP succeeds if, cold:

1. A scenario can be completed end to end — scaffold, work, check, submit, grill.
2. The judge correctly rejects an artifact that names a decoy as the root cause.
3. The attack suite genuinely fails against the unfixed environment and passes against the reference (asserted both directions).
4. Adding the second scenario requires a new runner, not a change to the runner interface.
5. The full grading path runs in CI with no API key, via the fixture provider.

Criterion 2 is the one that matters most. If the judge accepts a decoy, the central claim of the product is hollow.

**Status as of Rev 4:** criteria 1, 3 and 5 hold. Criterion 4 is untested until scenario 2 exists. **Criterion 2 is unverified** — the judge's plumbing is built and tested against recorded responses, but the golden set has never run against a real model, so nothing yet shows it discriminates a decoy from a correct diagnosis. `npm run test:golden` is that measurement.

## 12. Open questions

| # | Question | Status |
|---|---|---|
| 1 | How many scenarios before authoring fatigue makes generation necessary? | Open — revisit after 5 |
| 2 | Should the grill run in-app (captured) or be exportable to a Claude Code session? | Leaning in-app for capture; export as escape hatch. Decide at step 8 — `LLMProvider.stream()` is deliberately unimplemented until then rather than guessed at. |
| 3 | Does `./practice/` want to be a git repo per scenario, for diffing attempts? | **Resolved: yes.** Scaffold commits a baseline; `core/grading/diff.ts` derives it via `git rev-list --max-parents=0` rather than storing it, and diffs against the working tree so uncommitted work counts. |
| 4 | Where does the mastery model live — leetagency or the brain? | Open; brain already does semantic distillation |
| 5 | Do scenarios need Docker, or is Node/uv enough for fidelity? | **Partly settled:** scenario 1 needs no dependencies at all — plain ESM on the project-local Node. Revisit when a scenario genuinely needs isolation for correctness rather than convenience. |

---

## 13. Future scope — hosted platform

Deferred. Recorded now because it shapes what the MVP must not preclude.

### Shape

Users sign up, try a free activity or teaser, then top up credits to continue. Indicative unit economics as stated: **$10 top-up, ~30% markup to the operator, leaving roughly $6 of token budget per top-up.**

### The architecture already fits this, in three places

This is not a coincidence worth ignoring — it is the strongest argument that the MVP design is sound.

| Hosted need | Already there because |
|---|---|
| A genuinely useful free tier at zero marginal cost | **Deterministic grading is free.** Scaffold, work, and outcome checks cost nothing — only the artifact judge and grill call a model. The natural free tier is a complete scenario with outcome grading; you pay for *reasoning* grading. That is a real product, not a crippled demo. |
| Per-user billing | `usage.ndjson` (ADR 0006) already records provider, model, call site, and cache tokens per call. Add a user dimension and it is a billing ledger. |
| Multi-tenant deployment | `core/` takes no position on where it runs (ADR 0002). Hosted becomes a new adapter plus auth, not a rewrite. |

### What must be solved before it ships

These are open problems, not decisions:

1. **Margin arithmetic needs pinning down.** $10 at a 30% markup implies a ~$7.7 cost basis, not $6 — the gap is presumably payment processing plus buffer. Worth making explicit, because the buffer is what absorbs a session that overruns.
2. **Hard spend enforcement, not best-effort.** Prepaid credit demands a real cap per session, checked before each model call, not a post-hoc tally. A user whose grill runs long must be stopped, not invoiced.
3. **Abuse of the free tier.** Free + model calls is an invitation to burn someone else's money. Mitigated substantially by making the free tier deterministic-only — the teaser then costs nothing to serve, which removes the incentive entirely.
4. **Untrusted code execution returns.** ADR 0001 dissolved this problem by being local and single-user. Hosted brings it straight back, and this is the single largest piece of work — practice environments run real processes, and scenario 1 deliberately ships a vulnerable server. Containerised, network-restricted per-tenant execution becomes mandatory.
5. **Scenario fidelity vs. hosting.** Real environments are the product. Anything that forces scenarios to become browser-sandboxed toys to make hosting easier would sacrifice the thing that makes leetagency worth using.

### Constraint on the MVP

Nothing above is built now, and nothing in MVP scope is justified by it. The only obligations it places on the MVP are ones already committed to for their own reasons: keep `core/` transport-agnostic, and keep usage accounting per-call.

Point 4 deserves flagging as the real cost: local-first is not merely a deferral of hosting work, it *avoids* an entire category of it. Hosting is a substantially larger project than it looks.

---

## Changelog

| Date | Change |
|---|---|
| 2026-08-19 | Rev 4. Steps 5–7 built: provider layer, artifact judge, `submit`. Decisions worth recording: (a) the verdict schema is generated **per scenario** from its rubric, so a decoy id the rubric never defined is *unrepresentable* rather than merely discouraged — "the judge invented a criterion" stops being a prompt instruction; (b) evidence must be a **verbatim quote** from the artifact, since a lenient judge's characteristic failure is inventing a supporting quote for empty prose, and enforcement only ever *demotes*, never rescues; (c) `LLMProvider.stream()` is deliberately unimplemented until the grill exists — shipping it unexercised would mean guessing at what the grill needs. Two corrections: the Anthropic SDK was pinned at `^0.70`, which has **no `output_config`** and therefore no structured outputs at all (upgraded to `^0.117`), and the rubric parser used `\z` as an end-of-input anchor, which JavaScript does not have. **The golden set has not been run** — §11 criterion 2 remains unverified. |
| 2026-08-19 | Rev 3. MVP steps 1–4 built. Three implementation decisions worth recording: (a) attack suites run a **scripted model stand-in**, not a real model, so checks stay deterministic and free — it reproduces the property that matters, that a model cannot distinguish operator instruction from fetched data; (b) leak detection is by **content hash**, not filename, since a template may legitimately contain a `checks/` directory; (c) the benign guard must verify the agent **actually did the work**, not merely that it emitted a final answer — otherwise "block every tool call" passes as a fix. |
| 2026-08-18 | Rev 2. Added §13 hosted-platform future scope (freemium, $10 top-up, ~30% markup). Noted that deterministic-first grading gives a zero-marginal-cost free tier, and that hosting reintroduces untrusted execution. |
| 2026-08-18 | Rev 1. Initial PRD from plan rev. 5. Established: local-first single user, shared `core/`, model-agnostic provider layer with golden set, hand-authored scenarios, two-scenario MVP, harness north star. |
