// Service worker da PIB no Caiçara — Agenda: recebe avisos push, abre os
// Lembretes e permite instalar o app no Android (ícone na tela inicial).
//
// Velocidade: os arquivos de /assets/ têm código de versão no nome e nunca
// mudam no mesmo endereço, então vêm direto do cache. As páginas buscam a
// rede primeiro (publicação nova aparece na hora) e só usam o cache sem
// internet. Logo e ícones abrem do cache e atualizam em segundo plano.
const CACHE = 'pibkids-v14'
const SHELL = ['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./logo-pibkids.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

function putInCache(request, response) {
  if (response.ok) {
    const copy = response.clone()
    caches.open(CACHE).then((cache) => cache.put(request, copy))
  }
  return response
}

// Cache primeiro: serve o guardado; se não tiver, busca e guarda.
function cacheFirst(request) {
  return caches
    .match(request)
    .then((cached) => cached || fetch(request).then((response) => putInCache(request, response)))
}

// Rede primeiro: serve o novo; sem internet, serve o guardado.
function networkFirst(request) {
  return fetch(request)
    .then((response) => putInCache(request, response))
    .catch(() => caches.match(request))
}

// Cache na hora, atualização em segundo plano para a próxima abertura.
function staleWhileRevalidate(request) {
  return caches.match(request).then((cached) => {
    const network = fetch(request)
      .then((response) => putInCache(request, response))
      .catch(() => cached)
    return cached || network
  })
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    // Rede primeiro; sem internet, abre o app guardado.
    event.respondWith(fetch(request).catch(() => caches.match('./index.html')))
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
    return
  }
  if (
    url.pathname === '/config.js' ||
    url.pathname === '/sw.js' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/index.html'
  ) {
    event.respondWith(networkFirst(request))
    return
  }
  event.respondWith(staleWhileRevalidate(request))
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || '🔔 PIB no Caiçara — Agenda'
  const options = {
    body: data.body || 'Toque para ver os lembretes.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || 'agenda-lembrete',
    data: { url: data.url || '/lembretes' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/lembretes'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(url)
          return client.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
