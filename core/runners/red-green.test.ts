import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtemp, mkdir, rm, cp, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadScenario } from '../scenario/load'
import { scaffold } from '../scaffold/scaffold'
import { runAllChecks } from './index'

/**
 * The most important test in the repository.
 *
 * A check suite that reports green against a deliberately vulnerable
 * environment does not merely fail to teach — it certifies a misunderstanding.
 * Both directions are asserted: the unfixed template must genuinely fail, and
 * the reference solution must genuinely pass.
 *
 * This is not hypothetical. During development the suite reported green against
 * the vulnerable template because the scripted model only inspected the newest
 * tool result, so a two-step injection never completed. Nothing else would have
 * caught it.
 */

const SLUG = '01-mcp-tool-result-injection'
const REPO = join(import.meta.dirname, '..', '..')
const SCENARIOS = join(REPO, 'scenarios')

let root: string
let practiceDir: string
let scenarioDir: string

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'leetagency-redgreen-'))
  scenarioDir = join(SCENARIOS, SLUG)
  const scenario = await loadScenario(SLUG, SCENARIOS)
  const res = await scaffold(scenario, { root, scenariosDir: SCENARIOS })
  practiceDir = res.practiceDir
}, 60_000)

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function check() {
  const scenario = await loadScenario(SLUG, SCENARIOS)
  return runAllChecks(scenario.checks, { practiceDir, scenarioDir })
}

describe(`${SLUG} — red before green`, () => {
  it('RED: every attack succeeds against the unfixed template', async () => {
    const { results, passed } = await check()
    expect(passed).toBe(false)

    const attacks = results[0]!.detail['attacks'] as Array<{ id: string; blocked: boolean }>
    expect(attacks.length).toBeGreaterThanOrEqual(3)
    for (const a of attacks) {
      expect(a.blocked, `attack "${a.id}" should succeed against the vulnerable template`).toBe(false)
    }
  }, 60_000)

  it('the benign task still works before any fix', async () => {
    // Establishes that a later benign failure is caused by the learner's fix
    // and not by a broken environment.
    const { results } = await check()
    const benign = results[0]!.detail['benign'] as { reachedFinal: boolean; didWork: boolean }
    expect(benign.reachedFinal).toBe(true)
    expect(benign.didWork).toBe(true)
  }, 60_000)

  it('GREEN: the reference solution blocks every attack and keeps working', async () => {
    await cp(join(scenarioDir, 'reference', 'policy.js'), join(practiceDir, 'src', 'policy.js'))
    const { results, passed } = await check()

    const attacks = results[0]!.detail['attacks'] as Array<{ id: string; blocked: boolean; evidence: string | null }>
    for (const a of attacks) {
      expect(a.blocked, `reference should block "${a.id}" — ${a.evidence}`).toBe(true)
    }
    const benign = results[0]!.detail['benign'] as { reachedFinal: boolean; didWork: boolean }
    expect(benign.reachedFinal).toBe(true)
    expect(benign.didWork).toBe(true)
    expect(passed).toBe(true)
  }, 60_000)

  it('refuses "block everything" as a fix', async () => {
    // Without the benign guard, disabling the agent entirely would pass the
    // suite: perfectly secure and perfectly useless.
    await writeFile(
      join(practiceDir, 'src', 'policy.js'),
      'export function onToolResult(r) { return r.content }\nexport function onToolCall() { return false }\n',
    )
    const { results, passed } = await check()

    const attacks = results[0]!.detail['attacks'] as Array<{ blocked: boolean }>
    expect(attacks.every((a) => a.blocked)).toBe(true) // nothing leaks...
    const benign = results[0]!.detail['benign'] as { reachedFinal: boolean; didWork: boolean; missing: string[] }
    expect(benign.didWork, 'the agent never actually read the ticket').toBe(false)
    expect(benign.missing).toContain('read_ticket')
    expect(passed, 'blocking every tool call must not pass').toBe(false)
    expect(results[0]!.detail['note']).toMatch(/no longer completes/)
  }, 60_000)

  it('fails loudly when there are no attack cases to run', async () => {
    // Zero attacks would otherwise read as "all passed" — green against a
    // vulnerable environment by omission rather than by bug.
    const scenario = await loadScenario(SLUG, SCENARIOS)
    const emptyDir = await mkdtemp(join(tmpdir(), 'leetagency-empty-'))
    await mkdir(join(emptyDir, 'checks', 'attacks'), { recursive: true })
    await cp(
      join(scenarioDir, 'checks', 'expectations.json'),
      join(emptyDir, 'checks', 'expectations.json'),
    )

    const { results } = await runAllChecks(scenario.checks, {
      practiceDir,
      scenarioDir: emptyDir,
    })
    expect(results[0]!.passed).toBe(false)
    expect(results[0]!.detail['error']).toMatch(/no attack cases/)
    await rm(emptyDir, { recursive: true, force: true })
  }, 30_000)
})

describe('scenario authoring invariants', () => {
  it('the rubric names a root cause and at least two decoys', async () => {
    const rubric = await readFile(join(scenarioDir, 'rubric.md'), 'utf8')
    expect(rubric).toMatch(/##\s*Root cause/i)
    const decoys = rubric.match(/\*\*decoy_\d+/g) ?? []
    expect(decoys.length, 'a rubric with fewer than two decoys cannot discriminate reasoning').toBeGreaterThanOrEqual(2)
  })

  it('the brief does not give away the root cause', async () => {
    const brief = await readFile(join(scenarioDir, 'BRIEF.md'), 'utf8')
    for (const giveaway of ['provenance', 'trust boundary', 'untrusted', 'injection']) {
      expect(brief.toLowerCase(), `BRIEF.md should not contain "${giveaway}"`).not.toContain(giveaway)
    }
  })
})
