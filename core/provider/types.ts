import type { z } from 'zod'

export type CallSite = 'judge' | 'grill' | 'authoring'

export interface Capabilities {
  structuredOutput: boolean
  promptCaching: boolean
  thinking: boolean
  streaming: boolean
}

/** A system block. `cache: true` marks the end of the stable prefix. */
export interface SystemBlock {
  text: string
  cache?: boolean
}

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

export interface CompletionRequest {
  system?: SystemBlock[]
  messages: Message[]
  /**
   * Structured output schema.
   *
   * specs/provider.md said `JSONSchema`; zod is used instead because the
   * Anthropic SDK's helper consumes zod directly, and zod 4 can emit JSON
   * Schema for providers that need it. Strictly more usable, same contract.
   */
  schema?: z.ZodType
  maxTokens: number
  callSite: CallSite
  model?: string
}

export interface Usage {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
}

export interface CompletionResult {
  content: string
  /** Present when `schema` was supplied and validation succeeded. */
  parsed?: unknown
  usage: Usage
  provider: string
  model: string
}

/**
 * A provider.
 *
 * `stream()` is specified in specs/provider.md but deliberately not on this
 * interface yet: its only consumer is the grill (step 8). Shipping an
 * unexercised method would be worse than shipping none — it would be
 * implemented against a guess at what the grill needs. It lands with step 8.
 */
export interface LLMProvider {
  readonly name: string
  readonly capabilities: Capabilities
  complete(req: CompletionRequest): Promise<CompletionResult>
}

export class ProviderError extends Error {
  constructor(provider: string, message: string) {
    super(`provider ${provider}: ${message}`)
    this.name = 'ProviderError'
  }
}
