import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { UNLOCKED_DIR_NAME } from '../scenario/paths'

const exec = promisify(execFile)

/**
 * Paths inside the practice repo that are NOT the learner's work.
 *
 *  - DIAGNOSIS.md is graded separately as the artifact; sending it twice wastes
 *    context and muddies which copy is being judged.
 *  - REFERENCE/ is the reference solution, which `submit` unlocks INTO this
 *    repo once a verdict exists. It contains the root cause in plain prose and
 *    the reference fix. Including it would hand the judge the answer key
 *    labelled as the learner's own diff on every submit after the first.
 */
const NOT_LEARNER_WORK = ['DIAGNOSIS.md', UNLOCKED_DIR_NAME] as const

function isLearnerWork(relPath: string): boolean {
  const head = relPath.split('/')[0]
  return !NOT_LEARNER_WORK.some((p) => p === head)
}

/** Beyond this the diff is truncated — a runaway diff would swamp the context. */
const MAX_DIFF_CHARS = 40_000

export interface LearnerDiff {
  text: string
  baseline: string | null
  truncated: boolean
  untrackedFiles: string[]
}

/**
 * The scaffold commit, derived rather than stored.
 *
 * `scaffold()` returns a baselineCommit but only an event payload records it,
 * and the Attempt has no field for it. Deriving it is better than adding one:
 * the practice repo's root commit IS the scaffold by construction, so this
 * works for attempts created before this code existed and cannot drift from
 * reality.
 */
export async function baselineCommit(practiceDir: string): Promise<string | null> {
  try {
    const { stdout } = await exec('git', ['rev-list', '--max-parents=0', 'HEAD'], { cwd: practiceDir })
    return stdout.trim().split('\n')[0] ?? null
  } catch {
    return null
  }
}

/**
 * What the learner actually changed, as the judge sees it.
 *
 * `git diff <commit>` compares against the WORKING TREE, not HEAD, so
 * uncommitted work is included — learners are not expected to commit.
 * Untracked files are gathered separately since a diff never shows them, and a
 * new file is often the whole fix.
 *
 * NOT_LEARNER_WORK is excluded from both halves — the tracked diff and the
 * untracked sweep. Both are needed: REFERENCE/ arrives untracked, but a learner
 * who commits it would otherwise smuggle it in through the tracked side.
 */
export async function learnerDiff(practiceDir: string): Promise<LearnerDiff> {
  const baseline = await baselineCommit(practiceDir)
  if (!baseline) {
    return { text: '(no git baseline — diff unavailable)', baseline: null, truncated: false, untrackedFiles: [] }
  }

  let text = ''
  try {
    const { stdout } = await exec(
      'git',
      [
        'diff', baseline, '--', '.',
        ...NOT_LEARNER_WORK.map((p) => `:(exclude,glob)${p}`),
        ...NOT_LEARNER_WORK.map((p) => `:(exclude,glob)${p}/**`),
      ],
      { cwd: practiceDir, maxBuffer: 20 * 1024 * 1024 },
    )
    text = stdout
  } catch {
    text = '(git diff failed)'
  }

  const untrackedFiles = await listUntracked(practiceDir)
  for (const file of untrackedFiles) {
    const body = await readFile(join(practiceDir, file), 'utf8').catch(() => null)
    if (body === null) continue
    text += `\n--- new file: ${file} ---\n${body}\n`
  }

  const truncated = text.length > MAX_DIFF_CHARS
  if (truncated) {
    text = text.slice(0, MAX_DIFF_CHARS) + '\n… (diff truncated)\n'
  }

  return { text: text.trim() || '(no changes)', baseline, truncated, untrackedFiles }
}

async function listUntracked(practiceDir: string): Promise<string[]> {
  try {
    const { stdout } = await exec(
      'git',
      ['ls-files', '--others', '--exclude-standard'],
      { cwd: practiceDir },
    )
    return stdout.split('\n').map((s) => s.trim()).filter((s) => s && isLearnerWork(s))
  } catch {
    return []
  }
}
