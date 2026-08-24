import type { NextConfig } from 'next'

const config: NextConfig = {
  // Scenario templates and learner working dirs are not app source.
  // Next must never try to compile them.
  outputFileTracingExcludes: {
    '*': ['./practice/**', './scenarios/**', './.tooling/**'],
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        // A cached service worker is a service worker you cannot replace: the
        // old one keeps serving its own cache and the update never lands.
        source: '/:path*service-worker.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ],
      },
    ]
  },
}

export default config
