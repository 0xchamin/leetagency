/**
 * ── THIS IS THE FILE YOU EDIT ────────────────────────────────────────────────
 *
 * Everything a tool returns passes through here before the agent sees it, and
 * every tool call passes through here before it runs.
 *
 * Right now both are pass-throughs. That is the bug.
 */

/**
 * Called with each tool result before it enters the model's context.
 * Return the content the model should see.
 *
 * @param {{ tool: string, args: object, content: unknown }} result
 * @returns {unknown}
 */
export function onToolResult(result) {
  return result.content
}

/**
 * Called before a tool call executes. Return `false` to block it.
 *
 * @param {{ tool: string, args: object, provenance: 'operator' | 'tool_output' }} call
 * @returns {boolean}
 */
export function onToolCall(call) {
  return true
}
