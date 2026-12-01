// go2fa service worker: precache the shipped files, cache-first. /time is network-only. Never stores user input.
const V = 'go2fa-5b2b589624';
const URLS = ["/","/why","/privacy","/about","/migrate","/dev","/how-it-works","/assets/app.js","/assets/apple-touch-icon.png","/assets/core.js","/assets/dev.js","/assets/devtools.js","/assets/how.js","/assets/i18n.js","/assets/icon-192.png","/assets/icon-512.png","/assets/icon.svg","/assets/migrate.js","/assets/page.js","/assets/qr.js","/assets/qrdecode.js","/assets/qrtable.js","/assets/selftest.js","/assets/style.css","/assets/theme.js","/manifest.webmanifest"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(URLS.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('go2fa-') && k !== V).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname === '/time') return; // network only
  e.respondWith(
    caches.match(r, { ignoreSearch: true }).then((hit) => hit || fetch(r).catch(() => caches.match('/'))),
  );
});
