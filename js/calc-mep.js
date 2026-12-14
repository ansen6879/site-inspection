/* 計算工具第 2 批（非判定，結果為「建議」或「計算結果」）：
 *   線徑建議（安培容量＋電壓降＋最小線徑＋過電流保護上限）附導線管口徑
 *   消防緊急供電配線耐燃／耐熱區分（消防標準第 236 條）
 *   消防水源容量與幫浦出水量（室內、室外消防栓，自動撒水）
 * 出處（2026-12-07 查核，全國法規資料庫條文與官方附件 PDF，見 docs/擴充規劃書_計算工具.md §15）：
 *   用電規則 = 用戶用電設備裝置規則（115.11.04 修正）
 *   消防標準 = 各類場所消防安全設備設置標準（113.04.24 修正）
 * 純函式，可在 Node 測試；模組併入 SC.calc.MODULES（須在 calc.js 之後、modules.js 之前載入）。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  if (!SC.calc && typeof require === 'function') require('./calc.js');
  if (!(SC.data && SC.data.MEP) && typeof require === 'function') require('./data-mep.js');
  var C = SC.calc, H = C.H, isNum = H.isNum, item = H.item, missing = H.missing;

  // ---------- 用電規則 第 25 條 表二五～二至表二五～五：導線安培容量（周溫 35℃，A）----------
  // 陣列欄位 = 同一導線管或電纜內之載流導線數「3 以下、4、5-6、7-9」；陣列較短 = 官方原表空白（不補值）
  // 數值由官方 PDF 抽出文字自動解析，並與另一份逐格轉錄比對一致（2026-12-07）
  var AMP = {
    m60: { // 表二五～二
      '1.6': [13, 12, 11, 9], '2.0': [18, 16, 14, 12], '2.6': [27, 25, 22, 19], '3.5': [19, 17, 15, 13], '5.5': [28, 25, 22, 20], '8': [36, 32, 29, 25], '14': [52, 47, 42, 36], '22': [65, 59, 52, 46], '30': [81, 73, 65, 57], '38': [94, 85, 75, 66], '50': [108, 97, 86, 76], '60': [125, 113, 100, 88], '80': [145, 131, 116, 102], '100': [173, 156, 138, 121], '125': [195, 176, 156, 137], '150': [220, 198, 176], '200': [251, 226, 201], '250': [292, 263], '325': [330, 297], '400': [373], '500': [409]
    },
    m75: { // 表二五～三
      '1.6': [19, 17, 15, 13], '2.0': [23, 21, 18, 16], '2.6': [33, 30, 26, 23], '3.5': [24, 22, 19, 17], '5.5': [34, 31, 27, 24], '8': [46, 41, 37, 32], '14': [63, 57, 50, 44], '22': [82, 74, 66, 57], '30': [101, 91, 81, 71], '38': [115, 104, 92, 81], '50': [134, 121, 107, 94], '60': [155, 140, 124, 109], '80': [182, 164, 146, 127], '100': [210, 189, 168, 147], '125': [239, 215, 191, 167], '150': [270, 243, 216], '200': [311, 280, 249], '250': [359, 323], '325': [409, 368], '400': [461], '500': [505]
    },
    m90: { // 表二五～四
      '1.6': [24, 21, 19, 17], '2.0': [28, 25, 22, 20], '2.6': [39, 35, 31, 27], '3.5': [30, 27, 24, 21], '5.5': [39, 35, 31, 27], '8': [51, 46, 41, 36], '14': [74, 67, 59, 52], '22': [93, 84, 74, 65], '30': [116, 104, 93, 81], '38': [130, 117, 104, 91], '50': [155, 140, 124, 109], '60': [176, 158, 141, 123], '80': [208, 187, 166, 146], '100': [241, 217, 193, 169], '125': [276, 248, 221, 193], '150': [308, 277, 246], '200': [358, 322, 286], '250': [412, 371], '325': [469, 422], '400': [530], '500': [579]
    },
    p60: { // 表二五～五
      '1.6': [13, 12, 10, 9], '2.0': [18, 16, 14, 12], '2.6': [24, 22, 19, 16], '3.5': [19, 16, 14, 12], '5.5': [25, 23, 20, 17], '8': [33, 30, 25, 20], '14': [50, 40, 35, 30], '22': [60, 55, 50, 40], '30': [75, 65, 55, 50], '38': [85, 75, 65, 55], '50': [100, 90, 80, 65], '60': [115, 105, 90, 75], '80': [140, 125, 105, 90], '100': [160, 150, 125, 105], '125': [185, 165, 140, 120], '150': [215, 190, 165], '200': [251, 225, 200], '250': [292, 263], '325': [330, 297], '400': [373], '500': [409]
    }
  };
  var AMP_TABLE = { m60: '表二五～二（金屬導線管、60℃）', m75: '表二五～三（金屬導線管、75℃）', m90: '表二五～四（金屬導線管、90℃）', p60: '表二五～五（PVC 管、60℃）' };
  var COLS = ['3 以下', '4', '5-6', '7-9'];
  // 表二五～六：10 條以上，以「3 以下」之數值乘修正係數
  // 表二五～六 4～9 條（90／80／70%）：附表二～五該欄有數值者免修正（註 2）；該欄空白之大線徑，本工具以「3 以下」值乘此係數（待查證）
  var F6S = [null, [0.9, '4'], [0.8, '5-6'], [0.7, '7-9']];
  var F6 = [[20, 0.50, '10-20'], [30, 0.45, '21-30'], [40, 0.40, '31-40'], [Infinity, 0.35, '41 以上']];
  // 表二五～七：周圍溫度非 35℃ 修正係數 [溫度上限, 60℃, 75℃, 90℃]；null = 原表空白（不適用）
  var F7 = [[10, 1.41, 1.27, 1.21, '10 以下'], [15, 1.34, 1.22, 1.17, '11-15'], [20, 1.26, 1.17, 1.13, '16-20'], [25, 1.18, 1.12, 1.09, '21-25'],
    [30, 1.10, 1.06, 1.04, '26-30'], [35, 1.00, 1.00, 1.00, '31-35'], [40, 0.89, 0.94, 0.95, '36-40'], [45, 0.77, 0.87, 0.90, '41-45'],
    [50, 0.63, 0.79, 0.85, '46-50'], [55, 0.45, 0.71, 0.80, '51-55'], [60, null, 0.61, 0.74, '56-60'], [65, null, 0.50, 0.67, '61-65'],
    [70, null, 0.35, 0.60, '66-70'], [75, null, null, 0.52, '71-75'], [80, null, null, 0.43, '76-80'], [85, null, null, 0.30, '81-85']];
  // 候選線徑（依導體截面積由小到大；1.6 mm 低於第 19 條最小線徑不列）。單線截面積 = π d² / 4
  var WIRE_IDS = ['2.0', '3.5', '2.6', '5.5', '8', '14', '22', '30', '38', '50', '60', '80', '100', '125', '150', '200', '250', '325', '400', '500'];
  function wireArea(id) { return id === '2.0' || id === '2.6' ? Math.PI * Math.pow(parseFloat(id), 2) / 4 : parseFloat(id); }
  // fk：待輸入項目對應的欄位（項目名稱與欄位不同時），畫面據此展開收合的「進階設定」
  function fk(x, k) { if (k) x.fk = k; return x; }
  function wireLabel(id) { return id === '2.0' || id === '2.6' ? id + ' mm' : id + ' mm²'; }
  // 第 79 條：下列線徑之過電流保護裝置額定上限
  var OCP_CAP = { '2.0': 15, '3.5': 20, '5.5': 30 };
  // 電壓降估算：國際退火銅標準電阻率 1/58 Ω·mm²/m（20℃），溫度係數 0.00393/℃，以絕緣物最高容許溫度計（偏保守）；不計電抗
  var RHO20 = 1 / 58, ALPHA = 0.00393;
  var PIPE_LABEL = { thick: '厚金屬導線管', thin: '薄金屬導線管', pvc: '非金屬導線管（PVC）' };

  function colOf(n) { return n <= 3 ? 0 : n === 4 ? 1 : n <= 6 ? 2 : n <= 9 ? 3 : 0; }
  function f6Of(n) { if (n < 10) return null; for (var k = 0; k < F6.length; k++) if (n <= F6[k][0]) return F6[k]; return null; }
  function f7Of(ta, ins) {
    var t = Math.ceil(ta), c = ins === '60' ? 1 : ins === '75' ? 2 : 3;
    for (var k = 0; k < F7.length; k++) if (t <= F7[k][0]) return F7[k][c] === null ? null : { f: F7[k][c], range: F7[k][4] };
    return null;
  }

  // 第 40 條表四○（PVC 導線、金屬導線管、分路額定 50 A 以下）：分路導線最小線徑 [分路額定上限, 可用單線, 絞線最小截面積 mm²]
  var T40 = [[15, true, 3.5], [20, false, 5.5], [30, false, 8], [40, false, 14], [50, false, 14]];
  function t40Of(brk) { for (var k = 0; k < T40.length; k++) if (brk <= T40[k][0]) return T40[k]; return null; }
  function isSingle(id) { return id === '2.0' || id === '2.6'; }

  // i: { phase:'1'|'3', v（600 V 以下）, amp（負載電流 A）, load:'normal'|'cont'|'mix'|'motor', ampc（混合時其中連續負載電流）,
  //      circ:'feeder'|'branch', brk（過電流保護額定 A，選填）, ins:'60'|'75'|'90', term:'60'|'75'|'90'（端子溫度額定）,
  //      pipe:'thick'|'thin'|'pvc', n（同管載流導線數）, ta（周溫 ℃）, len（單程長度 m，選填）, vd（允許電壓降 %，3 以下）, cnt（管內導線總數，選填）}
  function wire(i) {
    if (i.phase !== '1' && i.phase !== '3') return H.result([missing('phase', '相數', '請選擇單相或三相')]);
    if (!(isNum(i.v) && i.v >= 1 && i.v <= 600)) return H.result([missing('v', '電壓', '請輸入低壓電壓（600 V 以下）；高壓不適用本工具')]);
    if (!H.okPos(i.amp)) return H.result([missing('amp', '負載電流', '請輸入負載電流（A，正數）')]);
    if (['normal', 'cont', 'mix', 'motor'].indexOf(i.load) < 0) return H.result([missing('load', '負載類型', '請選擇負載類型')]);
    if (i.load === 'mix' && !(isNum(i.ampc) && i.ampc >= 0 && i.ampc <= i.amp)) return H.result([missing('ampc', '連續負載電流', '請輸入其中連續負載電流（0 以上，不大於負載電流）')]);
    if (i.circ !== 'feeder' && i.circ !== 'branch') return H.result([missing('circ', '回路', '請選擇幹線或分路')]);
    if (['60', '75', '90'].indexOf(i.ins) < 0) return H.result([missing('ins', '絕緣種類', '請選擇導線絕緣種類')]);
    if (['60', '75', '90'].indexOf(i.term) < 0) return H.result([missing('term', '端子溫度額定', '請選擇端子溫度額定')]);
    if (!PIPE_LABEL[i.pipe]) return H.result([missing('pipe', '配管', '請選擇導線管種類')]);
    // 第 23 條第 4 款：溫度額定取接線端子、導線等之最低者
    var T = String(Math.min(parseFloat(i.ins), parseFloat(i.term)));
    if (i.pipe === 'pvc' && T !== '60') return H.result([fk(missing('pipe', '配管', '用電規則表二五～五（PVC 管）只列 60℃；以 ' + T + '℃ 計之導線穿 PVC 管規則未列安培容量，請依設計'), ['ins', 'term'])]);
    if (!(isNum(i.n) && i.n >= 1 && i.n <= 1000 && Math.floor(i.n) === i.n)) return H.result([missing('n', '載流導線數', '請輸入同一導線管內載流導線數（正整數）')]);
    if (i.n < (i.phase === '1' ? 2 : 3)) return H.result([missing('n', '載流導線數', (i.phase === '1' ? '單相二線' : '三相三線') + '至少 ' + (i.phase === '1' ? 2 : 3) + ' 條載流導線')]);
    if (!(isNum(i.ta) && i.ta >= -50 && i.ta <= 200)) return H.result([missing('ta', '周圍溫度', '請輸入周圍溫度（℃）')]);
    var f7 = f7Of(i.ta, T);
    if (!f7) return H.result([missing('ta', '周圍溫度', '周圍溫度 ' + i.ta + '℃ 超出表二五～七所列範圍（' + T + '℃），請依設計')]);
    var hasBrk = isNum(i.brk);
    if (hasBrk && !H.okPos(i.brk)) return H.result([missing('brk', '過電流保護額定', '請輸入過電流保護額定（A，正數），或留空')]);
    var hasLen = isNum(i.len);
    if (hasLen && !(i.len > 0 && H.ok(i.len))) return H.result([missing('len', '長度', '請輸入單程長度（m）' + H.RANGE)]);
    if (hasLen && !(isNum(i.vd) && i.vd > 0 && i.vd <= 3)) return H.result([missing('vd', '允許電壓降', '請輸入允許電壓降（%，大於 0、不超過 3；第 7 條幹線、分路各 3%）')]);
    var cntOk = isNum(i.cnt) && i.cnt >= i.n && i.cnt <= 1000 && Math.floor(i.cnt) === i.cnt;
    if (isNum(i.cnt) && !cntOk) return H.result([missing('cnt', '管內導線總數', '管內導線總數須為整數，且不少於載流導線數')]);

    var key = i.pipe === 'pvc' ? 'p60' : 'm' + T, tbl = AMP[key];
    var motor = i.load === 'motor';
    var need = i.load === 'normal' ? i.amp : i.load === 'mix' ? (i.amp - i.ampc) + 1.25 * i.ampc : 1.25 * i.amp;
    var needTxt = i.load === 'normal' ? '負載電流 ' + i.amp + ' A'
      : i.load === 'mix' ? '非連續 ' + H.num(i.amp - i.ampc) + ' A ＋ 連續 ' + i.ampc + ' A × 1.25（第 39 條、第 50 條）'
      : '負載電流 ' + i.amp + ' A × 1.25（' + (motor ? (i.circ === 'feeder' ? '單一電動機額定電流；幹線適用條文待查證' : '第 19 條第 2 款，單一電動機額定電流') : '第 39 條、第 50 條連續負載') + '）';
    if (hasBrk && !motor && i.brk < need - 1e-9) return H.result([missing('brk', '過電流保護額定', '保護額定 ' + i.brk + ' A 小於所需容量 ' + H.num(need) + ' A（' + needTxt + '），請加大保護額定')]);
    // 所需導線安培容量：不小於所需容量；有填保護額定時，導線安培容量不得小於保護額定（第 79 條；電動機例外見同條第 1 項第 3 款）
    var reqA = hasBrk && !motor ? Math.max(need, i.brk) : need;
    var pvcIns = i.ins !== '90'; // 表二五～一：60℃ PVC、75℃ 耐熱 PVC 皆為 PVC 絕緣；表四○ 附註適用 PVC 導線
    var t40 = i.circ === 'branch' && i.pipe !== 'pvc' && pvcIns && hasBrk && !motor && i.brk <= 50 ? t40Of(i.brk) : null;
    var t40Odd = t40 && t40[0] !== i.brk;
    var col = colOf(i.n), f6 = f6Of(i.n), three = i.phase === '3';
    var tc = parseFloat(i.ins), rho = RHO20 * (1 + ALPHA * (tc - 20)), kv = three ? Math.sqrt(3) : 2;
    var rows = WIRE_IDS.map(function (id) {
      var base = tbl[id][col], fb = null;
      if (!isNum(base) && col > 0 && isNum(tbl[id][0])) { fb = F6S[col]; base = tbl[id][0]; }
      if (!isNum(base)) return null; // 原表空白：此導線數不適用
      var cap = base * f7.f * (f6 ? f6[1] : 1) * (fb ? fb[0] : 1);
      var drop = hasLen ? kv * i.amp * (rho / wireArea(id)) * i.len / i.v * 100 : NaN;
      // 第 79 條：2.0 mm、3.5 mm²、5.5 mm² 之保護額定上限（本工具採用之保守條件：上限低於保護額定或所需容量者不採用）
      var lim = OCP_CAP[id], capOk = lim === undefined || motor || lim >= (hasBrk ? i.brk : need) - 1e-9;
      var ok40 = !t40 || (isSingle(id) ? t40[1] : parseFloat(id) >= t40[2]);
      return { id: id, base: base, fb: fb, cap: cap, drop: drop, ampOk: cap >= reqA - 1e-9 && capOk && ok40, vdOk: !hasLen || drop <= i.vd + 1e-9 };
    }).filter(Boolean);
    var byAmp = rows.filter(function (x) { return x.ampOk; })[0], byVd = rows.filter(function (x) { return x.vdOk; })[0];
    var pick = rows.filter(function (x) { return x.ampOk && x.vdOk; })[0];
    var colTxt = f6 ? '「3 以下」欄 × 表二五～六（' + f6[2] + ' 條：' + f6[1] + '）' : '「' + COLS[col] + '」欄';
    var items = [item('need', '所需安培容量', need, 'A', needTxt, '用電規則第 25 條')];
    if (!pick) {
      var brkBig = !byAmp && hasBrk && !motor && i.brk > need + 1e-9 && rows.some(function (x) { return x.cap >= need - 1e-9; });
      items.push(fk(missing('wire', '建議線徑', brkBig ? '保護額定 ' + i.brk + ' A 超過表列線徑之安培容量（第 79 條導線不得小於保護額定），請確認保護額定' : '表列最大線徑仍不足（' + (byAmp ? '電壓降' : '安培容量') + '），請採並聯導線、縮短線路或依設計'), brkBig ? 'brk' : byAmp && hasLen ? ['len', 'vd'] : null));
      return finish(items, i, null);
    }
    var ctrl = byAmp && pick.id === byAmp.id ? (hasLen && byVd && pick.id === byVd.id ? '安培容量與電壓降' : '安培容量') : '電壓降';
    var why = ['安培容量不小於 ' + H.num(reqA) + ' A' + (reqA > need + 1e-9 ? '（＝保護額定，第 79 條）' : '')];
    if (hasLen) why.push('電壓降不超過 ' + i.vd + '%');
    why.push('不小於第 19 條最小線徑（單線 2.0 mm、絞線 3.5 mm²）');
    if (!motor) why.push('第 79 條 2.0 mm／3.5 mm²／5.5 mm² 保護上限 15／20／30 A 不低於' + (hasBrk ? '保護額定' : '所需容量') + '（本工具採用之保守條件）');
    if (t40) why.push('表四○ 分路額定 ' + (t40Odd ? i.brk + ' A 為表四○ 未列額定，暫以 ' + t40[0] + ' A 列保守估算（實際額定及適用條件待核）' : i.brk + ' A') + '：' + (t40[1] ? '單線 2.0 mm 或絞線 ' : '絞線 ') + t40[2] + ' mm² 以上');
    items.push({ key: 'wire', label: '建議線徑', status: 'calc', text: wireLabel(pick.id), unit: '', measured: wireArea(pick.id), op: '', tolNote: '',
      note: '取同時符合下列條件之最小線徑（由「' + ctrl + '」控制）：' + why.join('；'),
      basis: '用電規則第 19、25、79 條' + (hasLen ? '、第 7 條' : '') + (t40 ? '、第 40 條表四○' : '') });
    if (pick.fb) colTxt = '「3 以下」欄 × 表二五～六（' + pick.fb[1] + ' 條：' + pick.fb[0] + '；附表此欄空白，本工具採用，待查證）';
    items.push(item('cap', '該線徑安培容量', pick.cap, 'A', AMP_TABLE[key] + ' ' + wireLabel(pick.id) + ' ' + colTxt + ' ' + pick.base + ' A × 周溫 ' + f7.range + '℃ 係數 ' + f7.f + '（表二五～七，' + T + '℃' + (T !== i.ins ? '：導線 ' + i.ins + '℃、端子 ' + i.term + '℃ 取低者，第 23 條第 4 款' : '') + '）', '用電規則第 23、25 條'));
    if (hasLen) items.push(item('drop', '電壓降（估算）', pick.drop, '%', (three ? '√3' : '2') + ' × I × R × L ÷ V；銅導體電阻率 1/58 Ω·mm²/m（20℃）修正至 ' + tc + '℃、不計電抗；本段允許 ' + i.vd + '%；幹線與分路合計 5% 須另行核算' + (wireArea(pick.id) >= 50 ? '。50 mm² 以上電抗影響顯著，本估算偏低，請依設計核算' : ''), '用電規則第 7 條'));
    var lim = OCP_CAP[pick.id], up = lim !== undefined && lim < pick.cap ? lim : pick.cap;
    if (hasBrk && motor) items.push({ key: 'ocp', label: '過電流保護額定（輸入值，未核對）', status: 'info', unit: '', basis: '', op: '', tolNote: '',
      note: '輸入 ' + i.brk + ' A。電動機分路之過載及短路保護額定須依用電規則電動機相關規定（保護裝置種類、滿載電流）另行核算，本工具不核對；電動機保護額定得大於導線安培容量（第 79 條第 1 項第 3 款）' });
    else if (hasBrk) items.push(item('ocp', '過電流保護額定', i.brk, 'A', '不小於所需容量 ' + H.num(need) + ' A，且不大於導線安培容量' + (lim !== undefined ? '與 ' + wireLabel(pick.id) + ' 之 ' + lim + ' A' : '') + '（上限 ' + H.num(up) + ' A）', '用電規則第 39、50、79 條'));
    else if (motor) items.push({ key: 'ocp', label: '過電流保護', status: 'info', unit: '', basis: '', op: '', tolNote: '',
      note: '導線安培容量 ' + H.num(pick.cap) + ' A。電動機分路之過載及短路保護依用電規則電動機相關規定另行核算，保護額定得大於導線安培容量（第 79 條第 1 項第 3 款）；電動機驅動之消防幫浦等特例見第 79 條（待查證）' });
    else items.push(item('ocp', '過電流保護額定上限', up, 'A', '不大於導線安培容量' + (lim !== undefined ? '，且 ' + wireLabel(pick.id) + ' 不大於 ' + lim + ' A' : '') + '；實際額定須不小於所需容量 ' + H.num(need) + ' A，無標準額定可配合時加大線徑，或依第 79 條第 2 款' + (motor ? '；電動機保護額定得大於導線安培容量（第 79 條第 1 項第 3 款）' : ''), '用電規則第 79 條'));
    return finish(items, i, pick, cntOk, t40);
  }

  function finish(items, i, pick, cntOk, t40) {
    var notes = [];
    if (pick && cntOk) {
      var Mp = SC.data.MEP, CO = Mp.CONDUITS[i.pipe], w = Mp.WIRES.filter(function (x) { return x.id === pick.id; })[0];
      var colm = CO.minSize[i.cnt], size = colm && w ? colm[w.row] : undefined;
      if (isNum(size)) items.push({ key: 'pipe', label: '建議管徑', status: 'calc', text: size + ' mm（' + CO.label + '）', unit: '', measured: size, op: '', tolNote: '',
        note: '線徑相同 ' + wireLabel(pick.id) + ' × ' + i.cnt + ' 條之最小管徑（接地線線徑較小時可另依導線管佔積率模組檢核）', basis: '用電規則' + CO.art + ' ' + CO.tMin });
      else notes.push('管內 ' + i.cnt + ' 條 ' + wireLabel(pick.id) + '：' + CO.tMin + ' 未列此導線數或線徑，請用「導線管佔積率」模組依截面積檢核');
    } else if (pick) notes.push('填「管內導線總數」可一併建議導線管口徑');
    if (pick && i.circ === 'branch' && i.pipe !== 'pvc' && !t40) {
      if (i.ins === '90') notes.push('第 40 條表四○ 適用 PVC 導線，本例為 XLPE，依第 25 條選用');
      else if (i.load === 'motor') notes.push('電動機分路之導線依第 19 條及電動機相關規定，未套表四○（待查證）');
      else if (!isNum(i.brk)) {
        // 未填額定：上列僅為安培容量試算，降為說明（不得當成建議值分享），另以不小於所需容量之最小標準額定提示表四○ 最小線徑
        var needV = items[0].measured, std = [15, 20, 30, 40, 50].filter(function (x) { return x >= needV - 1e-9; })[0], r40 = std ? t40Of(std) : null;
        items.forEach(function (x, k) {
          if (x.status !== 'calc' || x.key === 'need') return;
          items[k] = { key: x.key, label: '試算：' + x.label, status: 'info', unit: '', basis: x.basis, op: '', tolNote: '',
            note: '試算值 ' + SC.calc.show(x) + '（未填保護額定，未依表四○ 檢核）；' + (x.note || '') };
        });
        items.push(fk(missing('t40', '分路最小線徑（表四○）', '分路採金屬導線管、PVC 導線：請填「過電流保護額定」，依第 40 條表四○ 檢核分路導線最小線徑' +
          (r40 ? '。參考：保護額定若採 ' + std + ' A（不小於所需容量之最小標準額定），表四○ 最小為' + (r40[1] ? '單線 2.0 mm 或絞線 ' : '絞線 ') + r40[2] + ' mm²' : '')), 'brk'));
      }
      else notes.push('分路額定大於 50 A，依第 25 條選用（第 40 條）');
    }
    items.push({ key: 'note', label: '說明', status: 'info', unit: '', basis: '', op: '', tolNote: '',
      note: (notes.length ? notes.join('；') + '。' : '') + '建議值依用電規則表列安培容量與估算電壓降選出，實際線徑以設計圖說為準；載流導線不包括被接地導線、設備接地導線、控制線及信號線，但單相三線式或三相四線式之被接地導線有諧波電流者應計入（第 25 條第 6 款）。' });
    var main = items.filter(function (x) { return x.status !== 'info'; });
    var ok = main.length && main.every(function (x) { return x.status === 'calc'; });
    var pp = items.filter(function (x) { return x.key === 'pipe'; })[0];
    return { items: items, overall: ok ? 'calc' : 'na', derived: {}, fig: { kind: 'wire', pick: pick ? wireLabel(pick.id) : '', pipe: pp ? pp.text : '', pipeNote: !pick ? '' : cntOk ? (pp ? '' : '管徑：附表未列，請用導線管佔積率模組') : '（填管內導線總數可建議管徑）' } };
  }

  // ---------- 消防標準 第 236 條：緊急供電系統配線之耐燃／耐熱保護區分（附檔圖逐段轉為文字，2026-12-07 人工對照原圖）----------
  // [起點, 終點, 保護類別, 附註]；保護類別：F 耐燃、T 耐熱、G 一般配線、X 同軸電纜、P 配管
  var PROT = { F: '耐燃保護', T: '耐熱保護', G: '一般配線', X: '同軸電纜', P: '配管（非配線）' };
  var FW = [
    { id: 'hydrant', label: '室內（外）消防栓設備及射水設備', seg: [['緊急電源', '控制盤或受信總機', 'F'], ['控制盤或受信總機', '電動機', 'F'], ['控制盤或受信總機', '啟動表示燈', 'T'], ['控制盤或受信總機', '啟動裝置', 'T'], ['幫浦', '消防栓箱', 'P']] },
    { id: 'sprinkler', label: '自動撒水、水霧、泡沫滅火設備及冷卻撒水設備', seg: [['緊急電源', '控制盤或受信總機', 'F'], ['控制盤或受信總機', '電動機', 'F'], ['控制盤或受信總機', '補助撒水栓啟動表示燈', 'T'], ['控制盤或受信總機', '遠隔啟動裝置', 'T'], ['控制盤或受信總機', '警報裝置', 'T'], ['控制盤或受信總機', '壓力檢知裝置、流水檢知裝置', 'T'], ['幫浦', '壓力檢知裝置、流水檢知裝置', 'P']] },
    { id: 'gas', label: '二氧化碳、惰性氣體、鹵化烴及乾粉滅火設備', seg: [['緊急電源', '控制盤', 'F'], ['緊急電源', '排放裝置', 'F'], ['控制盤', '音響警報裝置', 'T'], ['控制盤', '放射表示燈', 'T'], ['控制盤', '電磁閥', 'T'], ['控制盤', '自動關閉裝置', 'T'], ['控制盤', '啟動裝置', 'T'], ['控制盤', '排放裝置', 'T'], ['控制盤', '探測器', 'G'], ['啟動用氣體容器', '儲存容器', 'P']] },
    { id: 'fa', label: '火警自動警報設備', seg: [['緊急電源', '受信總機', 'F'], ['受信總機', '火警警鈴', 'T'], ['受信總機', '標示燈', 'G', '註一'], ['受信總機', '火警發信機', 'G', '註一'], ['受信總機', '探測器', 'G'], ['受信總機', '定址式探測器', 'T'], ['受信總機', '定址式火警發信機', 'T'], ['受信總機', '中繼器（緊急電源回路）', 'F', '註二'], ['受信總機', '中繼器（控制回路）', 'T', '註三'], ['中繼器', '探測器', 'G'], ['中繼器', '定址式探測器', 'T'], ['受信總機', '消防安全設備操作回路', 'T']], notes: ['一', '二', '三'] },
    { id: 'gasleak', label: '瓦斯漏氣火警自動警報設備', seg: [['緊急電源', '擴音機、操作裝置', 'F'], ['遠隔操作裝置', '擴音機、操作裝置', 'T'], ['擴音機、操作裝置', '揚聲器', 'T'], ['緊急電源', '受信總機', 'F'], ['受信總機', '檢知器', 'F'], ['檢知器', '檢知區域警報裝置', 'G'], ['檢知器', '瓦斯漏氣表示燈', 'G'], ['受信總機', '中繼器（緊急電源回路）', 'F', '註二'], ['受信總機', '中繼器（控制回路）', 'T', '註三'], ['中繼器', '檢知器', 'F']], notes: ['二', '三'] },
    { id: 'n119', label: '一一九火災通報裝置', seg: [['受信總機', '一一九火災通報裝置', 'T'], ['一一九火災通報裝置', '遠端啟動裝置', 'T']] },
    { id: 'pa', label: '緊急廣播設備', seg: [['緊急電源', '擴音機', 'F'], ['擴音機', '揚聲器', 'T'], ['擴音機', '操作裝置（含遠隔操作裝置）或啟動裝置', 'T'], ['操作裝置或啟動裝置', '表示燈', 'T']] },
    { id: 'sign', label: '標示設備（出口標示燈、避難方向指示燈）', seg: [['緊急電源', '避難方向指示燈', 'F', '註四'], ['緊急電源', '出口標示燈', 'F', '註四']], notes: ['四'] },
    { id: 'elight', label: '緊急照明設備', seg: [['緊急電源', '緊急照明燈', 'F', '註五']], notes: ['五'] },
    { id: 'standpipe', label: '連結送水管及消防專用蓄水池', seg: [['緊急電源', '控制盤或受信總機', 'F'], ['控制盤或受信總機', '電動機', 'F'], ['控制盤或受信總機', '啟動裝置', 'T'], ['控制盤或受信總機', '啟動表示燈', 'T'], ['幫浦', '出水口或採水口', 'P']] },
    { id: 'smoke', label: '排煙設備', seg: [['緊急電源', '控制盤或受信總機', 'F'], ['緊急電源', '排煙口', 'F', '註六', 'cond'], ['控制盤或受信總機', '排煙口', 'T'], ['控制盤或受信總機', '電動機（排煙機）', 'F'], ['控制盤或受信總機', '探測器', 'G'], ['控制盤或受信總機', '手動開關裝置或遠隔操作開關裝置', 'T']], notes: ['六'] },
    { id: 'outlet', label: '緊急電源插座', seg: [['緊急電源', '緊急電源插座', 'F'], ['緊急電源插座', '表示燈', 'T']] },
    { id: 'radio', label: '無線電通信輔助設備', seg: [['緊急電源', '增幅器', 'F'], ['增幅器', '分配器等', 'X'], ['增幅器', '洩波同軸電纜', 'X'], ['分配器等', '天線', 'X'], ['分配器等', '無線電接頭', 'X'], ['分配器等', '洩波同軸電纜', 'X']] }
  ];
  var FW_NOTES = {
    '一': '註一：火警發信機兼作其他消防安全設備之啟動裝置者：標示燈回路應採耐熱保護。',
    '二': '註二：中繼器（亦稱模組）之緊急電源回路：中繼器內置蓄電池者，得採一般配線。',
    '三': '註三：中繼器之控制回路：得採耐熱保護。',
    '四': '註四：標示設備內置蓄電池者：得採一般配線。',
    '五': '註五：天花板及底板使用不燃材料者：得採耐熱保護；緊急照明燈內置蓄電池者：得採一般配線。',
    '六': '註六：開啟後需外加緊急電源保持開啟狀態者：緊急電源回路應採耐燃保護。'
  };
  var FW_METHOD = '第 235 條：專用回路、開關標示設備別；緊急用電源回路及操作回路用 600 V 耐熱絕緣電線或同等以上。耐燃保護＝電線裝於金屬導線管槽內並埋設於防火構造物之混凝土內、混凝土保護厚度 20 mm 以上（不燃材料建造且符合防火區劃規定之管道間得免埋設），或 MI 電纜、耐燃電纜按電纜裝設法直接敷設，或其他經中央主管機關指定之耐燃保護裝置。耐熱保護＝電線於金屬導線管槽內裝置，或 MI 電纜、耐燃電纜、耐熱電線電纜按電纜裝設法直接敷設，或其他經中央主管機關指定之耐熱保護裝置。';
  var FW_EXPLAIN = '第 236 條說明一：經受信總機或控制盤供應緊急電源之裝置應採耐燃保護，其控制回路得採耐熱保護。說明二：防災監控系統綜合操作裝置與消防安全設備間配線應採耐熱保護，與緊急電源間應採耐燃保護；受信總機、擴音機、操作裝置等設於防災中心時，其間配線得採一般配線。';

  function fireWiring(i) {
    var d = FW.filter(function (x) { return x.id === i.dev; })[0];
    if (!d) return H.result([missing('dev', '設備種類', '請選擇消防設備種類')]);
    var items = d.seg.map(function (s, k) {
      var nk = s[3] ? s[3].slice(1) : '';
      return { key: 's' + k, label: s[0] + ' → ' + s[1], status: 'calc', text: PROT[s[2]] + (s[3] ? '（' + s[3] + '）' : ''), measured: k, unit: '', op: '', tolNote: '',
        cond: s[4] === 'cond', note: (s[4] === 'cond' ? '條件式線段：' : '') + (nk ? FW_NOTES[nk] : ''), basis: '消防標準第 236 條' };
    });
    (d.notes || []).forEach(function (n) { items.push({ key: 'n' + n, label: '附註', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: FW_NOTES[n] }); });
    items.push({ key: 'method', label: '保護方法', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: FW_METHOD });
    items.push({ key: 'explain', label: '說明', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: FW_EXPLAIN + '區分由附檔圖逐段轉成文字，有疑義以消防標準第 236 條附檔原圖為準。各段線徑另用「線徑與管徑建議」依電流計算。' });
    return { items: items, overall: 'calc', derived: {}, fig: { kind: 'fw', dev: d, items: items } };
  }

  // ---------- 消防水源與幫浦出水量 ----------
  // 第 57 條表：密閉式撒水頭之水源容量撒水頭數 [快速反應型, 一般反應型]
  var SP_PLACE = [
    ['hi11', '十一樓以上建築物、地下建築物', 12, 15],
    ['low4', '十樓以下：供第十二條第一款第四目使用（含複合用途建築物中供該目使用者）', 12, 15],
    ['lowB', '十樓以下：地下層', 12, 15],
    ['lowO', '十樓以下：其他', 8, 10],
    ['garage', '汽車修理廠、室內停車空間及昇降機械式停車場', 15, 15],
    ['rackF', '高架儲存倉庫：儲存棉花、塑膠、木製品、紡織品等易燃物品', 24, 30],
    ['rackO', '高架儲存倉庫：儲存其他物品', 16, 20]
  ];
  // i: { kind:'h1'|'h2'|'out'|'sp', n（栓數）, place, head:'quick'|'normal'|'side'|'small', hi:'no'|'yes'（十一層以上）, dry:'no'|'yes', actual（實設撒水頭數，選填）}
  function fireWater(i) {
    var items = [], fig = { kind: 'water' };
    function m3(lpm, min) { return lpm * min / 1000; }
    if (i.kind === 'h1' || i.kind === 'h2') {
      if (!(isNum(i.n) && i.n >= 1 && i.n <= 1000 && Math.floor(i.n) === i.n)) return H.result([missing('n', '消防栓數', '請輸入裝置消防栓最多樓層之消防栓數（正整數）')]);
      if (isNum(i.nt) && !(i.nt >= i.n && i.nt <= 100000 && Math.floor(i.nt) === i.nt)) return H.result([missing('nt', '幫浦供應總支數', '請輸入正整數（不少於最多樓層支數），或留空')]);
      var one = i.kind === 'h1', q = one ? 130 : 80, qp = one ? 150 : 90, u = Math.min(i.n, 2), nt = isNum(i.nt) ? i.nt : i.n, up = Math.min(nt, 2);
      items.push(item('use', '水源計算支數', u, '支', '最多樓層 ' + i.n + ' 支' + (i.n > 2 ? '，超過 2 支以 2 支計' : ''), '消防標準第 36 條'));
      items.push(item('src1', '水源容量（依放水量）', m3(u * q, 20), 'm³', u + ' 支 × ' + q + ' L/min（第 34 條' + (one ? '第一種' : '第二種') + '放水量）× 20 分鐘', '消防標準第 34、36 條'));
      items.push(item('src2', '水源容量（依幫浦出水量）', m3(u * qp, 20), 'm³', u + ' 支 × ' + qp + ' L/min（第 37 條幫浦出水量）× 20 分鐘', '消防標準第 36、37 條'));
      if (!isNum(i.nt) && i.n < 2) items.push(missing('pump', '幫浦出水量', '幫浦出水量依幫浦供應之全部消防栓支數計（第 37 條），最多樓層只有 1 支時請填「幫浦供應之消防栓總支數」'));
      else items.push(item('pump', '幫浦出水量', up * qp, 'L/min', '幫浦供應全部消防栓 ' + (isNum(i.nt) ? nt + ' 支' : '2 支以上（最多樓層已有 ' + i.n + ' 支）') + (nt > 2 ? '，超過 2 支以 2 支計' : '') + ' × ' + qp + ' L/min', '消防標準第 37 條第 1 項第 3 款'));
      items.push(info('第 36 條只規定「繼續放水二十分鐘之水量」，未明寫採放水量或幫浦出水量，兩種都列出，以設計者或消防機關認定為準；依幫浦出水量之水源以最多樓層支數計。放水壓力每平方公分 1.7 公斤或 0.17 MPa 以上（第 34 條），超過每平方公分 7 公斤（約 0.69 MPa）應減壓（第 37 條）；與普通用水合併時應確保有效水量（第 36 條第 2 項）。'));
      fig.main = items[1]; fig.alt = items[2];
    } else if (i.kind === 'out') {
      if (!(isNum(i.n) && i.n >= 1 && i.n <= 1000 && Math.floor(i.n) === i.n)) return H.result([missing('n', '室外消防栓數', '請輸入室外消防栓數（正整數）')]);
      var uo = Math.min(i.n, 2);
      items.push(item('src1', '水源容量（依出水量）', m3(2 * 350, 30), 'm³', '2 具 × 350 L/min（第 40 條出水量）× 30 分鐘', '消防標準第 40、41 條'));
      items.push(item('src2', '水源容量（依幫浦出水量）', m3(2 * 400, 30), 'm³', '2 具 × 400 L/min（第 42 條幫浦出水量）× 30 分鐘', '消防標準第 41、42 條'));
      items.push(item('pump', '幫浦出水量', uo * 400, 'L/min', uo + ' 支 × 400 L/min' + (i.n > 2 ? '（超過 2 支以 2 支計）' : ''), '消防標準第 42 條第 1 項第 3 款'));
      items.push(info('第 41 條水源以「二具室外消防栓同時放水三十分鐘」計' + (i.n < 2 ? '（本案僅設 1 具，水源仍依條文以二具列出，請洽設計者或消防機關）' : '') + '；未明寫採出水量或幫浦出水量，兩種都列出。出水壓力每平方公分 2.5 公斤或 0.25 MPa 以上（第 40 條），超過每平方公分 6 公斤或 0.6 MPa 應減壓（第 42 條）。'));
      fig.main = items[0]; fig.alt = items[1];
    } else if (i.kind === 'sp') {
      var head = i.head, base, q1, qp1, why;
      if (head === 'side' || head === 'small') {
        if (i.hi !== 'no' && i.hi !== 'yes') return H.result([missing('hi', '樓層', '請選擇樓層')]);
        base = i.hi === 'yes' ? 12 : 8; why = '第 57 條第 1 項第 3 款：側壁型或小區劃型，' + (i.hi === 'yes' ? '十一層以上 12 個' : '十層以下 8 個');
        q1 = head === 'small' ? 50 : 80; qp1 = head === 'small' ? 60 : 90;
      } else if (head === 'quick' || head === 'normal') {
        var p = SP_PLACE.filter(function (x) { return x[0] === i.place; })[0];
        if (!p) return H.result([missing('place', '場所', '請選擇場所')]);
        base = head === 'quick' ? p[2] : p[3]; why = '第 57 條第 1 項第 1 款表：' + p[1] + '，' + (head === 'quick' ? '快速反應型' : '一般反應型') + ' ' + base + ' 個';
        var rack = p[0] === 'rackF' || p[0] === 'rackO';
        q1 = rack ? 114 : 80; qp1 = rack ? 130 : 90;
      } else return H.result([missing('head', '撒水頭種類', '請選擇撒水頭種類')]);
      if (i.dry !== 'no' && i.dry !== 'yes') return H.result([missing('dry', '流水檢知裝置', '請選擇是否為乾式或預動式')]);
      var need = i.dry === 'yes' ? Math.ceil(base * 1.5) : base;
      if (i.dry === 'yes') why += '；乾式或預動式追加 50% → ' + base + ' × 1.5' + (base * 1.5 !== need ? ' 進位為 ' : ' = ') + need + ' 個（本工具採用：先追加、非整數進位，再與實設比較；待查證）';
      var closed = head === 'quick' || head === 'normal';
      if (closed && isNum(i.actual) && !(i.actual >= 1 && i.actual <= 100000 && Math.floor(i.actual) === i.actual)) return H.result([missing('actual', '實設撒水頭數', '請輸入正整數，或留空')]);
      var N = need;
      // 第 57 條第 1 款但書（實設較少依實設），只適用密閉式一般反應型、快速反應型
      if (closed && isNum(i.actual) && i.actual < need) { N = i.actual; why += '；實設 ' + i.actual + ' 個較少，依實設計算'; }
      if (closed && i.dry === 'yes' && isNum(i.actual) && i.actual < base) why += '（另一讀法「先取實設較少者再追加 50%」為 ' + Math.ceil(i.actual * 1.5) + ' 個，供比較）';
      items.push(item('heads', '計算撒水頭數', N, '個', why, '消防標準第 57 條'));
      items.push(item('src1', '水源容量（依放水量）', m3(N * q1, 20), 'm³', N + ' 個 × ' + q1 + ' L/min（第 50 條放水量）× 20 分鐘', '消防標準第 50、57 條'));
      items.push(item('src2', '水源容量（依幫浦出水量）', m3(N * qp1, 20), 'm³', N + ' 個 × ' + qp1 + ' L/min（第 58 條幫浦出水量）× 20 分鐘', '消防標準第 57、58 條'));
      items.push(item('pump', '幫浦出水量', N * qp1, 'L/min', N + ' 個 × ' + qp1 + ' L/min', '消防標準第 58 條第 1 項第 3 款'));
      items.push(info('第 57 條規定「繼續放水二十分鐘之水量」，未明寫採放水量或幫浦出水量，兩種都列出。乾式或預動式追加 50% 後與實設數量比較、追加後非整數無條件進位，屬本工具採用之解讀（待查證）。開放式、放水型撒水頭需依放水區域計算，本工具未納入。'));
      fig.main = items[1]; fig.alt = items[2];
    } else return H.result([missing('kind', '設備', '請選擇消防設備')]);
    var main = items.filter(function (x) { return x.status !== 'info'; });
    var ok = main.every(function (x) { return x.status === 'calc'; });
    return { items: items, overall: ok ? 'calc' : 'na', derived: {}, fig: fig };
  }
  function info(note) { return { key: 'note', label: '說明', status: 'info', unit: '', basis: '', op: '', tolNote: '', note: note }; }

  // ---------- 圖面（文字示意） ----------
  function fig(res) {
    var f = res.fig || {}, W = 640, txt = H.txt, svg = H.svg, num = H.num;
    if (res.overall !== 'calc' && f.kind === 'water' && f.main && f.main.status === 'calc') {
      var na0 = (res.items || []).filter(function (x) { return x.status === 'na'; })[0];
      return svg(W, 130, txt(W / 2, 40, f.main.label + ' ' + num(f.main.measured) + ' m³', 'lbl') + txt(W / 2, 74, f.alt.label + ' ' + num(f.alt.measured) + ' m³', 'lbl sm') + txt(W / 2, 108, '待輸入：' + (na0 ? na0.label : '') + '（見下方說明）', 'lbl sm'), '消防水源');
    }
    if (res.overall !== 'calc') {
      var na = (res.items || []).filter(function (x) { return x.status === 'na'; })[0];
      return svg(W, 80, txt(W / 2, 46, na ? '待輸入或不適用：' + na.label + '（見下方說明）' : '請輸入條件', 'lbl sm'), '計算工具');
    }
    if (f.kind === 'wire') return svg(W, 100, txt(W / 2, 42, '建議線徑 ' + f.pick, 'lbl') + txt(W / 2, 76, f.pipe ? '建議管徑 ' + f.pipe : f.pipeNote, 'lbl sm'), '線徑建議');
    if (f.kind === 'fw') {
      var segs = f.items.filter(function (x) { return x.status === 'calc'; }), parts = [];
      ['耐燃保護', '耐熱保護', '一般配線', '同軸電纜', '配管'].forEach(function (p) { var n = segs.filter(function (x) { return x.text.indexOf(p) === 0; }).length; if (n) parts.push(p.replace('保護', '') + ' ' + n + ' 段'); });
      var nN = segs.filter(function (x) { return x.note; }).length;
      return svg(W, 100, txt(W / 2, 42, f.dev.label, 'lbl sm') + txt(W / 2, 76, parts.join('、') + (nN ? '（其中有附註 ' + nN + ' 段）' : ''), 'lbl sm'), '消防配線保護區分');
    }
    if (f.kind === 'water') return svg(W, 100, txt(W / 2, 42, f.main.label + ' ' + num(f.main.measured) + ' m³', 'lbl') + txt(W / 2, 76, f.alt.label + ' ' + num(f.alt.measured) + ' m³', 'lbl sm'), '消防水源');
    return svg(W, 80, txt(W / 2, 46, '計算結果見下方', 'lbl'), '計算工具');
  }

  // 「連續＋非連續」的連續負載電流自動填入（2026-12-14 使用者決定）：連續部分未填時預設等於負載電流（全部以連續計，較保守），可自行改小。
  // v.__ampcAuto：自動填入的值（之後改負載電流時，連續部分仍是這個值才跟著改）；
  // v.__ampcUser：使用者改過連續部分時的負載電流（改過就不再自動改；負載電流之後又變更時，結果上方提醒確認，ChatGPT 審查）。
  // 回傳畫面要同步顯示的欄位（ui.js changed）
  function ampcAuto(v, k) {
    var bad = v.__bad || {};
    if (k === 'ampc') {
      if (isNum(v.__ampcAuto) && v.ampc === v.__ampcAuto) return null; // 數值沒變（例如 12 改寫成 12.0）：仍是自動值
      delete v.__ampcAuto; v.__ampcUser = isNum(v.amp) ? v.amp : ''; return null;
    }
    if (v.load !== 'mix' || (k !== 'load' && k !== 'amp')) return null;
    if (!H.okPos(v.amp) || bad.amp !== undefined) return null;
    var auto = isNum(v.__ampcAuto) && v.ampc === v.__ampcAuto;
    var empty = !isNum(v.ampc) && bad.ampc === undefined;
    var user = v.__ampcUser !== undefined;
    // 切換到「連續＋非連續」：空白就填；改負載電流：仍是自動值，或還沒填過（先選類型、後填電流）才填，使用者清空的不填回
    if (auto || (empty && (k === 'load' || !user))) { v.ampc = v.amp; v.__ampcAuto = v.amp; delete v.__ampcUser; return ['ampc']; }
    return null;
  }
  // 舊草稿（本功能之前）已有手動填的連續部分（含負載類型不是混合、欄位隱藏時留下的值）：以草稿當時的負載電流為比對基準，之後改負載電流會提醒確認（ChatGPT 複審）
  function ampcMigrate(s) {
    if (s && typeof s.ampc === 'number' && isFinite(s.ampc) && s.__ampcUser === undefined && !(typeof s.__ampcAuto === 'number' && s.__ampcAuto === s.ampc))
      s.__ampcUser = typeof s.amp === 'number' && isFinite(s.amp) ? s.amp : '';
    return s;
  }
  // 結果上方的連續負載電流狀態（ui.js 以 m.note 顯示）：自動填入時說明；手動填入後負載電流又改過時提醒確認
  function ampcNote(v) {
    if (!v || v.load !== 'mix' || !isNum(v.ampc) || (v.__bad && (v.__bad.ampc !== undefined || v.__bad.amp !== undefined))) return null;
    if (isNum(v.__ampcAuto) && v.ampc === v.__ampcAuto && H.okPos(v.amp) && v.amp === v.ampc) return { label: '連續負載電流（自動填入）', text: '自動填入＝負載電流 ' + H.num(v.ampc) + ' A（全部以連續負載計，較保守）；連續部分較少時請改成實際值。' };
    if (v.__ampcUser === '' && isNum(v.amp)) return { label: '連續負載電流（請確認）', text: '連續負載電流 ' + H.num(v.ampc) + ' A 是在填負載電流之前手動填入的；請確認是否為實際的連續部分（確認後重新輸入，此提醒消失）。' };
    if (v.__ampcUser !== undefined && v.__ampcUser !== v.amp && isNum(v.amp)) return { label: '連續負載電流（請確認）', text: '負載電流已改為 ' + H.num(v.amp) + ' A，連續負載電流仍是先前手動填入的 ' + H.num(v.ampc) + ' A；請確認後重新輸入連續負載電流（輸入後此提醒消失）。' };
    return null;
  }

  // ---------- 模組定義 ----------
  var MODS = [
    {
      id: 'calcWire', group: 'calc-elec', icon: '〰', title: '線徑與管徑建議', desc: '依電壓、電流建議導線線徑、保護上限與導線管口徑', calc: true,
      fields: [
        { k: 'phase', t: 'seg', label: '相數', opts: [['1', '單相二線'], ['3', '三相三線']], def: '3' },
        { k: 'v', t: 'num', label: '電壓', unit: 'V', def: 380, hint: '低壓 600 V 以下；單相、三相皆填線間電壓（110、220、380）' },
        { k: 'amp', t: 'num', label: '負載電流', unit: 'A', hint: '可先用「負載電流」工具由 kW 換算' },
        { k: 'load', t: 'seg', label: '負載類型', opts: [['normal', '一般'], ['cont', '連續'], ['mix', '連續＋非連續'], ['motor', '單一電動機']], def: 'cont', hint: '連續負載 1.25 倍（第 39、50 條）；單一電動機 1.25 倍（第 19 條），電流以銘牌額定或規則所定滿載電流為準（待查證）' },
        { k: 'ampc', t: 'num', label: '其中連續負載電流', unit: 'A', show: function (v) { return v.load === 'mix'; }, hint: '自動填入負載電流（全部以連續負載計，較保守），可改成實際的連續部分（0～負載電流）；不清楚時維持自動填入的值或改選「連續」' },
        { k: 'circ', t: 'seg', adv: true, label: '回路', opts: [['branch', '分路'], ['feeder', '幹線']], def: 'branch' },
        { k: 'brk', t: 'num', adv: true, label: '過電流保護額定（選填）', unit: 'A', hint: '填了才核對保護額定，並對金屬管分路依表四○檢核' },
        { k: 'ins', t: 'seg', adv: true, label: '絕緣種類', opts: [['60', 'PVC 60℃'], ['75', '耐熱 PVC 75℃'], ['90', 'XLPE 90℃']], def: '60', hint: '表二五～一：絕緣物最高容許溫度' },
        { k: 'term', t: 'seg', adv: true, short: '端子', label: '端子溫度額定', opts: [['60', '60℃'], ['75', '75℃'], ['90', '90℃']], def: '60', hint: '配電盤、斷路器、設備接線端子；與導線取低者（第 23 條第 4 款），不確定時用 60℃' },
        { k: 'pipe', t: 'seg', label: '導線管', opts: [['thick', '厚金屬管'], ['thin', '薄金屬管'], ['pvc', 'PVC 管']], def: 'pvc' },
        { k: 'n', t: 'num', adv: true, label: '同管載流導線數', unit: '條', def: 3, hint: '不含接地線、控制線、信號線；單相二線填 2、三相三線填 3' },
        { k: 'ta', t: 'num', adv: true, label: '周圍溫度', unit: '℃', def: 35, hint: '35℃ 以外依表二五～七修正' },
        { k: 'len', t: 'num', adv: true, label: '單程長度（選填）', unit: 'm', hint: '填了才檢核電壓降' },
        { k: 'vd', t: 'num', adv: true, dep: 'len', label: '本段允許電壓降', unit: '%', def: 3, hint: '填單程長度時才檢核；第 7 條：幹線、分路各 3% 以下，合計 5% 須另行核算' },
        { k: 'cnt', t: 'num', adv: true, label: '管內導線總數（選填）', unit: '條', hint: '含接地線；填了才建議管徑' }
      ],
      run: function (v) { return wire(v); }, fig: fig,
      onChange: ampcAuto, keep: ['__ampcAuto', '__ampcUser'], note: ampcNote, migrate: ampcMigrate,
      // 帶入電流的來源註記（見 calc.js estNote）；改相數或電壓時，估算電流已不適用，由畫面清空電流
      est: function (e, v) { return SC.calc.estNote(e, v); }, estClear: { on: ['phase', 'v'], key: 'amp' }
    },
    {
      id: 'calcFireWiring', group: 'calc-fire', icon: '⚡', title: '消防配線耐燃／耐熱', desc: '第 236 條：各消防設備配線的耐燃、耐熱保護區分', calc: true,
      fields: [
        { k: 'dev', t: 'sel', label: '消防設備', opts: [['', '—']].concat(FW.map(function (x) { return [x.id, x.label]; })), def: '' }
      ],
      run: function (v) { return fireWiring(v); }, fig: fig
    },
    {
      id: 'calcFireWater', group: 'calc-fire', icon: '💧', title: '消防水源與幫浦出水量', desc: '室內、室外消防栓與自動撒水的水源容量', calc: true,
      fields: [
        { k: 'kind', t: 'seg', label: '設備', opts: [['h1', '第一種消防栓'], ['h2', '第二種消防栓'], ['out', '室外消防栓'], ['sp', '自動撒水']], def: 'h1' },
        { k: 'n', t: 'num', label: '消防栓數', unit: '支', show: function (v) { return v.kind !== 'sp'; }, hint: '室內：裝置消防栓最多樓層之支數；室外：全部支數' },
        { k: 'nt', t: 'num', label: '幫浦供應之消防栓總支數（選填）', unit: '支', show: function (v) { return v.kind === 'h1' || v.kind === 'h2'; }, hint: '同一幫浦供應各樓層之全部支數（第 37 條）；未填以最多樓層支數計' },
        { k: 'head', t: 'seg', label: '撒水頭種類', opts: [['quick', '快速反應型'], ['normal', '一般反應型'], ['side', '側壁型'], ['small', '小區劃型']], def: 'quick', show: function (v) { return v.kind === 'sp'; } },
        { k: 'place', t: 'sel', label: '場所', opts: [['', '—']].concat(SP_PLACE.map(function (x) { return [x[0], x[1]]; })), def: '', show: function (v) { return v.kind === 'sp' && (v.head === 'quick' || v.head === 'normal'); } },
        { k: 'hi', t: 'seg', label: '樓層', opts: [['no', '十層以下'], ['yes', '十一層以上']], def: 'no', show: function (v) { return v.kind === 'sp' && (v.head === 'side' || v.head === 'small'); } },
        { k: 'dry', t: 'seg', label: '流水檢知裝置', opts: [['no', '濕式'], ['yes', '乾式或預動式']], def: 'no', show: function (v) { return v.kind === 'sp'; } },
        { k: 'actual', t: 'num', label: '實設撒水頭數（選填）', unit: '個', show: function (v) { return v.kind === 'sp' && (v.head === 'quick' || v.head === 'normal'); }, hint: '實設數量較少時依實設計算（第 57 條第 1 款但書，限密閉式一般、快速反應型）' }
      ],
      run: function (v) { return fireWater(v); }, fig: fig
    }
  ];

  MODS.forEach(function (m) { C.MODULES.push(m); });
  C.GROUPS.push(['calc-fire', '消防']);
  C.wire = wire; C.fireWiring = fireWiring; C.fireWater = fireWater;
  C.MEP = { AMP: AMP, F6: F6, F7: F7, WIRE_IDS: WIRE_IDS, FW: FW, SP_PLACE: SP_PLACE, wireArea: wireArea };
  SC.calcMep = true;
  if (typeof module !== 'undefined' && module.exports) module.exports = C;
})(typeof globalThis !== 'undefined' ? globalThis : this);
