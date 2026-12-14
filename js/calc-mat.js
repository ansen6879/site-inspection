/* 計算工具第 4 批 4a（非判定，結果為「計算結果」）：材料用量（擴充規劃書 §6、§17，A 案）
 *   磁磚片數與填縫劑、水泥砂漿（打底、粉刷）、油漆、木地板
 * 原則：能用幾何算的就用幾何算（理論用量）；採購量 ＝ 理論用量 ×（1 ＋ 使用者填的損耗率），再依片、包、桶、箱向上取整。
 * 非幾何係數只有水泥砂漿配比有可引用的公開出處（臺北市政府單價分析表），其餘（填縫劑密度、塗佈率、每箱片數、每包重量）
 * 依產品說明書或包裝由使用者填，沒填就不算該項，不給預設值。
 * 純函式，可在 Node 測試；模組併入 SC.calc.MODULES（須在 calc.js 之後、modules.js 之前載入）。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  if (!SC.calc && typeof require === 'function') require('./calc.js');
  var C = SC.calc, H = C.H, isNum = H.isNum, item = H.item, missing = H.missing, okPos = H.okPos, RANGE = H.RANGE;

  // 水泥砂漿配比（每 1 m³ 砂漿）：臺北市政府 112 年度工程預算參考單價（111 年 5 月）單價分析表〔預算〕第 22 頁
  // 查得之最新公開版（查核日期 2026-12-07）；水泥單位「包」，原表未載每包重量；細粒料單位 L.M3（鬆方）
  var MORTAR_SRC = '臺北市政府 112 年度工程預算參考單價（111 年 5 月）單價分析表〔預算〕第 22 頁';
  var MIX = {
    m13: { name: '1:3', bags: 9, sand: 0.95, item: '貳.三十五', code: '0406130003' },
    m11: { name: '1:1', bags: 20, sand: 0.67, item: '貳.三十四', code: '0406110003' }
  };

  function coatsOk(x) { return isNum(x) && x >= 1 && x <= 10 && Math.floor(x) === x; }
  function posInt(x) { return isNum(x) && x >= 1 && x <= 1e6 && Math.floor(x) === x; }
  function blank(x) { return x === undefined || (typeof x === 'number' && isNaN(x)); }
  // 選填損耗率：留空為 0；填寫須 0～100
  function lossOk(x) { return isNum(x) && x >= 0 && x <= 100; }
  function lossOf(x) { return blank(x) ? 0 : lossOk(x) ? x : null; }
  function lossBasis(x) { return blank(x) ? '未填損耗率（僅理論量進位）' : '使用者輸入損耗率 ' + x + '%'; }
  // 選填正數：留空回傳 0（不計該項）；填寫須為正數，否則 null
  function optPos(x) { return blank(x) ? 0 : okPos(x) ? x : null; }
  // 選填正整數（每箱片數）：留空 0；填寫須為正整數
  function optInt(x) { return blank(x) ? 0 : posInt(x) ? x : null; }
  // 向上取整；超出整數的部分小於相對 1e-12 時視為浮點誤差（例 100 ×（1 ＋ 10%）= 110.00000000000001 應為 110），
  // 不用 toPrecision 捨入，避免 12 位以上的大數被往下捨
  // 容差另設絕對上限 1e-6，大數時不會把超出整數 0.1 以上的部分當成誤差（誤差至多差 1）
  function ceilQ(x) { var f = Math.floor(x); return x - f <= Math.min(Math.abs(x) * 1e-12, 1e-6) ? f : f + 1; }
  // 算式中要進位的值：從 4 位有效數字起逐位增加，直到依顯示值算出的結果與實際結果相同（避免「1000 片 → 1001 片」）
  // 候選顯示值 v 是否照畫面重算得到 res：有 BigInt 時以分數精確判斷（fr：對分數的運算），否則以 ceilQ 近似（ff：對浮點的運算）
  function reCalc(v, res, fr, ff) {
    if (typeof BigInt === 'function') { var r = rq(v); if (r) { if (fr) r = fr(r); if (!r) return false; var q = r.n / r.d; return Number(r.n % r.d === BigInt(0) ? q : q + BigInt(1)) === res; } }
    return ceilQ(ff ? ff(v) : v) === res;
  }
  function nFor(x, res, fr, ff) { for (var p = 4; p <= 17; p++) { var v = Number(x.toPrecision(p)); if (reCalc(v, res, fr, ff)) return String(v); } return null; }
  // 找不到可照畫面重算的值時（浮點中間值已失去尾數，例 損耗 1e-14%）：右側寫「略大於 結果−1」，左側寫「≈ 近似值」，不寫會讓人算錯的數字
  function showUp(x, res, fr, ff) { var t = nFor(x, res, fr, ff); return t !== null ? t : fr ? '≈ ' + n4(x) : '略大於 ' + (res - 1); }
  var RANGE_POS = '（0.000000001～1,000,000,000,000）';
  function warnRange(w, v, lo, hi, label, unit) { if (v < lo || v > hi) w.push(label + ' ' + v + ' ' + unit + ' 超出常見範圍（' + lo + '～' + hi + ' ' + unit + '），請確認單位'); }
  // 算式中的中間值：4 位有效數字（避免「1.06 × 9 ＝ 9.5」這類因顯示取位看似算錯）
  function n4(x) { return Math.abs(x) >= 1e15 || (x !== 0 && Math.abs(x) < 1e-6) ? H.num(x) : String(Number(x.toPrecision(4))); }
  // ---------- 採購數量的精確進位（BigInt 分數；Codex 審查：相對容差在大數或略大於整數時會少算 1） ----------
  // 以使用者輸入的十進位值建分數 { n, d }，算出的商有餘數就進 1；沒有 BigInt 的舊瀏覽器改用 ceilQ 備援
  // 上限 999,999,999,999,999：SC.calc.num 在 1e15 以下顯示完整整數（不轉科學記號），畫面與分享讀到的就是精確採購量
  var MAXI = 999999999999999;
  function p10(e) { var p = BigInt(1), t = BigInt(10); for (var k = 0; k < e; k++) p *= t; return p; }
  function rq(x) {
    var m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(x)); if (!m) return null;
    var frac = m[2] || '', e = (m[3] ? parseInt(m[3], 10) : 0) - frac.length, n = BigInt(m[1] + frac), d = BigInt(1);
    if (e >= 0) n = n * p10(e); else d = p10(-e);
    return { n: n, d: d };
  }
  function rMul(a, b) { return a && b ? { n: a.n * b.n, d: a.d * b.d } : null; }
  function rDiv(a, b) { return a && b ? { n: a.n * b.d, d: a.d * b.n } : null; }
  function rAdd(a, b) { return a && b ? { n: a.n * b.d + b.n * a.d, d: a.d * b.d } : null; }
  function rSub(a, b) { return a && b ? { n: a.n * b.d - b.n * a.d, d: a.d * b.d } : null; }
  // 向上取整：xf 為浮點近似值，build() 回傳精確分數；超過 MAXI 回傳 null
  function ceilExact(xf, build) {
    if (typeof BigInt === 'function') { // 每次計算時檢查（舊瀏覽器沒有 BigInt）
      var r = build();
      if (r && r.n > BigInt(0) && r.d > BigInt(0)) { var q = r.n / r.d, c = r.n % r.d === BigInt(0) ? q : q + BigInt(1); return c > BigInt(MAXI) ? null : Number(c); }
    }
    var c2 = ceilQ(xf); return isNum(c2) && c2 <= MAXI ? c2 : null;
  }
  var TOO_BIG = '數量過大，超過可完整顯示的整數範圍（999,999,999,999,999），請確認輸入與單位';
  // 舊瀏覽器沒有 BigInt 時在說明標明採購數量為近似進位（Codex 複審）
  function approx() { return typeof BigInt === 'function' ? '' : '此瀏覽器不支援精確整數計算（BigInt），採購數量以近似算法進位，極端輸入可能差 1。'; }
  function lossR(loss) { return rDiv(rAdd(rq(100), rq(loss)), rq(100)); }
  function info(key, label, note) { return { key: key, label: label, status: 'info', unit: '', basis: '', op: '', tolNote: '', note: note }; }

  // 整體狀態：說明（info）以外全部為計算結果才算 calc
  function done(items, fig) {
    var main = items.filter(function (x) { return x.status !== 'info'; });
    return { items: items, overall: main.length && main.every(function (x) { return x.status === 'calc'; }) ? 'calc' : 'na', derived: {}, fig: fig };
  }

  // 施作面積（扣開口）：A m²、open m²（選填）；回傳 { An, txt } 或 { err }
  function netArea(i) {
    if (!okPos(i.A)) return { err: missing('A', '施作面積', '請輸入施作面積（m²，正數）' + RANGE_POS) };
    var op = blank(i.open) ? 0 : (i.open === 0 || okPos(i.open)) ? i.open : null;
    if (op === null) return { err: missing('open', '開口扣除面積', '開口扣除面積須為 0 或正數（m²），或留空') };
    if (op >= i.A) return { err: missing('open', '開口扣除面積', '開口扣除面積須小於施作面積，或留空') };
    return { An: i.A - op, txt: op ? i.A + ' m² − 開口 ' + op + ' m²' : i.A + ' m²', r: function () { return rSub(rq(i.A), rq(op)); } };
  }
  // 採購數量列：理論量 q ×（1 ＋ 損耗）向上取整
  // qr()：理論量的精確分數；算式兩側的顯示位數都要能照畫面重算出同一採購量
  function buyItem(key, label, q, qr, loss, unit, what, lossIn) {
    var f = 1 + loss / 100, x = q * f, b = ceilExact(x, function () { return rMul(qr(), lossR(loss)); });
    if (b === null) return { n: null, it: missing(key, label, TOO_BIG) };
    var op = loss ? showUp(q, b, function (r) { return rMul(r, lossR(loss)); }, function (v) { return v * f; }) + ' ' + unit + ' × (1 ＋ ' + loss + '%) ＝ ' + showUp(x, b) : showUp(q, b);
    return { n: b, it: item(key, label, b, unit, op + ' ' + unit + '，' + what + '向上取整', lossBasis(lossIn)) };
  }
  function boxItem(n, box) {
    return n === null ? null : item('box', '箱數', Math.ceil(n / box), '箱', n + ' 片 ÷ 每箱 ' + box + ' 片，向上取整', '使用者輸入（產品包裝）');
  }

  // ---------- 磁磚 ----------
  // i: { A, open, L、W（磁磚長寬 cm）, j（縫寬 mm，可 0）, d（縫深 mm，選填）, dens（填縫劑密度 kg/L，選填）, box（每箱片數，選填）, loss }
  function tile(i) {
    var na = netArea(i); if (na.err) return H.result([na.err]);
    if (!okPos(i.L)) return H.result([missing('L', '磁磚長', '請輸入磁磚長（cm，正數）' + RANGE_POS)]);
    if (!okPos(i.W)) return H.result([missing('W', '磁磚寬', '請輸入磁磚寬（cm，正數）' + RANGE_POS)]);
    if (!H.ok(i.j)) return H.result([missing('j', '縫寬', '請輸入縫寬（mm，0 或正數）' + RANGE)]);
    var d = optPos(i.d), dens = optPos(i.dens), box = optInt(i.box), loss = lossOf(i.loss);
    if (d === null) return H.result([missing('d', '縫深', '縫深須為正數（mm），或留空')]);
    if (dens === null) return H.result([missing('dens', '填縫料密度', '填縫料密度須為正數（kg/L），或留空')]);
    if (box === null) return H.result([missing('box', '每箱片數', '每箱片數須為 1～1,000,000 的整數，或留空')]);
    if (loss === null) return H.result([missing('loss', '損耗率', '損耗率須為 0～100%，或留空')]);
    var w = [];
    warnRange(w, i.L, 1, 300, '磁磚長', 'cm'); warnRange(w, i.W, 1, 300, '磁磚寬', 'cm');
    if (i.j > 20) w.push('縫寬 ' + i.j + ' mm 超出常見範圍（0～20 mm），請確認單位（mm）');
    if (d && d > 50) w.push('縫深 ' + d + ' mm 超出常見範圍，請確認單位（mm）');
    if (dens) warnRange(w, dens, 1, 3, '填縫料密度', 'kg/L');
    var a = i.L / 100 + i.j / 1000, b = i.W / 100 + i.j / 1000; // 每片含縫的長、寬（m）
    var per = 1 / (a * b), q = na.An * per;
    var qr = function () { return rDiv(na.r(), rMul(rAdd(rDiv(rq(i.L), rq(100)), rDiv(rq(i.j), rq(1000))), rAdd(rDiv(rq(i.W), rq(100)), rDiv(rq(i.j), rq(1000))))); };
    var items = [
      item('area', '施作面積', na.An, 'm²', na.txt, '幾何計算'),
      item('per', '每 m² 片數', per, '片/m²', '1 ÷ [(' + i.L + ' cm ＋ ' + i.j + ' mm) × (' + i.W + ' cm ＋ ' + i.j + ' mm)]', '幾何計算'),
      item('pcs', '理論片數', q, '片', n4(na.An) + ' m² × ' + n4(per) + ' 片/m²（未計切割）', '幾何計算')
    ];
    var bu = buyItem('buy', '採購片數', q, qr, loss, '片', '以片', i.loss); items.push(bu.it);
    if (box && bu.n !== null) items.push(boxItem(bu.n, box));
    if (d) {
      // 縫所佔面積比例 ＝ 縫寬 ×（長 ＋ 寬 ＋ 縫寬）÷ 含縫面積（直接算分子，極小縫寬不會因相減而消失）；縫體積 ＝ 面積 × 比例 × 縫深
      var jc = i.j / 10, frac = jc * (i.L + i.W + jc) / ((i.L + jc) * (i.W + jc)), vL = na.An * frac * d; // m² × mm = L
      items.push(item('grout', '填縫體積', vL, 'L', n4(na.An) + ' m² × 縫面積比例 ' + n4(frac) + ' × 縫深 ' + d + ' mm（理論量，未含損耗）', '幾何計算'));
      if (dens) items.push(item('gkg', '填縫料重量（依所填密度）', vL * dens, 'kg', n4(vL) + ' L × ' + dens + ' kg/L（未含損耗）', '使用者輸入（產品說明書）'));
    }
    if (w.length) items.push(info('warn', '請確認', w.join('；')));
    var lay = layOf(i.lay);
    if (lay) items.push(info('lay', '貼法：' + LAY[lay].name, LAY_NOTE + (LAY[lay].cut ? LAY[lay].name + '邊緣與收邊切割較多，損耗率請依排版圖估計。' : '') + (lay === 'herr' && i.L === i.W ? '人字貼通常用長條磚，目前磁磚長寬相同，請確認磚型與圖面。' : '')));
    items.push(info('note', '說明', approx() + '損耗率只用於採購片數，填縫體積與重量為理論量。理論片數以面積計算，未依排版計算切割；斜貼、人字貼、小面積、異形或對花時切割損耗較高，損耗率依設計或廠商建議填寫。' + (d ? '' : '填縫深才計算填縫體積；') + (d && !dens ? '填填縫料密度（產品說明書）才換算重量；' : '') + (dens ? '填縫料重量依所填密度換算：填拌合密度得到的是拌合後重量，乾粉量請依產品用量或產出率換算；' : '') + '黏著劑（益膠泥）用量依產品說明書，本工具不計。'));
    var fg = { kind: 'tile', A: na.An, n: bu.n }; if (lay) fg.lay = lay;
    return done(items, fg);
  }

  // ---------- 水泥砂漿（打底、粉刷） ----------
  // i: { A, open, t（厚度 mm）, mix:'m13'|'m11'|'custom', cb（自訂水泥 包/m³）, cs（自訂細粒料 m³/m³）, bagkg（每包 kg，選填）, loss }
  function mortar(i) {
    var na = netArea(i); if (na.err) return H.result([na.err]);
    if (!okPos(i.t)) return H.result([missing('t', '厚度', '請輸入砂漿厚度（mm，正數）' + RANGE_POS)]);
    var M, src;
    if (Object.prototype.hasOwnProperty.call(MIX, i.mix)) { M = MIX[i.mix]; src = MORTAR_SRC + ' 項次' + M.item + '「水泥砂漿，' + M.name + '」（計價代碼 ' + M.code + '）'; }
    else if (i.mix === 'custom') {
      if (!okPos(i.cb)) return H.result([missing('cb', '水泥用量', '請輸入每 m³ 砂漿的水泥包數（正數）' + RANGE_POS)]);
      if (!okPos(i.cs)) return H.result([missing('cs', '細粒料用量', '請輸入每 m³ 砂漿的細粒料（m³，正數）' + RANGE_POS)]);
      M = { name: '自訂', bags: i.cb, sand: i.cs }; src = '使用者自訂配比';
    } else return H.result([missing('mix', '配比', '請選擇配比')]);
    var bagkg = optPos(i.bagkg), loss = lossOf(i.loss);
    if (bagkg === null) return H.result([missing('bagkg', '每包重量', '每包重量須為正數（kg），或留空')]);
    if (loss === null) return H.result([missing('loss', '損耗率', '損耗率須為 0～100%，或留空')]);
    var w = [];
    warnRange(w, i.t, 3, 50, '厚度', 'mm');
    if (i.mix === 'custom') { warnRange(w, i.cb, 1, 30, '水泥用量', '包/m³'); warnRange(w, i.cs, 0.3, 1.5, '細粒料用量', 'm³/m³'); }
    if (bagkg) warnRange(w, bagkg, 10, 60, '每包重量', 'kg');
    var V = na.An * i.t / 1000, f = 1 + loss / 100, Vo = V * f, bags0 = V * M.bags, bags = Vo * M.bags, lt = loss ? '（含損耗）' : '';
    var bb = ceilExact(bags, function () { return rMul(rMul(rMul(na.r(), rDiv(rq(i.t), rq(1000))), lossR(loss)), rq(M.bags)); });
    var items = [
      item('area', '施作面積', na.An, 'm²', na.txt, '幾何計算'),
      item('vol', '砂漿體積', V, 'm³', n4(na.An) + ' m² × ' + i.t + ' mm（理論量）', '幾何計算')
    ];
    if (loss) items.push(item('volo', '砂漿體積（含損耗）', Vo, 'm³', n4(V) + ' m³ × (1 ＋ ' + loss + '%)', lossBasis(i.loss)));
    items.push(item('bags', '水泥（理論）', bags0, '包', n4(V) + ' m³ × ' + M.bags + ' 包/m³（' + M.name + '）', src));
    if (loss) items.push(item('bagso', '水泥（含損耗）', bags, '包', n4(Vo) + ' m³ × ' + M.bags + ' 包/m³', src));
    items.push(bb === null ? missing('bagsb', '水泥採購包數', TOO_BIG) : item('bagsb', '水泥採購包數', bb, '包', showUp(bags, bb) + ' 包向上取整', ''));
    if (bagkg) items.push(item('kg', '水泥重量' + lt, bags * bagkg, 'kg', n4(bags) + ' 包 × ' + bagkg + ' kg/包（只換算公斤數）', '使用者輸入（產品標示）'));
    items.push(item('sand', '細粒料（鬆方）' + lt, Vo * M.sand, 'm³', n4(Vo) + ' m³ × ' + M.sand + ' m³/m³（' + M.name + '）', src));
    if (w.length) items.push(info('warn', '請確認', w.join('；')));
    items.push(info('note', '說明', approx() + (i.mix === 'custom' ? '自訂配比以使用者輸入計算。' : '配比用量取自' + MORTAR_SRC + '，為查得之最新公開版（查核日期 2026-12-07，最新年度待查證）；細粒料單位 L.M3 為鬆方；原表未載明是否已含施工損耗，也未載明每包重量（單位「包」），所以公版包數的袋裝規格不明：現場水泥包裝與原表袋裝規格不同時，包數與公斤數都不適用，請改選「自訂」，依實際產品填每 m³ 包數（或公斤數換算的包數）。') + '每包重量只用於換算公斤數。打底、粉刷厚度不同，請分別計算；牆面兩面施作時面積請合計。'));
    return done(items, { kind: 'mortar', V: Vo, bags: bb === null ? '—' : bb });
  }

  // ---------- 油漆 ----------
  // i: { A, open, coats（道數）, cov（理論塗佈率 m²/L/道，選填）, can（每桶公升，選填）, loss }
  function paint(i) {
    var na = netArea(i); if (na.err) return H.result([na.err]);
    if (!coatsOk(i.coats)) return H.result([missing('coats', '道數', '請輸入塗刷道數（1～10 的整數）')]);
    var cov = optPos(i.cov), can = optPos(i.can), loss = lossOf(i.loss);
    if (cov === null) return H.result([missing('cov', '理論塗佈率', '理論塗佈率須為正數（m²/L），或留空')]);
    if (can === null) return H.result([missing('can', '每桶容量', '每桶容量須為正數（L），或留空')]);
    if (loss === null) return H.result([missing('loss', '損耗率', '損耗率須為 0～100%，或留空')]);
    var w = [];
    if (cov) warnRange(w, cov, 2, 20, '理論塗佈率', 'm²/L');
    if (can) warnRange(w, can, 0.5, 30, '每桶容量', 'L');
    var S = na.An * i.coats;
    var items = [
      item('area', '塗裝面積', na.An, 'm²', na.txt, '幾何計算'),
      item('sum', '塗裝面積 × 道數', S, 'm²', n4(na.An) + ' m² × ' + i.coats + ' 道', '幾何計算')
    ];
    var lit = 0;
    if (cov) {
      lit = S / cov * (1 + loss / 100);
      items.push(item('lit', '塗料用量' + (loss ? '（含損耗）' : ''), lit, 'L', n4(S) + ' m² ÷ ' + cov + ' m²/L' + (loss ? ' × (1 ＋ ' + loss + '%)' : ''), '使用者輸入（產品說明書）' + (blank(i.loss) ? '' : '、損耗率 ' + i.loss + '%')));
      if (can) {
        var cn = ceilExact(lit / can, function () { return rDiv(rMul(rDiv(rMul(na.r(), rq(i.coats)), rq(cov)), lossR(loss)), rq(can)); });
        items.push(cn === null ? missing('cans', '桶數', TOO_BIG) : item('cans', '桶數', cn, '桶', (function (t) { return t + ' L ÷ ' + can + ' L/桶' + (t.charAt(0) === '≈' ? ' ＝ 略大於 ' + (cn - 1) + ' 桶' : ''); })(showUp(lit, cn, function (r) { return rDiv(r, rq(can)); }, function (v) { return v / can; })) + '，向上取整', '使用者輸入（產品包裝）'));
      }
    }
    if (w.length) items.push(info('warn', '請確認', w.join('；')));
    items.push(info('note', '說明', (cov && can ? approx() : '') + (cov ? '' : '填理論塗佈率（產品說明書，每道、指定膜厚）才計算公升數；') + '理論塗佈率不含底材吸收、表面粗糙、噴塗飛散等損失，實際用量請以損耗率調整；稀釋劑、底漆與面漆請分開計算。'));
    return done(items, { kind: 'paint', S: S, lit: lit });
  }

  // ---------- 木地板 ----------
  // i: { A, open, L、W（單片長寬 cm）, box（每箱片數，選填）, loss }
  function floor(i) {
    var na = netArea(i); if (na.err) return H.result([na.err]);
    if (!okPos(i.L)) return H.result([missing('L', '單片長', '請輸入單片長（cm，正數）' + RANGE_POS)]);
    if (!okPos(i.W)) return H.result([missing('W', '單片寬', '請輸入單片寬（cm，正數）' + RANGE_POS)]);
    var box = optInt(i.box), loss = lossOf(i.loss);
    if (box === null) return H.result([missing('box', '每箱片數', '每箱片數須為 1～1,000,000 的整數，或留空')]);
    if (loss === null) return H.result([missing('loss', '損耗率', '損耗率須為 0～100%，或留空')]);
    var w = [];
    warnRange(w, i.L, 10, 300, '單片長', 'cm'); warnRange(w, i.W, 5, 60, '單片寬', 'cm');
    var pa = i.L / 100 * (i.W / 100), q = na.An / pa;
    var qr = function () { return rDiv(na.r(), rMul(rDiv(rq(i.L), rq(100)), rDiv(rq(i.W), rq(100)))); };
    var items = [
      item('area', '施作面積', na.An, 'm²', na.txt, '幾何計算'),
      item('pcs', '理論片數', q, '片', n4(na.An) + ' m² ÷ (' + i.L + ' cm × ' + i.W + ' cm)（未計切割）', '幾何計算')
    ];
    var bu = buyItem('buy', '採購片數', q, qr, loss, '片', '以片', i.loss); items.push(bu.it);
    if (box && bu.n !== null) items.push(boxItem(bu.n, box));
    if (w.length) items.push(info('warn', '請確認', w.join('；')));
    items.push(info('note', '說明', approx() + '單片尺寸填有效鋪設面（扣除企口）；理論片數未依排版計算切割，人字拼、魚骨拼或房間不規則時損耗較高，損耗率依設計或廠商建議填寫。收邊條、踢腳板、防潮布另計。'));
    return done(items, { kind: 'floor', A: na.An, n: bu.n });
  }

  // ---------- 圖面（文字示意） ----------
  function fig(res) {
    var f = res.fig || {}, W = 640, txt = H.txt, svg = H.svg, num = H.num;
    if (res.overall !== 'calc') {
      var na = (res.items || []).filter(function (x) { return x.status === 'na'; })[0];
      return svg(W, 80, txt(W / 2, 46, na ? (na.note === TOO_BIG ? '數量過大：' : '待輸入：') + na.label + '（見下方說明）' : '請輸入條件', 'lbl sm'), '計算工具');
    }
    if (f.kind === 'tile' && f.lay) return svg(W, 140, '<svg x="' + (W / 2 - 170) + '" y="10" width="120" height="120" viewBox="0 0 40 40" overflow="hidden">' + layDraw(f.lay, true) + '</svg>' +
      txt(W / 2 - 30, 52, '採購 ' + f.n + ' 片', 'lbl', 'start') + txt(W / 2 - 30, 84, '面積 ' + num(f.A) + ' m²', 'lbl sm', 'start') + txt(W / 2 - 30, 112, '貼法：' + LAY[f.lay].name + '（示意）', 'lbl sm', 'start'), '材料用量');
    if (f.kind === 'tile' || f.kind === 'floor') return svg(W, 100, txt(W / 2, 42, '採購 ' + f.n + ' 片', 'lbl') + txt(W / 2, 76, '面積 ' + num(f.A) + ' m²', 'lbl sm'), '材料用量');
    if (f.kind === 'mortar') return svg(W, 100, txt(W / 2, 42, '砂漿 ' + num(f.V) + ' m³', 'lbl') + txt(W / 2, 76, '水泥採購 ' + f.bags + ' 包', 'lbl sm'), '材料用量');
    if (f.kind === 'paint') return svg(W, 100, txt(W / 2, 42, '塗裝 ' + num(f.S) + ' m²', 'lbl') + txt(W / 2, 76, f.lit ? '塗料 ' + num(f.lit) + ' L' : '填塗佈率可算公升數', 'lbl sm'), '材料用量');
    return svg(W, 80, txt(W / 2, 46, '計算結果見下方', 'lbl'), '計算工具');
  }

  // ---------- 貼法（只作圖面與提醒，不改估算公式；4b 規劃 §18.4） ----------
  var LAY = { std: { name: '正貼' }, run: { name: '交丁' }, diag: { name: '斜貼', cut: true }, herr: { name: '人字貼', cut: true } };
  var LAY_CODES = ['std', 'run', 'diag', 'herr'];
  var LAY_NOTE = '貼法選項不會改變本工具的估算公式，也不會自動調整損耗率；請依排版、裁切及餘料回用調整損耗率。';
  function layOk(x) { return typeof x === 'string' && LAY_CODES.indexOf(x) >= 0; }
  function layOf(x) { return layOk(x) ? x : ''; }
  // 40×40 的示意線條（程式繪製，不用外部圖片）；fig 為結果圖面（線寬不隨縮放）
  function layDraw(code, fig) {
    var a = fig ? ' vector-effect="non-scaling-stroke"' : '', o = [];
    function R(x, y, w, h) { if (x >= 40 || y >= 40 || x + w <= 0 || y + h <= 0) return; o.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + a + '/>'); }
    function Lr(x1, y1, x2, y2) { o.push('<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"' + a + '/>'); }
    var x, y, c, k, t;
    if (code === 'std') { for (y = 0; y < 40; y += 10) for (x = 0; x < 40; x += 10) R(x, y, 10, 10); }
    else if (code === 'run') { for (y = 0; y < 40; y += 10) for (x = (y / 10) % 2 ? -10 : 0; x < 40; x += 20) R(x, y, 20, 10); }
    else if (code === 'diag') {
      R(0, 0, 40, 40);
      for (c = 10; c < 80; c += 10) Lr(Math.max(0, c - 40), Math.min(c, 40), Math.min(c, 40), Math.max(0, c - 40));
      for (c = -30; c < 40; c += 10) Lr(Math.max(0, c), Math.max(0, -c), Math.min(40, 40 + c), Math.min(40, 40 - c));
    } else if (code === 'herr') { for (t = -60; t <= 40; t += 20) for (k = -12; k <= 8; k++) { R(5 * k, 5 * k + t, 10, 5); R(5 * k, 5 * k + 5 + t, 5, 10); } }
    return '<g fill="none" stroke="currentColor" stroke-width="' + (fig ? 1.5 : 1.6) + '">' + o.join('') + '</g>';
  }
  function layIcon(code) { return '<svg class="layic" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true" focusable="false" overflow="hidden">' + layDraw(code, false) + '</svg>'; }

  var AREA = [
    { k: 'A', t: 'num', label: '施作面積', unit: 'm²', hint: '可先用「面積、坪數換算」算出' },
    { k: 'open', t: 'num', label: '開口扣除面積（選填）', unit: 'm²', hint: '門窗等不施作部分' }
  ];
  var LOSS = { k: 'loss', t: 'num', label: '損耗率（選填）', unit: '%', hint: '參考值，依設計或廠商建議' };
  var isMode = function (m) { return function (v) { return v.mix === m; }; };
  var MODS = [
    {
      id: 'calcTile', group: 'calc-mat', icon: '▤', title: '磁磚用量', desc: '片數、箱數、填縫劑（幾何計算）', calc: true,
      fields: AREA.concat([
        { k: 'L', t: 'num', label: '磁磚長', unit: 'cm' },
        { k: 'W', t: 'num', label: '磁磚寬', unit: 'cm' },
        { k: 'j', t: 'num', label: '縫寬', unit: 'mm', hint: '依圖說或廠商建議；無縫填 0' },
        { k: 'd', t: 'num', label: '縫深（選填）', unit: 'mm', hint: '有效填縫深度；填了才算填縫體積' },
        { k: 'dens', t: 'num', label: '填縫料密度（選填）', unit: 'kg/L', hint: '依產品標示；拌合密度得拌合後重量，乾粉量依產品用量換算' },
        { k: 'box', t: 'num', label: '每箱片數（選填）', unit: '片', hint: '依產品包裝' },
        { k: 'loss', t: 'num', label: '損耗率（選填）', unit: '%', hint: '用於採購片數（填縫劑為理論量）；參考值，依設計或廠商建議' },
        { k: 'lay', t: 'seg', label: '貼法（選填）', opts: LAY_CODES.map(function (c) { return [c, LAY[c].name]; }), icon: layIcon, hint: LAY_NOTE + '再按一次可取消。' }
      ]),
      coef: 'tile', run: function (v) { return tile(v); }, fig: fig
    },
    {
      id: 'calcMortar', group: 'calc-mat', icon: '▥', title: '水泥砂漿用量', desc: '打底、粉刷的砂漿、水泥包數與砂', calc: true,
      fields: AREA.concat([
        { k: 't', t: 'num', label: '厚度', unit: 'mm' },
        { k: 'mix', t: 'seg', label: '配比（體積比）', opts: [['m13', '1:3'], ['m11', '1:1'], ['custom', '自訂']], def: 'm13' },
        { k: 'cb', t: 'num', label: '水泥', unit: '包/m³', show: isMode('custom') },
        { k: 'cs', t: 'num', label: '細粒料（鬆方）', unit: 'm³/m³', show: isMode('custom') },
        { k: 'bagkg', t: 'num', label: '每包重量（選填）', unit: 'kg', hint: '依產品標示；只換算公斤數，不改變包數（公版包數的袋裝規格見說明）' },
        LOSS
      ]),
      coef: 'mortar', run: function (v) { return mortar(v); }, fig: fig
    },
    {
      id: 'calcPaint', group: 'calc-mat', icon: '◪', title: '油漆用量', desc: '塗裝面積 × 道數 ÷ 塗佈率', calc: true,
      fields: AREA.concat([
        { k: 'coats', t: 'num', label: '道數', unit: '道', def: 2 },
        { k: 'cov', t: 'num', label: '理論塗佈率（選填）', unit: 'm²/L', hint: '產品說明書每道的值；填了才算公升數' },
        { k: 'can', t: 'num', label: '每桶容量（選填）', unit: 'L', hint: '填了才算桶數' },
        LOSS
      ]),
      coef: 'paint', run: function (v) { return paint(v); }, fig: fig
    },
    {
      id: 'calcFloor', group: 'calc-mat', icon: '▧', title: '木地板用量', desc: '片數、箱數（幾何計算）', calc: true,
      fields: AREA.concat([
        { k: 'L', t: 'num', label: '單片長', unit: 'cm', hint: '有效鋪設尺寸（扣企口）' },
        { k: 'W', t: 'num', label: '單片寬', unit: 'cm' },
        { k: 'box', t: 'num', label: '每箱片數（選填）', unit: '片', hint: '依產品包裝' },
        LOSS
      ]),
      coef: 'floor', run: function (v) { return floor(v); }, fig: fig
    }
  ];

  MODS.forEach(function (m) { C.MODULES.push(m); });
  // 小組順序：土建數量之後（沒有土建數量時接在單位換算之後）
  var names = C.GROUPS.map(function (g) { return g[0]; }), gi = names.indexOf('calc-civil');
  if (gi < 0) gi = names.indexOf('calc-unit');
  C.GROUPS.splice(gi + 1, 0, ['calc-mat', '材料用量']);
  // 係數組可存的欄位（4b，§18.2）：與計算共用同一組單欄檢查（ok），req 為必填；label 取表單欄名（去「（選填）」）
  function labOf(id, k) { var f = MODS.filter(function (m) { return m.id === id; })[0].fields.filter(function (x) { return x.k === k; })[0]; return f.label.replace('（選填）', ''); }
  function spec(id, list) { var o = {}; list.forEach(function (x) { o[x[0]] = { ok: x[1], req: !!x[2], str: x[1] === layOk, label: labOf(id, x[0]) }; }); return o; }
  var FIELDS = {
    tile: spec('calcTile', [['L', okPos, 1], ['W', okPos, 1], ['j', H.ok, 1], ['d', okPos], ['dens', okPos], ['box', posInt], ['loss', lossOk], ['lay', layOk]]),
    floor: spec('calcFloor', [['L', okPos, 1], ['W', okPos, 1], ['box', posInt], ['loss', lossOk]]),
    paint: spec('calcPaint', [['cov', okPos, 1], ['coats', coatsOk], ['can', okPos], ['loss', lossOk]]),
    mortar: spec('calcMortar', [['cb', okPos, 1], ['cs', okPos, 1], ['bagkg', okPos], ['loss', lossOk]])
  };
  FIELDS.mortar.cb.label = '自訂水泥'; FIELDS.mortar.cs.label = '自訂細粒料';
  C.tile = tile; C.mortar = mortar; C.paint = paint; C.floor = floor;
  C.MAT = { MIX: MIX, MORTAR_SRC: MORTAR_SRC, ceilQ: ceilQ, FIELDS: FIELDS, LAY: LAY, LAY_CODES: LAY_CODES, LAY_NOTE: LAY_NOTE, layIcon: layIcon, layDraw: layDraw };
  SC.calcMat = true;
  if (typeof module !== 'undefined' && module.exports) module.exports = C;
})(typeof globalThis !== 'undefined' ? globalThis : this);
