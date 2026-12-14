// 離線開通碼的正式公鑰與停用清單（公開資訊）。規格：docs\規劃書_離線開通碼.md §5.5。
// 公鑰由擁有者在「軟體開通管理」建立後匯出；每把公鑰的指紋（RFC 7638 JWK thumbprint，SHA-256）
// 必須與 tools/license-fingerprints.txt 完全相同，否則 tools/build_release.js 停止建置（測試公鑰因此無法進發佈檔）。
// 本檔是固定樣板：建置直接讀檔案文字取出公鑰，除了 key(...) 行、revoked 行與整行註解外不可改動（改了建置會停止）。
// 只放公鑰，不放私鑰、密碼或任何發碼資料。
(function (root) {
  'use strict';
  var SC = root.SC = root.SC || {};
  function key(app, kid, x, y) { return Object.freeze({ app: app, kid: kid, jwk: Object.freeze({ kty: 'EC', crv: 'P-256', x: x, y: y }) }); }
  var value = Object.freeze({
    keys: Object.freeze([
      // 軟體代碼 1（現場查驗小幫手）、金鑰編號 1；2026-12-13 匯出，指紋 DPPytD2UCOpj8NofT0A6pZgFBLSWAxhvNug7rRZT_Lg
      key(1, 1, '_3bIy24NF-7O1KnwGBC5nrLgDUSZsOKtApEH41260Vc', 'CjYVMseB4V8gc4o2VsEsDLYjOHszU5nlQ9J8MyIiYOs')
    ]),
    // 停用的金鑰，寫法：[{ app: 1, kid: 1 }]；列入後這把金鑰簽的碼一律無效
    revoked: Object.freeze([])
  });
  value.revoked.forEach(Object.freeze);
  // 不可改寫、不可重新定義（本檔在 index.html 第一個載入，之前沒有其他程式能先佔位）：之後載入的程式無法換掉公鑰；已被先定義時停止，不沿用來路不明的值
  if (Object.prototype.hasOwnProperty.call(SC, 'LIC_KEYS')) throw new Error('SC.LIC_KEYS 已被定義');
  Object.defineProperty(SC, 'LIC_KEYS', { value: value, writable: false, configurable: false, enumerable: true });
  if (typeof module !== 'undefined' && module.exports) module.exports = SC.LIC_KEYS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
