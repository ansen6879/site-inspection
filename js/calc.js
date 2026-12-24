/* 計算工具（非判定）：單位換算、電流等。結果狀態為 'calc'（計算結果，非合格判定）。
 * 純函式，可在 Node 測試；模組定義由 modules.js 併入 SC.modules.list。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function r(x, d) { var k = Math.pow(10, d === undefined ? 2 : d); return Math.round(x * k) / k; }
  // 計算結果顯示：1 以上取小數 2 位；小於 1 取 3 位有效數字（避免小值顯示成 0）。畫面、分享、示意圖共用
  function num(x) {
    if (!isNum(x)) return '—';
    if (x === 0) return '0';
    var a = Math.abs(x);
    if (a >= 1e15 || a < 1e-6) return x.toExponential(3).replace(/\.?0+e/, 'e');
    if (a < 1) return String(Number(x.toPrecision(3)));
    return (x < 0 ? '-' : '') + round2(String(a));
  }
  // 十進位字串直接四捨五入到小數 2 位（不經放大後的浮點數，避免大數失去分位精度）；s 為 1e15 以下的一般記號
  function round2(s) {
    var p = s.split('.'), ip = p[0], fp = (p[1] || '') + '000';
    var digits = (ip + fp.slice(0, 2)).split('').map(Number);
    if (+fp.charAt(2) >= 5) {
      for (var k = digits.length - 1; k >= 0; k--) { if (digits[k] < 9) { digits[k]++; break; } digits[k] = 0; if (k === 0) digits.unshift(1); }
    }
    var str = digits.join(''), ints = str.slice(0, str.length - 2).replace(/^0+(?=\d)/, ''), dec = str.slice(-2).replace(/0+$/, '');
    return (ints || '0') + (dec ? '.' + dec : '');
  }
  // 可計算的輸入值域：0，或 1e-9～1e12（超出者視為輸入錯誤，避免中間運算溢位或下溢把結果算成 0 或無限大）
  var MAXV = 1e12, MINV = 1e-9;
  function ok(x) { return isNum(x) && (x === 0 || (x >= MINV && x <= MAXV)); }
  function okPos(x) { return isNum(x) && x >= MINV && x <= MAXV; }
  var RANGE = '（0 或 0.000000001～1,000,000,000,000）';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------- 換算常數（定義值） ----------
  // 1 坪 = 400/121 m²（臺灣以 6 臺尺見方為 1 坪，1 臺尺 = 10/33 m）
  var M2_PER_PING = 400 / 121;
  // 熱量單位（國際蒸汽表定義）：1 BTU(IT) = 1055.05585262 J；1 kcal(IT) = 4186.8 J
  var W_PER_BTUH = 1055.05585262 / 3600;   // ≈ 0.293071 W
  var W_PER_KCALH = 4186.8 / 3600;         // = 1.163 W
  var W_PER_USRT = 12000 * W_PER_BTUH;     // 美制冷凍噸 1 USRT = 12,000 BTU/h ≈ 3.51685 kW
  var W_PER_JRT = 3320 * W_PER_KCALH;      // 日本冷凍噸 1 JRT = 3,320 kcal/h ≈ 3.86116 kW（2026-12-13 使用者決定加入）
  // 代碼 rt 一直代表 USRT（既有結果、草稿、分享文字不變），JRT 另用代碼 jrt
  var COOL_UNITS = {
    rt: { label: 'USRT（美制冷凍噸）', w: W_PER_USRT },
    jrt: { label: 'JRT（日本冷凍噸）', w: W_PER_JRT },
    kw: { label: 'kW', w: 1000 },
    btuh: { label: 'BTU/h', w: W_PER_BTUH },
    kcalh: { label: 'kcal/h', w: W_PER_KCALH }
  };
  var BASIS_DEF = '單位定義值';
  // CSPF、IPLV 為季節或部分負載的加權效率，通常高於額定滿載 COP，當成 COP 會低估電流（2026-12-14 使用者決定只加說明、不換算）
  var CSPF_NOTE = 'CSPF（冷氣季節性能因數）、IPLV（綜合部分負載效率）不可當成 COP 輸入，會低估電流；請改用額定消耗電功率或滿載 COP、kW/RT。';
  var COOL_NOTE = '1 USRT = 12,000 BTU/h ≈ 3.517 kW；1 JRT = 3,320 kcal/h ≈ 3.861 kW；1 kcal/h = 1.163 W；1 BTU/h ≈ 0.2931 W。型錄只標「RT」時請確認是美制或日制。';
  var COOL_SEG = [['rt', 'USRT'], ['jrt', 'JRT'], ['kw', 'kW'], ['btuh', 'BTU/h'], ['kcalh', 'kcal/h']];
  var COOL_UNIT_TEXT = { rt: 'USRT', jrt: 'JRT', kw: 'kW', btuh: 'BTU/h', kcalh: 'kcal/h' };
  // 空調能效（2026-12-13 使用者決定四種都提供，單位必選、不設預設）：換成 COP（W/W）比較
  var EFF = {
    cop: { label: 'COP／EER（W/W）', unit: 'W/W' },
    eer: { label: 'EER（BTU/h·W，美規）', unit: 'BTU/h·W' },
    kwrt: { label: 'kW/RT', unit: 'kW/USRT' },
    kw: { label: '直接輸入耗電 kW', unit: 'kW' },
    none: { label: '沒有能效資料（以假設 COP 估算）', unit: '' },
    none2: { label: '沒有能效資料（以較保守值 COP 2.0 估算）', unit: '' }
  };
  // 沒有能效、耗電資料時的假設 COP（非法規值）：預設一般值 3.0（2026-12-13 使用者決定）；
  // 另可選較保守的 2.0（2026-12-14 使用者決定），電流約為 3.0 時的 1.5 倍，供老舊或小型機粗估
  var COP_DEFAULT = 3.0;
  // 2026-12-14 使用者決定：「沒有資料」合併為一個選項，另加「假設 COP」欄位（預設 3.0，可改 2.0 或其他值）；
  // 舊代碼 none2（固定 2.0）仍可計算，畫面草稿載入時轉為 none＋假設 COP 2.0
  var NONE_COP = { none: { cop: COP_DEFAULT, word: '一般值' }, none2: { cop: 2.0, word: '較保守值' } };
  var ACOP_LO = 1, ACOP_HI = 10; // 假設 COP 可輸入範圍（非法規值）
  // 沒有資料時實際採用的假設 COP：none 依假設 COP 欄位（未提供時為 3.0；空白、格式錯誤或超出範圍回傳 bad）
  function noneCop(i) {
    var nc = own(NONE_COP, i.eff);
    if (!nc) return null;
    if (i.eff !== 'none' || i.acop === undefined) return nc;
    if (!(isNum(i.acop) && i.acop >= ACOP_LO && i.acop <= ACOP_HI)) return { bad: true };
    return { cop: i.acop, word: i.acop === COP_DEFAULT ? '一般值' : i.acop === 2 ? '較保守值' : '假設值' };
  }
  function copText(c) { return Math.round(c * 10) === c * 10 ? c.toFixed(1) : String(c); }
  // 查表只認自有屬性（草稿被改成 toString、__proto__ 等原型名稱時不當成有效選項）
  function own(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null; }
  function noneOf(eff) { return own(NONE_COP, eff); }
  var COP_LO = 1.5, COP_HI = 8; // 一般空調設備的常見範圍（非法規限值，只用來提醒單位是否選錯）

  function item(key, label, value, unit, note, basis) {
    if (!isNum(value)) return { key: key, label: label, status: 'na', unit: '', note: '數值超出可計算範圍，請確認輸入', basis: '', op: '', tolNote: '' };
    return { key: key, label: label, status: 'calc', measured: value, unit: unit || '', note: note || '', basis: basis || '', op: '', tolNote: '' };
  }
  function missing(key, label, note) { return { key: key, label: label, status: 'na', unit: '', note: note, basis: '', op: '', tolNote: '' }; }
  function result(items, derived, fig) {
    var ok = items.length && items.every(function (i) { return i.status === 'calc'; });
    return { items: items, overall: ok ? 'calc' : 'na', derived: derived || {}, fig: fig || {} };
  }

  // ---------- 面積與坪數 ----------
  // i: { mode: 'lw'|'m2'|'ping', L, W, n（處數，預設 1）, area }
  function area(i) {
    var n = i.n === undefined ? 1 : i.n, m2; // 欄位清空（NaN）時不自動代 1
    if (i.mode !== 'lw' && i.mode !== 'm2' && i.mode !== 'ping') return result([missing('mode', '輸入方式', '請選擇輸入方式')]);
    if (!okPos(n)) return result([missing('n', '數量', '相同數量（處）須為正數' + RANGE)]);
    if (i.mode === 'ping') {
      if (!ok(i.area)) return result([missing('area', '面積', '請輸入坪數' + RANGE)]);
      m2 = i.area * M2_PER_PING * n;
    } else if (i.mode === 'm2') {
      if (!ok(i.area)) return result([missing('area', '面積', '請輸入面積 m²' + RANGE)]);
      m2 = i.area * n;
    } else {
      if (!(ok(i.L) && ok(i.W))) return result([missing('lw', '長、寬', '請輸入長與寬（m）' + RANGE)]);
      m2 = i.L * i.W * n;
    }
    var ping = m2 / M2_PER_PING;
    var how = i.mode === 'lw' ? i.L + ' × ' + i.W + ' m' + (n !== 1 ? ' × ' + n + ' 處' : '') : '';
    return result([
      item('m2', '面積', m2, 'm²', how),
      item('ping', '坪數', ping, '坪', '1 坪 = 400/121 m² ≈ 3.3058 m²', BASIS_DEF)
    ], { m2: m2, ping: ping }, { kind: 'area', m2: m2, ping: ping, L: i.mode === 'lw' ? i.L : NaN, W: i.mode === 'lw' ? i.W : NaN });
  }

  // ---------- 冷房容量換算 ----------
  // i: { unit: 'rt'|'jrt'|'kw'|'btuh'|'kcalh', value }
  function cooling(i) {
    var u = own(COOL_UNITS, i.unit);
    if (!u) return result([missing('unit', '單位', '請選擇單位')]);
    if (!ok(i.value)) return result([missing('value', '冷房容量', '請輸入冷房容量' + RANGE)]);
    var w = i.value * u.w;
    var items = Object.keys(COOL_UNITS).map(function (k) {
      var x = k === i.unit ? i.value : w / COOL_UNITS[k].w; // 原單位保留輸入值
      return item(k, COOL_UNITS[k].label, x, k === 'rt' ? 'RT' : COOL_UNITS[k].label.split('（')[0], k === i.unit ? '輸入值' : '', BASIS_DEF);
    });
    items.push({ key: 'note', label: '換算依據', status: 'info', unit: '', basis: '', op: '', tolNote: '',
      note: COOL_NOTE });
    var v = {}; items.forEach(function (it) { v[it.key] = it.measured; });
    var res = result(items.slice(0, Object.keys(COOL_UNITS).length), { w: w }, { kind: 'cool', w: w, v: v }); // 示意圖用與結果卡相同的數值
    res.items = items;
    return res;
  }

  // ---------- 電流 ----------
  // i: { phase: '1'|'3', ptype: 'kw'|'kva'|'cool', p, v, pf }；ptype 為 cool 時另有 cu、q（冷房能力）、eff、e（能效）或 pin（耗電 kW）
  function current(i) {
    var three = i.phase === '3';
    if (i.phase !== '1' && i.phase !== '3') return result([missing('phase', '相數', '請選擇單相或三相')]);
    if (i.ptype === 'cool') return coolCurrent(i, three);
    if (i.ptype !== 'kw' && i.ptype !== 'kva') return result([missing('ptype', '負載單位', '請選擇 kW、kVA 或冷房能力')]);
    if (!ok(i.p)) return result([missing('p', '負載', '請輸入負載容量' + RANGE)]);
    if (!okPos(i.v)) return result([missing('v', '電壓', '請輸入電壓（正數）')]);
    var kva = i.ptype === 'kva';
    if (!kva && !(isNum(i.pf) && i.pf >= 0.01 && i.pf <= 1)) return result([missing('pf', '功率因數', '請輸入功率因數 PF（0.01～1）')]);
    var va = kva ? i.p * 1000 : i.p * 1000 / i.pf;
    var amp = va / ((three ? Math.sqrt(3) : 1) * i.v);
    var formula = (three ? 'I = ' + (kva ? 'S' : 'P') + ' ÷ (√3 × V' : 'I = ' + (kva ? 'S' : 'P') + ' ÷ (V') + (kva ? ')' : ' × PF)');
    var V = i.v + ' V' + (three ? '（線間電壓）' : '');
    return result([
      item('amp', '負載電流', amp, 'A', formula + '；' + (kva ? i.p + ' kVA' : i.p + ' kW、PF ' + i.pf) + '、' + V),
      item('kva', '視在功率', va / 1000, 'kVA', kva ? '輸入值' : 'S = P ÷ PF')
    ], { amp: amp, va: va }, { kind: 'current', amp: amp, three: three });
  }

  // ---------- 空調：冷房能力 → 耗電 → 電流（估算） ----------
  // 選「耗電 kW」時冷房能力可不填；有填（或填了不合法的值）就要單位與數值都正確，並算出相當 COP 供核對
  function coolCurrent(i, three) {
    var u = own(COOL_UNITS, i.cu), ef = own(EFF, i.eff);
    if (!ef) return result([missing('eff', '能效單位', '請選擇能效單位（COP、EER、kW/RT、耗電 kW 或沒有資料）')]);
    var direct = i.eff === 'kw', given = i.q !== undefined && i.q !== null && i.q !== '' && !(typeof i.q === 'number' && isNaN(i.q));
    if (!direct || given) {
      if (!u) return result([missing('cu', '冷房單位', '請選擇冷房能力的單位')]);
      if (!ok(i.q)) return result([missing('q', '冷房能力', '請輸入冷房能力' + RANGE)]);
      if (noneOf(i.eff) && !(i.q > 0)) return result([missing('q', '冷房能力', '「沒有資料」以冷房能力估算，請輸入大於 0 的冷房能力')]);
    }
    var nc = noneCop(i);
    if (nc && nc.bad) return result([missing('acop', '假設 COP', '請輸入假設 COP（' + ACOP_LO + '～' + ACOP_HI + '，非法規值；一般 3.0，老舊或小型機可用 2.0）')]);
    var hasQ = !direct || given, qkw = hasQ ? i.q * u.w / 1000 : NaN, pin, cs = nc ? copText(nc.cop) : '';
    if (direct) {
      if (!okPos(i.pin)) return result([missing('pin', '耗電', '請輸入耗電（kW，正數）')]);
      pin = i.pin;
    } else if (nc) {
      pin = qkw / nc.cop;
    } else {
      if (!okPos(i.e)) return result([missing('e', '能效值', '請輸入' + ef.label + '（正數）')]);
      pin = i.eff === 'cop' ? qkw / i.e : i.eff === 'eer' ? (qkw * 1000 / W_PER_BTUH) / i.e / 1000 : qkw * 1000 / W_PER_USRT * i.e;
    }
    if (!okPos(i.v)) return result([missing('v', '電壓', '請輸入電壓（正數）')]);
    if (!(isNum(i.pf) && i.pf >= 0.01 && i.pf <= 1)) return result([missing('pf', '功率因數', '請輸入功率因數 PF（0.01～1）')]);
    var va = pin * 1000 / i.pf, amp = va / ((three ? Math.sqrt(3) : 1) * i.v);
    var cop = hasQ && qkw > 0 && pin > 0 ? qkw / pin : NaN; // 冷房能力 0 不算相當 COP（避免誤導的提醒）
    var V = i.v + ' V' + (three ? '（線間電壓）' : '');
    var how = direct ? '輸入值' : nc ? 'P = Q(kW) ÷ ' + cs + '（沒有能效資料，以' + nc.word + ' COP ' + cs + ' 估算）' : (i.eff === 'cop' ? 'P = Q(kW) ÷ COP' : i.eff === 'eer' ? 'P = Q(BTU/h) ÷ EER ÷ 1000' : 'P = Q（換算成 USRT）× kW/RT') + '；' + ef.label + ' ' + i.e;
    var core = [
      item('amp', '負載電流（估算）', amp, 'A', (three ? 'I = P(kW) × 1000 ÷ (√3 × V × PF)' : 'I = P(kW) × 1000 ÷ (V × PF)') + '；耗電 ' + num(pin) + ' kW、PF ' + i.pf + '、' + V),
      item('pin', '耗電（輸入功率）', pin, 'kW', how),
      item('kva', '視在功率', va / 1000, 'kVA', 'S = P ÷ PF')
    ];
    var items = core.slice();
    if (hasQ) items.push(item('qkw', '冷房能力', qkw, 'kW', i.q + ' ' + COOL_UNIT_TEXT[i.cu] + ' 換算', BASIS_DEF));
    if (nc) items.push({ key: 'defNote', label: '以' + nc.word + '估算', status: 'info', unit: '', basis: '', op: '', tolNote: '',
      note: '沒有能效資料，假設 COP ' + cs + ' 粗估（非法規值），僅供初步試算。實際 COP 低於 ' + cs + ' 時（例如老舊或小型窗型機）電流會被低估；選線徑、斷路器前請取得銘牌電流或耗電。' + (nc.cop > COP_HI ? '假設 COP ' + cs + ' 高於一般空調設備常見的 ' + COP_HI + '（非法規限值），估算電流可能偏低。' : '') });
    else if (isNum(cop)) {
      items.push(item('cop', '相當 COP', cop, 'W/W', '= 冷房能力 ÷ 耗電'));
      if (cop < COP_LO * (1 - 1e-9) || cop > COP_HI * (1 + 1e-9)) items.push({ key: 'copWarn', label: '請確認能效單位', status: 'info', unit: '', basis: '', op: '', tolNote: '',
        note: '相當 COP ' + num(cop) + ' 不在一般空調設備常見的 ' + COP_LO + '～' + COP_HI + '（非法規限值）；請確認型錄的能效單位（W/W、BTU/h·W 或 kW/RT）是否選對。' });
    }
    items.push({ key: 'acNote', label: '說明', status: 'info', unit: '', basis: '', op: '', tolNote: '',
      note: '額定條件下的估算，不含起動電流，也不是最大運轉電流；選線徑、斷路器請以設備銘牌或型錄的電流為準。kW/RT 的 RT 指 USRT。' + COOL_NOTE + CSPF_NOTE +
        (wireV(i.v) ? '' : '電壓不在 1～' + WIRE_VMAX + ' V，「線徑與管徑建議」（低壓）不適用，不提供帶入。') });
    var res = result(core, { amp: amp, va: va, pin: pin }, { kind: 'current', amp: amp, three: three, est: true });
    res.items = items;
    return res;
  }

  // 冷房模式有結果時，提供「帶入線徑與管徑建議」（2026-12-13 使用者決定：斷路器與線徑交由既有工具依法規核對）
  // 電流無條件進位到 0.01 A（偏保守）。負載類型清空由使用者依設備確認（Codex 審查：整機估算一律當單一電動機可能偏小）；
  // 上一案的過電流保護額定、其中連續負載電流一併清空，避免沿用。線徑工具只適用 600 V 以下，超出不提供
  var WIRE_VMAX = 600;
  function wireV(x) { return isNum(x) && x >= 1 && x <= WIRE_VMAX; } // 與線徑工具 wire() 的電壓適用範圍相同
  // 無條件進位到 0.01：先取 15 位有效數字消去乘 100 的浮點誤差（1.1 → 1.1；9.280000000005 → 9.29）
  function ceil2(x) { return Math.ceil(Number((x * 100).toPrecision(15))) / 100; }
  function acNext(r, v) {
    if (!v || v.ptype !== 'cool' || !r || r.overall !== 'calc' || !r.derived || !(isNum(r.derived.amp) && r.derived.amp > 0)) return null;
    if (!wireV(v.v)) return null;
    var a = ceil2(r.derived.amp);
    if (!okPos(a)) return null;
    return { id: 'calcWire', label: '帶入「線徑與管徑建議」',
      values: { phase: v.phase, v: v.v, amp: a, load: '', brk: null, ampc: null },
      // 來源註記（2026-12-13 Codex 審查、複審 1）：只存來源代碼與帶入時的相數、電壓、電流；說明文字由程式產生，
      // 載入時三值須與目前欄位完全相同才顯示（草稿被改過或手改電流就不標）
      // 沒有資料：假設 COP 3.0、2.0 沿用原代碼（既有草稿的註記意義不變），其他值用 ac-nonex
      est: { src: noneSrc(v), phase: v.phase, v: v.v, amp: a },
      note: '帶入相數、電壓與電流（' + num(a) + ' A，額定估算；有銘牌電流時請改填銘牌值）。負載類型與過電流保護額定請依設備確認後在該頁選填。' };
  }

  function noneSrc(v) {
    var nc = noneCop(v);
    if (!nc) return v.eff === 'kw' ? 'ac-kw' : 'ac-eff';
    return nc.cop === COP_DEFAULT ? 'ac-none' : nc.cop === 2 ? 'ac-none2' : 'ac-nonex';
  }
  var EST_SRC = {
    'ac-none': '由「負載電流」空調冷房能力假設 COP ' + NONE_COP.none.cop.toFixed(1) + ' 粗估，僅供初步試算；實際 COP 較低時電流會被低估',
    'ac-none2': '由「負載電流」空調冷房能力假設 COP ' + NONE_COP.none2.cop.toFixed(1) + '（較保守值）粗估，僅供初步試算；實際 COP 更低時電流仍會被低估',
    'ac-nonex': '由「負載電流」空調冷房能力以使用者輸入的假設 COP 粗估（非法規值），僅供初步試算；實際 COP 較低時電流會被低估',
    'ac-eff': '由「負載電流」空調冷房能力與能效估算（額定）',
    'ac-kw': '由「負載電流」依輸入的空調耗電、電壓與功率因數計算（額定）'
  };
  // 帶入電流的來源說明：e 為草稿裡的註記，v 為目前欄位；來源代碼不明或任一值不同就不標（回傳 null）
  function estNote(e, v) {
    if (!e || typeof e !== 'object' || !v || !Object.prototype.hasOwnProperty.call(EST_SRC, e.src)) return null;
    if (e.phase !== v.phase || !isNum(e.v) || e.v !== v.v || !isNum(e.amp) || e.amp !== v.amp) return null;
    if ((e.phase !== '1' && e.phase !== '3') || !wireV(e.v) || !okPos(e.amp)) return null; // 值本身不合法（線徑工具不會計算）也不標（Codex 複審 3）
    return '負載電流 ' + num(e.amp) + ' A ' + EST_SRC[e.src] + '，選線前請以設備銘牌電流核對。';
  }

  // ---------- 圖面（簡單示意） ----------
  function svg(w, h, body, title) {
    return '<svg class="fig" viewBox="0 0 ' + w + ' ' + h + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + esc(title) + '">' + body + '</svg>';
  }
  function txt(x, y, s, cls, anchor) { return '<text x="' + x + '" y="' + y + '" class="' + (cls || 'lbl') + '" text-anchor="' + (anchor || 'middle') + '">' + esc(s) + '</text>'; }
  function fig(res) {
    var f = res.fig || {}, W = 640;
    if (res.overall !== 'calc') return svg(W, 80, txt(W / 2, 46, '請輸入條件', 'lbl'), '計算工具');
    if (f.kind === 'area' && isNum(f.L) && isNum(f.W) && f.L > 0 && f.W > 0) {
      var k = Math.min(400 / f.L, 150 / f.W), w = f.L * k, h = f.W * k, x = (W - w) / 2, y = 30;
      return svg(W, 230, '<rect x="' + r(x, 1) + '" y="' + y + '" width="' + r(w, 1) + '" height="' + r(h, 1) + '" class="conc"/>' +
        txt(W / 2, y + h + 26, '長 ' + f.L + ' m', 'lbl sm') + txt(x - 8, y + h / 2 + 6, '寬 ' + f.W + ' m', 'lbl sm', 'end') +
        txt(W / 2, y + h / 2 + 8, num(f.m2) + ' m² ＝ ' + num(f.ping) + ' 坪', 'lbl'), '面積示意');
    }
    if (f.kind === 'area') return svg(W, 90, txt(W / 2, 52, num(f.m2) + ' m² ＝ ' + num(f.ping) + ' 坪', 'lbl'), '面積換算');
    if (f.kind === 'cool') return svg(W, 90, txt(W / 2, 40, num(f.v.rt) + ' RT（美制）＝ ' + num(f.v.kw) + ' kW', 'lbl') +
      txt(W / 2, 72, '＝ ' + num(f.v.jrt) + ' JRT ＝ ' + num(f.v.btuh) + ' BTU/h ＝ ' + num(f.v.kcalh) + ' kcal/h', 'lbl sm'), '冷房容量換算');
    if (f.kind === 'current') return svg(W, 90, txt(W / 2, 40, (f.three ? '三相' : '單相') + '負載電流' + (f.est ? '（估算）' : ''), 'lbl sm') + txt(W / 2, 74, num(f.amp) + ' A', 'lbl'), '電流');
    return svg(W, 80, txt(W / 2, 46, '計算結果見下方', 'lbl'), '計算工具');
  }

  // ---------- 模組定義（併入 SC.modules.list） ----------
  // group 以 calc- 開頭者列在「計算工具」分類；CALC_GROUPS 為小組順序與標題
  var CALC_GROUPS = [['calc-unit', '單位換算'], ['calc-elec', '電氣']];
  var MODULES = [
    {
      id: 'calcArea', group: 'calc-unit', icon: '▭', title: '面積、坪數換算', desc: '長×寬或直接輸入，m² 與坪互換', calc: true,
      fields: [
        { k: 'mode', t: 'seg', label: '輸入方式', opts: [['lw', '長 × 寬'], ['m2', '輸入 m²'], ['ping', '輸入坪']], def: 'lw' },
        { k: 'L', t: 'num', label: '長', unit: 'm', show: function (v) { return v.mode === 'lw'; } },
        { k: 'W', t: 'num', label: '寬', unit: 'm', show: function (v) { return v.mode === 'lw'; } },
        { k: 'area', t: 'num', label: '面積', unit: function (v) { return v.mode === 'ping' ? '坪' : 'm²'; }, show: function (v) { return v.mode !== 'lw'; } },
        { k: 'n', t: 'num', label: '相同數量（處）', unit: '處', def: 1 }
      ],
      run: function (v) { return area(v); }, fig: fig
    },
    {
      id: 'calcCooling', group: 'calc-unit', icon: '❄', title: '冷房容量換算', desc: 'USRT、JRT、kW、BTU/h、kcal/h 互換', calc: true,
      fields: [
        { k: 'unit', t: 'seg', label: '輸入單位', opts: COOL_SEG, def: 'rt' },
        { k: 'value', t: 'num', label: '冷房容量', unit: function (v) { return own(COOL_UNIT_TEXT, v.unit) || ''; }, hint: 'USRT 為美制冷凍噸（3.517 kW），JRT 為日本冷凍噸（3.861 kW）' }
      ],
      run: function (v) { return cooling(v); }, fig: fig
    },
    {
      id: 'calcCurrent', group: 'calc-elec', icon: 'Ⓐ', title: '負載電流', desc: '單相、三相；kW、kVA 或空調冷房能力', calc: true,
      fields: [
        { k: 'phase', t: 'seg', label: '相數', opts: [['1', '單相'], ['3', '三相']], def: '3' },
        { k: 'ptype', t: 'seg', label: '負載單位', opts: [['kw', 'kW（有效功率）'], ['kva', 'kVA（視在功率）'], ['cool', '冷房能力（空調）']], def: 'kw' },
        { k: 'eff', t: 'seg', label: '能效單位', opts: [['cop', 'COP／EER（W/W）'], ['eer', 'EER（BTU/h·W，美規）'], ['kwrt', 'kW/RT'], ['kw', '耗電 kW'], ['none', '沒有資料（假設 COP）']], show: function (v) { return v.ptype === 'cool'; }, hint: '國內標示的 EER 多為 W/W（數值約 2.5～6），請選第一個；美規型錄的 EER（BTU/h·W，數值約 8～20）才選第二個。兩者差 3.4 倍，選錯電流會差很多。只有 CSPF（冷氣季節性能因數，能源效率分級用）或 IPLV（綜合部分負載效率）時不可當成 COP 輸入，會低估電流；請改用標示或型錄上的額定消耗電功率（選「耗電 kW」）或滿載 COP、kW/RT。都沒有資料時選「沒有資料」並填假設 COP' },
        { k: 'cu', t: 'seg', label: '冷房單位', opts: COOL_SEG, def: 'rt', show: function (v) { return v.ptype === 'cool'; } },
        { k: 'q', t: 'num', label: '冷房能力', unit: function (v) { return own(COOL_UNIT_TEXT, v.cu) || ''; }, show: function (v) { return v.ptype === 'cool'; }, hint: '選「耗電 kW」時可不填；填了會算出相當 COP 供核對' },
        { k: 'acop', t: 'num', label: '假設 COP', unit: 'W/W', def: 3, show: function (v) { return v.ptype === 'cool' && v.eff === 'none'; }, hint: '非法規值：一般以 3.0 粗估；老舊或小型窗型機可改 2.0 等較保守值（數值越小，估算電流越大；2.0 約為 3.0 的 1.5 倍）。可輸入 1～10' },
        { k: 'e', t: 'num', label: '能效值', unit: function (v) { return (own(EFF, v.eff) || {}).unit || ''; }, show: function (v) { return v.ptype === 'cool' && (v.eff === 'cop' || v.eff === 'eer' || v.eff === 'kwrt'); }, hint: 'kW/RT 的 RT 指 USRT（冰水主機慣用）' },
        { k: 'pin', t: 'num', label: '耗電（輸入功率）', unit: 'kW', show: function (v) { return v.ptype === 'cool' && v.eff === 'kw'; }, hint: '設備銘牌或型錄的額定消耗電功率' },
        { k: 'p', t: 'num', label: '負載容量', show: function (v) { return v.ptype !== 'cool'; }, unit: function (v) { return v.ptype === 'kva' ? 'kVA' : 'kW'; }, hint: 'kW 為電氣實功率（輸入功率），馬達請用輸入功率而非軸出力' },
        { k: 'v', t: 'num', label: '電壓', unit: 'V', def: 380, hint: '三相（以平衡負載計算）填線間電壓，例 220、380；單相填 110、220' },
        { k: 'pf', t: 'num', label: '功率因數 PF', unit: '', def: 0.85, show: function (v) { return v.ptype !== 'kva'; }, hint: '填總功率因數（0.01～1），依設備銘牌或設計值；純正弦負載時等於 cosθ，變頻器、LED 等非線性負載的總功率因數通常低於 cosθ，不確定時請向設計者確認' }
      ],
      run: function (v) { return current(v); }, fig: fig, next: acNext,
      // 舊版草稿：「沒有資料（COP 2.0）」（none2）轉為「沒有資料」＋假設 COP 2.0，電流不變
      migrate: function (s) { if (s && s.eff === 'none2') { s.eff = 'none'; s.acop = 2; } return s; },
      // 換能效單位清空能效值、換冷房單位清空冷房能力（同一個數字換了單位意義就不同，不可沿用；Codex 審查、複審 1）
      guard: ['eff', 'cu'], // 換單位會清空手填值：先確認、另存（v1.0.6 子代理 #1）
      onChange: function (v, k) {
        var key = k === 'eff' ? 'e' : k === 'cu' ? 'q' : '';
        if (key) { v[key] = NaN; if (v.__bad) delete v.__bad[key]; if (v.__raw) delete v.__raw[key]; }
      }
    }
  ];

  // 計算結果的顯示文字：有 text（文字結果，例如建議線徑）用 text，否則數值＋單位
  function show(i) { return i.text !== undefined ? String(i.text) : num(i.measured) + (i.unit && isNum(i.measured) ? ' ' + i.unit : ''); }
  // 第 2 批起各計算檔共用的小工具
  var H = { isNum: isNum, ok: ok, okPos: okPos, RANGE: RANGE, item: item, missing: missing, result: result, num: num, esc: esc, svg: svg, txt: txt };
  SC.calc = { estNote: estNote, area: area, cooling: cooling, current: current, fig: fig, num: num, show: show, MODULES: MODULES, GROUPS: CALC_GROUPS,
    M2_PER_PING: M2_PER_PING, W_PER_BTUH: W_PER_BTUH, W_PER_KCALH: W_PER_KCALH, W_PER_USRT: W_PER_USRT, W_PER_JRT: W_PER_JRT, H: H };
  if (typeof module !== 'undefined' && module.exports) module.exports = SC.calc;
})(typeof globalThis !== 'undefined' ? globalThis : this);
