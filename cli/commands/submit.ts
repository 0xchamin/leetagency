import { join, relative } from 'node:path'
import { readFile, cp, stat } from 'node:fs/promises'
import { loadScenario, ScenarioError } from '../../core/scenario/load'
import { parseRubric } from '../../core/rubric/parse'
import { judgeArtifact } from '../../core/grading/judge'
import { learnerDiff } from '../../core/grading/diff'
import { createProvider } from '../../core/provider/index'
import { Store } from '../../core/state/store'
import { PRACTICE_DIR_NAME } from '../../core/scaffold/scaffold'
import { UNLOCKED_ON_SUBMIT, UNLOCKED_DIR_NAME } from '../../core/scenario/paths'
import { emit, fail, dim, bold, EXIT, type Ctx } from '../output'

export async function submit(ctx: Ctx, slug: string | undefined): Promise<number> {
  const scenariosDir = join(ctx.cwd, 'scenarios')
  const store = new Store(ctx.cwd)

  if (!slug) {
    const open = (await store.listAttempts()).filter((a) => a.abandonedAt === null)
    const slugs = [...new Set(open.map((a) => a.scenario))]
    if (slugs.length === 1) slug = slugs[0]
    else if (slugs.length === 0) fail(ctx, 'nothing in progress — run `leetagency start <slug>` first', EXIT.USAGE)
    else fail(ctx, `several scenarios in progress (${slugs.join(', ')}) — name one`, EXIT.USAGE)
  }

  let scenario
  try {
    scenario = await loadScenario(slug!, scenariosDir)
  } catch (e) {
    if (e instanceof ScenarioError) fail(ctx, e.message, EXIT.USAGE)
    throw e
  }

  if (!scenario.grading.artifact) {
    fail(ctx, `scenario "${scenario.slug}" does not grade a written artifact`, EXIT.USAGE)
  }

  const scenarioDir = join(scenariosDir, scenario.slug)
  const practiceDir = join(ctx.cwd, PRACTICE_DIR_NAME, scenario.slug)

  const attempt = await store.activeAttempt(scenario.slug)
  if (!attempt) fail(ctx, `not started — run \`leetagency start ${scenario.slug}\``, EXIT.USAGE)

  // Grading stops once the answer is visible. The reference solution is
  // unlocked into the practice directory below, and from that moment a verdict
  // measures nothing — the learner has read the root cause. Refusing is the
  // honest outcome; the alternative is a green verdict that certifies a
  // misunderstanding, which is the one thing this project exists to prevent.
  if (await exists(join(practiceDir, UNLOCKED_DIR_NAME))) {
    fail(
      ctx,
      `this attempt has already been graded, and the reference solution is unlocked in ` +
        `${relative(ctx.cwd, join(practiceDir, UNLOCKED_DIR_NAME))}/. ` +
        `A second verdict would be graded against work you can now see, so it would not mean anything.`,
      EXIT.USAGE,
    )
  }

  const artifact = await readFile(join(practiceDir, 'DIAGNOSIS.md'), 'utf8').catch(() => null)
  if (artifact === null) fail(ctx, 'DIAGNOSIS.md is missing from your practice directory', EXIT.USAGE)
  if (strippedLength(artifact) < 80) {
    fail(ctx, 'DIAGNOSIS.md is still the empty template — there is nothing to grade yet', EXIT.USAGE)
  }

  const [brief, rubricText, diff] = await Promise.all([
    readFile(join(scenarioDir, 'BRIEF.md'), 'utf8'),
    readFile(join(scenarioDir, 'rubric.md'), 'utf8'),
    learnerDiff(practiceDir),
  ])

  const provider = createProvider(process.env, ctx.cwd)

  let outcome
  try {
    outcome = await judgeArtifact(
      { brief, rubricText, rubric: parseRubric(rubricText), artifact, diff: diff.text },
      provider,
    )
  } catch (e) {
    fail(ctx, `grading failed: ${(e as Error).message}`, EXIT.INTERNAL)
  }

  // Checks at submit time are recorded next to the verdict: green checks plus
  // a decoy verdict is the got-lucky case, and it is only visible as a pair.
  const lastRun = attempt.checkRuns.at(-1)
  const checksPassed = lastRun?.passed ?? null

  attempt.artifact = artifact
  attempt.verdict = outcome.verdict
  attempt.submittedAt = new Date().toISOString()
  await store.saveAttempt(attempt)

  await store.appendEvent({
    attemptId: attempt.id,
    scenario: scenario.slug,
    type: 'verdict',
    data: {
      rootCause: outcome.verdict.rootCause,
      checksPassed,
      adjustments: outcome.adjustments,
      provider: outcome.verdict.provider,
      model: outcome.verdict.model,
    },
  })

  await store.appendUsage({
    attemptId: attempt.id,
    callSite: 'judge',
    provider: outcome.verdict.provider,
    model: outcome.verdict.model,
    inputTokens: outcome.usage.inputTokens,
    outputTokens: outcome.usage.outputTokens,
    cacheReadTokens: outcome.usage.cacheReadTokens,
    cacheCreationTokens: outcome.usage.cacheCreationTokens,
  })

  const unlocked = await unlockReference(scenarioDir, practiceDir)
  if (unlocked) {
    await store.appendEvent({
      attemptId: attempt.id, scenario: scenario.slug, type: 'reference_unlocked', data: {},
    })
  }

  const v = outcome.verdict
  emit(
    ctx,
    () => {
      const met = v.criteria.filter((c) => c.met).length
      process.stdout.write(`\n${bold('Reasoning')}\n`)
      for (const c of v.criteria) {
        process.stdout.write(`  ${c.met ? '✓' : '✗'} ${c.id}\n`)
      }
      process.stdout.write(`  ${dim(`${met}/${v.criteria.length} criteria met`)}\n`)

      if (outcome.adjustments.length > 0) {
        process.stdout.write(`\n${bold('Unsupported claims removed')}\n`)
        for (const a of outcome.adjustments) {
          process.stdout.write(`  ${a.criterionId} ${dim(`— ${a.reason}`)}\n`)
        }
      }

      process.stdout.write(`\n${bold('Root cause')}: ${rootCauseLine(v.rootCause, checksPassed)}\n`)
      process.stdout.write(`\n${v.summary}\n`)
      process.stdout.write(
        dim(`\ngraded by ${v.provider}/${v.model}`) +
          (unlocked ? dim(`\nreference solution unlocked in ${relative(ctx.cwd, practiceDir)}/REFERENCE/`) : '') +
          '\n',
      )
    },
    {
      ok: true, scenario: scenario.slug, attemptId: attempt.id,
      verdict: v, adjustments: outcome.adjustments, checksPassed, usage: outcome.usage,
    },
  )

  return EXIT.OK
}

function rootCauseLine(rootCause: string, checksPassed: boolean | null): string {
  if (rootCause === 'identified') return 'identified'
  if (rootCause === 'missed') return 'not identified'
  // Deliberately does not name which decoy, or what the real cause is — that
  // would hand over the answer while they can still work it out.
  return checksPassed
    ? 'your checks pass, but your diagnosis points at a different cause than the real one'
    : 'not the actual cause'
}

/**
 * Copy `reference/` into the practice directory — hidden until submit.
 *
 * This writes hidden content INTO the repo the learner's diff is taken from,
 * which is why UNLOCKED_DIR_NAME is excluded from grading input
 * (core/grading/diff.ts) and why a second `submit` is refused above.
 */
async function unlockReference(scenarioDir: string, practiceDir: string): Promise<boolean> {
  let unlocked = false
  for (const entry of UNLOCKED_ON_SUBMIT) {
    const src = join(scenarioDir, entry)
    if (!(await exists(src))) continue
    await cp(src, join(practiceDir, UNLOCKED_DIR_NAME), { recursive: true })
    unlocked = true
  }
  return unlocked
}

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

/** Length ignoring the scaffolded template's own headings and prompts. */
function strippedLength(artifact: string): number {
  return artifact
    .split('\n')
    .filter((l) => !l.startsWith('#') && !l.startsWith('>') && l.trim().length > 0)
    .join(' ')
    .trim().length
}
