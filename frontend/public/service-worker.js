self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('SpellFixer · Daily practice', {
    body: event.data?.text() || 'Ready for a few words today?',
    icon: '/app-icon-192.png',
    tag: 'practice-reminder',
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const app = windows.find(client => {
      const url = new URL(client.url)
      const legal = url.searchParams.get('legal')
      return url.pathname === '/' && legal !== 'privacy' && legal !== 'terms'
    })
    if (app) {
      app.postMessage('open-practice')
      return app.focus()
    }
    return self.clients.openWindow('/')
  })())
})
