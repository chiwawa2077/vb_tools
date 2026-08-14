// 每日打卡 Service Worker
// 策略：先尝试网络（保证页面更新能生效），网络不可用时回退到本地缓存。
// 这样手机在电脑离线 / 无网络时，仍能打开已缓存的页面；打卡数据本身存在手机 localStorage。
const CACHE = 'checkin-v1';
const ASSETS = ['checkin.html', 'icon.png', 'manifest.webmanifest'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return; // POST（如 /api/data）不缓存，直接放行
  event.respondWith(
    fetch(req)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('checkin.html')))
  );
});
