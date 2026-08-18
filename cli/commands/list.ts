import { join } from 'node:path'
import { loadAllScenarios } from '../../core/scenario/load'
import { Store } from '../../core/state/store'
import { emit, dim, bold, EXIT, type Ctx } from '../output'

export async function list(ctx: Ctx): Promise<number> {
  const scenariosDir = join(ctx.cwd, 'scenarios')
  const { scenarios, errors } = await loadAllScenarios(scenariosDir)
  const store = new Store(ctx.cwd)

  const rows = await Promise.all(
    scenarios.map(async (s) => {
      const attempt = await store.activeAttempt(s.slug)
      const status = !attempt
        ? 'not started'
        : attempt.submittedAt
          ? attempt.verdict
            ? `graded (${attempt.verdict.rootCause})`
            : 'submitted'
          : 'in progress'
      return { slug: s.slug, title: s.title, shape: s.shape, difficulty: s.difficulty, status }
    }),
  )

  emit(
    ctx,
    () => {
      if (rows.length === 0) {
        process.stdout.write(
          dim('no scenarios yet — author one under scenarios/ (see specs/scenario.md)\n'),
        )
      }
      for (const r of rows) {
        process.stdout.write(
          `${bold(r.slug.padEnd(32))} ${r.shape.padEnd(10)} d${r.difficulty}  ${dim(r.status)}\n`,
        )
      }
      // Broken scenarios are surfaced, never silently omitted — a scenario that
      // vanished from the list without explanation would look like it was
      // never authored.
      for (const e of errors) process.stderr.write(`\n${e.message}\n`)
    },
    { ok: true, scenarios: rows, errors: errors.map((e) => ({ slug: e.slug, message: e.message })) },
  )

  return EXIT.OK
}
