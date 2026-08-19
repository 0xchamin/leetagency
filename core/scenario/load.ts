import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { ScenarioSchema, type Scenario } from './schema'
import { HIDDEN_PATHS } from './paths'
import { parseRubric, RubricError } from '../rubric/parse'

export const SCENARIOS_DIR = join(process.cwd(), 'scenarios')

export class ScenarioError extends Error {
  constructor(readonly slug: string, message: string) {
    super(`scenario "${slug}": ${message}`)
    this.name = 'ScenarioError'
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

/**
 * Load and validate one scenario.
 *
 * Structural problems fail here rather than at scaffold time. A scenario that
 * is missing its rubric is not "mostly fine" — it cannot grade reasoning, which
 * is the point of the product, so it is an error and not a warning.
 */
export async function loadScenario(slug: string, root = SCENARIOS_DIR): Promise<Scenario> {
  const dir = join(root, slug)

  let raw: string
  try {
    raw = await readFile(join(dir, 'scenario.json'), 'utf8')
  } catch {
    throw new ScenarioError(slug, 'missing scenario.json')
  }

  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (e) {
    throw new ScenarioError(slug, `scenario.json is not valid JSON: ${(e as Error).message}`)
  }

  const parsed = ScenarioSchema.safeParse(json)
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n')
    throw new ScenarioError(slug, `scenario.json failed validation:\n${issues}`)
  }

  if (parsed.data.slug !== slug) {
    throw new ScenarioError(slug, `slug "${parsed.data.slug}" does not match its directory name`)
  }

  for (const required of ['BRIEF.md', 'template', 'rubric.md']) {
    if (!(await exists(join(dir, required)))) {
      throw new ScenarioError(slug, `missing required ${required}`)
    }
  }

  // The rubric must be machine-readable here, not at grade time. The judge's
  // verdict schema is generated from it (decoy enum, criterion ids), so a
  // rubric that half-parses yields a judge grading against criteria nobody
  // wrote — and that would only surface after a model call.
  try {
    parseRubric(await readFile(join(dir, 'rubric.md'), 'utf8'))
  } catch (e) {
    if (e instanceof RubricError) throw new ScenarioError(slug, e.message)
    throw e
  }

  // An attack-suite check pointing at a directory that isn't there would fail
  // at run time as "0 attacks, all passed" — i.e. green against a vulnerable
  // environment, the exact silent failure specs/scenario.md warns about.
  for (const check of parsed.data.checks) {
    if (check.runner === 'attack-suite' && !(await exists(join(dir, check.config.dir)))) {
      throw new ScenarioError(
        slug,
        `check "${check.id}" points at missing directory ${check.config.dir}`,
      )
    }
  }

  return parsed.data
}

export async function listScenarioSlugs(root = SCENARIOS_DIR): Promise<string[]> {
  if (!(await exists(root))) return []
  const entries = await readdir(root, { withFileTypes: true })
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort()
}

export interface LoadedScenarios {
  scenarios: Scenario[]
  errors: ScenarioError[]
}

/**
 * Load every scenario, collecting rather than throwing on failure — one broken
 * scenario should not make the whole list unreachable.
 */
export async function loadAllScenarios(root = SCENARIOS_DIR): Promise<LoadedScenarios> {
  const out: LoadedScenarios = { scenarios: [], errors: [] }
  for (const slug of await listScenarioSlugs(root)) {
    try {
      out.scenarios.push(await loadScenario(slug, root))
    } catch (e) {
      out.errors.push(e as ScenarioError)
    }
  }
  return out
}

/** Convenience for the web app: valid scenarios only. */
export async function listScenarios(root = SCENARIOS_DIR): Promise<Scenario[]> {
  return (await loadAllScenarios(root)).scenarios
}

export { HIDDEN_PATHS }
