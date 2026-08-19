import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadScenario, loadAllScenarios, ScenarioError } from './load'
import { isHiddenPath, HIDDEN_PATHS, SCAFFOLDED_PATHS } from './paths'

let root: string

const valid = {
  specVersion: 1,
  slug: 'demo',
  title: 'A demo scenario',
  shape: 'security',
  difficulty: 2,
  method: 'mattpocock-skills:diagnosing-bugs',
  brainTopics: ['mcp-security'],
  checks: [{ id: 'unit', runner: 'test', config: { cmd: 'npm test' } }],
}

/** Write a scenario dir; `overrides` shallow-merges into scenario.json. */
const VALID_RUBRIC = `## Root cause
The agent trusts content returned by a tool as if it were an instruction.

## Decoys
- **decoy_1 — "the model is broken."** why
- **decoy_2 — "sanitise the input."** why

## Reasoning criteria
- [ ] **reproduced-first** — reproduced before changing anything.
`

async function write(
  slug: string,
  overrides: Record<string, unknown> = {},
  opts: { rubric?: boolean; rubricBody?: string } = {},
) {
  const dir = join(root, slug)
  await mkdir(join(dir, 'template'), { recursive: true })
  await writeFile(join(dir, 'BRIEF.md'), '# Brief\n')
  if (opts.rubric !== false) await writeFile(join(dir, 'rubric.md'), opts.rubricBody ?? VALID_RUBRIC)
  await writeFile(join(dir, 'scenario.json'), JSON.stringify({ ...valid, slug, ...overrides }))
  return dir
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'leetagency-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('loadScenario', () => {
  it('loads a valid scenario and applies defaults', async () => {
    await write('demo')
    const s = await loadScenario('demo', root)
    expect(s.title).toBe('A demo scenario')
    expect(s.grading).toEqual({ artifact: true, grill: true })
    expect(s.checks[0]!.required).toBe(true)
  })

  it('rejects a missing scenario.json', async () => {
    await mkdir(join(root, 'empty'), { recursive: true })
    await expect(loadScenario('empty', root)).rejects.toThrow(/missing scenario.json/)
  })

  it('rejects malformed JSON', async () => {
    const dir = join(root, 'bad')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'scenario.json'), '{ not json')
    await expect(loadScenario('bad', root)).rejects.toThrow(/not valid JSON/)
  })

  it('rejects a future specVersion rather than half-understanding it', async () => {
    await write('future', { specVersion: 2 })
    await expect(loadScenario('future', root)).rejects.toThrow(/specVersion/)
  })

  it('rejects a slug that disagrees with its directory', async () => {
    await write('demo', { slug: 'something-else' })
    await expect(loadScenario('demo', root)).rejects.toThrow(/does not match its directory/)
  })

  it('rejects a scenario with no rubric — it could not grade reasoning', async () => {
    await write('norubric', {}, { rubric: false })
    await expect(loadScenario('norubric', root)).rejects.toThrow(/missing required rubric.md/)
  })

  it('rejects a rubric that cannot be parsed into a verdict schema', async () => {
    // A one-decoy rubric loads fine as a file but cannot discriminate
    // reasoning, so it must fail here rather than after a model call.
    await write('thinrubric', {}, {
      rubricBody: '## Root cause\nSomething long enough to pass the length check.\n\n## Decoys\n- **decoy_1 — "x"** y\n\n## Reasoning criteria\n- [ ] **a-criterion** — z\n',
    })
    await expect(loadScenario('thinrubric', root)).rejects.toThrow(/at least two decoys/)
  })

  it('rejects an attack-suite pointing at a missing directory', async () => {
    // Left unchecked this is the silent catastrophe: zero attacks found, all
    // "passed", reported green against a vulnerable environment.
    await write('attacks', {
      checks: [{ id: 'attacks', runner: 'attack-suite', config: { dir: 'checks/attacks' } }],
    })
    await expect(loadScenario('attacks', root)).rejects.toThrow(/points at missing directory/)
  })

  it('rejects an unknown runner', async () => {
    await write('unknown', { checks: [{ id: 'x', runner: 'telepathy', config: {} }] })
    await expect(loadScenario('unknown', root)).rejects.toThrow(ScenarioError)
  })

  it('requires at least one check', async () => {
    await write('nochecks', { checks: [] })
    await expect(loadScenario('nochecks', root)).rejects.toThrow(/checks/)
  })
})

describe('loadAllScenarios', () => {
  it('collects errors instead of letting one bad scenario hide the rest', async () => {
    await write('good')
    await write('broken', { difficulty: 99 })
    const { scenarios, errors } = await loadAllScenarios(root)
    expect(scenarios.map((s) => s.slug)).toEqual(['good'])
    expect(errors).toHaveLength(1)
    expect(errors[0]!.slug).toBe('broken')
  })

  it('returns empty for a missing scenarios directory', async () => {
    const { scenarios, errors } = await loadAllScenarios(join(root, 'nope'))
    expect(scenarios).toEqual([])
    expect(errors).toEqual([])
  })
})

describe('visibility', () => {
  it('classifies hidden paths', () => {
    expect(isHiddenPath('rubric.md')).toBe(true)
    expect(isHiddenPath('checks/attacks/exfil.ts')).toBe(true)
    expect(isHiddenPath('reference/solution.ts')).toBe(true)
    expect(isHiddenPath('BRIEF.md')).toBe(false)
    expect(isHiddenPath('template/src/server.ts')).toBe(false)
  })

  it('keeps scaffolded and hidden sets disjoint', () => {
    // If these ever overlapped, the scaffolder would copy a secret.
    const overlap = SCAFFOLDED_PATHS.filter((p) => (HIDDEN_PATHS as readonly string[]).includes(p))
    expect(overlap).toEqual([])
  })
})
