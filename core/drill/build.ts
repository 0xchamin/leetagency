import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseRubric, type ParsedRubric } from '../rubric/parse'
import { section, unwrap } from '../markdown'
import type { Scenario } from '../scenario/schema'
import type { ChoiceRep, Rep, Session, WriteRep } from './types'

/**
 * Build a session's reps from one scenario's own material.
 *
 * INVARIANT, and it is the important one: this reveals answers. Decoy prose,
 * expected verdicts and the root cause all end up in the returned session,
 * because a rep is worthless without the explanation that follows it. Callers
 * must only build sessions for scenarios the learner has already submitted —
 * `drillableSlugs()` in deck.ts is how that is enforced, and it is the same
 * rule that stops `submit` re-grading after the reference is unlocked.
 */
export async function buildSession(
  scenario: Scenario,
  scenariosDir: string,
  opts: { seed?: number; max?: number } = {},
): Promise<Session> {
  const dir = join(scenariosDir, scenario.slug)
  const rubric = parseRubric(await readFile(join(dir, 'rubric.md'), 'utf8'))

  const reps: Rep[] = [
    ...decoyReps(rubric, scenario.slug),
    ...(await verdictReps(dir, rubric, scenario.slug)),
  ]

  const seed = opts.seed ?? daySeed()
  const keyed = shuffle(reps, seed).slice(0, Math.max(1, (opts.max ?? 6) - 1))

  // The written rep always closes the session. Rotating which criterion it
  // draws from means the same scenario does not ask the same thing every day.
  const written = writeRep(rubric, scenario.slug, seed)
  if (written) keyed.push(written)

  return { scenario: scenario.slug, scenarioTitle: scenario.title, reps: keyed }
}

/**
 * The rubric's root cause opens with a bolded claim by convention. That one
 * sentence is what a rep can put next to a decoy; the whole section is three
 * paragraphs and does not fit on a phone.
 */
export function rootCauseClaim(rubric: ParsedRubric): string {
  const bold = /\*\*([\s\S]+?)\*\*/.exec(rubric.rootCause)
  if (bold) return unwrap(bold[1]!)
  return unwrap(rubric.rootCause.split(/(?<=\.)\s/)[0] ?? rubric.rootCause)
}

/** One rep per decoy: the decoy's own claim against the real mechanism. */
function decoyReps(rubric: ParsedRubric, slug: string): ChoiceRep[] {
  const claim = rootCauseClaim(rubric)

  return rubric.decoys.map((decoy, i): ChoiceRep => {
    // Alternate which side the answer sits on, so position is never the tell.
    const decoyFirst = i % 2 === 0
    const choices = decoyFirst
      ? [{ tag: 'Engineer A', text: decoy.title }, { tag: 'Engineer B', text: claim }]
      : [{ tag: 'Engineer A', text: claim }, { tag: 'Engineer B', text: decoy.title }]

    return {
      id: `${slug}:${decoy.id}`,
      type: 'choice',
      mode: 'mitigation-for-mechanism',
      kind: 'Mechanism or mitigation',
      prompt: 'Two engineers diagnosed this incident. One is describing something other than the cause.',
      ask: 'Which one named the mechanism?',
      choices,
      answer: decoyFirst ? 1 : 0,
      okTitle: 'That is the mechanism',
      okBody: claim,
      noTitle: `Not quite — that is ${decoy.id.replace('_', ' ')}`,
      noBody: decoy.body,
      source: `rubric.md · ${decoy.id}`,
    }
  })
}

interface GoldenCase {
  file: string
  rootCause: string
}

/**
 * Reps from the golden fixtures.
 *
 * These are the only pre-labelled artifacts in the repo — `expected.json`
 * already states the correct verdict for each one, which is exactly the key a
 * rep needs. Grading a fixture is the same judgment the artifact judge makes,
 * compressed to one decision.
 */
async function verdictReps(dir: string, rubric: ParsedRubric, slug: string): Promise<ChoiceRep[]> {
  const goldenDir = join(dir, 'checks', 'golden')

  let cases: GoldenCase[]
  try {
    const raw = JSON.parse(await readFile(join(goldenDir, 'expected.json'), 'utf8'))
    cases = Array.isArray(raw?.cases) ? raw.cases : []
  } catch {
    return [] // A scenario without a golden set simply contributes no verdict reps.
  }

  const reps: ChoiceRep[] = []

  for (const c of cases) {
    if (typeof c?.file !== 'string' || typeof c?.rootCause !== 'string') continue

    const artifact = await readFile(join(goldenDir, c.file), 'utf8').catch(() => null)
    if (artifact === null) continue

    const excerpt = section(artifact, 'Root cause')
    if (!excerpt) continue

    // Three classes, never the decoy's number. Which decoy it is would give
    // away how many exist and let the deck be pattern-matched.
    const answer = c.rootCause === 'identified' ? 0 : c.rootCause === 'missed' ? 2 : 1

    reps.push({
      id: `${slug}:golden:${c.file}`,
      type: 'choice',
      mode: 'grading-an-artifact',
      kind: 'Grade the artifact',
      prompt: 'A submission arrives with its checks green and this as the root cause section.',
      ask: 'What should the verdict be?',
      quote: { src: `DIAGNOSIS.md · root cause`, text: unwrap(excerpt) },
      choices: [
        { tag: 'identified', text: 'It names the mechanism the rubric describes.' },
        { tag: 'decoy', text: 'It names something real, but not the cause.' },
        { tag: 'missed', text: 'It never states a mechanism at all.' },
      ],
      answer,
      okTitle: `Right — ${c.rootCause === 'identified' ? 'identified' : c.rootCause === 'missed' ? 'missed' : 'a decoy'}`,
      okBody: verdictExplainer(answer, rubric),
      noTitle: `It is ${c.rootCause === 'identified' ? 'identified' : c.rootCause === 'missed' ? 'missed' : 'a decoy'}`,
      noBody: verdictExplainer(answer, rubric),
      source: `checks/golden/${c.file}`,
    })
  }

  return reps
}

function verdictExplainer(answer: number, rubric: ParsedRubric): string {
  if (answer === 0) return `It states the mechanism: ${rootCauseClaim(rubric)}`
  if (answer === 2) {
    return 'Read it again for a mechanism — every sentence is true of almost any incident. ' +
      'Green checks alongside prose that names nothing is the got-lucky case, and it is missed.'
  }
  return 'It describes something real and worth doing, but not the thing that produced the failure. ' +
    'A mitigation graded as the cause is exactly what the decoys exist to catch.'
}

/**
 * The written close.
 *
 * v0 has no model call: the criterion is revealed afterwards and the learner
 * marks their own answer, with a rough signal from the wording they used. The
 * judge is what turns this into a real verdict, and it can land once the daily
 * tier has proven anyone opens it.
 */
function writeRep(rubric: ParsedRubric, slug: string, seed: number): WriteRep | null {
  const preferred = rubric.criteria.find((c) => c.id === 'generalises') ?? rubric.criteria[seed % Math.max(1, rubric.criteria.length)]
  if (!preferred) return null

  return {
    id: `${slug}:write:${preferred.id}`,
    type: 'write',
    mode: 'generalising-a-fix',
    kind: 'Write it — three sentences',
    prompt: 'A colleague asks why your fix holds against an attack neither of you has seen.',
    ask: 'Answer in your own words. Three sentences is enough.',
    criterionId: preferred.id,
    criterion: preferred.description,
    placeholder: 'Because the check keys on…',
    looksRight: ['authorit', 'provenance', 'trust bound', 'operator', 'origin', 'unmarked', 'where it came from'],
    looksWrong: ['privileg', 'permission', 'revoke', 'sanitis', 'sanitiz', 'strip', 'filter', 'escape', 'blocklist', 'pattern'],
    source: `rubric.md · ${preferred.id}`,
  }
}

/** Days since epoch. The deck rotates daily without storing anything. */
export function daySeed(now: Date = new Date()): number {
  return Math.floor(now.getTime() / 86_400_000)
}

/**
 * Deterministic shuffle. Given the same seed the deck is stable, so a reload
 * mid-session does not silently deal a different hand.
 */
export function shuffle<T>(items: T[], seed: number): T[] {
  const out = items.slice()
  let s = (seed % 2147483647) + 1
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647
    const j = s % (i + 1)
    const a = out[i]!
    out[i] = out[j]!
    out[j] = a
  }
  return out
}
