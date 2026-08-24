import Link from 'next/link'
import { join } from 'node:path'
import { loadScenario, listScenarioSlugs } from '@/core/scenario/load'
import { Store } from '@/core/state/store'
import { buildSession } from '@/core/drill/build'
import { drillableSlugs } from '@/core/drill/deck'
import type { Session } from '@/core/drill/types'
import { DrillApp } from './drill-app'
import { Pwa } from './pwa'

// The deck is derived from scenario files and the episodic log, both of which
// change under the running server. Prerendering would freeze yesterday's deck.
export const dynamic = 'force-dynamic'

const SCENARIOS = join(process.cwd(), 'scenarios')

export default async function DrillPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>
}) {
  const { preview } = await searchParams
  const isPreview = preview === '1'

  const store = new Store(process.cwd())
  const submitted = drillableSlugs(await store.listAttempts())

  // Preview exists because a fresh clone has no submitted attempts and would
  // otherwise render an empty screen forever. It is opt-in and labelled, since
  // it deals reps whose answers you may not have earned yet.
  const slugs = submitted.length > 0 ? submitted : isPreview ? await listScenarioSlugs(SCENARIOS) : []

  let session: Session | null = null
  for (const slug of slugs) {
    try {
      const scenario = await loadScenario(slug, SCENARIOS)
      session = await buildSession(scenario, SCENARIOS)
      break
    } catch {
      continue // a broken scenario should not take the whole deck down
    }
  }

  if (!session) {
    return (
      <>
        <Pwa />
        <Empty hasScenarios={(await listScenarioSlugs(SCENARIOS)).length > 0} />
      </>
    )
  }

  return (
    <>
      <Pwa />
      <DrillApp session={session} preview={submitted.length === 0} />
    </>
  )
}

function Empty({ hasScenarios }: { hasScenarios: boolean }) {
  return (
    <div className="drill">
      <div className="d-bar">
        <span className="d-label" style={{ flex: '1 1 auto' }}>
          leetagency drill
        </span>
      </div>
      <div className="d-scroll">
        <h1 className="d-h1">Nothing to drill yet.</h1>
        <p className="d-sub">
          The deck is built from scenarios you have already submitted — decoys you were offered,
          verdicts you were given, criteria you did or did not meet. Finish one in the gym and the
          reps appear here.
        </p>
        <div className="d-row">
          <span className="d-key teal">⚙</span>
          <span style={{ flex: '1 1 auto' }}>
            <b style={{ display: 'block', fontSize: 14.5, fontWeight: 600 }}>Start in the gym</b>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--dim)' }}>
              leetagency start &lt;slug&gt;
            </span>
          </span>
          <span className="d-rowval">90 min</span>
        </div>
      </div>
      <div className="d-foot">
        {hasScenarios && (
          <Link href="/drill?preview=1" className="d-cta ghost" style={linkButton}>
            Preview a deck anyway
          </Link>
        )}
        <Link href="/" className="d-cta ghost" style={linkButton}>
          Back to scenarios
        </Link>
      </div>
    </div>
  )
}

const linkButton: React.CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  textDecoration: 'none',
}
