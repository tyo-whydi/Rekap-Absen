/* Service worker Flexoflow
   - Halaman utama: jaringan dulu (update langsung terpakai), cadangan dari cache saat offline.
   - File lain (library, font, ikon): tampil dari cache lalu diperbarui di belakang layar.
   Naikkan nomor VERSION setiap kali ada perubahan besar agar cache lama dibersihkan. */
const VERSION = 'v2';
const CACHE = 'flexoflow-' + VERSION;
const CORE = ['./', 'index.html', 'site.webmanifest', 'favicon.ico', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', '404.html'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('flexoflow-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

const cacheable = res => res && (res.status === 200 || res.type === 'opaque');

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !/^https?:/.test(req.url)) return;

  if (req.mode === 'navigate'){
    e.respondWith(
      fetch(req)
        .then(res => { if (cacheable(res)){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
        .catch(() => caches.match(req).then(r => r || caches.match('./') || caches.match('index.html')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(cached => {
      const net = fetch(req)
        .then(res => { if (cacheable(res)){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
        .catch(() => cached);
      return cached || net;
    })
  );
});
