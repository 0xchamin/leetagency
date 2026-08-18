# Spec: LLM Provider

Claude today, any provider later. Three call sites only: `judge`, `grill`, `authoring`.

```ts
interface LLMProvider {
  readonly name: string
  readonly capabilities: Capabilities
  complete(req: CompletionRequest): Promise<CompletionResult>
  stream(req: CompletionRequest): AsyncIterable<Chunk>
}

interface Capabilities {
  structuredOutput: boolean
  promptCaching: boolean
  thinking: boolean
  streaming: boolean
}

interface CompletionRequest {
  system?: ContentBlock[]        // cache breakpoints allowed on blocks
  messages: Message[]
  schema?: JSONSchema            // structured output, if supported
  maxTokens: number
  callSite: 'judge' | 'grill' | 'authoring'
}

interface CompletionResult {
  content: string
  parsed?: unknown               // present when schema was supplied
  usage: Usage                   // incl. cache read/creation tokens
}
```

## Degradation, not lowest common denominator

Flattening to the intersection of all providers would discard prompt caching — and caching is what makes a ten-turn grill affordable. Each provider declares what it has; core adapts.

| Capability | Anthropic | Fallback |
|---|---|---|
| Structured output | `output_config.format` | Prompt-and-parse, validate against schema, retry once, then fail loudly |
| Prompt caching | `cache_control` breakpoints | None — correctness unaffected, cost rises. Log a warning once per process. |
| Thinking | adaptive | Omit |
| Streaming | SSE | Buffer, emit once |

Fallbacks must **fail loudly, never silently degrade correctness**. A prompt-and-parse response that does not validate is an error, not a best-effort guess — a malformed verdict silently coerced into a passing one is worse than no verdict.

## Providers

- **`anthropic`** — MVP. Defaults: `claude-opus-5` for `judge` and `grill`, `claude-haiku-4-5` for `authoring`. Overridable via `LLM_MODEL`.
- **`fixture`** — replays recorded responses keyed by request hash. Makes the whole grading path testable in CI with no key and no cost. Not optional: without it, grading logic is untested.

Selected by `LLM_PROVIDER` / `LLM_MODEL` in `.env`.

## Adding a provider

1. Implement the interface, declare capabilities honestly.
2. **Pass the golden set** (`specs/grading.md`). This is the gate, not the interface.

Declaring a capability you do not have is the failure mode to guard against — it produces wrong verdicts rather than clean errors.
