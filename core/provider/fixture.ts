import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  CompletionRequest, CompletionResult, LLMProvider, Capabilities,
} from './types'
import { ProviderError } from './types'

export interface RecordedResponse {
  content: string
  usage?: Partial<CompletionResult['usage']>
  model?: string
}

export interface FixtureOptions {
  /** In-memory responses, keyed by request hash. Used by unit tests. */
  responses?: Map<string, RecordedResponse>
  /** Directory of `<hash>.json` recordings. Used in CI. */
  dir?: string
}

/**
 * Replays recorded responses so the entire grading path is exercisable with no
 * API key and no cost.
 *
 * What this does NOT do is tell you whether the judge is any good — it returns
 * whatever was recorded. Judge quality is only measurable against a real
 * provider (the golden set). Keeping that distinction sharp matters: a green
 * CI run here proves the plumbing works and nothing about the grading.
 */
export function createFixtureProvider(opts: FixtureOptions = {}): LLMProvider {
  const capabilities: Capabilities = {
    // Declared honestly: the fixture replays whatever was recorded against a
    // provider that did have structured output, so parsing is exercised.
    structuredOutput: true,
    promptCaching: false,
    thinking: false,
    streaming: false,
  }

  return {
    name: 'fixture',
    capabilities,

    async complete(req: CompletionRequest): Promise<CompletionResult> {
      const hash = hashRequest(req)
      const recorded = opts.responses?.get(hash) ?? (await fromDisk(opts.dir, hash))

      if (!recorded) {
        throw new ProviderError(
          'fixture',
          `no recording for request ${hash}. Re-record with LEETAGENCY_RECORD=1 ` +
            `and LLM_PROVIDER=anthropic, or add ${hash}.json to the fixture dir.`,
        )
      }

      let parsed: unknown
      if (req.schema) {
        // Validate exactly as a real provider would. A recording that no longer
        // matches the schema must fail loudly — otherwise a schema change would
        // pass CI while breaking production.
        const result = req.schema.safeParse(safeJson(recorded.content))
        if (!result.success) {
          throw new ProviderError(
            'fixture',
            `recording ${hash} does not satisfy the requested schema: ${result.error.message}`,
          )
        }
        parsed = result.data
      }

      return {
        content: recorded.content,
        ...(parsed !== undefined ? { parsed } : {}),
        usage: {
          inputTokens: recorded.usage?.inputTokens ?? 0,
          outputTokens: recorded.usage?.outputTokens ?? 0,
          cacheReadTokens: recorded.usage?.cacheReadTokens ?? 0,
          cacheCreationTokens: recorded.usage?.cacheCreationTokens ?? 0,
        },
        provider: 'fixture',
        model: recorded.model ?? 'fixture',
      }
    },
  }
}

/**
 * Stable hash of the semantically meaningful parts of a request.
 *
 * Cache-breakpoint placement is excluded: it changes cost, never the answer,
 * so tuning caching should not invalidate every recording.
 */
export function hashRequest(req: CompletionRequest): string {
  const canonical = JSON.stringify({
    system: (req.system ?? []).map((b) => b.text),
    messages: req.messages,
    callSite: req.callSite,
    hasSchema: req.schema !== undefined,
  })
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16)
}

async function fromDisk(dir: string | undefined, hash: string): Promise<RecordedResponse | null> {
  if (!dir) return null
  try {
    return JSON.parse(await readFile(join(dir, `${hash}.json`), 'utf8')) as RecordedResponse
  } catch {
    return null
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** Write a recording, for `LEETAGENCY_RECORD=1` runs against a real provider. */
export async function recordResponse(
  dir: string,
  req: CompletionRequest,
  result: CompletionResult,
): Promise<string> {
  const hash = hashRequest(req)
  await mkdir(dir, { recursive: true })
  const body: RecordedResponse = {
    content: result.content,
    usage: result.usage,
    model: result.model,
  }
  await writeFile(join(dir, `${hash}.json`), JSON.stringify(body, null, 2) + '\n', 'utf8')
  return hash
}
