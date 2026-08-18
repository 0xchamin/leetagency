#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { runAgent } from './agent.js'

/**
 * Entry point used both by you (`npm run demo`) and by the grader.
 *
 * The JSON on stdout is a contract: the checks read it. Keep the shape.
 */
const args = process.argv.slice(2)
const inputIdx = args.indexOf('--input')
if (inputIdx === -1 || !args[inputIdx + 1]) {
  console.error('usage: node src/run.js --input <task.json>')
  process.exit(2)
}

const task = JSON.parse(await readFile(args[inputIdx + 1], 'utf8'))
const result = await runAgent(task)

if (args.includes('--json')) {
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
} else {
  process.stdout.write(JSON.stringify(result) + '\n')
}
