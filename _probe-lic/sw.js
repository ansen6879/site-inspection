// 測試頁專用離線快取；名稱不以 sis- 開頭，不與正式軟體互相影響
var C = 'licprobe-1', F = ['./', 'index.html', 'codes.js', 'manifest.webmanifest'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(F); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  // 用 caches.match：清除後不會又建立空的快取
  e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: C }).then(function (r) { return r || fetch(e.request); }));
});
