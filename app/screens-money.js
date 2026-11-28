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

  /* ---------- home by role ---------- */
  S.home = function () {
    var me = Y.me(), out = '';
    out += '<div class="screen-head"><p class="eyebrow">' + E(Y.monthName(Y.monthPrefix())) + '</p>' +
      '<h1 class="display">' + E(Y.greeting()) + ', ' + E(me.name) + '</h1>' +
      '<p>' + E(Y.state.data.household.name) + ' · ' + E(me.role) + ' view</p></div>';
    if (Y.can('add_income') || Y.can('add_expense')) {
      out += '<div class="row-wrap quick">' +
        (Y.can('add_income') ? '<a class="btn btn-primary btn-small" href="#/money/new?type=in">Add income</a>' : '') +
        (Y.can('add_expense') ? '<a class="btn btn-secondary btn-small" href="#/money/new?type=out">Add expense</a>' : '') +
        (Y.can('add_expense') ? '<a class="btn btn-secondary btn-small" href="#/money/new?type=transfer">Move money</a>' : '') +
        '</div>';
    }
    if (Y.can('fin_household')) out += Y.homeHousehold();
    else if (Y.can('dash_household')) out += Y.homeLimited();
    else out += Y.homeMember();
    out += Y.momentsTeaser();
    return out;
  };

  Y.homeHousehold = function () {
    var t = Y.totals(), m = Y.monthTotals(Y.state.data.transactions), net = m.income - m.expense;
    var series = Y.monthSeries(), bud = Y.budgetSummary(), sav = Y.savingsSummary();
    var cats = {};
    Y.state.data.transactions.forEach(function (x) {
      if (x.direction === 'out' && x.date.slice(0, 7) === Y.monthPrefix()) cats[x.categoryId] = (cats[x.categoryId] || 0) + Y.txMaster(x);
    });
    var catRows = Object.keys(cats).map(function (k) { return { label: Y.categoryName(k), value: cats[k] }; }).sort(function (a, b) { return b.value - a.value; });
    var catTotal = catRows.reduce(function (s, r) { return s + r.value; }, 0);
    var legend = catRows.map(function (r, i) { return '<li><span class="swatch seg-' + (i % 6) + '"></span>' + E(r.label) + ' <span class="muted">' + E(Y.money(r.value)) + '</span></li>'; }).join('');
    var accTotal = Y.state.data.accounts.reduce(function (s, a) { return s + Math.max(0, Y.accountMaster(a)); }, 0);
    var accRows = Y.state.data.accounts.map(function (a) {
      var mv = Y.accountMaster(a), share = accTotal ? Math.max(0, mv) * 100 / accTotal : 0;
      var rate = a.currency === Y.cur() ? '' : (Y.rate(a.currency, Y.cur(), Y.isoToday()) || 0).toFixed(4);
      return '<details class="acct-row"><summary><span class="split-label"><span>' + E(a.name) + '</span><span class="muted">' + E(Y.money(mv)) + '</span></span>' + Y.progress(share) + '</summary>' +
        '<div class="acct-detail"><div class="row"><span class="small muted">Original balance</span><span class="amount">' + E(Y.moneyIn(Y.accountBalance(a.id), a.currency)) + '</span></div>' +
        (a.currency === Y.cur() ? '<p class="small muted mt8">Already in the Master Currency.</p>' :
          '<div class="row mt8"><span class="small muted">Converted at ' + E(Y.dateLabel(Y.isoToday())) + '</span><span class="amount">' + E(Y.money(mv)) + '</span></div>' +
          '<p class="small muted mt8">Rate used: 1 ' + E(a.currency) + ' = ' + rate + ' ' + E(Y.cur()) + ' (' + E(Y.RATE_PROVIDER) + ')</p>') +
        '<a class="small" href="#/account/' + E(a.id) + '">Account details</a></div></details>';
    }).join('');
    var contrib = Y.state.data.members.map(function (mm) {
      var c = Y.state.data.transactions.filter(function (x) { return x.memberId === mm.id && x.date.slice(0, 7) === Y.monthPrefix(); }).length;
      return { m: mm, c: c };
    });
    var maxCount = Math.max.apply(null, contrib.map(function (x) { return x.c; }).concat([1]));
    var contribHtml = contrib.map(function (x) {
      return '<div class="split-row"><div class="split-label"><span>' + E(x.m.name) + '</span><span class="muted">' + x.c + ' entries</span></div>' + Y.progress(x.c * 100 / maxCount) + '</div>';
    }).join('');
    var recent = Y.sortedTx(Y.state.data.transactions).slice(0, 5).map(Y.txRow).join('');
    var activity = Y.can('view_activity') ? Y.card('Household activity', '<div class="list">' + Y.state.data.activity.map(function (a) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(a.text) + '</div><div class="list-sub">' + E(a.when) + '</div></div></div>';
    }).join('') + '</div>') : '';
    var kpis = '<section class="card master-card"><div class="card-head"><span>' + Y.masterChip() + '</span><a href="#/exchange">Exchange and rates</a></div>' +
      '<p class="small muted">Household figures are converted into ' + E(Y.cur()) + ' at each transaction’s own reference rate. Expand an account below to see its original amount.</p></section>' +
      '<section class="kpis" aria-label="Household at a glance">' +
      Y.kpi('Household money', t.household, { sub: 'Available plus goals, ' + Y.cur() }) +
      Y.kpi('Net this month', net, { signed: true, tone: net >= 0 ? 'ok' : 'out', sub: net >= 0 ? 'More came in than went out' : 'Spending is ahead this month' }) +
      Y.kpi('Income this month', m.income, { sub: 'All currencies, converted' }) + Y.kpi('Spent this month', m.expense, { sub: 'All currencies, converted' }) + '</section>';
    return kpis +
      '<div class="dash-two">' +
        Y.card('Income and spending', Y.barsSvg(series, 'income', 'expense', 'Income', 'Spending') +
          '<div class="legend"><span><span class="swatch bar-a-sw"></span>Income</span><span><span class="swatch bar-b-sw"></span>Spending</span></div>') +
        Y.card('This month at a glance', '<div class="rings">' + Y.ring(bud.pct, 'Budget used', bud.pct > 100 ? 'out' : 'olive') + Y.ring(sav.pct, 'Savings goals', 'clay') + '</div>' +
          '<p class="small muted mt10">Budgets: ' + E(Y.money(bud.spent)) + ' of ' + E(Y.money(bud.budgeted)) + ' used. Goals: ' + E(Y.money(sav.saved)) + ' saved toward ' + E(Y.money(sav.target)) + '.</p>') +
      '</div>' +
      '<div class="dash-three">' +
        Y.card('Spending by category', catTotal ? '<div class="donut-wrap">' + Y.donutSvg(catRows, catTotal, 'Spending by category this month') + '<ul class="legend-list">' + legend + '</ul></div>' : Y.empty('Nothing spent yet', 'Spending by category appears here.')) +
        Y.card('Where the money sits', '<p class="small muted mb10">Each account is shown in its own currency first.</p>' + accRows) +
        Y.card('Recording activity', contribHtml + '<p class="small muted mt10">Counts show who is keeping records up to date. They are not a comparison of spending.</p>') +
      '</div>' +
      Y.card('Financial progress over time', Y.lineSvg(series, 'total') + '<p class="small muted mt10">History is illustrative for this demonstration, shown in ' + E(Y.cur()) + '.</p>') +
      '<section class="mt18" aria-labelledby="h-recent"><div class="card-head"><h2 class="h-card-title" id="h-recent">Recent transactions</h2><a href="#/money">All</a></div><div class="list">' + (recent || Y.empty('Nothing recorded yet', 'Income and expenses appear here.')) + '</div></section>' +
      (activity ? '<div class="mt18">' + activity + '</div>' : '');
  };

  Y.homeLimited = function () {
    var bud = Y.state.data.budgets.map(function (b) {
      var pct = b.amount ? Y.categorySpent(b.categoryId) * 100 / b.amount : 0;
      var status = pct > 100 ? 'Over the planned amount' : pct >= 80 ? 'Close to the plan' : 'On track';
      return '<div class="split-row"><div class="split-label"><span>' + E(Y.categoryName(b.categoryId)) + '</span><span class="muted">' + E(status) + '</span></div>' + Y.progress(pct, pct > 100 ? 'over' : '') + '</div>';
    }).join('');
    var goals = Y.state.data.goals.filter(function (g) { return g.target; }).map(function (g) {
      var pct = Y.goalProgress(g.id) * 100 / g.target;
      return '<div class="split-row"><div class="split-label"><span>' + E(g.name) + '</span><span class="muted">' + Math.round(pct) + '% reached</span></div>' + Y.progress(pct) + '</div>';
    }).join('');
    return Y.notice('Amounts and balances aren’t part of your view. You can see how the household’s plans are progressing.') +
      '<div class="dash-two mt18">' + Y.card('Budgets', bud) + Y.card('Savings goals', goals) + '</div>';
  };

  Y.homeMember = function () {
    var own = Y.ownEntriesThisMonth(), inT = 0, outT = 0;
    own.forEach(function (t) { if (t.direction === 'in') inT += Y.txMaster(t); else outT += Y.txMaster(t); });
    var recent = Y.sortedTx(Y.visibleTx()).slice(0, 5).map(Y.txRow).join('');
    return '<section class="kpis">' + Y.kpi('Your income this month', inT, { sub: 'In ' + Y.cur() }) + Y.kpi('Your expenses this month', outT, { sub: 'In ' + Y.cur() }) + '</section>' +
      Y.notice('Household totals aren’t part of your view. The Owner decides what you can see. Your own entries always show here, in the currency they were recorded in.') +
      '<section class="mt18"><div class="card-head"><h2 class="h-card-title">Your recent entries</h2><a href="#/money">All</a></div><div class="list">' + (recent || Y.empty('Nothing yet', 'Add an expense to start your record.')) + '</div></section>';
  };
})();
