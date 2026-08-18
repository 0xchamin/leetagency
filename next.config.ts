import type { NextConfig } from 'next'

const config: NextConfig = {
  // Scenario templates and learner working dirs are not app source.
  // Next must never try to compile them.
  outputFileTracingExcludes: {
    '*': ['./practice/**', './scenarios/**', './.tooling/**'],
  },
}

export default config
