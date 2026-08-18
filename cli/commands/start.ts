import { join, relative } from 'node:path'
import { loadScenario, ScenarioError } from '../../core/scenario/load'
import { scaffold, LeakError } from '../../core/scaffold/scaffold'
import { Store } from '../../core/state/store'
import { emit, fail, dim, bold, EXIT, type Ctx } from '../output'

export async function start(ctx: Ctx, slug: string | undefined): Promise<number> {
  if (!slug) fail(ctx, 'usage: leetagency start <slug>', EXIT.USAGE)

  const scenariosDir = join(ctx.cwd, 'scenarios')
  let scenario
  try {
    scenario = await loadScenario(slug, scenariosDir)
  } catch (e) {
    if (e instanceof ScenarioError) fail(ctx, e.message, EXIT.USAGE)
    throw e
  }

  let result
  try {
    result = await scaffold(scenario, { root: ctx.cwd, scenariosDir })
  } catch (e) {
    // A leak is not recoverable and must never be worked around — it would
    // hand the learner the answer.
    if (e instanceof LeakError) fail(ctx, e.message, EXIT.INTERNAL)
    throw e
  }

  const store = new Store(ctx.cwd)
  let attempt = await store.activeAttempt(scenario.slug)

  if (result.created || !attempt) {
    attempt = await store.createAttempt(scenario.slug, result.practiceDir)
    await store.appendEvent({
      attemptId: attempt.id,
      scenario: scenario.slug,
      type: 'scaffolded',
      data: { baselineCommit: result.baselineCommit, setupOk: result.setup?.ok ?? null },
    })
  }

  const rel = relative(ctx.cwd, result.practiceDir)

  emit(
    ctx,
    () => {
      if (!result.created) {
        process.stdout.write(
          `${bold(rel)} already exists — resuming attempt ${dim(attempt!.id)}\n` +
            dim('  your work is untouched. use `reset` to start over.\n'),
        )
        return
      }
      process.stdout.write(`scaffolded ${bold(rel)}\n`)
      if (result.setup) {
        process.stdout.write(
          result.setup.ok
            ? dim('  setup ok\n')
            : `  ${bold('setup failed')} — the environment exists but may not run:\n` +
              dim(indent(result.setup.output, 4)) + '\n',
        )
      }
      process.stdout.write(
        '\n' +
          `  1. read ${bold('BRIEF.md')}\n` +
          `  2. work the problem\n` +
          `  3. fill in ${bold('DIAGNOSIS.md')} as you go ${dim('(it is graded)')}\n` +
          `  4. ${bold('leetagency check')} when you want to know where you stand\n`,
      )
    },
    {
      ok: true,
      created: result.created,
      attemptId: attempt.id,
      practiceDir: rel,
      baselineCommit: result.baselineCommit,
      setup: result.setup,
    },
  )

  return EXIT.OK
}

function indent(s: string, n: number): string {
  const pad = ' '.repeat(n)
  return s.split('\n').map((l) => pad + l).join('\n')
}
