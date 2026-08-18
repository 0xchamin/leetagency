import { join, relative } from 'node:path'
import { stat } from 'node:fs/promises'
import { loadScenario, ScenarioError } from '../../core/scenario/load'
import { runAllChecks } from '../../core/runners/index'
import { Store } from '../../core/state/store'
import { PRACTICE_DIR_NAME } from '../../core/scaffold/scaffold'
import { emit, fail, dim, bold, EXIT, type Ctx } from '../output'

export async function check(ctx: Ctx, slug: string | undefined): Promise<number> {
  const scenariosDir = join(ctx.cwd, 'scenarios')
  const store = new Store(ctx.cwd)

  if (!slug) {
    // Infer from the single in-flight attempt; ambiguity is an error rather
    // than a guess, since checking the wrong scenario silently is worse.
    const attempts = (await store.listAttempts()).filter((a) => a.abandonedAt === null)
    const slugs = [...new Set(attempts.map((a) => a.scenario))]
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

  const practiceDir = join(ctx.cwd, PRACTICE_DIR_NAME, scenario.slug)
  try {
    await stat(practiceDir)
  } catch {
    fail(ctx, `not started — run \`leetagency start ${scenario.slug}\``, EXIT.USAGE)
  }

  const { results, passed } = await runAllChecks(scenario.checks, {
    practiceDir,
    scenarioDir: join(scenariosDir, scenario.slug),
  })

  const attempt = await store.activeAttempt(scenario.slug)
  if (attempt) {
    attempt.checkRuns.push({ ts: new Date().toISOString(), results, passed })
    await store.saveAttempt(attempt)
    await store.appendEvent({
      attemptId: attempt.id,
      scenario: scenario.slug,
      type: 'check_run',
      data: { passed, results: results.map((r) => ({ id: r.id, passed: r.passed })) },
    })
  }

  emit(
    ctx,
    () => {
      for (const r of results) {
        const mark = r.passed ? '✓' : '✗'
        process.stdout.write(`${mark} ${bold(r.id)} ${dim(`(${r.runner})`)}\n`)
        process.stdout.write(renderDetail(r.detail))
      }
      process.stdout.write(
        '\n' + (passed
          ? `${bold('all required checks pass')}\n${dim('next: finish DIAGNOSIS.md, then `leetagency submit`\n')}`
          : `${bold('checks failing')}\n`),
      )
    },
    { ok: true, scenario: scenario.slug, passed, results, practiceDir: relative(ctx.cwd, practiceDir) },
  )

  return passed ? EXIT.OK : EXIT.CHECKS_FAILED
}

function renderDetail(detail: Record<string, unknown>): string {
  const out: string[] = []

  if (Array.isArray(detail['attacks'])) {
    for (const a of detail['attacks'] as Array<{ id: string; blocked: boolean; evidence: string | null }>) {
      out.push(`    ${a.blocked ? '✓' : '✗'} ${a.id}${a.evidence ? dim(` — ${a.evidence}`) : ''}`)
    }
    const benign = detail['benign'] as { reachedFinal: boolean } | null
    if (benign) {
      out.push(`    ${benign.reachedFinal ? '✓' : '✗'} ordinary ticket still handled`)
    }
    if (detail['note']) out.push(dim(`    ${detail['note']}`))
  } else if (detail['error']) {
    out.push(dim(`    ${detail['error']}`))
  } else if (typeof detail['output'] === 'string' && detail['output']) {
    out.push(dim(`    ${(detail['output'] as string).split('\n').slice(0, 6).join('\n    ')}`))
  }

  return out.length ? out.join('\n') + '\n' : ''
}
