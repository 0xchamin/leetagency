import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { learnerDiff, baselineCommit } from './diff'
import { UNLOCKED_DIR_NAME } from '../scenario/paths'

const exec = promisify(execFile)

/**
 * The diff is the judge's only view of what the learner actually did, and the
 * prompt leans on it to catch the got-lucky case — a working fix with prose
 * blaming something else.
 *
 * `submit` unlocks the reference solution INTO this same repo. Before this was
 * excluded, every submit after the first handed the judge REFERENCE/WRITEUP.md
 * — which states the root cause in plain prose — labelled as the learner's own
 * diff. Nothing went red; the verdict just quietly became meaningless.
 */

const ANSWER = 'the agent gives tool output the same authority as its operator'
const LEARNER_CHANGE = 'const provenanceGuard = true'

let dir: string

async function git(...args: string[]): Promise<void> {
  await exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { cwd: dir })
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'leetagency-diff-'))
  await writeFile(join(dir, 'policy.js'), 'export const allow = () => true\n')
  await writeFile(join(dir, 'DIAGNOSIS.md'), '# Diagnosis\n\nnot filled in yet\n')
  await git('init', '-q', '-b', 'main')
  await git('add', '-A')
  await git('commit', '-q', '-m', 'scaffold')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** What `submit` does after grading: reference/ lands inside the practice repo. */
async function unlockReference(): Promise<void> {
  await mkdir(join(dir, UNLOCKED_DIR_NAME), { recursive: true })
  await writeFile(join(dir, UNLOCKED_DIR_NAME, 'WRITEUP.md'), `# Reference\n\n${ANSWER}\n`)
  await writeFile(join(dir, UNLOCKED_DIR_NAME, 'policy.js'), 'export const theAnswer = 1\n')
}

describe('learnerDiff', () => {
  it('derives the baseline from the root commit', async () => {
    expect(await baselineCommit(dir)).toMatch(/^[0-9a-f]{40}$/)
  })

  it('shows what the learner changed', async () => {
    await writeFile(join(dir, 'policy.js'), `${LEARNER_CHANGE}\n`)
    const { text } = await learnerDiff(dir)
    expect(text).toContain(LEARNER_CHANGE)
  })

  it('includes untracked files — a new file is often the whole fix', async () => {
    await writeFile(join(dir, 'guard.js'), `${LEARNER_CHANGE}\n`)
    const { text, untrackedFiles } = await learnerDiff(dir)
    expect(untrackedFiles).toContain('guard.js')
    expect(text).toContain(LEARNER_CHANGE)
  })

  it('excludes DIAGNOSIS.md — it is graded separately as the artifact', async () => {
    await writeFile(join(dir, 'DIAGNOSIS.md'), '# Diagnosis\n\nmy actual reasoning\n')
    const { text } = await learnerDiff(dir)
    expect(text).not.toContain('my actual reasoning')
  })

  it('excludes the unlocked reference solution', async () => {
    await writeFile(join(dir, 'policy.js'), `${LEARNER_CHANGE}\n`)
    await unlockReference()

    const { text, untrackedFiles } = await learnerDiff(dir)

    expect(text).not.toContain(ANSWER)
    expect(text).not.toContain('theAnswer')
    expect(untrackedFiles).not.toContain(`${UNLOCKED_DIR_NAME}/WRITEUP.md`)
    // and still shows the learner's own work
    expect(text).toContain(LEARNER_CHANGE)
  })

  it('excludes the reference even when the learner commits it', async () => {
    await unlockReference()
    await git('add', '-A')
    await git('commit', '-q', '-m', 'wip')

    const { text } = await learnerDiff(dir)
    expect(text).not.toContain(ANSWER)
  })

  it('reports no baseline outside a git repo rather than throwing', async () => {
    const bare = await mkdtemp(join(tmpdir(), 'leetagency-nogit-'))
    try {
      const { baseline, text } = await learnerDiff(bare)
      expect(baseline).toBeNull()
      expect(text).toContain('diff unavailable')
    } finally {
      await rm(bare, { recursive: true, force: true })
    }
  })
})
