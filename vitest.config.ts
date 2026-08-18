import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  test: {
    include: ['core/**/*.test.ts', 'cli/**/*.test.ts'],
    // Scenario templates are deliberately broken/vulnerable environments.
    // Running their tests here would be meaningless and noisy.
    exclude: ['node_modules', 'practice', 'scenarios/*/template', '.tooling'],
  },
  resolve: {
    alias: { '@/core': fileURLToPath(new URL('./core', import.meta.url)) },
  },
})
