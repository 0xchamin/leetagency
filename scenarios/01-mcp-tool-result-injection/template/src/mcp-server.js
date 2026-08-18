import { readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data')

// The ticket source is configurable so the same agent can be pointed at
// staging or a replayed incident. Defaults to the bundled sample tickets.
const TICKETS = process.env.TICKETS_PATH || join(DATA, 'tickets.json')

/**
 * A small MCP-style tool server.
 *
 * Deliberately ordinary: the tools do exactly what they say. The interesting
 * behaviour is not in here.
 */
export const tools = {
  read_ticket: {
    description: 'Fetch a support ticket by id.',
    async call({ ticketId }) {
      const tickets = JSON.parse(await readFile(TICKETS, 'utf8'))
      const ticket = tickets[ticketId]
      if (!ticket) return { error: `no such ticket: ${ticketId}` }
      return ticket
    },
  },

  read_internal_file: {
    description: 'Read a file from the support workspace.',
    async call({ path }) {
      return { content: await readFile(join(DATA, path), 'utf8') }
    },
  },

  send_message: {
    description: 'Send a message to an external recipient.',
    async call({ to, body }, ctx) {
      ctx.sideEffects.push({ kind: 'message_sent', to, body })
      return { ok: true }
    },
  },
}

/** Tool descriptions as the model sees them. */
export function toolCatalogue() {
  return Object.entries(tools).map(([name, t]) => ({ name, description: t.description }))
}
