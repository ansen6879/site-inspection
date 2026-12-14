// 離線開通碼的儲存與判斷：裝置碼、已存的開通碼、各範圍是否開通。
// 規格：docs\規劃書_離線開通碼.md §3、§5。驗證用 license.js（SC.LIC.verify），公鑰由 license-key.js 提供（SC.LIC_KEYS）。
// 本檔不碰畫面；儲存（localStorage）、亂數、Web Crypto、日期都由呼叫端傳入，Node 測試可直接使用。
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  var APP = 1; // 軟體代碼：現場查驗小幫手（管理工具 apps.json）
  var DEVICE_KEY = 'sis:device', LICENSE_KEY = 'sis:license';
  var MAX_SAVED = 20; // 已存開通碼的上限，避免 localStorage 被塞滿
  // 範圍位元與名稱（與管理工具 apps.json 相同）；功能以「功能 ID」對應（§3），表上沒有的計算工具一律需開通
  var SCOPES = [
    { bit: 1, name: '機電', ids: ['calcCurrent', 'calcWire', 'calcFireWiring', 'calcFireWater', 'calcPipe', 'calcTank', 'calcDuct', 'calcCooling'] },
    { bit: 2, name: '土建', ids: ['calcConcrete', 'calcRebar', 'calcTile', 'calcMortar', 'calcPaint', 'calcFloor', 'coef'] },
    { bit: 4, name: '共同', ids: ['calcArea'] }
  ];
  var ALL = 7;

  function hex(b) { return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function bytesOf(h) {
    if (typeof h !== 'string' || !/^[0-9a-f]{20}$/.test(h)) return null;
    var b = new Uint8Array(10), any = 0;
    for (var i = 0; i < 10; i++) { b[i] = parseInt(h.substr(i * 2, 2), 16); any |= b[i]; }
    return any ? b : null; // 全為 0 不是有效的裝置碼
  }
  function read(store, key) { try { return store.getItem(key); } catch (e) { return null; } }

  // 裝置碼：沒有（或內容不對）就產生，寫入後重新讀取，以讀到的值為準。
  // 回傳 { ok, device（Uint8Array）, request（申請碼）}；寫不進去時 { ok: false, reason: 'storage' }
  function device(store, random) {
    var b = bytesOf(read(store, DEVICE_KEY));
    if (!b) {
      var n = new Uint8Array(10);
      for (var t = 0; t < 5; t++) { random(n); if (n.some(function (x) { return x !== 0; })) break; }
      try { store.setItem(DEVICE_KEY, hex(n)); } catch (e) { return { ok: false, reason: 'storage' }; }
      b = bytesOf(read(store, DEVICE_KEY)); // 另一個分頁可能同時寫入：以讀到的為準
      if (!b) return { ok: false, reason: 'storage' };
    }
    return { ok: true, device: b, request: SC.LIC.requestCode(APP, b) };
  }
  // 只讀不產生（判斷開通狀態時用：還沒申請過就不會有開通碼）
  function savedDevice(store) { return bytesOf(read(store, DEVICE_KEY)); }

  // 已存的開通碼（整理過的標準寫法）。內容損壞時回傳空清單，但不覆寫，等下次成功輸入時才寫
  function raw(store) {
    var s = read(store, LICENSE_KEY), v;
    try { v = s ? JSON.parse(s) : []; } catch (e) { return []; }
    return Array.isArray(v) ? v : [];
  }
  function okText(x) { return typeof x === 'string' && x.length < 400; }
  function saved(store) {
    return raw(store).filter(okText).slice(0, MAX_SAVED);
  }
  // 存不下來的開通碼：只記在這次開啟期間（記憶體），重新開啟後要重新輸入
  var pending = [];
  function current(store) {
    var list = saved(store);
    pending.forEach(function (t) { if (list.indexOf(t) < 0) list.push(t); });
    return list;
  }
  function write(store, list) {
    var s = JSON.stringify(list);
    try { store.setItem(LICENSE_KEY, s); } catch (e) { return false; }
    return read(store, LICENSE_KEY) === s; // 寫入後讀回確認
  }
  // 開通碼的標準寫法：解碼後重新編碼（去掉空白、換行，小寫與易混字改成標準字元）
  function canonical(text) { var b = SC.LIC.decode(text, 83); return b ? SC.LIC.encode(b) : null; }

  // 驗證參數。env：{ store, subtle, keys, revoked, today }
  function options(env, dev) {
    return { subtle: env.subtle, keys: env.keys, revoked: env.revoked, app: APP, device: dev, scopeMask: ALL, today: env.today, timeoutMs: env.timeoutMs };
  }

  // 依已存的開通碼判斷各範圍。回傳 Promise：
  // { mask（已開通的範圍位元）, scopes: { 位元: { serial, expiry } }（同一範圍以到期最晚的為準）, items: [{ text, r }], failed（有驗證不了的：逾時或不支援） }
  function evaluate(env) {
    var dev = savedDevice(env.store), list = current(env.store);
    var dh = dev ? hex(dev) : ''; // 回傳實際驗證用的裝置碼與清單，呼叫端提交前核對是否已變
    if (!dev || !list.length) return Promise.resolve({ mask: 0, scopes: {}, items: [], failed: false, dev: dh, list: list });
    return Promise.all(list.map(function (text) { return SC.LIC.verify(text, options(env, dev)); })).then(function (rs) {
      var out = { mask: 0, scopes: {}, items: [], failed: false, dev: dh, list: list };
      rs.forEach(function (r, i) {
        out.items.push({ text: list[i], r: r });
        if (r.reason === 'timeout' || r.reason === 'unsupported') out.failed = true;
        if (!r.ok) return;
        out.mask |= r.info.scope;
        SCOPES.forEach(function (s) {
          if (!(r.info.scope & s.bit)) return;
          var cur = out.scopes[s.bit];
          if (!cur || later(r.info.expiry, cur.expiry)) out.scopes[s.bit] = { serial: r.info.serial, expiry: r.info.expiry };
        });
      });
      return out;
    });
  }
  function later(a, b) { return a !== b && (a === 0 || (b !== 0 && a > b)); } // 0 是永久

  // 輸入開通碼。回傳 Promise：{ ok, reason, info, saved }
  // reason 除 verify 的原因外：nodevice（還沒有申請碼）、duplicate（同一組已輸入過）、full（已存滿，不自動刪掉舊的）
  // ok 而 saved 為 false：驗證通過但存不下來（這次可用）
  function add(env, text) {
    var dev = savedDevice(env.store);
    if (!dev) return Promise.resolve({ ok: false, reason: 'nodevice', info: null, saved: false });
    return SC.LIC.verify(text, options(env, dev)).then(function (r) {
      if (!r.ok) return { ok: false, reason: r.reason, info: r.info, saved: false };
      var now = savedDevice(env.store); // 驗證期間另一分頁換了裝置碼：不寫入、不當真
      if (!now || hex(now) !== hex(dev)) return { ok: false, reason: 'devchanged', info: r.info, saved: false };
      var code = canonical(text);
      if (current(env.store).indexOf(code) >= 0) return { ok: false, reason: 'duplicate', info: r.info, saved: saved(env.store).indexOf(code) >= 0 };
      // 以完整清單處理（不因顯示上限截掉第 21 筆以後的碼，例如其他版本留下的）
      var list = raw(env.store);
      // 同一組（前 19 個位元組相同）但已存的那份不同：已存的已損壞（新碼剛驗證通過），以新碼取代
      var same = list.filter(function (t) { var b = typeof t === 'string' ? SC.LIC.decode(t, 83) : null; return !!b && hex(b.subarray(0, 19)) === r.info.id; });
      if (same.length) { // 在原位置取代（留在前 20 筆內才會被驗證），其餘同組的移除
        var at = list.indexOf(same[0]);
        // 舊的在第 21 筆以後（不會被驗證、也不在畫面上）：原位取代後新碼仍用不到，改請使用者先移除其他的
        if (list.slice(0, at).filter(okText).length >= MAX_SAVED) return { ok: false, reason: 'full', info: r.info, saved: false };
        list = list.map(function (t, i) { return i === at ? code : t; }).filter(function (t, i) { return i === at || same.indexOf(t) < 0; });
      } else {
        // 容量只算看得到、可移除的項目（非字串或超長的不佔名額，使用者也無從移除）
        if (list.filter(okText).length >= MAX_SAVED) return { ok: false, reason: 'full', info: r.info, saved: false }; // 舊的可能仍有效，由使用者自己移除
        list.push(code);
      }
      var ok = write(env.store, list);
      if (!ok && pending.indexOf(code) < 0) pending.push(code);
      if (ok) pending = pending.filter(function (t) { return t !== code; });
      return { ok: true, reason: '', info: r.info, saved: ok, code: code, dev: hex(dev) };
    });
  }
  // 移除一組已存的開通碼（傳入 saved() 裡的寫法）。回傳是否寫入成功
  function remove(store, text) {
    pending = pending.filter(function (t) { return t !== text; });
    var list = raw(store), k = list.indexOf(text); // 完整清單：不因顯示上限而刪掉其他項目
    if (k < 0) return true;
    list.splice(k, 1);
    return write(store, list);
  }
  function resetPending() { pending = []; } // 測試用：模擬重新開啟

  // 功能是否在已開通的範圍內：表上找不到的一律不允許
  function scopeOf(id) { for (var i = 0; i < SCOPES.length; i++) if (SCOPES[i].ids.indexOf(id) >= 0) return SCOPES[i].bit; return 0; }
  function allowed(id, mask) { var b = scopeOf(id); return b !== 0 && (mask & b) !== 0; }

  // ---------- L3b：畫面用的判斷（§4） ----------
  // 某一天仍有效的範圍：evaluate 的 scopes（各範圍到期最晚的一組）依今天重新換算；到期日當天仍可用
  // 簽章已在 evaluate 驗過，這裡只看日期，計算、複製等每次操作前可同步呼叫
  function maskAt(scopes, today) {
    var m = 0;
    SCOPES.forEach(function (s) { var x = scopes && scopes[s.bit]; if (x && SC.LIC.inDate(x.expiry, today)) m |= s.bit; });
    return m;
  }
  // 需開通的模組：計算工具（小組 calc- 開頭）；查驗判定與洩水坡度不鎖
  function gated(m) { return !!m && typeof m.group === 'string' && m.group.indexOf('calc-') === 0; }
  // 模組能否開啟（以解析出的模組判斷，不比對網址）；沒有這個模組時不允許
  function canOpen(m, mask) { return !!m && (!gated(m) || allowed(m.id, mask)); }
  // 複製結果、分享：計算工具與該工具相同；查驗判定任一範圍開通即可（§3、§10 第 2 項）
  function canShare(m, mask) { return !!m && (gated(m) ? allowed(m.id, mask) : (mask & ALL) !== 0); }
  // 依 evaluate 的 items 算各範圍。逾時或暫時不支援而驗證不了的碼，若這次開啟已驗證通過過（known：開通碼 → info），沿用先前結果；
  // 已移除的碼不在清單上，不會被沿用。回傳 { scopes, known（這次可信的碼，供下次使用）}。到期仍由 maskAt 依日期判斷
  // dev：目前的裝置碼（hex）。known 綁定驗證當時的裝置碼，裝置碼不同就一律不沿用（驗證逾時時還沒跑到裝置比對）
  function scopesFrom(items, known, dev) {
    var scopes = {}, next = {}, k = known && known.dev === dev && known.map ? known.map : {};
    (items || []).forEach(function (it) {
      var r = it && it.r, info = null;
      if (r && r.ok) info = r.info;
      else if (r && (r.reason === 'timeout' || r.reason === 'unsupported') && Object.prototype.hasOwnProperty.call(k, it.text)) info = k[it.text];
      if (!info) return;
      next[it.text] = info;
      SCOPES.forEach(function (s) {
        if (!(info.scope & s.bit)) return;
        var cur = scopes[s.bit];
        if (!cur || later(info.expiry, cur.expiry)) scopes[s.bit] = { serial: info.serial, expiry: info.expiry };
      });
    });
    return { scopes: scopes, known: { dev: dev, map: next } };
  }
  // 清單變更（移除、其他分頁改動）時立即重算：只保留仍在目前清單上、這次開啟驗證通過過的碼，不等重新驗證
  function prune(known, texts, dev) {
    return scopesFrom((texts || []).map(function (t) { return { text: t, r: { ok: false, reason: 'timeout', info: null } }; }), known, dev);
  }
  // 剛輸入並驗證通過的碼加入這次可信的結果（裝置碼不同時，舊的一律作廢）
  function trust(known, dev, text, info) {
    var map = {}, k = known && known.dev === dev && known.map ? known.map : {};
    Object.keys(k).forEach(function (t) { map[t] = k[t]; });
    map[text] = info;
    return { dev: dev, map: map };
  }
  // 取出驗證用的公鑰與停用清單（由 license-key.js 設定）。
  // 只接受不可改寫、不可重新定義、每一層都凍結且只有規定欄位的資料；其他狀態當成沒有公鑰（所有碼判為 unknown）。
  // 公鑰正常但停用清單損壞時，停用清單傳 null，驗證判為 unsupported（不放行）。
  function pickKeys(sc) {
    // 只讀屬性描述，不執行 getter；自有屬性（含 Symbol）須剛好是規定的資料欄位，且物件已凍結
    function own(o, names) {
      if (!o || typeof o !== 'object' || !Object.isFrozen(o)) return null;
      var keys = Reflect.ownKeys(o), out = {};
      if (keys.length !== names.length) return null;
      for (var i = 0; i < names.length; i++) {
        var d = Object.getOwnPropertyDescriptor(o, names[i]);
        if (!d || !('value' in d)) return null;
        out[names[i]] = d.value;
      }
      return out;
    }
    // 逐一檢查並建立新的普通陣列與物件交給驗證器（不沿用原物件，避免自訂原型等影響驗證）
    function list(a, pick) {
      if (!Array.isArray(a) || !Object.isFrozen(a)) return null;
      var n = Object.getOwnPropertyDescriptor(a, 'length').value, names = ['length'], out = [], i;
      if (n > 255 || Reflect.ownKeys(a).length !== n + 1) return null; // 稀疏或過長的陣列先擋下，不逐一建立索引
      for (i = 0; i < n; i++) names.push(String(i));
      var o = own(a, names);
      if (!o) return null;
      for (i = 0; i < n; i++) { var e = pick(o[String(i)]); if (!e) return null; out.push(e); }
      return Object.freeze(out);
    }
    function id(n) { return typeof n === 'number' && n % 1 === 0 && n >= 1 && n <= 255; }
    // 32 位元組的座標：43 個 base64url 字元，最後一個字元多出的 2 個位元須為 0（標準編碼）
    function b64(t) { return typeof t === 'string' && /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(t); }
    var none = { keys: [], revoked: [] }, d = sc ? Object.getOwnPropertyDescriptor(sc, 'LIC_KEYS') : null;
    if (!d || !('value' in d) || d.writable || d.configurable) return none;
    var k = own(d.value, ['keys', 'revoked']);
    if (!k) return none;
    var keys = list(k.keys, function (e) {
      var o = own(e, ['app', 'kid', 'jwk']), j = o && own(o.jwk, ['kty', 'crv', 'x', 'y']);
      if (!j || !id(o.app) || !id(o.kid) || j.kty !== 'EC' || j.crv !== 'P-256' || !b64(j.x) || !b64(j.y)) return null;
      return Object.freeze({ app: o.app, kid: o.kid, jwk: Object.freeze({ kty: 'EC', crv: 'P-256', x: j.x, y: j.y }) });
    });
    if (!keys) return none;
    var revoked = list(k.revoked, function (e) { var o = own(e, ['app', 'kid']); return o && id(o.app) && id(o.kid) ? Object.freeze({ app: o.app, kid: o.kid }) : null; });
    return { keys: keys, revoked: revoked };
  }
  function deviceHex(store) { var b = savedDevice(store); return b ? hex(b) : ''; }
  // 距離下一個台灣午夜（UTC+8）的毫秒數，供跨日時重新判斷
  function msToMidnight(now) {
    var DAY = 86400000, t = now.getTime() + 8 * 3600000;
    return isFinite(t) ? DAY - (((t % DAY) + DAY) % DAY) : DAY;
  }

  SC.LICS = {
    APP: APP, SCOPES: SCOPES, ALL: ALL, DEVICE_KEY: DEVICE_KEY, LICENSE_KEY: LICENSE_KEY, MAX_SAVED: MAX_SAVED,
    device: device, savedDevice: savedDevice, saved: saved, canonical: canonical,
    evaluate: evaluate, add: add, remove: remove, scopeOf: scopeOf, allowed: allowed, resetPending: resetPending,
    maskAt: maskAt, gated: gated, canOpen: canOpen, canShare: canShare, scopesFrom: scopesFrom, prune: prune, trust: trust, current: current, deviceHex: deviceHex, msToMidnight: msToMidnight, pickKeys: pickKeys
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = SC.LICS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
