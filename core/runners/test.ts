import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Check } from '../scenario/schema'
import type { RunnerContext, CheckResult } from './types'

const exec = promisify(execFile)

/** Plain command runner: exit 0 passes. */
export async function testRunner(check: Check, ctx: RunnerContext): Promise<CheckResult> {
  if (check.runner !== 'test' && check.runner !== 'script') throw new Error('wrong runner')
  try {
    const { stdout, stderr } = await exec('/bin/sh', ['-c', check.config.cmd], {
      cwd: ctx.practiceDir,
      timeout: ctx.timeoutMs ?? 120_000,
      maxBuffer: 10 * 1024 * 1024,
    })
    return {
      id: check.id, runner: check.runner, passed: true, required: check.required,
      detail: { output: (stdout + stderr).trim().slice(-4000) },
    }
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; code?: number; message: string }
    return {
      id: check.id, runner: check.runner, passed: false, required: check.required,
      detail: {
        exitCode: err.code ?? null,
        output: ((err.stdout ?? '') + (err.stderr ?? '') || err.message).trim().slice(-4000),
      },
    }
  }
}
