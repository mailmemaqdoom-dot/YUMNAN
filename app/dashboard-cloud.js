/* YUMNAN household dashboard: pure calculations and insights. The database (dashboard_summary) computes every
   figure from the records; this module only arranges them. Amounts are integer minor units per currency. Nothing
   here is stored, and no currency is converted. Dashboard preferences live in the browser only (see prefs). */
(function () {
  'use strict';
  var Y = window.YUMNAN;
  var D = (Y.dashModel = {});

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function parts(iso) { var p = iso.split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function addDays(iso, n) { var p = parts(iso); return ymd(new Date(Date.UTC(p.y, p.m - 1, p.d + n))); }
  /* First day of the month that is k months from the month of iso. */
  function monthFirst(iso, k) { var p = parts(iso); return ymd(new Date(Date.UTC(p.y, p.m - 1 + k, 1))); }
  /* Last day of the month that is k months from the month of iso. */
  function monthLast(iso, k) { var p = parts(iso); return ymd(new Date(Date.UTC(p.y, p.m + k, 0))); }

  D.PERIODS = [
    ['this_month', 'This month to date'],
    ['last_month', 'Previous month'],
    ['last_3', 'Last 3 full months'],
    ['last_6', 'Last 6 full months'],
    ['this_year', 'This year to date'],
    ['custom', 'Custom']
  ];

  /* Resolves a period choice to inclusive calendar dates. today is the household's local date (YYYY-MM-DD). */
  D.resolvePeriod = function (kind, today, custom) {
    var from, to;
    if (kind === 'this_month') { from = monthFirst(today, 0); to = today; }
    else if (kind === 'last_month') { from = monthFirst(today, -1); to = monthLast(today, -1); }
    else if (kind === 'last_3') { from = monthFirst(today, -3); to = monthLast(today, -1); }
    else if (kind === 'last_6') { from = monthFirst(today, -6); to = monthLast(today, -1); }
    else if (kind === 'this_year') { from = parts(today).y + '-01-01'; to = today; }
    else if (kind === 'custom') {
      from = custom && custom.from; to = custom && custom.to;
      if (!from || !to) return { ok: false, error: 'Choose both a start and an end date.' };
      if (from > to) return { ok: false, error: 'The start date must be on or before the end date.' };
      if (to > today) return { ok: false, error: 'The end date cannot be in the future.' };
    } else return { ok: false, error: 'Choose a period from the list.' };
    var label = (D.PERIODS.filter(function (p) { return p[0] === kind; })[0] || ['', ''])[1];
    return { ok: true, kind: kind, from: from, to: to, label: label };
  };

  /* Whole calendar months touched by the period (used to turn a monthly plan into a period plan). */
  D.monthsSpanned = function (from, to) {
    var a = parts(from), b = parts(to);
    return (b.y * 12 + b.m) - (a.y * 12 + a.m) + 1;
  };

  function byCurrency(list, pick) {
    var out = {};
    (list || []).forEach(function (x) {
      var c = x.currency;
      out[c] = (out[c] || 0) + pick(x);
    });
    return out;
  }
  function currenciesOf(obj) { return Object.keys(obj).sort(); }

  /* Income, expense and net per currency for the period. Income is received; expense is paid. */
  D.flowTotals = function (summary) {
    return (summary.flows || []).map(function (f) {
      return {
        currency: f.currency,
        income: f.income_minor, expense: f.expense_minor,
        net: f.income_minor - f.expense_minor,
        sample: f.income_count + f.expense_count,
        savingsRate: f.income_minor > 0 ? (f.income_minor - f.expense_minor) / f.income_minor : null
      };
    }).sort(function (a, b) { return a.currency < b.currency ? -1 : 1; });
  };

  /* Consumption (operating) cost and savings-category spend, per currency. Each expense is counted once. */
  D.operatingCosts = function (summary) {
    var cons = {}, save = {};
    (summary.categories || []).forEach(function (c) {
      var bucket = c.consumption ? cons : save;
      bucket[c.currency] = (bucket[c.currency] || 0) + c.minor;
    });
    var all = {}; currenciesOf(Object.assign({}, cons, save)).forEach(function (c) { all[c] = { operating: cons[c] || 0, savings: save[c] || 0 }; });
    return all;
  };

  /* Checks that categories add up to the expense total for each currency. The dashboard shows the result. */
  D.reconcile = function (summary) {
    var rows = [], flows = summary.flows || [];
    var catTotals = byCurrency(summary.categories, function (c) { return c.minor; });
    flows.forEach(function (f) {
      var cat = catTotals[f.currency] || 0;
      rows.push({ currency: f.currency, expense: f.expense_minor, byCategory: cat, ok: cat === f.expense_minor });
    });
    currenciesOf(catTotals).forEach(function (c) {
      if (!flows.some(function (f) { return f.currency === c; })) rows.push({ currency: c, expense: 0, byCategory: catTotals[c], ok: false });
    });
    return { ok: rows.every(function (r) { return r.ok; }), rows: rows };
  };

  /* Cash: active accounts only, computed from opening balance plus ledger. Mismatched rows are reported, not added. */
  D.cashByCurrency = function (summary) {
    var active = (summary.accounts || []).filter(function (a) { return !a.archived; });
    var totals = byCurrency(active, function (a) { return a.balance_minor; });
    var mismatched = active.reduce(function (n, a) { return n + (a.mismatched_rows || 0); }, 0);
    return { totals: totals, accounts: active.length, mismatchedRows: mismatched };
  };

  /* Net worth per currency: assets minus liabilities. Vehicle loans are not in liabilities, so nothing is counted twice. */
  D.netWorth = function (summary) {
    var a = byCurrency(summary.assets, function (x) { return x.minor; });
    var l = byCurrency(summary.liabilities, function (x) { return x.minor; });
    var all = {};
    currenciesOf(Object.assign({}, a, l)).forEach(function (c) {
      all[c] = { assets: a[c] || 0, liabilities: l[c] || 0, net: (a[c] || 0) - (l[c] || 0) };
    });
    return all;
  };

  /* Savings goals: the recorded counter. Progress is shown as recorded, never as an actual transfer. */
  D.goalsView = function (summary) {
    return (summary.goals || []).map(function (g) {
      var pct = g.target_minor > 0 ? Math.min(100, Math.floor(g.saved_minor * 100 / g.target_minor)) : 0;
      return { id: g.id, name: g.name, currency: g.currency, saved: g.saved_minor, target: g.target_minor,
               toGo: Math.max(0, g.target_minor - g.saved_minor), percent: pct, reached: g.saved_minor >= g.target_minor };
    });
  };

  /* Planned income (a plan) against actual income received. Shown side by side, never merged. */
  D.plannedVsActual = function (summary, months) {
    var actual = byCurrency(summary.flows, function (f) { return f.income_minor; });
    var planned = {};
    (summary.planned_income || []).forEach(function (p) { planned[p.currency] = p.minor * months; });
    var all = {};
    currenciesOf(Object.assign({}, actual, planned)).forEach(function (c) {
      all[c] = { planned: planned[c] || 0, actual: actual[c] || 0, plannedMonths: months };
    });
    return all;
  };

  /* Money requests: approval is a settlement, never an expense. Totals are reported by status. */
  D.requestTotals = function (summary) {
    var out = { pending: {}, approved: {}, declined: {} };
    (summary.requests || []).forEach(function (r) {
      var bucket = out[r.status]; if (!bucket) return;
      bucket[r.currency] = (bucket[r.currency] || 0) + r.minor;
    });
    return out;
  };

  /* Vehicle and gas views: amounts already included in the ledger totals; shown as subsets, not added. */
  D.vehicleSpend = function (summary) {
    var fuel = {}, other = {};
    (summary.vehicle_spend || []).forEach(function (v) {
      var b = v.source === 'fuel' ? fuel : other;
      b[v.currency] = (b[v.currency] || 0) + v.minor;
    });
    return { fuel: fuel, other: other };
  };
  D.gasSpend = function (summary) {
    var out = { lpg: {}, png: {} };
    (summary.gas || []).forEach(function (g) {
      var b = out[g.kind]; if (!b) return;
      b[g.currency] = (b[g.currency] || 0) + g.minor;
    });
    return out;
  };

  /* Service reminders: overdue when past the due date or the due odometer; coming up when inside the lead window. */
  D.reminderStatus = function (r, today) {
    var overdueDate = r.due_on && r.due_on < today;
    var overdueKm = r.due_odometer !== null && r.current_odometer !== null && r.current_odometer !== undefined && r.current_odometer >= r.due_odometer;
    if (overdueDate || overdueKm) return 'overdue';
    var soonDate = r.due_on && r.due_on <= addDays(today, r.lead_days);
    var soonKm = r.due_odometer !== null && r.current_odometer !== null && r.current_odometer !== undefined && r.due_odometer - r.current_odometer <= r.lead_km;
    return soonDate || soonKm ? 'coming' : 'later';
  };

  /* Deterministic insights. Each one states its period and sample size; too little data gives no claim. */
  D.insights = function (summary, periodLabel) {
    var out = [];
    D.flowTotals(summary).forEach(function (f) {
      if (f.sample < 3) { out.push({ text: 'Not enough records in ' + f.currency + ' to draw a conclusion.', sample: f.sample, period: periodLabel, basis: 'ledger' }); return; }
      if (f.expense > f.income) out.push({ text: 'Spending in ' + f.currency + ' was higher than income received in this period.', sample: f.sample, period: periodLabel, basis: 'ledger' });
      else if (f.savingsRate !== null) out.push({ text: 'Income received in ' + f.currency + ' was more than spending, by ' + Math.round(f.savingsRate * 100) + '% of income.', sample: f.sample, period: periodLabel, basis: 'ledger' });
    });
    var ops = D.operatingCosts(summary);
    Object.keys(ops).forEach(function (cur) {
      var top = (summary.categories || []).filter(function (c) { return c.consumption && c.currency === cur; })
        .sort(function (a, b) { return b.minor - a.minor; })[0];
      var n = (summary.flows || []).filter(function (f) { return f.currency === cur; })[0];
      var count = n ? n.expense_count : 0;
      if (top && ops[cur].operating > 0 && count >= 3) {
        var share = Math.round(top.minor * 100 / ops[cur].operating);
        if (share >= 40) out.push({ text: (top.sub || top.main) + ' was ' + share + '% of operating spend in ' + cur + '.', sample: count, period: periodLabel, basis: 'ledger' });
      }
    });
    return out;
  };

  /* Attention centre. Overdue compliance (reminders, the unconfirmed declaration for this month and the
     unreconciled cash rows) is 'needs'; it can never be dismissed. Other items may be dismissed by the user. */
  D.attention = function (summary, today) {
    var items = [];
    (summary.reminders || []).forEach(function (r) {
      var st = D.reminderStatus(r, today);
      if (st === 'overdue') items.push({ key: 'rem:' + r.id, level: 'needs', dismissable: false, text: r.title + ' is overdue for ' + r.vehicle + '.' });
      else if (st === 'coming') items.push({ key: 'rem:' + r.id, level: 'coming', dismissable: true, text: r.title + ' is coming up for ' + r.vehicle + '.' });
    });
    var decl = summary.declarations || {};
    if (decl.current_month_confirmed === false) items.push({ key: 'decl:' + today.slice(0, 7), level: 'info', dismissable: true, text: 'This month’s declaration is not confirmed yet.' });
    var cash = D.cashByCurrency(summary);
    if (cash.mismatchedRows > 0) items.push({ key: 'cash:mismatch', level: 'needs', dismissable: false, text: cash.mismatchedRows + ' transaction(s) use a different currency from their account and are not in the balance.' });
    return items;
  };
  D.applyDismissals = function (items, dismissedKeys) {
    var set = {}; (dismissedKeys || []).forEach(function (k) { set[k] = true; });
    return items.filter(function (it) { return !(it.dismissable && set[it.key]); });
  };

  /* Preferences: which sections show, and the default period. Stored in the browser only, never with financial records. */
  D.SECTIONS = ['overview', 'cash', 'networth', 'flows', 'savings', 'vehicles', 'gas', 'operating', 'requests', 'attention', 'insights'];
  D.defaultPrefs = function () { return { period: 'this_month', hidden: [], dismissed: [] }; };
  D.cleanPrefs = function (raw) {
    var p = D.defaultPrefs();
    if (!raw || typeof raw !== 'object') return p;
    if (D.PERIODS.some(function (x) { return x[0] === raw.period; })) p.period = raw.period;
    if (Array.isArray(raw.hidden)) p.hidden = raw.hidden.filter(function (s) { return D.SECTIONS.indexOf(s) >= 0 && s !== 'attention'; });
    if (Array.isArray(raw.dismissed)) p.dismissed = raw.dismissed.filter(function (k) { return typeof k === 'string' && k.length <= 80; }).slice(0, 200);
    return p;
  };
})();
