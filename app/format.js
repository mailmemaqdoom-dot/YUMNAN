/* YUMNAN formatting (Phase 10). The one place that turns stored values into text.
   Stored amounts are never changed here: formatting only changes presentation.
   - Locale follows the active household’s country (for example en-IN groups 1,00,000). English text only.
   - A currency whose symbol is shared with another currency (for example $ for USD, CAD and AUD) is shown
     with its code, so the amount is never ambiguous. Other currencies use their own symbol.
   - Decimal places come from the currency (JPY 0, most 2, KWD / BHD / OMR / JOD 3). */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.locale = function () {
    var d = Y.state && Y.state.data;
    var cc = d && d.household && d.household.country;
    return Y.isCountryCode && Y.isCountryCode(cc) ? 'en-' + cc : 'en';
  };

  var narrowCache = {}, sharedCache = null;
  // Where a symbol is used by several currencies, the common meaning keeps the symbol. Any other currency shows its code.
  var PRIMARY = { '$': 'USD', '£': 'GBP', '€': 'EUR', '¥': 'JPY' };
  function narrowSymbol(code) {
    if (narrowCache[code] !== undefined) return narrowCache[code];
    try {
      narrowCache[code] = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
        .formatToParts(1).filter(function (p) { return p.type === 'currency'; })[0].value;
    } catch (e) { narrowCache[code] = code; }
    return narrowCache[code];
  }
  function sharedCounts() {
    if (sharedCache) return sharedCache;
    var count = {};
    (Y.CURRENCY_CODES || []).forEach(function (c) { var s = narrowSymbol(c); count[s] = (count[s] || 0) + 1; });
    sharedCache = count;
    return count;
  }
  Y.currencyDisplay = function (code) {
    var s = narrowSymbol(code);
    var shared = sharedCounts()[s] > 1;
    return shared && PRIMARY[s] !== code ? 'code' : 'narrowSymbol';
  };

  var fmtCache = {};
  // Currency formatter for the active household’s locale.
  Y.fmt = function (code) {
    var key = Y.locale() + '|' + code;
    if (!fmtCache[key]) {
      try {
        fmtCache[key] = new Intl.NumberFormat(Y.locale(), { style: 'currency', currency: code, currencyDisplay: Y.currencyDisplay(code) });
      } catch (e) {
        fmtCache[key] = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' });
      }
    }
    return fmtCache[key];
  };
  Y.symbolOf = function (code) { return narrowSymbol(code); };

  // Plain numbers (rates, counts, percentages) with fixed decimals, in the household’s locale.
  var numCache = {};
  Y.formatNumber = function (value, decimals) {
    var key = Y.locale() + '|' + (decimals || 0);
    if (!numCache[key]) numCache[key] = new Intl.NumberFormat(Y.locale(), { minimumFractionDigits: decimals || 0, maximumFractionDigits: decimals || 0 });
    return numCache[key].format(value);
  };

  // Dates: stored as ISO calendar days, shown in the household’s locale.
  var dateCache = {};
  Y.dateLabel = function (iso) {
    var key = Y.locale();
    if (!dateCache[key]) dateCache[key] = new Intl.DateTimeFormat(Y.locale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return dateCache[key].format(new Date(iso + 'T00:00:00Z'));
  };
  Y.nowLabel = function () {
    return new Date().toLocaleString(Y.locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
})();
