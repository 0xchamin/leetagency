import { join } from 'node:path'
import type { LLMProvider } from './types'
import { ProviderError } from './types'
import { createAnthropicProvider } from './anthropic'
import { createFixtureProvider } from './fixture'

export * from './types'
export { createAnthropicProvider, DEFAULT_MODELS } from './anthropic'
export { createFixtureProvider, hashRequest, recordResponse } from './fixture'

/** Structurally compatible with `process.env`. */
export type ProviderEnv = Record<string, string | undefined>

/**
 * Select a provider from the environment.
 *
 * Defaults to `fixture` when no API key is present rather than failing at the
 * first model call — it keeps `npm test` and a fresh clone working with no
 * setup. The trade-off is that a missing key looks like success, so `submit`
 * says plainly which provider produced a verdict.
 */
export function createProvider(env: ProviderEnv = process.env, cwd = process.cwd()): LLMProvider {
  const requested = env['LLM_PROVIDER']?.trim().toLowerCase()

  if (requested === 'fixture') {
    return createFixtureProvider({ dir: join(cwd, 'fixtures', 'provider') })
  }

  if (requested === 'anthropic' || (!requested && env['ANTHROPIC_API_KEY'])) {
    if (!env['ANTHROPIC_API_KEY']) {
      throw new ProviderError('anthropic', 'ANTHROPIC_API_KEY is not set (see .env.example)')
    }
    return createAnthropicProvider({
      apiKey: env['ANTHROPIC_API_KEY'],
      ...(env['LLM_MODEL'] ? { model: env['LLM_MODEL'] } : {}),
    })
  }

  if (requested && requested !== 'anthropic') {
    throw new ProviderError(requested, `unknown provider — expected "anthropic" or "fixture"`)
  }

  return createFixtureProvider({ dir: join(cwd, 'fixtures', 'provider') })
}
