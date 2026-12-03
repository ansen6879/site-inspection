/* 離線快取：整組檔案綁同一個 BUILD，一次快取、一次切換，避免新舊檔案混用。
 * - 安裝：逐一下載 FILES，並以 HASHES 核對每個檔案的 SHA-256（文字檔換行統一為 LF）；任一不符或失敗即安裝失敗，繼續用舊版。
 *   （防止網站部署中途或 CDN 快取讓不同檔案來自不同版本）
 * - 使用：應用程式首頁與檔案一律從同一組快取讀取（離線也能開）；快取沒有的才上網。
 * - 更新：檔案內容改變 → 執行 `node tools/stamp_build.js` 更新 BUILD 與 HASHES → 瀏覽器偵測 sw.js 改變後安裝新版，
 *   啟用時只刪除本安裝範圍（scope）的舊快取，頁面收到 controllerchange 後重新載入一次（ui.js）。
 * BUILD、HASHES 與檔案內容不符時 tests/sw.test.js 會失敗。版本號仍只在使用者說「進版」時調整（version.js）。
 */
importScripts('version.js');
var BUILD = 'ad2870b1f527';
var HASHES = {
  'index.html': '1165790c94244f6ebdfd140190aaedff9dc04b7a040b155549286d7da64368a1',
  'version.js': '2550cbee77941dbcbc5eae4ee801f3c9f6734a4abdb05f6fb7f73ac41e9a191b',
  'manifest.webmanifest': '03abf154cf68109c211c9b2e14de9faef971c8d954cf5af7e815bb9bb1f0fa31',
  'css/app.css': '12313baa6962efc8096654e41a9adb6aba5b7871e8d52d6b8cfbe5074b88143b',
  'js/data.js': 'b56e8d4421265f4efde42ae5575c3ad3d9ca6a8538a1ffe752401d29b5a10288',
  'js/data-mep.js': 'fb900c87778556785a2befa36bdaab405afcf2ea5c4e29b0ad2494f138d77384',
  'js/engine.js': '9df9d7f8a7334ef3bb842d7c800a3254801bbcf79bd17b733ac7ad4aada1d479',
  'js/engine-mep.js': '426b88a238433c4d97ba9e22d818043409f09e40e69fea584dc3b23d250f34cb',
  'js/svg.js': 'a68fbf6f4ebf155d2cb7031a9fbdefba3099f4ace9e50369a56eb47724b6d79f',
  'js/svg-mep.js': 'd62151ad853d3d673341b6904f4ea853ca0089d7b4b42f50aae639c05edb06e0',
  'js/modules.js': 'ce6c15c87010f045be8eeac368bd8f4fcb27369d63ef790fbcec70f6dba33731',
  'js/ui.js': 'dbe1f8671b0bd27ae721fdef6a198c6eaf9078b2e91a0eef0e55d4ccc4ad5baf',
  'icons/brand/at-flat-light-64.png': '2a47aec7bb05a38b9cc2b8526201c62588a5d516f74fdfc0bd373cf4dfead042',
  'icons/brand/at-flat-dark-64.png': '42e199874c67a5273df153fde94fbe8d265fa5a8f70cc75e99f0a7001bfc0ad0',
  'icons/brand/at-metal-darktile-64.png': '499fa74d4e777a2ddf3f5684cae12335baca26e79669e50edda2355963a04e88',
  'icons/brand/lockup-flat-light-600.png': '013c09481c7ea3f45d9a7cea7f73f385c562aebc7d31619564ab5def87499fd3',
  'icons/brand/lockup-flat-dark-600.png': '486a060377972dd4fe14507c6586e74f6f0d985a5ca97a64e22a881b3b673c84',
  'icons/icon.svg': '3e240325f0360d7e25ff4eae3764ddf98d3268d541f164c435f9195b870670de',
  'icons/icon-192.png': '5fd59fdd742c87cbd1cfd1eba3b064a07121cf8b7c93a93dd6eb7a78b343323c',
  'icons/icon-512.png': '0404e3e070cef185afc207aa5770195d03e44359ca0d6c3dc8cb75e707f7a80f',
  'icons/apple-touch-icon.png': '9f885c4acf7c9ec14a0b6291583b69d87711c608e859dee36b98062378eb5841'
};
var FILES = [
  './', 'index.html', 'version.js', 'manifest.webmanifest', 'css/app.css',
  'js/data.js', 'js/data-mep.js', 'js/engine.js', 'js/engine-mep.js', 'js/svg.js', 'js/svg-mep.js', 'js/modules.js', 'js/ui.js',
  'icons/brand/at-flat-light-64.png', 'icons/brand/at-flat-dark-64.png', 'icons/brand/at-metal-darktile-64.png',
  'icons/brand/lockup-flat-light-600.png', 'icons/brand/lockup-flat-dark-600.png',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];
var SCOPE = self.registration.scope;
var PREFIX = 'sis-' + SCOPE + '|';
var CACHE = PREFIX + self.SC_VERSION + '-' + BUILD;

function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function digest(name, buf) {
  var data = buf;
  if (!/\.png$/i.test(name)) data = new TextEncoder().encode(new TextDecoder('utf-8').decode(buf).replace(/\r\n/g, '\n'));
  return crypto.subtle.digest('SHA-256', data).then(hex);
}
// 安裝：先下載到暫存快取並逐檔核對，全部通過才寫入正式快取；失敗只刪除暫存，不影響目前使用中的快取。
// 同一 BUILD 的快取修復時若寫入中途失敗，正式快取內只會有同一 BUILD、已核對的正確內容，缺的檔案執行時由 appFile 再核對補回。
function download(c) {
  var names = FILES.filter(function (f) { return f !== './'; });
  return Promise.all(names.map(function (f) {
    return fetch(new Request(f, { cache: 'reload' })).then(function (res) {
      if (!res.ok) throw new Error(f + ' HTTP ' + res.status);
      return res.clone().arrayBuffer().then(function (buf) { return digest(f, buf); }).then(function (h) {
        if (h !== HASHES[f]) throw new Error(f + ' 內容與 BUILD ' + BUILD + ' 不符');
        return [f, res];
      });
    });
  })).then(function (pairs) {
    // 全部核對通過才寫入暫存；首頁同時存為 './'
    return Promise.all(pairs.map(function (p) {
      var w = [c.put(p[0], p[1].clone())];
      if (p[0] === 'index.html') w.push(c.put('./', p[1].clone()));
      return Promise.all(w);
    }));
  });
}
function copyAll(from, to) {
  return from.keys().then(function (rs) {
    return Promise.all(rs.map(function (r) { return from.match(r).then(function (res) { return to.put(r, res); }); }));
  });
}
// 既有快取是否為完整且內容正確的同一組（鍵名齊全、每檔雜湊相符）
function cacheComplete(c) {
  return Promise.all(FILES.map(function (f) {
    var name = f === './' ? 'index.html' : f;
    return c.match(f).then(function (res) {
      if (!res) return false;
      return res.arrayBuffer().then(function (buf) { return digest(name, buf); }).then(function (h) { return h === HASHES[name]; });
    });
  })).then(function (oks) { return oks.every(Boolean); });
}
self.addEventListener('install', function (e) {
  var TMP = CACHE + '#install-' + Date.now();
  e.waitUntil(caches.open(CACHE).then(function (cur) {
    return cacheComplete(cur).then(function (ok) {
      if (ok) return; // 同一 BUILD 已完整且核對無誤（例如 sw.js 只有換行位元組不同）
      return caches.open(TMP).then(function (tmp) {
        return download(tmp).then(function () { return copyAll(tmp, cur); });
      }).then(function () { return caches.delete(TMP); }, function (err) {
        return caches.delete(TMP).then(function () { throw err; });
      });
    });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) {
      // 只清本範圍的舊版與殘留暫存，以及舊版程式留下、名稱不含範圍的 sis- 快取
      return (k.indexOf(PREFIX) === 0 && k !== CACHE) || (k.indexOf('sis-') === 0 && k.indexOf('|') < 0);
    }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// 應用程式檔案（FILES）快取中缺檔時：上網取得並以 HASHES 核對，相符才使用並補進快取，不符則回 504，避免混入其他版本
function appFile(name, req) {
  return caches.open(CACHE).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      // 網路錯誤、HTTP 錯誤、雜湊不符一律回 504，不把未經核對的回應交給頁面
      var fail = function () { return new Response('版本不一致或無法取得，請稍後重新開啟', { status: 504, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); };
      return fetch(new Request(name, { cache: 'reload' })).then(function (res) {
        if (!res.ok) return fail();
        return res.clone().arrayBuffer().then(function (buf) { return digest(name, buf); }).then(function (h) {
          if (h !== HASHES[name]) return fail();
          // 已核對的回應：寫入快取失敗不影響本次使用
          return c.put(name, res.clone()).then(function () { return res; }, function () { return res; });
        });
      }).catch(fail); // 標頭後斷線、讀取或雜湊失敗也回 504
    });
  });
}
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  var scopePath = new URL(SCOPE).pathname;
  if (url.pathname.indexOf(scopePath) !== 0) return;
  var rel = url.pathname.slice(scopePath.length);
  if (e.request.mode === 'navigate') {
    // 只有應用程式首頁（範圍根目錄、index.html）回快取首頁；其他路徑照常上網
    if (rel !== '' && rel !== 'index.html') return;
    e.respondWith(appFile('index.html', 'index.html'));
    return;
  }
  if (rel === '' ? false : HASHES.hasOwnProperty(rel)) { e.respondWith(appFile(rel, e.request)); return; }
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); });
  }));
});
