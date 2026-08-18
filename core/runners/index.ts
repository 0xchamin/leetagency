import type { Check } from '../scenario/schema'
import type { Runner, RunnerContext, CheckResult } from './types'
import { attackSuiteRunner } from './attack-suite'
import { testRunner } from './test'

/**
 * Runner registry.
 *
 * Adding a scenario shape adds an entry here. specs/scenario.md requires that
 * scenario 2 needs a new runner rather than a change to this interface — this
 * map is where that is verified in practice.
 */
const RUNNERS: Record<Check['runner'], Runner | null> = {
  'test': testRunner,
  'script': testRunner,
  'attack-suite': attackSuiteRunner,
  'benchmark': null, // scenario 2
}

export async function runCheck(check: Check, ctx: RunnerContext): Promise<CheckResult> {
  const runner = RUNNERS[check.runner]
  if (!runner) {
    return {
      id: check.id, runner: check.runner, passed: false, required: check.required,
      detail: { error: `runner "${check.runner}" is not implemented yet` },
    }
  }

  // A runner that throws — a malformed scenario, a missing fixture — must
  // surface as a FAILED check, never as an exception. Anything else and one
  // broken check takes down the whole run, and a scenario author sees a stack
  // trace instead of "this check is misconfigured".
  try {
    return await runner(check, ctx)
  } catch (e) {
    return {
      id: check.id, runner: check.runner, passed: false, required: check.required,
      detail: { error: `runner threw: ${(e as Error).message}` },
    }
  }
}

export async function runAllChecks(
  checks: Check[],
  ctx: RunnerContext,
): Promise<{ results: CheckResult[]; passed: boolean }> {
  const results: CheckResult[] = []
  for (const check of checks) results.push(await runCheck(check, ctx))
  // Optional checks report but do not gate.
  const passed = results.filter((r) => r.required).every((r) => r.passed)
  return { results, passed }
}

export type { RunnerContext, CheckResult }
