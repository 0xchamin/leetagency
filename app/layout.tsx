import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'leetagency',
  description: 'A local gym for real AI engineering problems.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Drill',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
}

/**
 * `themeColor` and `viewport` are a separate export in this version of Next —
 * they are no longer fields on `metadata`.
 *
 * `viewportFit: 'cover'` is what makes env(safe-area-inset-*) resolve to real
 * values, which the drill's app bar and footer both depend on once installed.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f7f9' },
    { media: '(prefers-color-scheme: dark)', color: '#0d1015' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  )
}
