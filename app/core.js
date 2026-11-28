/* YUMNAN application core: fictional demo data, money rules and permissions.
   Frontend-only. Nothing here talks to a server. Permissions shown are demonstrations and are not enforced. */
(function () {
  'use strict';
  var Y = (window.YUMNAN = window.YUMNAN || {});

  Y.REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  Y.state = { demo: false, data: null, viewAs: 'm1', install: null, confirm: null, permDraft: null, permFocus: 'm2', shareDraft: null, banner: null };

  /* ---------- helpers ---------- */
  Y.esc = function (v) {
    return String(v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  Y.find = function (list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; };
  Y.uid = function (p) { return p + Math.random().toString(36).slice(2, 8); };
  Y.pad = function (n) { return (n < 10 ? '0' : '') + n; };
  Y.todayUTC = function () { var n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); };
  Y.isoToday = function () { return Y.todayUTC().toISOString().slice(0, 10); };
  Y.monthPrefix = function () { return Y.isoToday().slice(0, 7); };
  Y.shiftMonth = function (prefix, k) {
    var y = +prefix.slice(0, 4), m = +prefix.slice(5, 7) - 1 - k;
    return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  };
  Y.dayIn = function (prefix, day) {
    var last = new Date(Date.UTC(+prefix.slice(0, 4), +prefix.slice(5, 7), 0)).getUTCDate();
    var d = Math.min(day, last);
    if (prefix === Y.monthPrefix()) d = Math.min(d, Y.todayUTC().getUTCDate());
    return prefix + '-' + Y.pad(d);
  };
  var DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  var SHORT_M = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
  var LONG_M = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  Y.dateLabel = function (iso) { return DAY.format(new Date(iso + 'T00:00:00Z')); };
  Y.monthShort = function (prefix) { return SHORT_M.format(new Date(prefix + '-01T00:00:00Z')); };
  Y.monthName = function (prefix) { return LONG_M.format(new Date(prefix + '-01T00:00:00Z')); };
  Y.greeting = function () {
    var h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  };

  /* ---------- money (minor units of the household currency) ---------- */
  var FMT = {};
  Y.fmt = function (code) {
    if (!FMT[code]) {
      try { FMT[code] = new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency: code }); }
      catch (e) { FMT[code] = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' }); }
    }
    return FMT[code];
  };
  Y.cur = function () { return Y.state.data.household.currency; };
  Y.digits = function () { return Y.fmt(Y.cur()).resolvedOptions().maximumFractionDigits; };
  Y.money = function (minor) { return Y.fmt(Y.cur()).format(minor / Math.pow(10, Y.digits())); };
  Y.parseAmount = function (text) {
    var d = Y.digits();
    var clean = String(text || '').replace(/[,\s]/g, '').replace(/^[^\d.]+/, '');
    var re = d === 0 ? /^\d{1,11}$/ : new RegExp('^\\d{1,11}(\\.\\d{1,' + d + '})?$');
    if (!re.test(clean)) return null;
    var parts = clean.split('.');
    var frac = ((parts[1] || '') + '0000000000').slice(0, d);
    var value = parseInt(parts[0], 10) * Math.pow(10, d) + (d ? parseInt(frac, 10) : 0);
    return value > 0 ? value : null;
  };

  /* ---------- countries and currencies (searchable lists) ---------- */
  var CODES = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VE VN YE ZM ZW';
  var DEFAULT_CUR = { IN: 'INR', KE: 'KES', ZM: 'ZMW', AE: 'AED', SA: 'SAR', GB: 'GBP', US: 'USD', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', IE: 'EUR', AT: 'EUR', BE: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CN: 'CNY', SG: 'SGD', MY: 'MYR', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR', NG: 'NGN', ZA: 'ZAR', EG: 'EGP', GH: 'GHS', UG: 'UGX', TZ: 'TZS', RW: 'RWF', ET: 'ETB', QA: 'QAR', KW: 'KWD', OM: 'OMR', BH: 'BHD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', BR: 'BRL', MX: 'MXN', TR: 'TRY', ID: 'IDR', PH: 'PHP', TH: 'THB', KR: 'KRW', IL: 'ILS', JO: 'JOD', MA: 'MAD' };
  Y.DEFAULT_CUR = DEFAULT_CUR;
  function flag(code) { return String.fromCodePoint.apply(null, code.split('').map(function (c) { return 0x1F1E6 + c.charCodeAt(0) - 65; })); }
  var regionNames = null, currencyNames = null;
  try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' }); } catch (e) { /* fall back to codes */ }
  Y.countryName = function (code) { try { return regionNames.of(code); } catch (e) { return code; } };
  Y.currencyName = function (code) { try { return currencyNames.of(code); } catch (e) { return code; } };
  Y.currencySymbol = function (code) {
    try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find(function (p) { return p.type === 'currency'; }).value; }
    catch (e) { return code; }
  };
  Y.countryList = CODES.split(' ').map(function (c) {
    var n = Y.countryName(c);
    return { value: c, label: flag(c) + ' ' + n, search: (n + ' ' + c).toLowerCase() };
  }).sort(function (a, b) { return a.label.localeCompare(b.label); });
  var codes = (typeof Intl.supportedValuesOf === 'function') ? Intl.supportedValuesOf('currency') : ['INR', 'KES', 'ZMW', 'AED', 'SAR', 'GBP', 'USD', 'EUR'];
  Y.currencyList = codes.map(function (c) {
    var n = Y.currencyName(c);
    return { value: c, label: c + ' · ' + n + ' (' + Y.currencySymbol(c) + ')', search: (c + ' ' + n + ' ' + Y.currencySymbol(c)).toLowerCase() };
  });
  Y.comboLabel = function (kind, value) {
    var list = kind === 'country' ? Y.countryList : Y.currencyList;
    var o = list.filter(function (x) { return x.value === value; })[0];
    return o ? o.label : '';
  };

  /* ---------- permissions ---------- */
  Y.PERMS = [
    { key: 'dash_household', label: 'View household dashboard', group: 'Dashboards' },
    { key: 'fin_household', label: 'View household-wide financial information', group: 'Dashboards' },
    { key: 'add_income', label: 'Add income', group: 'Money' },
    { key: 'add_expense', label: 'Add expenses', group: 'Money' },
    { key: 'view_tx', label: 'View all household transactions', group: 'Money' },
    { key: 'edit_own', label: 'Edit own transactions', group: 'Money' },
    { key: 'edit_others', label: 'Edit other members’ transactions', group: 'Money' },
    { key: 'manage_accounts', label: 'Manage accounts', group: 'Planning' },
    { key: 'manage_budgets', label: 'Manage budgets', group: 'Planning' },
    { key: 'manage_goals', label: 'Manage savings goals', group: 'Planning' },
    { key: 'view_activity', label: 'View household activity', group: 'Household' },
    { key: 'invite', label: 'Invite members, if authorised', group: 'Household', sensitive: true },
    { key: 'manage_functions', label: 'Manage selected household functions', group: 'Household', sensitive: true }
  ];
  var NONE = {};
  Y.PERMS.forEach(function (p) { NONE[p.key] = false; });
  Y.ROLE_DEFAULTS = {
    Owner: Y.PERMS.reduce(function (o, p) { o[p.key] = true; return o; }, {}),
    Admin: Object.assign({}, NONE, { dash_household: true, add_income: true, add_expense: true, view_tx: true, edit_own: true, manage_accounts: true, manage_budgets: true, manage_goals: true, view_activity: true }),
    Member: Object.assign({}, NONE, { add_expense: true, edit_own: true }),
    Viewer: Object.assign({}, NONE, { dash_household: true })
  };
  Y.ROLE_BLURB = {
    Owner: 'Full household control, including ownership and deleting the household.',
    Admin: 'Runs accounts, budgets and goals as they are assigned. Cannot change ownership.',
    Member: 'Records their own income and expenses. Sees only what the Owner allows.',
    Viewer: 'Read-only access to what is specifically shared. Changes nothing.'
  };
  Y.me = function () { return Y.find(Y.state.data.members, Y.state.viewAs) || Y.state.data.members[0]; };
  Y.can = function (key) { var m = Y.me(); return m.role === 'Owner' || !!m.perms[key]; };
  Y.visibleTx = function () {
    var all = Y.state.data.transactions;
    return Y.can('view_tx') ? all : all.filter(function (t) { return t.memberId === Y.me().id; });
  };
  Y.canEditTx = function (t) {
    if (t.memberId === Y.me().id) return Y.can('edit_own');
    return Y.can('edit_others');
  };

  /* ---------- derived values ---------- */
  Y.accountBalance = function (id) {
    var d = Y.state.data, acc = Y.find(d.accounts, id), bal = acc.opening;
    d.transactions.forEach(function (t) { if (t.accountId === id) bal += t.direction === 'in' ? t.amount : -t.amount; });
    d.transfers.forEach(function (x) {
      if (x.to.type === 'account' && x.to.id === id) bal += x.amount;
      if (x.from.type === 'account' && x.from.id === id) bal -= x.amount;
    });
    return bal;
  };
  Y.goalProgress = function (id) {
    var p = 0;
    Y.state.data.transfers.forEach(function (x) {
      if (x.to.type === 'goal' && x.to.id === id) p += x.amount;
      if (x.from.type === 'goal' && x.from.id === id) p -= x.amount;
    });
    return p;
  };
  Y.monthTotals = function (list) {
    var inT = 0, outT = 0, prefix = Y.monthPrefix();
    list.forEach(function (t) {
      if (t.date.slice(0, 7) !== prefix) return;
      if (t.direction === 'in') inT += t.amount; else outT += t.amount;
    });
    return { income: inT, expense: outT };
  };
  Y.categorySpent = function (categoryId) {
    var s = 0, prefix = Y.monthPrefix();
    Y.state.data.transactions.forEach(function (t) {
      if (t.direction === 'out' && t.categoryId === categoryId && t.date.slice(0, 7) === prefix) s += t.amount;
    });
    return s;
  };
  Y.totals = function () {
    var available = 0, goals = 0;
    Y.state.data.accounts.forEach(function (a) { available += Y.accountBalance(a.id); });
    Y.state.data.goals.forEach(function (g) { goals += Y.goalProgress(g.id); });
    return { available: available, goals: goals, household: available + goals };
  };
  Y.categoryName = function (id) { var c = Y.find(Y.state.data.categories, id); return c ? c.name : 'Uncategorised'; };
  Y.accountName = function (id) { var a = Y.find(Y.state.data.accounts, id); return a ? a.name : ''; };
  Y.memberName = function (id) { var m = Y.find(Y.state.data.members, id); return m ? m.name : 'Former member'; };
  Y.targetName = function (t) {
    if (t.type === 'account') return Y.accountName(t.id);
    var g = Y.find(Y.state.data.goals, t.id);
    return g ? g.name : '';
  };
  Y.sortedTx = function (list) {
    return list.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  };
  Y.monthSeries = function () {
    var cp = Y.monthPrefix(), rows = [];
    Y.state.data.history.forEach(function (h) {
      rows.push({ label: Y.monthName(h.month), short: Y.monthShort(h.month), income: h.income, expense: h.expense, total: h.total });
    });
    var m = Y.monthTotals(Y.state.data.transactions);
    rows.push({ label: Y.monthName(cp), short: Y.monthShort(cp), income: m.income, expense: m.expense, total: Y.totals().household });
    return rows;
  };
  Y.budgetSummary = function () {
    var budgeted = 0, spent = 0;
    Y.state.data.budgets.forEach(function (b) { budgeted += b.amount; spent += Y.categorySpent(b.categoryId); });
    return { budgeted: budgeted, spent: spent, pct: budgeted ? Math.round(spent * 100 / budgeted) : 0 };
  };
  Y.savingsSummary = function () {
    var target = 0, saved = 0;
    Y.state.data.goals.forEach(function (g) { if (g.target) { target += g.target; saved += Y.goalProgress(g.id); } });
    return { target: target, saved: saved, pct: target ? Math.min(100, Math.round(saved * 100 / target)) : 0 };
  };
  Y.ownEntriesThisMonth = function () {
    var p = Y.monthPrefix();
    return Y.state.data.transactions.filter(function (t) { return t.memberId === Y.me().id && t.date.slice(0, 7) === p; });
  };

  /* ---------- achievements (encouraging, private by default) ---------- */
  Y.achievements = function () {
    var d = Y.state.data, p = Y.monthPrefix();
    var outs = d.transactions.filter(function (t) { return t.direction === 'out'; });
    var thisMonth = d.transactions.filter(function (t) { return t.date.slice(0, 7) === p; });
    var days = {}, who = {};
    thisMonth.forEach(function (t) { if (t.direction === 'out') days[t.date] = 1; who[t.memberId] = 1; });
    var best = 0;
    d.goals.forEach(function (g) { if (g.target) best = Math.max(best, Math.round(Y.goalProgress(g.id) * 100 / g.target)); });
    return [
      { id: 'first-step', name: 'First Step', desc: 'Record your first expense.', points: 10, cur: Math.min(1, outs.length), target: 1 },
      { id: 'getting-started', name: 'Getting Started', desc: 'Complete your first month of tracking.', points: 25, cur: Math.min(1, d.history.length), target: 1 },
      { id: 'dream-builder', name: 'Dream Builder', desc: 'Create a savings goal.', points: 15, cur: Math.min(1, d.goals.length), target: 1 },
      { id: 'progress-maker', name: 'Progress Maker', desc: 'Reach a quarter of a savings goal.', points: 20, cur: Math.min(25, best), target: 25, unit: '%' },
      { id: 'money-mindful', name: 'Money Mindful', desc: 'Review this month’s budgets together.', points: 15, cur: d.reviewed ? 1 : 0, target: 1 },
      { id: 'staying-on-track', name: 'Staying on Track', desc: 'Record spending on four different days in one month.', points: 20, cur: Math.min(4, Object.keys(days).length), target: 4 },
      { id: 'household-hero', name: 'Household Hero', desc: 'Have at least two members record entries in the same month.', points: 20, cur: Math.min(2, Object.keys(who).length), target: 2 }
    ];
  };
  Y.LEVELS = [[0, 'Getting started'], [60, 'Building habits'], [120, 'Steady and organised'], [200, 'Household confident']];
  Y.pointsInfo = function () {
    var earned = 0;
    Y.achievements().forEach(function (a) { if (a.cur >= a.target) earned += a.points; });
    var activity = Y.ownEntriesThisMonth().length * 2;
    var total = earned + activity, level = Y.LEVELS[0], next = null;
    Y.LEVELS.forEach(function (l, i) { if (total >= l[0]) { level = l; next = Y.LEVELS[i + 1] || null; } });
    return { earned: earned, activity: activity, total: total, level: level[1], next: next, nextAt: next ? next[0] : null };
  };

  /* ---------- seed (fictional, in memory only) ---------- */
  function member(id, name, username, role, overrides) {
    return { id: id, name: name, username: username, role: role, perms: Object.assign({}, Y.ROLE_DEFAULTS[role], overrides || {}) };
  }
  Y.seedDemo = function () {
    var cp = Y.monthPrefix(), dd = Y.dayIn;
    return {
      household: { name: 'The Maple Court household', identifier: 'MAPLE', country: 'IN', currency: 'INR', tz: 'Asia/Kolkata' },
      members: [
        member('m1', 'Alex', 'alex.owner', 'Owner'),
        member('m2', 'Sam', 'sam_m', 'Admin', { fin_household: true }),
        member('m3', 'Riya', 'riya_d', 'Member'),
        member('m4', 'Jordan', 'jordan.v', 'Viewer')
      ],
      accounts: [
        { id: 'acc-current', name: 'Current account', type: 'Bank', opening: 15000000 },
        { id: 'acc-savings', name: 'Savings account', type: 'Savings', opening: 4200000 },
        { id: 'acc-cash', name: 'Cash at home', type: 'Cash', opening: 350000 }
      ],
      categories: [
        { id: 'cat-salary', name: 'Salary', kind: 'in' }, { id: 'cat-other-in', name: 'Other income', kind: 'in' },
        { id: 'cat-groceries', name: 'Groceries', kind: 'out' }, { id: 'cat-bills', name: 'Bills', kind: 'out' },
        { id: 'cat-transport', name: 'Transport', kind: 'out' }, { id: 'cat-eating', name: 'Eating out', kind: 'out' },
        { id: 'cat-school', name: 'School fees', kind: 'out' }, { id: 'cat-medical', name: 'Medical', kind: 'out' },
        { id: 'cat-household', name: 'Household supplies', kind: 'out' }, { id: 'cat-other', name: 'Other spending', kind: 'out' }
      ],
      budgets: [
        { id: 'bud-groc', categoryId: 'cat-groceries', amount: 1000000 }, { id: 'bud-bills', categoryId: 'cat-bills', amount: 300000 },
        { id: 'bud-transport', categoryId: 'cat-transport', amount: 200000 }, { id: 'bud-eating', categoryId: 'cat-eating', amount: 300000 },
        { id: 'bud-school', categoryId: 'cat-school', amount: 1500000 }
      ],
      transactions: [
        { id: 't1', date: dd(cp, 1), accountId: 'acc-current', direction: 'in', amount: 9500000, categoryId: 'cat-salary', note: 'Monthly salary', memberId: 'm1' },
        { id: 't2', date: dd(cp, 3), accountId: 'acc-current', direction: 'out', amount: 642050, categoryId: 'cat-groceries', note: 'Weekly groceries', memberId: 'm2' },
        { id: 't3', date: dd(cp, 5), accountId: 'acc-current', direction: 'out', amount: 184000, categoryId: 'cat-bills', note: 'Electricity', memberId: 'm1' },
        { id: 't4', date: dd(cp, 8), accountId: 'acc-cash', direction: 'out', amount: 45000, categoryId: 'cat-eating', note: 'Lunch out', memberId: 'm3' },
        { id: 't5', date: dd(cp, 9), accountId: 'acc-cash', direction: 'out', amount: 12000, categoryId: 'cat-transport', note: 'Auto fare', memberId: 'm3' },
        { id: 't6', date: dd(cp, 10), accountId: 'acc-current', direction: 'out', amount: 1500000, categoryId: 'cat-school', note: 'Term fees', memberId: 'm1' },
        { id: 't7', date: dd(cp, 14), accountId: 'acc-current', direction: 'out', amount: 80000, categoryId: 'cat-medical', note: 'Pharmacy', memberId: 'm2' },
        { id: 't8', date: dd(cp, 15), accountId: 'acc-cash', direction: 'out', amount: 98000, categoryId: 'cat-groceries', note: 'Vegetables', memberId: 'm3' }
      ],
      transfers: [
        { id: 'x1', date: dd(cp, 12), from: { type: 'account', id: 'acc-current' }, to: { type: 'account', id: 'acc-savings' }, amount: 1000000, note: 'Monthly savings' },
        { id: 'x2', date: dd(cp, 11), from: { type: 'account', id: 'acc-current' }, to: { type: 'goal', id: 'goal-holiday' }, amount: 500000, note: 'Holiday fund' },
        { id: 'x3', date: dd(Y.shiftMonth(cp, 1), 20), from: { type: 'account', id: 'acc-current' }, to: { type: 'goal', id: 'goal-holiday' }, amount: 5500000, note: 'Set aside from savings' }
      ],
      goals: [
        { id: 'goal-holiday', name: 'Holiday fund', target: 20000000, status: 'active', completedAt: null },
        { id: 'goal-repairs', name: 'Home repairs', target: 5000000, status: 'active', completedAt: null }
      ],
      history: [
        { month: Y.shiftMonth(cp, 5), income: 9200000, expense: 7150000, total: 17800000 },
        { month: Y.shiftMonth(cp, 4), income: 9500000, expense: 6480000, total: 18620000 },
        { month: Y.shiftMonth(cp, 3), income: 9500000, expense: 7720000, total: 19150000 },
        { month: Y.shiftMonth(cp, 2), income: 10200000, expense: 6930000, total: 20050000 },
        { month: Y.shiftMonth(cp, 1), income: 9500000, expense: 7040000, total: 20680000 }
      ],
      reviewed: false,
      activity: [
        { when: 'Today', text: 'Sam recorded a grocery expense' },
        { when: 'Yesterday', text: 'Alex updated the holiday fund goal' },
        { when: '3 days ago', text: 'Jordan was invited as a Viewer' }
      ],
      moments: [
        { when: 'Earlier this month', text: 'Dream Builder: created the holiday fund goal' },
        { when: 'Last month', text: 'Getting Started: completed the first month of tracking' }
      ],
      circle: {
        connections: [
          { id: 'c1', name: 'Maya Iyer', username: 'maya.i' },
          { id: 'c2', name: 'Tom Reyes', username: 'tom_r' },
          { id: 'c3', name: 'Lena Berg', username: 'lena.b' }
        ],
        invites: [{ id: 'i1', name: 'Priya Sharma', username: 'priya.s', direction: 'incoming' }],
        blocked: [],
        privacy: { achievements: true, requests: true, discoverable: false },
        posts: [
          { id: 'p1', authorId: 'c1', kind: 'text', text: 'Finally got our weekend meal plan into a routine. Small steps add up.', when: '2 hours ago', visibility: 'Connections', reactions: { love: 5, well: 3, inspired: 1 }, mine: {}, comments: [{ by: 'Tom Reyes', text: 'This is the push I needed.' }], reported: false },
          { id: 'p2', authorId: 'c2', kind: 'image', text: 'Sunday market finds', media: 'Illustrative photo: a basket of vegetables', when: 'Yesterday', visibility: 'Connections', reactions: { love: 2, well: 4, inspired: 0 }, mine: {}, comments: [], reported: false },
          { id: 'p3', authorId: 'c3', kind: 'video', text: 'How we run our monthly family check-in', media: 'Video preview. Video uploads are not part of this demonstration.', when: '2 days ago', visibility: 'Connections', reactions: { love: 6, well: 1, inspired: 3 }, mine: {}, comments: [], reported: false },
          { id: 'p4', authorId: 'c1', kind: 'achievement', text: 'Earned Getting Started', badge: { name: 'Getting Started', desc: 'Complete your first month of tracking.' }, when: '3 days ago', visibility: 'Connections', reactions: { love: 2, well: 2, inspired: 0 }, mine: {}, comments: [], reported: false }
        ]
      }
    };
  };

  Y.REACTIONS = [{ key: 'love', label: 'Love' }, { key: 'well', label: 'Well done' }, { key: 'inspired', label: 'Inspired' }];
  Y.REPORT_REASONS = ['Spam', 'Harassment', 'Shares personal financial details', 'Something else'];
  Y.FINANCIAL_PATTERN = /(₹|\$|£|€|\b(INR|KES|ZMW|AED|SAR|GBP|USD|EUR|rupees?|dollars?|pounds?)\b|\b(salary|balance|expenses?|income|transactions?|savings?|bank|loan|debt|budget|payslip|invoice)\b)/i;
})();
