/* Service worker de la app de repartos. Alcance: /repartos (lo fija repartos.js al
   registrarlo), asi que nunca intercepta la tienda ni el panel.
   Red primero: los pedidos tienen que estar siempre al dia. La copia guardada solo se usa
   si no hay senal, para que la app abra igual (los datos de Firestore tienen su propia
   cache). */
const CACHE = 'yerco-repartos-v1';
const BASE = ['/repartos', '/repartos.js', '/firebase-config.js', '/config-negocio.js', '/repartos.webmanifest', '/img/repartos-192.png', '/img/logo-yerco-dark.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('yerco-repartos-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !BASE.includes(url.pathname === '/repartos.html' ? '/repartos' : url.pathname)) return;
  const clave = url.pathname === '/repartos.html' ? '/repartos' : url.pathname;
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(clave, copia)); }
    return r;
  }).catch(() => caches.match(clave)));
});
