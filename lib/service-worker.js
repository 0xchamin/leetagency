/// <reference lib="webworker" />

/**
 * Offline support for the drill.
 *
 * The daily tier is meant to be done on a train, so "the network was not there"
 * has to be an ordinary case rather than an error screen. Two strategies:
 *
 *  - Build output under /_next/static is content-hashed and therefore immutable.
 *    Cache-first, no revalidation, no staleness risk.
 *  - Everything else is network-first with a cache fallback, so a session you
 *    have opened before still opens with no connection. Deliberately not
 *    cache-first: a stale deck would keep showing yesterday's reps after the
 *    server has a new one.
 *
 * The session itself needs no network once loaded — the deck is passed to the
 * client as props and progress lives in localStorage.
 */

const VERSION = 'leetagency-drill-v1'
const SHELL = ['/drill', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // addAll rejects the whole install if any single request 404s, which
      // would leave the worker permanently uninstalled. Failures here are not
      // worth blocking on — the fetch handler backfills the cache anyway.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request))
    return
  }

  event.respondWith(networkFirst(request))
})

async function cacheFirst(request) {
  const hit = await caches.match(request)
  if (hit) return hit

  const response = await fetch(request)
  if (response.ok) {
    const cache = await caches.open(VERSION)
    cache.put(request, response.clone())
  }
  return response
}

async function networkFirst(request) {
  try {
    const response = await fetch(request)
    if (response.ok) {
      const cache = await caches.open(VERSION)
      cache.put(request, response.clone())
    }
    return response
  } catch (err) {
    const hit = await caches.match(request)
    if (hit) return hit

    // A navigation with nothing cached still has to render something, or the
    // browser shows its own dinosaur and the install looks broken.
    if (request.mode === 'navigate') {
      const shell = await caches.match('/drill')
      if (shell) return shell
    }
    throw err
  }
}

/**
 * Notification display.
 *
 * Web Push needs VAPID keys and a server that knows when you last practised —
 * that is the hosted platform in PRD §13, and it is not built. This handler is
 * here so a locally scheduled notification (one the page itself requests) has
 * somewhere to land, and so push works the day the server does.
 */
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes('/drill') && 'focus' in client) return client.focus()
      }
      return self.clients.openWindow('/drill')
    }),
  )
})
