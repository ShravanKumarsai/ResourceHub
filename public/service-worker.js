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
