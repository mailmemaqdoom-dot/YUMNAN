/* YUMNAN screens: shared UI primitives, role-based home, money, budgets and savings.
   Every amount shows its original currency. Household totals are in the Master Currency and say so. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc;
  var S = (Y.screens = Y.screens || {});

  /* ---------- primitives ---------- */
  Y.progress = function (pct, tone) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    return '<div class="progress' + (tone === 'over' ? ' is-over' : '') + '" role="img" aria-label="' + pct + ' percent"><span data-pct="' + pct + '"></span></div>';
  };
  Y.ring = function (pct, label, tone) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    return '<figure class="ring ring-' + (tone || 'olive') + '" role="img" aria-label="' + E(label) + ': ' + pct + ' percent">' +
      '<svg viewBox="0 0 120 120" aria-hidden="true">' +
      '<circle class="ring-track" cx="60" cy="60" r="46" fill="none" stroke-width="12" pathLength="100"/>' +
      '<circle class="ring-fill" cx="60" cy="60" r="46" fill="none" stroke-width="12" stroke-linecap="round" pathLength="100" stroke-dasharray="100 100" transform="rotate(-90 60 60)" data-ring="' + pct + '"/>' +
      '<text class="ring-text" x="60" y="67" text-anchor="middle">' + pct + '%</text></svg>' +
      '<figcaption>' + E(label) + '</figcaption></figure>';
  };
  Y.kpi = function (label, value, opts) {
    opts = opts || {};
    return '<div class="kpi"><span class="eyebrow">' + E(label) + '</span>' +
      '<span class="kpi-value' + (opts.tone ? ' is-' + opts.tone : '') + '" data-count="' + value + '" data-kind="' + (opts.signed ? 'signed' : 'money') + '">' + E(opts.signed ? (value < 0 ? '−' : '+') + Y.money(Math.abs(value)) : Y.money(value)) + '</span>' +
      (opts.sub ? '<span class="small muted">' + E(opts.sub) + '</span>' : '') + '</div>';
  };
  Y.barsSvg = function (rows, aKey, bKey, aLabel, bLabel) {
    var W = 360, H = 190, base = 150, top = 14, max = 1;
    rows.forEach(function (r) { max = Math.max(max, r[aKey], r[bKey]); });
    var slot = W / rows.length, bw = Math.min(16, slot * 0.28), out = '';
    rows.forEach(function (r, i) {
      var cx = slot * i + slot / 2, ha = (r[aKey] / max) * (base - top), hb = (r[bKey] / max) * (base - top);
      out += '<g><title>' + E(r.label) + ': ' + E(aLabel) + ' ' + E(Y.money(r[aKey])) + ', ' + E(bLabel) + ' ' + E(Y.money(r[bKey])) + '</title>' +
        '<rect class="bar bar-a" data-grow x="' + (cx - bw - 2).toFixed(1) + '" y="' + (base - ha).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + ha.toFixed(1) + '" rx="5"/>' +
        '<rect class="bar bar-b" data-grow x="' + (cx + 2).toFixed(1) + '" y="' + (base - hb).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + hb.toFixed(1) + '" rx="5"/>' +
        '<text class="axis" x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + E(r.short) + '</text></g>';
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + E(aLabel + ' and ' + bLabel + ' in ' + Y.cur() + ' for the last six months') + '">' + out + '</svg>';
  };
  Y.lineSvg = function (rows, key) {
    var W = 360, H = 170, top = 16, bottom = 146, vals = rows.map(function (r) { return r[key]; });
    var min = Math.min.apply(null, vals) * 0.96, max = Math.max.apply(null, vals) * 1.02, span = max - min || 1;
    var pts = rows.map(function (r, i) {
      var x = rows.length === 1 ? W / 2 : 24 + i * ((W - 48) / (rows.length - 1));
      return { x: x, y: bottom - ((r[key] - min) / span) * (bottom - top), r: r };
    });
    var poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    var dots = pts.map(function (p) {
      return '<circle class="dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5"><title>' + E(p.r.label) + ': ' + E(Y.money(p.r[key])) + '</title></circle>' +
        '<text class="axis" x="' + p.x.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + E(p.r.short) + '</text>';
    }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Household total in ' + E(Y.cur()) + ' over the last six months">' +
      '<polyline class="line" data-line="1" pathLength="1" fill="none" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="' + poly + '"/>' + dots + '</svg>';
  };
  Y.donutSvg = function (slices, total, label) {
    var out = '', acc = 0;
    slices.forEach(function (s, i) {
      var p = total ? (s.value * 100 / total) : 0;
      out += '<circle class="seg seg-' + (i % 6) + '" cx="60" cy="60" r="40" fill="none" stroke-width="18" pathLength="100" stroke-dasharray="' + p.toFixed(2) + ' 100" stroke-dashoffset="' + (-acc).toFixed(2) + '" transform="rotate(-90 60 60)"><title>' + E(s.label) + ': ' + E(Y.money(s.value)) + '</title></circle>';
      acc += p;
    });
    return '<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="' + E(label) + '"><circle class="donut-track" cx="60" cy="60" r="40" fill="none" stroke-width="18"/>' + out + '</svg>';
  };
  Y.card = function (title, body, extra) {
    return '<section class="card ' + (extra || '') + '"><div class="card-head"><h2 class="h-card-title">' + title + '</h2></div>' + body + '</section>';
  };
  Y.chip = function (text, tone) { return '<span class="chip' + (tone ? ' chip-' + tone : '') + '">' + E(text) + '</span>'; };
  Y.empty = function (title, text) { return '<div class="empty"><h3>' + E(title) + '</h3><p>' + E(text) + '</p></div>'; };
  Y.notice = function (text) { return '<div class="notice"><p>' + text + '</p></div>'; };
  Y.unavailable = function (title, text) {
    return '<div class="screen-head"><h1 class="display">' + E(title) + '</h1></div>' +
      '<div class="notice is-warning"><p>' + E(text) + '</p></div>' +
      '<p class="mt18"><a class="btn btn-secondary" href="#/home">Back to Home</a></p>';
  };
  Y.comboHtml = function (id, label, kind, value, hint) {
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label>' +
      '<div class="combo"><input class="input" id="' + id + '" type="text" role="combobox" autocomplete="off" spellcheck="false" aria-autocomplete="list" aria-expanded="false" aria-controls="' + id + '-list" data-combo="' + kind + '" value="' + E(Y.comboLabel(kind, value)) + '" aria-describedby="' + id + '-hint">' +
      '<input type="hidden" id="' + id + '-value" name="' + id + '" value="' + E(value || '') + '">' +
      '<ul class="combo-list" id="' + id + '-list" role="listbox" hidden></ul></div>' +
      '<span class="hint" id="' + id + '-hint">' + hint + '</span></div>';
  };
  Y.accountOptions = function (selected, filter) {
    return Y.state.data.accounts.filter(function (a) { return !filter || filter(a); }).map(function (a) {
      return '<option value="' + E(a.id) + '"' + (a.id === selected ? ' selected' : '') + '>' + E(a.name) + ' · ' + E(a.currency) + '</option>';
    }).join('');
  };
  // Original amount in its own currency, with the Master Currency equivalent beneath when they differ.
  Y.amountBlock = function (minor, code, dateISO, opts) {
    opts = opts || {};
    var orig = Y.moneyIn(minor, code);
    var master = Y.convert(minor, code, Y.cur(), dateISO || Y.isoToday());
    var sameAsMaster = code === Y.cur();
    var eq = sameAsMaster || master === null ? '' :
      '<span class="equiv">≈ ' + E(Y.money(master)) + ' <span class="muted">at the ' + E(Y.cur()) + ' reference rate</span></span>';
    return '<span class="amount-stack' + (opts.tone ? ' is-' + opts.tone : '') + '"><span class="amount ' + (opts.cls || '') + '">' + (opts.prefix || '') + E(orig) + '</span>' + eq + '</span>';
  };
  Y.masterChip = function () {
    return '<span class="master-chip" title="Household reporting currency">Master currency · ' + E(Y.cur()) + '</span>';
  };

  /* ---------- transaction row ---------- */
  Y.txRow = function (t) {
    var showAmt = Y.can('fin_household') || t.memberId === Y.me().id;
    var sign = t.direction === 'in' ? '+' : '−';
    var amt = showAmt ? '<span class="amount ' + (t.direction === 'in' ? 'is-in' : 'is-out') + '">' + sign + E(Y.moneyIn(t.amount, t.currency)) + '</span>' : '<span class="amount">Amount hidden</span>';
    var eq = showAmt && t.currency !== Y.cur() && Y.convert(t.amount, t.currency, Y.cur(), t.date) !== null
      ? '<span class="small muted">≈ ' + E(Y.money(Y.txMaster(t))) + '</span>' : '';
    return '<a class="list-item" href="#/transaction/' + E(t.id) + '"><div class="list-main"><div class="list-title">' + E(t.note || Y.categoryName(t.categoryId)) + '</div>' +
      '<div class="list-sub">' + E(Y.dateLabel(t.date)) + ' · ' + E(Y.categoryName(t.categoryId)) + ' · ' + E(Y.accountName(t.accountId)) + '</div></div>' +
      '<span class="amount-stack right">' + amt + eq + '</span></a>';
  };

})();
