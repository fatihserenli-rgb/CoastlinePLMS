/* Notifications of the device (FR-53): loaded by the service worker of the PWA (vite.config.ts, workbox.importScripts).
 * The server sends the notifications of the library through the push service of the browser (Web Push); they are shown
 * also when PLMS is closed. A click opens the page the notification is about. */

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    Promise.all([
      // an open PLMS synchronises at once, so the notification is in its list too
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((windows) => windows.forEach((w) => w.postMessage({ type: 'plms-push', title: data.title, body: data.body }))),
      self.registration.showNotification(data.title || 'PLMS', {
        body: data.body || '',
        tag: data.tag || undefined,
        icon: '/pwa-192x192.png',
        badge: '/pwa-64x64.png',
        data: { url: data.url || '/' },
      }),
    ]),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin && 'focus' in w) {
          return w.focus().then((focused) => (focused && 'navigate' in focused ? focused.navigate(url) : focused))
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
