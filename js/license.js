// 離線開通碼：申請碼產生、開通碼解讀與簽章驗證（格式 v1）。
// 規格：license-manager-studio\docs\規劃書.md §4；驗證順序：docs\規劃書_離線開通碼.md §5.2。
// 本檔不碰畫面與儲存；公鑰、裝置碼、日期都由呼叫端傳入。
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  var VERSION = 1, DEVICE_LEN = 10, PAYLOAD_LEN = 19, CODE_LEN = 83, TIMEOUT_MS = 3000;
  var ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  // 輸入時忽略的字元：明確列出，與管理工具相同（不用 \s，兩種語言的定義不同）
  var IGNORED = ' \t\r\n-' + String.fromCharCode(0xA0, 0x3000, 0x200B, 0xFEFF);
  var VALUE = Object.create(null);
  ALPHABET.split('').forEach(function (c, i) { VALUE[c] = i; VALUE[c.toLowerCase()] = i; });
  VALUE.I = VALUE.i = VALUE.L = VALUE.l = 1; VALUE.O = VALUE.o = 0;
  var DAY_MS = 86400000, DAY0 = Date.UTC(2026, 0, 1) / DAY_MS - 1; // 2026-01-01 為第 1 天

  function crc16(b) { // CRC-16/CCITT-FALSE
    var r = 0xFFFF;
    for (var i = 0; i < b.length; i++) {
      r ^= b[i] << 8;
      for (var k = 0; k < 8; k++) r = (r & 0x8000 ? (r << 1) ^ 0x1021 : r << 1) & 0xFFFF;
    }
    return r;
  }
  function encode(b) {
    var o = '', v = 0, n = 0;
    for (var i = 0; i < b.length; i++) {
      v = (v << 8) | b[i]; n += 8;
      while (n >= 5) { n -= 5; o += ALPHABET[(v >>> n) & 31]; v &= (1 << n) - 1; }
    }
    if (n) o += ALPHABET[(v << (5 - n)) & 31];
    return o.match(/.{1,5}/g).join('-');
  }
  // 解成剛好 len 位元組；字元、長度或尾端補位不對回傳 null
  function decode(text, len) {
    var max = Math.ceil(len * 8 / 5), out = new Uint8Array(len), p = 0, v = 0, n = 0, count = 0;
    text = String(text);
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (IGNORED.indexOf(ch) >= 0) continue;
      if (VALUE[ch] === undefined || ++count > max) return null;
      v = (v << 5) | VALUE[ch]; n += 5;
      if (n >= 8) { n -= 8; out[p++] = v >>> n; v &= (1 << n) - 1; }
    }
    return count === max && p === len && v === 0 ? out : null;
  }
  function okDevice(d) { // 10 個 0～255 的整數，且不全為 0；字串或其他型別不收，避免寫入時才變值
    if (!d || d.length !== DEVICE_LEN) return false;
    for (var i = 0, any = 0; i < DEVICE_LEN; i++) { if (typeof d[i] !== 'number' || (d[i] & 255) !== d[i]) return false; any |= d[i]; }
    return any !== 0;
  }
  function requestCode(app, device) {
    if (!(app >= 1 && app <= 255 && app % 1 === 0) || !okDevice(device)) throw new Error('申請碼欄位不正確');
    var b = new Uint8Array(14);
    b[0] = VERSION; b[1] = app; b.set(device, 2);
    var c = crc16(b.subarray(0, 12));
    b[12] = c >>> 8; b[13] = c & 255;
    return encode(b);
  }
  // 台灣日曆日（UTC+8）轉到期日數字；日期無效時為 NaN
  function dayNumber(date) { return Math.floor((date.getTime() + 8 * 3600000) / DAY_MS) - DAY0; }
  function dayText(n) { return n === 0 ? '' : new Date((DAY0 + n) * DAY_MS).toISOString().slice(0, 10); }
  // 到期日當天仍有效；今天無法判斷時視為無效（永久碼不看日期）
  function inDate(expiry, today) { return expiry === 0 || (typeof today === 'number' && today % 1 === 0 && today <= expiry); }
  function same(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
  function has(list, app, kid) { return (Array.isArray(list) ? list : []).filter(function (k) { return !!k && k.app === app && k.kid === kid; })[0]; }

  // 驗證開通碼。o：subtle、keys [{app,kid,jwk}]、revoked [{app,kid}]、app、device、scopeMask、today（dayNumber）、timeoutMs（預設 3000）
  // 一律 resolve：{ ok, reason, info }。reason：format、unknown、revoked、unsupported、timeout、signature、app、device、scope、serial、expired
  // info 只在簽章通過後才有，避免把未驗證的內容當真
  function verify(text, o) {
    function no(reason, info) { return { ok: false, reason: reason, info: info || null }; }
    var b = typeof text === 'string' ? decode(text, CODE_LEN) : null;
    if (!b) return Promise.resolve(no('format'));
    if (b[0] !== VERSION || b[1] === 0 || b[2] === 0) return Promise.resolve(no('unknown'));
    if (o.revoked !== undefined && !Array.isArray(o.revoked)) return Promise.resolve(no('unsupported')); // 停用清單損壞時不放行
    if (has(o.revoked, b[1], b[2])) return Promise.resolve(no('revoked'));
    var key = has(o.keys, b[1], b[2]);
    if (!key) return Promise.resolve(no('unknown'));
    if (!o.subtle) return Promise.resolve(no('unsupported'));
    // 先複製比對條件：等待驗證期間，呼叫端改動 o 不影響這次結果
    var subtle = o.subtle, jwk = { kty: 'EC', crv: 'P-256', x: key.jwk && key.jwk.x, y: key.jwk && key.jwk.y };
    var app = o.app, mask = o.scopeMask, today = o.today, device = okDevice(o.device) ? Array.prototype.slice.call(o.device) : null;
    var payload = b.slice(0, PAYLOAD_LEN), sig = b.slice(PAYLOAD_LEN);
    var timer, late = new Promise(function (done) { timer = setTimeout(function () { done(no('timeout')); }, o.timeoutMs || TIMEOUT_MS); });
    var work = Promise.resolve().then(function () {
      return subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    }).then(function (k) {
      return subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, sig, payload);
    }).then(function (good) {
      if (good !== true) return no('signature');
      var info = {
        app: b[1], kid: b[2], scope: b[13], expiry: b[14] * 256 + b[15], serial: b[16] * 65536 + b[17] * 256 + b[18],
        id: Array.prototype.map.call(payload, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('') // 判斷重複輸入用
      };
      if (info.app !== app) return no('app', info);
      if (!device || !same(b.subarray(3, 13), device)) return no('device', info);
      if (info.scope === 0 || (info.scope & ~mask)) return no('scope', info);
      if (info.serial === 0) return no('serial', info);
      if (!inDate(info.expiry, today)) return no('expired', info);
      return { ok: true, reason: '', info: info };
    }, function () { return no('unsupported'); });
    return Promise.race([work, late]).then(function (r) { clearTimeout(timer); return r; });
  }

  SC.LIC = { crc16: crc16, encode: encode, decode: decode, requestCode: requestCode, dayNumber: dayNumber, dayText: dayText, inDate: inDate, verify: verify };
  if (typeof module !== 'undefined' && module.exports) module.exports = SC.LIC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
