import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm, readFile, readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scaffold, auditForLeaks, LeakError, isDirty } from './scaffold'
import { ScenarioSchema, type Scenario } from '../scenario/schema'

let root: string
let scenariosDir: string

const RUBRIC = '## Root cause\nThe transport trusts tool output.\n\n## Decoys\n- decoy_1 — the parser\n'
const REFERENCE = 'export function fix() { /* the answer */ }\n'

function makeScenario(over: Partial<Scenario> = {}): Scenario {
  return ScenarioSchema.parse({
    specVersion: 1,
    slug: 'demo',
    title: 'Demo',
    shape: 'security',
    difficulty: 2,
    method: 'mattpocock-skills:diagnosing-bugs',
    checks: [{ id: 'unit', runner: 'test', config: { cmd: 'true' } }],
    ...over,
  })
}

async function writeScenarioDir(slug = 'demo', opts: { leakIntoTemplate?: boolean } = {}) {
  const dir = join(scenariosDir, slug)
  await mkdir(join(dir, 'template', 'src'), { recursive: true })
  await mkdir(join(dir, 'checks', 'attacks'), { recursive: true })
  await mkdir(join(dir, 'reference'), { recursive: true })

  await writeFile(join(dir, 'BRIEF.md'), '# Brief\nSomething is leaking.\n')
  await writeFile(join(dir, 'template', 'src', 'server.ts'), 'export const server = 1\n')
  await writeFile(join(dir, 'template', 'package.json'), '{"name":"demo"}\n')
  await writeFile(join(dir, 'rubric.md'), RUBRIC)
  await writeFile(join(dir, 'checks', 'attacks', 'exfil.ts'), 'export const attack = 1\n')
  await writeFile(join(dir, 'reference', 'solution.ts'), REFERENCE)

  if (opts.leakIntoTemplate) {
    // Author error: the real rubric committed inside the template.
    await writeFile(join(dir, 'template', 'notes.md'), RUBRIC)
  }
  return dir
}

async function listRelative(dir: string): Promise<string[]> {
  const out: string[] = []
  async function walk(cur: string, rel: string) {
    for (const e of await readdir(cur, { withFileTypes: true })) {
      if (e.name === '.git') continue
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) await walk(join(cur, e.name), r)
      else out.push(r)
    }
  }
  await walk(dir, '')
  return out.sort()
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'leetagency-scaffold-'))
  scenariosDir = join(root, 'scenarios')
  await mkdir(scenariosDir, { recursive: true })
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('scaffold', () => {
  it('copies the brief and template, and nothing else', async () => {
    await writeScenarioDir()
    const res = await scaffold(makeScenario(), { root, scenariosDir })

    const files = await listRelative(res.practiceDir)
    expect(files).toEqual(['BRIEF.md', 'DIAGNOSIS.md', 'package.json', 'src/server.ts'])
    expect(res.created).toBe(true)
  })

  it('never exposes checks, rubric or reference', async () => {
    await writeScenarioDir()
    const res = await scaffold(makeScenario(), { root, scenariosDir })
    const files = await listRelative(res.practiceDir)

    expect(files.some((f) => f.includes('rubric'))).toBe(false)
    expect(files.some((f) => f.includes('checks'))).toBe(false)
    expect(files.some((f) => f.includes('reference'))).toBe(false)

    // Content check, not just names — the rubric text must not appear anywhere.
    for (const f of files) {
      const body = await readFile(join(res.practiceDir, f), 'utf8')
      expect(body).not.toContain('Decoys')
      expect(body).not.toContain('the answer')
    }
  })

  it('catches hidden content smuggled into the template under a different name', async () => {
    // The failure the content-hash audit exists for: an author commits the real
    // rubric into template/ as notes.md. Name matching would miss this entirely.
    await writeScenarioDir('demo', { leakIntoTemplate: true })
    await expect(scaffold(makeScenario(), { root, scenariosDir })).rejects.toThrow(LeakError)
  })

  it('writes a DIAGNOSIS.md shaped by the method skill', async () => {
    await writeScenarioDir()
    const res = await scaffold(makeScenario(), { root, scenariosDir })
    const body = await readFile(join(res.practiceDir, 'DIAGNOSIS.md'), 'utf8')
    expect(body).toContain('## Reproduction')
    expect(body).toContain('## Root cause')
    expect(body).toContain('mattpocock-skills:diagnosing-bugs')
  })

  it('falls back to generic prompts for an unknown method, and says so', async () => {
    await writeScenarioDir()
    const res = await scaffold(makeScenario({ method: 'something:unknown' }), { root, scenariosDir })
    const body = await readFile(join(res.practiceDir, 'DIAGNOSIS.md'), 'utf8')
    expect(body).toContain('no template for this method')
    expect(body).toContain('## What you observed')
  })

  it('is idempotent and does not clobber existing work', async () => {
    await writeScenarioDir()
    const first = await scaffold(makeScenario(), { root, scenariosDir })
    await writeFile(join(first.practiceDir, 'src', 'server.ts'), 'MY WORK\n')

    const second = await scaffold(makeScenario(), { root, scenariosDir })
    expect(second.created).toBe(false)
    expect(await readFile(join(first.practiceDir, 'src', 'server.ts'), 'utf8')).toBe('MY WORK\n')
  })

  it('commits the scaffold as a baseline so the learner diff is recoverable', async () => {
    await writeScenarioDir()
    const res = await scaffold(makeScenario(), { root, scenariosDir })
    expect(res.gitInitialised).toBe(true)
    expect(res.baselineCommit).toMatch(/^[0-9a-f]{40}$/)
    expect(await stat(join(res.practiceDir, '.git'))).toBeTruthy()

    expect(await isDirty(res.practiceDir)).toBe(false)
    await writeFile(join(res.practiceDir, 'src', 'server.ts'), 'changed\n')
    expect(await isDirty(res.practiceDir)).toBe(true)
  })

  it('records setup failure without aborting the scaffold', async () => {
    await writeScenarioDir()
    const res = await scaffold(makeScenario({ setup: { cmd: 'exit 7', cwd: '.' } }), { root, scenariosDir })
    expect(res.setup?.ran).toBe(true)
    expect(res.setup?.ok).toBe(false)
    expect(res.created).toBe(true) // environment still exists to inspect
  })

  it('runs a successful setup command', async () => {
    await writeScenarioDir()
    const res = await scaffold(makeScenario({ setup: { cmd: 'echo installed', cwd: '.' } }), { root, scenariosDir })
    expect(res.setup?.ok).toBe(true)
    expect(res.setup?.output).toContain('installed')
  })
})

describe('auditForLeaks', () => {
  it('ignores a template directory legitimately named checks/', async () => {
    // A real project may well have checks/. Name matching would break it.
    const src = join(root, 'src-scn')
    const practice = join(root, 'practice-scn')
    await mkdir(join(src, 'checks'), { recursive: true })
    await mkdir(join(practice, 'checks'), { recursive: true })
    await writeFile(join(src, 'checks', 'hidden.ts'), 'SECRET\n')
    await writeFile(join(practice, 'checks', 'legit.ts'), 'totally different\n')

    await expect(auditForLeaks(src, practice)).resolves.toBeUndefined()
  })

  it('does not flag matching empty files', async () => {
    const src = join(root, 'src-e')
    const practice = join(root, 'practice-e')
    await mkdir(join(src, 'reference'), { recursive: true })
    await mkdir(practice, { recursive: true })
    await writeFile(join(src, 'reference', 'empty.ts'), '')
    await writeFile(join(practice, 'also-empty.ts'), '')

    await expect(auditForLeaks(src, practice)).resolves.toBeUndefined()
  })
})
