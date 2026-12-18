// 离线缓存：页面和代码先走网络、没网用缓存；地图库和地图瓦片缓存起来，后台接口不缓存
const SHELL = 'pd-shell-v10', LIB = 'pd-lib-v1', TILES = 'pd-tiles-v1', MAX_TILES = 1500;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(['./', './index.html', './app.js?v=10', './manifest.json', './icon.png'])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, LIB, TILES].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim() {
  const c = await caches.open(TILES), ks = await c.keys();
  for (let i = 0; i < ks.length - MAX_TILES; i++) await c.delete(ks[i]);
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (/script\.google|googleusercontent|nominatim|drive\.google/.test(u.hostname)) return;
  if (u.origin === self.location.origin) {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(SHELL).then(c => c.put(req, cp)); } return r; })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
    return;
  }
  const lib = /cdnjs\.cloudflare|unpkg\.com/.test(u.hostname) || /openfreemap\.org\/(styles|fonts|sprites)/.test(u.href);
  const tile = /openfreemap|arcgisonline/.test(u.hostname);
  if (!lib && !tile) return;
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(lib ? LIB : TILES).then(c => c.put(req, cp)).then(() => { if (!lib) trim(); }); }
      return r;
    });
    return hit || net;
  }));
});
