/* 計算工具第 3 批（非判定，結果為「計算結果」）：土建數量
 *   混凝土體積、模板接觸面積（柱、圓柱、梁、版、牆、矩形基腳）
 *   鋼筋數量與重量（單位質量沿用參考圖 RC01 竹節鋼筋標稱尺度，data.js 的 BARS）
 * 幾何理論數量：構件交接處的扣除、計量方式依契約計量規定與設計圖說，本工具不扣除（結果註明）。
 * 鋼筋每支長度（含彎鉤、搭接）由使用者輸入；搭接、錨定長度可參考各查驗模組，但不自動當下料長度。
 * 純函式，可在 Node 測試；模組併入 SC.calc.MODULES（須在 calc.js 之後、modules.js 之前載入）。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  if (!SC.calc && typeof require === 'function') require('./calc.js');
  if (!SC.data && typeof require === 'function') require('./data.js');
  var C = SC.calc, H = C.H, isNum = H.isNum, item = H.item, missing = H.missing, ok = H.ok, okPos = H.okPos, RANGE = H.RANGE;

  var TYPES = {
    col: '矩形柱', ccol: '圓柱', beam: '梁', slab: '版', wall: '牆', foot: '矩形基腳'
  };
  var JOINT_COL = '柱高取樓版面至上層版底時，梁柱接頭（版底至梁底）體積計入柱、梁長取柱面淨跨；取至梁底時，接頭部分須另計或計入梁，請與梁的計法配套。梁柱同澆時，梁接入柱面的接觸面（梁寬 ×〔梁深 − 版厚〕）不需柱模，請自行扣除';
  var NOTE_JOINT = '幾何理論數量，構件交接處（梁柱、梁版、牆版）重疊部分未扣除；計量方式依契約計量規定及設計圖說';

  function posInt(x) { return isNum(x) && x >= 1 && x <= 1e6 && Math.floor(x) === x; }
  // 選填損耗率：留空為 0；填寫須 0～100
  function lossOf(x) { return x === undefined || (typeof x === 'number' && isNaN(x)) ? 0 : isNum(x) && x >= 0 && x <= 100 ? x : null; }
  // 選填尺寸：只有留空（undefined／NaN）視為不扣除；其他值須為 0 或正數，否則回傳 null
  function optVal(x) { return x === undefined || (typeof x === 'number' && isNaN(x)) ? 0 : (x === 0 || okPos(x)) ? x : null; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  // 單位合理性提示（不擋計算）：斷面 cm、長度 m 容易填錯
  function warnRange(w, v, lo, hi, label, unit) { if (v < lo || v > hi) w.push(label + ' ' + v + ' ' + unit + ' 超出常見範圍（' + lo + '～' + hi + ' ' + unit + '），請確認單位'); }

  // 整體狀態：說明（info）以外全部為計算結果才算 calc
  function done(items, fig) {
    var main = items.filter(function (x) { return x.status !== 'info'; });
    return { items: items, overall: main.length && main.every(function (x) { return x.status === 'calc'; }) ? 'calc' : 'na', derived: {}, fig: fig };
  }

  // ---------- 混凝土體積、模板面積 ----------
  // 斷面尺寸 b、h、D、t 以 cm；長度 L、W、H 以 m；開口面積 open 以 m²（選填）；n 構件數（正整數）；loss 混凝土損耗 %（選填）
  function concrete(i) {
    var T = has(TYPES, i.type) ? TYPES[i.type] : null;
    if (!T) return H.result([missing('type', '構件', '請選擇構件種類')]);
    if (!posInt(i.n)) return H.result([missing('n', '數量', '請輸入相同構件數量（正整數）')]);
    var loss = lossOf(i.loss);
    if (loss === null) return H.result([missing('loss', '損耗率', '損耗率須為 0～100%，或留空')]);
    var need = function (keys, label) { return keys.every(function (k) { return okPos(i[k]); }) ? null : H.result([missing(keys.join(''), label, '請輸入' + label + '（正數）' + RANGE)]); };
    var v1, f1, how, fhow, extra = [], w = [];
    if (i.type === 'col') {
      var e = need(['b', 'h', 'H'], '斷面寬、深（cm）與高度（m）'); if (e) return e;
      v1 = i.b / 100 * i.h / 100 * i.H; f1 = 2 * (i.b + i.h) / 100 * i.H;
      how = i.b + ' × ' + i.h + ' cm × ' + i.H + ' m'; fhow = '周長 2 × (' + i.b + ' ＋ ' + i.h + ') cm × 高 ' + i.H + ' m';
      warnRange(w, i.b, 10, 500, '斷面寬', 'cm'); warnRange(w, i.h, 10, 500, '斷面深', 'cm'); warnRange(w, i.H, 0.3, 30, '柱高', 'm');
      extra.push(JOINT_COL);
    } else if (i.type === 'ccol') {
      var e2 = need(['D', 'H'], '直徑（cm）與高度（m）'); if (e2) return e2;
      v1 = Math.PI * Math.pow(i.D / 200, 2) * i.H; f1 = Math.PI * i.D / 100 * i.H;
      how = 'π × (' + i.D + ' ÷ 2 cm)² × ' + i.H + ' m'; fhow = '周長 π × ' + i.D + ' cm × 高 ' + i.H + ' m';
      warnRange(w, i.D, 10, 500, '直徑', 'cm'); warnRange(w, i.H, 0.3, 30, '柱高', 'm');
      extra.push(JOINT_COL);
    } else if (i.type === 'beam') {
      var e3 = need(['b', 'h', 'L'], '梁寬、梁深（cm）與長度（m）'); if (e3) return e3;
      var t = optVal(i.t);
      if (t === null) return H.result([missing('t', '版厚', '扣除版厚須為正數，或留空（不扣）')]);
      if (t >= i.h) return H.result([missing('t', '版厚', '扣除之版厚須小於梁深，或留空（不扣）')]);
      var hs = i.h - t;
      v1 = i.b / 100 * hs / 100 * i.L; f1 = (i.b + 2 * hs) / 100 * i.L;
      how = i.b + ' × ' + (t ? '(' + i.h + ' − 版厚 ' + t + ')' : i.h) + ' cm × ' + i.L + ' m';
      fhow = '底模 ' + i.b + ' cm ＋ 兩側 2 × ' + H.num(hs) + ' cm，× 長 ' + i.L + ' m';
      warnRange(w, i.b, 10, 500, '梁寬', 'cm'); warnRange(w, i.h, 10, 500, '梁深', 'cm'); warnRange(w, i.L, 0.3, 30, '淨跨', 'm');
      if (t) warnRange(w, t, 5, 300, '扣除版厚', 'cm');
      extra.push('長度填梁淨跨（柱面至柱面）；' + (t ? '已扣版厚，梁頂版內部分計入版（版的長、寬須量至梁中心線，不可用梁內緣淨距，否則梁頂那條版會漏算）' : '未扣版厚（留空）：梁頂與版重疊的體積重複計算、側模多算 2 × 版厚 × 長，版若量梁內緣淨距則不重複，請擇一計法') + '；邊梁（單側接版）：' + (t ? '外側模板為全梁深，應另加 版厚 × 長 ＝ ' + H.num(t / 100 * i.L) + ' m²' : '內側模板只到版底，應扣 版厚 × 長（填版厚後計算）') + '（每根）');
    } else if (i.type === 'slab') {
      var e4 = need(['L', 'W', 't'], '長、寬（m）與版厚（cm）'); if (e4) return e4;
      var op = optVal(i.open), A = i.L * i.W, bw = optVal(i.bw);
      if (bw === null || (bw && (bw / 100 >= i.L || bw / 100 >= i.W))) return H.result([missing('bw', '周邊梁寬', '周邊梁寬須小於版的長、寬，或留空')]);
      if (bw) warnRange(w, bw, 10, 300, '周邊梁寬', 'cm');
      if (bw && i.edge === 'yes') return H.result([missing('edge', '版邊模板', '已填周邊梁寬（四周皆有梁）時，版邊沒有自由邊，不另計版邊模板；邊梁外側模板請依梁的說明另加')]);
      var Ag = (i.L - bw / 100) * (i.W - bw / 100); // 底模毛面積（梁內緣）
      if (op === null || op >= A * (1 - 1e-9) || op >= Ag * (1 - 1e-9)) return H.result([missing('open', '開口面積', bw ? '開口面積須小於梁內緣底模面積 (L − 梁寬) × (W − 梁寬) ＝ ' + H.num(Ag) + ' m²，或留空' : '開口面積須小於版面積，或留空')]);
      var An = A - op, Af = Ag - op;
      v1 = An * i.t / 100; f1 = Af;
      warnRange(w, i.t, 5, 300, '版厚', 'cm'); warnRange(w, i.L, 0.3, 100, '長', 'm'); warnRange(w, i.W, 0.3, 100, '寬', 'm');
      how = '(' + i.L + ' × ' + i.W + (op ? ' − 開口 ' + op : '') + ') m² × ' + i.t + ' cm';
      fhow = bw ? '底模（梁內緣）(' + i.L + ' − ' + H.num(bw / 100) + ') × (' + i.W + ' − ' + H.num(bw / 100) + ')' + (op ? ' − 開口 ' + op : '') + ' ＝ ' + H.num(Af) + ' m²' : '底模 ' + H.num(Af) + ' m²';
      if (i.edge === 'yes') { f1 += 2 * (i.L + i.W) * i.t / 100; fhow += ' ＋ 版邊 2 × (' + i.L + ' ＋ ' + i.W + ') m × ' + i.t + ' cm'; }
      else if (i.edge !== 'no') return H.result([missing('edge', '版邊模板', '請選擇是否計入版邊模板')]);
      extra.push((bw ? '長、寬量至梁中心線：混凝土以中心線尺寸計（含梁頂版），底模扣周邊梁寬（四周皆有梁、同寬時適用）。外圍版的邊梁側，梁頂外側半梁寬的版未計入，應另加 邊梁長 × 梁寬 ÷ 2 × 版厚（或該側量至梁外緣，底模該側改扣 1.5 倍梁寬）' : '梁未扣版厚時，版的長、寬填梁內緣淨距；梁已扣版厚時，長、寬量至梁中心線並填「周邊梁寬」，底模才會扣到梁內緣') + '；開口全額扣除，小開口是否扣除依契約計量規定；開口側面模板未計入' + (i.edge === 'yes' ? '；版邊以四邊全計，非自由邊請自行扣除' : ''));
    } else if (i.type === 'wall') {
      var e5 = need(['L', 'H', 't'], '長、高（m）與牆厚（cm）'); if (e5) return e5;
      var opw = optVal(i.open), Aw = i.L * i.H;
      if (opw === null || opw >= Aw * (1 - 1e-9)) return H.result([missing('open', '開口面積', '開口面積須小於牆面積，或留空')]);
      var Awn = Aw - opw;
      v1 = Awn * i.t / 100; f1 = 2 * Awn;
      how = '(' + i.L + ' × ' + i.H + (opw ? ' − 開口 ' + opw : '') + ') m² × ' + i.t + ' cm'; fhow = '兩面 2 × ' + H.num(Awn) + ' m²';
      warnRange(w, i.t, 5, 300, '牆厚', 'cm'); warnRange(w, i.H, 0.3, 30, '牆高', 'm'); warnRange(w, i.L, 0.3, 100, '牆長', 'm');
      extra.push('開口全額扣除，小開口是否扣除依契約計量規定；開口側面（窗台、門窗框四周）與牆端模板未計入');
    } else {
      var e6 = need(['L', 'W', 't'], '長、寬（m）與厚度（cm）'); if (e6) return e6;
      v1 = i.L * i.W * i.t / 100; f1 = 2 * (i.L + i.W) * i.t / 100;
      warnRange(w, i.t, 10, 500, '基腳厚度', 'cm'); warnRange(w, i.L, 0.3, 30, '長', 'm'); warnRange(w, i.W, 0.3, 30, '寬', 'm');
      how = i.L + ' × ' + i.W + ' m × ' + i.t + ' cm'; fhow = '周長 2 × (' + i.L + ' ＋ ' + i.W + ') m × 厚 ' + i.t + ' cm';
      extra.push('底面未計模板；以土模或另有墊層時依圖說');
    }
    var n = i.n, nTxt = n > 1 ? ' × ' + n + ' 處' : '';
    var V = v1 * n, F = f1 * n;
    var items = [
      item('vol', '混凝土體積', V, 'm³', how + nTxt + (n > 1 ? '（每處 ' + H.num(v1) + ' m³）' : ''), '幾何計算'),
      item('form', '模板面積', F, 'm²', fhow + nTxt + (n > 1 ? '（每處 ' + H.num(f1) + ' m²）' : ''), '幾何計算')
    ];
    if (loss > 0) items.push(item('order', '混凝土訂購量（含損耗）', V * (1 + loss / 100), 'm³', H.num(V) + ' m³ × (1 ＋ ' + loss + '%)；實際叫料依車次與現場狀況', '使用者輸入損耗率'));
    if (w.length) items.push({ key: 'warn', label: '請確認單位', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: w.join('；') + '（斷面、厚度以 cm，長度、高度以 m 輸入）' });
    items.push({ key: 'note', label: '說明', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: extra.concat([NOTE_JOINT]).join('。') + '。' });
    return done(items, { kind: 'conc', type: T, V: V, F: F });
  }

  // 數值轉成 整數 × 10^指數（以 String() 的最短十進位表示，即使用者輸入的值）
  function decOf(x) {
    var m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(x));
    if (!m) return null;
    var frac = m[2] || '';
    return { n: BigInt(m[1] + frac), e: (m[3] ? parseInt(m[3], 10) : 0) - frac.length };
  }
  // 格數 = 進位(配置長度 m × 100 ÷ 間距 cm)，至少 1；超過 999,999 格（支數超過 1,000,000）回傳 null
  function gapsOf(span, sp) {
    if (typeof BigInt !== 'function') { // 舊瀏覽器（iOS 14 以前）沒有 BigInt：以 12 位有效數字消去浮點誤差後進位（上限附近極端值可能差 1 格）
      var qf = Number((span * 100 / sp).toPrecision(12)), gf = Math.max(1, Math.ceil(qf));
      return isNum(qf) && gf <= 999999 ? { gaps: gf, exact: qf === gf, whole: Math.floor(qf) } : null;
    }
    var a = decOf(span), b = decOf(sp);
    if (!a || !b || b.n === BigInt(0)) return null;
    var k = a.e + 2 - b.e, N = a.n, D = b.n, ten = BigInt(10);
    if (k >= 0) N = N * pow10(k); else D = D * pow10(-k);
    var q = N / D, r = N % D, gaps = q + (r > BigInt(0) ? BigInt(1) : BigInt(0));
    if (gaps < BigInt(1)) gaps = BigInt(1);
    if (gaps > BigInt(999999)) return null;
    return { gaps: Number(gaps), exact: r === BigInt(0) && q >= BigInt(1), whole: Number(q) };
    function pow10(e) { var p = BigInt(1); for (var j = 0; j < e; j++) p *= ten; return p; }
  }

  // ---------- 鋼筋數量與重量 ----------
  // i: { bar:'D10'…, mode:'n'|'sp', cnt（支數）, span（配置長度 m）, sp（間距 cm）, len（每支長度 m）, m（相同構件數，預設 1）, loss（%，選填）}
  function rebar(i) {
    var B = has(SC.data.BARS, i.bar) ? SC.data.BARS[i.bar] : null;
    if (!B) return H.result([missing('bar', '鋼筋號數', '請選擇鋼筋號數')]);
    var cnt, cntTxt;
    if (i.mode === 'n') {
      if (!posInt(i.cnt)) return H.result([missing('cnt', '支數', '請輸入每一構件之支數（正整數）')]);
      cnt = i.cnt; cntTxt = '每一構件 ' + cnt + ' 支';
    } else if (i.mode === 'sp') {
      if (!okPos(i.span)) return H.result([missing('span', '配置長度', '請輸入配置長度（m，正數）' + RANGE)]);
      if (!okPos(i.sp)) return H.result([missing('sp', '間距', '請輸入間距（cm，正數）' + RANGE)]);
      // 支數 = 配置長度 ÷ 間距（無條件進位，使實際間距不大於設計間距）＋ 1；以 1e-9 容許浮點誤差（例 0.58 m ÷ 29 cm 恰為 2）
      // 以輸入的十進位值精確計算（整數分子、分母），避免浮點誤差使格數多或少 1、極端值溢位或下溢
      var g = gapsOf(i.span, i.sp);
      if (!g) return H.result([missing('sp', '間距', '配置長度與間距算出之支數過多，請確認單位（長度 m、間距 cm）')]);
      var gaps = g.gaps;
      cnt = gaps + 1;
      var qn = i.span * 100 / i.sp, qd10 = Number(qn.toPrecision(10)), qTxt = g.exact ? '= ' + gaps : g.whole < 1 ? '不足 1 格' : !isNum(qd10) || qd10 === Math.floor(qd10) ? '略大於 ' + g.whole : '≈ ' + qd10;
      cntTxt = '配置長度 ' + i.span + ' m ÷ 間距 ' + i.sp + ' cm ' + qTxt + '，進位為 ' + gaps + ' 格 ＋ 1 = ' + cnt + ' 支（兩端各一支，實際間距 ' + H.num(i.span / gaps * 100) + ' cm；每個位置以 1 支計，搭接拆成多支時請改用「直接填支數」並依實體長度分組；起訖位置依圖說）';
    } else return H.result([missing('mode', '支數輸入方式', '請選擇支數輸入方式')]);
    if (!okPos(i.len)) return H.result([missing('len', '每支長度', '請輸入每支鋼筋長度（m，正數）' + RANGE)]);
    var rw = [];
    if (i.len > 12) rw.push('每支長度 ' + i.len + ' m 超過常用定尺 12 m，請確認搭接長度是否已計入');
    if (i.mode === 'sp' && i.span < 0.05) rw.push('配置長度 ' + i.span + ' m 很短，請確認單位（m）');
    if (i.mode === 'sp' && (i.sp < 5 || i.sp > 100)) rw.push('間距 ' + i.sp + ' cm 超出常見範圍（5～100 cm），請確認單位（cm）');
    var m = i.m === undefined ? 1 : i.m;
    if (!posInt(m)) return H.result([missing('m', '相同構件數', '請輸入相同構件數（正整數）')]);
    var loss = lossOf(i.loss);
    if (loss === null) return H.result([missing('loss', '損耗率', '損耗率須為 0～100%，或留空')]);
    var nAll = cnt * m, Ltot = nAll * i.len, kg = Ltot * B.w;
    var items = [
      item('cnt', '支數', nAll, '支', cntTxt + (m > 1 ? ' × ' + m + ' 構件' : ''), i.mode === 'sp' ? '幾何計算' : ''),
      item('len', '總長度', Ltot, 'm', nAll + ' 支 × ' + i.len + ' m', '幾何計算'),
      item('kg', '重量', kg, 'kg', H.num(Ltot) + ' m × ' + B.w + ' kg/m（' + i.bar + ' 單位質量）', '參考圖 RC01 竹節鋼筋標稱尺度'),
      item('t', '重量（公噸）', kg / 1000, 't', '', '')
    ];
    if (loss > 0) items.push(item('order', '備料重量（含損耗）', kg * (1 + loss / 100), 'kg', H.num(kg) + ' kg × (1 ＋ ' + loss + '%)', '使用者輸入損耗率'));
    if (rw.length) items.push({ key: 'warn', label: '請確認', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: rw.join('；') });
    items.push({ key: 'note', label: '說明', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: '每支長度請自行計入彎鉤、搭接與錨定長度（可參考搭接、錨定模組的計算值，但不等於下料長度）；單位質量依參考圖 RC01 竹節鋼筋標稱尺度（' + i.bar + '：標稱直徑 ' + B.db + ' cm、標稱斷面積 ' + B.area + ' cm²、' + B.w + ' kg/m），實際以 CNS 560 與出廠證明為準；12 m 定尺備料與裁切損失不在本工具範圍。' });
    return done(items, { kind: 'rebar', bar: i.bar, n: nAll, kg: kg });
  }

  // ---------- 圖面（文字示意） ----------
  function fig(res) {
    var f = res.fig || {}, W = 640, txt = H.txt, svg = H.svg, num = H.num;
    if (res.overall !== 'calc') {
      var na = (res.items || []).filter(function (x) { return x.status === 'na'; })[0];
      return svg(W, 80, txt(W / 2, 46, na ? '待輸入：' + na.label + '（見下方說明）' : '請輸入條件', 'lbl sm'), '計算工具');
    }
    if (f.kind === 'conc') return svg(W, 100, txt(W / 2, 42, f.type + '　混凝土 ' + num(f.V) + ' m³', 'lbl') + txt(W / 2, 76, '模板 ' + num(f.F) + ' m²', 'lbl sm'), '混凝土與模板');
    if (f.kind === 'rebar') return svg(W, 100, txt(W / 2, 42, f.bar + ' × ' + f.n + ' 支', 'lbl') + txt(W / 2, 76, num(f.kg) + ' kg', 'lbl sm'), '鋼筋數量');
    return svg(W, 80, txt(W / 2, 46, '計算結果見下方', 'lbl'), '計算工具');
  }

  // 畫面欄位（col_b、beam_L…）轉成 concrete() 的輸入（b、L…），只取目前構件的欄位
  function unprefix(v) {
    var o = { type: v.type, edge: v.edge, n: v.n, loss: v.loss }, pre = v.type + '_';
    Object.keys(v).forEach(function (k) { if (k.indexOf(pre) === 0) o[k.slice(pre.length)] = v[k]; });
    return o;
  }
  var isT = function (list) { return function (v) { return list.indexOf(v.type) >= 0; }; };
  var MODS = [
    {
      id: 'calcConcrete', group: 'calc-civil', icon: '▦', title: '混凝土與模板數量', desc: '柱、梁、版、牆、基腳的體積與模板面積', calc: true,
      fields: [
        { k: 'type', t: 'seg', label: '構件', opts: [['col', '矩形柱'], ['ccol', '圓柱'], ['beam', '梁'], ['slab', '版'], ['wall', '牆'], ['foot', '基腳']], def: 'col' },
        // 各構件欄位各自一組（鍵名前綴＝構件），標籤可依構件寫清楚；切換構件時隱藏欄位不參與計算
        { k: 'col_b', t: 'num', label: '斷面寬', unit: 'cm', show: isT(['col']) },
        { k: 'col_h', t: 'num', label: '斷面深', unit: 'cm', show: isT(['col']) },
        { k: 'col_H', t: 'num', label: '柱高', unit: 'm', show: isT(['col']), hint: '依計量規定（樓版面至上層版底或至梁底，須與梁的計法配套）' },
        { k: 'ccol_D', t: 'num', label: '直徑', unit: 'cm', show: isT(['ccol']) },
        { k: 'ccol_H', t: 'num', label: '柱高', unit: 'm', show: isT(['ccol']), hint: '依計量規定（樓版面至上層版底或至梁底，須與梁的計法配套）' },
        { k: 'beam_b', t: 'num', label: '梁寬', unit: 'cm', show: isT(['beam']) },
        { k: 'beam_h', t: 'num', label: '梁深（含版厚）', unit: 'cm', show: isT(['beam']) },
        { k: 'beam_L', t: 'num', label: '淨跨長度', unit: 'm', show: isT(['beam']), hint: '柱面至柱面' },
        { k: 'beam_t', t: 'num', label: '扣除版厚（選填）', unit: 'cm', show: isT(['beam']), hint: '填了以梁深扣版厚計算（梁頂版內部分計入版，版的長寬須量至梁中心線）' },
        { k: 'slab_L', t: 'num', label: '長', unit: 'm', show: isT(['slab']), hint: '梁未扣版厚時填梁內緣淨距；梁已扣版厚時量至梁中心線，並填周邊梁寬' },
        { k: 'slab_W', t: 'num', label: '寬', unit: 'm', show: isT(['slab']) },
        { k: 'slab_t', t: 'num', label: '版厚', unit: 'cm', show: isT(['slab']) },
        { k: 'slab_bw', t: 'num', label: '周邊梁寬（選填）', unit: 'cm', show: isT(['slab']), hint: '長、寬量至梁中心線時填，底模扣到梁內緣' },
        { k: 'slab_open', t: 'num', label: '開口面積（選填）', unit: 'm²', show: isT(['slab']) },
        { k: 'edge', t: 'seg', label: '版邊模板', opts: [['no', '不計'], ['yes', '四邊計入']], def: 'no', show: isT(['slab']) },
        { k: 'wall_L', t: 'num', label: '牆長', unit: 'm', show: isT(['wall']) },
        { k: 'wall_H', t: 'num', label: '牆高', unit: 'm', show: isT(['wall']) },
        { k: 'wall_t', t: 'num', label: '牆厚', unit: 'cm', show: isT(['wall']) },
        { k: 'wall_open', t: 'num', label: '開口面積（選填）', unit: 'm²', show: isT(['wall']) },
        { k: 'foot_L', t: 'num', label: '長', unit: 'm', show: isT(['foot']) },
        { k: 'foot_W', t: 'num', label: '寬', unit: 'm', show: isT(['foot']) },
        { k: 'foot_t', t: 'num', label: '厚度', unit: 'cm', show: isT(['foot']) },
        { k: 'n', t: 'num', label: '相同構件數', unit: '處', def: 1 },
        { k: 'loss', t: 'num', label: '混凝土損耗率（選填）', unit: '%', hint: '填了才另列訂購量；依現場與契約' }
      ],
      run: function (v) { return concrete(unprefix(v)); }, fig: fig
    },
    {
      id: 'calcRebar', group: 'calc-civil', icon: '⫼', title: '鋼筋數量與重量', desc: '依支數或間距算支數、總長與重量', calc: true,
      fields: [
        { k: 'bar', t: 'sel', label: '鋼筋號數', opts: SC.data.BAR_ORDER.map(function (b) { return [b, b + '（' + SC.data.BARS[b].no + '）']; }), def: 'D13' },
        { k: 'mode', t: 'seg', label: '支數', opts: [['n', '直接填支數'], ['sp', '依間距計算']], def: 'sp' },
        { k: 'cnt', t: 'num', label: '每一構件支數', unit: '支', show: function (v) { return v.mode === 'n'; } },
        { k: 'span', t: 'num', label: '配置長度', unit: 'm', show: function (v) { return v.mode === 'sp'; }, hint: '起點至終點鋼筋中心距離（已扣保護層、第一支位置依圖說）' },
        { k: 'sp', t: 'num', label: '間距', unit: 'cm', show: function (v) { return v.mode === 'sp'; } },
        { k: 'len', t: 'num', label: '每支長度', unit: 'm', hint: '下料長度，含彎鉤、搭接、錨定' },
        { k: 'm', t: 'num', label: '相同構件數', unit: '處', def: 1 },
        { k: 'loss', t: 'num', label: '損耗率（選填）', unit: '%', hint: '填了才另列備料重量' }
      ],
      run: function (v) { return rebar(v); }, fig: fig
    }
  ];

  MODS.forEach(function (m) { C.MODULES.push(m); });
  // 小組順序：單位換算之後
  var gi = C.GROUPS.map(function (g) { return g[0]; }).indexOf('calc-unit');
  C.GROUPS.splice(gi + 1, 0, ['calc-civil', '土建數量']);
  C.concrete = concrete; C.rebar = rebar; C.CIVIL = { unprefix: unprefix, TYPES: TYPES };
  SC.calcCivil = true;
  if (typeof module !== 'undefined' && module.exports) module.exports = C;
})(typeof globalThis !== 'undefined' ? globalThis : this);
