#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { list } from './commands/list'
import { start } from './commands/start'
import { check } from './commands/check'
import { submit } from './commands/submit'
import { EXIT, type Ctx } from './output'

const USAGE = `leetagency — a local gym for real AI engineering problems

usage: leetagency <command> [options]

commands:
  list                 scenarios and their status
  start <slug>         scaffold a scenario into ./practice/<slug>/
  check [slug]         run the scenario's checks
  submit [slug]        grade DIAGNOSIS.md against the rubric
  grill [slug]         adversarial session over the attempt  (not yet implemented)
  reset <slug>         abandon the attempt                   (not yet implemented)

options:
  --json               machine-readable output
  -h, --help
`

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    strict: false,
    options: { json: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } },
  })

  const ctx: Ctx = { json: values['json'] === true, cwd: process.cwd() }
  const [command, arg] = positionals

  if (values['help'] || !command) {
    process.stdout.write(USAGE)
    return command ? EXIT.OK : EXIT.USAGE
  }

  switch (command) {
    case 'list':
      return list(ctx)
    case 'start':
      return start(ctx, arg)
    case 'check':
      return check(ctx, arg)
    case 'submit':
      return submit(ctx, arg)
    case 'grill':
    case 'reset':
      process.stderr.write(`error: "${command}" is not implemented yet\n`)
      return EXIT.USAGE
    default:
      process.stderr.write(`error: unknown command "${command}"\n\n${USAGE}`)
      return EXIT.USAGE
  }
}

main()
  .then((code) => process.exit(code))
  .catch((e: unknown) => {
    // Unexpected failures get a stack — this is a local dev tool and hiding it
    // would only make debugging harder.
    console.error(e)
    process.exit(EXIT.INTERNAL)
  })
