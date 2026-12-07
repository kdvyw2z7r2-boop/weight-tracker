/* Service worker (vite-plugin-pwa, stratégie injectManifest) : précache + notifications push. */
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'

// Mise à jour automatique (registerType: 'autoUpdate') : le nouveau SW prend la main tout de suite.
self.skipWaiting()
clientsClaim()

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

const scopeUrl = (path) => new URL(path, self.registration.scope).href

function readPayload(event) {
  if (!event.data) return {}
  try {
    return event.data.json() ?? {}
  } catch {
    return { body: event.data.text() }
  }
}

self.addEventListener('push', (event) => {
  const data = readPayload(event)
  const title = data.title || 'Pesée du jour'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "C'est l'heure de te peser.",
      icon: scopeUrl('icons/icon-192.png'),
      badge: scopeUrl('icons/badge-96.png'),
      tag: data.tag || 'weigh-in',
      renotify: true,
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // Les URL absolues (« / ») sont résolues dans le scope de l'app (base GitHub Pages incluse).
  const raw = event.notification.data?.url || './'
  const target = new URL(raw.replace(/^\//, ''), self.registration.scope).href

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows.find((client) => client.url.startsWith(self.registration.scope)) ?? windows[0]
      if (existing) {
        await existing.focus()
        if ('navigate' in existing && existing.url !== target) {
          try {
            await existing.navigate(target)
          } catch {
            // Navigation refusée (client non contrôlé) : le focus suffit.
          }
        }
        return
      }
      await self.clients.openWindow(target)
    })(),
  )
})
