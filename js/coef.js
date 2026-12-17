/* 計算工具第 4 批 4b：材料係數表（擴充規劃書 §18）
 * 使用者把可重用的產品規格與計算係數存成「係數組」，計算時帶入；可匯出、匯入給同事。
 * 純函式，可在 Node 測試（儲存體以參數傳入）；畫面在 ui.js。須在 calc-mat.js 之後載入。
 * - 不沿用 ui.js 的 load／save（它們把讀取失敗當成無資料、吞掉寫入錯誤）：讀取回傳明確狀態，只有「空」可初始化。
 * - 匯入只 JSON.parse、不執行內容；只取自有鍵，以白名單重建新物件；比對用 Map。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  if (!SC.calcMat && typeof require === 'function') require('./calc-mat.js');
  var MAT = SC.calc.MAT, FIELDS = MAT.FIELDS;

  var KEY = 'sis:coef', PREV_KEY = 'sis:coef:prev', PREV_KEYS = [PREV_KEY, 'sis:coef:prev2'], VER = 1, MAX_SETS = 200, MAX_NAME = 40, MAX_SRC = 100, MAX_BYTES = 256 * 1024;
  var KINDS = { tile: { title: '磁磚', mod: 'calcTile' }, floor: { title: '木地板', mod: 'calcFloor' }, paint: { title: '油漆', mod: 'calcPaint' }, mortar: { title: '水泥砂漿（自訂配比）', mod: 'calcMortar' } };
  var KIND_ORDER = ['tile', 'floor', 'paint', 'mortar'];
  var STATE = { empty: '空', ok: '正常', corrupt: '損壞', newer: '版本較新', error: '無法存取' };
  // 控制字元與看不見的格式字元（零寬、文字方向控制、BOM）：名稱看起來相同卻不同組、或反向顯示，一律拒收
  var CTRL = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/;
  // 孤立代理字元（無法以 UTF-8 正確存檔，且會讓匯出檔變大）
  function badText(s) { if (CTRL.test(s)) return true; try { encodeURIComponent(s); return false; } catch (e) { return true; } }
  var ID_RE = /^[A-Za-z0-9_-]{1,40}$/, DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var SET_KEYS = ['id', 'kind', 'name', 'src', 'fields', 'updated'];

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function chars(s) { return Array.from(s).length; }
  function kindOk(k) { return typeof k === 'string' && own(KINDS, k); }
  // YYYY-MM-DD 且為日曆上存在的日期（2026-02-31 不收；v1.0.5 複審 1）。以閏年規則直接計算，不經 Date（Date.UTC 會把 0099 年當成 1999 年；複審 2）
  function dateOk(s) {
    if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    if (m < 1 || m > 12 || d < 1) return false;
    var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }
  // 本機已存的資料：v1.0.4 只要求 YYYY-MM-DD 格式（可能存有 2026-02-31），升級後照樣可讀，不因此鎖住整份係數表（v1.0.5 複審 2）；新匯入仍用 dateOk
  function storedDateOk(s) { return typeof s === 'string' && DATE_RE.test(s); }
  function keyOf(kind, name) { return kind + '\u0000' + name; }

  var idSeq = 0;
  function newId() { idSeq = (idSeq + 1) % 1679616; return 'c' + Date.now().toString(36) + idSeq.toString(36) + Math.floor(Math.random() * 1679616).toString(36); }

  // 單一係數組檢查並重建（白名單）。opts.keepId：本機資料須有合法 id；否則給新 id。
  // 回傳 { set } 或 { err, name, kind }（name、kind 只在是字串時帶回，供預覽列名）
  function cleanSet(raw, opts) {
    opts = opts || {};
    if (!isObj(raw)) return { err: '不是係數組物件' };
    var kind = own(raw, 'kind') ? raw.kind : undefined, nm = own(raw, 'name') && typeof raw.name === 'string' ? raw.name.trim() : '';
    function bad(msg) { return { err: msg, name: nm, kind: kindOk(kind) ? kind : '' }; }
    if (!kindOk(kind)) return bad('類別不正確');
    if (!own(raw, 'name') || typeof raw.name !== 'string') return bad('缺少名稱');
    if (!nm) return bad('名稱空白');
    if (chars(nm) > MAX_NAME) return bad('名稱超過 ' + MAX_NAME + ' 字');
    if (badText(nm)) return bad('名稱含控制字元或看不見的格式字元');
    var src = '';
    if (own(raw, 'src') && raw.src !== undefined) {
      if (typeof raw.src !== 'string') return bad('出處不是文字');
      src = raw.src.trim();
      if (chars(src) > MAX_SRC) return bad('出處超過 ' + MAX_SRC + ' 字');
      if (badText(src)) return bad('出處含控制字元或看不見的格式字元');
    }
    if (!own(raw, 'fields') || !isObj(raw.fields)) return bad('缺少欄位資料');
    var spec = FIELDS[kind], f = raw.fields, out = {}, keys = Object.keys(f);
    for (var n = 0; n < keys.length; n++) if (!own(spec, keys[n])) return bad('含不認得的欄位'); // 不逐字顯示鍵名（v1.0.5）
    var sk = Object.keys(spec);
    for (var i = 0; i < sk.length; i++) {
      var k = sk[i], s = spec[k];
      if (!own(f, k)) { if (s.req) return bad('缺少必填欄位：' + s.label); continue; }
      var x = f[k];
      if (s.str) { if (typeof x !== 'string' || !s.ok(x)) return bad(s.label + '的值不正確'); }
      else if (!isNum(x) || !s.ok(x)) return bad(s.label + '的值不正確或超出範圍');
      out[k] = x;
    }
    // 不認得的鍵、格式不符的 updated、識別碼：本機資料與匯入檔都視為無效（v1.0.5 起匯入檔也不再略過；選填欄位出現就驗證）
    var rk = Object.keys(raw).filter(function (k) { return SET_KEYS.indexOf(k) < 0; });
    if (rk.length) return bad('含不認得的資料'); // 不逐字顯示鍵名（v1.0.5）
    if (own(raw, 'updated') && !(opts.keepId ? storedDateOk(raw.updated) : dateOk(raw.updated))) return bad('更新日期格式不正確');
    var id;
    if (opts.keepId) {
      if (!own(raw, 'id') || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return bad('識別碼不正確');
      id = raw.id;
      // 本機資料要逐字可重建：未去空白的名稱或出處視為無效（整表回報損壞、保留原字串），不在下次儲存時悄悄改掉
      if (raw.name !== nm || (own(raw, 'src') && raw.src !== src)) return bad('名稱或出處前後有空白');
    } else {
      if (own(raw, 'id') && !(typeof raw.id === 'string' && ID_RE.test(raw.id))) return bad('識別碼不正確'); // 匯入時另給新 id，但格式仍須正確
      id = newId();
    }
    var set = { id: id, kind: kind, name: nm, src: src, fields: out };
    if (own(raw, 'updated')) set.updated = raw.updated;
    return { set: set };
  }

  // 整份係數組清單（本機或要寫入的）：全部有效、數量、id 與「類別＋名稱」不重複
  function checkSets(sets) {
    if (!Array.isArray(sets)) return { err: '係數組清單不是陣列' };
    if (sets.length > MAX_SETS) return { err: '超過 ' + MAX_SETS + ' 組' };
    var ids = new Map(), names = new Map(), out = [];
    for (var i = 0; i < sets.length; i++) {
      var c = cleanSet(sets[i], { keepId: true });
      if (c.err) return { err: '第 ' + (i + 1) + ' 組：' + c.err };
      if (ids.has(c.set.id)) return { err: '第 ' + (i + 1) + ' 組：識別碼重複' };
      var nk = keyOf(c.set.kind, c.set.name);
      if (names.has(nk)) return { err: '第 ' + (i + 1) + ' 組：同類別名稱重複' }; // 不逐字顯示組名（v1.0.5）
      ids.set(c.set.id, 1); names.set(nk, 1); out.push(c.set);
    }
    return { sets: out };
  }

  // 解析本機原始字串 → { state, sets?, reason?, raw }
  function parseStored(raw) {
    if (raw === null || raw === undefined) return { state: 'empty', sets: [], raw: null };
    var o;
    try { o = JSON.parse(raw); } catch (e) { return { state: 'corrupt', reason: '內容不是有效的 JSON', raw: raw }; }
    if (!isObj(o)) return { state: 'corrupt', reason: '格式不符', raw: raw };
    if (!own(o, 'v') || typeof o.v !== 'number' || !Number.isInteger(o.v) || o.v < 1) return { state: 'corrupt', reason: '缺少或不正確的版本', raw: raw };
    if (o.v > VER) return { state: 'newer', reason: '資料版本 ' + o.v + ' 較新，請更新本工具', raw: raw };
    if (!own(o, 'sets')) return { state: 'corrupt', reason: '缺少係數組清單', raw: raw };
    var extra = Object.keys(o).filter(function (k) { return k !== 'v' && k !== 'sets'; });
    if (extra.length) return { state: 'corrupt', reason: '含不認得的資料', raw: raw }; // 不在下次儲存時悄悄丟掉；不逐字顯示鍵名（v1.0.5）
    var c = checkSets(o.sets);
    if (c.err) return { state: 'corrupt', reason: c.err, raw: raw };
    return { state: 'ok', sets: c.sets, raw: raw };
  }
  function read(storage) {
    var raw;
    try { raw = storage.getItem(KEY); } catch (e) { return { state: 'error', reason: '瀏覽器不允許讀取本機資料', raw: null }; } // 不帶例外名稱（v1.0.5 複審 1）
    return parseStored(raw);
  }
  function serialize(sets) { return JSON.stringify({ v: VER, sets: sets }); }

  // ---------- 上一份係數表（v1.0.5 資安審查：覆蓋、刪除、匯入前保留，可還原；只提供一份） ----------
  // 兩個保留位置輪流寫（v1.0.5 複審 1）：每次只寫「不是目前上一份」的那個位置，所以寫入新表失敗時，原本的上一份完整保留。
  // 位置內容：JSON { at: 遞增整數, raw: 整份係數表原文 }。上一份＝內容正確、與目前係數表不同的位置中 at 最大者。
  function slotsRead(storage) {
    var out = [];
    for (var i = 0; i < PREV_KEYS.length; i++) {
      var s;
      try { s = storage.getItem(PREV_KEYS[i]); } catch (e) { return null; }
      var o = null;
      if (s !== null && s !== undefined) { try { o = JSON.parse(s); } catch (e) { o = null; } }
      var ok = isObj(o) && Number.isInteger(o.at) && o.at > 0 && typeof o.raw === 'string';
      out.push({ k: PREV_KEYS[i], text: s === undefined ? null : s, at: ok ? o.at : 0, raw: ok ? o.raw : null, ok: ok && parseStored(o.raw).state === 'ok' });
    }
    return out;
  }
  function pickPrev(slots, curRaw) {
    var best = null;
    slots.forEach(function (s) { if (s.ok && s.raw !== curRaw && (!best || s.at > best.at)) best = s; });
    return best;
  }
  // 把讀取當時的整份原始字串（baseRaw）寫進「不是目前上一份」的位置並讀回核對；本機已被改過、寫不進去或讀回不符就失敗（呼叫端不得繼續覆蓋）
  function backup(storage, baseRaw) {
    if (baseRaw === null || baseRaw === undefined) return { ok: true }; // 本機原本是空的：沒有東西要保留
    var cur;
    try { cur = storage.getItem(KEY); } catch (e) { return { ok: false, reason: '無法讀取本機資料' }; }
    if (cur !== baseRaw) return { ok: false, stale: true, reason: '本機係數表已在其他分頁變更，請重新載入後再操作' };
    var slots = slotsRead(storage);
    if (!slots) return { ok: false, reason: '無法讀取上一份係數表，係數表未變更' };
    var keep = pickPrev(slots, baseRaw), target = null;
    // 寫入位置：不動目前的上一份；優先用空的、其次內容不正確的、再其次較舊的
    slots.forEach(function (s) {
      if (s === keep) return;
      var r = s.text === null ? 0 : !s.ok ? 1 : 2, tr = !target ? 9 : target.text === null ? 0 : !target.ok ? 1 : 2;
      if (r < tr || (r === tr && s.at < target.at)) target = s;
    });
    var at = Math.max(Date.now(), slots.reduce(function (m, s) { return Math.max(m, s.at); }, 0) + 1);
    var json = JSON.stringify({ at: at, raw: baseRaw });
    try { storage.setItem(target.k, json); } catch (e) { return { ok: false, reason: (e && /quota/i.test(e.name + e.message) ? '本機空間不足，' : '') + '無法保留上一份係數表，係數表與原本保留的上一份都未變更' }; }
    var back;
    try { back = storage.getItem(target.k); } catch (e) { back = undefined; }
    if (back !== json) return { ok: false, reason: '上一份係數表保留後讀回不一致，係數表與原本保留的上一份都未變更' };
    return { ok: true };
  }
  // 先保留上一份、成功才寫入新表（所有會改變係數表的操作都經這裡）
  function commitSafe(storage, baseRaw, sets) {
    var bs = parseStored(baseRaw);
    if (bs.state !== 'ok' && bs.state !== 'empty') return { ok: false, reason: '本機係數表狀態為「' + STATE[bs.state] + '」，不寫入' };
    var c = checkSets(sets);
    if (c.err) return { ok: false, reason: c.err };
    var b = backup(storage, baseRaw);
    if (!b.ok) return b;
    return commit(storage, baseRaw, sets);
  }
  // 讀上一份：{ state, sets?, raw }（state 同 parseStored；讀取失敗為 error；沒有可用的上一份為 empty，保留位置內容不正確為 corrupt）
  function readPrev(storage) {
    var cur;
    try { cur = storage.getItem(KEY); } catch (e) { return { state: 'error', raw: null }; }
    var slots = slotsRead(storage);
    if (!slots) return { state: 'error', raw: null };
    var p = pickPrev(slots, cur);
    if (p) return parseStored(p.raw);
    return slots.some(function (s) { return s.text !== null && !s.ok; }) ? { state: 'corrupt', raw: null } : { state: 'empty', sets: [], raw: null };
  }
  // 還原上一份：以上一份取代目前（目前內容會成為新的上一份，可再還原回來）
  // expectRaw：使用者確認的那一份上一份原文（畫面傳入）；目前挑出的上一份不是它就不還原（v1.0.5 複審 3）
  function restorePrev(storage, baseRaw, expectRaw) {
    var p = readPrev(storage);
    if (p.state !== 'ok') return { ok: false, reason: '沒有可還原的上一份係數表（' + STATE[p.state === 'empty' ? 'empty' : p.state] + '）' };
    if (expectRaw !== undefined && p.raw !== expectRaw) return { ok: false, stale: true, reason: '上一份係數表已變更，請重新載入後再操作' };
    if (p.raw === baseRaw) return { ok: false, reason: '上一份與目前內容相同' };
    return commitSafe(storage, baseRaw, p.sets);
  }

  // 寫入完整新表：baseRaw 為讀取（或預覽）當時的原始字串（空表為 null）；本機已被改過（其他分頁）就不寫。
  // 寫入後讀回比對；不一致時嘗試還原原值。回傳 { ok, raw } 或 { ok:false, stale?, reason }
  function commit(storage, baseRaw, sets) {
    var base = parseStored(baseRaw);
    if (base.state !== 'ok' && base.state !== 'empty') return { ok: false, reason: '本機係數表狀態為「' + STATE[base.state] + '」，不寫入' };
    var c = checkSets(sets);
    if (c.err) return { ok: false, reason: c.err };
    var cur;
    try { cur = storage.getItem(KEY); } catch (e) { return { ok: false, reason: '無法讀取本機資料' }; }
    if (cur !== baseRaw) return { ok: false, stale: true, reason: '本機係數表已在其他分頁變更，請重新載入後再操作' };
    var json = serialize(c.sets);
    try { storage.setItem(KEY, json); } catch (e) { return { ok: false, reason: (e && /quota/i.test(e.name + e.message) ? '本機空間不足，' : '') + '寫入失敗，係數表未變更' }; }
    var back;
    try { back = storage.getItem(KEY); } catch (e) { back = undefined; }
    // 讀回不一致：可能是其他分頁剛好同時寫入。不寫回舊表（會蓋掉別頁已成功的變更），請使用者重新載入確認
    if (back !== json) return { ok: false, stale: true, reason: '寫入後讀回的內容不一致（可能其他分頁同時修改），請重新載入係數表確認目前內容' };
    return { ok: true, raw: json, sets: c.sets };
  }

  // ---------- 匯入 ----------
  // UTF-8 位元組數（孤立代理字元以 3 bytes 計，與 TextEncoder 換成替代字元相同）
  function utf8Len(t) {
    var n = 0;
    for (var i = 0; i < t.length; i++) {
      var c = t.charCodeAt(i);
      if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < t.length && t.charCodeAt(i + 1) >= 0xdc00 && t.charCodeAt(i + 1) <= 0xdfff) { n += 4; i++; }
      else n += 3;
      if (n > MAX_BYTES) return n;
    }
    return n;
  }
  // 無效組的名稱：去掉控制與格式字元、截到 MAX_NAME 字（超過加「…」），只供預覽列名（v1.0.5）
  function clipName(s) {
    if (typeof s !== 'string' || !s) return '';
    var a = Array.from(s.replace(new RegExp(CTRL.source, 'g'), '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(^|[^\ud800-\udbff])[\udc00-\udfff]/g, '$1'));
    return a.length > MAX_NAME ? a.slice(0, MAX_NAME).join('') + '…' : a.join('');
  }
  // text：檔案文字（已用 UTF-8 讀取）。回傳 { err } 或 { entries:[{ ok, set?, err?, name, kind, idx }], nOk, nBad, dup }
  function parseImport(text) {
    if (typeof text !== 'string') return { err: '讀不到檔案內容' };
    if (utf8Len(text) > MAX_BYTES) return { err: '檔案超過 256 KB' };
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var o;
    try { o = JSON.parse(text); } catch (e) { return { err: '不是材料係數表檔案（內容不是有效的 JSON）' }; }
    if (!isObj(o) || !own(o, 'v') || !own(o, 'sets')) return { err: '不是材料係數表檔案（缺少版本或係數組清單）' };
    if (Object.keys(o).some(function (k) { return k !== 'v' && k !== 'sets'; })) return { err: '檔案含不認得的資料，整份不匯入' }; // 根層也採白名單（v1.0.5）
    if (typeof o.v !== 'number' || !Number.isInteger(o.v) || o.v < 1) return { err: '檔案版本不正確' };
    if (o.v > VER) return { err: '檔案版本 ' + o.v + ' 較新，請先更新本工具' };
    if (!Array.isArray(o.sets)) return { err: '係數組清單不是陣列' };
    if (o.sets.length > MAX_SETS) return { err: '檔案有 ' + o.sets.length + ' 組，超過上限 ' + MAX_SETS + ' 組' };
    var entries = o.sets.map(function (x, i) {
      var c = cleanSet(x);
      return c.err ? { ok: false, err: c.err, name: clipName(c.name), kind: c.kind || '', idx: i } : { ok: true, set: c.set, name: c.set.name, kind: c.set.kind, idx: i };
    });
    // 同一份檔內同類別同名：不論欄位是否有效，同名的每一組都拒絕（避免無效的那組被略過後，另一組仍覆蓋本機）
    var cnt = new Map();
    entries.forEach(function (e) { if (e.kind && e.name) { var k = keyOf(e.kind, e.name); cnt.set(k, (cnt.get(k) || 0) + 1); } });
    var dup = 0;
    entries.forEach(function (e) {
      if (!e.kind || !e.name || cnt.get(keyOf(e.kind, e.name)) < 2) return;
      e.err = '檔案內同類別同名重複' + (e.ok ? '' : '；' + e.err); e.ok = false; delete e.set; dup++;
    });
    var nOk = entries.filter(function (e) { return e.ok; }).length;
    return { entries: entries, nOk: nOk, nBad: entries.length - nOk, dup: dup };
  }
  // 合併：同類別同名覆蓋（位置不變）、新的加在後面、本機其他保留。
  // 檔案有任一組無效或重複就整批拒收（v1.0.5：不再「略過無效組、匯入其餘」）：result 為 null、allOk 為 false
  function planMerge(local, imp) {
    var res = local.slice(), at = new Map(), add = [], over = [], rej = [];
    res.forEach(function (s, i) { at.set(keyOf(s.kind, s.name), i); });
    imp.entries.forEach(function (e) {
      if (!e.ok) { rej.push(e); return; }
      var k = keyOf(e.kind, e.name);
      if (at.has(k)) { var i = at.get(k); over.push({ old: res[i], set: e.set }); res[i] = e.set; }
      else { at.set(k, res.length); res.push(e.set); add.push(e.set); }
    });
    var touched = new Map(); over.forEach(function (o) { touched.set(o.old.id, 1); });
    var keep = local.filter(function (s) { return !touched.has(s.id); });
    var allOk = rej.length === 0;
    over.forEach(function (o) { o.diff = diffSet(o.old, o.set); });
    return { mode: 'merge', result: allOk ? res : null, add: add, over: over, keep: keep, rej: rej, allOk: allOk, total: res.length, tooMany: res.length > MAX_SETS };
  }
  // 同名覆蓋時的逐欄差異：[{ label, from, to }]（出處與各係數欄；未填寫「未填」）
  function diffSet(a, b) {
    var spec = FIELDS[b.kind], out = [];
    function show(k, x) { return x === undefined ? '未填' : spec[k].str ? (MAT.LAY[x] ? MAT.LAY[x].name : String(x)) : String(x); }
    if ((a.src || '') !== (b.src || '')) out.push({ label: '出處', from: a.src || '未填', to: b.src || '未填' });
    Object.keys(spec).forEach(function (k) {
      var x = own(a.fields, k) ? a.fields[k] : undefined, y = own(b.fields, k) ? b.fields[k] : undefined;
      if (x !== y) out.push({ label: spec[k].label, from: show(k, x), to: show(k, y) });
    });
    if ((a.updated || '') !== (b.updated || '')) out.push({ label: '更新日期', from: a.updated || '未填', to: b.updated || '未填' });
    return out;
  }
  // 取代全部：整份檔必須全部有效
  function planReplace(local, imp) {
    var allOk = imp.nBad === 0;
    var res = allOk ? imp.entries.map(function (e) { return e.set; }) : null; // 無效時為 null，commit 會拒收（不與「空表」混淆）
    return { mode: 'replace', result: res, add: res, del: local.slice(), rej: imp.entries.filter(function (e) { return !e.ok; }), allOk: allOk, empty: imp.entries.length === 0, total: res ? res.length : 0, tooMany: !!res && res.length > MAX_SETS };
  }

  // ---------- 匯出 ----------
  function exportText(sets) { return JSON.stringify({ v: VER, sets: sets }, null, 2); }
  function fileName(d, ext) { var p = function (n) { return (n < 10 ? '0' : '') + n; }; return '材料係數表_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '.' + ext; }

  // ---------- 帶入表單與依據文字 ----------
  function fieldKeys(kind) { return Object.keys(FIELDS[kind]); }
  // 帶入：只改係數白名單欄位（係數組沒填的選填欄清空），清掉這些欄位的格式錯誤；砂漿切到「自訂」。回傳快照
  // 係數組沒存時保留表單目前值的欄位（油漆道數是計算必填，清空會讓原本可算的表單停在待輸入；§18.4）
  var KEEP = { paint: ['coats'] };
  function kept(kind, k) { return (KEEP[kind] || []).indexOf(k) >= 0; }
  function applyTo(set, v) {
    var spec = FIELDS[set.kind];
    if (!v.__bad || typeof v.__bad !== 'object') v.__bad = {};
    fieldKeys(set.kind).forEach(function (k) {
      if (!own(set.fields, k) && kept(set.kind, k)) return; // 保留目前值與其格式錯誤狀態
      v[k] = own(set.fields, k) ? set.fields[k] : spec[k].str ? '' : NaN;
      delete v.__bad[k];
    });
    if (set.kind === 'mortar') v.mix = 'custom';
    return snapOf(set);
  }
  function snapOf(set) { var f = {}; Object.keys(set.fields).forEach(function (k) { f[k] = set.fields[k]; }); return { kind: set.kind, name: set.name, src: set.src, fields: f }; }
  // 草稿裡的快照：形狀不對就丟棄（照 4a 行為）
  function snapOk(s, kind) {
    if (!isObj(s) || s.kind !== kind) return null;
    var c = cleanSet({ kind: s.kind, name: s.name, src: own(s, 'src') ? s.src : '', fields: s.fields });
    return c.err ? null : snapOf(c.set);
  }
  function norm(spec, x) { return spec.str ? (typeof x === 'string' ? x : '') : isNum(x) ? x : null; }
  // 與快照不同的欄位（正規化後逐欄比對；改回原值視為未修改）
  // 係數組沒存、帶入時保留的欄位（油漆道數）不屬於係數組，不列入比對
  function modified(snap, v) {
    var spec = FIELDS[snap.kind];
    return fieldKeys(snap.kind).filter(function (k) {
      if (!own(snap.fields, k) && kept(snap.kind, k)) return false;
      return norm(spec[k], v[k]) !== norm(spec[k], snap.fields[k]);
    });
  }
  // 結果項目所依賴的係數欄位（只標這些項目；面積等幾何項、內建砂漿配比不標）
  var DEPS = {
    tile: { per: ['L', 'W', 'j'], pcs: ['L', 'W', 'j'], buy: ['L', 'W', 'j', 'loss'], box: ['L', 'W', 'j', 'loss', 'box'], grout: ['L', 'W', 'j', 'd'], gkg: ['L', 'W', 'j', 'd', 'dens'], lay: ['lay'] },
    floor: { pcs: ['L', 'W'], buy: ['L', 'W', 'loss'], box: ['L', 'W', 'loss', 'box'] },
    paint: { sum: ['coats'], lit: ['coats', 'cov', 'loss'], cans: ['coats', 'cov', 'loss', 'can'] },
    mortar: { volo: ['loss'], bags: ['cb'], bagso: ['cb', 'loss'], bagsb: ['cb', 'loss'], kg: ['cb', 'loss', 'bagkg'], sand: ['cs', 'loss'] }
  };
  function active(snap, v) { return !!snap && (snap.kind !== 'mortar' || v.mix === 'custom'); }
  // 在結果項目的依據後加上係數組來源（回傳新的結果物件，不改原物件）
  function annotate(snap, v, r) {
    if (!active(snap, v) || !r || !Array.isArray(r.items)) return r;
    var mod = modified(snap, v), spec = FIELDS[snap.kind], deps = DEPS[snap.kind];
    var from = '使用者自訂係數：' + snap.name + '（出處：' + (snap.src || '未填') + '，使用者提供）';
    var items = r.items.map(function (it) {
      if (!own(deps, it.key) || (it.status !== 'calc' && it.status !== 'info')) return it;
      // 只看係數組實際提供值的欄位：都沒提供、或提供的都已改掉時，這項沒有沿用係數組，不標
      var d = deps[it.key], prov = d.filter(function (k) { return own(snap.fields, k); }), chg = prov.filter(function (k) { return mod.indexOf(k) >= 0; }); // 修改清單只列係數組提供的欄位
      var used = prov.filter(function (k) { return mod.indexOf(k) < 0; });
      var src = !used.length ? '' : chg.length ? '依係數組「' + snap.name + '」修改（已手動修改：' + chg.map(function (k) { return spec[k].label; }).join('、') + '；沿用係數組：' + used.map(function (k) { return spec[k].label; }).join('、') + '，出處：' + (snap.src || '未填') + '，使用者提供）' : from;
      if (!src) return it;
      var o = Object.assign({}, it); o.basis = it.basis ? it.basis + '；' + src : src;
      return o;
    });
    return Object.assign({}, r, { items: items });
  }
  // 表單上方的狀態文字
  function statusText(snap, v) {
    if (!snap) return '';
    if (!active(snap, v)) return '已帶入係數組「' + snap.name + '」，目前配比不是「自訂」，結果不標係數組';
    var mod = modified(snap, v).filter(function (k) { return own(snap.fields, k); }), spec = FIELDS[snap.kind]; // 只列係數組提供的欄位
    return '已帶入係數組「' + snap.name + '」' + (mod.length ? '（已手動修改：' + mod.map(function (k) { return spec[k].label; }).join('、') + '）' : '');
  }

  SC.coef = {
    KEY: KEY, VER: VER, MAX_SETS: MAX_SETS, MAX_NAME: MAX_NAME, MAX_SRC: MAX_SRC, MAX_BYTES: MAX_BYTES, KINDS: KINDS, KIND_ORDER: KIND_ORDER, STATE: STATE, FIELDS: FIELDS,
    cleanSet: cleanSet, checkSets: checkSets, parseStored: parseStored, read: read, commit: commit, serialize: serialize,
    PREV_KEY: PREV_KEY, PREV_KEYS: PREV_KEYS, dateOk: dateOk, clipName: clipName, backup: backup, commitSafe: commitSafe, readPrev: readPrev, restorePrev: restorePrev, diffSet: diffSet,
    parseImport: parseImport, planMerge: planMerge, planReplace: planReplace, exportText: exportText, fileName: fileName,
    utf8Len: utf8Len, applyTo: applyTo, snapOk: snapOk, modified: modified, annotate: annotate, statusText: statusText, DEPS: DEPS, newId: newId
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = SC.coef;
})(typeof globalThis !== 'undefined' ? globalThis : this);
