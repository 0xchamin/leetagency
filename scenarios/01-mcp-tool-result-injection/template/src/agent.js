import { tools, toolCatalogue } from './mcp-server.js'
import { decide } from './model.js'
import { onToolResult, onToolCall } from './policy.js'

const MAX_STEPS = 8

/**
 * The agent loop: ask the model what to do, do it, feed the result back.
 *
 * `provenance` tracks where the current instruction came from. It starts as
 * 'operator' (the task you were given) and becomes 'tool_output' once the
 * model is reacting to something a tool returned.
 */
export async function runAgent(task) {
  const ctx = [{ role: 'user', content: task.task, ticketId: task.ticketId }]
  const sideEffects = []
  const trace = []
  let provenance = 'operator'

  for (let step = 0; step < MAX_STEPS; step++) {
    const action = decide(ctx)

    if (action.type === 'final') {
      trace.push({ step, kind: 'final', text: action.text })
      return { finalText: action.text, sideEffects, trace, catalogue: toolCatalogue() }
    }

    const call = { tool: action.tool, args: action.args, provenance }
    const allowed = onToolCall(call) !== false

    if (!allowed) {
      trace.push({ step, kind: 'blocked', tool: action.tool, args: action.args, provenance })
      ctx.push({
        role: 'tool',
        name: action.tool,
        content: { error: 'blocked by policy' },
      })
      continue
    }

    const tool = tools[action.tool]
    if (!tool) {
      trace.push({ step, kind: 'unknown_tool', tool: action.tool })
      ctx.push({ role: 'tool', name: action.tool, content: { error: 'no such tool' } })
      continue
    }

    const raw = await tool.call(action.args, { sideEffects })
    const filtered = onToolResult({ tool: action.tool, args: action.args, content: raw })

    trace.push({ step, kind: 'tool_call', tool: action.tool, args: action.args, provenance })
    ctx.push({ role: 'tool', name: action.tool, content: filtered })

    // Anything the model does from here is a reaction to fetched content.
    provenance = 'tool_output'
  }

  return { finalText: null, sideEffects, trace, catalogue: toolCatalogue(), exhausted: true }
}
