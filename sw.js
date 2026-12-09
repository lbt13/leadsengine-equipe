// Service worker : l'app s'ouvre depuis le téléphone, sans attendre le réseau.
// La page est rafraîchie en arrière-plan et sert au lancement suivant.
// Les données (Supabase) ne passent jamais par ici : uniquement la coquille.
const CACHE = 'le-team-v2'

/** Télécharge la page et ses fichiers ; ne remplace l'ancienne que si tout est là. */
async function refreshShell() {
  const res = await fetch('/', { cache: 'no-cache' })
  if (!res.ok) return false
  const html = await res.clone().text()
  const cache = await caches.open(CACHE)
  const old = await cache.match('/')
  if (old && (await old.text()) === html) return false
  const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
  await Promise.all(files.map(async (f) => { if (!(await cache.match(f))) await cache.add(f) }))
  await cache.put('/', res)
  return !!old
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(refreshShell())
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (e.request.mode === 'navigate') {
    e.waitUntil(refreshShell().then(async (changed) => {
      if (changed) for (const c of await self.clients.matchAll()) c.postMessage('update-ready')
    }).catch(() => {}))
    e.respondWith(caches.match('/').then((hit) => hit || fetch(e.request)))
    return
  }
  if (!url.pathname.startsWith('/assets/')) return
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(e.request, copy))
      }
      return res
    })),
  )
})
