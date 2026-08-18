import { cp, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import type { Scenario } from '../scenario/schema'
import { SCAFFOLDED_PATHS, HIDDEN_PATHS } from '../scenario/paths'
import { renderDiagnosisTemplate } from './diagnosis'
import { SCENARIOS_DIR } from '../scenario/load'

const exec = promisify(execFile)

export const PRACTICE_DIR_NAME = 'practice'

export class LeakError extends Error {
  constructor(paths: string[]) {
    super(
      `scaffold would expose hidden content: ${paths.join(', ')}. ` +
        `Refusing to continue — this would turn the exercise into copying.`,
    )
    this.name = 'LeakError'
  }
}

export interface ScaffoldResult {
  practiceDir: string
  /** false when the directory already existed — start is idempotent. */
  created: boolean
  setup: { ran: boolean; ok: boolean; output: string } | null
  gitInitialised: boolean
  baselineCommit: string | null
}

async function exists(p: string): Promise<boolean> {
  try { await stat(p); return true } catch { return false }
}

/**
 * Copy a scenario into a working directory the learner owns.
 *
 * Only SCAFFOLDED_PATHS are copied — an allow-list, not a deny-list, because a
 * deny-list silently fails open the moment someone adds a new hidden directory.
 * The post-copy audit below is deliberate redundancy: a leak is invisible in
 * normal use and destroys the exercise, so it is worth checking twice.
 */
export async function scaffold(
  scenario: Scenario,
  opts: { root?: string; scenariosDir?: string; runSetup?: boolean } = {},
): Promise<ScaffoldResult> {
  const root = opts.root ?? process.cwd()
  const scenariosDir = opts.scenariosDir ?? SCENARIOS_DIR
  const srcDir = join(scenariosDir, scenario.slug)
  const practiceDir = join(root, PRACTICE_DIR_NAME, scenario.slug)

  if (await exists(practiceDir)) {
    return { practiceDir, created: false, setup: null, gitInitialised: false, baselineCommit: null }
  }

  await mkdir(practiceDir, { recursive: true })

  for (const entry of SCAFFOLDED_PATHS) {
    const from = join(srcDir, entry)
    if (!(await exists(from))) continue
    // template/ contents land at the practice root; BRIEF.md keeps its name.
    const to = entry === 'template' ? practiceDir : join(practiceDir, entry)
    await cp(from, to, { recursive: true })
  }

  await auditForLeaks(srcDir, practiceDir)

  await writeFile(join(practiceDir, 'DIAGNOSIS.md'), renderDiagnosisTemplate(scenario), 'utf8')

  const setup = opts.runSetup !== false && scenario.setup
    ? await runSetup(scenario, practiceDir)
    : null

  const git = await initGit(practiceDir, scenario.slug)

  return { practiceDir, created: true, setup, ...git }
}

/**
 * Fail if any hidden file's *content* reached the scaffold.
 *
 * Matching on filenames was the obvious approach and is wrong: a template may
 * legitimately contain a directory called `checks/`, and blocking that would
 * make faithful environments impossible. Content hashing has no false
 * positives — it flags exactly the case that matters, a hidden file actually
 * being copied, regardless of what it was renamed to.
 *
 * Zero-byte files are skipped: every empty file shares a hash, so including
 * them would flag any empty file in the template.
 */
export async function auditForLeaks(srcDir: string, practiceDir: string): Promise<void> {
  const hiddenHashes = new Map<string, string>() // hash -> source path

  for (const hidden of HIDDEN_PATHS) {
    const from = join(srcDir, hidden)
    if (!(await exists(from))) continue
    for (const file of await walkFiles(from)) {
      const digest = await hashFile(file)
      if (digest) hiddenHashes.set(digest, file.slice(srcDir.length + 1))
    }
  }
  if (hiddenHashes.size === 0) return

  const leaked: string[] = []
  for (const file of await walkFiles(practiceDir)) {
    const digest = await hashFile(file)
    const source = digest ? hiddenHashes.get(digest) : undefined
    if (source) leaked.push(`${file.slice(practiceDir.length + 1)} (content of ${source})`)
  }

  if (leaked.length > 0) throw new LeakError(leaked)
}

async function walkFiles(dir: string): Promise<string[]> {
  const out: string[] = []
  async function walk(current: string): Promise<void> {
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.name === '.git' || e.name === 'node_modules') continue
      const full = join(current, e.name)
      if (e.isDirectory()) await walk(full)
      else if (e.isFile()) out.push(full)
    }
  }
  const st = await stat(dir).catch(() => null)
  if (st?.isFile()) return [dir]
  await walk(dir)
  return out
}

async function hashFile(path: string): Promise<string | null> {
  try {
    const buf = await readFile(path)
    if (buf.length === 0) return null
    return createHash('sha256').update(buf).digest('hex')
  } catch {
    return null
  }
}

async function runSetup(scenario: Scenario, practiceDir: string) {
  const setup = scenario.setup!
  const cwd = resolve(practiceDir, setup.cwd)
  try {
    const { stdout, stderr } = await exec('/bin/sh', ['-c', setup.cmd], { cwd, maxBuffer: 10 * 1024 * 1024 })
    return { ran: true, ok: true, output: (stdout + stderr).trim() }
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string }
    return { ran: true, ok: false, output: (err.stdout ?? '') + (err.stderr ?? '') || err.message }
  }
}

/**
 * The practice directory is a git repo and the scaffold is its first commit.
 * The diff against that baseline is what the judge and grill actually read —
 * it is how they see what you changed rather than what you say you changed
 * (specs/cli.md).
 */
async function initGit(dir: string, slug: string): Promise<{ gitInitialised: boolean; baselineCommit: string | null }> {
  try {
    await exec('git', ['init', '-q', '-b', 'main'], { cwd: dir })
    await exec('git', ['add', '-A'], { cwd: dir })
    await exec('git', [
      '-c', 'user.name=leetagency',
      '-c', 'user.email=leetagency@localhost',
      'commit', '-q', '-m', `scaffold: ${slug}`,
    ], { cwd: dir })
    const { stdout } = await exec('git', ['rev-parse', 'HEAD'], { cwd: dir })
    return { gitInitialised: true, baselineCommit: stdout.trim() }
  } catch {
    // Not fatal: the environment is still usable, only the diff is unavailable.
    return { gitInitialised: false, baselineCommit: null }
  }
}

/** Uncommitted changes in the practice dir — used by `reset` to avoid destroying work. */
export async function isDirty(practiceDir: string): Promise<boolean> {
  try {
    const { stdout } = await exec('git', ['status', '--porcelain'], { cwd: practiceDir })
    return stdout.trim().length > 0
  } catch {
    return false
  }
}
