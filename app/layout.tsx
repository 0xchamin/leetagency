import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'leetagency',
  description: 'A local gym for real AI engineering problems.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <div className="mx-auto max-w-5xl px-6 py-10">{children}</div>
      </body>
    </html>
  )
}
