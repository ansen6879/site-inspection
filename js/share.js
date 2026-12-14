/* 結果分享：由同一份判定／計算結果產生純文字（畫面與分享內容一致）。純函式，可在 Node 測試。
 * 只納入目前顯示（適用）的欄位；不含圖片。 */
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};

  var STATUS = { pass: ['合格', '✔'], tol: ['許可差內合格', '▲'], fail: ['不合格', '✖'], na: ['待輸入', '…'], info: ['說明', 'ⓘ'],
    partial: ['部分合格（尚有未輸入）', '…'], calc: ['計算結果（非判定）', '＝'] };

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  // 與畫面相同的數值格式：四捨五入到小數 2 位
  function fmt(x, unit, slopeText) {
    if (unit === 'slope') return slopeText ? slopeText(x) : String(x);
    if (typeof x !== 'number') return x === undefined || x === null || x === '' ? '—' : String(x);
    if (!isFinite(x)) return '—';
    return String(Math.round(x * 100) / 100) + (unit ? ' ' + unit : '');
  }
  // 計算結果用計算工具的有效位數格式（小值不顯示成 0）；輸入值照使用者輸入原值
  function calcFmt(x, unit) { return (SC.calc && SC.calc.num ? SC.calc.num(x) : fmt(x)) + (unit && isNum(x) ? ' ' + unit : ''); }
  function inFmt(x, unit) { return String(x) + (unit ? ' ' + unit : ''); }
  function unitOf(f, v) { return typeof f.unit === 'function' ? f.unit(v) : f.unit === '@unit' ? v.unit : (f.unit || ''); }
  function optsOf(f, v) { return typeof f.opts === 'function' ? f.opts(v) : (f.opts || []); }
  function optLabel(f, v, val) {
    var o = optsOf(f, v).filter(function (x) { return String(x[0]) === String(val); })[0];
    return o ? o[1] : (val === '' || val === undefined || val === null ? '—' : String(val));
  }
  // 狀態文字：ref（對照非法規的參考值，例如教育部手冊表 15）時合格、不合格改稱達、未達參考值
  var REF_ST = { pass: ['達參考值', '✔'], fail: ['未達參考值', '✖'] };
  function stOf(status, ref) { return (ref && REF_ST[status]) || STATUS[status] || STATUS.na; }
  function overallSummary(r) {
    var s = stOf(r.overall, r.ref === true);
    var nFail = r.items.filter(function (i) { return i.status === 'fail'; }).length, nTol = r.items.filter(function (i) { return i.status === 'tol'; }).length;
    return s[1] + ' ' + s[0] + (nFail ? '（' + nFail + ' 項' + (r.ref === true ? '未達參考值' : '不合格') + '）' : nTol ? '（' + nTol + ' 項許可差內）' : '');
  }

  // 輸入欄位文字（只列顯示中、有值的欄位）
  function inputLines(m, v) {
    var out = [];
    m.fields.forEach(function (f) {
      if (!f.k || f.t === 'h' || (f.show && !f.show(v))) return;
      var val = v[f.k];
      if (f.t === 'num') { if (isNum(val)) out.push(f.label + '：' + inFmt(val, unitOf(f, v))); return; }
      // 與畫面下拉選單相同的標籤（混凝土強度、鋼筋強度、鋼筋號數）
      var D = SC.data || {};
      if (f.t === 'fc') { if (isNum(val)) out.push(f.label + '：' + val + ' kgf/cm²'); return; }
      if (f.t === 'fy') { var fy = (D.FY_OPTIONS || []).filter(function (x) { return String(x.v) === String(val); })[0]; if (val !== undefined && val !== null && val !== '') out.push(f.label + '：' + (fy ? fy.label : String(val))); return; }
      if (f.t === 'bar') { var b = D.BARS && D.BARS[val]; if (val) out.push(f.label + '：' + val + (b ? '（' + b.no + '）' : '')); return; }
      if (f.t === 'seg' || f.t === 'sel') { if (val !== '' && val !== undefined && val !== null) out.push(f.label + '：' + optLabel(f, v, val)); return; }
      if (f.t === 'multi') { if (Array.isArray(val) && val.length) out.push(f.label + '：' + val.map(function (x) { return optLabel(f, v, x); }).join('、')); return; }
      if (f.t === 'rows') {
        if (!Array.isArray(val) || !val.length) return;
        var cols = (f.cols || []).filter(function (c) { return !c.show || c.show(v); });
        var rows = val.map(function (rw) {
          var parts = cols.map(function (c) {
            var x = rw ? rw[c.k] : undefined;
            if (c.t === 'num') return isNum(x) ? c.label + ' ' + String(x) : '';
            if (c.opts) return x !== undefined && x !== '' ? c.label + ' ' + optLabel(c, v, x) : '';
            return x !== undefined && x !== null && x !== '' ? String(x) : '';
          }).filter(Boolean);
          return parts.join('，');
        }).filter(Boolean);
        if (rows.length) { out.push(f.label + '：'); rows.forEach(function (t) { out.push('  ・' + t); }); }
        return;
      }
      if (val !== undefined && val !== null && val !== '') out.push(f.label + '：' + String(val));
    });
    return out;
  }

  // 逐項結果文字
  function itemLines(r, slopeText) {
    var out = [];
    r.items.forEach(function (i) {
      var st = stOf(i.status, i.ref === true), line = st[1] + ' ' + i.label, rq = i.ref === true ? '參考值' : '規定';
      if (i.status === 'calc') line += '：' + (i.text !== undefined ? String(i.text) : calcFmt(i.measured, i.unit));
      else if (i.status !== 'info') {
        if (i.op) line += '：實測 ' + fmt(i.measured, i.unit, slopeText) + ' ' + i.op + ' ' + rq + ' ' + fmt(i.required, i.unit, slopeText);
        else if (i.measured !== undefined) line += '：實測 ' + fmt(i.measured) + '，' + rq + ' ' + fmt(i.required);
        line += '（' + st[0] + '）';
      }
      out.push(line);
      if (i.note) out.push('　' + i.note);
      if (i.basis) out.push('　依據：' + i.basis);
      if (i.tolNote && i.status !== 'info' && i.status !== 'calc') out.push('　許可差：' + i.tolNote);
    });
    return out;
  }

  // meta: { app, version, basis（模組依據文字）, time（Date）, slopeText }
  function text(m, r, v, meta) {
    meta = meta || {};
    var t = meta.time instanceof Date ? meta.time : new Date();
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var when = t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()) + ' ' + p2(t.getHours()) + ':' + p2(t.getMinutes());
    var lines = ['【' + m.title + '】' + overallSummary(r), '時間：' + when, ''];
    var inp = inputLines(m, v);
    if (inp.length) { lines.push('〔輸入〕'); lines = lines.concat(inp); lines.push(''); }
    lines.push('〔結果〕');
    var extra = m.extra ? m.extra(r) : '';
    if (extra) lines.push(extra); // 與畫面相同的參考圖表值
    lines = lines.concat(itemLines(r, meta.slopeText));
    lines.push('');
    if (meta.basis) lines.push(meta.basis);
    lines.push(m.calc ? '計算結果供參考，以設計圖說及廠商資料為準。' : '現場輔助判定，以核定圖說及設計者意見為準。');
    lines.push('—— ' + (meta.app || '現場查驗小幫手') + (meta.version ? ' V' + meta.version : ''));
    return lines.join('\n');
  }

  SC.share = { text: text, STATUS: STATUS, stOf: stOf, overallSummary: overallSummary, fmt: fmt, inputLines: inputLines, itemLines: itemLines, unitOf: unitOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = SC.share;
})(typeof globalThis !== 'undefined' ? globalThis : this);
