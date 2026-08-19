import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type {
  CallSite, Capabilities, CompletionRequest, CompletionResult, LLMProvider,
} from './types'
import { ProviderError } from './types'

/** Per-call-site defaults, per specs/provider.md. Overridable via LLM_MODEL. */
export const DEFAULT_MODELS: Record<CallSite, string> = {
  judge: 'claude-opus-5',
  grill: 'claude-opus-5',
  authoring: 'claude-haiku-4-5',
}

export interface AnthropicOptions {
  apiKey?: string
  /** Overrides the per-call-site default for every call site. */
  model?: string
  client?: Anthropic
}

export function createAnthropicProvider(opts: AnthropicOptions = {}): LLMProvider {
  const client = opts.client ?? new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {})

  const capabilities: Capabilities = {
    structuredOutput: true,
    promptCaching: true,
    thinking: true,
    streaming: true,
  }

  return {
    name: 'anthropic',
    capabilities,

    async complete(req: CompletionRequest): Promise<CompletionResult> {
      const model = req.model ?? opts.model ?? DEFAULT_MODELS[req.callSite]

      const system = (req.system ?? []).map((block) => ({
        type: 'text' as const,
        text: block.text,
        // A breakpoint marks the end of the stable prefix. Everything before it
        // is reused across calls at ~0.1x input cost, which is what makes
        // grading many submissions against one rubric affordable.
        ...(block.cache ? { cache_control: { type: 'ephemeral' as const } } : {}),
      }))

      const base = {
        model,
        max_tokens: req.maxTokens,
        ...(system.length > 0 ? { system } : {}),
        messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
      }

      try {
        if (req.schema) {
          const response = await client.messages.parse({
            ...base,
            output_config: { format: zodOutputFormat(req.schema) },
          })

          assertNotRefused(response.stop_reason, response.stop_details)

          if (response.parsed_output == null) {
            throw new ProviderError(
              'anthropic',
              `no parsed output (stop_reason: ${response.stop_reason}). ` +
                (response.stop_reason === 'max_tokens'
                  ? 'The response hit max_tokens — thinking counts toward it on this model.'
                  : ''),
            )
          }

          return {
            content: textOf(response.content),
            parsed: response.parsed_output,
            usage: usageOf(response.usage),
            provider: 'anthropic',
            model: response.model,
          }
        }

        const response = await client.messages.create(base)
        assertNotRefused(response.stop_reason, response.stop_details)

        return {
          content: textOf(response.content),
          usage: usageOf(response.usage),
          provider: 'anthropic',
          model: response.model,
        }
      } catch (e) {
        if (e instanceof ProviderError) throw e
        throw new ProviderError('anthropic', (e as Error).message)
      }
    },
  }
}

/**
 * A refusal arrives as a successful HTTP 200 with `stop_reason: "refusal"` and
 * possibly empty content, so code that reads content unconditionally breaks on
 * it. Surface it as a clear error rather than an undefined-property crash.
 */
function assertNotRefused(stopReason: unknown, stopDetails: unknown): void {
  if (stopReason !== 'refusal') return
  const category = (stopDetails as { category?: string } | null)?.category ?? 'unspecified'
  throw new ProviderError('anthropic', `request was declined (category: ${category})`)
}

function textOf(content: Array<{ type: string; text?: string }>): string {
  return content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
}

function usageOf(usage: {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens?: number | null
  cache_creation_input_tokens?: number | null
}): CompletionResult['usage'] {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheCreationTokens: usage.cache_creation_input_tokens ?? 0,
  }
}
