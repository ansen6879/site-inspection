/* 畫面：首頁、模組表單（依 modules.js 自動產生）、判定結果、設定、說明。 */
(function () {
  'use strict';
  var SC = window.SC, D = SC.data, E = SC.engine, M = SC.modules;
  var app = document.getElementById('app');
  // 被其他網頁以框架嵌入時不顯示畫面、不讀寫本機資料，避免被誘導點擊（v1.0.5 資安審查）；無法判斷時也視為嵌入
  var FRAMED = true;
  try { FRAMED = window.top !== window.self; } catch (e) { FRAMED = true; }
  if (FRAMED) {
    document.body.textContent = '';
    var fm = document.createElement('p');
    fm.className = 'framed';
    fm.textContent = '本工具不支援嵌入其他網頁中使用，請直接開啟本工具的網址。';
    document.body.appendChild(fm);
    return;
  }
  // 只允許一個分頁使用（v1.0.5 複審 2，使用者 2026-12-16 決定）：草稿與係數表的備份、還原、取回都是多步寫入，
  // 兩個分頁同時操作可能互相覆蓋。以 Web Locks 取得同名鎖才初始化並持有到分頁關閉；取不到時只顯示說明，不讀寫本機資料。
  // 瀏覽器不支援 Web Locks 時（已知限制）：照常使用，畫面上方常駐提醒不要同時開多個分頁。
  // 支援但要求鎖失敗時：先只顯示說明，使用者確認後才以無鎖模式開啟（v1.0.5 複審 9 R9-3，見 tabFallback）。
  // 排隊等鎖（不用 ifAvailable）：同一分頁重新載入時，舊頁面的鎖可能稍晚才放掉，等候 TAB_WAIT 毫秒內取得就照常開啟；
  // 超過仍拿不到才顯示說明，之後拿到鎖（原分頁已關閉）就重新載入一次，以完整畫面開啟。
  var TAB_LOCK = 'SiteInspectionStudio:one-tab', TAB_WAIT = 1500;
  var tabKept = null; // 換成說明前的原畫面（等候後要求鎖才失敗、按「仍要使用」時放回；v1.0.5 複審 9 子代理）
  function otherTab() {
    tabKept = Array.prototype.slice.call(document.body.childNodes);
    document.body.textContent = '';
    var p = document.createElement('p');
    p.className = 'framed';
    p.textContent = '本工具已在其他分頁或視窗開啟。為避免兩邊同時修改本機資料而互相覆蓋，同一時間只能在一個分頁使用；請回到原來的分頁。關閉原來的分頁後，這裡會自動開啟（或按「重新檢查」）。';
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'framed-btn'; b.textContent = '重新檢查';
    b.onclick = function () { location.reload(); };
    document.body.appendChild(p); document.body.appendChild(b);
  }
  var tabLocks = null, tabProbeErr = false;
  // 探查時拋錯不等於不支援（X5 只限確定沒有 Web Locks）：照要求鎖失敗處理，先只顯示說明（v1.0.5 複審 10）
  try { tabLocks = navigator.locks && typeof navigator.locks.request === 'function' ? navigator.locks : null; } catch (e) { tabLocks = null; tabProbeErr = true; }
  if (tabLocks || tabProbeErr) {
    var tabState = ''; // '' 等候中、'wait' 已顯示說明（要求鎖失敗時維持說明，可按重新檢查）、'run' 已開始執行
    // 瀏覽器有 Web Locks 但要求鎖失敗（拋錯或被拒）：不自動以無鎖模式開啟（v1.0.5 複審 9 R9-3），先只顯示說明、不讀寫本機資料；
    // 使用者按「重新檢查」重試，或確認沒有在其他分頁開啟後按「仍要使用」才以無鎖模式開啟（畫面上方常駐提醒）
    var tabFallback = function () {
      if (tabState === 'run' || tabState === 'fail') return;
      tabState = 'fail';
      var kept = tabKept || Array.prototype.slice.call(document.body.childNodes); // 原本的畫面結構，按「仍要使用」時原樣放回（已換成其他分頁說明時取換之前的）
      document.body.textContent = '';
      var p = document.createElement('p');
      p.className = 'framed';
      p.textContent = '無法確認本工具只在一個分頁開啟（瀏覽器拒絕了檢查）。為避免兩邊同時修改本機資料而互相覆蓋，目前尚未讀寫任何資料。請按「重新檢查」；若確定沒有在其他分頁或視窗開啟本工具，可按「仍要使用」。';
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'framed-btn'; b.textContent = '重新檢查';
      b.onclick = function () { location.reload(); };
      var go = document.createElement('button');
      go.type = 'button'; go.className = 'framed-btn'; go.textContent = '仍要使用';
      go.onclick = function () {
        if (!window.confirm('確定沒有在其他分頁或視窗開啟本工具？同時開啟時兩邊的修改可能互相覆蓋。')) return;
        document.body.textContent = ''; kept.forEach(function (n) { document.body.appendChild(n); }); tabState = 'run';
        try { start(true); } catch (e) { setTimeout(function () { throw e; }); }
      };
      document.body.appendChild(p); document.body.appendChild(b); document.body.appendChild(go);
    };
    try {
      if (!tabLocks) throw new Error('Web Locks 探查失敗');
      tabLocks.request(TAB_LOCK, function () {
        if (tabState === 'run') return; // 已改為不使用鎖執行（不應發生）
        if (tabState === 'wait' || tabState === 'fail') { location.reload(); return new Promise(function () {}); } // 畫面已換成說明：重新載入（卸載時放掉鎖）
        tabState = 'run';
        try { start(false); } catch (e) { setTimeout(function () { throw e; }); }
        return new Promise(function () {}); // 持有鎖直到分頁關閉
      }).then(null, tabFallback);
      setTimeout(function () { if (!tabState) { tabState = 'wait'; otherTab(); } }, TAB_WAIT);
    } catch (e) { tabFallback(); }
  } else start(true);

  function start(noTabLock) {
  if (noTabLock) {
    var tw = document.createElement('p');
    tw.className = 'tabwarn';
    tw.textContent = '這個瀏覽器無法確認本工具只在一個分頁開啟；請不要同時在多個分頁或視窗使用，以免本機資料互相覆蓋。';
    app.parentNode.insertBefore(tw, app);
  }
  var STATUS = SC.share.STATUS; // 判定與計算狀態（與分享文字共用）

  // ---------- 本機記憶（僅本裝置；失敗時照常運作） ----------
  function load(key, def) { try { var s = localStorage.getItem('sis:' + key); return s ? JSON.parse(s) : def; } catch (e) { return def; } }
  function save(key, v) { try { localStorage.setItem('sis:' + key, JSON.stringify(v)); return true; } catch (e) { return false; } } // 回傳是否寫入成功（既有呼叫處忽略）
  function own(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); } // 查表只認自有屬性（網址 #/c/__proto__ 等不可取到原型；v1.0.5）
  // 是否從舊版升級上來（已有本軟體其他資料）：須在本次啟動任何寫入之前判斷
  // 載入這個頁面的 Service Worker（版次核對只問它；之後換了新的 worker，頁面仍是舊的那組檔案）
  var SW_AT_LOAD = navigator.serviceWorker ? navigator.serviceWorker.controller : null;
  var HAS_OLD = (function () { try { return Object.keys(localStorage).some(function (k) { return k.indexOf('sis:') === 0 && k.indexOf('sis:seenVersion') !== 0 && k !== 'sis:channel'; }); } catch (e) { return false; } })();
  var settings = Object.assign({ fc: 280, fy: 4200, frame: 'special', dagg: 2.5, contrast: false, big: false, startPage: '' }, load('settings', {}));
  // 開啟軟體時直接進入的頁面：'' 先選土建／機電；civil、mep 分類；fav 我的最愛
  var START_PAGES = { civil: { title: '土建', hash: '#/c/civil' }, mep: { title: '機電', hash: '#/c/mep' }, calc: { title: '計算工具', hash: '#/c/calc' }, fav: { title: '我的最愛', hash: '#/fav' } };
  var lastCat = settings.startPage === 'civil' || settings.startPage === 'mep' || settings.startPage === 'calc' ? settings.startPage : 'civil'; // 模組頁返回時回到的分類
  // 模組所屬分類：civil、mep；calc- 開頭的小組屬計算工具；shared（洩水坡度）沿用目前分類
  function catOf(m) { return !m ? '' : m.group === 'civil' || m.group === 'mep' ? m.group : m.group.indexOf('calc-') === 0 ? 'calc' : lastCat === 'calc' ? 'civil' : ''; } // 共用模組不屬計算工具，返回時不回計算工具
  var backTo = ''; // 從首頁或我的最愛點進模組時，返回原頁
  // 目前畫面有未儲存的內容（R1）：存檔失敗或暫停儲存時的輸入，或係數表編輯表單、匯入預覽開著（v1.0.5 複審 6 後）
  function unsaved() { return dirty || coefBusy(); }
  function coefBusy() { var w = document.querySelector && document.querySelector('.coefwork'); return !!(w && w.children.length); } // 係數表編輯表單或匯入預覽開著
  // 暫停寫入（v1.0.5 複審 3）：'foreign' 偵測到其他分頁（例如升級交替時仍開著、不參與分頁鎖的舊版）修改本機資料；
  // 'bfcache' 從往返快取返回、畫面上有未儲存內容而不能直接重新載入。暫停期間草稿、備份、係數表一律不寫，畫面上方提示重新載入。
  var writeHold = '';
  function holdWrites(kind) {
    if (writeHold) return;
    writeHold = kind;
    // 延後中的新版重新載入改為暫緩：暫停期間所有自動重新載入都不執行，由使用者按「重新載入」（v1.0.5 複審 4）
    if (typeof swUpd !== 'undefined' && swUpd && swUpd.reloadPending) { swUpd.reloadPending = false; swUpd.reloadBlocked = true; }
    var bar = document.createElement('div');
    bar.className = 'tabwarn'; bar.setAttribute('role', 'alert');
    var t = document.createElement('span');
    t.textContent = kind === 'foreign' ? '偵測到其他分頁或視窗（可能是舊版）正在修改本機資料。為免互相覆蓋，本頁已暫停儲存；請關閉其他分頁後重新載入。畫面上尚未儲存的內容請先自行記下。'
      : '本頁從背景回到畫面，無法確認是否仍是唯一使用中的分頁，已暫停儲存；畫面上尚未儲存的內容請先自行記下，再重新載入。';
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'framed-btn'; b.textContent = '重新載入';
    b.onclick = function () {
      // 只剩記憶體中的備份原文時，重新載入會失去它：先提醒到設定頁下載（v1.0.5 複審 3 後）
      var lose = [];
      if (draftLostBak) lose.push('原本的暫存輸入備份原文只剩本頁記憶體中的一份（建議先到「設定」下載）');
      if (dirty || coefBusy()) lose.push('畫面上有尚未儲存的內容');
      if (lose.length && !window.confirm(lose.join('；') + '。重新載入後會消失，仍要重新載入？')) return;
      location.reload();
    };
    bar.appendChild(t); bar.appendChild(b);
    app.parentNode.insertBefore(bar, app);
  }
  var dirty = false; // 目前畫面有未儲存的輸入（暫存寫入失敗或暫停儲存時）：新版就緒時延後重新載入（v1.0.5 複審 1）

  // ---------- 我的最愛（存本裝置；依加入順序） ----------
  var favs = load('favs', []).filter(function (id) { return !!M.byId(id); });
  function isFav(id) { return favs.indexOf(id) >= 0; }
  function toggleFav(id) {
    var k = favs.indexOf(id);
    if (k >= 0) favs.splice(k, 1); else favs.push(id);
    save('favs', favs);
    toast(k >= 0 ? '已從我的最愛移除' : '已加入我的最愛');
    return k < 0;
  }
  function applyTheme() {
    document.documentElement.classList.toggle('hc', !!settings.contrast);
    document.documentElement.classList.toggle('bigtext', !!settings.big);
  }
  applyTheme();
  // 標題列：軟體開發與版次（版次取 version.js；冒號對齊見 app.css .devinfo）
  // 發佈版／開發版：核對發佈資料夾的「發佈清單.txt」與 sw.js 的 BUILD（release-info.js）；讀不到或不符標開發版
  // release-info.js 載入失敗時不影響其他功能，一律標開發版、不跳更新內容
  var REL = SC.release || null, VER = window.SC_VERSION || '', isRel = false;
  function relLabel() { return REL ? REL.label(isRel) : '（開發版）'; }
  function paintVer(rel) { isRel = !!rel; document.getElementById('devver').textContent = 'V' + VER + relLabel(); var a = document.getElementById('aboutVer'); if (a) a.textContent = 'V' + VER + relLabel(); }
  paintVer(false);
  // 問控制這個頁面的 Service Worker 執行中的 BUILD（舊版 sw.js 不回應 → 逾時視為無法確認）
  function askWorker() {
    var sw = SW_AT_LOAD;
    if (!sw || !window.MessageChannel || navigator.serviceWorker.controller !== sw) return Promise.resolve(null);
    return new Promise(function (res) {
      var ch = new MessageChannel(), t = setTimeout(function () { res(null); }, 3000);
      ch.port1.onmessage = function (e) { clearTimeout(t); res(e.data && typeof e.data === 'object' && navigator.serviceWorker.controller === sw ? e.data : null); }; // 回覆前已換 worker：無法確認
      try { sw.postMessage({ type: 'sis:build' }, [ch.port2]); } catch (e) { clearTimeout(t); res(null); }
    });
  }
  if (REL && location.protocol !== 'file:') {
    REL.checkChannel({
      ver: VER, href: location.href, paint: paintVer, askWorker: askWorker,
      stillValid: function () { return !!SW_AT_LOAD && navigator.serviceWorker.controller === SW_AT_LOAD; },
      load: function () { return load('channel', null); }, save: function (o) { save('channel', o); },
      fetchList: function (scope) {
        if (!window.fetch) return Promise.resolve(null);
        return fetch(scope + encodeURI('發佈清單.txt'), { cache: 'no-store', redirect: 'error' }).then(function (r) {
          return r.ok ? r.text().then(function (t) { return { status: r.status, text: t }; }) : { status: r.status, text: '' };
        });
      }
    }).catch(function () { });
  }
  var figStyle = document.createElement('style');
  figStyle.textContent = SC.FIG_CSS;
  document.head.appendChild(figStyle);

  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); });
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(x, unit) {
    if (unit === 'slope') return E.slopeText(x);
    if (typeof x !== 'number' || !isFinite(x)) return x === undefined || x === null || (typeof x === 'number') ? '—' : esc(x);
    var v = Math.round(x * 100) / 100;
    return String(v) + (unit ? ' ' + unit : '');
  }
  function setTitle(t, back, favId) {
    document.getElementById('title').textContent = t;
    document.getElementById('back').hidden = !back;
    var fb = document.getElementById('fav');
    fb.hidden = !favId;
    if (favId) paintStar(fb, isFav(favId));
    fb.dataset.id = favId || '';
    // 項目頁的標題較長：手機上只在非項目頁顯示開發者與版次（平板一律顯示，見 app.css）
    document.querySelector('header.top').classList.toggle('in-mod', !!favId);
  }
  function paintStar(b, on) {
    b.textContent = on ? '★' : '☆';
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? '從我的最愛移除' : '加入我的最愛');
  }

  // ---------- 首頁 ----------
  // 分類：土建、機電；共用模組（洩水坡度）兩邊都列
  var CATS = {
    civil: { title: '土建', icon: '▦', desc: '穿樑、搭接、箍筋、保護層、淨間距、錨定、埋管、洩水坡度', groups: ['civil', 'shared'] },
    mep: { title: '機電', icon: '⚡', desc: '佔積率、接地、絕緣、撒水頭、探測器、標示燈、無障礙、衛浴給排水、洩水坡度', groups: ['mep', 'shared'] },
    calc: { title: '計算工具', icon: '∑', desc: '單位換算、土建數量、材料用量、電氣、給排水、空調、消防等現場計算（計算結果，非合格判定；水槽容量另依規範判定）', groups: SC.calc.GROUPS.map(function (g) { return g[0]; }) }
  };
  // 項目卡片：連結＋右上角星號（星號是獨立按鈕，不放在連結裡）
  function tile(m, onFavChange) {
    var w = el('div', { class: 'tilewrap' });
    var a = el('a', { class: 'tile', href: '#/m/' + m.id }, '<span class="ic" aria-hidden="true">' + m.icon + '</span><span class="tt">' + esc(m.title) + '</span><span class="ds">' + esc(m.desc) + '</span>');
    a.addEventListener('click', function () { backTo = location.hash || '#/home'; });
    var s = el('button', { type: 'button', class: 'star' });
    paintStar(s, isFav(m.id));
    s.addEventListener('click', function () { paintStar(s, toggleFav(m.id)); if (onFavChange) onFavChange(); });
    w.appendChild(a); w.appendChild(s);
    return w;
  }
  function favSection(showEmptyHint) {
    var box = el('section', { class: 'favs' });
    function draw() {
      box.innerHTML = '';
      box.appendChild(el('h2', { class: 'grp' }, '★ 我的最愛'));
      var shown = favShown(); // 需開通而未開通的不列出，但不刪除收藏（§4.1）
      if (!shown.length) {
        if (showEmptyHint) box.appendChild(el('p', { class: 'hint empty' }, favs.length ? '收藏的項目需開通後才會顯示；<a href="#/lic">開通更多功能 ›</a>' : '在任何項目右上角按 ☆，就會出現在這裡。'));
        return;
      }
      var wrap = el('div', { class: 'tiles' });
      shown.forEach(function (id) { wrap.appendChild(tile(M.byId(id), draw)); });
      box.appendChild(wrap);
    }
    draw();
    return box;
  }
  function favView() {
    setTitle('我的最愛', true);
    app.innerHTML = '';
    app.appendChild(favSection(true));
    app.appendChild(startToggle('fav'));
  }
  // 依分類／模組列出判定依據（土建：規範＋參考圖；機電：各模組對應法規）
  function mepSrc(k) { var s = D.MEP.SOURCES[k]; return s.name + '（' + s.edition + '）'; }
  function footNote(cat) {
    if (cat === 'calc') return el('p', { class: 'foot' }, '計算工具只算出數量、尺寸或換算值，不是合格判定' + (canOpenM(M.byId('calcTank')) ? '（「用水量與水槽容量」的水槽容量另依給排水規範判定）' : '') + '；結果供參考，以設計圖說及廠商資料為準。');
    var basis = cat === 'mep' ? Object.keys(D.MEP.SOURCES).map(mepSrc).join('、')
      : D.SOURCES.code.name + '（' + D.SOURCES.code.edition + '）、' + D.SOURCES.ref.name + ' ' + D.SOURCES.ref.edition;
    return el('p', { class: 'foot' }, '依據：' + basis + '。本工具為現場輔助判定，以核定圖說及設計者意見為準。');
  }
  function moduleBasis(m) {
    if (typeof m.basis === 'string' && m.basis) return m.basis; // 依類別引用不同法規的項目（例如照度）
    if (m.calc && m.judge && m.src && D.MEP.SOURCES[m.src]) { var j = D.MEP.SOURCES[m.src]; return '計算結果與容量判定，判定依 ' + j.name + '（' + j.edition + '，查核 ' + j.checked + '），公式依據列於各項'; }
    if (m.calc) return '計算結果（非判定），公式與換算依據列於各項';
    if (m.src && D.MEP.SOURCES[m.src]) { var s = D.MEP.SOURCES[m.src]; return '依 ' + s.name + '（' + s.edition + '，查核 ' + s.checked + '）'; }
    return '依 ' + D.SOURCES.code.edition + '規範（查核 ' + D.SOURCES.code.checked + '）及參考圖 ' + D.SOURCES.ref.edition;
  }
  // 固定開啟頁：'' 每次先選分類；'civil'、'mep' 直接進該分類；'fav' 直接進我的最愛
  function startToggle(cat) {
    var row = el('div', { class: 'fld pin' });
    row.appendChild(el('span', { class: 'lab' }, '開啟軟體時'));
    var seg = el('div', { class: 'seg' });
    [[cat, '直接進入「' + START_PAGES[cat].title + '」'], ['', '先選分類']].forEach(function (o) {
      var b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(settings.startPage === o[0]), class: settings.startPage === o[0] ? 'on' : '' }, esc(o[1]));
      b.addEventListener('click', function () { settings.startPage = o[0]; var ok = save('settings', settings); toast(!ok ? '未儲存：瀏覽器儲存空間可能已滿，本次開啟仍有效' : o[0] ? '下次開啟直接進入' + START_PAGES[cat].title : '下次開啟先選分類'); route(); });
      seg.appendChild(b);
    });
    row.appendChild(seg);
    return row;
  }
  function home() {
    setTitle('現場查驗小幫手', false);
    app.innerHTML = '';
    if (favShown().length) app.appendChild(favSection(false));
    app.appendChild(el('h2', { class: 'grp' }, '請選擇查驗類別'));
    var wrap = el('div', { class: 'cats' }), mk = licMask();
    Object.keys(CATS).forEach(function (k) {
      var c = CATS[k], desc = c.desc;
      if (k === 'calc') {
        // 未開通：換成「更多功能（需開通）」；部分開通：兩者都顯示，說明只寫已開通的小組（§4.1）
        if (!calcAny()) { wrap.appendChild(moreTile(mk)); return; }
        if (mk !== ALL_SCOPES) desc = calcGroupsShown().map(function (g) { return g[1]; }).join('、') + '等現場計算（計算結果，非合格判定' + (canOpenM(M.byId('calcTank')) ? '；水槽容量另依規範判定' : '') + '）';
      }
      var a = el('a', { class: 'cat cat-' + k, href: '#/c/' + k }, '<span class="ic" aria-hidden="true">' + c.icon + '</span><span class="tt">' + esc(c.title) + '</span><span class="ds">' + esc(desc) + '</span>' +
        (settings.startPage === k ? '<span class="pinned">開啟時直接進入</span>' : ''));
      wrap.appendChild(a);
      if (k === 'calc' && mk !== ALL_SCOPES) wrap.appendChild(moreTile(mk));
    });
    app.appendChild(wrap);
    app.appendChild(el('p', { class: 'hint' }, '進入類別後，可設定「開啟軟體時直接進入」該類別；常用項目按右上角 ☆ 加入「我的最愛」。'));
    app.appendChild(el('p', { class: 'foot' }, '本工具為現場輔助判定，以核定圖說及設計者意見為準；各項判定依據列在結果下方及「說明」頁。'));
  }
  function category(cat) {
    var c = own(CATS, cat) ? CATS[cat] : null;
    if (!c) { location.hash = '#/home'; return; }
    // 計算工具：一項都沒開通時轉到開通頁（開啟時直接進入者回首頁）；部分開通時只列可用項目（§4.1）
    if (cat === 'calc' && licBlocked(c.title, calcAny)) return;
    startCalc = false;
    setTitle(c.title, true);
    app.innerHTML = '';
    var calcTitles = {}; SC.calc.GROUPS.forEach(function (g) { calcTitles[g[0]] = g[1]; });
    c.groups.forEach(function (g) {
      var mods = M.list.filter(function (m) { return m.group === g && canOpenM(m); });
      if (!mods.length) return;
      var wrap = el('div', { class: 'tiles' });
      mods.forEach(function (m) { wrap.appendChild(tile(m)); });
      if (g === 'calc-mat' && SC.coef && coefOk()) { // 材料係數表（4b）：不是計算項目，不加星號
        var cw = el('div', { class: 'tilewrap' });
        cw.appendChild(el('a', { class: 'tile', href: '#/coef' }, '<span class="ic" aria-hidden="true">☰</span><span class="tt">材料係數表</span><span class="ds">存常用產品規格與係數，帶入各材料用量；可匯出、匯入</span>'));
        wrap.appendChild(cw);
      }
      if (cat === 'calc') { // 計算工具：小組可收合（原生 details，預設展開）
        var d = el('details', { class: 'calcgrp', open: '' });
        d.appendChild(el('summary', { class: 'grp' }, esc(calcTitles[g] || g)));
        d.appendChild(wrap);
        app.appendChild(d);
        return;
      }
      app.appendChild(el('h2', { class: 'grp' }, g === 'shared' ? '土建、機電共用' : c.title));
      app.appendChild(wrap);
    });
    if (cat === 'mep' && M.mepPlanned.length) {
      app.appendChild(el('h2', { class: 'grp' }, '機電（開發中）'));
      var ul = el('div', { class: 'tiles' });
      M.mepPlanned.forEach(function (p) { ul.appendChild(el('div', { class: 'tile off', 'aria-disabled': 'true' }, '<span class="tt">' + esc(p.title) + '</span><span class="ds">' + esc(p.note) + '</span>')); });
      app.appendChild(ul);
    }
    if (cat === 'calc' && licMask() !== ALL_SCOPES) app.appendChild(el('p', { class: 'hint' }, '尚未開通的計算工具（' + esc(scopeNames(ALL_SCOPES & ~licMask())) + '）沒有列出；<a href="#/lic">開通更多功能 ›</a>'));
    app.appendChild(startToggle(cat));
    app.appendChild(footNote(cat));
  }

  // ---------- 模組頁 ----------
  function sameVal(a, b) { return (typeof a === 'number' && typeof b === 'number' && isNaN(a) && isNaN(b)) || JSON.stringify(a) === JSON.stringify(b); }
  function defVal(f) {
    if (typeof f.def === 'string' && f.def.charAt(0) === '@') return settings[f.def.slice(1)];
    if (f.def !== undefined) return JSON.parse(JSON.stringify(f.def));
    if (f.t === 'seg' || f.t === 'sel') return '';
    return f.t === 'num' ? NaN : '';
  }
  // 讀草稿原文：{ saved: 物件, bad: 是否損壞 }。沒有草稿 → 空物件；JSON 損壞、根值不是物件、列表格式不符 → 損壞（v1.0.5）
  // 讀取失敗（瀏覽器拒絕存取）回傳 unread：不可當成沒有草稿，否則之後的輸入會覆寫原內容（v1.0.5 複審 1）
  function draftRead(m) {
    var raw = null;
    try { raw = localStorage.getItem('sis:draft:' + m.id); } catch (e) { return { saved: {}, bad: false, unread: true }; }
    if (raw === null) return { saved: {}, bad: false };
    var o;
    try { o = JSON.parse(raw); } catch (e) { return { saved: {}, bad: true, raw: raw }; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { saved: {}, bad: true, raw: raw };
    return draftShapeOk(m, o) ? { saved: o, bad: false, raw: raw } : { saved: {}, bad: true, raw: raw }; // 有效草稿也帶原文：保護狀態下可下載（v1.0.5 複審 4）
  }
  // 列表欄位（t: 'rows'）逐列逐格核對型別：列數 ≤ ROWS_MAX、每列為物件；數字格為數字、數字字串或 null；文字與選單格為字串；__bad 只含字串
  var ROWS_MAX = 500;
  function strMap(x) { return x === undefined || (!!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).every(function (k) { return typeof x[k] === 'string'; })); }
  // 一般欄位（v1.0.5 複審 2）：數字欄只收有限數字或字串；複選為字串陣列（舊版存成字串，載入時由 migrate 轉換）；
  // 其他欄位只收字串、有限數字或是非值。物件、陣列等一律視為損壞，避免載入時轉換拋錯
  function primOk(x) { return typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && isFinite(x)); }
  function draftShapeOk(m, o) {
    if (!strMap(o.__bad)) return false;
    return m.fields.every(function (f) {
      if (!f.k || o[f.k] === undefined || o[f.k] === null) return true;
      var x = o[f.k];
      if (f.t === 'num') return (typeof x === 'number' && isFinite(x)) || typeof x === 'string';
      if (f.t === 'multi') return typeof x === 'string' || (Array.isArray(x) && x.length <= ROWS_MAX && x.every(function (y) { return typeof y === 'string'; }));
      if (f.t !== 'rows') return primOk(x);
      var a = x;
      if (!Array.isArray(a) || a.length > ROWS_MAX) return false;
      return a.every(function (rw) {
        if (!rw || typeof rw !== 'object' || Array.isArray(rw) || !strMap(rw.__bad)) return false;
        return f.cols.every(function (c) {
          var x = rw[c.k];
          if (x === undefined || x === null) return true;
          return c.t === 'num' ? (typeof x === 'number' && isFinite(x)) || typeof x === 'string' : typeof x === 'string';
        });
      });
    });
  }
  function moduleView(id) {
    var m = M.byId(id);
    if (!m) { location.hash = '#/'; return; }
    if (licBlocked(m.title, function () { return canOpenM(m); })) return; // 計算工具未開通（以解析出的模組判斷）
    setTitle(m.title, true, m.id);
    // 不儲存的情況（draftLocked）：損壞的草稿（不載入、不覆寫，使用者確認清除後才寫入）、無法讀取、還原暫存輸入未完成（v1.0.5 複審 1）
    var dr = draftRead(m), saved = dr.saved, lockKind = draftGuard(m, dr), draftLocked = !!lockKind;
    dirty = false;
    if (m.migrate) saved = m.migrate(saved) || saved; // 舊版草稿欄位轉換
    var v = {};
    // 草稿沒有此欄才用預設值；數字欄已清空（存成 null）則保持空白，不自動補回預設值
    m.fields.forEach(function (f) {
      if (!f.k) return;
      var has = Object.prototype.hasOwnProperty.call(saved, f.k);
      // f.strict：草稿明寫 null 的選項欄保持未選（不代入預設值，避免以錯誤的量測方式或單位判定；v1.0.6 複審 3 L-2）
      v[f.k] = has && saved[f.k] !== null ? saved[f.k] : has && f.t === 'num' ? NaN : has && f.strict ? '' : defVal(f);
    });
    // 數字欄存成無法解析的非空字串（舊版或異常草稿）：保留原字串當格式錯誤的輸入，不當成空欄（v1.0.6 RR-2a）
    var badLoad = {};
    m.fields.forEach(function (f) { if (f.t === 'num' && typeof v[f.k] !== 'number') { var s0 = v[f.k]; v[f.k] = E.parseNum(s0); if (!isFinite(v[f.k]) && typeof s0 === 'string' && s0.trim() !== '') badLoad[f.k] = s0; } });
    // 格式錯誤的原始輸入（保留原字串與紅框；修正前不判定合格）：主欄位存 v.__bad[key]，列表存 row.__bad[col]
    v.__bad = saved.__bad && typeof saved.__bad === 'object' ? saved.__bad : {};
    Object.keys(badLoad).forEach(function (k) { if (typeof v.__bad[k] !== 'string' || v.__bad[k] === '') v.__bad[k] = badLoad[k]; });
    // 列表的數字格存成字串（舊版或異常草稿）：可解析的轉成數字；無法解析的非空字串保留為該列的格式錯誤輸入（紅框、不判定合格、刪列先確認；v1.0.6 複審 1 F2）
    m.fields.forEach(function (f) {
      if (f.t !== 'rows' || !Array.isArray(v[f.k])) return;
      v[f.k].forEach(function (rw) {
        if (!rw || typeof rw !== 'object' || Array.isArray(rw)) return;
        f.cols.forEach(function (c) {
          var s0 = rw[c.k];
          if (c.t !== 'num' || typeof s0 !== 'string') return;
          var x = E.parseNum(s0);
          if (isFinite(x)) { rw[c.k] = x; return; }
          rw[c.k] = s0.trim() === '' ? null : NaN;
          if (s0.trim() === '') return;
          if (!rw.__bad || typeof rw.__bad !== 'object' || Array.isArray(rw.__bad)) rw.__bad = {};
          if (typeof rw.__bad[c.k] !== 'string' || rw.__bad[c.k] === '') rw.__bad[c.k] = s0;
        });
      });
    });
    // 判定用原始輸入字串（f.raw 欄位；十進位精確比較用，計算端會核對與數值一致才採用）
    v.__raw = saved.__raw && typeof saved.__raw === 'object' && !Array.isArray(saved.__raw) ? saved.__raw : {};
    // 材料用量：帶入的係數組快照（4b，§18.4）；舊草稿沒有或形狀不對時照 4a 行為
    if (m.coef && SC.coef) { var snap = SC.coef.snapOk(saved.__coef, m.coef); if (snap) v.__coef = snap; }
    // 模組自己的狀態欄位（m.keep，例如連續負載電流是否為自動填入）：只沿用數字或字串
    (m.keep || []).forEach(function (kk) { var x = saved[kk]; if ((typeof x === 'number' && isFinite(x)) || typeof x === 'string') v[kk] = x; });
    var coefStat = null;
    // 帶入值的來源註記（m.est 的模組才讀）：只取純值欄位，說明文字由模組依來源代碼產生。
    // 規則：v.__est 存在就代表「對目前欄位有效」——載入時不符（含來源代碼不是字串、相關欄位格式錯誤）就整筆丟棄，之後每次變更再核對
    var est = saved.__est;
    if (m.est && est && typeof est === 'object' && !Array.isArray(est) && typeof est.src === 'string') v.__est = { src: est.src, phase: est.phase, v: est.v, amp: est.amp };
    function estOk() { return !!(v.__est && m.est(v.__est, v) && !['phase', 'v', 'amp'].some(function (k) { return v.__bad[k] !== undefined; })); }
    if (v.__est && !estOk()) delete v.__est;

    app.innerHTML = '';
    // 暫存狀態提示：損壞的草稿、寫入失敗（儲存空間已滿）
    var dnote = el('div', { class: 'draftnote' });
    app.appendChild(dnote);
    var NOTES = {
      locked: '這個項目的暫存輸入已損壞，沒有載入；為保留原內容，目前的輸入不會儲存。',
      unread: '無法讀取這個項目的暫存輸入；為免覆寫原內容，目前的輸入不會儲存。',
      pending: '上一次還原暫存輸入未完成，這個項目暫停儲存；請到「設定」取回還原前的輸入。',
      jbad: '暫存輸入的備份格式不符，無法確認是否有未完成的還原，各項目暫停儲存；請到「設定」下載備份原文後再處理。',
      hold: '本頁已暫停儲存（見畫面上方說明），目前的輸入不會儲存。',
      fail: '未儲存：瀏覽器儲存空間可能已滿，目前的輸入只在這個畫面有效。'
    };
    function draftNote(kind) {
      dnote.innerHTML = '';
      if (!kind) return;
      var b = el('div', { class: 'banner st-' + (kind === 'fail' ? 'tol' : 'fail'), role: 'alert' });
      b.appendChild(el('span', null, NOTES[kind]));
      // 下載這個項目目前的草稿原文（按下當時讀取；讀不到或沒有時明確提示）
      function draftRawDownload() {
        var now;
        try { now = localStorage.getItem('sis:draft:' + id); } catch (e) { toast('無法讀取暫存輸入，無法下載'); return; }
        if (now === null) { toast('這個項目目前沒有暫存輸入'); return; }
        coefFile.download('暫存輸入原文_' + ymd(new Date()) + '.txt', now, 'text/plain');
      }
      function btn(t, fn) { var x = el('button', { type: 'button', class: 'btn ghost' }, t); x.addEventListener('click', fn); b.appendChild(x); }
      if (kind === 'locked') {
        if (typeof dr.raw === 'string') btn('下載原文', function () { coefFile.download('暫存輸入原文_' + ymd(new Date()) + '.txt', dr.raw, 'text/plain'); });
        btn('清除損壞的暫存輸入', function () {
          if (!window.confirm('清除這個項目損壞的暫存輸入？清除後無法還原（可先按「下載原文」保存），並改為儲存目前的輸入。')) return;
          // 只清除使用者確認的那份原文：確認期間內容已變（或讀不到）就不清除，重新開啟這個項目（v1.0.5 複審 2）
          var now;
          try { now = localStorage.getItem('sis:draft:' + id); } catch (e) { toast('無法讀取暫存輸入，未清除'); return; }
          if (now !== dr.raw) { // 畫面上有未儲存的輸入時不重畫，先讓使用者決定（R4）
            if (dirty && !window.confirm('暫存輸入已變更，未清除。重新讀取會放棄這個畫面上未儲存的輸入，要重新讀取嗎？')) { toast('暫存輸入已變更，未清除；畫面上的輸入保留'); return; }
            toast('暫存輸入已變更，未清除；已重新讀取'); moduleView(id); return;
          }
          // 確認後再核對備份與暫停狀態：讀不到備份、備份格式不符、這個項目在未完成的還原中、本頁暫停儲存時都不清除（v1.0.5 複審 3）
          var g2 = draftGuard(m, { saved: {}, bad: false });
          if (g2) { toast('目前不能清除：這個項目' + GUARD_MSG[g2] + '畫面上的輸入保留。'); return; } // 不重畫，保留輸入（R4；v1.0.5 複審 6）
          try { localStorage.removeItem('sis:draft:' + id); } catch (e) { toast('無法清除'); return; }
          draftLocked = false; lockKind = '';
          draftSave(true);
        });
      } else if (kind === 'unread') btn('重新讀取', function () { if (!dirty || window.confirm('重新讀取會放棄這個畫面上未儲存的輸入，繼續？')) moduleView(id); });
      else if (kind === 'pending' || kind === 'jbad') {
        btn('下載原文', draftRawDownload); // 按下時重新讀取目前的草稿原文（v1.0.5 複審 5）；草稿原文（可能已損壞或由其他寫入產生）先可保存（v1.0.5 複審 3 後）
        btn('前往設定', function () { location.hash = '#/settings'; });
      }
      else if (kind === 'hold') { /* 只能重新載入（畫面上方） */ }
      else btn('重試儲存', function () { draftSave(true); });
      dnote.appendChild(b);
    }
    function draftSave(tell) {
      if (draftLocked) { dirty = true; draftNote(lockKind); return false; }
      // 每次寫入前重新檢查（開啟後才發生的讀取失敗、還原未完成）；一旦暫停就維持到使用者處理（v1.0.5 複審 2）
      var dr2 = draftRead(m), g = draftGuard(m, dr2);
      if (g) { dr = dr2; draftLocked = true; lockKind = g; dirty = true; draftNote(g); return false; } // 提示列沿用觸發判斷的這次讀取結果（v1.0.5 複審 5）
      var ok = save('draft:' + id, v);
      dirty = !ok;
      draftNote(ok ? '' : 'fail');
      if (ok && tell) toast('已儲存');
      if (swUpd && swUpd.hold) return ok; // 確認流程中暫緩重新載入（v1.0.6 複審 2 R2-01）；流程結束後的儲存才依結果重新載入
      if (ok && swUpd && swUpd.reloadPending) location.reload(); // 新版已就緒、等輸入存好才重新載入
      return ok;
    }
    if (draftLocked) draftNote(lockKind);
    var layout = el('div', { class: 'mod' });
    var form = el('form', { class: 'form', autocomplete: 'off' });
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    var out = el('section', { class: 'out', 'aria-live': 'polite' });
    layout.appendChild(form); layout.appendChild(out);
    app.appendChild(layout);
    var bar = el('div', { class: 'sumbar' });
    app.appendChild(bar);
    bar.addEventListener('click', function () { out.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

    // 進階設定（f.adv）：收進可收合的區塊，平常用預設值；只改顯示位置，數值照常參與計算與分享（2026-12-13 使用者決定）
    var advOpen = m.fields.some(function (f) { return f.adv && f.k && (v.__bad[f.k] !== undefined || !sameVal(v[f.k], defVal(f))); });
    var advDet = null, advSum = null, advLast = '';
    function advKey(k) { return m.fields.some(function (f) { return f.adv && f.k === k && (!f.show || f.show(v)); }); }
    function advText() {
      var parts = [];
      m.fields.forEach(function (f) {
        if (!f.adv || !f.k || (f.show && !f.show(v))) return;
        if (v.__bad[f.k] !== undefined) { parts.push(f.label + ' 格式錯誤'); return; }
        if (f.dep && !isFinite(v[f.dep]) && v.__bad[f.dep] === undefined) return; // 依附欄位（例如允許電壓降依單程長度）：前者未填時不採用，不列
        if (f.t === 'num') { if (isFinite(v[f.k])) { var u = SC.share.unitOf(f, v); parts.push(f.label + ' ' + v[f.k] + (u ? ' ' + u : '')); } else parts.push(f.label.replace('（選填）', '') + ' 未填'); return; }
        var o = (typeof f.opts === 'function' ? f.opts(v) : f.opts || []).filter(function (x) { return x[0] === v[f.k]; })[0];
        parts.push(o ? (f.short ? f.short + ' ' : '') + o[1] : f.label + ' 未選');
      });
      return '進階設定：' + parts.join('、');
    }

    function buildForm() {
      form.innerHTML = '';
      coefStat = null;
      if (advDet) advOpen = advDet.open; // toggle 事件是非同步的：重建前直接讀目前狀態
      advDet = advSum = null;
      var advBody = null;
      if (m.coef && SC.coef) form.appendChild(coefPick());
      m.fields.forEach(function (f) {
        if (f.show && !f.show(v)) return;
        var host = form;
        if (f.adv) {
          if (!advDet) {
            advDet = el('details', { class: 'advset' });
            if (advOpen) advDet.open = true;
            advSum = el('summary', { class: 'advsum' }, '');
            advDet.appendChild(advSum);
            advBody = el('div', { class: 'advbody' });
            advDet.appendChild(advBody);
            (function (me) { me.addEventListener('toggle', function () { if (me === advDet) advOpen = me.open; }); })(advDet);
          }
          host = advBody;
        }
        if (f.t === 'h') { host.appendChild(el('h3', { class: 'sec' }, esc(f.label))); return; }
        var row = el('div', { class: 'fld' + (f.t === 'rows' ? ' wide' : '') });
        var idf = 'f_' + f.k;
        row.appendChild(el('label', { for: idf, class: 'lab' }, esc(f.label)));
        var ctrl;
        if (f.t === 'num') {
          var unit = SC.share.unitOf(f, v); // 單位可隨選項變動（函式或 '@unit'）
          ctrl = el('div', { class: 'numwrap' });
          var badTxt = v.__bad[f.k];
          var inp = el('input', { id: idf, type: 'text', inputmode: 'decimal', enterkeyhint: 'next', value: badTxt !== undefined ? badTxt : isFinite(v[f.k]) ? (f.raw && typeof v.__raw[f.k] === 'string' && E.parseNum(v.__raw[f.k]) === v[f.k] ? v.__raw[f.k] : String(v[f.k])) : '' });
          if (badTxt !== undefined) markBad(inp, NaN);
          inp.addEventListener('input', function () { var x = E.parseNum(inp.value); v[f.k] = x; if (f.raw) { if (isFinite(x)) v.__raw[f.k] = inp.value; else delete v.__raw[f.k]; } setBad(v.__bad, f.k, inp.value, x); markBad(inp, x); changed(f.k, false); });
          ctrl.appendChild(inp);
          if (unit) ctrl.appendChild(el('span', { class: 'unit' }, esc(unit)));
        } else if (f.t === 'seg') {
          ctrl = el('div', { class: 'seg' + (f.icon ? ' ico' : ''), role: 'radiogroup', id: idf });
          var segOpts = typeof f.opts === 'function' ? f.opts(v) : f.opts;
          // 選項隨其他欄位變動（如探測器種別）：原值不在選項內時改為預設值或第一項
          if (typeof f.opts === 'function' && segOpts.length && !segOpts.some(function (o) { return o[0] === v[f.k]; })) {
            v[f.k] = segOpts.some(function (o) { return o[0] === f.def; }) ? f.def : segOpts[0][0];
          }
          segOpts.forEach(function (o) {
            // f.icon：明確標示附圖的欄位（貼法）才畫圖示（程式產生的固定 SVG），文字標籤保留
            var b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(v[f.k] === o[0]), class: v[f.k] === o[0] ? 'on' : '' }, f.icon ? f.icon(o[0]) + '<span>' + esc(o[1]) + '</span>' : esc(o[1]));
            // 有預設值的欄位（構材、受力等）必須擇一，不可取消；其餘是非題可再按一次清除
            b.addEventListener('click', function () { var nv = (v[f.k] === o[0] && f.def === undefined) ? '' : o[0]; if (nv === v[f.k]) return; if (!presetKeep(f, nv, nv === '' ? '（未選）' : o[1])) return; v[f.k] = nv; changed(f.k, true); });
            ctrl.appendChild(b);
          });
        } else if (f.t === 'multi') {
          // 複選：可勾多項；f.exclusive 為互斥選項（例如「確認無下列情形」）
          if (!Array.isArray(v[f.k])) v[f.k] = v[f.k] ? [v[f.k]] : [];
          ctrl = el('div', { class: 'seg multi', role: 'group', id: idf });
          f.opts.forEach(function (o) {
            var on = v[f.k].indexOf(o[0]) >= 0;
            var b = el('button', { type: 'button', role: 'checkbox', 'aria-checked': String(on), class: on ? 'on' : '' }, esc(o[1]));
            b.addEventListener('click', function () {
              var arr = v[f.k].slice(), i = arr.indexOf(o[0]);
              if (i >= 0) arr.splice(i, 1);
              else if (o[0] === f.exclusive) arr = [o[0]];
              else { arr = arr.filter(function (x) { return x !== f.exclusive; }); arr.push(o[0]); }
              v[f.k] = arr; changed(f.k, true);
            });
            ctrl.appendChild(b);
          });
        } else if (f.t === 'rows') {
          ctrl = rowsCtrl(f);
        } else {
          var opts = f.t === 'bar' ? D.BAR_ORDER.map(function (b) { return [b, b + '（' + D.BARS[b].no + '）']; })
            : f.t === 'fc' ? D.FC_OPTIONS.map(function (x) { return [String(x), x + ' kgf/cm²']; })
            : f.t === 'fy' ? D.FY_OPTIONS.map(function (x) { return [String(x.v), x.label]; })
            : typeof f.opts === 'function' ? f.opts(v) : f.opts;
          ctrl = el('select', { id: idf });
          opts.forEach(function (o) { var op = el('option', { value: o[0] }, esc(o[1])); if (String(v[f.k]) === String(o[0])) op.selected = true; ctrl.appendChild(op); });
          if (opts.length && !opts.some(function (o) { return String(o[0]) === String(v[f.k]); })) { v[f.k] = opts[0][0]; }
          ctrl.addEventListener('change', function () {
            var nv = (f.t === 'fc' || f.t === 'fy') ? parseFloat(ctrl.value) : ctrl.value;
            var lab = (ctrl.options[ctrl.selectedIndex] || {}).text || String(nv);
            if (!presetKeep(f, nv, lab)) { ctrl.value = String(v[f.k]); return; } // 取消或不能另存：選項回到原值
            v[f.k] = nv; changed(f.k, true);
          });
        }
        row.appendChild(ctrl);
        var hint = typeof f.hint === 'function' ? f.hint(v) : f.hint; // 說明可隨選項變動（例如表 A-1 類別）
        if (hint) row.appendChild(el('div', { class: 'hint' }, esc(hint)));
        host.appendChild(row);
      });
      if (advDet) { advSum.textContent = advText(); form.appendChild(advDet); }
      var tools = el('div', { class: 'tools' });
      var clr = el('button', { type: 'button', class: 'btn ghost' }, '清除量測值');
      // 有內容可清時先確認；本機已存的內容先另存到備份 keep，另存失敗就不清除（v1.0.5 複審 9 R9-2）。
      // 「有內容可清」：在複本上做與下方相同的清除，結果與目前不同才算
      function clearOk() {
        var c = JSON.parse(JSON.stringify(v));
        m.fields.forEach(function (f) { if (f.k) c[f.k] = defVal(f); if (f.t === 'num' && typeof c[f.k] !== 'number') c[f.k] = NaN; }); c.__bad = {}; c.__raw = {}; delete c.__coef; (m.keep || []).forEach(function (kk) { delete c[kk]; });
        // 沒有可清除的內容：直接結束、不儲存（原本會照樣呼叫 changed() 儲存，上次存檔失敗時可能不經確認就覆寫已存的值；v1.0.5 複審 11）
        if (JSON.stringify(c) === JSON.stringify(v)) { toast('畫面上沒有可清除的量測值'); return false; }
        if (!window.confirm('清除「' + m.title + '」已輸入的量測值？\n已儲存的內容會先另存在暫存輸入備份中，可在設定頁按「下載暫存輸入備份原文」取得。')) return false;
        var dr = draftRead(m), g = draftGuard(m, dr);
        // 讀不到草稿或備份、或在保護狀態：不清除（讀取失敗可能只是暫時的，之後儲存重讀成功就會把清除寫回；v1.0.5 複審 10）
        if (g) { toast('未清除：「' + m.title + '」' + GUARD_MSG[g]); return false; }
        if (typeof dr.raw !== 'string') return true; // 本機沒有已存的內容：不必另存
        var ks = keepSave(m.id, dr.raw);
        if (ks) { toast('未清除：' + ks); return false; }
        return true;
      }
      clr.addEventListener('click', function () { if (!clearOk()) return; m.fields.forEach(function (f) { if (f.k) v[f.k] = defVal(f); if (f.t === 'num' && typeof v[f.k] !== 'number') v[f.k] = NaN; }); v.__bad = {}; v.__raw = {}; delete v.__coef; (m.keep || []).forEach(function (kk) { delete v[kk]; }); changed('', true); }); // 模組狀態欄位一併清除
      tools.appendChild(clr);
      form.appendChild(tools);
    }

    // 帶入係數組前：已有不同內容的欄位（含格式錯誤的輸入）會被取代或清空時，先列出確認，並把本機已存的原文另存到備份 keep；
    // 取消、確認期間開通收回或係數組被改、讀不到草稿或備份、另存失敗，都不帶入（v1.0.6 RR-2，比照清除量測值與帶入其他工具）
    // 共用：c 是套用後的複本；skip 不比對的欄位（使用者正在改的選項本身）；still() 確認後再核對（例如係數組未被改）
    // 畫面上有尚未儲存成功的輸入時先試著儲存，存不進去就不套用，避免只在畫面上的手填值被取代（v1.0.6 RR-2 複審前 L3）
    function replaceKeep(c, what, skip, verb, still) {
      // 流程中補存成功時不先重新載入（新版就緒）；結束後恢復，套用後的儲存成功才重新載入（v1.0.6 複審 1 F4）
      // 不動 reloadPending（另存失敗時 lostBakSet 須看得到並改為暫緩；v1.0.6 複審 2 R2-01），另以 hold 暫緩
      if (swUpd) swUpd.hold = true;
      try { return replaceKeep0(c, what, skip, verb, still); } finally { if (swUpd) swUpd.hold = false; }
    }
    function replaceKeep0(c, what, skip, verb, still) {
      var lost = m.fields.filter(function (f) { if (!f.k || skip.indexOf(f.k) >= 0) return false; var o = valText(m, f.k, v); return o !== '' && o !== valText(m, f.k, c); });
      if (!lost.length) return true;
      var g0 = draftGuard(m, draftRead(m)); // 先確認能另存，再詢問（不先問了才拒絕）
      if (g0) { toast('未' + verb + '：「' + m.title + '」' + GUARD_MSG[g0]); return false; }
      if (dirty && !draftSave(false)) { toast('未' + verb + '：畫面上有尚未儲存成功的輸入，請先處理上方的儲存提示'); return false; }
      if (!window.confirm(what + '會取代下列已有的內容：\n' + lost.map(function (f) { var n = valText(m, f.k, c); return '・' + fieldLabel(m, f.k) + '：' + cut(valText(m, f.k, v)) + ' → ' + (n === '' ? '（清空）' : cut(n)); }).join('\n') + '\n原本的內容會先另存在暫存輸入備份中。確定' + verb + '？')) return false;
      if (!canOpenM(m)) { licLost(); return false; } // 確認期間開通可能已收回
      if (still && !still()) return false;
      var dr = draftRead(m), g = draftGuard(m, dr);
      if (g) { toast('未' + verb + '：「' + m.title + '」' + GUARD_MSG[g]); return false; }
      if (dirty) { toast('未' + verb + '：畫面上有尚未儲存成功的輸入，請先處理上方的儲存提示'); return false; }
      if (typeof dr.raw !== 'string') return true; // 本機沒有已存的內容：不必另存
      var ks = keepSave(m.id, dr.raw);
      if (ks) { toast('未' + verb + '：' + ks); return false; }
      return true;
    }
    function coefKeep(set) {
      var c = Object.assign({}, v); c.__bad = Object.assign({}, v.__bad);
      SC.coef.applyTo(set, c);
      return replaceKeep(c, '帶入「' + cut(set.name) + '」', [], '帶入', function () {
        if (!coefOk()) { licLost(); return false; }
        var again = coefRead(), s2 = again.sets ? again.sets.filter(function (x) { return x.id === set.id; })[0] : null;
        if (!s2 || JSON.stringify(s2) !== JSON.stringify(set)) { toast('係數組已變更，未帶入，請重新選擇'); return false; }
        return true;
      });
    }
    // 會依選項帶入預設值的欄位（m.guard，例如水槽容量的建築物類別、洩水坡度的用途）：取代手填值前同樣先確認、另存（v1.0.6 M1、M2）
    // 限制：複本為淺層複製（列表陣列共用），且不重現 changed() 的 estClear、touched；只對 onChange 只改主欄位值（不改列表、不依 estClear）的模組宣告 guard
    function presetKeep(f, nv, label) {
      if (!m.guard || m.guard.indexOf(f.k) < 0 || !m.onChange) return true;
      var c = Object.assign({}, v); c.__bad = Object.assign({}, v.__bad); c.__raw = Object.assign({}, v.__raw);
      c[f.k] = nv; m.onChange(c, f.k);
      return replaceKeep(c, fieldLabel(m, f.k) + '改為「' + cut(label) + '」', [f.k], '變更');
    }
    // 帶入係數組（4b）：只改係數白名單欄位；面積、開口、厚度不動
    function coefPick() {
      var row = el('div', { class: 'fld coefpick' });
      var st = coefRead(), list = st.sets ? st.sets.filter(function (x) { return x.kind === m.coef; }) : [];
      row.appendChild(list.length ? el('label', { for: 'f___coef', class: 'lab' }, '帶入係數組') : el('span', { class: 'lab' }, '帶入係數組'));
      if (st.state !== 'ok' && st.state !== 'empty') row.appendChild(el('div', { class: 'hint' }, '係數表讀取失敗（' + esc(SC.coef.STATE[st.state]) + '），請到「材料係數表」查看。'));
      else if (!list.length) row.appendChild(el('div', { class: 'hint' }, '尚無' + esc(SC.coef.KINDS[m.coef].title) + '係數組。'));
      else {
        var s = el('select', { id: 'f___coef' });
        s.appendChild(el('option', { value: '' }, '— 選擇係數組 —'));
        list.forEach(function (x) { var op = el('option', { value: x.id }); op.textContent = x.name; s.appendChild(op); });
        s.addEventListener('change', function () {
          // 開通已收回（畫面保留中）：不帶入（v1.0.5 複審 7 後子代理）
          if (!canOpenM(m) || !coefOk()) { s.value = ''; licLost(); return; }
          // 選取時重讀本機資料，用 id 取最新內容（其他分頁可能已修改或刪除）
          var now = coefRead(), id = s.value, set = now.sets ? now.sets.filter(function (x) { return x.id === id; })[0] : null;
          if (!set) { toast('這個係數組已不存在或係數表無法讀取，請重新選擇'); changed('', true); return; }
          if (!coefKeep(set)) { s.value = ''; return; }
          v.__coef = SC.coef.applyTo(set, v);
          changed('', true);
          // 依實際儲存結果提示（另存用掉空間時，新內容可能存不進去；v1.0.6 L4）
          toast(dirty ? '已帶入「' + set.name + '」，但尚未儲存，請處理上方的儲存提示' : '已帶入「' + set.name + '」');
        });
        row.appendChild(s);
      }
      coefStat = el('div', { class: 'hint coefstat' });
      row.appendChild(coefStat);
      if (coefOk()) row.appendChild(el('a', { class: 'hint coeflink', href: '#/coef' }, '管理材料係數表 ›'));
      return row;
    }

    function rowsCtrl(f) {
      if (!Array.isArray(v[f.k])) v[f.k] = JSON.parse(JSON.stringify(f.def || []));
      var cols = f.cols.filter(function (c) { return !c.show || c.show(v); });
      var box = el('div', { class: 'rows' });
      var head = el('div', { class: 'rrow head' });
      cols.forEach(function (c) { head.appendChild(el('span', { style: 'flex:' + c.w }, esc(c.label))); });
      head.appendChild(el('span', { class: 'rx' }, ''));
      box.appendChild(head);
      v[f.k].forEach(function (rw, idx) {
        var r = el('div', { class: 'rrow' });
        cols.forEach(function (c) {
          if (c.t === 'sel') {
            var s = el('select', { style: 'flex:' + c.w, 'aria-label': c.label + ' 第' + (idx + 1) + '列' });
            if (rw[c.k] === undefined || !c.opts.some(function (o) { return o[0] === rw[c.k]; })) rw[c.k] = c.opts[0][0];
            c.opts.forEach(function (o) { var op = el('option', { value: o[0] }, esc(o[1])); if (o[0] === rw[c.k]) op.selected = true; s.appendChild(op); });
            s.addEventListener('change', function () { rw[c.k] = s.value; changed(f.k, false); });
            r.appendChild(s);
            return;
          }
          var rbad = rw.__bad && rw.__bad[c.k];
          var inp = el('input', { type: 'text', inputmode: c.t === 'num' ? 'decimal' : 'text', style: 'flex:' + c.w, 'aria-label': c.label + ' 第' + (idx + 1) + '列',
            value: rbad !== undefined ? rbad : rw[c.k] === undefined || rw[c.k] === null || (typeof rw[c.k] === 'number' && !isFinite(rw[c.k])) ? '' : String(rw[c.k]) });
          if (rbad !== undefined) markBad(inp, NaN);
          inp.addEventListener('input', function () {
            if (c.t === 'num') { var x = E.parseNum(inp.value); rw[c.k] = inp.value.trim() === '' ? null : x; if (!rw.__bad) rw.__bad = {}; setBad(rw.__bad, c.k, inp.value, x); markBad(inp, x); }
            else rw[c.k] = inp.value;
            changed(f.k, false);
          });
          r.appendChild(inp);
        });
        var del = el('button', { type: 'button', class: 'rx', 'aria-label': '刪除第' + (idx + 1) + '列' }, '✕');
        // 有量測值（含格式錯誤的輸入）的列先確認再刪，避免誤觸就刪除並自動儲存（v1.0.5 複審 11）
        del.addEventListener('click', function () {
          var has = f.cols.some(function (c) { // 含目前未顯示的欄位（切換方法後隱藏但保留的值；v1.0.5 複審 11 子代理）
             return c.t === 'num' && ((typeof rw[c.k] === 'number' && isFinite(rw[c.k])) || (rw.__bad && typeof rw.__bad[c.k] === 'string' && rw.__bad[c.k] !== '')); });
          if (has && !window.confirm('刪除第 ' + (idx + 1) + ' 列' + (rw.name ? '（' + cut(rw.name) + '）' : '') + '與其量測值？')) return;
          v[f.k].splice(idx, 1); changed(f.k, true);
        });
        r.appendChild(del);
        box.appendChild(r);
      });
      var add = el('button', { type: 'button', class: 'btn ghost' }, esc(f.addLabel || '＋ 新增測點'));
      add.addEventListener('click', function () {
        if (v[f.k].length >= ROWS_MAX) { toast('每個列表最多 ' + ROWS_MAX + ' 列'); return; } // 與讀取端的上限相同，避免存了之後讀不回（v1.0.5 複審 1）
        if (f.newRow) { v[f.k].push(JSON.parse(JSON.stringify(f.newRow))); changed(f.k, true); return; }
        var last = v[f.k][v[f.k].length - 1]; var nm = last && last.name ? nextName(last.name) : 'P' + (v[f.k].length + 1);
        v[f.k].push({ name: nm }); changed(f.k, true);
      });
      box.appendChild(add);
      return box;
    }
    function nextName(n) { var c = n.charCodeAt(n.length - 1); if (/^[A-Y]$/.test(n)) return String.fromCharCode(c + 1); var mm = n.match(/^(.*?)(\d+)$/); return mm ? mm[1] + (parseInt(mm[2], 10) + 1) : n + '2'; }

    function changed(k, rebuild) {
      if (v.__est) {
        // 改相數或電壓：估算電流已不適用，一併清空電流（m.estClear）；改電流或清除量測值：只拿掉註記
        // 變更前註記必定有效（見載入處規則），所以註記裡的值就是變更前的值；欄位實際改變（不是 380 → 380.0）且電流仍是帶入值才清空
        var ec = m.estClear;
        if (ec && ec.on.indexOf(k) >= 0 && v[k] !== v.__est[k] && v.__est[ec.key] === v[ec.key] && v.__bad[ec.key] === undefined) { v[ec.key] = NaN; delete v.__bad[ec.key]; delete v.__raw[ec.key]; delete v.__est; rebuild = true; toast('已清空帶入的估算電流，請重新帶入或輸入'); }
        else if (k === '' || k === (ec && ec.key) || !estOk()) delete v.__est;
      }
      var touched = m.onChange ? m.onChange(v, k) : null;
      // 模組依變更自動填入的欄位（例如連續負載電流）：清掉該欄的錯誤輸入紀錄；不重建時直接更新畫面上的值（使用者正在輸入的欄位不動）
      if (Array.isArray(touched)) touched.forEach(function (tk) {
        delete v.__bad[tk]; delete v.__raw[tk];
        var ti = rebuild ? null : document.getElementById('f_' + tk);
        if (ti && ti !== document.activeElement) { ti.value = isFinite(v[tk]) ? String(v[tk]) : ''; markBad(ti, v[tk]); }
      });
      draftSave(false);
      if (rebuild) {
        var y = window.scrollY, act = document.activeElement && document.activeElement.id;
        buildForm(); window.scrollTo(0, y);
        if (act) { var a = document.getElementById(act); if (a) a.focus({ preventScroll: true }); }
        // 重建會移除原欄位，部分瀏覽器不發 focusout：依重建後的焦點同步輸入模式
        clearTimeout(typingTimer); typingTimer = setTimeout(syncTyping, 150);
      }
      compute();
    }

    // 開通收回、保留畫面：清掉舊結果（含分享與帶入其他工具），恢復時由 redraw 依目前輸入重算（v1.0.5 複審 8）
    function holdOut() {
      out.innerHTML = ''; out.appendChild(el('div', { class: 'banner st-na' }, '開通已收回，計算結果已清除；重新開通後依目前的輸入重新計算。'));
      bar.className = 'sumbar st-na'; bar.textContent = '開通已收回';
    }
    function compute() {
      // 每次計算前重新判斷到期（草稿已在 changed 存下）。不能計算時先清掉畫面上的舊結果並標記 held：
      // 換頁事件尚未處理（網址已是開通頁）時 licLost 不會保留畫面，取消離開後舊結果仍不可沿用；恢復時 markView 依目前輸入重算（v1.0.5 複審 9 R8-2）
      if (!canOpenM(m)) { holdOut(); view.held = true; licLost(); return; }
      var r, vv = M.visible(m, v); // 隱藏（不適用）欄位不參與判定
      try { r = m.run(m.prep ? m.prep(vv) : vv); if (m.coef && v.__coef && SC.coef) r = SC.coef.annotate(v.__coef, vv, r); }
      catch (e) { out.innerHTML = '<div class="banner st-na">輸入不完整，請檢查各欄位</div>'; // 不顯示例外內容（v1.0.5）
         bar.className = 'sumbar st-na'; bar.textContent = '輸入不完整'; return; }
      if (coefStat) coefStat.textContent = v.__coef ? SC.coef.statusText(v.__coef, v) : '';
      var nBad = M.badCount(m, v);
      if (nBad && m.calc && !m.judge) { // 計算工具：有錯誤輸入時不顯示計算結果，避免以缺漏值算出誤導的數字（含判定之計算工具走下方判定路徑：保留已能判定之不合格）
        r = { overall: 'na', noShare: true, items: [{ key: '_bad', label: '輸入格式錯誤', status: 'na', unit: '', note: '有 ' + nBad + ' 個欄位不是有效數字（紅框），請修正後重新計算', basis: '', tolNote: '', op: '' }] };
      } else if (nBad) { // 有可見欄位格式錯誤：加一筆待輸入，整體不得顯示合格
        var items = [{ key: '_bad', label: '輸入格式錯誤', status: 'na', unit: '', note: '有 ' + nBad + ' 個欄位不是有效數字（紅框），修正前不判定' + (r.ref === true ? '是否達參考值' : '合格'), basis: '', tolNote: '', op: '' }].concat(r.items);
        r = Object.assign({}, r, { items: items, overall: E.overall(items) });
      }
      var estTxt = estOk() ? m.est(v.__est, v) : null;
      if (estTxt && r && Array.isArray(r.items)) r = Object.assign({}, r, { items: [{ key: '_est', label: '電流來源（估算）', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: estTxt }].concat(r.items) });
      // 模組提供的輸入狀態說明（m.note，例如連續負載電流是自動或手動填入）：放在結果最上方
      var mn = m.note ? m.note(v) : null;
      if (mn && r && Array.isArray(r.items)) r = Object.assign({}, r, { items: [{ key: '_note', label: mn.label, status: 'info', unit: '', basis: '', op: '', tolNote: '', note: mn.text }].concat(r.items) });
      if (advDet) {
        advSum.textContent = advText();
        // 進階設定裡的欄位待輸入或格式錯誤時自動展開，避免收合時找不到要改的欄位；
        // 項目名稱與欄位不同時看 fk（例如表四○ 要填保護額定）。同一個問題只展開一次，使用者收起後不再強制打開
        var need = [];
        r.items.forEach(function (i) { if (i.status === 'na') [].concat(i.fk || [], i.key).forEach(function (k) { if (advKey(k)) need.push(i.key + ':' + k); }); });
        m.fields.forEach(function (f) { if (f.adv && v.__bad[f.k] !== undefined) need.push('bad:' + f.k); });
        var sig = need.join(',');
        if (sig && sig !== advLast && !advDet.open) { advDet.open = true; advOpen = true; }
        advLast = sig;
      }
      renderResult(m, r, out, bar, vv);
    }
    buildForm(); compute();
    // 開通狀態改變時只重畫結果區（分享按鈕），不動輸入欄位（§5.3）
    modLic = { id: m.id, share: canShareM(m), redraw: compute, hold: holdOut };
  }

  function renderResult(m, r, out, bar, v) {
    var st = r.overall, summary = SC.share.overallSummary(r); // 與分享文字同一段（參考值判定改稱達／未達參考值）
    out.innerHTML = '';
    out.appendChild(el('div', { class: 'banner st-' + st }, esc(summary)));
    var figBox = el('div', { class: 'figbox' });
    try { figBox.innerHTML = m.fig(r, m.prep ? m.prep(v) : v); } catch (e) { figBox.innerHTML = '<p class="hint">圖面無法繪製，請檢查輸入</p>'; }
    out.appendChild(figBox);
    var extra = m.extra ? m.extra(r) : '';
    if (extra) out.appendChild(el('p', { class: 'extra' }, esc(extra)));
    var list = el('ul', { class: 'items' });
    r.items.forEach(function (i) {
      var li = el('li', { class: 'item st-' + i.status });
      var st2 = SC.share.stOf(i.status, i.ref === true), rq = i.ref === true ? '參考值' : '規定';
      var val = i.status === 'info' ? '' : i.status === 'calc' ? '<div class="val">結果 <b>' + esc(SC.calc.show(i)) + '</b></div>' : (i.op ? '<div class="val">實測 <b>' + fmt(i.measured, i.unit) + '</b>　' + esc(i.op) + '　' + rq + ' <b>' + fmt(i.required, i.unit) + '</b></div>'
        : (i.measured !== undefined ? '<div class="val">實測 <b>' + fmt(i.measured) + '</b>　' + rq + ' <b>' + fmt(i.required) + '</b></div>' : ''));
      li.innerHTML = '<div class="ih"><span class="chip">' + st2[1] + ' ' + st2[0] + '</span><span class="il">' + esc(i.label) + '</span></div>' + val +
        (i.note ? '<div class="note">' + esc(i.note) + '</div>' : '') +
        (i.basis ? '<div class="basis">依據：' + esc(i.basis) + '</div>' : '') +
        (i.tolNote && i.status !== 'info' && i.status !== 'calc' ? '<div class="basis">許可差：' + esc(i.tolNote) + '</div>' : '');
      list.appendChild(li);
    });
    out.appendChild(list);
    var nx = m.next ? m.next(r, v) : null, nm = nx && M.byId(nx.id);
    if (nm) out.appendChild(nextBox(nx, nm, m));
    if (!r.noShare) out.appendChild(canShareM(m) ? shareBar(m, r, v) : el('p', { class: 'hint sm' }, '「複製結果」與「分享」需開通任一範圍（機電、土建或共同）；<a href="#/lic">開通更多功能 ›</a>'));
    out.appendChild(el('p', { class: 'foot' }, moduleBasis(m) + (m.calc ? '。計算結果供參考，以設計圖說及廠商資料為準。' : '。現場輔助判定，以核定圖說及設計者意見為準。')));
    bar.className = 'sumbar st-' + st;
    bar.textContent = summary + '　看結果 ▼';
  }
  // 帶入其他工具：只改目標草稿中指定的欄位（並清掉這些欄位的格式錯誤與原始字串），其餘欄位保留
  function nextBox(nx, nm, from) {
    var box = el('div', { class: 'nextbox' });
    var b = el('button', { type: 'button', class: 'btn ghost' }, esc(nx.label) + ' ›');
    b.addEventListener('click', function () {
      if (from && !canOpenM(from)) { licLost(); return; } // 來源工具的開通已收回（畫面保留中）：不帶入（v1.0.5 複審 7 後子代理）
      if (!canOpenM(nm)) { toast('「' + nm.title + '」需開通'); return; }
      var dd = draftRead(nm), d = dd.saved, g = draftGuard(nm, dd);
      // 與模組頁同一套寫入保護：損壞、無法讀取、還原未完成都不覆寫（v1.0.5；複審 2 補上無法讀取與還原未完成）
      if (g) { toast('帶入失敗：「' + nm.title + '」' + GUARD_MSG[g] + '，請先開啟該項目處理'); return; }
      // 目標已有不同的值：列出會被取代的欄位先確認，並把目標原文另存到備份 keep，另存失敗就不帶入（v1.0.5 複審 9 R9-1）
      // 已存的值（含預設值：無法分辨是自動預填或使用者選回）只要會被取代就列出確認並另存（v1.0.5 複審 10；拿掉複審 9 子代理後加的預設值例外）
      var lost = Object.keys(nx.values).filter(function (k) { var o = valText(nm, k, d); return o !== '' && o !== valText(nm, k, newOnly(k)); });
      function newOnly(k) { var x = {}; x[k] = nx.values[k]; return x; }
      if (lost.length) {
        var lines = lost.map(function (k) { var nv = valText(nm, k, newOnly(k)); return '・' + fieldLabel(nm, k) + '：' + cut(valText(nm, k, d)) + ' → ' + (nv === '' ? '（清空）' : cut(nv)); });
        if (!window.confirm('帶入會取代「' + nm.title + '」已儲存的下列欄位：\n' + lines.join('\n') + '\n取代前的整份暫存輸入會先另存在備份中，可在設定頁按「下載暫存輸入備份原文」取得。確定帶入？')) return;
        if (from && !canOpenM(from)) { licLost(); return; } // 確認期間開通收回
        if (!canOpenM(nm)) { toast('「' + nm.title + '」需開通'); return; }
        var dd2 = draftRead(nm); // 確認後重讀：目標已變就中止
        if (draftGuard(nm, dd2) || dd2.raw !== dd.raw) { toast('「' + nm.title + '」的暫存輸入已變更，未帶入；請重新操作'); return; }
        var ks = keepSave(nm.id, dd.raw);
        if (ks) { toast('帶入失敗：' + ks + '，「' + nm.title + '」未變更'); return; }
      }
      Object.keys(nx.values).forEach(function (k) {
        d[k] = nx.values[k];
        if (d.__bad && typeof d.__bad === 'object') delete d.__bad[k];
        if (d.__raw && typeof d.__raw === 'object') delete d.__raw[k];
      });
      if (nx.est) d.__est = nx.est; else delete d.__est;
      (nm.keep || []).forEach(function (kk) { delete d[kk]; }); // 目的工具的狀態欄位（例如連續負載電流自動填入紀錄）不沿用上一案
      var sw = setCheck('sis:draft:' + nm.id, JSON.stringify(d));
      if (sw === 'no') { toast('帶入失敗：無法儲存（瀏覽器儲存空間可能已滿），「' + nm.title + '」未變更，請手動輸入'); return; }
      if (sw !== 'ok') { toast('無法確認是否已帶入，請開啟「' + nm.title + '」確認' + (lost.length ? '；帶入前的內容已另存在備份中' : '')); return; }
      location.hash = '#/m/' + nm.id;
      toast('已帶入「' + nm.title + '」');
    });
    box.appendChild(b);
    if (nx.note) box.appendChild(el('p', { class: 'hint sm' }, esc(nx.note)));
    return box;
  }
  // 草稿欄位的顯示文字（確認對話框用，純文字）：格式錯誤的原始字串優先；空值、NaN 為 ''；選項欄位顯示選項名稱
  // 格式錯誤的輸入存在 __bad（v1.0.5 複審 9 子代理：原本漏看，帶入時被當成空欄位而不確認、不另存）
  function valText(m, k, d) {
    if (d.__bad && typeof d.__bad === 'object' && typeof d.__bad[k] === 'string' && d.__bad[k] !== '') return d.__bad[k];
    // 判定用原始輸入：只在欄位宣告 raw、且解析後等於目前數值時採用（殘留或不符的 __raw 不可遮蔽實際值；v1.0.6 複審 1 F1）
    if (d.__raw && typeof d.__raw === 'object' && typeof d.__raw[k] === 'string' && d.__raw[k] !== '') {
      var fr = m.fields.filter(function (ff) { return ff.k === k; })[0];
      if (fr && fr.raw && typeof d[k] === 'number' && isFinite(d[k]) && E.parseNum(d.__raw[k]) === d[k]) return d.__raw[k];
    }
    var x = d[k];
    if (x === undefined || x === null || x === '' || (typeof x === 'number' && !isFinite(x))) return '';
    if (Array.isArray(x)) return x.some(function (y) { return y && typeof y === 'object'; }) ? x.length + ' 列' : x.join('、'); // 列表欄位只顯示列數
    var f = m.fields.filter(function (ff) { return ff.k === k; })[0];
    if (f && Array.isArray(f.opts)) { var o = f.opts.filter(function (oo) { return String(oo[0]) === String(x); })[0]; if (o) return String(o[1]); }
    return String(x);
  }
  function fieldLabel(m, k) { var f = m.fields.filter(function (ff) { return ff.k === k; })[0]; return f && f.label ? String(f.label) : k; }
  function cut(s) { s = String(s); return s.length > 40 ? s.slice(0, 40) + '…' : s; }
  // ---------- 結果分享 ----------
  // 文字在按鈕出現前就備好，點擊時直接呼叫（使用者手勢內）；取消不提示，失敗或不支援時顯示可全選的文字框
  function shareBar(m, r, v) {
    var txt = '';
    function fresh() { // 按下時才產生，時間為分享當下
      txt = SC.share.text(m, r, v, { app: window.SC_APP_NAME, version: window.SC_VERSION, basis: moduleBasis(m), slopeText: E.slopeText, time: new Date() });
      return txt;
    }
    var box = el('div', { class: 'sharebar' });
    var row = el('div', { class: 'sharebtns' });
    var manual = el('div', { class: 'sharemanual', hidden: '' });
    function showManual(msg) {
      if (!box.isConnected || !canShareM(m)) return; // 失敗回呼晚到：結果已清除或開通已收回時不顯示可複製的文字（v1.0.5 複審 8）
      manual.innerHTML = '';
      manual.appendChild(el('p', { class: 'hint' }, esc(msg)));
      var ta = el('textarea', { class: 'sharetext', readonly: '', rows: '8', 'aria-label': '結果文字' });
      ta.value = txt;
      manual.appendChild(ta);
      manual.hidden = false;
      try { ta.focus(); ta.select(); } catch (e) { /* 部分瀏覽器不允許 */ }
    }
    // 每次複製、分享前重新判斷（到期後不再提供）
    function still() { if (canShareM(m)) return true; if (LICS && LICS.gated(m)) licLost(); else { toast('開通已到期，無法複製或分享'); licApply(true); } return false; }
    var cp = el('button', { type: 'button', class: 'sharebtn' }, '⧉ 複製結果');
    cp.addEventListener('click', function () {
      if (!still()) return;
      fresh();
      if (navigator.clipboard && window.isSecureContext && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { toast('已複製，可貼到 LINE 等 App'); }, function () { showManual('無法自動複製，請長按下方文字全選後複製。'); });
      } else showManual('此環境不支援自動複製，請長按下方文字全選後複製。');
    });
    row.appendChild(cp);
    if (navigator.share) {
      var sh = el('button', { type: 'button', class: 'sharebtn' }, '⇪ 分享');
      sh.addEventListener('click', function () {
        if (!still()) return;
        navigator.share({ title: m.title, text: fresh() }).catch(function (e) {
          if (e && e.name === 'AbortError') return; // 使用者取消
          showManual('無法開啟分享，請長按下方文字全選後複製。');
        });
      });
      row.appendChild(sh);
    }
    box.appendChild(row);
    box.appendChild(manual);
    box.appendChild(el('p', { class: 'hint sm' }, '分享文字在手機內產生；送到 LINE 等 App 後，由該 App 傳送。'));
    return box;
  }
  // 非空白但無法解析為數字的輸入：標紅框，判定維持待輸入
  function setBad(map, k, text, x) { if (text.trim() !== '' && !isFinite(x)) map[k] = text; else delete map[k]; }
  function markBad(inp, x) { var bad = inp.value.trim() !== '' && !isFinite(x); inp.classList.toggle('bad', bad); if (bad) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid'); }
  function toast(msg) { var t = el('div', { class: 'toast', role: 'status' }, esc(msg)); document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2500); }

  // ---------- 材料係數表（4b，擴充規劃書 §18） ----------
  // 讀取：localStorage 本身也可能被瀏覽器禁用（存取時丟錯），一律回傳明確狀態
  function coefRead() { try { return SC.coef.read(window.localStorage); } catch (e) { return { state: 'error', reason: '瀏覽器不允許存取本機資料', raw: null }; } }
  // 所有寫入都先保留上一份係數表、成功才寫入（v1.0.5）；還原上一份也一樣（目前內容會成為新的上一份）
  function coefCommit(base, sets) { if (writeHold) return { ok: false, reason: HOLD_REASON }; try { return SC.coef.commitSafe(window.localStorage, base, sets); } catch (e) { return { ok: false, reason: '瀏覽器不允許存取本機資料' }; } }
  function coefPrev() { try { return SC.coef.readPrev(window.localStorage); } catch (e) { return { state: 'error', raw: null }; } }
  function coefRestore(base, prevRaw) { if (writeHold) return { ok: false, reason: HOLD_REASON }; try { return SC.coef.restorePrev(window.localStorage, base, prevRaw); } catch (e) { return { ok: false, reason: '瀏覽器不允許存取本機資料' }; } }
  var HOLD_REASON = '本頁已暫停儲存（見畫面上方說明），係數表未變更；請重新載入後再操作';
  function tx(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; } // 使用者文字一律純文字
  function ymd(d) { var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()); }
  // 檔案存取集中在這裡（§12、§18.3、§18.3a）：下載 .json、分享 .txt（同內容）、選檔（不設 accept）
  var coefFile = {
    download: function (name, text, mime) {
      var u = URL.createObjectURL(new Blob([text], { type: mime || 'application/json' }));
      var a = el('a', { href: u, download: name }); a.hidden = true;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
    },
    // 用實際檔案物件測 canShare（.json 在 Chromium 會被拒，所以送 .txt）；不支援回傳 null
    shareable: function (name, text) {
      try { if (!navigator.share || !navigator.canShare || typeof File !== 'function') return null; var f = new File([text], name, { type: 'text/plain' }); return navigator.canShare({ files: [f] }) ? f : null; } catch (e) { return null; }
    },
    share: function (f) { return navigator.share({ files: [f], title: '材料係數表' }); },
    pick: function (onText, onMsg) {
      var inp = el('input', { type: 'file', class: 'coeffile' }); inp.hidden = true;
      document.body.appendChild(inp);
      var done = false;
      function end() { done = true; setTimeout(function () { inp.remove(); }, 0); }
      inp.addEventListener('cancel', function () { if (!done) { end(); onMsg('未選擇檔案。'); } });
      inp.addEventListener('change', function () {
        var file = inp.files && inp.files[0]; end();
        if (!file) { onMsg('未選擇檔案。'); return; }
        if (file.size > SC.coef.MAX_BYTES) { onMsg('檔案超過 256 KB，不是材料係數表檔案。'); return; }
        var rd = new FileReader();
        rd.onload = function () { onText(String(rd.result), file.name); };
        rd.onerror = function () { onMsg('讀不到檔案（雲端檔案可能需要連線後再試）。'); };
        rd.readAsText(file, 'utf-8');
      });
      inp.click();
    }
  };
  function coefUnit(kind, k) {
    var mod = M.byId(SC.coef.KINDS[kind].mod), f = mod && mod.fields.filter(function (x) { return x.k === k; })[0];
    return f && typeof f.unit === 'string' ? f.unit : '';
  }
  function coefSummary(set) {
    var F = SC.coef.FIELDS[set.kind];
    return Object.keys(F).filter(function (k) { return Object.prototype.hasOwnProperty.call(set.fields, k); }).map(function (k) {
      var x = set.fields[k];
      return F[k].label + ' ' + (F[k].str ? SC.calc.MAT.LAY[x].name : String(x) + (coefUnit(set.kind, k) ? ' ' + coefUnit(set.kind, k) : ''));
    }).join('、');
  }
  function coefView() {
    if (swReloadIfPending(true)) return; // 係數表存好或還原後重畫（舊表單即將移除，不看 coefBusy）：新版已就緒且延後中就重新載入（v1.0.5 複審 2、3）
    //   會呼叫 coefView 的入口（換頁、存好、刪除、還原、匯入、重新載入鈕）在表單開著時都已先確認放棄（R4）
    if (licBlocked('材料係數表', coefOk)) return; // 未開通：直接輸入網址也轉到開通頁（§4.1）
    setTitle('材料係數表', true);
    app.innerHTML = '';
    var CF = SC.coef, st = coefRead();
    // 每次寫入、匯入、匯出前重新判斷；到期就離開本頁（已存的係數表保留，選檔後才到期的匯入不寫入）
    function still() { if (coefOk()) return true; licLost(); return false; }
    var page = el('div', { class: 'coef' });
    app.appendChild(page);
    var msg = el('div', { class: 'coefmsg', role: 'alert' }); msg.hidden = true;
    // 會關閉編輯表單或匯入預覽的動作：表單開著就先確認（R4；v1.0.5 複審 6 後子代理盤點）
    function discardOk(what) { return !coefBusy() || window.confirm('正在編輯或預覽的內容尚未儲存，' + what + '會關閉。要繼續嗎？'); }
    function say(t, retry) {
      msg.innerHTML = ''; msg.appendChild(tx('p', '', t));
      if (retry) { var b = el('button', { type: 'button', class: 'btn ghost' }, '重新載入係數表'); b.addEventListener('click', function () { if (discardOk('重新載入係數表')) coefView(); }); msg.appendChild(b); }
      msg.hidden = false; msg.scrollIntoView({ block: 'nearest' });
    }
    page.appendChild(el('p', { class: 'hint' }, '把常用的產品規格與係數（磁磚與木地板尺寸、塗佈率、自訂砂漿配比、損耗率等）存成係數組，在「材料用量」各項目上方「帶入係數組」。施作面積、開口、厚度每個現場不同，不存進係數組。'));
    page.appendChild(el('p', { class: 'hint coefwarn' }, '係數表只存在這台裝置的這個瀏覽器（或主畫面 App），手機可能在空間不足時清除網站資料，建議定期「下載 JSON」備份；設定頁「清除各模組暫存輸入」不會清除係數表。'));
    page.appendChild(msg);
    if (st.state !== 'ok' && st.state !== 'empty') {
      page.appendChild(tx('div', 'banner st-na', '係數表讀取失敗，未變更（' + CF.STATE[st.state] + '）：' + (st.reason || '')));
      page.appendChild(el('p', { class: 'hint' }, '原資料保留不動，這個狀態下不能新增、修改或匯入。可先匯出原始內容保存，再洽詢處理。'));
      if (typeof st.raw === 'string') {
        var rb = el('button', { type: 'button', class: 'btn ghost' }, '匯出原始內容');
        rb.addEventListener('click', function () { if (still()) coefFile.download('材料係數表_原始內容_' + ymd(new Date()) + '.txt', st.raw, 'text/plain'); });
        page.appendChild(rb);
      }
      return;
    }
    var sets = st.sets, base = st.raw;
    var pickSeq = 0; // 只有最新一次選檔的讀取結果能更新預覽（較早選的慢檔讀完不蓋掉較新的預覽）
    function live() { return page.isConnected && location.hash === '#/coef'; } // 讀檔途中已離開本頁：不再動畫面
    function store(newSets, okMsg) {
      if (!still()) return false;
      var r = coefCommit(base, newSets);
      if (r.ok) { toast(okMsg); coefView(); return true; }
      say(r.reason, r.stale);
      return false;
    }
    // 工具列
    var bar = el('div', { class: 'coefbar' });
    var bAdd = el('button', { type: 'button', class: 'btn' }, '＋ 新增係數組');
    bAdd.addEventListener('click', function () { if (discardOk('開啟新增表單')) openEditor(null); });
    var bDl = el('button', { type: 'button', class: 'btn ghost' }, '下載 JSON');
    // 匯出前重讀：其他分頁改過就先重新載入，不匯出畫面上的舊清單
    function fresh() { var c = coefRead(); if (c.raw === base) return true; say('本機係數表已在其他分頁變更，請重新載入後再匯出。', true); return false; }
    bDl.addEventListener('click', function () { if (still() && fresh()) coefFile.download(CF.fileName(new Date(), 'json'), CF.exportText(sets)); });
    var bIn = el('button', { type: 'button', class: 'btn ghost' }, '匯入檔案'), bSh = null;
    bIn.addEventListener('click', function () { if (!still()) return; msg.hidden = true; var my = ++pickSeq; coefFile.pick(function (text, fname) { if (live() && my === pickSeq) preview(text, fname); }, function (t) { if (live() && my === pickSeq) say(t); }); });
    bar.appendChild(bAdd); bar.appendChild(bDl);
    if (coefFile.shareable(CF.fileName(new Date(), 'txt'), CF.exportText(sets))) {
      bSh = el('button', { type: 'button', class: 'btn ghost' }, '分享檔案');
      bSh.addEventListener('click', function () {
        if (!still() || !fresh()) return;
        var f = coefFile.shareable(CF.fileName(new Date(), 'txt'), CF.exportText(sets));
        if (!f) { say('此裝置無法分享檔案，請改用「下載 JSON」。'); return; }
        coefFile.share(f).catch(function (e) { if (e && e.name === 'AbortError') return; say('無法分享檔案，請改用「下載 JSON」。'); });
      });
      bar.appendChild(bSh);
    }
    bar.appendChild(bIn);
    page.appendChild(bar);
    // 上一份係數表（每次新增、修改、刪除、匯入前自動保留，只留一份）
    var prev = coefPrev();
    if (prev.state === 'ok' && prev.raw !== base) {
      var bPrev = el('button', { type: 'button', class: 'btn ghost' }, '還原上一份係數表（' + prev.sets.length + ' 組）');
      bPrev.addEventListener('click', function () {
        if (!still()) return;
        if (!window.confirm('以上一份係數表（' + prev.sets.length + ' 組）取代目前的係數表（' + sets.length + ' 組）？\n目前的內容會保留為上一份，可再還原回來。' + (coefBusy() ? '\n正在編輯或預覽的內容尚未儲存，還原後會關閉。' : ''))) return; // R4
        if (!still()) return; // 確認期間開通可能已到期（v1.0.5 複審 8）
        var r = coefRestore(base, prev.raw); // 只還原使用者確認的那一份（v1.0.5 複審 3）
        if (r.ok) { toast('已還原上一份係數表'); coefView(); return; }
        say(r.reason, r.stale);
      });
      page.appendChild(bPrev);
    }
    if (bSh) page.appendChild(el('p', { class: 'hint' }, '分享的檔案是 .txt（內容與 JSON 相同，部分手機不能分享 .json）；兩種檔案都能用「匯入檔案」選回。'));
    var work = el('div', { class: 'coefwork' }); // 編輯或匯入預覽
    page.appendChild(work);
    var listBox = el('div', { class: 'coeflist' });
    page.appendChild(listBox);

    // 清單（依類別分組）
    if (!sets.length) listBox.appendChild(el('p', { class: 'hint empty' }, '尚無係數組。按「新增係數組」建立，或「匯入檔案」匯入同事的係數表。'));
    CF.KIND_ORDER.forEach(function (kind) {
      var ks = sets.filter(function (x) { return x.kind === kind; });
      if (!ks.length) return;
      listBox.appendChild(tx('h3', 'sec', CF.KINDS[kind].title + '（' + ks.length + '）'));
      ks.forEach(function (set) {
        var card = el('div', { class: 'coefset' });
        card.appendChild(tx('div', 'cn', set.name));
        card.appendChild(tx('div', 'hint', '出處：' + (set.src || '未填') + (set.updated ? '　更新 ' + set.updated : '')));
        card.appendChild(tx('div', 'cf', coefSummary(set)));
        var btns = el('div', { class: 'coefbtns' });
        var be = el('button', { type: 'button', class: 'btn ghost' }, '編輯');
        be.addEventListener('click', function () { if (discardOk('開啟這一組的編輯')) openEditor(set); });
        var bd = el('button', { type: 'button', class: 'btn ghost' }, '刪除');
        bd.addEventListener('click', function () {
          if (!window.confirm('刪除係數組「' + set.name + '」？\n已帶入計算的數值不受影響。' + (coefBusy() ? '\n正在編輯或預覽的內容尚未儲存，刪除後會關閉。' : ''))) return; // R4
          store(sets.filter(function (x) { return x.id !== set.id; }), '已刪除');
        });
        btns.appendChild(be); btns.appendChild(bd);
        card.appendChild(btns);
        listBox.appendChild(card);
      });
    });

    // 新增、編輯
    function openEditor(old) {
      msg.hidden = true;
      work.innerHTML = '';
      var kind = old ? old.kind : 'tile', vals = {}, lay = '';
      var box = el('form', { class: 'form coefedit', autocomplete: 'off' });
      box.addEventListener('submit', function (e) { e.preventDefault(); });
      work.appendChild(box);
      function draw() {
        box.innerHTML = '';
        box.appendChild(tx('h3', 'sec', old ? '編輯係數組' : '新增係數組'));
        if (!old) {
          var kr = el('div', { class: 'fld' }); kr.appendChild(el('span', { class: 'lab' }, '類別'));
          var ks = el('div', { class: 'seg', role: 'radiogroup' });
          CF.KIND_ORDER.forEach(function (k) {
            var b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(k === kind), class: k === kind ? 'on' : '' }, esc(CF.KINDS[k].title));
            b.addEventListener('click', function () { if (k === kind) return; keep(); kind = k; vals = { cname: vals.cname, csrc: vals.csrc }; if (k === 'paint') vals.coats = '2'; lay = ''; draw(); });
            ks.appendChild(b);
          });
          kr.appendChild(ks); box.appendChild(kr);
        } else box.appendChild(tx('p', 'hint', '類別：' + CF.KINDS[kind].title));
        txtRow('cname', '名稱', CF.MAX_NAME, '例如產品型號、型錄名稱；同類別不可同名');
        txtRow('csrc', '出處（選填）', CF.MAX_SRC, '例如產品說明書、包裝標示');
        var F = CF.FIELDS[kind];
        Object.keys(F).forEach(function (k) {
          var sp = F[k];
          if (sp.str) { // 貼法：附圖按鈕，可不選、再按取消
            var r = el('div', { class: 'fld' }); r.appendChild(el('span', { class: 'lab' }, esc(sp.label) + '（選填）'));
            var sg = el('div', { class: 'seg ico', role: 'radiogroup' });
            SC.calc.MAT.LAY_CODES.forEach(function (c) {
              var b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(lay === c), class: lay === c ? 'on' : '' }, SC.calc.MAT.layIcon(c) + '<span>' + esc(SC.calc.MAT.LAY[c].name) + '</span>');
              b.addEventListener('click', function () { keep(); lay = lay === c ? '' : c; draw(); });
              sg.appendChild(b);
            });
            r.appendChild(sg); box.appendChild(r);
            return;
          }
          var row = el('div', { class: 'fld' });
          row.appendChild(el('label', { for: 'ce_' + k, class: 'lab' }, esc(sp.label) + (sp.req ? '' : '（選填）')));
          var w = el('div', { class: 'numwrap' });
          var inp = el('input', { id: 'ce_' + k, type: 'text', inputmode: 'decimal', 'data-k': k });
          inp.value = vals[k] !== undefined ? vals[k] : '';
          w.appendChild(inp);
          var u = coefUnit(kind, k); if (u) w.appendChild(el('span', { class: 'unit' }, esc(u)));
          row.appendChild(w);
          if (k === 'j') row.appendChild(el('div', { class: 'hint' }, '無縫填 0'));
          box.appendChild(row);
        });
        var tb = el('div', { class: 'tools' });
        var bs = el('button', { type: 'button', class: 'btn' }, '儲存');
        bs.addEventListener('click', submit);
        var bc = el('button', { type: 'button', class: 'btn ghost' }, '取消');
        bc.addEventListener('click', function () { work.innerHTML = ''; msg.hidden = true; swReloadIfPending(); });
        tb.appendChild(bs); tb.appendChild(bc); box.appendChild(tb);
      }
      function txtRow(id, label, max, hint) {
        var r = el('div', { class: 'fld' });
        r.appendChild(el('label', { for: 'ce_' + id, class: 'lab' }, esc(label)));
        var i = el('input', { id: 'ce_' + id, type: 'text', maxlength: String(max * 2) });
        i.value = vals[id] !== undefined ? vals[id] : '';
        r.appendChild(i); r.appendChild(el('div', { class: 'hint' }, esc(hint)));
        box.appendChild(r);
      }
      // 重畫前保留已輸入的文字
      function keep() { Array.prototype.forEach.call(box.querySelectorAll('input'), function (i) { vals[i.id.slice(3)] = i.value; }); }
      function submit() {
        keep();
        var F = CF.FIELDS[kind], fields = {}, bad = [];
        Object.keys(F).forEach(function (k) {
          if (F[k].str) { if (lay) fields[k] = lay; return; }
          var t = String(vals[k] === undefined ? '' : vals[k]).trim();
          if (t === '') return;
          var x = E.parseNum(t);
          if (!isFinite(x)) bad.push(F[k].label); else fields[k] = x;
        });
        if (bad.length) { say('不是有效數字：' + bad.join('、')); return; }
        var c = CF.cleanSet({ kind: kind, name: vals.cname || '', src: vals.csrc || '', fields: fields });
        if (c.err) { say('無法儲存：' + c.err + '。'); return; }
        var set = c.set;
        if (old) set.id = old.id;
        set.updated = ymd(new Date()).replace(/^(\d{4})(\d{2})/, '$1-$2-'); // 當地日期 YYYY-MM-DD
        if (sets.some(function (x) { return x.kind === set.kind && x.name === set.name && (!old || x.id !== old.id); })) { say('同類別已有同名的係數組，請換一個名稱。'); return; }
        var next = old ? sets.map(function (x) { return x.id === old.id ? set : x; }) : sets.concat([set]);
        if (next.length > CF.MAX_SETS) { say('係數組已達上限 ' + CF.MAX_SETS + ' 組，請先刪除不用的。'); return; }
        store(next, old ? '已更新' : '已新增');
      }
      if (old) {
        vals.cname = old.name; vals.csrc = old.src;
        Object.keys(old.fields).forEach(function (k) { if (CF.FIELDS[kind][k].str) lay = old.fields[k]; else vals[k] = String(old.fields[k]); });
      }
      draw();
      box.scrollIntoView({ block: 'start' });
    }

    // 匯入預覽：先列出再寫入；預覽當時的本機內容存為 base，執行時本機已被改過就要求重新預覽
    function preview(text, fname) {
      if (!still()) return;
      if (work.querySelector('.coefedit') && !window.confirm('正在編輯係數組，顯示匯入預覽會放棄未儲存的編輯內容，要繼續嗎？')) return;
      var imp = CF.parseImport(text);
      work.innerHTML = '';
      if (imp.err) { say('無法匯入所選檔案：' + imp.err + '。'); return; } // 錯誤訊息不顯示檔名（v1.0.5）
      var cur = coefRead();
      if (cur.state !== 'ok' && cur.state !== 'empty') { coefView(); return; }
      var pBase = cur.raw, local = cur.sets, mode = 'merge';
      var box = el('div', { class: 'coefimp' });
      work.appendChild(box);
      function draw() {
        box.innerHTML = '';
        box.appendChild(tx('h3', 'sec', '匯入預覽：' + fname));
        box.appendChild(tx('p', '', '檔案共 ' + imp.entries.length + ' 組：有效 ' + imp.nOk + ' 組' + (imp.nBad ? '、無效 ' + imp.nBad + ' 組' : '') + '。'));
        var sg = el('div', { class: 'seg', role: 'radiogroup' });
        [['merge', '合併'], ['replace', '取代全部']].forEach(function (o) {
          var b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(mode === o[0]), class: mode === o[0] ? 'on' : '' }, o[1]);
          b.addEventListener('click', function () { if (mode !== o[0]) { mode = o[0]; draw(); } });
          sg.appendChild(b);
        });
        box.appendChild(sg);
        var plan = mode === 'merge' ? CF.planMerge(local, imp) : CF.planReplace(local, imp), can = true, need = null;
        function kn(x) { return (CF.KINDS[x.kind] ? CF.KINDS[x.kind].title + '／' : '') + x.name; } // 類別＋名稱（不同類別可同名）
        function names(a, f) { return a.map(f || kn).join('、'); }
        function line(t, a, f) { box.appendChild(tx('p', 'coefline', t + (a && a.length ? '：' + names(a, f) : ''))); }
        // 拒絕列只列筆次、類別與固定錯誤訊息，不顯示檔案中的組名（v1.0.5 複審 1）
        function rejLine() { if (plan.rej.length) line('拒絕 ' + plan.rej.length + ' 組', plan.rej, function (e) { return '第 ' + (e.idx + 1) + ' 組' + (own(CF.KINDS, e.kind) ? '（' + CF.KINDS[e.kind].title + '）' : '') + '（' + e.err + '）'; }); }
        if (mode === 'merge') {
          line('新增 ' + plan.add.length + ' 組', plan.add);
          line('同名覆蓋 ' + plan.over.length + ' 組', plan.over, function (o) { return kn(o.set); });
          // 同名覆蓋逐欄列出差異（v1.0.5）
          plan.over.forEach(function (o) {
            box.appendChild(tx('p', 'coefline coefdiff', '　' + kn(o.set) + '：' + (o.diff.length ? o.diff.map(function (d) { return d.label + ' ' + d.from + ' → ' + d.to; }).join('；') : '內容相同')));
          });
          line('本機保留 ' + plan.keep.length + ' 組', plan.keep);
          rejLine();
          if (!plan.allOk) { box.appendChild(tx('p', 'coeferr', '檔案有無效或重複的係數組，整份不匯入；請修正檔案後再匯入。')); can = false; }
          else if (!plan.add.length && !plan.over.length) { box.appendChild(tx('p', 'coeferr', '沒有可匯入的係數組。')); can = false; }
          if (plan.tooMany) { box.appendChild(tx('p', 'coeferr', '合併後共 ' + plan.total + ' 組，超過上限 ' + CF.MAX_SETS + ' 組，不能匯入。')); can = false; }
          if (plan.over.length && can) need = '我已核對上列差異，以檔案內容覆蓋同名的 ' + plan.over.length + ' 組（覆蓋前會保留上一份係數表，可還原）';
        } else {
          if (!plan.allOk) { rejLine(); box.appendChild(tx('p', 'coeferr', '檔案有無效或重複的係數組，整份不匯入；請修正檔案後再匯入。')); can = false; }
          else {
            line('匯入 ' + plan.add.length + ' 組', plan.add);
            line('刪除本機 ' + plan.del.length + ' 組', plan.del);
            if (plan.empty) need = '檔案沒有任何係數組，我了解會清空本機係數表';
            else if (plan.del.length) need = '我了解會刪除本機上列 ' + plan.del.length + ' 組';
          }
        }
        var chk = null;
        if (need && can) {
          var lb = el('label', { class: 'coefchk' }); chk = el('input', { type: 'checkbox' });
          lb.appendChild(chk); lb.appendChild(tx('span', '', need)); box.appendChild(lb);
        }
        var tb = el('div', { class: 'tools' });
        var bg = el('button', { type: 'button', class: 'btn' }, '執行匯入');
        if (!can) bg.disabled = true;
        bg.addEventListener('click', function () {
          if (!can) return;
          if (chk && !chk.checked) { say('請先勾選確認項目。'); return; }
          if (!still()) return;
          var r = coefCommit(pBase, plan.result);
          if (r.ok) { toast('已匯入'); coefView(); return; }
          if (r.stale) { say('本機係數表在預覽後已變更（可能在其他分頁），請重新選檔預覽。', true); return; }
          say(r.reason);
        });
        var bc = el('button', { type: 'button', class: 'btn ghost' }, '取消');
        bc.addEventListener('click', function () { work.innerHTML = ''; msg.hidden = true; swReloadIfPending(); });
        tb.appendChild(bg); tb.appendChild(bc); box.appendChild(tb);
      }
      draw();
      box.scrollIntoView({ block: 'start' });
    }
  }

  // ---------- 設定 ----------
  function settingsView() {
    setTitle('設定', true);
    app.innerHTML = '';
    var f = el('form', { class: 'form' });
    function sel(label, key, opts) {
      var row = el('div', { class: 'fld' }); row.appendChild(el('label', { class: 'lab' }, esc(label)));
      var s = el('select'); opts.forEach(function (o) { var op = el('option', { value: o[0] }, esc(o[1])); if (o[2]) op.disabled = true; if (String(settings[key]) === String(o[0])) op.selected = true; s.appendChild(op); }); // o[2]：只顯示、不能選
      s.addEventListener('change', function () { settings[key] = s.value === '' || isNaN(parseFloat(s.value)) ? s.value : parseFloat(s.value); toast(save('settings', settings) ? '已儲存' : '未儲存：瀏覽器儲存空間可能已滿，本次開啟仍有效'); });
      row.appendChild(s); f.appendChild(row);
    }
    function tog(label, key) {
      var row = el('div', { class: 'fld' }); row.appendChild(el('label', { class: 'lab' }, esc(label)));
      var seg = el('div', { class: 'seg' });
      [[true, '開'], [false, '關']].forEach(function (o) { var b = el('button', { type: 'button', class: settings[key] === o[0] ? 'on' : '' }, o[1]); b.addEventListener('click', function () { settings[key] = o[0]; var ok = save('settings', settings); applyTheme(); settingsView(); if (!ok) toast('未儲存：瀏覽器儲存空間可能已滿，本次開啟仍有效'); }); seg.appendChild(b); });
      row.appendChild(seg); f.appendChild(row);
    }
    f.appendChild(el('h3', { class: 'sec' }, '開啟軟體時'));
    // 計算工具未開通時不提供這個選項；已設定者保留設定值並標示需開通，不自動改掉（§4.1）
    var starts = [['', '先選分類'], ['civil', '直接進入土建'], ['mep', '直接進入機電']];
    if (calcAny()) starts.push(['calc', '直接進入計算工具']); else if (settings.startPage === 'calc') starts.push(['calc', '直接進入計算工具（需開通，目前先顯示首頁）', true]);
    starts.push(['fav', '直接進入我的最愛']);
    sel('首頁', 'startPage', starts);
    f.appendChild(el('h3', { class: 'sec' }, '本案常用值（新開模組時帶入）'));
    sel('混凝土 fc\'', 'fc', D.FC_OPTIONS.map(function (x) { return [x, x + ' kgf/cm²']; }));
    sel('鋼筋 fy', 'fy', D.FY_OPTIONS.map(function (x) { return [x.v, x.label]; }));
    sel('構架類別', 'frame', [['special', '特殊抗彎矩構架（耐震）'], ['ordinary', '一般構材']]);
    sel('粗粒料最大粒徑', 'dagg', [[1.9, '19 mm'], [2.5, '25 mm'], [3.8, '38 mm']]);
    f.appendChild(el('h3', { class: 'sec' }, '顯示'));
    tog('戶外高對比', 'contrast');
    tog('大字體', 'big');
    var clr = el('button', { type: 'button', class: 'btn ghost' }, '清除各模組暫存輸入');
    clr.addEventListener('click', function () { draftClear(); });
    f.appendChild(clr);
    f.appendChild(el('p', { class: 'hint' }, (coefOk() ? '只清除各項目的暫存輸入，不會清除「材料係數表」。' : '只清除各項目的暫存輸入。') + '清除前會保留一份，可還原（只保留最近一次）。'));
    var jn = draftJournal(), bak = draftBakRead();
    if (jn && jn.swap) {
      var fin = draftDone();
      f.appendChild(el('p', { class: 'hint', role: 'alert' }, fin ? '上一次還原暫存輸入已寫入，但備份未能更新（可能是儲存空間不足）。相關項目暫停儲存，請選擇保留還原結果或取回還原前的輸入。' : '上一次還原暫存輸入未完成（可能是儲存空間不足）。還原前的輸入完整保存在備份中，相關項目暫停儲存，請先取回。'));
      if (fin) { var fb = el('button', { type: 'button', class: 'btn ghost' }, '保留還原結果'); fb.addEventListener('click', function () { draftFinish(); }); f.appendChild(fb); }
      var rcv = el('button', { type: 'button', class: 'btn ghost' }, '取回還原前的輸入（' + Object.keys(jn.swap).length + ' 個項目）');
      rcv.addEventListener('click', function () { draftRecover(); });
      f.appendChild(rcv);
    } else if (bak) {
      var rst = el('button', { type: 'button', class: 'btn ghost' }, '還原上一次清除的暫存輸入（' + Object.keys(bak).length + ' 個項目）');
      rst.addEventListener('click', function () { draftRestore(); });
      f.appendChild(rst);
    }
    if (jn && jn.err === 'read') f.appendChild(el('p', { class: 'hint', role: 'alert' }, '無法讀取暫存輸入的備份，暫不提供清除與還原。'));
    if (hasKeep(jn)) {
      f.appendChild(el('p', { class: 'hint', role: 'alert' }, '備份中另存了 ' + keepCount(jn.keep) + ' 份被取代前的暫存輸入（帶入其他工具、清除量測值或取回時），可用「下載暫存輸入備份原文」取得。'));
      var kx = el('button', { type: 'button', class: 'btn ghost' }, '移除另存的內容');
      kx.addEventListener('click', function () { draftKeepDrop(jn.raw); });
      f.appendChild(kx);
    }
    // 原本的備份其實仍在本機（例如改回時讀回丟例外、實際已寫入）：記憶體副本不再需要，恢復正常（v1.0.5 複審 3 後）
    if (draftLostBak && jn && jn.raw === draftLostBak) lostBakClear();
    if (draftLostBak && (!jn || jn.raw !== draftLostBak)) {
      f.appendChild(el('p', { class: 'hint', role: 'alert' }, '剛才清除時無法確認備份狀態，原本的備份可能已被取代；請下載原本的備份原文保存（關閉頁面後就無法下載）。'));
      var lb = el('button', { type: 'button', class: 'btn ghost' }, '下載原本的暫存輸入備份原文');
      lb.addEventListener('click', function () { draftBakDownload(draftLostBak); }); // 無法得知是否真的存檔：下載後仍保留，使用者確認已保存才移除（v1.0.5 複審 3 後）
      f.appendChild(lb);
      var ls = el('button', { type: 'button', class: 'btn ghost' }, '我已保存下載的檔案');
      ls.addEventListener('click', function () { if (window.confirm('確定已保存下載的備份原文檔案？確認後這份原文會從本頁移除。')) { lostBakClear(); settingsView(); } });
      f.appendChild(ls);
      var lx = el('button', { type: 'button', class: 'btn ghost' }, '放棄這份備份原文');
      lx.addEventListener('click', function () { if (window.confirm('放棄原本的暫存輸入備份原文？放棄後無法取回。')) { lostBakClear(); settingsView(); } });
      f.appendChild(lx);
    }
    if (jn && typeof jn.raw === 'string') { // 空字串的備份也提供下載與清除（v1.0.5 複審 4）
      if (jn.err === 'bad') f.appendChild(el('p', { class: 'hint', role: 'alert' }, '暫存輸入的備份格式不符，無法在本頁還原；可下載原文保存。'));
      var dlb = el('button', { type: 'button', class: 'btn ghost' }, '下載暫存輸入備份原文');
      dlb.addEventListener('click', function () { var x = draftJournal(); if (x && typeof x.raw === 'string') draftBakDownload(x.raw); });
      f.appendChild(dlb);
      if (jn.err === 'bad') { // 格式不符的備份：下載後可清除，各項目才恢復儲存（v1.0.5 複審 3）
        var jx = el('button', { type: 'button', class: 'btn ghost' }, '清除格式不符的備份');
        jx.addEventListener('click', function () { draftBakDrop(jn.raw); });
        f.appendChild(jx);
      }
    }
    app.appendChild(f);
  }

  // ---------- 清除與還原暫存輸入（v1.0.5 資安審查：清除前確認，並保留最近一次清除的內容） ----------
  // 備份 sis:draftBak（單一鍵，寫入是整筆成功或整筆不變）：
  //   一般：{ at, d: { 模組 id: 原暫存字串 } }（d 保留全部原文，含無法還原的）
  //   還原進行中：{ at, d, swap: { 模組 id: 還原前的暫存字串或 null（原本沒有） } }
  // 還原時先把「還原前的輸入」寫進備份並讀回核對，才開始逐項寫入；途中任何失敗，還原前與待還原的內容都仍在備份中。
  // 備份帶 swap 時（還原未完成）：相關項目暫停儲存，設定頁只提供「取回還原前的輸入」與下載備份原文（v1.0.5 複審 1）。
  var DRAFT_PFX = 'sis:draft:', DRAFT_BAK = 'sis:draftBak';
  function draftKeys() { try { return Object.keys(localStorage).filter(function (k) { return k.indexOf(DRAFT_PFX) === 0; }); } catch (e) { return null; } }
  function strOrNullMap(x) { return !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).every(function (k) { return x[k] === null || typeof x[k] === 'string'; }); }
  // 讀備份：null（沒有）、{ err: 'read' }（無法讀取）、{ err: 'bad', raw }（格式不符）、{ raw, at, d, swap, keep }
  //   keep（v1.0.5 複審 3 後）：取回時被覆蓋前、與還原紀錄不同的內容（可能由其他分頁寫入），只保存原文供下載，之後每次改寫備份都帶著
  // swap（還原進行中）：非空、內容為字串或 null，且每個項目都在 d 中。只做與模組定義無關的結構檢查，升級後同一份紀錄的判定不變；
  //   d 中不在 swap 的項目（這次沒有還原的）收尾時照原文保留，不依目前的模組定義丟棄（v1.0.5 複審 4 後子代理 N1）
  function swapOk(sw, d) {
    if (!strOrNullMap(sw)) return false;
    var ks = Object.keys(sw);
    return ks.length > 0 && ks.every(function (k) { return Object.prototype.hasOwnProperty.call(d, k) && typeof d[k] === 'string'; });
  }
  var KEEP_MAX = 5; // keep 每個項目最多保留的版本數（超過時先下載再移除，避免撐爆儲存空間）
  // keep：每個項目保留所有不同的另存版本（字串陣列，不覆蓋先前的版本；v1.0.5 複審 4）
  function keepOk(k) { return !!k && typeof k === 'object' && !Array.isArray(k) && Object.keys(k).every(function (id) { return Array.isArray(k[id]) && k[id].length > 0 && k[id].every(function (x) { return typeof x === 'string'; }); }); }
  function keepCount(k) { var n = 0; Object.keys(k || {}).forEach(function (id) { n += k[id].length; }); return n; }
  function bakJson(o, keep) { if (keep && Object.keys(keep).length) o.keep = keep; return JSON.stringify(o); }
  function hasKeep(j) { return !!(j && j.keep && Object.keys(j.keep).length); }
  function draftJournal() {
    var raw;
    try { raw = localStorage.getItem(DRAFT_BAK); } catch (e) { return { err: 'read' }; }
    if (raw === null) return null;
    var o;
    try { o = JSON.parse(raw); } catch (e) { return { err: 'bad', raw: raw }; }
    // d 的個別項目格式不符時只是不能還原（draftOk 會排除），原文照樣保留；swap 必須完全正確，否則視為格式不符
    if (!o || typeof o !== 'object' || Array.isArray(o) || !o.d || typeof o.d !== 'object' || Array.isArray(o.d) ||
      (o.swap !== undefined && !swapOk(o.swap, o.d)) || (o.keep !== undefined && !keepOk(o.keep))) return { err: 'bad', raw: raw };
    return { raw: raw, at: o.at, d: o.d, swap: o.swap || null, keep: o.keep || null };
  }
  // 可還原的項目：模組存在，且內容通過與模組頁相同的檢查（draftShapeOk）
  function draftOk(id, s) {
    var m = typeof s === 'string' ? M.byId(id) : null;
    if (!m) return false;
    try { var x = JSON.parse(s); return !!x && typeof x === 'object' && !Array.isArray(x) && draftShapeOk(m, x); } catch (e) { return false; }
  }
  // 以項目代號為鍵的物件一律無原型：__proto__ 等特殊名稱也照一般自有鍵保存，重寫備份不遺失（v1.0.5 複審 5）
  function idMap() { return Object.create(null); }
  function draftBakFilter(d) {
    var out = idMap();
    Object.keys(d).forEach(function (id) { if (draftOk(id, d[id])) out[id] = d[id]; });
    return out;
  }
  // 設定頁用：可還原項目（還原未完成時為 null）
  function draftBakRead() { var j = draftJournal(); if (!j || j.err || j.swap) return null; var out = draftBakFilter(j.d); return Object.keys(out).length ? out : null; }
  // 模組頁用：這個項目是否在未完成的還原中（是就暫停儲存）
  function draftPending(id) { var j = draftJournal(); return !!(j && j.swap && Object.prototype.hasOwnProperty.call(j.swap, id)); }
  // 草稿寫入保護（模組頁儲存、帶入其他工具共用；v1.0.5 複審 2）：每次寫入前重新檢查
  //   'unread' 讀不到這個項目的草稿或備份狀態、'locked' 草稿損壞、'pending' 在未完成的還原中；'' 可以寫入
  //   dr：呼叫端已讀到的結果（載入畫面或帶入所用的那一份）；有傳就以它為準，不重讀，避免第一次讀不到、第二次讀到而照空白內容覆寫（子代理審查 N1）
  //   檢查順序（v1.0.5 複審 3）：暫停儲存 → 讀不到草稿 → 備份讀不到、格式不符（無法確認有沒有未完成的還原）→ 在還原中 → 草稿損壞；
  //   在還原中的項目即使草稿損壞也先處理還原（不顯示單項清除）
  function draftGuard(m, dr) {
    if (writeHold) return 'hold';
    dr = dr || draftRead(m);
    if (dr.unread) return 'unread';
    var j = draftJournal();
    if (j && j.err === 'read') return 'unread';
    if (j && j.err === 'bad') return 'jbad';
    if (j && j.swap && Object.prototype.hasOwnProperty.call(j.swap, m.id)) return 'pending';
    return dr.bad ? 'locked' : '';
  }
  var GUARD_MSG = { unread: '的暫存輸入或備份無法讀取', locked: '的暫存輸入已損壞', pending: '在未完成的還原暫存輸入中', jbad: '的暫存輸入備份格式不符', hold: '所在的本頁已暫停儲存' };
  // 寫入並讀回核對（v1.0.5 複審 2 區分結果）：'ok' 已寫入且讀回相同；'no' 寫入被拒（瀏覽器丟例外時原值不變）；
  // 'unk' 結果無法確認（寫入後讀不到，可能已寫入）；'diff' 讀回內容不同（有其他寫入同時發生，不可再去蓋它）。
  // 呼叫端遇到 'unk'、'diff' 不可斷言原值仍在，畫面依重新讀取的實際狀態顯示。
  function setCheck(k, v) {
    try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return 'no'; }
    var r;
    try { r = localStorage.getItem(k); } catch (e) { return 'unk'; }
    return r === v ? 'ok' : 'diff';
  }
  function setVerify(k, v) { return setCheck(k, v) === 'ok'; }
  // 清除時新備份的結果無法確認、也改不回原本的備份：原本的備份原文暫存在記憶體，設定頁提供下載（關閉頁面前有效）
  var draftLostBak = null;
  // 只剩記憶體副本期間：新版就緒的自動重新載入改為暫緩（reloadBlocked），使用者下載或明確放棄後才恢復（v1.0.5 複審 3）
  function lostBakSet(raw) {
    draftLostBak = raw;
    if (typeof swUpd !== 'undefined' && swUpd && swUpd.reloadPending) { swUpd.reloadPending = false; swUpd.reloadBlocked = true; }
  }
  function lostBakClear() {
    draftLostBak = null;
    if (typeof swUpd !== 'undefined' && swUpd && swUpd.reloadBlocked && !writeHold) { swUpd.reloadBlocked = false; swUpd.reloadPending = true; toast('新版已就緒，存好目前的輸入或換頁時會重新載入'); }
  }
  // 清除、還原、取回、保留結果共用的前置檢查：暫停儲存、只剩記憶體備份時不動
  function draftOpBlocked() {
    if (writeHold) { toast('本頁已暫停儲存，請先重新載入'); return true; }
    if (draftLostBak) { toast('請先在設定頁下載或放棄「原本的暫存輸入備份原文」'); return true; }
    return false;
  }
  // 把多個草稿寫成指定內容（null＝刪除）：依變化量由小到大（刪除、縮小先寫，騰出空間），失敗的下一輪再試，直到全部完成或一輪毫無進展
  // expect：每項寫入前目前應有的原文（未給就不核對）。寫入前讀到的內容已是目標值視為完成；既不是目標值也不是預期值（其他寫入），
  // 或讀不到，就停止不寫（v1.0.5 複審 4：避免蓋掉其他頁面在確認後、覆寫前存入的內容）
  function draftWriteAll(map, expect) {
    var left = Object.keys(map).map(function (id) {
      var c = null; try { c = localStorage.getItem(DRAFT_PFX + id); } catch (e) { }
      return { id: id, d: (map[id] === null ? 0 : map[id].length) - (c === null ? 0 : c.length) };
    }).sort(function (a, b) { return a.d - b.d; }).map(function (x) { return x.id; });
    // 回傳 'ok' 全部完成；'fail' 寫不進去（一輪毫無進展）；'diff' 某項讀回內容不同（有其他寫入），立即停止、不再重寫（v1.0.5 複審 3）
    while (left.length) {
      var diff = false;
      var unread = false;
      var next = left.filter(function (id) {
        if (diff || unread) return true;
        if (expect) {
          var c;
          try { c = localStorage.getItem(DRAFT_PFX + id); } catch (e) { unread = true; return true; }
          if (c === map[id]) return false;
          if (c !== expect[id]) { diff = true; return true; }
        }
        var r = setCheck(DRAFT_PFX + id, map[id]); if (r === 'diff') diff = true; return r !== 'ok';
      });
      if (diff) return 'diff';
      if (unread) return 'fail';
      if (next.length === left.length) return 'fail';
      left = next;
    }
    return 'ok';
  }
  // 確認對話期間其他分頁改了草稿：中止（確認前讀的快照與目前不同）
  function draftSame(snap) { return Object.keys(snap).every(function (id) { try { return localStorage.getItem(DRAFT_PFX + id) === snap[id]; } catch (e) { return false; } }); }
  function draftClear() {
    if (draftOpBlocked()) return;
    var j = draftJournal();
    if (j && j.err === 'read') { toast('無法讀取暫存輸入的備份，未清除'); return; }
    if (j && j.swap) { toast('上一次還原暫存輸入未完成，請先按「取回還原前的輸入」'); return; }
    var ks = draftKeys();
    if (ks === null) { toast('無法讀取暫存輸入，未清除'); return; }
    if (!ks.length) { toast('目前沒有暫存輸入'); return; }
    var d = idMap(), readFail = false;
    ks.forEach(function (k) { try { var s = localStorage.getItem(k); if (s !== null) d[k.slice(DRAFT_PFX.length)] = s; } catch (e) { readFail = true; } });
    if (readFail) { toast('無法讀取暫存輸入，未清除'); return; }
    var nOk = Object.keys(draftBakFilter(d)).length, nBad = ks.length - nOk; // 損壞或已不存在的模組：清除後無法在本頁還原（原文仍保留在備份，可下載）
    var oldN = j && !j.err ? Object.keys(j.d).length : 0;
    if (!window.confirm('清除 ' + ks.length + ' 個項目的暫存輸入？\n清除前會保留一份，之後可在本頁還原（只保留最近一次）。' +
      (nBad ? '\n其中 ' + nBad + ' 個項目的暫存輸入已損壞，清除後無法在本頁還原（原文仍可從備份下載）。' : '') +
      (oldN || (j && j.err === 'bad') ? '\n上一次清除保留的內容會被這次取代' + (j && j.err === 'bad' ? '（目前的備份格式不符，建議先按「下載暫存輸入備份原文」保存）' : '') + '。' : ''))) return;
    var ks2 = draftKeys(), j2 = draftJournal();
    if (!ks2 || ks2.length !== ks.length || !draftSame(d) || (j2 ? j2.raw : null) !== (j ? j.raw : null)) { toast('其他分頁已變更暫存輸入，未清除；請重新操作'); settingsView(); return; }
    // 備份寫不進去或讀回不符：不清除（v1.0.5 複審 1）
    var w = setCheck(DRAFT_BAK, bakJson({ at: Date.now(), d: d }, j && !j.err ? j.keep : null));
    if (w === 'no') { toast('無法保留清除前的暫存輸入（瀏覽器儲存空間可能已滿），未清除'); return; }
    if (w === 'diff') { toast('備份在保存時被其他寫入變更，未清除；請重新操作'); settingsView(); return; } // 不去蓋別人的寫入
    if (w === 'unk') {
      // 新備份可能已寫入（取代了上一份）：改回原本的備份；改不回時把原本的備份原文留在記憶體供下載
      if (setCheck(DRAFT_BAK, j ? j.raw : null) === 'ok') toast('無法確認清除前的暫存輸入已保存，未清除；備份維持原狀');
      else { if (j && typeof j.raw === 'string') lostBakSet(j.raw); toast('無法確認備份狀態，未清除；' + (draftLostBak ? '原本的備份原文可在設定頁下載' : '暫存輸入都未變更')); }
      settingsView(); return;
    }
    // 逐項刪除前核對目前內容仍是備份的那一份：其他寫入者剛存入的不刪、讀不到也停止（v1.0.5 複審 4 後子代理 N2）
    var nul = idMap(); Object.keys(d).forEach(function (id) { nul[id] = null; });
    var rc = draftWriteAll(nul, d);
    if (rc === 'diff') toast('清除時偵測到其他寫入，已停止；清除前的內容已保存在備份中，其他寫入的內容未刪除');
    else if (rc !== 'ok') toast('有項目未能清除（無法讀寫本機資料）；清除前的內容已保存在備份中');
    else toast('已清除 ' + ks.length + ' 個項目的暫存輸入' + (nOk ? '，其中 ' + nOk + ' 個可在本頁還原' : ''));
    settingsView();
  }
  function draftRestore() {
    if (draftOpBlocked()) return;
    var j = draftJournal();
    if (!j || j.err || j.swap) { toast(j && j.swap ? '上一次還原未完成，請先按「取回還原前的輸入」' : '沒有可還原的暫存輸入'); settingsView(); return; }
    var bak = draftBakFilter(j.d), ids = Object.keys(bak);
    if (!ids.length) { toast('沒有可還原的暫存輸入'); settingsView(); return; }
    // 還原前的輸入：讀不到就不還原（不可把讀取失敗當成沒有）
    var cur = idMap(), busy = [];
    for (var n = 0; n < ids.length; n++) {
      try { cur[ids[n]] = localStorage.getItem(DRAFT_PFX + ids[n]); } catch (e) { toast('無法讀取目前的暫存輸入，未還原'); return; }
      if (cur[ids[n]] !== null) busy.push(ids[n]);
    }
    if (!window.confirm('還原 ' + ids.length + ' 個項目的暫存輸入？' + (busy.length ? '\n其中 ' + busy.length + ' 個項目目前已有新的輸入，會被取代；被取代的內容會保留，可再還原回來。' : ''))) return;
    var j2 = draftJournal();
    if (!draftSame(cur) || !j2 || j2.raw !== j.raw) { toast('其他分頁已變更暫存輸入，未還原；請重新操作'); settingsView(); return; }
    var at = Date.now();
    // 第 1 步：還原前的輸入連同待還原內容寫入備份並讀回核對；失敗就什麼都不改（寫入例外時原值不變；讀回不符表示其他分頁同時寫入，不去蓋它）
    var w1 = setCheck(DRAFT_BAK, bakJson({ at: at, d: j.d, swap: cur }, j.keep));
    if (w1 === 'no') { toast('無法保留目前的輸入（瀏覽器儲存空間可能已滿），未還原；暫存輸入與備份都未變更'); settingsView(); return; }
    if (w1 === 'diff') { toast('備份在保存時被其他寫入變更，未還原；請重新操作'); settingsView(); return; } // 不去蓋別人的寫入
    if (w1 === 'unk') {
      // 可能已寫入「還原進行中」標記（暫存輸入都還沒改）：改回原本的備份；改不回時設定頁依實際狀態顯示（標記在就可取回，取回內容與目前相同）
      toast(setCheck(DRAFT_BAK, j.raw) === 'ok' ? '無法確認備份已更新，未還原；暫存輸入與備份都未變更' : '未還原：暫存輸入都未變更，但無法確認備份狀態，請依設定頁顯示處理');
      settingsView(); return;
    }
    // 第 2 步：寫入待還原內容
    var ok = draftWriteAll(bak, cur);
    if (ok === 'diff') { toast('還原時偵測到其他寫入，已停止；還原前的輸入完整保存在備份中，請在設定頁處理'); settingsView(); return; } // 不回滾（可能蓋掉別人的寫入）
    if (ok !== 'ok') {
      // 改回還原前的內容；全部改回才把備份恢復原狀，否則保留「還原未完成」讓使用者取回
      var back = draftWriteAll(cur, bak); // 只改回本頁寫入的項目
      var w2 = back === 'ok' ? setCheck(DRAFT_BAK, j.raw) : 'no';
      if (w2 === 'ok') toast('無法還原（儲存空間不足或無法讀寫本機資料），目前的輸入與備份都未變更');
      else if (w2 === 'unk' || w2 === 'diff') toast('無法還原；暫存輸入已改回還原前的內容，但無法確認備份狀態，請依設定頁顯示處理');
      else toast('還原未完成：還原前的輸入完整保存在備份中，請在設定頁按「取回還原前的輸入」');
      settingsView();
      return;
    }
    // 第 3 步：備份改為被取代的內容（可再還原回來），並保留這次沒有還原的原文；寫不進去時保留「還原未完成」，不丟資料
    var nd = idMap();
    Object.keys(j.d).forEach(function (id) { if (!Object.prototype.hasOwnProperty.call(bak, id)) nd[id] = j.d[id]; });
    busy.forEach(function (id) { nd[id] = cur[id]; });
    var fin = setCheck(DRAFT_BAK, Object.keys(nd).length || hasKeep(j) ? bakJson({ at: at, d: nd }, j.keep) : null);
    if (fin === 'no') { toast('已寫入還原內容，但備份未能更新；還原前的輸入仍保存在備份中，請在設定頁處理'); settingsView(); return; }
    if (fin !== 'ok') { toast('已寫入還原內容，但無法確認備份已更新；請依設定頁顯示處理'); settingsView(); return; }
    // 被取代的項目：內容可載入的才算可再還原；損壞的只保留原文（可下載）
    var nRe = busy.filter(function (id) { return draftOk(id, cur[id]); }).length, nRaw = busy.length - nRe;
    toast('已還原 ' + ids.length + ' 個項目的暫存輸入' + (nRe ? '；被取代的 ' + nRe + ' 個項目可再還原' : '') + (nRaw ? '；被取代的 ' + nRaw + ' 個損壞項目只保留原文（可下載）' : ''));
    settingsView();
  }
  // 取回還原前的輸入（還原未完成時）：把 swap 的內容寫回，全部成功才把備份改回一般備份
  function draftRecover() {
    if (draftOpBlocked()) return;
    var j = draftJournal();
    if (!j || j.err || !j.swap) { settingsView(); return; }
    var ids = Object.keys(j.swap);
    // 目前內容既不是已還原的值、也不是還原前的值（例如其他分頁寫入）：取回前先另存在備份 keep（v1.0.5 複審 3 後）
    var snap = idMap();
    function others() {
      var o = idMap();
      for (var n = 0; n < ids.length; n++) {
        var c;
        try { c = localStorage.getItem(DRAFT_PFX + ids[n]); } catch (e) { return null; }
        snap[ids[n]] = c;
        if (c !== null && c !== j.d[ids[n]] && c !== j.swap[ids[n]]) o[ids[n]] = c;
      }
      return o;
    }
    var ot = others();
    if (!ot) { toast('無法讀取目前的暫存輸入，未取回'); settingsView(); return; }
    var nOt = Object.keys(ot).length;
    if (!window.confirm('取回 ' + ids.length + ' 個項目還原前的暫存輸入？\n' + (nOt ? '其中 ' + nOt + ' 個項目目前的內容與還原紀錄不同（可能由其他分頁寫入），會先另存在備份中，可用「下載暫存輸入備份原文」取得；' : '') + '已還原的內容保存在備份中，取回後仍可再還原。')) return;
    var j2 = draftJournal(); // 確認後重新讀取：備份已變就中止（v1.0.5 複審 2）
    if (!j2 || j2.raw !== j.raw) { toast('暫存輸入的備份已變更，未取回；請重新操作'); settingsView(); return; }
    ot = others();
    if (!ot) { toast('無法讀取目前的暫存輸入，未取回'); settingsView(); return; }
    if (Object.keys(ot).length) {
      var kp = idMap(); Object.keys(j.keep || {}).forEach(function (id) { kp[id] = j.keep[id].slice(); });
      Object.keys(ot).forEach(function (id) { if (!kp[id]) kp[id] = []; if (kp[id].indexOf(ot[id]) < 0) kp[id].push(ot[id]); }); // 不覆蓋先前另存的版本
      if (Object.keys(kp).some(function (id) { return kp[id].length > KEEP_MAX; })) { toast('另存的內容已達上限（每個項目 ' + KEEP_MAX + ' 份），未取回；請先按「下載暫存輸入備份原文」保存，再按「移除另存的內容」'); settingsView(); return; }
      var wk = setCheck(DRAFT_BAK, bakJson({ at: j.at, d: j.d, swap: j.swap }, kp));
      if (wk !== 'ok') {
        if (wk === 'unk') setCheck(DRAFT_BAK, j.raw);
        toast(wk === 'no' ? '無法另存目前的內容（瀏覽器儲存空間可能已滿），未取回；可先下載備份原文後移除另存的內容' : '無法確認目前的內容已另存，未取回；請依設定頁顯示處理');
        settingsView(); return;
      }
      j.keep = kp;
    }
    var ok = draftWriteAll(j.swap, snap);
    if (ok !== 'ok') { toast(ok === 'diff' ? '取回時偵測到其他寫入，已停止；備份仍完整保留，請重新載入後再處理' : '無法取回（儲存空間不足或無法讀寫本機資料），備份仍完整保留，可稍後再試'); settingsView(); return; }
    var w = setCheck(DRAFT_BAK, bakJson({ at: j.at, d: j.d }, j.keep));
    if (w !== 'ok') { toast(w === 'no' ? '已取回，但備份標記未能更新，請再按一次「取回還原前的輸入」' : '已取回；無法確認備份標記已更新，請依設定頁顯示處理'); settingsView(); return; }
    toast('已取回還原前的暫存輸入');
    settingsView();
  }
  // 還原其實已全部寫入、只是最後更新備份失敗時：保留還原結果，備份改為被取代的內容（可再還原回來）
  // 還原寫入的就是 d[id]：每個 swap 項目目前都等於 d[id] 才算已全部寫入（不依模組定義判斷）
  function draftDone() { var j = draftJournal(); return !!(j && !j.err && j.swap && Object.keys(j.swap).every(function (id) { try { return localStorage.getItem(DRAFT_PFX + id) === j.d[id]; } catch (e) { return false; } })); }
  function draftFinish() {
    if (draftOpBlocked()) return;
    var j = draftJournal();
    if (!draftDone()) { settingsView(); return; }
    if (!window.confirm('保留還原結果？還原前的輸入會保存在備份中，之後仍可再還原回來。')) return;
    var j2 = draftJournal(); // 確認後重新讀取：備份已變就中止（v1.0.5 複審 2）
    if (!j2 || j2.raw !== j.raw || !draftDone()) { toast('暫存輸入或備份已變更，未處理；請重新操作'); settingsView(); return; }
    var nd = idMap();
    // 已還原的項目改存被取代的內容（沒有就不存）；這次沒有還原的項目照原文保留
    Object.keys(j.d).forEach(function (id) {
      if (!Object.prototype.hasOwnProperty.call(j.swap, id)) nd[id] = j.d[id];
      else if (j.swap[id] !== null) nd[id] = j.swap[id];
    });
    var w = setCheck(DRAFT_BAK, Object.keys(nd).length || hasKeep(j) ? bakJson({ at: j.at, d: nd }, j.keep) : null);
    if (w !== 'ok') { toast(w === 'no' ? '無法更新備份（瀏覽器儲存空間可能已滿），可稍後再試' : '無法確認備份已更新，請依設定頁顯示處理'); settingsView(); return; }
    toast('已保留還原結果');
    settingsView();
  }
  // 被取代前的草稿原文另存到備份 keep（帶入其他工具、清除量測值；v1.0.5 複審 9 R9-1、R9-2）
  // 回傳 '' 表示已另存（或同一份原文已在 keep 中），否則回傳提示文字；失敗時沒有寫入任何草稿，備份照原樣（無法確認時改回原文，改不回才留記憶體副本）
  function keepSave(id, raw) {
    if (draftLostBak) return '請先在設定頁下載或放棄「原本的暫存輸入備份原文」';
    var j = draftJournal();
    if (j && j.err) return j.err === 'read' ? '無法讀取暫存輸入的備份' : '暫存輸入的備份格式不符，請先在設定頁處理';
    var kp = idMap(); if (j && j.keep) Object.keys(j.keep).forEach(function (k) { kp[k] = j.keep[k].slice(); });
    if (!kp[id]) kp[id] = [];
    if (kp[id].indexOf(raw) >= 0) return '';
    kp[id].push(raw); // 不覆蓋先前另存的版本
    if (kp[id].length > KEEP_MAX) return '另存的內容已達上限（每個項目 ' + KEEP_MAX + ' 份），請先在設定頁按「下載暫存輸入備份原文」保存，再按「移除另存的內容」';
    var o = j ? { at: j.at, d: j.d } : { at: Date.now(), d: {} };
    if (j && j.swap) o.swap = j.swap;
    var w = setCheck(DRAFT_BAK, bakJson(o, kp));
    if (w === 'ok') return '';
    if (w === 'unk' && setCheck(DRAFT_BAK, j ? j.raw : null) !== 'ok' && j) lostBakSet(j.raw);
    return w === 'no' ? '無法另存原本的內容（瀏覽器儲存空間可能已滿）' : w === 'diff' ? '偵測到其他寫入' : '無法確認原本的內容已另存';
  }
  // 移除備份中另存的內容（keep）：確認後核對原文，備份其餘部分不變
  function draftKeepDrop(raw) {
    if (draftOpBlocked()) return;
    if (!window.confirm('移除備份中另存的內容？移除後無法取回（請先按「下載暫存輸入備份原文」保存）。')) return;
    var x = draftJournal();
    if (!x || x.err || x.raw !== raw) { toast('備份已變更，未移除；請重新操作'); settingsView(); return; }
    var o = { at: x.at, d: x.d }; if (x.swap) o.swap = x.swap;
    var w = setCheck(DRAFT_BAK, Object.keys(x.d).length || x.swap ? JSON.stringify(o) : null);
    if (w === 'unk') setCheck(DRAFT_BAK, x.raw);
    toast(w === 'ok' ? '已移除另存的內容' : w === 'no' ? '無法移除，備份未變更' : '無法確認是否已移除，請依設定頁顯示處理');
    settingsView();
  }
  // 清除格式不符的備份：只清除使用者看到的那一份（確認後核對原文）
  function draftBakDrop(raw) {
    if (draftOpBlocked()) return;
    if (!window.confirm('清除格式不符的暫存輸入備份？清除後無法取回（請先按「下載暫存輸入備份原文」保存）。各項目的暫存輸入不受影響。')) return;
    var x = draftJournal();
    if (!x || x.raw !== raw) { toast('備份已變更，未清除；請重新操作'); settingsView(); return; }
    var w = setCheck(DRAFT_BAK, null);
    toast(w === 'ok' ? '已清除格式不符的備份' : w === 'no' ? '無法清除，備份未變更' : '無法確認是否已清除，請依設定頁顯示處理');
    settingsView();
  }
  // 下載備份原文（含無法還原的項目；只在使用者按下時產生檔案）
  function draftBakDownload(raw) { coefFile.download('暫存輸入備份_' + ymd(new Date()) + '.txt', raw, 'text/plain'); }

  // 判定依據確認狀態：最近確認、下次確認；逾期時提醒
  function checkNote() {
    var c = SC.engine.basisCheck(new Date());
    if (c.overdue) return '<p class="chkwarn" role="alert">⚠ 判定依據已超過一個月未確認（最近確認 ' + esc(c.last || '—') + '），法規可能已修正，請以最新法規條文為準；有網路時開啟本工具可取得最新版。</p>';
    return '<p class="chknote">每月定期確認法規是否修正：最近確認 ' + esc(c.last) + '，下次確認 ' + esc(c.next) + '。</p>';
  }
  function aboutView() {
    setTitle('說明與依據', true);
    var v = window.SC_VERSION || '';
    app.innerHTML = '<div class="prose">' +
      '<h3>判定依據（每月定期確認）</h3><ul><li>' + esc(D.SOURCES.code.name) + '（' + esc(D.SOURCES.code.edition) + '），查核日期 ' + esc(D.SOURCES.code.checked) + '</li>' +
      '<li>' + esc(D.SOURCES.ref.name) + ' ' + esc(D.SOURCES.ref.edition) + '：搭接、彎鉤、保護層、穿孔補強、梁柱配筋、許可差（表 RC04-7）</li>' +
      Object.keys(D.MEP.SOURCES).map(function (k) { var s = D.MEP.SOURCES[k]; return '<li>' + esc(s.name) + '（' + esc(s.edition) + '），查核日期 ' + esc(s.checked) + '</li>'; }).join('') + '</ul>' +
      checkNote() +
      '<p>機電項目依法規條文判定，不套用許可差；無障礙規範未註明最大、最小或範圍之定值尺寸，依 103.1 誤差 3% 以內為合格。</p>' +
      '<h3>判定方式</h3><ul><li>✔ 合格：達到規定值</li><li>▲ 許可差內合格：未達規定值，但在 RC04-7 許可差內；RC04-7 未列的數值項目採 ±5%</li><li>✖ 不合格：超出許可差；彎鉤角度、號數等是非項目不套用許可差</li></ul>' +
      '<p>搭接長度以規範公式計算（無條件進位至 cm），並列出參考圖表值；兩者最多相差 2 cm。參考圖 RC05 梁箍筋間距仍為舊制，本工具依 112年版規範 18.3.4.4（d/4、15cm、6db）。</p>' +
      '<h3>開通更多功能</h3><p><a href="#/lic">申請與輸入開通碼 ›</a></p>' +
      '<h3>安裝到手機</h3><ul><li>Android（Chrome）：選單 →「安裝應用程式」或「加到主畫面」</li><li>iPhone／iPad（Safari）：分享 →「加入主畫面」</li><li>安裝後不需網路即可使用；有網路時自動更新。</li></ul>' +
      '<h3>同時開啟與更新時的注意事項</h3><ul><li>同一時間請只在一個分頁或視窗使用；在其他分頁開啟時會顯示說明，不會讀寫資料。</li><li>更新到新版時，請先關閉其他開著本工具的分頁或視窗（包含舊版）。舊版不會參與「只開一個分頁」的檢查；新版偵測到其他分頁修改資料時會暫停儲存，但兩邊在同一時間寫入的內容仍可能互相覆蓋（已知限制）。</li><li>尚未送出的暫時內容（已貼上但還沒按「開通」的開通碼、係數表的匯入預覽、新增係數組時切換種類前已填的數值），在換頁、重新選檔或自動更新時可能不保留，請先完成送出（已知限制）。</li><li>快速切換頁面時，開通按鈕或「檢查更新」偶爾會停在「確認中」，重新進入該頁即可恢復（已知限制）。</li></ul>' +
      '<h3>關於</h3>' +
      '<div class="about-brand">' +
      '<img class="lockup lg-l" src="icons/brand/lockup-flat-light-600.png" alt="AnsenTAN">' +
      '<img class="lockup lg-d" src="icons/brand/lockup-flat-dark-600.png" alt="AnsenTAN"></div>' +
      '<ul><li>軟體開發：AnsenTAN</li><li>版次：<span id="aboutVer">V' + esc(v) + esc(relLabel()) + '</span></li></ul>' +
      '<h3>版本紀錄</h3>' + logHtml(REL ? REL.visibleLog(v, window.SC_CHANGELOG) : []) +
      '<p class="foot">現場輔助判定工具，以核定圖說及設計者意見為準。所有計算在本機完成，不上傳任何資料。</p></div>';
    if (swUpd && (swUpd.fail || swUpd.checking)) { // 新版下載或核對失敗：說明仍在用目前版本，並可重新檢查（v1.0.5；檢查中也保留入口）
      var vn = document.getElementById('aboutVer'), box = el('div', { class: 'banner st-tol', role: 'status' });
      box.appendChild(el('span', null, swUpd.checking ? '正在檢查更新…' : '更新檢查或新版下載、核對失敗，目前仍使用上面這個版次。'));
      var rb = el('button', { type: 'button', class: 'btn ghost' }, swUpd.checking ? '檢查中…' : '重新檢查更新');
      if (swUpd.checking) rb.disabled = true;
      rb.addEventListener('click', function () { swRetry(); });
      box.appendChild(rb);
      if (vn && vn.parentNode && vn.parentNode.parentNode) vn.parentNode.parentNode.parentNode.insertBefore(box, vn.parentNode.parentNode.nextSibling);
    }
  }

  // ---------- 開通頁（離線開通碼，docs\規劃書_離線開通碼.md §5.4） ----------
  // 驗證用 license.js、儲存與判斷用 license-store.js、公鑰由 license-key.js 提供（SC.LIC_KEYS）；任一沒載入時只說明無法開通，其他功能不受影響
  var LICS = SC.LICS || null;
  // 瀏覽器封鎖網站資料時，連讀取 localStorage 都會出錯：改用一律失敗的替代物件，畫面顯示「無法存下資料」
  var NO_STORE = { getItem: function () { throw new Error('storage'); }, setItem: function () { throw new Error('storage'); } };
  function licStore() { try { return window.localStorage || NO_STORE; } catch (e) { return NO_STORE; } }
  function licEnv() {
    // 公鑰只取 license-key.js 正常設定的（LICS.pickKeys 逐層檢查）；不符時當成沒有公鑰，停用清單損壞時不放行
    var k = LICS.pickKeys(SC);
    return { store: licStore(), subtle: window.isSecureContext && window.crypto && window.crypto.subtle ? window.crypto.subtle : null,
      keys: k.keys, revoked: k.revoked, today: SC.LIC.dayNumber(new Date()) };
  }
  var LIC_REASON = {
    format: '開通碼不完整，請重新複製整段。',
    unknown: '無法辨識這組開通碼，請先更新軟體；仍不行請聯絡提供者。',
    revoked: '這組開通碼已停用，請重新申請。',
    signature: '開通碼不正確。',
    app: '這組開通碼不是給本軟體使用的。',
    devchanged: '確認期間申請碼變更了（可能在其他分頁清除了網站資料），這組開通碼沒有存下來；請用目前的申請碼重新申請。',
    device: '這組開通碼不是發給這個瀏覽器（或這個已安裝的 App）的，請確認申請碼。',
    scope: '這組開通碼的範圍無法辨識，請先更新軟體。',
    serial: '開通碼不正確。',
    expired: '這組開通碼已過期，請重新申請。',
    timeout: '確認開通碼逾時，請再試一次。',
    unsupported: '這個瀏覽器無法驗證開通碼，請更新瀏覽器後再試；已上線的功能照常可用。',
    nodevice: '還沒有申請碼，所以無法開通；請確認不是無痕模式，或清出手機空間後重新開啟本頁。',
    full: '已存的開通碼太多，請先移除過期或無效的開通碼。',
    duplicate: '這組開通碼已經輸入過。'
  };
  function featName(id) { var m = M.byId(id); return id === 'coef' ? '材料係數表' : m ? m.title : id; }
  function expText(n) { return n === 0 ? '永久' : '到 ' + SC.LIC.dayText(n) + ' 止'; }
  function isIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function standalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  // 可複製、分享的文字區塊（失敗時顯示可手動全選的文字）
  function copyBox(text, label) {
    var box = el('div', { class: 'sharebar' }), row = el('div', { class: 'sharebtns' }), manual = el('div', { class: 'sharemanual', hidden: '' });
    function showManual(msg) {
      manual.innerHTML = '';
      manual.appendChild(el('p', { class: 'hint' }, esc(msg)));
      var ta = el('textarea', { class: 'sharetext', readonly: '', rows: '3', 'aria-label': label });
      ta.value = text; manual.appendChild(ta); manual.hidden = false;
      try { ta.focus(); ta.select(); } catch (e) { /* 部分瀏覽器不允許 */ }
    }
    var cp = el('button', { type: 'button', class: 'sharebtn' }, '⧉ 複製');
    cp.addEventListener('click', function () {
      if (navigator.clipboard && window.isSecureContext && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('已複製，可貼到 LINE 等 App'); }, function () { showManual('無法自動複製，請長按下方文字全選後複製。'); });
      } else showManual('此環境不支援自動複製，請長按下方文字全選後複製。');
    });
    row.appendChild(cp);
    if (navigator.share) {
      var sh = el('button', { type: 'button', class: 'sharebtn' }, '⇪ 分享');
      sh.addEventListener('click', function () {
        navigator.share({ title: label, text: text }).catch(function (e) { if (!e || e.name !== 'AbortError') showManual('無法開啟分享，請長按下方文字全選後複製。'); });
      });
      row.appendChild(sh);
    }
    box.appendChild(row); box.appendChild(manual);
    return box;
  }
  function licView() {
    setTitle('開通更多功能', true);
    var page = el('div', { class: 'prose lic' });
    app.innerHTML = ''; app.appendChild(page);
    function live() { return page.isConnected && location.hash === '#/lic'; }
    if (licNotice) { page.appendChild(el('p', { class: 'warn', role: 'alert' }, esc(licNotice))); licNotice = ''; } // 從到期的畫面離開時說明原因
    if (!LICS || !SC.LIC) { page.innerHTML += '<p>開通功能沒有載入，請重新開啟軟體；已上線的功能照常可用。</p>'; return; }
    // 各範圍包含的功能
    page.appendChild(el('h3', null, '可開通的功能'));
    var ul = el('ul');
    LICS.SCOPES.forEach(function (s) { ul.appendChild(el('li', null, '<b>' + esc(s.name) + '</b>：' + esc(s.ids.map(featName).join('、')))); });
    page.appendChild(ul);
    page.appendChild(el('p', { class: 'hint' }, '查驗判定（土建、機電、洩水坡度）、我的最愛、設定不需開通。'));
    // 目前狀態
    page.appendChild(el('h3', null, '目前狀態'));
    var status = el('div', { class: 'licstatus', 'aria-live': 'polite' }, '<p>確認開通中…</p>');
    page.appendChild(status);
    // 申請碼
    page.appendChild(el('h3', null, '申請'));
    var req = el('div', { class: 'licreq' });
    page.appendChild(req);
    function paintRequest() {
      var d;
      try { d = LICS.device(licStore(), function (b) { window.crypto.getRandomValues(b); }); } catch (e) { d = { ok: false }; }
      req.innerHTML = '';
      if (!d.ok) { req.appendChild(el('p', { class: 'warn' }, '無法在這個瀏覽器存下資料，所以不能產生申請碼。可能是使用無痕（私密）模式、瀏覽器設定封鎖了網站資料，或手機空間不足。')); return; }
      req.appendChild(el('p', null, '申請碼：'));
      req.appendChild(el('p', { class: 'liccode' }, esc(d.request)));
      req.appendChild(copyBox(d.request, '申請碼'));
      req.appendChild(el('p', null, '請把申請碼連同姓名、單位、聯絡方式與需要的範圍（機電、土建、共同），自己用 LINE 或 Mail 傳給軟體提供者。本軟體不會上傳任何資料。'));
    }
    page.appendChild(el('p', { class: 'hint' }, '開通只對「這個瀏覽器」或「這個已安裝的 App」有效；換瀏覽器、清除網站資料或移除 App 後要重新申請。'));
    if (isIOS() && !standalone()) page.appendChild(el('p', { class: 'warn' }, 'iPhone、iPad 請先用 Safari 的「分享 → 加入主畫面」安裝，再從主畫面的 App 申請與開通；在 Safari 裡開通的不會帶到主畫面的 App。'));
    // 輸入開通碼
    page.appendChild(el('h3', null, '輸入開通碼'));
    var ta = el('textarea', { class: 'lictext', rows: '4', 'aria-label': '開通碼', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: '貼上收到的開通碼' });
    var go = el('button', { type: 'button', class: 'btn' }, '開通');
    var msg = el('p', { class: 'licmsg', 'aria-live': 'polite' });
    page.appendChild(ta); page.appendChild(go); page.appendChild(msg);
    go.addEventListener('click', function () {
      var text = ta.value;
      if (!text.trim()) { msg.textContent = '請先貼上開通碼。'; return; }
      go.disabled = true; msg.textContent = '確認中…';
      LICS.add(licEnv(), text).then(function (r) {
        if (r.ok) { // 已離開本頁也要更新首頁、分類等（§5.3）；剛驗證通過的碼立即可用，重新驗證逾時也不因此鎖住
          try { var st = licStore(), dh = LICS.deviceHex(st); if (r.dev === dh) lic.known = LICS.trust(lic.known, dh, r.code, r.info); } catch (e) { /* 讀不到就等重新驗證 */ } // 驗證用的裝置碼已變：不當真
          licPrune(); licCheck();
        }
        if (!live()) return;
        go.disabled = false;
        if (!r.ok) { msg.textContent = LIC_REASON[r.reason] || '開通碼不正確。'; if (r.reason === 'duplicate') paintStatus(); return; }
        ta.value = '';
        msg.textContent = '已開通' + scopeNames(r.info.scope) + '（序號 ' + r.info.serial + '，' + expText(r.info.expiry) + '）。' +
          (r.saved ? '' : '這次開啟期間可用，但沒有存下來，下次開啟要重新輸入；請確認不是無痕模式，或清出手機空間。');
        if (r.saved && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* 不保證 */ });
      }, function () { if (live()) { go.disabled = false; msg.textContent = LIC_REASON.unsupported; } });
    });
    // 目前狀態：與各入口共用同一份驗證結果（lic），不另外驗證，兩邊結論一致
    function paintStatus() { status.innerHTML = '<p>確認開通中…</p>'; licCheck(); }
    function renderStatus() {
      status.innerHTML = '';
      var today = SC.LIC.dayNumber(new Date()), mk = licMask();
      if (!lic.ready && !mk) { status.appendChild(el('p', null, '確認開通中…')); return; }
      if (!lic.ready) status.appendChild(el('p', null, '其他已存的開通碼確認中…')); // 剛輸入的已可用
      var list = el('ul');
      LICS.SCOPES.forEach(function (s) {
        var x = lic.scopes[s.bit], on = !!x && (mk & s.bit) !== 0;
        list.appendChild(el('li', null, '<b>' + esc(s.name) + '</b>：' + (on ? '已開通（序號 ' + x.serial + '，' + esc(expText(x.expiry)) + '）' +
          (x.expiry && x.expiry - today <= 30 ? ' <span class="warn">即將到期，請重新申請</span>' : '') : '未開通')));
      });
      status.appendChild(list);
      if (lic.failed) {
        status.appendChild(el('p', { class: 'warn' }, esc('有開通碼目前無法確認（瀏覽器不支援或逾時）；這次開啟已確認過的照常可用，其餘暫時當作未開通。已存的開通碼不會刪除。')));
        var again = el('button', { type: 'button', class: 'btn ghost' }, '重試');
        again.addEventListener('click', paintStatus);
        status.appendChild(again);
      }
      var items = lic.items || [];
      if (items.length) {
        status.appendChild(el('p', { class: 'hint' }, '已輸入的開通碼：'));
        var ol = el('ul', { class: 'liclist' });
        items.forEach(function (it) {
          var r = it.r, li = el('li'), k = lic.known && lic.known.map && Object.prototype.hasOwnProperty.call(lic.known.map, it.text) ? lic.known.map[it.text] : null;
          var info = r.ok ? r.info : (r.reason === 'timeout' || r.reason === 'unsupported') && k ? k : null;
          li.appendChild(el('span', null, info ? esc('序號 ' + info.serial + '：' + scopeNames(info.scope) + '，' + expText(info.expiry) + (r.ok ? '' : '（這次開啟已確認過，暫時無法重新確認）')) :
            esc((r.info ? '序號 ' + r.info.serial + '：' : '') + (LIC_REASON[r.reason] || '無效'))));
          var rm = el('button', { type: 'button', class: 'linkbtn' }, '移除');
          rm.addEventListener('click', function () {
            if (!window.confirm('移除這組開通碼？\n移除後要重新輸入開通碼才能再使用。')) return;
            var done = false;
            try { done = LICS.remove(licStore(), it.text); } catch (err) { done = false; }
            if (!done) toast('無法移除，請稍後再試');
            licPrune(); // 移除後立即失效，不等重新驗證
            paintStatus();
          });
          li.appendChild(rm); ol.appendChild(li);
        });
        status.appendChild(ol);
      }
    }
    paintRequest(); // 先產生申請碼（裝置碼被清掉時，舊的開通碼才會以「不是發給這個瀏覽器」列出）
    paintStatus();
    licRefresh = function () { if (!live()) return; paintRequest(); renderStatus(); }; // 不重畫輸入框，保留正在貼上的內容
  }
  // 另一個分頁產生了裝置碼或輸入了開通碼：在開通頁時更新申請碼與狀態
  var licRefresh = null;
  window.addEventListener('storage', function (e) {
    // 其他分頁或視窗修改了草稿、備份或係數表（例如升級交替時仍開著的舊版，不參與分頁鎖）：本頁暫停儲存（v1.0.5 複審 3）
    if (e.key === null || /^sis:(draft|coef)/.test(e.key)) holdWrites('foreign');
    if (e.key === null || e.key === 'sis:device' || e.key === 'sis:license') {
      // 裝置碼變了（或資料被清除）：舊的授權立即失效，不等重新驗證
      if (e.key !== 'sis:license') { lic.scopes = {}; lic.known = {}; lic.items = []; if (lic.ready || view.mask > 0) licApply(); }
      else licPrune(); // 開通碼清單有變：被移除的立即失效
      if (licRefresh) licRefresh();
      licCheck();
    }
  });

  // ---------- 開通狀態與各入口（L3b，規劃書 §4.1、§4.3、§5.3） ----------
  // 開啟時先當作未開通，驗證完成再顯示已開通項目；之後依今天日期同步換算（到期日當天仍可用）
  var ALL_SCOPES = LICS ? LICS.ALL : 7;
  var lic = { ready: !LICS || !SC.LIC, failed: false, scopes: {}, known: {}, items: [] };
  var licSeq = 0, licNotice = '', startCalc = false, modLic = null;
  var view = { mask: -1, ready: null, failed: null }; // 目前畫面是依哪個開通狀態畫的
  function licMask() { return LICS && SC.LIC ? LICS.maskAt(lic.scopes, SC.LIC.dayNumber(new Date())) : 0; }
  // 沒載入開通模組時：計算工具一律當作未開通，查驗判定照常
  function canOpenM(m) { return LICS ? LICS.canOpen(m, licMask()) : !!m && m.group.indexOf('calc-') !== 0; }
  function canShareM(m) { return LICS ? LICS.canShare(m, licMask()) : false; }
  function coefOk() { return !!LICS && LICS.allowed('coef', licMask()); }
  function calcAny() { return M.list.some(function (m) { return m.group.indexOf('calc-') === 0 && canOpenM(m); }) || coefOk(); }
  function calcGroupsShown() { return SC.calc.GROUPS.filter(function (g) { return M.list.some(function (m) { return m.group === g[0] && canOpenM(m); }); }); }
  function favShown() { return favs.filter(function (id) { return canOpenM(M.byId(id)); }); }
  function scopeNames(mask) { return (LICS ? LICS.SCOPES : []).filter(function (s) { return mask & s.bit; }).map(function (s) { return s.name; }).join('、'); }
  // 首頁「更多功能（需開通）」圖塊
  function moreTile(mk) {
    var rest = scopeNames(ALL_SCOPES & ~mk);
    return el('a', { class: 'cat cat-calc cat-more', href: '#/lic' }, '<span class="ic" aria-hidden="true">＋</span><span class="tt">更多功能（需開通）</span><span class="ds">' +
      esc(mk ? '尚未開通的計算工具：' + rest + '。點此申請與輸入開通碼' : '計算工具（機電、土建、共同）與材料係數表，輸入開通碼後使用。點此申請與輸入開通碼') + '</span>');
  }
  function sameView() { return !view.held && view.mask === licMask() && view.ready === lic.ready && view.failed === lic.failed; }
  function markView() {
    var wasHeld = !!(view && view.held); // 計算時發現開通收回、已清掉結果（可能沒有說明列；v1.0.5 複審 9 R8-2）
    view = { mask: licMask(), ready: lic.ready, failed: lic.failed };
    var held = app.querySelector && app.querySelector('.licheld');
    if (held && held.parentNode) held.parentNode.removeChild(held); // 開通狀態已同步（恢復可用）：移除保留畫面的說明
    if ((held || wasHeld) && modLic && modLic.redraw) modLic.redraw(); // 依目前輸入重算結果
  }
  // 需開通的頁面：可用回傳 false；否則畫「確認開通中」、無法確認時提供重試，或轉走並回傳 true
  function licBlocked(title, ok) {
    if (ok()) return false;
    if (!lic.ready || lic.failed) {
      setTitle(title, true);
      var p = el('div', { class: 'prose lic' });
      app.innerHTML = ''; app.appendChild(p); dirty = false; // 原畫面已換掉，沒有未儲存的內容（v1.0.5 複審 7 後子代理）
      if (!lic.ready) { p.appendChild(el('p', { 'aria-live': 'polite' }, '確認開通中…')); return true; }
      p.appendChild(el('p', { class: 'warn' }, '無法確認開通狀態（瀏覽器不支援或逾時），暫時當作未開通；已存的開通碼不會刪除。'));
      var again = el('button', { type: 'button', class: 'btn ghost' }, '重試');
      again.addEventListener('click', function () { p.innerHTML = '<p aria-live="polite">確認開通中…</p>'; view.ready = null; licCheck(); });
      p.appendChild(again);
      p.appendChild(el('p', null, '<a href="#/lic">開通更多功能 ›</a>'));
      return true;
    }
    // 開啟時直接進入計算工具、但沒有開通：先顯示首頁，不改設定值；其餘轉到開通頁
    var to = startCalc ? '#/home' : '#/lic';
    startCalc = false;
    leaveBlank(); // 已在呼叫前確認放棄（換頁、重新讀取、重新載入係數表）：清掉舊畫面再轉址，到達時沒有舊輸入可再詢問或被改動（v1.0.5 複審 8 後）
    location.replace(to);
    return true;
  }
  // 使用中的功能到期或被移除：離開該畫面並說明（草稿、收藏、係數表都保留）
  function licLost() {
    licNotice = lostText(view.mask & ~licMask());
    if (location.hash === '#/lic') { licNotice = ''; if (licRefresh) licRefresh(); return; }
    // 畫面上有未儲存的內容：不強制離開，保留畫面讓使用者記下；需要開通的計算、分享、係數表寫入在執行前各自重新判斷，已無法使用（v1.0.5 複審 7）
    if (unsaved()) { licHeld(); return; }
    location.replace('#/lic'); // 沒有未儲存內容才離開；到達前若又出現未儲存內容，route 照一般換頁先確認（v1.0.5 複審 8）
  }
  // 授權收回但保留畫面：頂端說明一次，按「前往開通頁」照一般換頁先確認放棄未儲存的內容
  function licHeld() {
    if (modLic && modLic.hold) modLic.hold(); // 每次都清（重複呼叫結果相同）：保留期間開通短暫恢復又收回時，也不留下新算出的結果
    view.held = true; // 開通恢復成原狀時 sameView 也不能略過：要移除說明並重算（v1.0.5 複審 8）
    var t = licNotice + ' 這個畫面上尚未儲存的輸入先保留，請記下後再離開；需要開通的功能已停止。';
    var old = app.querySelector('.licheld');
    if (old) { old.firstChild.textContent = t; return; } // 只顯示一列；原因改變（例如由無法確認變成到期）時更新文字
    var b = el('div', { class: 'banner st-fail licheld', role: 'alert' });
    var sp = el('span', null, ''); sp.textContent = t; b.appendChild(sp);
    var go = el('button', { type: 'button', class: 'btn ghost' }, '前往開通頁');
    go.addEventListener('click', function () { location.hash = '#/lic'; });
    b.appendChild(go);
    app.insertBefore(b, app.firstChild);
  }
  // 失去授權的說明：驗證不了（逾時、不支援）與真的到期或移除分開說；只提到失去的範圍
  function lostText(lost) {
    var names = scopeNames(lost & ALL_SCOPES);
    if (lic.failed) return '暫時無法確認開通狀態（瀏覽器不支援或逾時），' + (names ? names + '的' : '') + '功能先隱藏；已存的開通碼不會刪除，可在本頁按「重試」或稍後重新開啟。';
    return '開通已到期或已移除，' + (names ? names + '的' : '相關') + '功能已隱藏。已存的草稿' + (lost & 2 ? '、我的最愛與材料係數表' : '與我的最愛') + '都保留，重新開通後即可繼續使用。';
  }
  // 開通狀態可能改變後：只更新受影響的畫面；仍有授權的頁面不重畫，保留輸入與焦點
  function licApply(force) {
    // R3：網址已改、換頁事件還沒處理時，處理的應是即將畫出的畫面：交給 route（它會重新檢查開通並更新標記），不動目前畫面（v1.0.5 複審 6 後）
    if (routeHash !== null && (location.hash || '#/') !== routeHash) return;
    if (!force && sameView()) return;
    var h = location.hash || '#/', was = view.mask;
    if (h === '#/lic') { markView(); if (licRefresh) licRefresh(); return; }
    var m = h.indexOf('#/m/') === 0 ? M.byId(h.slice(4)) : null;
    if (m && LICS && LICS.gated(m)) {
      var before = LICS.canOpen(m, was < 0 ? 0 : was);
      if (before && canOpenM(m)) { markView(); return; }
      if (before) { licLost(); return; }
      route(); return; // 原本在等待或無法確認
    }
    if (m) { // 查驗判定：只重畫結果區的分享按鈕
      markView();
      if (modLic && modLic.id === m.id && modLic.share !== canShareM(m)) { modLic.share = canShareM(m); modLic.redraw(); }
      return;
    }
    if (h === '#/coef') {
      if (LICS && LICS.allowed('coef', was < 0 ? 0 : was)) { if (coefOk()) markView(); else licLost(); return; }
      route(); return;
    }
    if (h === '#/c/calc' && was > 0 && calcAnyWith(was) && !calcAny()) { licLost(); return; }
    if (h === '#/c/calc' && was > 0 && (was & ~licMask())) toast(lostText(was & ~licMask())); // 部分範圍失去授權：分類頁重畫並說明
    if (h === '#/c/calc' || h === '#/' || h === '#' || h === '#/home' || h === '#/fav' || h === '#/settings') { route(); return; }
    markView();
  }
  function calcAnyWith(mask) { return !!LICS && (M.list.some(function (m) { return LICS.gated(m) && LICS.canOpen(m, mask); }) || LICS.allowed('coef', mask)); }
  // 重新驗證已存的開通碼（開啟、回到前景、其他分頁變更、輸入或移除後）
  // 逾時或暫時不支援的碼，若這次開啟已驗證通過過就沿用（到期仍依日期換算），不因手機喚醒較慢就把使用中的人踢出；
  // 已移除的碼不在清單上，不會被沿用
  function licCheck(tries) {
    if (!LICS || !SC.LIC) { lic.ready = true; licApply(); return; }
    var seq = ++licSeq, p, en = licEnv();
    try { p = LICS.evaluate(en); } catch (e) { p = Promise.reject(e); }
    p.then(function (e) {
      if (seq !== licSeq) return;
      // 驗證期間裝置碼或清單被其他分頁改了（storage 事件可能還沒到）：這份結果作廢，先剔除失效的再重驗
      var st = licStore(), changed = true;
      try { changed = e.dev !== LICS.deviceHex(st) || e.list.join('\n') !== LICS.current(st).join('\n'); } catch (x) { changed = true; }
      if (changed) {
        if ((tries || 0) < 3) { licPrune(); licCheck((tries || 0) + 1); return; }
        lic.ready = true; lic.failed = true; lic.scopes = {}; lic.known = {}; lic.items = []; // 一直在變：當作無法確認
        licApply(); if (licRefresh) licRefresh(); return;
      }
      var r = LICS.scopesFrom(e.items, lic.known, e.dev);
      lic.ready = true; lic.failed = !!e.failed; lic.scopes = r.scopes; lic.known = r.known; lic.items = e.items || [];
      licApply(); if (licRefresh) licRefresh();
    }, function () { // 不應發生（evaluate 一律 resolve）：當作未開通
      if (seq !== licSeq) return;
      lic.ready = true; lic.failed = true; lic.scopes = {}; lic.known = {}; lic.items = [];
      licApply(); if (licRefresh) licRefresh();
    });
  }
  // 清單有變（移除、其他分頁改動、剛輸入）：立即只保留仍在清單上、同一裝置這次開啟驗證通過過的碼，再等重新驗證。
  // 第一次驗證還沒完成時也套用（剛輸入且驗證通過的碼立即可用，其他仍顯示「確認開通中」）
  function licPrune() {
    if (!LICS) return;
    try {
      var st = licStore(), list = LICS.current(st), r = LICS.prune(lic.known, list, LICS.deviceHex(st));
      lic.scopes = r.scopes; lic.known = r.known;
      // 明細：只拿掉不在清單上的；剛輸入、已可信但還沒在明細裡的補上（才有移除按鈕）
      var items = (lic.items || []).filter(function (it) { return list.indexOf(it.text) >= 0; }), has = items.map(function (it) { return it.text; });
      Object.keys(r.known.map).forEach(function (t) { if (has.indexOf(t) < 0) items.push({ text: t, r: { ok: true, reason: '', info: r.known.map[t] } }); });
      lic.items = items;
    } catch (e) { lic.scopes = {}; lic.known = {}; lic.items = []; }
    if (lic.ready || (view.mask > 0 && (view.mask & ~licMask()))) licApply(); // 未就緒時範圍變小也立即收回畫面
    if (licRefresh) licRefresh();
  }
  // 跨過台灣午夜時依新日期重新判斷（背景時計時器可能延後，回到前景另會重新驗證）
  var licTimer = 0;
  function licMidnight() {
    clearTimeout(licTimer);
    licTimer = setTimeout(function () { licApply(); licMidnight(); }, (LICS ? LICS.msToMidnight(new Date()) : 3600000) + 1000);
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { licCheck(); licMidnight(); } });
  window.addEventListener('pageshow', function (e) {
    // 從往返快取（bfcache）回到頁面：單一分頁鎖可能已在離開時放掉，重新載入以重新取得（v1.0.5 複審 2 後子代理審查 N3）
    if (e.persisted && !noTabLock) {
      if (dirty || coefBusy() || draftLostBak) holdWrites('bfcache'); // 有未儲存內容：不直接重新載入，先暫停儲存，讓使用者記下內容再自行重新載入（v1.0.5 複審 3）
      else location.reload();
      return;
    }
    if (e.persisted) { licCheck(); licMidnight(); }
  });

  // ---------- 路由 ----------
  var firstRoute = true, routeHash = null; // routeHash：實際顯示中的畫面；'' 表示畫面已清空、等待轉址目的頁畫出
  // 轉址前清掉舊畫面（v1.0.5 複審 8 後）：沒有舊輸入可被改動，到達時不必再詢問；網址回到原畫面也會重新畫出（不會停在空白）
  function leaveBlank() { app.innerHTML = ''; dirty = false; routeHash = ''; }
  // 網址改變時：與目前畫面相同（取消離開時改回、或 A→B→A 已抵銷）就不重畫；直接呼叫 route() 照常重畫（v1.0.5 複審 5 後子代理 N2）
  function onHash() { if (routeHash !== null && (location.hash || '#/') === routeHash) { licResync(); return; } route(); }
  // 換頁事件待處理期間 licApply 會略過（R3）；網址回到目前畫面時補做一次，授權收回不被吞掉（v1.0.5 複審 6 後子代理盤點）
  function licResync() { if (!sameView()) licApply(); }
  // 實際顯示中的畫面是不是 hash（R3）：原地重畫只更新真的顯示中的畫面，不看尚未處理的網址
  function shown(hash) { return routeHash === hash && (location.hash || '#/') === hash; }
  function route() {
    // 離開有未儲存內容的畫面（存檔失敗、項目暫停儲存，或暫停儲存期間的係數表表單）：先確認，取消就留在原畫面（v1.0.5 複審 5）
    //   授權收回（licLost）只在沒有未儲存內容時離開；有則保留畫面（licHeld）
    //   範圍（R2）：一般狀態的係數表編輯表單、匯入預覽也確認（v1.0.5 複審 6 後）
    if (routeHash !== null && routeHash !== '' && (location.hash || '#/') !== routeHash && unsaved() && // 畫面已清空（''）時沒有可保留的畫面
      !window.confirm('這個畫面有尚未儲存的內容，離開後會消失。仍要離開？')) { location.hash = routeHash; licResync(); return; }
    // 新版已就緒、先前因未儲存而延後：換頁時重新載入（已確認放棄未儲存的內容）
    if (swUpd && swUpd.reloadPending) { location.reload(); return; }
    dirty = false;
    var h = location.hash || '#/';
    // 剛開啟軟體（無指定頁）且設定了固定開啟的分類 → 直接進入
    if (firstRoute && (h === '#/' || h === '#') && own(START_PAGES, settings.startPage)) { firstRoute = false; startCalc = settings.startPage === 'calc'; location.replace(START_PAGES[settings.startPage].hash); return; }
    firstRoute = false;
    if (h !== '#/c/calc') startCalc = false; // 只有開啟時直接進入計算工具的那一次，未開通才回首頁
    modLic = null;
    if (h.indexOf('#/m/') === 0) moduleView(h.slice(4));
    else if (h.indexOf('#/c/') === 0) { var ck = h.slice(4); if (own(CATS, ck)) { lastCat = ck; backTo = ''; } category(ck); }
    else if (h === '#/fav') favView();
    else if (h === '#/settings') settingsView();
    else if (h === '#/about') aboutView();
    else if (h === '#/coef') coefView();
    else if (h === '#/lic') licView();
    else home();
    // R3：只有畫面真的畫出（分派途中沒有轉址）才記為目前畫面；轉址時清空舊畫面（leaveBlank），轉址那次換頁由 route 正常畫出
    if ((location.hash || '#/') === h) routeHash = h; else { leaveBlank(); return; }
    markView();
    window.scrollTo(0, 0);
  }
  // 返回鍵依頁面層級回上一層（不依瀏覽紀錄，避免固定開啟分類時回不到選擇頁）
  document.getElementById('back').addEventListener('click', function () {
    var h = location.hash || '#/';
    if (h.indexOf('#/m/') === 0) {
      var m = M.byId(h.slice(4));
      // 從首頁的我的最愛、最愛頁點進來的回原頁；其餘回所屬分類
      if (backTo === '#/home' || backTo === '#/' || backTo === '#/fav') { location.hash = backTo === '#/' ? '#/home' : backTo; return; }
      location.hash = '#/c/' + (catOf(m) || lastCat);
    } else if (h === '#/coef') location.hash = '#/c/calc';
    else location.hash = '#/home';
  });
  document.getElementById('fav').addEventListener('click', function () {
    var id = this.dataset.id; if (!id) return;
    paintStar(this, toggleFav(id));
  });
  window.addEventListener('hashchange', onHash);
  route();
  licCheck(); licMidnight();

  // ---------- 本版更新內容：進版後第一次開啟顯示，按「關閉」後不再出現（說明與依據 → 版本紀錄可再看） ----------
  function logHtml(list) {
    return list.length ? list.map(function (e) {
      return '<h4>V' + esc(e.v) + (e.date ? '（' + esc(e.date) + '）' : '') + '</h4><ul>' + e.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    }).join('') : '<p>（尚無紀錄）</p>';
  }
  if (REL) {
    try {
      REL.showNotes({ doc: document, store: localStorage, hasOld: HAS_OLD, ver: VER, log: window.SC_CHANGELOG, html: logHtml });
    } catch (e) { /* localStorage 不能用：不跳出 */ }
  }

  // ---------- 輸入模式（手機）：鍵盤開啟時收起底部選單與結果列、縮小標題列，並把輸入中的欄位捲到可見處 ----------
  // 手機放大字型（網頁整體放大）再加上鍵盤，三條固定列會佔掉約一半畫面（2026-11-19 量測 150%：166/330 px）。
  // 斷點與 app.css 共用同一條媒體查詢；平板維持原樣
  var narrowMq = window.matchMedia ? window.matchMedia('(max-width: 699.98px)') : { matches: window.innerWidth < 700 };
  function isTextField(t) {
    return !!t && t.tagName === 'INPUT' && !!t.closest('.form') && ['text', 'number', 'search', 'tel', ''].indexOf(t.type || '') >= 0;
  }
  // 捲動目標：表格輸入格以所在列為準（欄名在表頭，不把整張表拉回而讓目前格子落到鍵盤下）；一般欄位含標籤
  function targetOf(t) { return t.closest('.rrow') || t.closest('.fld') || t; }
  function keepVisible() {
    var t = document.activeElement;
    if (!document.body.classList.contains('typing') || !isTextField(t) || !narrowMq.matches) return;
    var vv = window.visualViewport, vTop = vv ? vv.offsetTop : 0, vBot = vv ? vv.offsetTop + vv.height : window.innerHeight;
    var hd = document.querySelector('header.top'), hb = hd ? hd.getBoundingClientRect() : null;
    var top = Math.max(vTop, hb && hb.bottom > vTop ? hb.bottom : vTop) + 6; // 標題列實際底緣與可視區交集
    var bot = vBot - 8;
    var r = t.getBoundingClientRect(), g = targetOf(t).getBoundingClientRect();
    var want = 0;
    if (g.bottom - g.top > bot - top) {         // 標籤與輸入框放不下：優先保留輸入框
      if (r.bottom > bot) want = r.bottom - bot; else if (r.top < top) want = r.top - top;
    } else if (g.bottom > bot) want = g.bottom - bot;
    else if (g.top < top) want = g.top - top;
    if (Math.abs(want) > 1) window.scrollBy(0, want);
  }
  var rafPending = false, scrollTimers = [], typingTimer = null;
  function scheduleKeep() {
    if (rafPending) return;
    rafPending = true;
    (window.requestAnimationFrame || setTimeout)(function () { rafPending = false; keepVisible(); });
  }
  function cancelScrolls() { scrollTimers.forEach(clearTimeout); scrollTimers = []; }
  function setTyping(on) {
    document.body.classList.toggle('typing', on);
    if (!on) cancelScrolls();
  }
  var doneBtn = document.getElementById('doneTyping');
  var kbSeen = false;   // 已看到鍵盤開啟（可視區明顯縮小）；欄位之間切換時保留
  var kbClosed = false; // 鍵盤已收起但焦點仍在欄位：延遲同步、斷點變化都不可再自行打開輸入模式
  var doneHadFocus = false; // 「完成」按鈕最後是否持有焦點（隱藏時瀏覽器會先移除焦點）
  doneBtn.addEventListener('focus', function () { doneHadFocus = true; });
  document.addEventListener('focusin', function (e) { if (e.target !== doneBtn) doneHadFocus = false; });
  function kbRatio() {
    var vv = window.visualViewport;
    if (!vv || Math.abs((vv.scale || 1) - 1) > 0.01) return NaN; // 雙指縮放中不判斷鍵盤
    return vv.height / window.innerHeight;
  }
  // 依目前焦點與斷點同步輸入模式（表單重建、斷點變化時呼叫）；焦點在「完成」按鈕上時維持，避免按鈕自己消失
  function syncTyping() {
    var a = document.activeElement;
    // 轉寬畫面時按鈕會被樣式隱藏，瀏覽器可能先把焦點丟回 body：以 doneHadFocus 判斷原本焦點在「完成」，改移到標題
    if (!narrowMq.matches && (a === doneBtn || ((!a || a === document.body) && doneHadFocus))) {
      var t = document.getElementById('title'); if (t) t.focus({ preventScroll: true }); a = document.activeElement;
    }
    doneHadFocus = a === doneBtn;
    var on = (isTextField(a) || a === doneBtn) && narrowMq.matches && !kbClosed;
    setTyping(on);
    if (on) scheduleKeep();
  }
  // 鍵盤開關偵測：可視區高度相對版面高度明顯縮小＝鍵盤開；回復＝鍵盤收起（Android 返回鍵只收鍵盤、焦點仍在欄位）
  function kbCheck() {
    if (!narrowMq.matches || !isTextField(document.activeElement)) return;
    var ratio = kbRatio();
    if (!(ratio > 0)) return;
    if (ratio < 0.8) { kbSeen = true; kbClosed = false; if (!document.body.classList.contains('typing')) setTyping(true); }
    else if (ratio > 0.92 && kbSeen) { kbSeen = false; kbClosed = true; clearTimeout(typingTimer); setTyping(false); }
  }
  document.addEventListener('focusin', function (e) {
    if (!isTextField(e.target) || !narrowMq.matches) return;
    clearTimeout(typingTimer);
    cancelScrolls(); // 快速切換欄位時取消前一欄的排程
    kbClosed = false; // 新一輪輸入
    var ratio = kbRatio(); if (ratio < 0.8) kbSeen = true; // 鍵盤已開著（欄位之間切換）：沿用並取樣目前尺寸
    setTyping(true);
    // 等鍵盤彈出與版面收起後再捲動（執行時再核對目前焦點與斷點）
    scrollTimers.push(setTimeout(scheduleKeep, 120), setTimeout(scheduleKeep, 400));
  });
  document.addEventListener('focusout', function () {
    // 在欄位之間切換時不閃動：稍候確認焦點已離開所有輸入欄
    clearTimeout(typingTimer);
    typingTimer = setTimeout(syncTyping, 150);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () { kbCheck(); scheduleKeep(); });
    window.visualViewport.addEventListener('scroll', scheduleKeep);
  }
  if (narrowMq.addEventListener) narrowMq.addEventListener('change', syncTyping);
  else if (narrowMq.addListener) narrowMq.addListener(syncTyping); // 較舊的 Safari
  window.addEventListener('hashchange', function () { setTyping(false); });
  // 「完成」：收起鍵盤並恢復底部選單與結果列（也是鍵盤偵測失效時的手動退出）
  doneBtn.addEventListener('click', function () {
    clearTimeout(typingTimer);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    kbSeen = false; kbClosed = false;
    setTyping(false);
    var t = document.getElementById('title'); if (t) t.focus({ preventScroll: true }); // 焦點移到穩定可見的標題
  });

  // 離線快取
  // 新版安裝失敗（下載、核對不符）：提示一次，說明頁顯示並可重新檢查（v1.0.5 資安審查）
  // 狀態改變時重畫說明頁（失敗提示與重試入口隨狀態顯示；v1.0.5 複審 1）
  var swUpd = { fail: false, reg: null, checking: false, reloadPending: false, attempt: 0 };
  // 延後中的重新載入：沒有未儲存的輸入、係數表表單也已關閉時才執行（係數表存好、還原或取消時呼叫；v1.0.5 複審 2）
  function swReloadIfPending(redraw) {
    if (!swUpd || !swUpd.reloadPending || dirty || (!redraw && coefBusy())) return false;
    location.reload(); return true;
  }
  function swSet(fail, msg) {
    swUpd.fail = fail; swUpd.checking = false;
    if (msg) toast(msg);
    if (shown('#/about')) aboutView();
  }
  // att：開始監看時的檢查編號；之後有新一次檢查（或逾時作廢）就不再改動狀態（v1.0.5 複審 3）
  var swSeen = [], swRegs = [];
  function swWatch(w, att) {
    if (!w || swSeen.indexOf(w) >= 0) return; // 同一個 Worker 只綁一次來源檢查編號（v1.0.5 複審 5）
    swSeen.push(w);
    w.addEventListener('statechange', function () {
      if (att !== swUpd.attempt) {
        // 較早一次檢查開始的下載：失敗仍提示（不改動目前這次檢查的進行狀態），成功啟用由 controllerchange 處理（v1.0.5 複審 3 後）
        if (w.state === 'redundant' && !swUpd.done && !(swUpd.reg && (swUpd.reg.installing || swUpd.reg.waiting))) {
          swUpd.fail = true; toast('新版下載失敗，仍使用目前版本；可到「說明」頁重新檢查');
          if (shown('#/about')) aboutView();
        }
        return;
      }
      if (w.state === 'redundant' && !swUpd.done && !(swUpd.reg && (swUpd.reg.installing || swUpd.reg.waiting))) swSet(true, '新版下載失敗，仍使用目前版本；可到「說明」頁重新檢查');
      if (w.state === 'activated') { swUpd.done = true; swSet(false); }
    });
  }
  function swRegister() {
    var att = swUpd.attempt; // 發出註冊時的檢查編號：晚到的註冊結果不歸到之後的檢查（v1.0.5 複審 4）
    return navigator.serviceWorker.register('sw.js').then(function (reg) {
      swUpd.reg = reg;
      swWatch(reg.installing, att);
      if (swRegs.indexOf(reg) < 0) { swRegs.push(reg); reg.addEventListener('updatefound', function () { swWatch(reg.installing, swUpd.attempt); }); } // 同一註冊物件只掛一次
      return reg;
    });
  }
  function swRetry() {
    if (swUpd.checking) return;
    swUpd.checking = true; swUpd.done = false;
    // 每次檢查有自己的編號：逾時後才到的舊結果不改畫面狀態（v1.0.5 複審 2）
    var my = ++swUpd.attempt;
    function cur() { return my === swUpd.attempt; }
    if (shown('#/about')) aboutView();
    var tm = setTimeout(function () { if (cur() && swUpd.checking) { swUpd.attempt++; swSet(true, '檢查更新逾時，請稍後再試'); } }, 60000);
    var p = swUpd.reg ? swUpd.reg.update().then(function () { return swUpd.reg; }) : swRegister();
    p.then(function () { clearTimeout(tm); }, function () { clearTimeout(tm); });
    p.then(function (reg) {
      if (!cur()) return;
      if (reg.installing || reg.waiting) { swUpd.checking = false; toast('正在下載新版'); if (shown('#/about')) aboutView(); }
      else swSet(false, '已是最新版本');
    }, function () { if (cur()) swSet(true, '無法連線檢查更新，請稍後再試'); });
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // 新版整組快取完成並啟用後，重新載入一次，讓畫面與程式都換成同一組新版（輸入暫存在本機，不會遺失）
    // 每次換成新的 controller（含第一次安裝）都重新載入一次：第一次開啟時頁面是直接從網路載入，
    // 重新載入後改由核對過的整組快取提供（輸入暫存在本機，不會遺失）
    // 目前畫面有未儲存的輸入時延後：輸入存好或離開這個畫面時才重新載入（v1.0.5 複審 1）
    var reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloaded) return;
      if (draftLostBak || writeHold) { swUpd.reloadBlocked = true; toast(draftLostBak ? '新版已就緒；請先在設定頁處理原本的暫存輸入備份原文，暫不重新載入' : '新版已就緒；本頁已暫停儲存，請依畫面上方說明重新載入'); return; }
      if (dirty || coefBusy()) { swUpd.reloadPending = true; toast('新版已就緒；目前的輸入尚未儲存，暫不重新載入'); return; }
      reloaded = true; location.reload();
    });
    swRegister().catch(function () { swSet(true); }); // 註冊失敗：說明頁顯示並可重試
  }
  } // start()
})();
