/* YUMNAN application core: currencies, reference rates, conversion, fictional demo data and permissions.
   Frontend-only. Nothing here talks to a server.
   Rules: every amount keeps its original currency. Household totals are converted into the Master Currency
   using the reference rate of the transaction's own date. Rates are DEMONSTRATION values, labelled as such. */
(function () {
  'use strict';
  var Y = (window.YUMNAN = window.YUMNAN || {});

  Y.REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  Y.state = { demo: false, data: null, viewAs: 'm1', install: null, confirm: null, permDraft: null, permFocus: 'm2', shareDraft: null, sheet: null, banner: null, refreshedAt: null, convert: { from: 'KES', to: 'INR', amount: '100000' } };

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
  Y.monthsBetween = function (a, b) { // months from a to b (b later => positive)
    return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  };
  Y.dayIn = function (prefix, day) {
    var last = new Date(Date.UTC(+prefix.slice(0, 4), +prefix.slice(5, 7), 0)).getUTCDate();
    var d = Math.min(day, last);
    if (prefix === Y.monthPrefix()) d = Math.min(d, Y.todayUTC().getUTCDate());
    return prefix + '-' + Y.pad(d);
  };
  var DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  var SHORT_M = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
  var LONG_M = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  Y.dateLabel = function (iso) { return DAY.format(new Date(iso + 'T00:00:00Z')); };
  Y.monthShort = function (prefix) { return SHORT_M.format(new Date(prefix + '-01T00:00:00Z')); };
  Y.monthName = function (prefix) { return LONG_M.format(new Date(prefix + '-01T00:00:00Z')); };
  Y.greeting = function () { var h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

  /* ---------- currency metadata (ISO 4217 from the platform; countries from a maintained map) ---------- */
  var CODES = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VE VN YE ZM ZW';
  // Primary currency for each country (used as a suggestion only; currency stays independently selectable).
  var CUR_OF_COUNTRY = { AU: 'AUD', CA: 'CAD', CH: 'CHF', CN: 'CNY', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', IE: 'EUR', AT: 'EUR', BE: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR', SK: 'EUR', SI: 'EUR', LV: 'EUR', LT: 'EUR', EE: 'EUR', LU: 'EUR', MT: 'EUR', CY: 'EUR', HR: 'EUR', AE: 'AED', BD: 'BDT', BR: 'BRL', GB: 'GBP', GH: 'GHS', ID: 'IDR', IL: 'ILS', IN: 'INR', JO: 'JOD', JP: 'JPY', KE: 'KES', KR: 'KRW', KW: 'KWD', LK: 'LKR', MA: 'MAD', MX: 'MXN', MY: 'MYR', NG: 'NGN', NO: 'NOK', NP: 'NPR', NZ: 'NZD', OM: 'OMR', PH: 'PHP', PK: 'PKR', PL: 'PLN', QA: 'QAR', RW: 'RWF', SA: 'SAR', SE: 'SEK', SG: 'SGD', TH: 'THB', TR: 'TRY', TZ: 'TZS', UG: 'UGX', US: 'USD', ZA: 'ZAR', ZM: 'ZMW', BH: 'BHD', DK: 'DKK', EG: 'EGP', ET: 'ETB' };
  Y.DEFAULT_CUR = CUR_OF_COUNTRY;
  function flag(code) { return String.fromCodePoint.apply(null, code.split('').map(function (c) { return 0x1F1E6 + c.charCodeAt(0) - 65; })); }
  var regionNames = null, currencyNames = null;
  try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' }); } catch (e) { /* codes only */ }
  Y.countryName = function (code) { try { return regionNames.of(code); } catch (e) { return code; } };
  Y.currencyName = function (code) { try { return currencyNames.of(code); } catch (e) { return code; } };
  var FMT = {};
  Y.fmt = function (code) {
    if (!FMT[code]) {
      try { FMT[code] = new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency: code }); }
      catch (e) { FMT[code] = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' }); }
    }
    return FMT[code];
  };
  // Decimal places come from the currency itself (JPY 0, most 2, KWD/BHD/OMR/JOD 3).
  Y.digitsOf = function (code) { return Y.fmt(code).resolvedOptions().maximumFractionDigits; };
  Y.symbolOf = function (code) {
    try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(1).filter(function (p) { return p.type === 'currency'; })[0].value; }
    catch (e) { return code; }
  };
  Y.countriesFor = function (code) {
    return Object.keys(CUR_OF_COUNTRY).filter(function (c) { return CUR_OF_COUNTRY[c] === code; }).map(function (c) { return { code: c, name: Y.countryName(c), flag: flag(c) }; });
  };
  Y.currencyMeta = function (code) {
    var c = Y.countriesFor(code);
    return { code: code, name: Y.currencyName(code), symbol: Y.symbolOf(code), digits: Y.digitsOf(code), countries: c, flag: c.length ? c[0].flag : '' };
  };
  Y.countryList = CODES.split(' ').map(function (c) {
    var n = Y.countryName(c);
    return { value: c, label: flag(c) + ' ' + n, search: (n + ' ' + c).toLowerCase() };
  }).sort(function (a, b) { return a.label.localeCompare(b.label); });
  var codes = (typeof Intl.supportedValuesOf === 'function') ? Intl.supportedValuesOf('currency') : ['INR', 'KES', 'ZMW', 'AED', 'SAR', 'GBP', 'USD', 'EUR'];
  Y.currencyList = codes.map(function (c) {
    var m = Y.currencyMeta(c), where = m.countries.length ? m.countries.map(function (x) { return x.name; }).join(', ') : '';
    return { value: c, label: m.flag + ' ' + c + ' · ' + m.name + ' (' + m.symbol + ')', sub: where, search: (c + ' ' + m.name + ' ' + m.symbol + ' ' + where).toLowerCase() };
  });
  Y.comboLabel = function (kind, value) {
    if (kind === 'country') { var c = Y.countryList.filter(function (x) { return x.value === value; })[0]; return c ? c.label : ''; }
    var k = Y.currencyList.filter(function (x) { return x.value === value; })[0];
    return k ? k.value + ' · ' + k.label.split(' · ')[1] : '';
  };

  /* ---------- money: integer minor units in the currency that owns the amount ---------- */
  Y.cur = function () { return Y.state.data.household.currency; };       // the Master Currency
  Y.digits = function () { return Y.digitsOf(Y.cur()); };
  Y.money = function (minor) { return Y.fmt(Y.cur()).format(minor / Math.pow(10, Y.digits())); };
  Y.moneyIn = function (minor, code) { return Y.fmt(code).format(minor / Math.pow(10, Y.digitsOf(code))); };
  Y.parseAmountIn = function (text, code) {
    var d = Y.digitsOf(code);
    var clean = String(text || '').replace(/[,\s]/g, '').replace(/^[^\d.]+/, '');
    var re = d === 0 ? /^\d{1,11}$/ : new RegExp('^\\d{1,11}(\\.\\d{1,' + d + '})?$');
    if (!re.test(clean)) return null;
    var parts = clean.split('.');
    var frac = ((parts[1] || '') + '0000000000').slice(0, d);
    var value = parseInt(parts[0], 10) * Math.pow(10, d) + (d ? parseInt(frac, 10) : 0);
    return value > 0 ? value : null;
  };
  Y.parseAmount = function (text) { return Y.parseAmountIn(text, Y.cur()); };

  /* ---------- reference rates (DEMONSTRATION values; not live market data) ---------- */
  // Units of US dollars for one unit of each currency, as of the current month.
  Y.USD_PER = { USD: 1, INR: 0.01183, KES: 0.0076895, AED: 0.27229, GBP: 1.2715, EUR: 1.0845, ZMW: 0.0371, SAR: 0.26667, NGN: 0.00065, ZAR: 0.0535, CAD: 0.7315, AUD: 0.6551 };
  Y.DEMO_RATES_AVAILABLE = Object.keys(Y.USD_PER);
  // Month drift relative to the current month, for demonstration history (0 months back .. 5 months back).
  var DRIFT_BACK = [1, 0.996, 1.002, 0.991, 0.984, 0.975];
  Y.RATE_PROVIDER = 'Demonstration reference rates (not live)';
  // Reference value of one unit of `code` in US dollars on a given date (historical snapshot by month).
  Y.usdPer = function (code, dateISO) {
    if (code === 'USD') return 1;
    var base = Y.USD_PER[code];
    if (base === undefined) return null;
    var m = (dateISO || Y.isoToday()).slice(0, 7);
    var back = Math.max(0, Math.min(5, -Y.monthsBetween(m, Y.monthPrefix())));
    return base * DRIFT_BACK[back];
  };
  // Units of `to` per one unit of `from` on a date. Null if either currency has no demonstration rate.
  Y.rate = function (from, to, dateISO) {
    if (from === to) return 1;
    var a = Y.usdPer(from, dateISO), b = Y.usdPer(to, dateISO);
    if (a === null || b === null) return null;
    return a / b;
  };
  // Converts minor units of `from` into minor units of `to` at the reference rate of a date.
  Y.convert = function (minor, from, to, dateISO) {
    if (from === to) return minor;
    var r = Y.rate(from, to, dateISO);
    if (r === null) return null;
    var major = minor / Math.pow(10, Y.digitsOf(from));
    return Math.round(major * r * Math.pow(10, Y.digitsOf(to)));
  };
  Y.refreshedLabel = function () {
    var t = Y.state.refreshedAt || Y.nowLabel();
    return t;
  };
  Y.nowLabel = function () {
    var d = new Date();
    return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  /* ---------- permissions ---------- */
  Y.PERM_GROUPS = [
    { id: 'money', title: 'Money', hint: 'Recording and viewing financial entries' },
    { id: 'planning', title: 'Accounts, budgets and goals', hint: 'Plans and the places money is kept' },
    { id: 'household', title: 'Household', hint: 'Members, invitations and shared activity' },
    { id: 'admin', title: 'Administration', hint: 'Only for people the Owner trusts with it' }
  ];
  Y.PERMS = [
    { key: 'dash_household', group: 'money', label: 'View household dashboard', desc: 'See the household overview on Home.' },
    { key: 'fin_household', group: 'money', label: 'View household-wide balances and savings', desc: 'Totals across every account and goal.', sensitive: true },
    { key: 'bal_own', group: 'money', label: 'View own account balances', desc: 'Balances of accounts assigned to you.' },
    { key: 'add_income', group: 'money', label: 'Record income', desc: 'Add income entries.' },
    { key: 'add_expense', group: 'money', label: 'Record expenses', desc: 'Add expense entries.' },
    { key: 'view_tx', group: 'money', label: 'View other members\u2019 transactions', desc: 'See entries recorded by other people.', sensitive: true },
    { key: 'edit_own', group: 'money', label: 'Edit own transactions', desc: 'Change notes and categories you recorded.' },
    { key: 'delete_own', group: 'money', label: 'Delete own transactions', desc: 'Remove entries you recorded.' },
    { key: 'edit_others', group: 'money', label: 'Edit other members\u2019 transactions', desc: 'Change entries recorded by others.', sensitive: true },
    { key: 'view_accounts', group: 'planning', label: 'View household accounts', desc: 'The list of accounts and their currencies.' },
    { key: 'manage_accounts', group: 'planning', label: 'Manage accounts', desc: 'Create and change accounts.' },
    { key: 'view_budgets', group: 'planning', label: 'View budgets', desc: 'See planned amounts and progress.' },
    { key: 'manage_budgets', group: 'planning', label: 'Create and edit budgets', desc: 'Change budget amounts.' },
    { key: 'manage_goals', group: 'planning', label: 'Manage savings goals', desc: 'Create goals and move money in and out.' },
    { key: 'participate_goals', group: 'planning', label: 'Take part in household goals', desc: 'Contribute to goals others set up.' },
    { key: 'view_members', group: 'household', label: 'View the member directory', desc: 'Names, roles and usernames.' },
    { key: 'view_activity', group: 'household', label: 'View household activity', desc: 'Shared events. Private entries never appear.' },
    { key: 'invite', group: 'household', label: 'Send invitations', desc: 'Invite people, when the Owner allows it.', sensitive: true },
    { key: 'manage_members', group: 'household', label: 'Manage selected members', desc: 'Change access for members the Owner chooses.', sensitive: true },
    { key: 'manage_settings', group: 'household', label: 'Manage selected household settings', desc: 'Household name, avatar and privacy options.', sensitive: true },
    { key: 'post_circle', group: 'household', label: 'Post, react and comment in Circle', desc: 'Share posts and join the conversation. Viewers only read.' },
    { key: 'recognise', group: 'household', label: 'Send appreciation to household members', desc: 'Thank people for their effort. Kind words only.' },
    { key: 'manage_categories', group: 'admin', label: 'Manage assigned categories', desc: 'Add or rename spending categories.' },
    { key: 'view_reports', group: 'admin', label: 'Access permitted household reports', desc: 'Summary reports the Owner has allowed.' }
  ];
  var NONE = {};
  Y.PERMS.forEach(function (p) { NONE[p.key] = false; });
  var ALL = Y.PERMS.reduce(function (o, p) { o[p.key] = true; return o; }, {});
  Y.ROLE_DEFAULTS = {
    Owner: ALL,
    Admin: Object.assign({}, NONE, { post_circle: true, recognise: true, dash_household: true, fin_household: true, bal_own: true, view_accounts: true, add_income: true, add_expense: true, view_tx: true, edit_own: true, delete_own: true, manage_accounts: true, view_budgets: true, manage_budgets: true, manage_goals: true, participate_goals: true, view_members: true, view_activity: true, manage_categories: true, view_reports: true }),
    Member: Object.assign({}, NONE, { post_circle: true, recognise: true, bal_own: true, add_expense: true, edit_own: true, delete_own: true, participate_goals: true, view_members: true }),
    Viewer: Object.assign({}, NONE, { dash_household: true, view_budgets: true, view_members: true })
  };
  // True when a permission still equals the role default (inherited); false when the Owner changed it for this person.
  Y.isInherited = function (m, key) { return Y.ROLE_DEFAULTS[m.role] ? Y.ROLE_DEFAULTS[m.role][key] === !!m.perms[key] : false; };
  Y.permCount = function (m) { return Y.PERMS.filter(function (p) { return m.role === 'Owner' || m.perms[p.key]; }).length; };
  Y.ROLE_BLURB = {
    Owner: 'Full household control, including ownership, the Master Currency and deleting the household.',
    Admin: 'Runs accounts, budgets and goals as they are assigned. Cannot change ownership or the Master Currency.',
    Member: 'Records their own income and expenses. Sees only what the Owner allows.',
    Viewer: 'Read-only access to what is specifically shared. Changes nothing.'
  };
  Y.me = function () { return Y.find(Y.state.data.members, Y.state.viewAs) || Y.state.data.members[0]; };
  Y.can = function (key) { var m = Y.me(); return m.role === 'Owner' || !!m.perms[key]; };
  Y.isOwner = function () { return Y.me().role === 'Owner'; };
  Y.visibleTx = function () {
    var all = Y.state.data.transactions;
    return Y.can('view_tx') ? all : all.filter(function (t) { return t.memberId === Y.me().id; });
  };
  Y.canEditTx = function (t) { return t.memberId === Y.me().id ? Y.can('edit_own') : Y.can('edit_others'); };

  /* ---------- values: originals always, master equivalents on demand ---------- */
  // Master-currency value of a transaction, using the reference rate of the transaction's own date.
  Y.txMaster = function (t) {
    var v = Y.convert(t.amount, t.currency, Y.cur(), t.date);
    return v === null ? 0 : v;
  };
  Y.accountBalance = function (id) { // in the account's own currency
    var d = Y.state.data, acc = Y.find(d.accounts, id), bal = acc.opening;
    d.transactions.forEach(function (t) { if (t.accountId === id) bal += t.direction === 'in' ? t.amount : -t.amount; });
    d.transfers.forEach(function (x) {
      if (x.to.type === 'account' && x.to.id === id) bal += x.recvAmount;
      if (x.from.type === 'account' && x.from.id === id) bal -= x.sentAmount;
    });
    return bal;
  };
  Y.accountMaster = function (acc) {
    var v = Y.convert(Y.accountBalance(acc.id), acc.currency, Y.cur(), Y.isoToday());
    return v === null ? 0 : v;
  };
  // Goal money is held in the Master Currency. Each contribution is converted at its own date's reference rate,
  // so changing the Master Currency keeps goal progress consistent without rewriting any transfer.
  Y.goalProgress = function (id) {
    var p = 0, master = Y.cur();
    Y.state.data.transfers.forEach(function (x) {
      if (x.to.type === 'goal' && x.to.id === id) { var a = Y.convert(x.recvAmount, x.recvCur, master, x.date); if (a !== null) p += a; }
      if (x.from.type === 'goal' && x.from.id === id) { var b = Y.convert(x.sentAmount, x.sentCur, master, x.date); if (b !== null) p -= b; }
    });
    return p;
  };
  Y.monthTotals = function (list) {
    var inT = 0, outT = 0, prefix = Y.monthPrefix();
    list.forEach(function (t) {
      if (t.date.slice(0, 7) !== prefix) return;
      if (t.direction === 'in') inT += Y.txMaster(t); else outT += Y.txMaster(t);
    });
    return { income: inT, expense: outT };
  };
  Y.categorySpent = function (categoryId) {
    var s = 0, prefix = Y.monthPrefix();
    Y.state.data.transactions.forEach(function (t) {
      if (t.direction === 'out' && t.categoryId === categoryId && t.date.slice(0, 7) === prefix) s += Y.txMaster(t);
    });
    return s;
  };
  Y.totals = function () {
    var available = 0, goals = 0, unconverted = 0;
    Y.state.data.accounts.forEach(function (a) { available += Y.accountMaster(a); });
    Y.state.data.goals.forEach(function (g) { goals += Y.goalProgress(g.id); });
    return { available: available, goals: goals, household: available + goals, unconverted: unconverted };
  };
  Y.categoryName = function (id) { var c = Y.find(Y.state.data.categories, id); return c ? c.name : 'Uncategorised'; };
  Y.accountName = function (id) { var a = Y.find(Y.state.data.accounts, id); return a ? a.name : ''; };
  Y.memberName = function (id) { var m = Y.find(Y.state.data.members, id); return m ? m.name : 'Former member'; };
  Y.targetName = function (t) {
    if (t.type === 'account') return Y.accountName(t.id);
    var g = Y.find(Y.state.data.goals, t.id);
    return g ? g.name : '';
  };
  Y.sortedTx = function (list) { return list.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }); };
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
  // Cross-currency transfers between accounts are the remittances shown in Exchange.
  Y.isCrossCurrency = function (x) { return x.sentCur !== x.recvCur; };
  Y.remittances = function () {
    return Y.state.data.transfers.filter(Y.isCrossCurrency).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) {
      var refRate = Y.rate(x.sentCur, x.recvCur, x.date);
      var sentMajor = x.sentAmount / Math.pow(10, Y.digitsOf(x.sentCur));
      var feeMajor = (x.fee || 0) / Math.pow(10, Y.digitsOf(x.sentCur));
      var recvMajor = x.recvAmount / Math.pow(10, Y.digitsOf(x.recvCur));
      var principal = sentMajor - feeMajor;          // the part converted
      var expected = principal * refRate;            // what the reference rate would have given for that part
      var effective = recvMajor / sentMajor;         // all-in: received per unit debited
      return { x: x, refRate: refRate, agentRate: principal > 0 ? recvMajor / principal : null, expected: expected, received: recvMajor, rateDiff: recvMajor - expected, feeMajor: feeMajor, effective: effective, pct: (effective - refRate) / refRate * 100 };
    });
  };
  Y.REACTIONS = [{ key: 'love', label: 'Love' }, { key: 'well', label: 'Well done' }, { key: 'inspired', label: 'Inspired' }];
  Y.REPORT_REASONS = ['Spam', 'Harassment', 'Shares personal financial details', 'Something else'];
  // Catches amounts (a currency sign or code next to a number, or a number before a currency word) and money-detail words.
  Y.FINANCIAL_PATTERN = /((₹|\$|£|€|KES|INR|USD|GBP|EUR|ZMW|AED|SAR)\s?\d|\d[\d,.]*\s?(rupees?|shillings?|dollars?|pounds?|euros?)|salary|payslip|bank balance|account balance|\bloan\b|\bdebt\b|\binvoice\b)/i;

  /* ---------- achievements and points ---------- */
  Y.achievements = function () {
    var d = Y.state.data, p = Y.monthPrefix();
    var outs = d.transactions.filter(function (t) { return t.direction === 'out'; });
    var thisMonth = d.transactions.filter(function (t) { return t.date.slice(0, 7) === p; });
    var days = {}, who = {};
    thisMonth.forEach(function (t) { if (t.direction === 'out') days[t.date] = 1; who[t.memberId] = 1; });
    var best = 0;
    d.goals.forEach(function (g) { if (g.target) best = Math.max(best, Math.round(Y.goalProgress(g.id) * 100 / g.target)); });
    return [
      { id: 'first-step', name: 'First Entry', desc: 'Record your first expense.', points: 10, cur: Math.min(1, outs.length), target: 1 },
      { id: 'getting-started', name: 'First Steps', desc: 'Complete your first month of tracking.', points: 25, cur: Math.min(1, d.history.length), target: 1 },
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

  /* ---------- seed: fictional household, multi-currency (in memory only) ---------- */
  function member(id, name, username, role, overrides, meta) {
    meta = meta || {};
    return { id: id, name: name, username: username, role: role, joined: meta.joined || '2026-01-14', avatar: meta.avatar || 'av-olive', perms: Object.assign({}, Y.ROLE_DEFAULTS[role], overrides || {}) };
  }
  Y.seedDemo = function () {
    var cp = Y.monthPrefix(), dd = Y.dayIn;
    return {
      household: { name: 'The Maple Court household', identifier: 'MAPLE', country: 'IN', currency: 'INR', tz: 'Asia/Kolkata', created: '2026-01-14', avatar: 'av-clay' },
      members: [
        member('m1', 'Alex', 'alex.owner', 'Owner', {}, { joined: '2026-01-14', avatar: 'av-olive' }),
        member('m2', 'Sam', 'sam_m', 'Admin', { fin_household: true }, { joined: '2026-02-03', avatar: 'av-moss' }),
        member('m3', 'Riya', 'riya_d', 'Member', {}, { joined: '2026-03-21', avatar: 'av-sand' }),
        member('m4', 'Jordan', 'jordan.v', 'Viewer', {}, { joined: '2026-10-04', avatar: 'av-rust' })
      ],
      accounts: [
        { id: 'acc-current', name: 'India current account', type: 'Bank', currency: 'INR', opening: 15000000 },
        { id: 'acc-savings', name: 'India savings account', type: 'Savings', currency: 'INR', opening: 4200000 },
        { id: 'acc-cash', name: 'Cash at home', type: 'Cash', currency: 'INR', opening: 350000 },
        { id: 'acc-ke-bank', name: 'Kenya bank', type: 'Bank', currency: 'KES', opening: 24500000 },
        { id: 'acc-ke-wallet', name: 'Cash wallet (Kenya)', type: 'Cash', currency: 'KES', opening: 1200000 },
        { id: 'acc-usd', name: 'USD account', type: 'Bank', currency: 'USD', opening: 125000 }
      ],
      categories: [
        { id: 'cat-salary', name: 'Salary', kind: 'in' }, { id: 'cat-other-in', name: 'Other income', kind: 'in' },
        { id: 'cat-groceries', name: 'Groceries', kind: 'out' }, { id: 'cat-bills', name: 'Bills', kind: 'out' },
        { id: 'cat-transport', name: 'Transport', kind: 'out' }, { id: 'cat-eating', name: 'Eating out', kind: 'out' },
        { id: 'cat-school', name: 'School fees', kind: 'out' }, { id: 'cat-medical', name: 'Medical', kind: 'out' },
        { id: 'cat-household', name: 'Household supplies', kind: 'out' }, { id: 'cat-other', name: 'Other spending', kind: 'out' }
      ],
      budgets: [
        { id: 'bud-groc', categoryId: 'cat-groceries', amount: 1500000 }, { id: 'bud-bills', categoryId: 'cat-bills', amount: 300000 },
        { id: 'bud-transport', categoryId: 'cat-transport', amount: 200000 }, { id: 'bud-eating', categoryId: 'cat-eating', amount: 300000 },
        { id: 'bud-school', categoryId: 'cat-school', amount: 1500000 }
      ],
      transactions: [
        { id: 't1', date: dd(cp, 1), accountId: 'acc-current', currency: 'INR', direction: 'in', amount: 9500000, categoryId: 'cat-salary', note: 'Monthly salary', memberId: 'm1', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't2', date: dd(cp, 3), accountId: 'acc-current', currency: 'INR', direction: 'out', amount: 642050, categoryId: 'cat-groceries', note: 'Weekly groceries', memberId: 'm2', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't3', date: dd(cp, 5), accountId: 'acc-current', currency: 'INR', direction: 'out', amount: 184000, categoryId: 'cat-bills', note: 'Electricity', memberId: 'm1', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't4', date: dd(cp, 8), accountId: 'acc-cash', currency: 'INR', direction: 'out', amount: 45000, categoryId: 'cat-eating', note: 'Lunch out', memberId: 'm3', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't5', date: dd(cp, 9), accountId: 'acc-cash', currency: 'INR', direction: 'out', amount: 12000, categoryId: 'cat-transport', note: 'Auto fare', memberId: 'm3', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't6', date: dd(cp, 10), accountId: 'acc-current', currency: 'INR', direction: 'out', amount: 1500000, categoryId: 'cat-school', note: 'Term fees', memberId: 'm1', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't7', date: dd(cp, 14), accountId: 'acc-current', currency: 'INR', direction: 'out', amount: 80000, categoryId: 'cat-medical', note: 'Pharmacy', memberId: 'm2', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't8', date: dd(cp, 15), accountId: 'acc-cash', currency: 'INR', direction: 'out', amount: 98000, categoryId: 'cat-groceries', note: 'Vegetables', memberId: 'm3', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't9', date: dd(cp, 1), accountId: 'acc-usd', currency: 'USD', direction: 'in', amount: 200000, categoryId: 'cat-salary', note: 'Salary received in USD', memberId: 'm2', rec: { source: Y.RATE_PROVIDER, manual: false } },
        { id: 't10', date: dd(cp, 4), accountId: 'acc-current', currency: 'INR', direction: 'in', amount: 3000000, categoryId: 'cat-other-in', note: 'Additional income', memberId: 'm2', rec: { source: 'Not needed (master currency)', manual: false } },
        { id: 't11', date: dd(cp, 6), accountId: 'acc-ke-wallet', currency: 'KES', direction: 'out', amount: 850000, categoryId: 'cat-groceries', note: 'Groceries in Kenya', memberId: 'm3', rec: { source: Y.RATE_PROVIDER, manual: false } },
        { id: 't12', date: dd(cp, 7), accountId: 'acc-ke-bank', currency: 'KES', direction: 'out', amount: 1200000, categoryId: 'cat-transport', note: 'School transport (Kenya)', memberId: 'm2', rec: { source: Y.RATE_PROVIDER, manual: false } },
        { id: 't13', date: dd(cp, 11), accountId: 'acc-current', currency: 'INR', direction: 'out', amount: 1200000, categoryId: 'cat-household', note: 'Household supplies (India)', memberId: 'm1', rec: { source: 'Not needed (master currency)', manual: false } }
      ],
      transfers: [
        { id: 'x1', date: dd(cp, 12), from: { type: 'account', id: 'acc-current' }, to: { type: 'account', id: 'acc-savings' }, sentCur: 'INR', sentAmount: 1000000, recvCur: 'INR', recvAmount: 1000000, fee: 0, rate: 1, src: 'same', note: 'Monthly savings' },
        { id: 'x2', date: dd(cp, 11), from: { type: 'account', id: 'acc-current' }, to: { type: 'goal', id: 'goal-holiday' }, sentCur: 'INR', sentAmount: 500000, recvCur: 'INR', recvAmount: 500000, fee: 0, rate: 1, src: 'same', note: 'Holiday fund' },
        { id: 'x3', date: dd(Y.shiftMonth(cp, 1), 20), from: { type: 'account', id: 'acc-current' }, to: { type: 'goal', id: 'goal-holiday' }, sentCur: 'INR', sentAmount: 5500000, recvCur: 'INR', recvAmount: 5500000, fee: 0, rate: 1, src: 'same', note: 'Set aside from current account' },
        { id: 'x4', date: dd(cp, 9), from: { type: 'account', id: 'acc-ke-bank' }, to: { type: 'account', id: 'acc-current' }, sentCur: 'KES', sentAmount: 10050000, recvCur: 'INR', recvAmount: 6300000, fee: 50000, rate: 0.63, src: 'agent', agent: 'Demo Remit Agent A', reference: 'DRA-0901', note: 'Remittance to India' },
        { id: 'x5', date: dd(Y.shiftMonth(cp, 1), 14), from: { type: 'account', id: 'acc-ke-bank' }, to: { type: 'account', id: 'acc-current' }, sentCur: 'KES', sentAmount: 5000000, recvCur: 'INR', recvAmount: 3200000, fee: 30000, rate: 0.64, src: 'agent', agent: 'Demo Remit Agent B', reference: 'DRB-0817', note: 'Remittance to India' }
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
      invitations: [
        { id: 'inv1', name: 'Priya Sharma', email: 'priya@example.com', role: 'Member', perms: null, message: 'Would love you to help with the household budget.', state: 'pending', createdAt: '2026-11-20', sentAt: '2026-11-20', expiresAt: '2026-12-20' },
        { id: 'inv2', name: 'Jordan', email: 'jordan@example.com', role: 'Viewer', perms: null, message: 'Welcome to the household view.', state: 'accepted', createdAt: '2026-10-01', sentAt: '2026-10-02', acceptedAt: '2026-10-04', memberId: 'm4', expiresAt: '2026-11-01' },
        { id: 'inv3', name: 'Kiran Patel', email: 'kiran@example.com', role: 'Admin', perms: null, message: '', state: 'expired', createdAt: '2026-09-01', sentAt: '2026-09-01', expiresAt: '2026-10-01' },
        { id: 'inv4', name: 'Asha Mwangi', email: 'asha@example.com', role: 'Member', perms: null, message: '', state: 'revoked', createdAt: '2026-11-01', sentAt: '2026-11-01', revokedAt: '2026-11-05', expiresAt: '2026-12-01' },
        { id: 'inv5', name: 'Tomas Berg', email: 'tomas@example.com', role: 'Viewer', perms: null, message: '', state: 'draft', createdAt: '2026-11-27', expiresAt: null }
      ],
      events: [
        { id: 'e1', at: '2026-11-28', type: 'expense', actor: 'm2', scope: 'household', text: 'Sam recorded an expense' },
        { id: 'e2', at: '2026-11-27', type: 'goal', actor: 'm1', scope: 'household', text: 'Alex updated the Holiday fund goal' },
        { id: 'e3', at: '2026-11-26', type: 'budget', actor: 'm1', scope: 'household', text: 'Budgets were reviewed together' },
        { id: 'e4', at: '2026-11-25', type: 'permission', actor: 'm1', scope: 'household', text: 'Alex changed Riya’s permissions' },
        { id: 'e5', at: '2026-11-22', type: 'expense', actor: 'm3', scope: 'self', text: 'Riya recorded an expense' },
        { id: 'e6', at: '2026-11-20', type: 'invite', actor: 'm1', scope: 'household', text: 'Alex invited Priya Sharma as a Member' },
        { id: 'e7', at: '2026-11-16', type: 'achievement', actor: 'm3', scope: 'household', text: 'Riya unlocked First Step' },
        { id: 'e8', at: '2026-10-04', type: 'joined', actor: 'm4', scope: 'household', text: 'Jordan joined the household as a Viewer' }
      ],
      privacy: { membersSeeActivity: true, membersSeeBalances: false, membersSeeOthersPermissions: false, circleAchievements: true, allowInvites: true, financeSummaryForAdmins: true },
      notify: { invites: true, ownEntries: true, permissionChanges: true, weeklySummary: false },
      activity: [
        { when: 'Today', text: 'Sam recorded a grocery expense in Kenya' },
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
          { id: 'p4', authorId: 'c1', kind: 'achievement', text: 'Earned Getting Started', badge: { name: 'First Steps', desc: 'Complete your first month of tracking.' }, when: '3 days ago', visibility: 'Connections', reactions: { love: 2, well: 2, inspired: 0 }, mine: {}, comments: [], reported: false }
        ]
      }
    };
  };
})();
