// Service worker do Claude Code Companion (PWA).
// - Páginas: da rede; sem rede, a última versão do app guardada (o painel funciona sem internet, pelo Bluetooth ou
//   pela ponte local), e se nem isso houver, /offline.html.
// - /_nuxt/* (arquivos do build, com hash no nome): cache primeiro. HTML no lugar de um arquivo do build não entra.
// - Ícones, logo, imagens e manifest: do cache, atualizados em segundo plano.
// - A API e o resto passam direto: nada da conta fica guardado aqui.

const VERSION = 'v1'
const SHELL = `cc-shell-${VERSION}`
const ASSETS = 'cc-assets-v1'
const PAGES = 'cc-pages-v1'
const OFFLINE_URL = '/offline.html'
const SHELL_FILES = [
  OFFLINE_URL,
  '/logo.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/site.webmanifest',
]
const MAX_ASSETS = 150

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      await cache.addAll(SHELL_FILES.map(url => new Request(url, { cache: 'reload' })))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('cc-') && ![SHELL, ASSETS, PAGES].includes(key)) await caches.delete(key)
      }
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable()
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (req.mode === 'navigate') event.respondWith(page(event))
  else if (url.pathname.startsWith('/_nuxt/') && !url.pathname.startsWith('/_nuxt/builds/'))
    event.respondWith(cacheFirst(req))
  else if ((SHELL_FILES.includes(url.pathname) || url.pathname.startsWith('/images/')) && !url.search)
    event.respondWith(staleWhileRevalidate(event, req))
})

// A SPA tem um HTML só: guarda o último que veio da rede para abrir sem internet
async function page(event) {
  const cache = await caches.open(PAGES)
  try {
    const res = (await event.preloadResponse) || (await fetch(event.request))
    if (res.ok && isHtml(res)) event.waitUntil(cache.put('/', res.clone()))
    return res
  } catch {
    return (
      (await cache.match('/')) ||
      (await caches.match(OFFLINE_URL)) ||
      new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    )
  }
}

const isHtml = res => (res.headers.get('content-type') || '').includes('text/html')

async function cacheFirst(req) {
  const cache = await caches.open(ASSETS)
  const hit = await cache.match(req)
  if (hit && !isHtml(hit)) return hit
  const res = await fetch(req)
  if (res.ok && res.status === 200 && res.type === 'basic' && !isHtml(res)) {
    await cache.put(req, res.clone())
    const keys = await cache.keys()
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(key)
  }
  return res
}

async function staleWhileRevalidate(event, req) {
  const cache = await caches.open(SHELL)
  const hit = await cache.match(req)
  const update = fetch(req).then(res => {
    if (res.ok && res.status === 200) return cache.put(req, res.clone()).then(() => res)
    return res
  })
  if (hit) {
    event.waitUntil(update.catch(() => {}))
    return hit
  }
  return update
}
