import Link from 'next/link'
import { listScenarios } from '@/core/scenario/load'
import { Store } from '@/core/state/store'
import { drillableSlugs } from '@/core/drill/deck'

// Scenarios are read from disk at request time. Static prerendering would bake
// in whatever existed at build time, so a newly authored scenario would not
// appear until the next build — wrong for a local tool.
export const dynamic = 'force-dynamic'

export default async function Home() {
  const scenarios = await listScenarios()
  const drillable = drillableSlugs(await new Store(process.cwd()).listAttempts())

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <header className="mb-10">
        <h1 className="text-2xl font-semibold tracking-tight">leetagency</h1>
        <p className="mt-1 text-sm text-(--color-muted)">
          Real problems, real environments. Graded on the outcome and on the reasoning.
        </p>
      </header>

      <section className="mb-10">
        <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-(--color-muted)">
          Daily
        </h2>
        <Link
          href="/drill"
          className="flex items-center justify-between gap-4 rounded-lg border border-(--color-line) p-4 no-underline hover:bg-black/[.02] dark:hover:bg-white/[.03]"
        >
          <span>
            <span className="block font-medium">Drill</span>
            <span className="block text-sm text-(--color-muted)">
              {drillable.length > 0
                ? `Five reps and a written answer, from ${drillable.length} submitted scenario${drillable.length === 1 ? '' : 's'}.`
                : 'Unlocks once you have submitted a scenario.'}
            </span>
          </span>
          <span className="shrink-0 font-mono text-xs text-(--color-muted)">5–10 min</span>
        </Link>
      </section>

      <section>
        <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-(--color-muted)">
          Scenarios
        </h2>

        {scenarios.length === 0 ? (
          <p className="rounded-lg border border-(--color-line) p-6 text-sm text-(--color-muted)">
            No scenarios yet. Author one under <code>scenarios/</code> — see{' '}
            <code>specs/scenario.md</code>.
          </p>
        ) : (
          <ul className="divide-y divide-(--color-line) rounded-lg border border-(--color-line)">
            {scenarios.map((s) => (
              <li key={s.slug} className="p-4">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-medium">{s.title}</span>
                  <span className="text-xs text-(--color-muted)">
                    {s.shape} · difficulty {s.difficulty}
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs text-(--color-muted)">{s.slug}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
