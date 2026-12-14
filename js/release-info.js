/* 版次標示（發佈版／開發版）與「本版更新內容」：邏輯集中在這裡，瀏覽器功能以參數注入，可在 Node 以替身測試行為。
 * - 發佈版判定（不得把未驗證的程式標成發佈版；讀不到、不能確定一律開發版）：
 *   1 執行中的 BUILD 只問「控制這個頁面的 Service Worker」（sw.js 回報自己的 BUILD；頁面檔案都由它依同一組 HASHES 提供）；
 *     頁面不受 Service Worker 控制（第一次開啟、強制重新整理）時無法證明 → 開發版。
 *   2 同一範圍的「發佈清單.txt」（tools/build_release.js 產生，只有發佈資料夾才有）固定前三行須為：
 *     標題、「版本：<SC_VERSION>」、「BUILD：<執行中的 BUILD>」，且全檔只有一行「版本：」、一行「BUILD：」。
 *   3 頁面須是該 worker 實際提供的應用程式首頁（範圍根目錄或 index.html），子資料夾的頁面不算。
 *   4 一律等清單結果才決定：相符 → 發佈版並記下；404 → 開發版並記下；回 200 但不是清單 → 開發版；
 *     離線、暫時錯誤、清單屬於另一組 → 沿用紀錄（須同版次、同範圍、同 BUILD）。查詢期間換了 worker → 丟棄結果。
 * - 更新內容：版本紀錄 SC_CHANGELOG 在 version.js；v 不是版號（例如「待進版」）的那筆不顯示，進版時改成新版號。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  var LIST_TITLE = '現場查驗小幫手 發佈檔';
  // 本功能加入前的最後一版：舊版不記「已看版次」，從這版（含）以前升級上來的人視同已看過這一版
  var LEGACY_LAST = '1.0.3';
  var SEEN_KEY = 'sis:seenVersion', PROBE_KEY = SEEN_KEY + '~', CH_KEY = 'sis:channel';

  function isVer(v) { return typeof v === 'string' && /^\d{1,4}(\.\d{1,4}){0,3}$/.test(v); }
  // 版號比較：逐段數字比較，缺段視為 0（1.0 = 1.0.0）；非版號回 NaN
  function cmpVer(a, b) {
    if (!isVer(a) || !isVer(b)) return NaN;
    var x = a.split('.'), y = b.split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var p = +(x[i] || 0), q = +(y[i] || 0);
      if (p !== q) return p < q ? -1 : 1;
    }
    return 0;
  }
  function okItem(x) { return typeof x === 'string' && x.trim() !== ''; }
  function okEntry(e) {
    if (!e || typeof e !== 'object' || !isVer(e.v) || !Array.isArray(e.items) || !e.items.length) return false;
    for (var i = 0; i < e.items.length; i++) if (!okItem(e.items[i])) return false; // 空槽（[,]）也擋
    return true;
  }
  // 說明頁的版本紀錄：只列已發佈到目前版次（含）的各版，新的在前
  function visibleLog(cur, log) {
    return (Array.isArray(log) ? log : []).filter(function (e) { return okEntry(e) && cmpVer(e.v, cur) <= 0; })
      .sort(function (a, b) { return cmpVer(b.v, a.v); });
  }
  // 進版後第一次開啟要顯示的內容
  // seen：上次關閉時的版次；hasOld：本機已有本軟體其他資料（舊版不記 seen，視同看過 LEGACY_LAST）
  // 回傳 { show: 要顯示的各版, save: 關閉後要記下的版次（null 表示不用寫） }
  function whatsNew(seen, cur, hasOld, log) {
    if (!isVer(cur)) return { show: [], save: null };
    var base = seen;
    if (!isVer(seen)) {
      if (!hasOld) return { show: [], save: cur }; // 第一次使用：不顯示，直接記下
      base = LEGACY_LAST;
    }
    if (cmpVer(base, cur) >= 0) return { show: [], save: isVer(seen) ? null : cur }; // 同版或降版：不顯示（降版不改紀錄）；舊使用者首次補記
    return { show: visibleLog(cur, log).filter(function (e) { return cmpVer(e.v, base) > 0; }), save: cur };
  }
  // 發佈清單是否屬於這一版、這一組 BUILD（固定前三行；版本、BUILD 各只能一行）
  function listMatches(listText, ver, build) {
    var r = listInfo(listText);
    return !!r && isVer(ver) && r.ver === ver && r.build === build;
  }
  // 發佈清單格式正確時回傳 { ver, build }，否則 null（HTML 錯誤頁等）
  function listInfo(listText) {
    if (typeof listText !== 'string') return null;
    var lines = listText.replace(/^\uFEFF/, '').split(/\r?\n/);
    var mv = /^版本：(\d{1,4}(?:\.\d{1,4}){0,3})$/.exec(lines[1] || ''), mb = /^BUILD：([0-9a-f]{12})$/.exec(lines[2] || '');
    if (lines[0] !== LIST_TITLE || !mv || !mb) return null;
    var nv = 0, nb = 0;
    lines.forEach(function (l) { if (l.indexOf('版本：') === 0) nv++; if (l.indexOf('BUILD：') === 0) nb++; });
    return nv === 1 && nb === 1 ? { ver: mv[1], build: mb[1] } : null;
  }
  function label(rel) { return rel ? '（發佈版）' : '（開發版）'; }
  // 離線沿用：同版次、同範圍、同 BUILD
  function memoRel(memo, ver, scope, build) {
    return !!(memo && typeof memo === 'object' && memo.rel === true && memo.v === ver && typeof scope === 'string' && memo.scope === scope && typeof build === 'string' && memo.build === build);
  }
  function servedHome(href, scope) {
    if (typeof href !== 'string' || typeof scope !== 'string' || !/^https?:\/\/[^/]+\/(.*\/)?$/.test(scope)) return false;
    var page = href.split('#')[0].split('?')[0];
    return page === scope || page === scope + 'index.html'; // sw.js 只對這兩個路徑回應快取首頁
  }

  // 判定流程。env：
  //   ver, href（目前頁面網址）, paint(rel), load()／save(obj)（sis:channel）
  //   askWorker() → Promise<{ build, version, scope } | null>：問載入頁面的 Service Worker；不受控制或沒回應為 null
  //   fetchList(scope) → Promise<{ status, text }>：抓該範圍的發佈清單（不跟隨重新導向）
  //   stillValid() → 載入頁面的 worker 仍在控制（換手後丟棄結果）
  // 一律等清單結果回來才決定（不先顯示舊紀錄）；回傳 Promise<是否發佈版>；任何錯誤都不會變成發佈版
  function checkChannel(env) {
    env.paint(false);
    var valid = function () { try { return env.stillValid ? env.stillValid() !== false : true; } catch (e) { return false; } };
    return Promise.resolve().then(function () { return env.askWorker(); }).catch(function () { return null; }).then(function (w) {
      if (!w || typeof w !== 'object' || w.version !== env.ver || !/^[0-9a-f]{12}$/.test(w.build || '') || !servedHome(env.href, w.scope)) return false; // 無法證明執行中這組
      var memo = null; try { memo = env.load(); } catch (e) { memo = null; }
      var memoOk = memoRel(memo, env.ver, w.scope, w.build);
      function done(rel, write) {
        if (!valid()) { env.paint(false); return false; } // 查詢期間換了 worker：丟棄
        if (write) trySave(env, { v: env.ver, scope: w.scope, rel: rel, build: rel ? w.build : '' });
        env.paint(rel); return rel;
      }
      return Promise.resolve().then(function () { return env.fetchList(w.scope); }).then(function (r) {
        if (!r || typeof r !== 'object') return done(memoOk, false);
        if (r.status === 404) return done(false, true); // 確定不是發佈資料夾
        if (r.status !== 200) return done(memoOk, false); // 暫時錯誤：沿用同 BUILD 的紀錄
        var info = listInfo(r.text);
        if (!info) return done(false, false); // 回 200 但不是發佈清單（錯誤頁）：不標發佈版
        if (info.ver === env.ver && info.build === w.build) return done(true, true);
        return done(memoOk, false); // 有效清單但屬於另一組（網站已換新、手機尚未換版）：沿用同 BUILD 的紀錄
      }, function () { return done(memoOk, false); }); // 離線
    });
  }
  function trySave(env, o) { try { env.save(o); } catch (e) { /* 忽略 */ } }

  // 本版更新內容視窗。opts：doc、store（getItem／setItem／removeItem，可能丟出例外）、hasOld、ver、log、html(list) → 內容 HTML
  // 回傳開啟的視窗元素或 null。按「關閉」或 Esc 關閉並記下已看版次（不會把較新的紀錄改舊）；Tab 焦點留在視窗內
  function showNotes(opts) {
    var store = opts.store, doc = opts.doc, seen;
    try { seen = store.getItem(SEEN_KEY); } catch (e) { return null; }
    var w = whatsNew(seen, opts.ver, opts.hasOld, opts.log);
    function remember() {
      if (!w.save) return true;
      try {
        var now = store.getItem(SEEN_KEY);
        if (isVer(now) && cmpVer(now, w.save) > 0) return true; // 另一個分頁已記下較新的版次
        store.setItem(SEEN_KEY, w.save);
        return store.getItem(SEEN_KEY) === w.save;
      } catch (e) { return false; }
    }
    if (!w.show.length) { remember(); return null; }
    // 先確認寫得進去：用試寫專用鍵（比已看版次的鍵多 1 字、同樣的值，所需空間不小於實際寫入）試寫後刪除；
    // 不動真正的已看紀錄（避免與其他分頁交錯時把較新的紀錄改舊）。寫不進去就不跳出，避免每次開啟都跳
    try {
      store.setItem(PROBE_KEY, w.save);
      var okw = store.getItem(PROBE_KEY) === w.save;
      store.removeItem(PROBE_KEY);
      if (!okw) return null;
    } catch (e) { try { store.removeItem(PROBE_KEY); } catch (e2) { } return null; }
    var box = doc.createElement('div');
    box.className = 'whatsnew';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'wnTitle');
    var card = doc.createElement('div'); card.className = 'wn-card';
    card.innerHTML = '<h3 id="wnTitle">本版更新內容</h3>' + opts.html(w.show) + '<p class="hint">之後可在「說明與依據」→「版本紀錄」查看。</p>';
    var btn = doc.createElement('button'); btn.setAttribute('type', 'button'); btn.className = 'btn'; btn.textContent = '關閉';
    card.appendChild(btn); box.appendChild(card);
    var closed = false;
    function close() { if (closed) return; closed = true; remember(); doc.removeEventListener('keydown', onKey, true); box.remove(); }
    function onKey(ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); close(); }
      else if (ev.key === 'Tab') { ev.preventDefault(); btn.focus(); } // 只有一個按鈕：焦點留在視窗內
    }
    btn.addEventListener('click', close);
    doc.addEventListener('keydown', onKey, true);
    doc.body.appendChild(box);
    btn.focus();
    box.close = close;
    return box;
  }

  SC.release = { isVer: isVer, cmpVer: cmpVer, visibleLog: visibleLog, whatsNew: whatsNew, listMatches: listMatches, listInfo: listInfo, label: label, memoRel: memoRel,
    servedHome: servedHome, checkChannel: checkChannel, showNotes: showNotes, okEntry: okEntry, LIST_TITLE: LIST_TITLE, LEGACY_LAST: LEGACY_LAST, SEEN_KEY: SEEN_KEY, PROBE_KEY: PROBE_KEY, CH_KEY: CH_KEY };
  if (typeof module !== 'undefined') module.exports = SC.release;
})(typeof globalThis !== 'undefined' ? globalThis : this);
