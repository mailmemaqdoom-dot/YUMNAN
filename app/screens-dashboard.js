/* YUMNAN dashboard (Phase 4): the household financial overview, by role and period. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function kpiLink(label, value, href, sub, tone) {
    return '<a class="kpi kpi-link' + (tone ? ' is-' + tone : '') + '" href="' + href + '"><span class="eyebrow">' + E(label) + '</span>' +
      '<span class="kpi-value" data-count="' + value + '" data-kind="money">' + E(Y.money(value)) + '</span>' +
      (sub ? '<span class="small muted">' + E(sub) + '</span>' : '') + '</a>';
  }
  function periodControl() {
    var p = Y.dash(), modes = [['today', 'Today'], ['week', '7 days'], ['month', 'Month'], ['custom', 'Custom']];
    var seg = modes.map(function (m) {
      var on = p.mode === m[0];
      return '<button class="period-btn' + (on ? ' is-on' : '') + '" type="button" data-action="dash-mode" data-value="' + m[0] + '" aria-pressed="' + on + '">' + m[1] + '</button>';
    }).join('');
    var nav = '';
    if (p.mode === 'month') {
      var r = Y.periodRange();
      nav = '<div class="month-nav"><button class="btn btn-secondary btn-icon" type="button" data-action="dash-shift" data-value="1" aria-label="Previous month">‹</button>' +
        '<span class="month-label" aria-live="polite">' + E(r.label) + '</span>' +
        '<button class="btn btn-secondary btn-icon" type="button" data-action="dash-shift" data-value="-1" aria-label="Next month"' + (p.offset === 0 ? ' disabled' : '') + '>›</button></div>';
    }
    var custom = p.mode === 'custom' ? '<form id="form-dash-range" class="range-form" novalidate><label class="sr" for="dr-from">From</label><input class="input input-small" type="date" id="dr-from" name="from" value="' + E(p.from || Y.addDays(Y.isoToday(), -30)) + '"><span class="small muted">to</span><label class="sr" for="dr-to">To</label><input class="input input-small" type="date" id="dr-to" name="to" value="' + E(p.to || Y.isoToday()) + '"><button class="btn btn-secondary btn-small" type="submit">Apply</button></form>' : '';
    return '<div class="period-bar"><div class="segmented period-seg" role="group" aria-label="Period">' + seg + '</div>' + nav + custom + '</div>';
  }

  function insights(flows, series) {
    var out = [];
    var prev = series[series.length - 2];
    if (prev && prev.expense && flows.expense && Y.dash().mode === 'month' && Y.dash().offset === 0) {
      var pct = Math.round((Y.monthTotals(Y.state.data.transactions).expense - prev.expense) * 100 / prev.expense);
      out.push(Math.abs(pct) < 3 ? 'Spending is about the same as last month.' : (pct < 0 ? 'Spending is ' + Math.abs(pct) + '% lower than last month. Nicely steady.' : 'Spending is ' + pct + '% higher than last month, mostly planned costs.'));
    }
    var near = Y.activeBudgets().map(function (b) { return { b: b, pct: Y.budgetAllowance(b) ? Y.categorySpent(b.categoryId) * 100 / Y.budgetAllowance(b) : 0 }; }).filter(function (x) { return x.pct >= 80; })[0];
    if (near) out.push(Y.categoryName(near.b.categoryId) + ' has used ' + Math.round(near.pct) + '% of its plan. The rest of the month can stay comfortable.');
    var g = Y.state.data.goals.filter(function (x) { return x.status === 'active' && x.target; }).map(function (x) { return { g: x, pct: Y.goalProgress(x.id) * 100 / Y.goalTargetMaster(x) }; }).sort(function (a, b) { return b.pct - a.pct; })[0];
    if (g && g.pct > 0) out.push(g.g.name + ' is ' + Math.round(g.pct) + '% of the way there.');
    if (!out.length) out.push(Y.companionLine(null));
    return out.slice(0, 2);
  }

  S.home = function () {
    var me = Y.me(), fin = Y.can('fin_household'), data = Y.state.data;
    var head = '<div class="screen-head dash-head"><div><p class="eyebrow">' + E(Y.VOCAB.home) + ' · ' + E(Y.greetingFor(me.name)) + '</p><h1 class="display">' + E(data.household.name) + '</h1></div>' +
      Y.masterChip() + '</div>' + (Y.dailyTeaser ? Y.dailyTeaser() : '') + Y.declDashboardHtml() + Y.incomeDashboardHtml() + Y.insightsDashboardHtml() + Y.requestsDashboardHtml();
    if (!data.transactions.length) {
      return head + Y.empty('Let’s begin', Y.COPY.firstEntry) +
        '<div class="row-wrap mt14"><a class="btn btn-primary" href="#/money/new?type=in">Add income</a><a class="btn btn-secondary" href="#/money/new?type=out">Add expense</a></div>';
    }
    if (!fin && !Y.can('dash_household')) return head + S.homeMemberV4();
    if (!fin) return head + S.homeViewerV4();
    return head + S.homeFull();
  };

  S.homeFull = function () {
    var r = Y.periodRange(), f = Y.flows(Y.state.data.transactions, r), t = Y.totals();
    var series = Y.monthSeries(), bud = Y.budgetSummary(), sav = Y.savingsSummary();
    var cashSeries = series.map(function (x) { return { label: x.label, short: x.short, net: x.income - x.expense, total: x.net }; });
    cashSeries.forEach(function (x) { x.total = x.net; });
    var net = f.income - f.expense;
    var hero = '<section class="card hero-balance"><div class="hb-row"><div><span class="eyebrow">Household balance</span>' +
      '<a class="hb-value" href="#/money" data-count="' + t.household + '" data-kind="money">' + E(Y.money(t.household)) + '</a>' +
      '<p class="small muted">Available money plus savings, in ' + E(Y.cur()) + ', as of today.</p></div></div></section>';
    var pills = periodControl();
    var kpis = '<section class="kpis kpi-grid">' +
      kpiLink('Income · ' + r.label, f.income, '#/money?type=income&from=' + r.from + '&to=' + r.to, 'Money in, all currencies converted', '') +
      kpiLink('Expenses · ' + r.label, f.expense, '#/money?type=expense&from=' + r.from + '&to=' + r.to, f.refunds ? 'After ' + Y.money(f.refunds) + ' of refunds' : 'Money out, all currencies converted', '') +
      kpiLink('Available budget', bud.available, '#/budgets', Y.activeBudgets().length + ' active plan' + (Y.activeBudgets().length === 1 ? '' : 's') + ' · this month', 'ok') +
      kpiLink('Savings', sav.saved, '#/savings', sav.active + ' active · ' + sav.completed + ' reached', 'ok') + '</section>';
    var cashLine = net >= 0 ? 'More came in than went out in this period.' : 'Spending is ahead of income in this period. Normal around planned bills.';
    var flowCard = Y.card('Income and spending', Y.barsSvg(series, 'income', 'expense', 'Income', 'Spending') +
      '<div class="legend"><span><span class="swatch bar-a-sw"></span>Income</span><span><span class="swatch bar-b-sw"></span>Spending</span></div>');
    var trend = Y.card('Monthly cash flow', Y.lineSvg(cashSeries, 'net') + '<p class="small muted mt10">Net of income and spending each month. ' + E(cashLine) + '</p>');
    var catMap = {};
    // Grouped by category group, so the breakdown stays readable as subcategories grow.
    data().transactions.forEach(function (x) { if (x.kind === 'expense' && Y.inRange(x, r)) { var g = Y.categoryRoot(x.categoryId); catMap[g] = (catMap[g] || 0) + Y.txMaster(x); } });
    var cats = Object.keys(catMap).map(function (k) { return { id: k, label: Y.categoryName(k), value: catMap[k] }; }).sort(function (a, b) { return b.value - a.value; });
    var catTotal = cats.reduce(function (s, c) { return s + c.value; }, 0);
    var catHtml = catTotal ? '<div class="donut-wrap">' + Y.donutSvg(cats, catTotal, 'Spending by category') + '<ul class="legend-list">' +
      cats.slice(0, 6).map(function (c, i) { return '<li><a class="legend-row" href="#/money?cat=' + E(c.id) + '&from=' + r.from + '&to=' + r.to + '"><span class="swatch seg-' + (i % 6) + '"></span><span class="legend-name">' + E(c.label) + '</span><span class="legend-value">' + E(Y.money(c.value)) + '</span></a></li>'; }).join('') +
      '</ul></div>' : Y.empty('Nothing spent in this period', 'Categories appear here as you record spending.');
    var cards1 = '<div class="dash-two">' + flowCard + trend + '</div>' +
      '<div class="dash-two">' + Y.card('Where the money goes', catHtml) + Y.card('Savings progress', S.savingsList()) + '</div>';
    var budgetRows = Y.activeBudgets().map(function (b) {
      var s = Y.categorySpent(b.categoryId, null, b.memberId), pct = Y.budgetAllowance(b) ? s * 100 / Y.budgetAllowance(b) : 0, h = Y.budgetHealth(pct);
      return '<a class="split-row budget-row" href="#/budgets/' + E(b.id) + '"><div class="split-label"><span>' + E(Y.categoryName(b.categoryId)) + '</span><span class="muted small">' + E(h.label) + '</span></div>' +
        Y.progress(pct, h.key === 'over' ? 'over' : '') + '<div class="small muted">' + E(Y.money(Math.max(0, b.amount - s))) + ' left of ' + E(Y.money(b.amount)) + '</div></a>';
    }).join('');
    var upcoming = Y.upcomingCommitments().slice(0, 4).map(function (u) {
      return '<div class="list-item static bill-row"><div class="list-main"><div class="list-title">' + E(u.c.name) + '</div><div class="list-sub">' + E(Y.dateLabel(u.due)) + ' · ' + (u.days === 0 ? 'today' : u.days === 1 ? 'tomorrow' : 'in ' + u.days + ' days') + ' · ' + E(Y.moneyIn(u.c.amount, u.c.currency)) + '</div></div>' +
        (u.paid ? Y.chip('Paid', 'ok') : (Y.can('add_expense') ? '<button class="btn btn-secondary btn-small" type="button" data-action="bill-paid" data-id="' + E(u.c.id) + '">Mark paid</button>' : '')) + '</div>';
    }).join('');
    var recent = Y.sortedTx(Y.visibleTx()).slice(0, 5).map(Y.txRow).join('');
    var activity = Y.can('view_activity') ? '<div class="list">' + Y.visibleEvents().slice(0, 4).map(Y.eventRow).join('') + '</div>' : '';
    var acc = Y.activeAccounts(), accTotal = acc.reduce(function (s, a) { return s + Math.max(0, Y.accountMaster(a)); }, 0);
    var accRows = acc.map(function (a) {
      var mv = Y.accountMaster(a), share = accTotal ? Math.max(0, mv) * 100 / accTotal : 0;
      return '<a class="split-row" href="#/account/' + E(a.id) + '"><div class="split-label"><span>' + E(a.name) + '</span><span class="muted">' + E(Y.money(mv)) + '</span></div>' + Y.progress(share) +
        (a.currency !== Y.cur() ? '<div class="small muted">' + E(Y.moneyIn(Y.accountBalance(a.id), a.currency)) + ' · rate ' + (Y.rate(a.currency, Y.cur()) || 0).toFixed(4) + '</div>' : '') + '</a>';
    }).join('');
    var ins = insights(f, series);
    return hero + pills + kpis +
      (ins.length ? '<section class="insights" aria-label="Insights">' + ins.map(function (x) { return '<p class="insight">' + E(x) + '</p>'; }).join('') + '</section>' : '') +
      cards1 +
      '<div class="dash-two">' + Y.card('Upcoming bills', (upcoming || Y.empty('Nothing due soon', 'Regular bills you add appear here.')) + '<p class="small muted mt10">Planned payments for the next few weeks. Marking one paid records it as an expense.</p>') +
        Y.card('Budget health', (budgetRows || Y.empty('No active budgets', 'Plans you set up appear here.')) + '<a class="small" href="#/budgets">All budgets</a>') + '</div>' +
      '<div class="dash-two">' + Y.card('Accounts', accRows + '<p class="small muted mt10">Each account in its own currency. The Master Currency equivalent is on the right.</p>') +
        Y.card('Recent transactions', '<div class="list">' + (recent || Y.empty('Nothing yet', 'Income and expenses appear here.')) + '</div><a class="small" href="#/money">All transactions</a>') + '</div>' +
      (Y.can('view_activity') ? Y.card('Household activity', activity) : '');
  };
  function data() { return Y.state.data; }

  S.savingsList = function () {
    var rows = Y.state.data.goals.filter(function (g) { return g.status !== 'archived' && g.target; }).slice(0, 4).map(function (g) {
      var pct = Y.goalProgress(g.id) * 100 / Y.goalTargetMaster(g);
      return '<a class="split-row" href="#/savings/' + E(g.id) + '"><div class="split-label"><span>' + Y.goalIcon(g.icon) + ' ' + E(g.name) + '</span><span class="muted small">' + Math.round(pct) + '%</span></div>' + Y.progress(pct) + '</a>';
    }).join('');
    return (rows || Y.empty('No goals yet', Y.COPY.noGoals)) + '<a class="small" href="#/savings">All savings</a>';
  };

  S.homeViewerV4 = function () {
    var bud = Y.activeBudgets().map(function (b) {
      var pct = Y.budgetAllowance(b) ? Y.categorySpent(b.categoryId, null, b.memberId) * 100 / Y.budgetAllowance(b) : 0, h = Y.budgetHealth(pct);
      return '<div class="split-row"><div class="split-label"><span>' + E(Y.categoryName(b.categoryId)) + '</span><span class="muted small">' + E(h.label) + '</span></div>' + Y.progress(pct, h.key === 'over' ? 'over' : '') + '</div>';
    }).join('');
    return periodControl() + Y.notice('Amounts and balances aren’t part of your view. You can see how the household’s plans are progressing.') +
      '<div class="dash-two mt14">' + Y.card('Budget health', bud || Y.empty('No active budgets', 'Plans appear here.')) + Y.card('Things that matter', S.savingsListPct()) + '</div>';
  };
  S.savingsListPct = function () {
    return Y.state.data.goals.filter(function (g) { return g.status !== 'archived' && g.target; }).map(function (g) {
      var pct = Y.goalProgress(g.id) * 100 / Y.goalTargetMaster(g);
      return '<div class="split-row"><div class="split-label"><span>' + E(g.name) + '</span><span class="muted small">' + Math.round(pct) + '% reached</span></div>' + Y.progress(pct) + '</div>';
    }).join('') || Y.empty('No goals yet', 'Goals appear here.');
  };

  S.homeMemberV4 = function () {
    var r = Y.periodRange(), own = Y.visibleTx().filter(function (t) { return t.memberId === Y.me().id && Y.inRange(t, r); });
    var f = Y.flows(own, r);
    var recent = Y.sortedTx(Y.visibleTx()).slice(0, 5).map(Y.txRow).join('');
    return periodControl() + '<section class="kpis">' + kpiLink('Your income · ' + r.label, f.income, '#/money?type=income', 'Entries you recorded', '') +
      kpiLink('Your expenses · ' + r.label, f.expense, '#/money?type=expense', 'Entries you recorded', '') + '</section>' +
      Y.notice('Household totals aren’t part of your view. Your own entries always show here, in the currency they were recorded in.') +
      '<section class="mt18"><div class="card-head"><h2 class="h-card-title">Your recent entries</h2><a href="#/money">All</a></div><div class="list">' + (recent || Y.empty('Nothing yet', 'Add an expense to start your record.')) + '</div></section>';
  };

  // Period control events are handled in app.js (dash-mode, dash-shift, form-dash-range).
})();
