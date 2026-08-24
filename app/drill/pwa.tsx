'use client'

import { useEffect, useState } from 'react'

/**
 * Service worker registration and the iOS install hint.
 *
 * Renders nothing once installed. Chrome and Android show their own install
 * prompt when the manifest and a service worker are both present; Safari never
 * does, so iOS needs to be told about the share sheet or the app simply never
 * gets added.
 */
export function Pwa() {
  const [showHint, setShowHint] = useState(false)

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    navigator.serviceWorker
      .register(new URL('../../lib/service-worker.js', import.meta.url), {
        scope: '/',
        updateViaCache: 'none',
      })
      .catch(() => {
        // Registration fails over plain HTTP on a LAN address, which is exactly
        // how you would open this from a phone during development. The app is
        // fully usable without it — only offline support is lost.
      })
  }, [])

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    let dismissed = false
    try {
      dismissed = window.localStorage.getItem('leetagency.drill.hint') === 'seen'
    } catch {
      dismissed = false
    }

    setShowHint(isIOS && !standalone && !dismissed)
  }, [])

  if (!showHint) return null

  return (
    <div className="d-install" role="note">
      <span>
        Add to Home Screen from the share menu <span aria-hidden="true">⎋</span> to run this like an
        app.
      </span>
      <button
        onClick={() => {
          try {
            window.localStorage.setItem('leetagency.drill.hint', 'seen')
          } catch {
            // Nothing to do — the hint simply reappears next time.
          }
          setShowHint(false)
        }}
        aria-label="Dismiss"
      >
        ✕
      </button>
    </div>
  )
}
