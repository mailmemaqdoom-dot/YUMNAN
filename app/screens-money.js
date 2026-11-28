/* YUMNAN screens: shared UI primitives, role-based home, money, budgets and savings. */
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
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + E(aLabel + ' and ' + bLabel + ' for the last six months') + '">' + out + '</svg>';
  };
  Y.lineSvg = function (rows, key) {
    var W = 360, H = 170, top = 16, bottom = 146, vals = rows.map(function (r) { return r[key]; });
    var min = Math.min.apply(null, vals) * 0.96, max = Math.max.apply(null, vals) * 1.02, span = max - min || 1;
    var pts = rows.map(function (r, i) {
      var x = rows.length === 1 ? W / 2 : 24 + i * ((W - 48) / (rows.length - 1));
      var y = bottom - ((r[key] - min) / span) * (bottom - top);
      return { x: x, y: y, r: r };
    });
    var poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    var dots = pts.map(function (p) {
      return '<circle class="dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5"><title>' + E(p.r.label) + ': ' + E(Y.money(p.r[key])) + '</title></circle>' +
        '<text class="axis" x="' + p.x.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + E(p.r.short) + '</text>';
    }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Household total over the last six months">' +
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
  Y.txRow = function (t) {
    var showAmt = Y.can('fin_household') || t.memberId === Y.me().id;
    var amt = showAmt ? (t.direction === 'in' ? '+' : '−') + Y.money(t.amount) : 'Amount hidden';
    return '<a class="list-item" href="#/transaction/' + E(t.id) + '"><div class="list-main"><div class="list-title">' + E(t.note || Y.categoryName(t.categoryId)) + '</div>' +
      '<div class="list-sub">' + E(Y.dateLabel(t.date)) + ' · ' + E(Y.categoryName(t.categoryId)) + ' · by ' + E(Y.memberName(t.memberId)) + '</div></div>' +
      '<span class="amount ' + (t.direction === 'in' ? 'is-in' : 'is-out') + '">' + amt + '</span></a>';
  };

  /* ---------- home by role ---------- */
  S.home = function () {
    var me = Y.me(), name = me.name, out = '';
    out += '<div class="screen-head"><p class="eyebrow">' + E(Y.monthName(Y.monthPrefix())) + '</p>' +
      '<h1 class="display">' + E(Y.greeting()) + ', ' + E(name) + '</h1>' +
      '<p>' + E(Y.state.data.household.name) + ' · ' + E(me.role) + ' view</p></div>';
    if (Y.can('add_income') || Y.can('add_expense') || Y.can('manage_budgets')) {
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
      if (x.direction === 'out' && x.date.slice(0, 7) === Y.monthPrefix()) cats[x.categoryId] = (cats[x.categoryId] || 0) + x.amount;
    });
    var catRows = Object.keys(cats).map(function (k) { return { label: Y.categoryName(k), value: cats[k] }; }).sort(function (a, b) { return b.value - a.value; });
    var catTotal = catRows.reduce(function (s, r) { return s + r.value; }, 0);
    var legend = catRows.map(function (r, i) { return '<li><span class="swatch seg-' + (i % 6) + '"></span>' + E(r.label) + ' <span class="muted">' + E(Y.money(r.value)) + '</span></li>'; }).join('');
    var accTotal = Y.state.data.accounts.reduce(function (s, a) { return s + Math.max(0, Y.accountBalance(a.id)); }, 0);
    var accBars = Y.state.data.accounts.map(function (a) {
      var b = Math.max(0, Y.accountBalance(a.id));
      return '<div class="split-row"><div class="split-label"><span>' + E(a.name) + '</span><span class="muted">' + E(Y.money(b)) + '</span></div>' + Y.progress(accTotal ? b * 100 / accTotal : 0) + '</div>';
    }).join('');
    var maxCount = 1, counts = Y.state.data.members.map(function (mm) {
      var c = Y.state.data.transactions.filter(function (x) { return x.memberId === mm.id && x.date.slice(0, 7) === Y.monthPrefix(); }).length;
      maxCount = Math.max(maxCount, c); return { m: mm, c: c };
    });
    var contrib = counts.map(function (x) {
      return '<div class="split-row"><div class="split-label"><span>' + E(x.m.name) + '</span><span class="muted">' + x.c + ' entries</span></div>' + Y.progress(x.c * 100 / maxCount) + '</div>';
    }).join('');
    var recent = Y.sortedTx(Y.state.data.transactions).slice(0, 5).map(Y.txRow).join('');
    var activity = Y.can('view_activity') ? Y.card('Household activity', '<div class="list">' + Y.state.data.activity.map(function (a) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(a.text) + '</div><div class="list-sub">' + E(a.when) + '</div></div></div>';
    }).join('') + '</div>') : '';
    var kpis = '<section class="kpis" aria-label="Household at a glance">' +
      Y.kpi('Household money', t.household, { sub: 'Available plus goals' }) +
      Y.kpi('Net this month', net, { signed: true, tone: net >= 0 ? 'ok' : 'out', sub: net >= 0 ? 'More came in than went out' : 'Spending is ahead this month' }) +
      Y.kpi('Income this month', m.income) + Y.kpi('Spent this month', m.expense) + '</section>';
    return kpis +
      '<div class="dash-two">' +
        Y.card('Income and spending', Y.barsSvg(series, 'income', 'expense', 'Income', 'Spending') +
          '<div class="legend"><span><span class="swatch bar-a-sw"></span>Income</span><span><span class="swatch bar-b-sw"></span>Spending</span></div>') +
        Y.card('This month at a glance', '<div class="rings">' + Y.ring(bud.pct, 'Budget used', bud.pct > 100 ? 'out' : 'olive') + Y.ring(sav.pct, 'Savings goals', 'clay') + '</div>' +
          '<p class="small muted mt10">Budgets: ' + E(Y.money(bud.spent)) + ' of ' + E(Y.money(bud.budgeted)) + ' used. Goals: ' + E(Y.money(sav.saved)) + ' saved toward ' + E(Y.money(sav.target)) + '.</p>') +
      '</div>' +
      '<div class="dash-three">' +
        Y.card('Spending by category', catTotal ? '<div class="donut-wrap">' + Y.donutSvg(catRows, catTotal, 'Spending by category this month') + '<ul class="legend-list">' + legend + '</ul></div>' : Y.empty('Nothing spent yet', 'Spending by category appears here.')) +
        Y.card('Where the money sits', accBars) +
        Y.card('Recording activity', contrib + '<p class="small muted mt10">Counts show who is keeping records up to date. They are not a comparison of spending.</p>') +
      '</div>' +
      Y.card('Financial progress over time', Y.lineSvg(series, 'total') + '<p class="small muted mt10">History shown is illustrative for this demonstration.</p>') +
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
    own.forEach(function (t) { if (t.direction === 'in') inT += t.amount; else outT += t.amount; });
    var recent = Y.sortedTx(Y.visibleTx()).slice(0, 5).map(Y.txRow).join('');
    return '<section class="kpis">' + Y.kpi('Your income this month', inT) + Y.kpi('Your expenses this month', outT) + '</section>' +
      Y.notice('Household totals aren’t part of your view. The Owner decides what you can see. Your own entries always show here.') +
      '<section class="mt18"><div class="card-head"><h2 class="h-card-title">Your recent entries</h2><a href="#/money">All</a></div><div class="list">' + (recent || Y.empty('Nothing yet', 'Add an expense to start your record.')) + '</div></section>';
  };

  /* ---------- money ---------- */
  S.money = function () {
    var accounts = '';
    if (Y.can('fin_household')) {
      accounts = Y.state.data.accounts.map(function (a) {
        return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(a.name) + '</div><div class="list-sub">' + E(a.type) + '</div></div><span class="amount">' + E(Y.money(Y.accountBalance(a.id))) + '</span></div>';
      }).join('');
      accounts = '<section class="mt18"><h2 class="h-card-title">Accounts</h2><div class="list">' + accounts + '</div></section>';
    } else {
      accounts = '<p class="small muted mt14">Account balances aren’t part of your view.</p>';
    }
    var list = Y.sortedTx(Y.visibleTx());
    var txs = list.map(Y.txRow).join('');
    var add = (Y.can('add_income') || Y.can('add_expense')) ? '<a class="btn btn-primary btn-small" href="#/money/new?type=' + (Y.can('add_expense') ? 'out' : 'in') + '">Add entry</a>' : '';
    var note = Y.can('view_tx') ? '' : '<p class="small muted mt14">You see your own entries. The Owner decides whether you can see everyone’s.</p>';
    return '<div class="screen-head row"><div><h1 class="display">Money</h1><p>Income, spending and moves between accounts.</p></div>' + add + '</div>' +
      accounts +
      '<section class="mt18"><h2 class="h-card-title">Transactions</h2><div class="list">' + (txs || Y.empty('No transactions yet', 'Add income or an expense to get started.')) + '</div>' + note + '</section>';
  };

  S.moneyNew = function (params) {
    var type = params.type === 'in' || params.type === 'transfer' ? params.type : 'out';
    if ((type === 'in' && !Y.can('add_income')) || (type === 'out' && !Y.can('add_expense')) || (type === 'transfer' && !Y.can('add_expense'))) {
      return Y.unavailable('Not available for your role', 'Your role can’t record this kind of entry. The Owner can change this in Household permissions.');
    }
    var seg = [['in', 'Income'], ['out', 'Expense'], ['transfer', 'Move money']].map(function (s) {
      var on = s[0] === type;
      return '<a class="btn btn-small ' + (on ? 'btn-primary' : 'btn-secondary') + '" href="#/money/new?type=' + s[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + s[1] + '</a>';
    }).join('');
    var accOpts = Y.state.data.accounts.map(function (a) { return '<option value="' + E(a.id) + '">' + E(a.name) + '</option>'; }).join('');
    var common = '<div class="field"><label for="new-amount">Amount</label><input class="input" id="new-amount" name="amount" type="text" inputmode="decimal" autocomplete="off" required aria-describedby="new-amount-hint" placeholder="0.00"><span class="hint" id="new-amount-hint">Enter the amount in ' + E(Y.cur()) + '.</span></div>' +
      '<div class="field"><label for="new-date">Date</label><input class="input" id="new-date" name="date" type="date" value="' + E(Y.isoToday()) + '" required></div>' +
      '<div class="field"><label for="new-note">Note (optional)</label><input class="input" id="new-note" name="note" type="text" maxlength="120" autocomplete="off"></div>';
    var body;
    if (type === 'transfer') {
      var targets = '<optgroup label="Accounts">' + accOpts + '</optgroup><optgroup label="Savings goals">' + Y.state.data.goals.map(function (g) { return '<option value="goal:' + E(g.id) + '">' + E(g.name) + '</option>'; }).join('') + '</optgroup>';
      body = '<div class="field"><label for="new-from">From</label><select class="input" id="new-from" name="from" required>' + accOpts.replace(/value="/g, 'value="account:') + '</select></div>' +
        '<div class="field"><label for="new-to">To</label><select class="input" id="new-to" name="to" required>' + targets + '</select><span class="hint">Moving money into a goal sets it aside. It is not spending.</span></div>' + common;
    } else {
      var cats = Y.state.data.categories.filter(function (c) { return c.kind === type; }).map(function (c) { return '<option value="' + E(c.id) + '">' + E(c.name) + '</option>'; }).join('');
      body = '<div class="field"><label for="new-account">Account</label><select class="input" id="new-account" name="account" required>' + accOpts + '</select></div>' +
        '<div class="field"><label for="new-category">Category</label><select class="input" id="new-category" name="category" required>' + cats + '</select></div>' + common;
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / New entry</p><h1 class="display">' + (type === 'in' ? 'Add income' : type === 'out' ? 'Add expense' : 'Move money') + '</h1></div>' +
      '<div class="sheet"><div class="segmented" role="group" aria-label="Entry type">' + seg + '</div>' +
      '<form id="form-entry" data-type="' + type + '" novalidate>' + body + '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt12"><button class="btn btn-primary" type="submit">Save in demo</button><a class="btn btn-secondary" href="#/money">Cancel</a></div></form></div>' +
      '<p class="small muted note-center mt14">Demo entries show how recording works. Nothing is saved to a real account.</p>';
  };

  S.transaction = function (id) {
    var t = Y.find(Y.state.data.transactions, id);
    if (!t || !(Y.visibleTx().indexOf(t) >= 0)) return Y.unavailable('Not available', 'This entry isn’t in your view.');
    var canEdit = Y.canEditTx(t), showAmt = Y.can('fin_household') || t.memberId === Y.me().id;
    var cats = Y.state.data.categories.filter(function (c) { return c.kind === t.direction; }).map(function (c) {
      return '<option value="' + E(c.id) + '"' + (c.id === t.categoryId ? ' selected' : '') + '>' + E(c.name) + '</option>';
    }).join('');
    var edit = canEdit
      ? '<section class="card"><h2 class="h-card-title">Edit this entry</h2><form id="form-tx-edit" data-id="' + E(id) + '" novalidate>' +
        '<div class="field"><label for="tx-note">Note</label><input class="input" id="tx-note" name="note" type="text" maxlength="120" value="' + E(t.note || '') + '"></div>' +
        '<div class="field"><label for="tx-cat">Category</label><select class="input" id="tx-cat" name="category">' + cats + '</select></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Save changes in demo</button></form></section>'
      : '<p class="small muted mt14">You can’t edit this entry with your role.</p>';
    var confirm = Y.state.confirm === 'tx:' + id;
    var del = canEdit ? (confirm
      ? '<div class="row-wrap"><button class="btn btn-primary btn-small" type="button" data-action="confirm-delete" data-id="' + E(id) + '">Yes, delete in demo</button><button class="btn btn-secondary btn-small" type="button" data-action="cancel">Keep it</button></div>'
      : '<button class="btn btn-secondary btn-small" type="button" data-action="ask-delete" data-id="' + E(id) + '">Delete entry</button>') : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / Entry</p><h1 class="display">' + E(t.note || Y.categoryName(t.categoryId)) + '</h1></div>' +
      '<section class="card"><div class="grid-2"><div><div class="eyebrow">Amount</div><div class="amount amt-lg ' + (t.direction === 'in' ? 'is-in' : 'is-out') + '">' + (showAmt ? (t.direction === 'in' ? '+' : '−') + E(Y.money(t.amount)) : 'Hidden') + '</div></div>' +
      '<div><div class="eyebrow">Date</div><div>' + E(Y.dateLabel(t.date)) + '</div></div>' +
      '<div><div class="eyebrow">Category</div><div>' + E(Y.categoryName(t.categoryId)) + '</div></div>' +
      '<div><div class="eyebrow">Recorded by</div><div>' + E(Y.memberName(t.memberId)) + '</div></div></div></section>' +
      '<section class="mt14">' + edit + '</section>' +
      (del ? '<section class="card mt14"><h2 class="h-card-title">Delete</h2><p class="small muted">Deleting removes it from the demo totals only.</p>' + del + '</section>' : '');
  };

  /* ---------- budgets ---------- */
  function budgetStatus(pct) { return pct > 100 ? 'Over this month’s plan' : pct >= 80 ? 'Close to the limit' : 'On track'; }
  S.budgets = function () {
    var showAmt = Y.can('fin_household') || Y.can('manage_budgets');
    var sum = Y.budgetSummary();
    var rows = Y.state.data.budgets.map(function (b) {
      var s = Y.categorySpent(b.categoryId), pct = b.amount ? s * 100 / b.amount : 0;
      var detail = showAmt ? Y.money(Math.abs(b.amount - s)) + (s <= b.amount ? ' left' : ' over') : Math.round(pct) + '% used';
      return '<a class="list-item" href="#/budgets/' + E(b.id) + '"><div class="list-main"><div class="list-title">' + E(Y.categoryName(b.categoryId)) + '</div>' +
        Y.progress(pct, pct > 100 ? 'over' : '') + '<div class="list-sub">' + E(budgetStatus(pct)) + ' · ' + E(detail) + '</div></div></a>';
    }).join('');
    var top = showAmt ? '<div class="grid-2"><div><div class="eyebrow">Planned</div><div class="amount h-card">' + E(Y.money(sum.budgeted)) + '</div></div><div><div class="eyebrow">Used so far</div><div class="amount h-card">' + E(Y.money(sum.spent)) + '</div></div></div>' : '';
    return '<div class="screen-head"><p class="eyebrow">' + E(Y.monthName(Y.monthPrefix())) + '</p><h1 class="display">Budgets</h1><p>How much of each plan has been used this month.</p></div>' +
      '<section class="card"><div class="rings">' + Y.ring(sum.pct, 'Budget used', sum.pct > 100 ? 'out' : 'olive') + '</div>' + top + '</section>' +
      '<div class="list mt14">' + rows + '</div>' +
      '<p class="small muted mt14">Budgets are for planning. Going over a plan is information, not a failure.</p>';
  };

  S.budget = function (id) {
    var b = Y.find(Y.state.data.budgets, id);
    if (!b) return Y.unavailable('Not found', 'That budget isn’t in the demo.');
    var s = Y.categorySpent(b.categoryId), pct = b.amount ? s * 100 / b.amount : 0;
    var rows = Y.sortedTx(Y.visibleTx().filter(function (t) { return t.categoryId === b.categoryId && t.direction === 'out'; })).map(Y.txRow).join('');
    var edit = Y.can('manage_budgets')
      ? '<section class="card"><h2 class="h-card-title">Change this plan</h2><form id="form-budget" data-id="' + E(id) + '" novalidate>' +
        '<div class="field"><label for="bud-amount">Monthly amount (' + E(Y.cur()) + ')</label><input class="input" id="bud-amount" name="amount" type="text" inputmode="decimal" value="' + E((b.amount / Math.pow(10, Y.digits())).toFixed(Y.digits())) + '" required></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Save in demo</button></form></section>'
      : '<p class="small muted mt14">Only people who manage budgets can change this plan.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/budgets">Budgets</a> / ' + E(Y.categoryName(b.categoryId)) + '</p><h1 class="display">' + E(Y.categoryName(b.categoryId)) + '</h1></div>' +
      '<section class="card">' + Y.progress(pct, pct > 100 ? 'over' : '') + '<p class="small muted mt10">' + E(budgetStatus(pct)) + '</p>' +
      (Y.can('fin_household') || Y.can('manage_budgets') ? '<p class="mt10">Spent ' + E(Y.money(s)) + ' of ' + E(Y.money(b.amount)) + '</p>' : '') + '</section>' +
      '<section class="mt14">' + edit + '</section>' +
      '<section class="mt14"><h2 class="h-card-title">Entries</h2><div class="list">' + (rows || Y.empty('Nothing here yet', 'Entries in this category show here.')) + '</div></section>';
  };

  /* ---------- savings ---------- */
  S.savings = function () {
    var showAmt = Y.can('fin_household');
    var rows = Y.state.data.goals.map(function (g) {
      var p = Y.goalProgress(g.id), pct = g.target ? p * 100 / g.target : 0;
      var sub = showAmt ? Y.money(p) + (g.target ? ' of ' + Y.money(g.target) : '') : Math.round(pct) + '% reached';
      return '<a class="list-item" href="#/savings/' + E(g.id) + '"><div class="list-main"><div class="list-title">' + E(g.name) + '</div>' + Y.progress(pct) +
        '<div class="list-sub">' + E(sub) + (g.status === 'completed' ? ' · Reached' : '') + '</div></div></a>';
    }).join('');
    return '<div class="screen-head row"><div><h1 class="display">Savings</h1><p>Money set aside for what you are planning for.</p></div>' +
      (Y.can('manage_goals') ? '<a class="btn btn-primary btn-small" href="#/savings/new">New goal</a>' : '') + '</div>' +
      '<div class="list">' + (rows || Y.empty('No goals yet', 'Name something you are saving for.')) + '</div>' +
      '<p class="small muted mt14">Savings goals are allocations within household money. They aren’t separate bank accounts.</p>';
  };

  S.goal = function (id) {
    var g = Y.find(Y.state.data.goals, id);
    if (!g) return Y.unavailable('Not found', 'That goal isn’t in the demo.');
    var p = Y.goalProgress(g.id), pct = g.target ? p * 100 / g.target : 0;
    var history = Y.state.data.transfers.filter(function (x) { return (x.to.type === 'goal' && x.to.id === id) || (x.from.type === 'goal' && x.from.id === id); })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) {
        var into = x.to.type === 'goal' && x.to.id === id;
        return '<div class="list-item static"><div class="list-main"><div class="list-title">' + (into ? 'Added' : 'Withdrawn') + '</div><div class="list-sub">' + E(Y.dateLabel(x.date)) + '</div></div><span class="amount ' + (into ? 'is-in' : 'is-out') + '">' + (Y.can('fin_household') ? (into ? '+' : '−') + E(Y.money(x.amount)) : 'Hidden') + '</span></div>';
      }).join('');
    var life = '';
    if (Y.can('manage_goals')) {
      if (g.status === 'active' && g.target && p >= g.target) life += '<button class="btn btn-secondary btn-small" type="button" data-action="goal-complete" data-id="' + E(id) + '">Mark as reached</button> ';
      if (g.status === 'completed') life += '<button class="btn btn-secondary btn-small" type="button" data-action="goal-reopen" data-id="' + E(id) + '">Keep saving</button> ';
      if (g.status !== 'archived' && p === 0) life += '<button class="btn btn-secondary btn-small" type="button" data-action="goal-archive" data-id="' + E(id) + '">Archive goal</button>';
    }
    var move = Y.can('manage_goals')
      ? '<section class="card"><h2 class="h-card-title">Move money</h2><form id="form-goal-move" data-id="' + E(id) + '" novalidate>' +
        '<div class="field"><label for="gm-type">Direction</label><select class="input" id="gm-type" name="direction"><option value="add">Add to this goal</option><option value="withdraw">Take out of this goal</option></select></div>' +
        '<div class="field"><label for="gm-account">Account</label><select class="input" id="gm-account" name="account">' + Y.state.data.accounts.map(function (a) { return '<option value="' + E(a.id) + '">' + E(a.name) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="gm-amount">Amount (' + E(Y.cur()) + ')</label><input class="input" id="gm-amount" name="amount" type="text" inputmode="decimal" placeholder="0.00"><span class="hint">Withdrawals can’t be more than what is saved.</span></div>' +
        '<div class="field"><label for="gm-date">Date</label><input class="input" id="gm-date" name="date" type="date" value="' + E(Y.isoToday()) + '" required></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit"' + (g.status === 'archived' ? ' disabled' : '') + '>Save in demo</button></form></section>'
      : '<p class="small muted mt14">Only people who manage savings goals can move money in and out.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / Goal</p><h1 class="display">' + E(g.name) + '</h1>' + (g.status === 'completed' ? '<p>' + Y.chip('Reached') + '</p>' : '') + '</div>' +
      '<section class="card">' + (Y.can('fin_household') ? '<div class="grid-2"><div><div class="eyebrow">Saved so far</div><div class="amount h-card">' + E(Y.money(p)) + '</div></div><div><div class="eyebrow">Target</div><div class="amount h-card">' + (g.target ? E(Y.money(g.target)) : 'Open-ended') + '</div></div></div>' : '') +
        (g.target ? '<div class="mt14">' + Y.progress(pct) + '</div><p class="small muted mt10">' + Math.round(pct) + '% of the way there</p>' : '') + (life ? '<div class="row-wrap mt14">' + life + '</div>' : '') + '</section>' +
      '<section class="mt14">' + move + '</section>' +
      '<section class="mt14"><h2 class="h-card-title">History</h2><div class="list">' + (history || Y.empty('No moves yet', 'Money moved into this goal appears here.')) + '</div></section>';
  };

  S.goalNew = function () {
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / New goal</p><h1 class="display">New savings goal</h1><p>Give it a name. A target is optional.</p></div>' +
      '<div class="sheet"><form id="form-goal-new" novalidate>' +
      '<div class="field"><label for="ng-name">Name</label><input class="input" id="ng-name" name="name" type="text" maxlength="80" required><span class="hint">For example: School supplies, Holiday, Emergency fund.</span></div>' +
      '<div class="field"><label for="ng-target">Target (' + E(Y.cur()) + ', optional)</label><input class="input" id="ng-target" name="target" type="text" inputmode="decimal" placeholder="0.00"></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap"><button class="btn btn-primary" type="submit">Create goal in demo</button><a class="btn btn-secondary" href="#/savings">Cancel</a></div></form></div>';
  };
})();
