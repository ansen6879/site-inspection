/* 計算工具第 5 批：給排水、空調
 *   管徑與流速（calcPipe）：流量與管徑互算流速、所需內徑；Hazen-Williams 摩擦損失（估算）
 *   用水量與水槽容量（calcTank）：附錄 1.1、1.2 計算；本文 3.2.3、3.4.7 容量判定
 *   風量、風速與風管斷面（calcDuct）：風量單位換算、斷面與風速、等效圓管直徑
 * 出處（2026-12-09 查核，見 docs/擴充規劃書_計算工具.md §19）：
 *   給排水規範 = 建築物給水排水設備設計技術規範（102.12.31 訂定，109.07.10、111.12.29 部分修正）
 * 純函式，可在 Node 測試；模組併入 SC.calc.MODULES（須在 calc.js 之後、modules.js 之前載入）。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  if (!SC.calc && typeof require === 'function') require('./calc.js');
  var C = SC.calc, H = C.H, isNum = H.isNum, item = H.item, missing = H.missing;
  var B = '給排水規範 ';

  function info(note, label) { return { key: 'note', label: label || '說明', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: note }; }

  // ---------- 十進位精確比較（判定用：避免 0.2 × Qd 之浮點誤差把「剛好等於」判成不合格）----------
  function pow10(n) { var x = BigInt(1), t = BigInt(10); for (var k = 0; k < n; k++) x *= t; return x; }
  // 十進位字串（或數字）→ 分數 {n, d}，d 為 10 的次方；接受與表單相同之寫法（全形數字、+、.1、1.、1E-7）。
  // 判定欄位用使用者輸入之原始字串（v.__raw，§19.3），避免先轉成浮點數失去精度；位數過多或指數過大回傳 null
  function frac(x) {
    var t = String(x).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/[．。]/g, '.').trim();
    var m = t.match(/^\+?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/);
    if (!m || !(m[1] + (m[2] || '')).length) return null;
    var f = m[2] || '', digits = (m[1] + f).replace(/^0+(?=\d)/, ''), e = m[3] ? parseInt(m[3], 10) : 0;
    if (digits.length > 60 || Math.abs(e) > 60) return null;
    var sc = f.length - e, n = BigInt(digits);
    return sc >= 0 ? { n: n, d: pow10(sc) } : { n: n * pow10(-sc), d: BigInt(1) };
  }
  // 分數（d 為 10 的次方）→ 完整十進位文字（不四捨五入）
  function fstr(a) {
    var k = a.d.toString().length - 1, s = a.n.toString();
    if (k === 0) return s;
    while (s.length <= k) s = '0' + s;
    var ip = s.slice(0, s.length - k), dp = s.slice(s.length - k).replace(/0+$/, '');
    return ip + (dp ? '.' + dp : '');
  }
  // 欄位之分數：有原始字串且與數值一致時用原始字串，否則用數值之最短表示
  function decOf(i, k) {
    var raw = i.__raw && typeof i.__raw[k] === 'string' ? i.__raw[k] : null;
    var E = SC.engine;
    if (raw !== null && E && E.parseNum(raw) === i[k]) return frac(raw); // 原始字串超出支援位數時回 null（不退回浮點數判定）
    return frac(i[k]);
  }
  var F_MAX = { n: BigInt('1000000000000'), d: BigInt(1) }; // 輸入上限 1e12（與 H.ok 相同）
  function fmul(a, b) { return { n: a.n * b.n, d: a.d * b.d }; }
  function fint(k) { return { n: BigInt(k), d: BigInt(1) }; }
  function fdiv(a, k) { return { n: a.n, d: a.d * BigInt(k) }; }
  function fadd(a, b) { return { n: a.n * b.d + b.n * a.d, d: a.d * b.d }; }
  function fcmp(a, b) { var l = a.n * b.d, r = b.n * a.d; return l > r ? 1 : l < r ? -1 : 0; }

  // ---------- 管徑與流速 ----------
  // 附錄圖 A-5～A-9 標示之 Hazen-Williams C 值
  var MAT = {
    steel: { label: '配管用碳鋼鋼管', C: 100, fig: '圖 A-5' },
    pvc: { label: 'PVC 管', C: 130, fig: '圖 A-6' },
    lined: { label: '內襯 PVC 鋼管', C: 130, fig: '圖 A-7' },
    cu: { label: '銅管', C: 130, fig: '圖 A-8', note: '管徑系列暫用，待查證' },
    sus: { label: '一般配管用不銹鋼鋼管', C: 150, fig: '圖 A-9' }
  };
  var MAT_IDS = ['steel', 'pvc', 'lined', 'cu', 'sus'];
  // 各管材之標稱管徑：取自附錄圖 A-5～A-9 圖上標示（15 以下之小口徑不列）；以標稱管徑當作內徑估算（§19.6 第 1 項），實際內徑依管材規格
  // 銅管圖 A-8 之管徑標示印刷不清，暫採與內襯 PVC 鋼管相同之系列（待查證）
  var SIZES = {
    steel: { sfx: 'A', list: [15, 20, 25, 32, 40, 50, 65, 80, 90, 100, 125, 150, 175, 200, 225, 250, 300] },
    pvc: { sfx: ' mm', list: [13, 16, 20, 25, 30, 40, 50, 65, 75, 100, 125, 150, 200, 250, 300, 350, 400] },
    lined: { sfx: 'A', list: [15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350] },
    cu: { sfx: 'A', list: [15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350] },
    sus: { sfx: 'Su', list: [13, 20, 25, 30, 40, 50, 60, 75, 80, 100, 125, 150, 200, 250, 300] }
  };
  function dnLabel(mat, d) { return d + (SIZES[mat] ? SIZES[mat].sfx : ' mm'); }
  var Q_UNIT = { lpm: { label: 'L/min', k: 1 / 60000 }, m3h: { label: 'm³/h', k: 1 / 3600 } };
  // Hazen-Williams（SI）：h/L = 10.67 × Q^1.852 ÷ (C^1.852 × D^4.87)，Q：m³/s，D：m；回傳 mmAq/m
  function hw(q, c, d) { return 10.67 * Math.pow(q, 1.852) / (Math.pow(c, 1.852) * Math.pow(d, 4.87)) * 1000; }
  function vel(q, d) { return q / (Math.PI * d * d / 4); }
  var HW_NOTE = 'Hazen-Williams 公式 h/L = 10.67 × Q^1.852 ÷ (C^1.852 × D^4.87)（係數為近似值，估算）';

  // i: { mode:'v'|'d', q, qu:'lpm'|'m3h', mat, dn（mode v）, id（實際內徑 mm，選填）, vmax（mode d）}
  function pipe(i) {
    var u = Q_UNIT[i.qu];
    if (i.mode !== 'v' && i.mode !== 'd') return H.result([missing('mode', '算法', '請選擇算法')]);
    if (!u) return H.result([missing('qu', '流量單位', '請選擇流量單位')]);
    if (!H.okPos(i.q)) return H.result([missing('q', '流量', '請輸入流量（正數）' + H.RANGE)]);
    var mt = MAT[i.mat];
    if (!mt) return H.result([missing('mat', '管材', '請選擇管材（決定 C 值）')]);
    var q = i.q * u.k, qTxt = i.q + ' ' + u.label, C0 = mt.C;
    var SZ = SIZES[i.mat].list, lab = function (d) { return dnLabel(i.mat, d); };
    var list = SZ.map(function (dn) { var d = dn / 1000; return { dn: dn, v: vel(q, d), h: hw(q, C0, d) }; });
    var items = [], fig = { kind: 'pipe', list: list, C: C0, mat: i.mat };
    var cBasis = B + '附錄 1.3、' + mt.fig;
    if (i.mode === 'v') {
      var dn = parseFloat(i.dn);
      if (SZ.indexOf(dn) < 0) return H.result([missing('dn', '標稱管徑', '請選擇標稱管徑')]);
      var hasId = isNum(i.id);
      if (hasId && !(i.id >= 1 && i.id <= 3000)) return H.result([missing('id', '實際內徑', '請輸入實際內徑（1～3000 mm），或留空以標稱管徑估算')]);
      var D = (hasId ? i.id : dn) / 1000, dTxt = hasId ? '實際內徑 ' + i.id + ' mm' : '以標稱管徑 ' + dn + ' mm 當作內徑估算（實際內徑依管材規格，可於「實際內徑」欄填入）';
      var v = vel(q, D);
      items.push(item('v', '流速', v, 'm/s', 'V = Q ÷ (π D² / 4)；' + qTxt + '、' + lab(dn) + '，' + dTxt, '流速與斷面積關係'));
      items.push(item('h', '摩擦損失（估算）', hw(q, C0, D), 'mmAq/m', HW_NOTE + '；' + mt.label + ' C = ' + C0 + '；' + (hasId ? '實際內徑' : '標稱管徑估算'), cBasis));
      fig.pick = dn; fig.v = v; fig.D = D * 1000;
    } else {
      if (!(H.okPos(i.vmax) && i.vmax <= 100)) return H.result([missing('vmax', '流速上限', '請依設計圖說填寫流速上限（m/s，正數）；規範未訂數值，本工具不給預設值')]);
      var dmin = Math.sqrt(4 * q / (Math.PI * i.vmax)) * 1000;
      items.push(item('dmin', '所需最小內徑', dmin, 'mm', 'D = √(4Q ÷ (π × V))；' + qTxt + '、流速上限 ' + i.vmax + ' m/s', '流速與斷面積關係'));
      var pk = list.filter(function (r) { return r.v <= i.vmax; })[0]; // 與示意圖同一條件：該管徑（以標稱管徑估算）流速不超過上限
      if (!pk) {
        items.push(missing('dn', '建議管徑', '所需內徑超過' + mt.label + '列出之最大管徑 ' + lab(SZ[SZ.length - 1]) + '，請依設計'));
      } else {
        items.push({ key: 'dn', label: '建議管徑', status: 'calc', text: lab(pk.dn), unit: '', measured: pk.dn, op: '', tolNote: '', basis: '流速與斷面積關係',
          note: '以標稱管徑當作內徑估算時，流速不超過上限之最小管徑；實際內徑可能小於標稱管徑，請以管材規格之內徑再核算流速' });
        items.push(item('v', '該管徑流速', pk.v, 'm/s', '以標稱管徑 ' + pk.dn + ' mm 估算', '流速與斷面積關係'));
        items.push(item('h', '該管徑摩擦損失（估算）', pk.h, 'mmAq/m', HW_NOTE + '；' + mt.label + ' C = ' + C0, cBasis));
        fig.pick = pk.dn; fig.v = pk.v; fig.D = pk.dn;
      }
      fig.vmax = i.vmax;
    }
    items.push(info(list.map(function (r) { return lab(r.dn) + ' ' + H.num(r.v) + ' m/s、' + H.num(r.h) + ' mmAq/m'; }).join('；'), '各標稱管徑流速與摩擦損失（以標稱管徑估算）'));
    items.push(info('流速上限規範未訂數值（附錄 1.3 只寫「以摩擦抵抗線圖之推薦流速驗算」），本工具不判定流速；同時使用流量請依附錄 1.3 及圖 A-4 由器具給水負荷單位求得後填入。摩擦損失為公式估算，與附錄線圖讀值可能略有差異。'));
    var main = items.filter(function (x) { return x.status !== 'info'; });
    return { items: items, overall: main.every(function (x) { return x.status === 'calc'; }) ? 'calc' : 'na', derived: {}, fig: fig };
  }

  // ---------- 用水量與水槽容量 ----------
  // 附錄表 A-1（102.12.31 全文附錄 - 1，頁面影像逐列核對）：[id, 類別, 原表文字, Qdp, T, a, k]；null = 原表為範圍值、多種值或空白，不帶入
  // 醫院、寺廟教會、劇場、電影院以床數、人數或座位計，不適用 A·k·a·Qdp，不列入（請直接填 Qd）
  var A1 = [
    ['officeR', '辦公室（出租辦公室）', 'Qdp 100～120 L（每一上班者）；T 8 h；a 0.2 人/m²；k 出租辦公室 60%', null, 8, 0.2, 60],
    ['officeG', '辦公室（一般）', 'Qdp 100～120 L（每一上班者）；T 8 h；a 0.2 人/m²；k 一般 55～57%', null, 8, 0.2, null],
    ['bank', '機關、銀行', 'Qdp 100～120 L（每一職員）；T 8 h；a 0.2 人/m²；k 同辦公室（出租 60%、一般 55～57%）', null, 8, 0.2, null],
    ['dept', '百貨公司', 'Qdp 3 L（每一顧客）；T 8 h；a 1.0 人/m²；k 55～60%', 3, 8, 1.0, null],
    ['shop', '店鋪', 'Qdp 店員 100 L、常住 160 L；T 7 h；a 0.16 人/m²；k 原表空白', null, 7, 0.16, null],
    ['rest', '餐廳', 'Qdp 30 L（每一顧客）；T 5 h；a 1.0 人/m²；k 原表空白', 30, 5, 1.0, null],
    ['house', '住宅', 'Qdp 160～200 L（每一居住者）；T 8～10 h；a 0.16 人/m²；k 50～53%', null, null, 0.16, null],
    ['detached', '獨立住宅', 'Qdp 250 L（每一居住者）；T 8～10 h；a 0.16 人/m²；k 42～45%', 250, null, 0.16, null],
    ['apt', '公寓', 'Qdp 160～250 L（每一居住者）；T 8～10 h；a 0.16 人/m²；k 45～50%', null, null, 0.16, null],
    ['dorm', '宿舍', 'Qdp 120 L（每一居住者）；T 8 h；a 0.2 人/m²；k 原表空白', 120, 8, 0.2, null],
    ['hotel', '旅館、飯店', 'Qdp 250～300 L（每一顧客）；T 10 h；a 0.17 人/m²；k 原表空白', null, 10, 0.17, null],
    ['school', '中、小學校', 'Qdp 40～50 L（每一學生）；T 5～6 h；a 0.25～0.14 人/m²；k 58～60%', null, null, null, null],
    ['high', '高中以上', 'Qdp 每一學生 80 L、每一教師 100 L；T 6 h；a 0.1 人/m²（每一學生）；k 原表空白', null, 6, 0.1, null],
    ['lab', '研究所', 'Qdp 100～200 L（每一人）；T 8 h；a 0.06 人/m²；k 原表空白', null, 8, 0.06, null],
    ['lib', '圖書館', 'Qdp 25 L（每一閱覽者）；T 6 h；a 0.4 人/m²；k 原表空白', 25, 6, 0.4, null],
    ['factory', '工廠', 'Qdp 60～140 L（男 80、女 100）；T 8 h；a 坐作業 0.3、立作業 0.1 人/m²；k 原表空白', null, 8, null, null]
  ];
  function a1Of(id) { return A1.filter(function (x) { return x[0] === id; })[0] || null; }
  // 選類別時帶入單一值；範圍值、多種值、空白清空，由使用者依原表填寫（§19.6 第 3 項）
  function applyA1(v) {
    var r = a1Of(v.cat);
    if (!r) return;
    var keys = ['qdp', 'T', 'a', 'k'];
    keys.forEach(function (k, j) { v[k] = isNum(r[3 + j]) ? r[3 + j] : NaN; if (v.__bad) delete v.__bad[k]; if (v.__raw) delete v.__raw[k]; });
  }

  // 判定顯示：實測、規定值都由判定用之分數產生完整十進位文字（不四捨五入，避免「2 ≥ 2 不合格」之類的矛盾顯示）
  function judge(key, label, ok, mF, rF, op, basis, note) {
    return { key: key, label: label, status: ok ? 'pass' : 'fail', measured: fstr(mF) + ' m³', required: fstr(rF) + ' m³', unit: '', op: op, basis: basis, tolNote: '法定限值，不另加許可差', note: note || '' };
  }
  function pend(key, label, note, basis) { return { key: key, label: label, status: 'na', unit: '', note: note, basis: basis, op: '', tolNote: '' }; }
  var DIG = '，有效位數不超過 60 位';
  function okDec(i, k) { if (!H.ok(i[k])) return null; var f = decOf(i, k); return f && fcmp(f, F_MAX) <= 0 ? f : null; }

  // i: { qsrc:'direct'|'calc', qd（m³/d）, cat, A（m²）, k（%）, a（人/m²）, qdp（L/人·日）, T（h）, mm（Qm 倍數 1.5～2）, mp（Qp 倍數 3～4）,
  //      tpr（min，選填）, tp（min）, va（受水槽 m³，選填）, none:'yes'|'no', vh（屋頂水槽 m³，選填）, __raw（原始輸入字串）}
  // Qd 無法取得時才整段不算；T、倍數、Tpr 等錯誤只影響各自之計算列，容量判定照常進行（Codex 審查第 2 項）
  function tank(i) {
    var qdF, qdL, src;
    if (i.qsrc === 'direct') {
      qdF = H.okPos(i.qd) ? okDec(i, 'qd') : null;
      if (!qdF) return H.result([missing('qd', '一日用水量', '請輸入一日用水量 Qd（m³/d，正數）' + H.RANGE + DIG)]);
      qdL = i.qd * 1000; src = '直接填寫 ' + fstr(qdF) + ' m³/d';
    } else if (i.qsrc === 'calc') {
      var fA = H.okPos(i.A) ? okDec(i, 'A') : null, fk = H.okPos(i.k) && i.k <= 100 ? decOf(i, 'k') : null, fa = H.okPos(i.a) ? okDec(i, 'a') : null, fq = H.okPos(i.qdp) ? okDec(i, 'qdp') : null;
      if (!fA) return H.result([missing('A', '總面積', '請輸入總面積 A（m²，正數）' + H.RANGE + DIG)]);
      if (!fk || fcmp(fk, fint(100)) > 0) return H.result([missing('k', '有效面積比', '請輸入有效面積與總面積之比 k（%，0.000000001～100' + DIG + '；表 A-1）')]);
      if (!fa) return H.result([missing('a', '使用人數', '請輸入單位有效面積之使用人數 a（人/m²，表 A-1）' + H.RANGE + DIG)]);
      if (!fq) return H.result([missing('qdp', '每人每日給水量', '請輸入每人每日給水量 Qdp（L，表 A-1）' + H.RANGE + DIG)]);
      qdL = i.A * (i.k / 100) * i.a * i.qdp;
      qdF = fdiv(fmul(fmul(fA, fk), fmul(fa, fq)), 100000); // m³/d
      var cat = a1Of(i.cat);
      src = '依附錄 1.1 計算：Qd = A × k × a × Qdp = ' + fstr(fA) + ' m² × ' + fstr(fk) + '% × ' + fstr(fa) + ' 人/m² × ' + fstr(fq) + ' L' + (cat ? '（類別：' + cat[1] + '）' : '');
    } else return H.result([missing('qsrc', 'Qd 來源', '請選擇一日用水量的取得方式')]);
    if (!(qdL > 0 && isFinite(qdL))) return H.result([missing('qd', '一日用水量', '數值超出可計算範圍，請確認輸入')]);
    var qd = qdL / 1000, items = [];
    items.push(item('qd', '一日用水量 Qd', qd, 'm³/d', src + '（＝ ' + H.num(qdL) + ' L/d）', B + '附錄 1.1'));
    // ---------- 時用水量與建議容量（錯誤只列在本段）----------
    var hasT = isNum(i.T), tOk = hasT && H.okPos(i.T) && i.T <= 24;
    var mOk = isNum(i.mm) && i.mm >= 1.5 && i.mm <= 2, pOk = isNum(i.mp) && i.mp >= 3 && i.mp <= 4;
    var qh = NaN, qm = NaN, qp = NaN, B11 = B + '附錄 1.1 第 2 款';
    if (!hasT) items.push(i.qsrc === 'calc' ? missing('T', '一日平均使用時間', '請輸入一日平均使用時間 T（h，表 A-1）') : info('填「一日平均使用時間 T」才計算 Qh、Qm、Qp 與高架水槽建議容量。'));
    else if (!tOk) items.push(missing('T', '一日平均使用時間', '請輸入一日平均使用時間 T（h，0.000000001～24；表 A-1）'));
    else {
      qh = qdL / i.T;
      items.push(item('qh', '每小時平均給水量 Qh', qh, 'L/h', 'Qh = Qd ÷ T = ' + H.num(qdL) + ' L/d ÷ ' + i.T + ' h', B11));
      if (mOk) { qm = i.mm * qh; items.push(item('qm', '每小時最大給水量 Qm', qm, 'L/h', 'Qm = ' + i.mm + ' × Qh（倍數 1.5～2' + (i.mm === 1.5 ? '，取下限' : '') + '）', B11)); }
      else items.push(missing('mm', 'Qm 倍數', '請輸入 1.5～2（附錄 1.1 第 2 款）'));
      if (pOk) { qp = i.mp * qh / 60; items.push(item('qp', '瞬間最大給水量 Qp', qp, 'L/min', 'Qp = ' + i.mp + ' × Qh ÷ 60（倍數 3～4' + (i.mp === 3 ? '，取下限' : '') + '）；學校、工廠、劇場等用水集中於休息時間者，Qm、Qp 應適度增大', B11)); }
      else items.push(missing('mp', 'Qp 倍數', '請輸入 3～4（附錄 1.1 第 2 款）'));
    }
    items.push(item('vaSug', '受水槽建議容量', qd / 2, 'm³', 'Va = Qd ÷ 2（不含消防用水；可依當地供水情形及實際需要酌予增減）', B + '附錄 1.2 第 1 款'));
    if (isNum(qh)) items.push(item('vhSug', '高架水槽建議容量', qh / 1000, 'm³', '取 Qh 之 1 小時水量（附錄 1.2 計算原則；不含消防用水）', B + '附錄 1.2'));
    if (isNum(qh) && isNum(i.tpr)) {
      if (!(H.okPos(i.tpr) && i.tpr <= 1440)) items.push(missing('tpr', 'Tpr', '請輸入揚水泵運轉時間 Tpr（min，正數；附錄建議 10～15 min），或留空'));
      else if (!(H.okPos(i.tp) && i.tp <= 1440)) items.push(missing('tp', 'Tp', '請輸入尖峰時間 Tp（min，正數；附錄取 30 min）'));
      else if (isNum(qm) && isNum(qp)) {
        var qpu = qm / 60, vh = ((qp - qpu) * i.tp + qpu * i.tpr) / 1000;
        items.push(item('vhF', '高架水槽容量（公式）', vh, 'm³', 'Vh = (Qp − Qpu) × Tp ＋ Qpu × Tpr；Qpu 取 Qm（' + H.num(qpu) + ' L/min）、Tp ' + i.tp + ' min、Tpr ' + i.tpr + ' min', B + '附錄 1.2 第 2、3 款'));
      }
    }
    // ---------- 判定（本文 3.2.3、3.4.7；以十進位分數比較）----------
    var none = i.none === 'yes', hasVa = isNum(i.va), hasVh = !none && isNum(i.vh);
    var fa2 = hasVa ? okDec(i, 'va') : null, fh = hasVh ? okDec(i, 'vh') : null;
    var J = [], errs = []; // 輸入錯誤不屬判定項目，計入整體「待輸入」
    if (hasVa && !fa2) errs.push(missing('va', '受水槽有效容量', '請輸入受水槽有效容量（m³，0 以上）' + H.RANGE + DIG));
    if (hasVh && !fh) errs.push(missing('vh', '屋頂水槽有效容量', '請輸入屋頂水槽有效容量（m³，0 以上）' + H.RANGE + DIG));
    var B323 = B + '3.2.3', B347 = B + '3.4.7', qdN = 'Qd ' + fstr(qdF) + ' m³/d';
    var r02 = fdiv(fmul(qdF, fint(2)), 10), r04 = fdiv(fmul(qdF, fint(4)), 10), r2 = fmul(qdF, fint(2)), r01 = fdiv(qdF, 10);
    J.push(fa2 ? judge('va', '受水槽容量下限', fcmp(fa2, r02) >= 0, fa2, r02, '≥', B323, '受水槽容量應為設計用水量 2/10 以上（' + qdN + ' × 0.2）')
      : pend('va', '受水槽容量下限', '請輸入受水槽有效容量', B323));
    var sumF = fa2 && (none || fh) ? (none ? fa2 : fadd(fa2, fh)) : null;
    var sumL = none ? '受水槽容量（無屋頂水槽）' : '受水槽＋屋頂水槽合計';
    var sumNote = none ? '；勾「無屋頂水槽」時以受水槽容量計（本工具採用之解讀，待查證）' : '';
    var needBoth = '請輸入受水槽' + (none ? '' : '及屋頂水槽') + '有效容量';
    J.push(sumF ? judge('sumMin', '合計容量下限', fcmp(sumF, r04) >= 0, sumF, r04, '≥', B323, sumL + '應為設計用水量 4/10 以上（' + qdN + ' × 0.4）' + sumNote) : pend('sumMin', '合計容量下限', needBoth, B323));
    J.push(sumF ? judge('sumMax', '合計容量上限', fcmp(sumF, r2) <= 0, sumF, r2, '≤', B323, sumL + '應為 2 日用水量以下（' + qdN + ' × 2）' + sumNote) : pend('sumMax', '合計容量上限', needBoth, B323));
    if (none) {
      J.push(info('勾「無屋頂水槽」：屋頂水槽容量下限（3.2.3）與本工具之「受水槽不小於屋頂水槽」比較（3.4.7）不列判定。設有中間水槽或其他加壓設備時，3.4.7 蓄水池與水箱之容量比較不在本工具判定範圍，請另行核對。', '屋頂水槽相關比較（本工具不列判定）'));
    } else {
      J.push(fh ? judge('vh', '屋頂水槽容量下限', fcmp(fh, r01) >= 0, fh, r01, '≥', B323, '屋頂水槽（水塔）應有設計每日用水量 1/10 以上（' + qdN + ' × 0.1）') : pend('vh', '屋頂水槽容量下限', '請輸入屋頂水槽有效容量', B323));
      J.push(fa2 && fh ? judge('pool', '蓄水池不小於水箱', fcmp(fa2, fh) >= 0, fa2, fh, '≥', B347, '蓄水池有效容量不得小於水箱容量；本工具以受水槽視同蓄水池、屋頂水槽視同水箱（本工具採用之解讀，待查證；中間水槽未納入）')
        : pend('pool', '蓄水池不小於水箱', '請輸入受水槽及屋頂水槽有效容量', B347));
    }
    items = items.concat(errs, J);
    items.push(info('容量均為不含消防用水之有效容量（附錄 1.2；消防水源請用「消防水源與幫浦出水量」另計），判定以 Qd 為設計用水量：' + src + '。'));
    // 整體：有不合格即不合格（優先於其他待輸入）；有合格時其餘待輸入為部分合格；沒有任何判定結果時，計算列有錯誤為待輸入，否則為計算結果
    var jst = J.filter(function (x) { return x.status !== 'info'; }).map(function (x) { return x.status; });
    var extraNa = items.some(function (x) { return x.status === 'na' && J.indexOf(x) < 0; });
    var overall = jst.indexOf('fail') >= 0 ? 'fail' : jst.indexOf('pass') >= 0 ? (extraNa || jst.indexOf('na') >= 0 ? 'partial' : 'pass') : extraNa ? 'na' : 'calc';
    var stOf = function (k) { var x = J.filter(function (y) { return y.key === k && y.op; })[0]; return x ? x.status : ''; };
    return { items: items, overall: overall, derived: {}, fig: { kind: 'tank', qd: qd, va: fa2 ? i.va : NaN, vh: fh ? i.vh : NaN, none: none, txt: { va: fa2 ? fstr(fa2) : '', vh: fh ? fstr(fh) : '', sum: sumF ? fstr(sumF) : '' },
      st: { va: stOf('va'), sum: stOf('sumMin') === 'fail' || stOf('sumMax') === 'fail' ? 'fail' : stOf('sumMin'), vh: stOf('vh') } } };
  }

  // ---------- 風量、風速與風管斷面 ----------
  var FT3 = 0.028316846592; // 1 ft³ = 0.028316846592 m³（定義值：1 ft = 0.3048 m）
  var AIR = {
    cmh: { label: 'CMH（m³/h）', unit: 'm³/h', k: 1 / 3600 },
    cmm: { label: 'CMM（m³/min）', unit: 'm³/min', k: 1 / 60 },
    cfm: { label: 'CFM（ft³/min）', unit: 'CFM', k: FT3 / 60 },
    m3s: { label: 'm³/s', unit: 'm³/s', k: 1 }
  };
  var AIR_IDS = ['cmh', 'cmm', 'cfm', 'm3s'];
  // Huebscher 等效圓管直徑（同風量、同長度時摩擦損失相等）
  function deq(a, b) { return 1.30 * Math.pow(a * b, 0.625) / Math.pow(a + b, 0.25); }
  var DE_NOTE = 'De = 1.30 × (a × b)^0.625 ÷ (a + b)^0.25（Huebscher 式；原始出處章節待查證）。只代表同風量時摩擦損失相等，風速不相等（矩形斷面積較大、風速較低）';

  // i: { qu, q, shape:'round'|'rect', mode:'v'|'a', d（mm）, a、b（mm）, vt（m/s）}
  function duct(i) {
    var u = AIR[i.qu];
    if (!u) return H.result([missing('qu', '風量單位', '請選擇風量單位')]);
    if (!H.okPos(i.q)) return H.result([missing('q', '風量', '請輸入風量（正數）' + H.RANGE)]);
    if (i.shape !== 'round' && i.shape !== 'rect') return H.result([missing('shape', '風管形狀', '請選擇圓形或矩形')]);
    if (i.mode !== 'v' && i.mode !== 'a') return H.result([missing('mode', '算法', '請選擇算法')]);
    var q = i.q * u.k, items = [];
    AIR_IDS.forEach(function (k) {
      var x = k === i.qu ? i.q : q / AIR[k].k;
      items.push(item('q_' + k, '風量 ' + AIR[k].label, x, AIR[k].unit, k === i.qu ? '輸入值' : '', '1 ft³ = 0.028316846592 m³（定義值）'));
    });
    var fig = { kind: 'duct', shape: i.shape };
    function sz(x) { return x >= 1 && x <= 10000; }
    if (i.mode === 'v') {
      var area;
      if (i.shape === 'round') {
        if (!(isNum(i.d) && sz(i.d))) return H.result([missing('d', '直徑', '請輸入風管內徑（1～10000 mm）')]);
        area = Math.PI * Math.pow(i.d / 1000, 2) / 4; fig.d = i.d;
        items.push(item('area', '斷面積', area, 'm²', 'A = π × D² ÷ 4；D ' + i.d + ' mm', '幾何'));
      } else {
        if (!(isNum(i.a) && sz(i.a) && isNum(i.b) && sz(i.b))) return H.result([missing('ab', '寬、高', '請輸入矩形風管內寬、內高（1～10000 mm）')]);
        area = (i.a / 1000) * (i.b / 1000); fig.a = i.a; fig.b = i.b;
        items.push(item('area', '斷面積', area, 'm²', 'A = a × b；' + i.a + ' × ' + i.b + ' mm', '幾何'));
      }
      var v = q / area; fig.v = v;
      items.push(item('v', '風速', v, 'm/s', 'V = Q ÷ A', '風量與斷面積關係'));
      if (i.shape === 'rect') {
        var de = deq(i.a, i.b); fig.de = de;
        items.push(item('de', '等效圓管直徑', de, 'mm', DE_NOTE + '；以 De 圓管同風量之風速為 ' + H.num(q / (Math.PI * Math.pow(de / 1000, 2) / 4)) + ' m/s', 'Huebscher（1948）'));
        items.push(item('ar', '長寬比', Math.max(i.a, i.b) / Math.min(i.a, i.b), '', '長邊 ÷ 短邊', '幾何'));
      }
    } else {
      if (!(H.okPos(i.vt) && i.vt <= 100)) return H.result([missing('vt', '指定風速', '請依設計填寫風速（m/s，正數）；法規未訂數值，本工具不給預設值')]);
      var need = q / i.vt; fig.v = i.vt;
      items.push(item('area', '所需斷面積', need, 'm²', 'A = Q ÷ V；風速 ' + i.vt + ' m/s', '風量與斷面積關係'));
      if (i.shape === 'round') {
        var dn = Math.sqrt(4 * need / Math.PI) * 1000; fig.d = dn;
        items.push(item('d', '所需內徑', dn, 'mm', 'D = √(4A ÷ π)', '幾何'));
      } else if (isNum(i.a)) {
        if (!sz(i.a)) return H.result([missing('a', '寬', '請輸入矩形風管內寬（1～10000 mm），或留空只算斷面積')]);
        var bn = need / (i.a / 1000) * 1000; fig.a = i.a; fig.b = bn;
        items.push(item('b', '所需內高', bn, 'mm', 'b = A ÷ a；寬 ' + i.a + ' mm', '幾何'));
        fig.de = deq(i.a, bn);
        items.push(item('de', '等效圓管直徑', fig.de, 'mm', DE_NOTE, 'Huebscher（1948）'));
      } else items.push(info('填「寬」可算出所需內高與等效圓管直徑。'));
    }
    items.push(info('風速法規未訂數值，本工具只做計算、不判定；尺寸均為內尺寸（不含保溫）。'));
    var main = items.filter(function (x) { return x.status !== 'info'; });
    return { items: items, overall: main.every(function (x) { return x.status === 'calc'; }) ? 'calc' : 'na', derived: {}, fig: fig };
  }

  // ---------- 圖面 ----------
  function fig(res) {
    var f = res.fig || {}, W = 640, txt = H.txt, svg = H.svg, num = H.num;
    function rect(x, y, w, h, cls) { return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(w, 0).toFixed(1) + '" height="' + Math.max(h, 0).toFixed(1) + '" class="' + cls + '"/>'; }
    function line(x1, y1, x2, y2, cls) { return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" class="' + cls + '"/>'; }
    if (f.kind === 'tank' && isNum(f.qd)) {
      // 橫條：刻度 0～2Qd（超過時延伸）；虛線為限值
      // 第 4 欄為判定結果（與明細同一份；不另加容差）
      var st = f.st || {};
      var tx = f.txt || {};
      var rows = [['受水槽', f.va, [[0.2, '0.2Qd']], st.va, tx.va], [f.none ? '合計（受水槽）' : '合計', f.none ? f.va : f.va + f.vh, [[0.4, '0.4Qd'], [2, '2Qd']], st.sum, tx.sum]];
      if (!f.none) rows.push(['屋頂水槽', f.vh, [[0.1, '0.1Qd']], st.vh, tx.vh]);
      var max = Math.max(2 * f.qd, isNum(rows[1][1]) ? rows[1][1] : 0) * 1.05, x0 = 170;
      if (!(max > 0 && isFinite(max))) return svg(W, 80, txt(W / 2, 46, '數值超出可繪製範圍', 'lbl sm'), '水槽容量');
      var wd = 450, sc = wd / max, y = 50, b = '';
      b += txt(W / 2, 28, 'Qd ' + num(f.qd) + ' m³/d（虛線＝規範限值）', 'lbl sm');
      rows.forEach(function (r) {
        b += txt(x0 - 10, y + 28, r[0], 'lbl sm', 'end');
        b += rect(x0, y, wd, 40, 'conc faint');
        if (isNum(r[1])) {
          b += rect(x0, y, Math.min(r[1] * sc, wd), 40, r[3] === 'fail' ? 'z-warn' : r[3] === 'pass' ? 'z-ok' : 'z-ok faint');
          // 數值文字：與判定列相同之十進位文字；位數過多時標「約」，避免與限值看似相等（置中：避開左右限值線）
          var vt = r[4] && r[4].length <= 14 ? r[4] : '約 ' + num(r[1]);
          b += txt(x0 + wd / 2, y + 27, vt + ' m³', 'lbl sm');
        } else b += txt(x0 + wd / 2, y + 27, '待輸入', 'lbl sm');
        var lastX = -1e9, dy = 0; // 刻度太接近時下一個標籤往下錯開
        r[2].forEach(function (m) { var x = x0 + m[0] * f.qd * sc; dy = x - lastX < 60 ? dy + 18 : 0; lastX = x; b += line(x, y - 4, x, y + 44, 'guide') + txt(x, y + 62 + dy, m[1], 'lbl xs'); });
        y += 86 + dy;
      });
      return svg(W, y, b, '水槽容量');
    }
    if (res.overall === 'na' || res.overall === undefined) {
      var na = (res.items || []).filter(function (x) { return x.status === 'na'; })[0];
      return svg(W, 80, txt(W / 2, 46, na ? '待輸入或不適用：' + na.label + '（見下方說明）' : '請輸入條件', 'lbl sm'), '計算工具');
    }
    if (f.kind === 'pipe') {
      var lst = f.list, rh = 32, h = 56 + lst.length * rh, out = '';
      out += txt(110, 30, '管徑', 'lbl sm') + txt(330, 30, '流速 m/s', 'lbl sm') + txt(530, 30, '摩擦 mmAq/m', 'lbl sm');
      lst.forEach(function (r, k) {
        var yy = 44 + k * rh, on = r.dn === f.pick;
        if (on) out += rect(20, yy, 600, rh, 'z-ok');
        if (isNum(f.vmax) && r.v > f.vmax) out += rect(20, yy, 600, rh, 'conc faint');
        out += txt(110, yy + 23, dnLabel(f.mat, r.dn), 'lbl sm') + txt(330, yy + 23, num(r.v), 'lbl sm') + txt(530, yy + 23, num(r.h), 'lbl sm');
      });
      out += txt(W / 2, h + 8, 'C = ' + f.C + '，以標稱管徑估算；綠底＝' + (isNum(f.vmax) ? '建議' : '選定') + '管徑', 'lbl xs');
      if (isNum(f.vmax)) out += txt(W / 2, h + 30, '灰底＝超過流速上限 ' + f.vmax + ' m/s', 'lbl xs');
      return svg(W, h + (isNum(f.vmax) ? 40 : 18), out, '管徑與流速');
    }
    if (f.kind === 'duct') {
      var bd = '', cx = W / 2, cy = 150;
      if (f.shape === 'round' && isNum(f.d)) {
        bd += '<circle cx="' + cx + '" cy="' + cy + '" r="80" class="conc"/>' + line(cx - 80, cy, cx + 80, cy, 'dim') + txt(cx, cy - 10, 'D ' + num(f.d) + ' mm', 'lbl sm');
      } else if (f.shape === 'rect' && isNum(f.a) && isNum(f.b)) {
        var k2 = Math.min(300 / f.a, 150 / f.b), w2 = f.a * k2, h2 = f.b * k2, adj = w2 < 6 || h2 < 6;
        w2 = Math.max(w2, 6); h2 = Math.max(h2, 6); // 極端長寬比：最小可視寬度（比例經調整）
        if (adj) bd += txt(cx, 64, '（長寬比過大，示意圖比例經調整）', 'lbl xs');
        bd += rect(cx - w2 / 2, cy - h2 / 2, w2, h2, 'conc') + txt(cx, cy + h2 / 2 + 28, 'a ' + num(f.a) + ' mm', 'lbl sm') + txt(cx + w2 / 2 + 12, cy + 7, 'b ' + num(f.b) + ' mm', 'lbl sm', 'start');
        if (isNum(f.de)) bd += txt(cx, 36, '等效圓管直徑 De ' + num(f.de) + ' mm', 'lbl sm');
      } else bd += txt(cx, cy, '填寬度可畫出斷面', 'lbl sm');
      return svg(W, 300, bd + txt(cx, 286, '風速 ' + num(f.v) + ' m/s', 'lbl'), '風管斷面');
    }
    return svg(W, 80, txt(W / 2, 46, '計算結果見下方', 'lbl'), '計算工具');
  }

  // ---------- 模組定義 ----------
  var MODS = [
    {
      id: 'calcPipe', group: 'calc-plumb', icon: '⦶', title: '管徑與流速', desc: '流量與管徑互算流速、所需內徑，附摩擦損失估算', calc: true,
      fields: [
        { k: 'mode', t: 'seg', label: '算法', opts: [['v', '已知管徑算流速'], ['d', '依流速上限選管徑']], def: 'v' },
        { k: 'qu', t: 'seg', label: '流量單位', opts: [['lpm', 'L/min'], ['m3h', 'm³/h']], def: 'lpm' },
        { k: 'q', t: 'num', label: '流量', unit: function (v) { return v.qu === 'm3h' ? 'm³/h' : 'L/min'; }, hint: '同時使用流量：依器具給水負荷單位查附錄圖 A-4 後填入；也可用「用水量與水槽容量」算出的 Qp' },
        { k: 'mat', t: 'sel', label: '管材（C 值）', opts: [['', '—']].concat(MAT_IDS.map(function (k) { return [k, MAT[k].label + '（C = ' + MAT[k].C + (MAT[k].note ? '；' + MAT[k].note : '') + '）']; })), def: '', hint: '附錄圖 A-5～A-9 標示之 Hazen-Williams C 值' },
        { k: 'dn', t: 'sel', label: '標稱管徑', opts: function (v) { var z = SIZES[v.mat]; return [['', z ? '—' : '—（請先選管材）']].concat(z ? z.list.map(function (d) { return [String(d), dnLabel(v.mat, d)]; }) : []); }, def: '', show: function (v) { return v.mode === 'v'; }, hint: '依附錄圖 A-5～A-9 各管材之標稱管徑；銅管圖 A-8 標示不清，暫用內襯 PVC 鋼管之系列（待查證）' },
        { k: 'id', t: 'num', label: '實際內徑（選填）', unit: 'mm', show: function (v) { return v.mode === 'v'; }, hint: '未填以標稱管徑當作內徑估算；實際內徑依管材規格或廠商資料' },
        { k: 'vmax', t: 'num', label: '流速上限', unit: 'm/s', show: function (v) { return v.mode === 'd'; }, hint: '依設計圖說或規範填寫；規範未訂數值，本工具不給預設值' }
      ],
      run: function (v) { return pipe(v); }, fig: fig
    },
    {
      id: 'calcTank', group: 'calc-plumb', src: 'plumb', judge: true, icon: '⊔', title: '用水量與水槽容量', desc: '一日用水量、Qh、Qm、Qp，受水槽與屋頂水槽容量判定', calc: true,
      fields: [
        { k: 'qsrc', t: 'seg', label: '一日用水量 Qd', opts: [['direct', '直接填寫'], ['calc', '依附錄計算']], def: 'direct' },
        { k: 'qd', t: 'num', raw: true, label: '一日用水量 Qd', unit: 'm³/d', show: function (v) { return v.qsrc === 'direct'; }, hint: '依設計圖說之設計用水量（不含消防用水）' },
        { k: 'cat', t: 'sel', label: '建築物類別（表 A-1 參考）', opts: [['', '—（自行填寫）']].concat(A1.map(function (x) { return [x[0], x[1]]; })), def: '', show: function (v) { return v.qsrc === 'calc'; },
          hint: function (v) { var r = a1Of(v.cat); return r ? '表 A-1：' + r[2] + '。單一值已帶入，範圍值、多種值請依原表自行填寫' : '選類別時帶入表 A-1 之單一值；醫院、寺廟、劇場、電影院以床數、人數或座位計，請改用「直接填寫」'; } },
        { k: 'A', t: 'num', raw: true, label: '總面積 A', unit: 'm²', show: function (v) { return v.qsrc === 'calc'; } },
        { k: 'k', t: 'num', raw: true, label: '有效面積比 k', unit: '%', show: function (v) { return v.qsrc === 'calc'; }, hint: '有效面積 A′ ÷ 總面積 A' },
        { k: 'a', t: 'num', raw: true, label: '使用人數 a', unit: '人/m²', show: function (v) { return v.qsrc === 'calc'; }, hint: '單位有效面積之使用人數' },
        { k: 'qdp', t: 'num', raw: true, label: '每人每日給水量 Qdp', unit: 'L', show: function (v) { return v.qsrc === 'calc'; } },
        { k: 'T', t: 'num', label: '一日平均使用時間 T', unit: 'h', hint: '表 A-1；直接填寫 Qd 時可留空（不算 Qh、Qm、Qp）' },
        { k: 'mm', t: 'num', label: 'Qm 倍數', unit: '× Qh', def: 1.5, hint: '1.5～2，預設取下限；學校、工廠、劇場等應適度增大；有填 T 才使用' },
        { k: 'mp', t: 'num', label: 'Qp 倍數', unit: '× Qh/60', def: 3, hint: '3～4，預設取下限；有填 T 才使用' },
        { k: 'tpr', t: 'num', label: '揚水泵運轉時間 Tpr（選填）', unit: 'min', hint: '附錄建議 10～15 min；有填 T 且填了 Tpr 才以公式計算高架水槽容量' },
        { k: 'tp', t: 'num', label: '尖峰時間 Tp', unit: 'min', def: 30, hint: '附錄取 30 min；填 Tpr 時才使用' },
        { t: 'h', label: '設計容量判定（3.2.3、3.4.7）' },
        { k: 'va', t: 'num', raw: true, label: '受水槽有效容量（選填）', unit: 'm³', hint: '不含消防用水；3.4.7 的蓄水池視同受水槽' },
        { k: 'none', t: 'seg', label: '屋頂水槽', opts: [['no', '有屋頂水槽'], ['yes', '無屋頂水槽']], def: 'no', hint: '加壓直送等無屋頂水槽時，合計容量以受水槽計（本工具採用之解讀，待查證）' },
        { k: 'vh', t: 'num', raw: true, label: '屋頂水槽有效容量（選填）', unit: 'm³', show: function (v) { return v.none !== 'yes'; }, hint: '不含消防用水' }
      ],
      onChange: function (v, k) { if (k === 'cat') applyA1(v); }, guard: ['cat'], // 換類別會取代手填值：先確認、另存（v1.0.6 M1）
      run: function (v) { return tank(v); }, fig: fig
    },
    {
      id: 'calcDuct', group: 'calc-hvac', icon: '≋', title: '風量、風速與風管斷面', desc: 'CMH、CMM、CFM 換算；斷面積、風速、等效圓管直徑', calc: true,
      fields: [
        { k: 'qu', t: 'seg', label: '風量單位', opts: AIR_IDS.map(function (k) { return [k, k === 'm3s' ? 'm³/s' : k.toUpperCase()]; }), def: 'cmh' },
        { k: 'q', t: 'num', label: '風量', unit: function (v) { return AIR[v.qu] ? AIR[v.qu].unit : ''; } },
        { k: 'shape', t: 'seg', label: '風管形狀', opts: [['rect', '矩形'], ['round', '圓形']], def: 'rect' },
        { k: 'mode', t: 'seg', label: '算法', opts: [['v', '已知尺寸算風速'], ['a', '指定風速算斷面']], def: 'v' },
        { k: 'd', t: 'num', label: '內徑', unit: 'mm', show: function (v) { return v.shape === 'round' && v.mode === 'v'; } },
        { k: 'a', t: 'num', label: '寬 a', unit: 'mm', show: function (v) { return v.shape === 'rect'; }, hint: '指定風速時為選填：填了才算出所需內高' },
        { k: 'b', t: 'num', label: '高 b', unit: 'mm', show: function (v) { return v.shape === 'rect' && v.mode === 'v'; } },
        { k: 'vt', t: 'num', label: '指定風速', unit: 'm/s', show: function (v) { return v.mode === 'a'; }, hint: '依設計圖說；法規未訂數值，本工具不給預設值' }
      ],
      run: function (v) { return duct(v); }, fig: fig
    }
  ];

  MODS.forEach(function (m) { C.MODULES.push(m); });
  // 小組順序：消防之前（照 §3：單位換算、土建數量、材料用量、電氣、給排水、空調、消防）
  var names = C.GROUPS.map(function (g) { return g[0]; }), gi = names.indexOf('calc-fire');
  if (gi < 0) gi = C.GROUPS.length;
  C.GROUPS.splice(gi, 0, ['calc-plumb', '給排水'], ['calc-hvac', '空調']);
  C.pipe = pipe; C.tank = tank; C.duct = duct;
  C.FLOW = { MAT: MAT, SIZES: SIZES, A1: A1, AIR: AIR, FT3: FT3, hw: hw, deq: deq, frac: frac, fstr: fstr, fcmp: fcmp, applyA1: applyA1, dnLabel: dnLabel };
  SC.calcFlow = true;
  if (typeof module !== 'undefined' && module.exports) module.exports = C;
})(typeof globalThis !== 'undefined' ? globalThis : this);
