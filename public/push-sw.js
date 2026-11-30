/* FINORA — recebe os lembretes do servidor (Web Push) mesmo com o app fechado.
   Carregado pelo service worker gerado pelo vite-plugin-pwa (workbox.importScripts). */
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data ? event.data.json() : {} } catch { d = { body: event.data ? event.data.text() : '' } }
  const base = self.registration.scope
  event.waitUntil(self.registration.showNotification(d.title || 'FINORA', {
    body: d.body || '',
    tag: d.tag || 'finora',
    renotify: true,
    icon: base + 'icon-192.png',
    badge: base + 'icon-192.png',
    data: { url: d.url || base },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || self.registration.scope, self.location.origin).href
  event.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of janelas) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus()
        if ('navigate' in c) await c.navigate(url).catch(() => {})
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})
