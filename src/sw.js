// Service worker: guarda en caché todos los archivos para funcionar sin internet.
// La versión y la lista de archivos las escribe Vite al construir (ver vite.config.js).
const VERSION = '__VERSION__';
const ARCHIVOS = __ARCHIVOS__;
const CACHE = `cambiar-tono-${VERSION}`;
const url = (ruta) => new URL(ruta, self.registration.scope).href;

self.addEventListener('install', (e) => {
  // La versión nueva se instala en silencio y se activa sin esperar ni mostrar avisos.
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ARCHIVOS.map((a) => new Request(url(a), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((claves) => Promise.all(claves
      .filter((k) => k.startsWith('cambiar-tono-') && k !== CACHE)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  if (req.mode === 'navigate') {
    // La página siempre sale de la caché (abre al instante y sin internet).
    // Si hay versión nueva, el navegador la detecta solo y se usa al abrir la próxima vez.
    e.respondWith(caches.match(url('./'), { cacheName: CACHE })
      .then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true })
    .then((r) => r || fetch(req)));
});
