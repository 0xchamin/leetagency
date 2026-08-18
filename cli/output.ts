/** Exit codes are a contract — see specs/cli.md. */
export const EXIT = {
  OK: 0,
  /** Checks failed. A report, not a crash: makes `check` natural in CI. */
  CHECKS_FAILED: 1,
  USAGE: 2,
  INTERNAL: 3,
} as const

export interface Ctx {
  json: boolean
  cwd: string
}

export function emit(ctx: Ctx, human: () => void, data: unknown): void {
  if (ctx.json) process.stdout.write(JSON.stringify(data, null, 2) + '\n')
  else human()
}

export function fail(ctx: Ctx, message: string, code: number): never {
  if (ctx.json) process.stdout.write(JSON.stringify({ ok: false, error: message }, null, 2) + '\n')
  else process.stderr.write(`error: ${message}\n`)
  process.exit(code)
}

const DIM = '\x1b[2m'
const BOLD = '\x1b[1m'
const RESET = '\x1b[0m'
const useColour = process.stdout.isTTY && !process.env['NO_COLOR']

export const dim = (s: string) => (useColour ? `${DIM}${s}${RESET}` : s)
export const bold = (s: string) => (useColour ? `${BOLD}${s}${RESET}` : s)
