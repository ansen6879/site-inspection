/* 離線快取：整組檔案綁同一個 BUILD，一次快取、一次切換，避免新舊檔案混用。
 * - 安裝：逐一下載 FILES，並以 HASHES 核對每個檔案的 SHA-256（文字檔換行統一為 LF）；任一不符或失敗即安裝失敗，繼續用舊版。
 *   （防止網站部署中途或 CDN 快取讓不同檔案來自不同版本）
 * - 使用：應用程式首頁與檔案一律從同一組快取讀取（離線也能開）；快取沒有的才上網。
 * - 更新：檔案內容改變 → 執行 `node tools/stamp_build.js` 更新 BUILD 與 HASHES → 瀏覽器偵測 sw.js 改變後安裝新版，
 *   啟用時只刪除本安裝範圍（scope）的舊快取，頁面收到 controllerchange 後重新載入一次（ui.js）。
 * BUILD、HASHES 與檔案內容不符時 tests/sw.test.js 會失敗。版本號仍只在使用者說「進版」時調整（version.js）。
 */
importScripts('version.js');
var BUILD = 'd4739f4738af';
var HASHES = {
  'index.html': 'c6154c4cbc00d4dc5487ca351fe783a04bd521454bfbd2d76ae6f4d5bfc268de',
  'version.js': '3c8a2b0eaaa5d5a120fe40ca7b2a190119f13d01e7ad11c495dc6f5a9ef934a4',
  'manifest.webmanifest': '03abf154cf68109c211c9b2e14de9faef971c8d954cf5af7e815bb9bb1f0fa31',
  'css/app.css': '2212cb05e0fa6285969d22b986fda66a5ea2d3e46dff7742e022b3f77995244f',
  'js/data.js': 'b56e8d4421265f4efde42ae5575c3ad3d9ca6a8538a1ffe752401d29b5a10288',
  'js/data-mep.js': '078785f26c7610c314efa600253c230da7c2cd11fd89075b8b479307a9902be9',
  'js/engine.js': '1d4bdf01159d26ce04cbb754350cd11d7729b9a2b41277d72cde87ee13509730',
  'js/engine-mep.js': 'e33644fd0741c5a90f93d950584d45071c3ab07f962ca99bfb5dff638fe52ccf',
  'js/svg.js': '446a1d1531d4db4e40d119308bec1d6dc99bfc6abe4326430b7931d9b527b498',
  'js/svg-mep.js': '3db96724704e3348c9f9df964071f164b5a628dc62d86b6e296d6b4a2b2d48ac',
  'js/calc.js': '91344af6d7c571dcad5b1c27fbda81ae87289f063c26a151c29930e56233bad6',
  'js/calc-mep.js': 'd773c7aa98c9820d45f782aa34e92aaa125d11b6d40266c188a7c0bdd64b574f',
  'js/calc-civil.js': 'd386e4f7305161e3341c20450ad51cddd89c218d892fdfaf667f310550acb819',
  'js/calc-mat.js': 'ff8838330aa2100c4988af7a57ccca5235aa3c63b95780d7a371b61c96c5e6a7',
  'js/calc-flow.js': '7a47eeaea42e63f0b50146e2d11ff385a80c164fd2efdbfc78295adf2a8cf4c3',
  'js/coef.js': 'c3d20b76feec7591f4a0d0ab59a925557430d5638e78b0b2a4ea5ff5ee4ccb9b',
  'js/modules.js': '5349aee6dc1d3408ca689ff9f68a5fcd0f95ecdd60ddd36ad4ea48776b034fe2',
  'js/share.js': 'b09a7c1671e9b05336704adf4d57513d24cf29cd475ba482edf17ac2b2948370',
  'js/release-info.js': 'a9a04ff2d78d641661276b6e81e20e58fdaa297bb247240ce1d4021a1d38cf3b',
  'js/license-key.js': '92f261798849a059adbd84eafe01d5445ceebffe3fd18635792c5384da6fca9e',
  'js/license.js': '5005b45351c1b4d595e17cf5ca6b7edefa0c383d645f2692dfd5e5273009acab',
  'js/license-store.js': '8109dcd180c55485ffcd63fe6747bfe6612f517d325c654c223de8426cac0ac8',
  'js/ui.js': '09a24a68fbf24768ad0edaba31b1255a70e7286f94140fd64afa8f2613eaf7d8',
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
  'js/data.js', 'js/data-mep.js', 'js/engine.js', 'js/engine-mep.js', 'js/svg.js', 'js/svg-mep.js', 'js/calc.js', 'js/calc-mep.js', 'js/calc-civil.js', 'js/calc-mat.js', 'js/calc-flow.js', 'js/coef.js', 'js/modules.js', 'js/share.js', 'js/release-info.js', 'js/license-key.js', 'js/license.js', 'js/license-store.js', 'js/ui.js',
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
// 抓取一個應用程式檔案：不跟隨重新導向；只接受同源、HTTP 200 的一般回應（v1.0.5 資安審查）
// 每個檔案最多等 FETCH_MS，逾時即失敗（安裝失敗就繼續用目前版本；v1.0.5 複審 1）
var FETCH_MS = 30000;
function getFile(name) {
  var ac = typeof AbortController === 'function' && typeof setTimeout === 'function' ? new AbortController() : null;
  var t = ac ? setTimeout(function () { ac.abort(); }, FETCH_MS) : null;
  var init = { cache: 'reload', redirect: 'error' };
  if (ac) init.signal = ac.signal;
  return fetch(new Request(name, init)).then(function (res) {
    if (res.status !== 200 || res.redirected || res.type === 'opaque' || res.type === 'opaqueredirect' || (res.url && new URL(res.url).origin !== location.origin)) throw new Error(name + ' HTTP ' + res.status);
    return res.arrayBuffer(); // 內容讀完才算取得（逾時涵蓋讀取本文）
  }).then(function (buf) { if (t) clearTimeout(t); return buf; }, function (err) { if (t) clearTimeout(t); throw err; });
}
// 交給頁面的回應一律以核對過的內容重建，狀態與標頭由本程式指定（不沿用快取或網路回應的標頭；v1.0.5 複審 1）
var TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', webmanifest: 'application/manifest+json; charset=utf-8', png: 'image/png', svg: 'image/svg+xml; charset=utf-8' };
function fileRes(name, buf) {
  var ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return new Response(buf, { status: 200, headers: { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' } });
}
// 安裝：先下載到暫存快取並逐檔核對，全部通過才寫入正式快取；失敗只刪除暫存，不影響目前使用中的快取。
// 同一 BUILD 的快取修復時若寫入中途失敗，正式快取內只會有同一 BUILD、已核對的正確內容，缺的檔案執行時由 appFile 再核對補回。
function download(c) {
  var names = FILES.filter(function (f) { return f !== './'; });
  return Promise.all(names.map(function (f) {
    return getFile(f).then(function (buf) {
      return digest(f, buf).then(function (h) {
        if (h !== HASHES[f]) throw new Error(f + ' 內容與 BUILD ' + BUILD + ' 不符');
        return [f, buf];
      });
    });
  })).then(function (pairs) {
    // 全部核對通過才寫入暫存；首頁同時存為 './'
    return Promise.all(pairs.map(function (p) {
      var w = [c.put(p[0], fileRes(p[0], p[1]))];
      if (p[0] === 'index.html') w.push(c.put('./', fileRes(p[0], p[1])));
      return Promise.all(w);
    }));
  });
}
function copyAll(from, to) {
  return from.keys().then(function (rs) {
    return Promise.all(rs.map(function (r) { return from.match(r).then(function (res) { return to.put(r, res); }); }));
  });
}
// 快取條目是否可用：狀態 200 且內容雜湊相符。安裝判斷（cacheComplete）與執行時取用（appFile）共用（v1.0.5 複審 2）
// 回傳 Promise<ArrayBuffer|null>：可用時為內容，否則 null
function entryBuf(name, res) {
  if (!res || res.status !== 200) return Promise.resolve(null);
  return res.arrayBuffer().then(function (buf) {
    return digest(name, buf).then(function (h) { return h === HASHES[name] ? buf : null; });
  });
}
// 既有快取是否為完整且可用的同一組（鍵名齊全、每檔都通過 entryBuf）；讀取失敗視為不完整
function cacheComplete(c) {
  return Promise.all(FILES.map(function (f) {
    var name = f === './' ? 'index.html' : f;
    return c.match(f).then(function (res) { return entryBuf(name, res); }).then(function (buf) { return !!buf; }, function () { return false; });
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
// 應用程式檔案（FILES）：快取命中也以 HASHES 核對（同網域其他頁面可改寫快取；v1.0.5），不符就刪除後改上網取得；
// 上網取得的同樣核對，相符才使用並補進快取，不符則回 504，避免混入其他版本。
// 交給頁面的一律是以核對過的內容重建的回應（fileRes）；開啟或讀取快取失敗時改走網路，同樣核對（v1.0.5 複審 1）
function appFile(name, req) {
  var c = null;
  return caches.open(CACHE).then(function (cc) {
    c = cc;
    return c.match(name).then(function (hit) { // 快取鍵就是標準檔名：精確比對，不用 ignoreSearch（v1.0.5 審查）
      if (!hit) return null;
      return entryBuf(name, hit).then(function (buf) {
        if (buf) return fileRes(name, buf);
        return c.delete(name).then(function () { return null; }, function () { return null; });
      });
    });
  }).then(null, function () { return null; }).then(function (ok) {
    if (ok) return ok;
    // 網路錯誤、HTTP 錯誤、重新導向、逾時、雜湊不符一律回 504，不把未經核對的回應交給頁面
    var fail = function () { return new Response('版本不一致或無法取得，請稍後重新開啟', { status: 504, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); };
    return getFile(name).then(function (buf) {
      return digest(name, buf).then(function (h) {
        if (h !== HASHES[name]) return fail();
        // 已核對的內容：寫入快取失敗不影響本次使用
        if (!c) return fileRes(name, buf);
        return c.put(name, fileRes(name, buf)).then(function () { return fileRes(name, buf); }, function () { return fileRes(name, buf); });
      });
    }).catch(fail); // 標頭後斷線、讀取或雜湊失敗也回 504
  });
}
// 頁面詢問執行中這組程式的 BUILD（版次標示「發佈版」核對用，js/release-info.js）
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'sis:build' && e.ports && e.ports[0]) e.ports[0].postMessage({ build: BUILD, version: self.SC_VERSION, scope: SCOPE });
});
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
  var key = rel === '' ? 'index.html' : rel;
  if (Object.prototype.hasOwnProperty.call(HASHES, key)) { e.respondWith(appFile(key, rel === '' ? 'index.html' : e.request)); return; }
  // 清單外的路徑：不攔截、不從快取回應，照瀏覽器一般方式處理（v1.0.5）
});
