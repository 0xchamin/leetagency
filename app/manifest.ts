import type { MetadataRoute } from 'next'

/**
 * The daily tier is the only part of leetagency that belongs on a phone.
 *
 * A scenario needs a real repo, a real editor and real processes (PRD §5), so
 * `start_url` points at `/drill` rather than the root: installing this to a
 * home screen should open the thing you can actually do from a home screen.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'leetagency drill',
    short_name: 'Drill',
    description: 'Five reps and a written answer. Five to ten minutes, daily.',
    start_url: '/drill',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#161a21',
    theme_color: '#161a21',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
