self.addEventListener('push', (event) => {
  let tag = 'resourcehub-notification'
  try {
    const id = event.data?.json()?.id
    if (typeof id === 'string') tag = `resourcehub-${id.slice(0, 100)}`
  } catch {
    // Older or malformed payloads still get a private, generic alert.
  }

  event.waitUntil(
    self.registration.showNotification('ResourceHub', {
      body: 'You have a new notification. Open your inbox to read it.',
      tag,
      icon: '/apple-icon.png',
      badge: '/icon-light-32x32.png',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL('/api/notifications/open', self.location.origin)

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      for (const client of windows) {
        const url = new URL(client.url)
        if (url.origin === target.origin && /^\/(owner|student|institution)\/notifications\/?$/.test(url.pathname)) {
          const inbox = await client.navigate(url.href)
          if (inbox) return inbox.focus()
        }
      }

      return self.clients.openWindow(target.href)
    }),
  )
})

// Return only a generic fallback on a failed document navigation. Never cache
// session-bearing pages, intercept API calls, or replay user actions.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.mode !== 'navigate' || request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || /^\/(api|auth|_next)(\/|$)/.test(url.pathname)) return
  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
    <html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Connection lost | ResourceHub</title><style>
      body { margin: 0; background: #171715; color: #fff; font: 1rem/1.6 system-ui,sans-serif }
      main { margin: 12vh auto; padding: 1.5rem; max-width: 32rem }
      strong { color: #ff944f } h1 { line-height: 1.2 } a { color: #ff944f; display: inline-block; padding: .75rem 0 }
    </style></head><body><main><strong>ResourceHub</strong>
    <h1>Check your connection</h1><p>Reconnect to view live availability. Check your bookings before sending a request again.</p>
    <a href="/lite">Open the low-data catalogue</a>
    <section lang="hi"><h2>इंटरनेट कनेक्शन जाँचें</h2><p>दोबारा अनुरोध भेजने से पहले अपनी बुकिंग की स्थिति देखें।</p>
    <a href="/hi">हिंदी में उपकरण खोजें</a></section></main></body></html>`, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    },
  })))
})
