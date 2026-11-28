/* YUMNAN frontend application (frontend-only phase).
   - No network calls to any backend. No authentication is performed here.
   - Sign-in, registration and password recovery screens are previews: they validate input,
     never store or transmit credentials, and never claim that an account exists.
   - The demo household is fictional sample data held in memory only, cleared on exit.
   - Amounts are integers in paise (minor units), as in the approved architecture. */
(function () {
  'use strict';

  var CURRENCY = 'INR';
  var MONEY = new Intl.NumberFormat('en-IN', { style: 'currency', currency: CURRENCY });
  var MONTH = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
  var DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

  var state = { demo: false, data: null, install: null, notice: null, confirm: null };

  /* ---------- helpers ---------- */
  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function paise(n) { return MONEY.format(n / 100); }
  function parseAmount(text) {
    var clean = String(text || '').replace(/[,\s₹]/g, '');
    if (!/^\d{1,11}(\.\d{1,2})?$/.test(clean)) return null;
    var parts = clean.split('.');
    var value = parseInt(parts[0], 10) * 100 + parseInt(((parts[1] || '') + '00').slice(0, 2), 10);
    return value > 0 ? value : null;
  }
  function todayUTC() { var n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); }
  function dayInCurrentMonth(day) {
    var t = todayUTC();
    var d = Math.min(day, t.getUTCDate());
    return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), d)).toISOString().slice(0, 10);
  }
  function isoToday() { return todayUTC().toISOString().slice(0, 10); }
  function monthPrefix() { return isoToday().slice(0, 7); }
  function uid(prefix) { return prefix + Math.random().toString(36).slice(2, 9); }
  function dateLabel(iso) { return DAY.format(new Date(iso + 'T00:00:00Z')); }
  function monthLabel() { return MONTH.format(todayUTC()); }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function platform() {
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    return 'desktop';
  }

  /* ---------- demo data (fictional, in memory only) ---------- */
  function seedDemo() {
    return {
      household: { name: 'Demo household', currency: CURRENCY, timeZone: 'Asia/Kolkata' },
      members: [
        { id: 'm1', name: 'Alex', role: 'Owner' },
        { id: 'm2', name: 'Sam', role: 'Admin' },
        { id: 'm3', name: 'Riya', role: 'Member' }
      ],
      accounts: [
        { id: 'acc-current', name: 'Current account', type: 'Bank', opening: 15000000, openingDate: '2000-01-01' },
        { id: 'acc-savings', name: 'Savings account', type: 'Savings', opening: 4200000, openingDate: '2000-01-01' },
        { id: 'acc-cash', name: 'Cash at home', type: 'Cash', opening: 350000, openingDate: '2000-01-01' }
      ],
      categories: [
        { id: 'cat-salary', name: 'Salary', kind: 'in' },
        { id: 'cat-other-in', name: 'Other income', kind: 'in' },
        { id: 'cat-groceries', name: 'Groceries', kind: 'out' },
        { id: 'cat-bills', name: 'Bills', kind: 'out' },
        { id: 'cat-transport', name: 'Transport', kind: 'out' },
        { id: 'cat-eating', name: 'Eating out', kind: 'out' },
        { id: 'cat-school', name: 'School fees', kind: 'out' },
        { id: 'cat-medical', name: 'Medical', kind: 'out' },
        { id: 'cat-household', name: 'Household supplies', kind: 'out' },
        { id: 'cat-other', name: 'Other spending', kind: 'out' }
      ],
      budgets: [
        { id: 'bud-groc', categoryId: 'cat-groceries', amount: 1000000 },
        { id: 'bud-bills', categoryId: 'cat-bills', amount: 300000 },
        { id: 'bud-transport', categoryId: 'cat-transport', amount: 200000 },
        { id: 'bud-eating', categoryId: 'cat-eating', amount: 300000 },
        { id: 'bud-school', categoryId: 'cat-school', amount: 1500000 }
      ],
      transactions: [
        { id: 't1', date: dayInCurrentMonth(1), accountId: 'acc-current', direction: 'in', amount: 9500000, categoryId: 'cat-salary', note: 'Monthly salary' },
        { id: 't2', date: dayInCurrentMonth(3), accountId: 'acc-current', direction: 'out', amount: 642050, categoryId: 'cat-groceries', note: 'Weekly groceries' },
        { id: 't3', date: dayInCurrentMonth(5), accountId: 'acc-current', direction: 'out', amount: 184000, categoryId: 'cat-bills', note: 'Electricity' },
        { id: 't4', date: dayInCurrentMonth(8), accountId: 'acc-cash', direction: 'out', amount: 45000, categoryId: 'cat-eating', note: 'Lunch out' },
        { id: 't5', date: dayInCurrentMonth(9), accountId: 'acc-cash', direction: 'out', amount: 12000, categoryId: 'cat-transport', note: 'Auto fare' },
        { id: 't6', date: dayInCurrentMonth(10), accountId: 'acc-current', direction: 'out', amount: 1500000, categoryId: 'cat-school', note: 'Term fees' },
        { id: 't7', date: dayInCurrentMonth(14), accountId: 'acc-current', direction: 'out', amount: 80000, categoryId: 'cat-medical', note: 'Pharmacy' },
        { id: 't8', date: dayInCurrentMonth(15), accountId: 'acc-cash', direction: 'out', amount: 98000, categoryId: 'cat-groceries', note: 'Vegetables' }
      ],
      transfers: [
        { id: 'x1', date: dayInCurrentMonth(12), from: { type: 'account', id: 'acc-current' }, to: { type: 'account', id: 'acc-savings' }, amount: 1000000, note: 'Monthly savings' },
        { id: 'x2', date: dayInCurrentMonth(11), from: { type: 'account', id: 'acc-current' }, to: { type: 'goal', id: 'goal-holiday' }, amount: 500000, note: 'Holiday fund' }
      ],
      goals: [
        { id: 'goal-holiday', name: 'Holiday fund', target: 20000000, startDate: '2000-01-01', targetDate: null, status: 'active', completedAt: null },
        { id: 'goal-repairs', name: 'Home repairs', target: 5000000, startDate: '2000-01-01', targetDate: null, status: 'active', completedAt: null }
      ]
    };
  }

  /* ---------- derived values (same rules as the approved ledger design) ---------- */
  function accountBalance(id) {
    var d = state.data;
    var acc = find(d.accounts, id);
    var bal = acc.opening;
    d.transactions.forEach(function (t) { if (t.accountId === id) bal += t.direction === 'in' ? t.amount : -t.amount; });
    d.transfers.forEach(function (x) {
      if (x.to.type === 'account' && x.to.id === id) bal += x.amount;
      if (x.from.type === 'account' && x.from.id === id) bal -= x.amount;
    });
    return bal;
  }
  function goalProgress(id) {
    var p = 0;
    state.data.transfers.forEach(function (x) {
      if (x.to.type === 'goal' && x.to.id === id) p += x.amount;
      if (x.from.type === 'goal' && x.from.id === id) p -= x.amount;
    });
    return p;
  }
  function monthTotals() {
    var inTotal = 0, outTotal = 0, prefix = monthPrefix();
    state.data.transactions.forEach(function (t) {
      if (t.date.slice(0, 7) !== prefix) return;
      if (t.direction === 'in') inTotal += t.amount; else outTotal += t.amount;
    });
    return { income: inTotal, expense: outTotal };
  }
  function categorySpent(categoryId) {
    var spent = 0, prefix = monthPrefix();
    state.data.transactions.forEach(function (t) {
      if (t.direction === 'out' && t.categoryId === categoryId && t.date.slice(0, 7) === prefix) spent += t.amount;
    });
    return spent;
  }
  function totals() {
    var available = 0, goals = 0;
    state.data.accounts.forEach(function (a) { available += accountBalance(a.id); });
    state.data.goals.forEach(function (g) { goals += goalProgress(g.id); });
    return { available: available, goals: goals, household: available + goals };
  }
  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function categoryName(id) { var c = find(state.data.categories, id); return c ? c.name : 'Uncategorised'; }
  function accountName(id) { var a = find(state.data.accounts, id); return a ? a.name : ''; }
  function targetName(t) {
    if (t.type === 'account') return accountName(t.id);
    var g = find(state.data.goals, t.id);
    return g ? g.name : '';
  }
  function sortedTransactions() {
    return state.data.transactions.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }

  /* ---------- UI primitives ---------- */
  var ICON = {
    home: '<svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    money: '<svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/></svg>',
    budget: '<svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 12V4"/></svg>',
    savings: '<svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/></svg>',
    household: '<svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c.6-3.3 3-5 6-5s5.4 1.7 6 5M15 15.2c2.6-.2 4.6 1.3 5.2 4"/></svg>',
    you: '<svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6"/></svg>'
  };
  var TABS = [
    { key: 'home', label: 'Home', href: '#/home', icon: 'home' },
    { key: 'money', label: 'Money', href: '#/money', icon: 'money' },
    { key: 'budgets', label: 'Budgets', href: '#/budgets', icon: 'budget' },
    { key: 'savings', label: 'Savings', href: '#/savings', icon: 'savings' },
    { key: 'household', label: 'Household', href: '#/household', icon: 'household' },
    { key: 'settings', label: 'You', href: '#/settings', icon: 'you' }
  ];

  // Bar widths are applied through CSSOM after render (applyBars), so no inline style attributes
  // appear in markup. Inline style attributes would be blocked by the strict Content-Security-Policy.
  function progressBar(spent, budget) {
    var pct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
    var over = spent > budget;
    return '<div class="progress' + (over ? ' is-over' : '') + '" role="img" aria-label="' + pct + ' percent used"><span data-pct="' + pct + '"></span></div>';
  }
  function applyBars(root) {
    var nodes = root.querySelectorAll('[data-pct]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].style.width = nodes[i].getAttribute('data-pct') + '%';
    }
  }

  function demoPill() { return '<span class="demo-pill">Demo<span class="demo-long"> · sample data</span></span>'; }

  function field(id, label, input, hint, error) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' + input +
      (hint ? '<span class="hint" id="' + id + '-hint">' + hint + '</span>' : '') +
      (error ? '<span class="error-text" id="' + id + '-error" role="alert">' + error + '</span>' : '') + '</div>';
  }
  function passwordField(id, label, hint, error) {
    var input = '<div class="input-wrap"><input class="input" id="' + id + '" name="' + id + '" type="password" autocomplete="new-password" minlength="12" required aria-describedby="' + id + '-hint"' + (error ? ' aria-invalid="true" aria-describedby="' + id + '-hint ' + id + '-error"' : '') + '>' +
      '<button type="button" class="toggle-visibility" data-toggle="' + id + '" aria-controls="' + id + '" aria-pressed="false">Show</button></div>';
    return field(id, label, input, hint, error);
  }

  /* ---------- banners ---------- */
  function setBanner(kind, text, actionLabel, actionId, dismissable) {
    var el = document.getElementById('status-banner');
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.className = 'status-banner' + (kind === 'warning' ? ' is-warning' : '');
    el.innerHTML = '<span>' + esc(text) + '</span>' +
      (actionLabel ? '<button type="button" id="' + actionId + '">' + esc(actionLabel) + '</button>' : '') +
      (dismissable ? '<button type="button" id="banner-dismiss" aria-label="Dismiss">✕</button>' : '');
    var dismiss = document.getElementById('banner-dismiss');
    if (dismiss) dismiss.addEventListener('click', function () { setBanner(null); });
    // Transient messages clear themselves; messages with an action (updates) stay until handled.
    bannerToken += 1;
    var token = bannerToken;
    if (dismissable && !actionLabel && !offlineBanner) {
      setTimeout(function () { if (token === bannerToken) setBanner(null); }, 6000);
    }
  }
  var bannerToken = 0;
  var offlineBanner = false;
  function refreshOffline() {
    if (!navigator.onLine) { offlineBanner = true; setBanner('warning', 'You\'re offline. Nothing is cached on this device, so household information won\'t show until you reconnect.', null, null, false); }
    else if (offlineBanner) { offlineBanner = false; setBanner(null); }
  }

  /* ---------- routing ---------- */
  var PUBLIC = ['login', 'register', 'forgot', 'forgot-sent', 'reset', 'privacy', 'terms'];
  var PROTECTED = ['home', 'money', 'money-new', 'transaction', 'budgets', 'budget', 'savings', 'goal', 'goal-new', 'household', 'settings'];

  function parseRoute() {
    var hash = (location.hash || '#/home').replace(/^#/, '');
    if (hash === '/demo' || hash === '/demo-start') return { name: 'demo-start', id: null, params: {} };
    var q = '';
    var qi = hash.indexOf('?');
    if (qi >= 0) { q = hash.slice(qi + 1); hash = hash.slice(0, qi); }
    var parts = hash.split('/').filter(Boolean);
    var params = {};
    q.split('&').forEach(function (pair) {
      if (!pair) return;
      var kv = pair.split('=');
      params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    });
    var name = parts[0] || 'home';
    var id = parts[1] || null;
    if (name === 'money' && id === 'new') return { name: 'money-new', params: params };
    if (name === 'savings' && id === 'new') return { name: 'goal-new', params: params };
    if (name === 'transaction' && id) return { name: 'transaction', id: id, params: params };
    if (name === 'budgets' && id) return { name: 'budget', id: id, params: params };
    if (name === 'savings' && id) return { name: 'goal', id: id, params: params };
    return { name: name, id: null, params: params };
  }

  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  function route() {
    var r = parseRoute();
    if (r.name === 'demo-start') { enterDemo(); return; }
    var known = PUBLIC.concat(PROTECTED);
    if (known.indexOf(r.name) < 0) { r = { name: 'home', id: null, params: {} }; }

    if (PROTECTED.indexOf(r.name) >= 0 && !state.demo) {
      setBanner('warning', 'Sign-in isn\'t available in this preview yet. You can explore the demo instead.', null, null, true);
      location.hash = '#/login';
      return;
    }
    render(r);
  }

  /* ---------- layouts ---------- */
  function publicLayout(body) {
    return '<div class="public">' +
      '<header class="public-head">' +
        '<a href="/" aria-label="Back to the YUMNAN website"><img src="/Asset/YUMNAN-logo-2.0.png" alt="YUMNAN" width="1148" height="729"></a>' +
        '<a class="btn btn-secondary btn-small" href="/">Back to home</a>' +
      '</header>' +
      '<main id="main" class="public-body" tabindex="-1">' + body + '</main>' +
      '<footer class="public-foot"><p>YUMNAN is not a bank. <a href="#/privacy">Privacy</a> · <a href="#/terms">Terms</a></p></footer>' +
    '</div>';
  }

  function appLayout(current, title, body) {
    var tabs = TABS.filter(function (t) { return t.key !== 'settings'; }).map(function (t) {
      var active = (t.key === current) ? ' aria-current="page"' : '';
      return '<a href="' + t.href + '"' + active + '>' + ICON[t.icon] + '<span>' + t.label + '</span></a>';
    }).join('');
    var rail = TABS.map(function (t) {
      var active = (t.key === current) ? ' aria-current="page"' : '';
      return '<a href="' + t.href + '"' + active + '>' + ICON[t.icon] + '<span>' + t.label + '</span></a>';
    }).join('');
    return '<aside class="rail" aria-label="Main">' +
        '<a href="#/home" aria-label="YUMNAN home"><img src="/Asset/YUMNAN-logo-2.0.png" alt="YUMNAN" width="1148" height="729"></a>' +
        rail +
      '</aside>' +
      '<div class="app-column">' +
        '<header class="app-top">' +
          '<a class="brand" href="#/home" aria-label="YUMNAN home"><img src="/Asset/YUMNAN-logo-2.0.png" alt="YUMNAN" width="1148" height="729"></a>' +
          '<span class="app-top-title">' + esc(title) + '</span>' +
          '<span class="top-actions">' + demoPill() + '<a class="btn btn-secondary btn-small" href="#/settings"' + (current === 'settings' ? ' aria-current="page"' : '') + '>You</a></span>' +
        '</header>' +
        '<main id="main" class="app-main" tabindex="-1">' + body + '</main>' +
        '<nav class="tabbar" aria-label="Main">' + tabs + '</nav>' +
      '</div>';
  }

  /* ---------- screens ---------- */
  function screenLogin() {
    return '<h1 class="display">Sign in</h1>' +
      '<p class="lede">Sign-in will be available when accounts open. For now you can look around the demo.</p>' +
      '<form id="form-login" novalidate>' +
        field('login-email', 'Email address', '<input class="input" id="login-email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" required aria-describedby="login-email-hint">', 'Use the email address you registered with.') +
        passwordField('login-password', 'Password', null, null) +
        '<div class="checkbox"><input id="login-remember" type="checkbox" aria-describedby="login-remember-hint"><div><label for="login-remember">Keep me signed in on this device</label><div class="hint" id="login-remember-hint">Available once accounts open.</div></div></div>' +
        '<p class="row-wrap jc-between"><a href="#/forgot">Forgot password?</a></p>' +
        '<div id="form-message" aria-live="polite"></div>' +
        '<button class="btn btn-primary btn-block" type="submit">Sign in</button>' +
      '</form>' +
      '<p class="muted mt18">New to YUMNAN? <a href="#/register">Create an account</a></p>' +
      '<div class="demo-band"><h3>Want to see the app first?</h3><p class="small">Explore YUMNAN with a fictional household. Nothing you do is saved to a real account.</p><p class="mt10"><button class="btn btn-secondary btn-small" id="enter-demo" type="button">Explore the YUMNAN demo</button></p></div>';
  }

  function screenRegister() {
    return '<h1 class="display">Create your account</h1>' +
      '<p class="lede">Accounts will open in a later phase. This preview shows how sign-up will work.</p>' +
      '<form id="form-register" novalidate>' +
        field('reg-name', 'Full name', '<input class="input" id="reg-name" name="name" type="text" autocomplete="name" required maxlength="60" aria-describedby="reg-name-hint">', 'As you would like it shown to your household.') +
        field('reg-email', 'Email address', '<input class="input" id="reg-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required aria-describedby="reg-email-hint">', 'We will use this to confirm your account and to reset your password.') +
        field('reg-handle', 'YUMNAN username', '<input class="input" id="reg-handle" name="handle" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="24" aria-describedby="reg-handle-hint">', '3 to 24 letters, numbers or underscores. This is how others see you. It is not a password.') +
        passwordField('reg-password', 'Password', 'At least 12 characters. Avoid anything easy to guess.', null) +
        passwordField('reg-confirm', 'Confirm password', 'Type the same password again.', null) +
        '<div class="checkbox"><input id="reg-terms" name="terms" type="checkbox" required aria-describedby="reg-terms-hint"><div><label for="reg-terms">I have read and agree to the <a href="#/terms">Terms</a> and the <a href="#/privacy">Privacy notice</a>.</label><div class="hint" id="reg-terms-hint">Both documents are drafts pending legal review.</div></div></div>' +
        '<div id="form-message" aria-live="polite"></div>' +
        '<button class="btn btn-primary btn-block" type="submit">Create account</button>' +
      '</form>' +
      '<p class="muted mt18">Already have an account? <a href="#/login">Sign in</a></p>';
  }

  function screenForgot() {
    return '<h1 class="display">Forgot your password?</h1>' +
      '<p class="lede">Enter the email address you use with YUMNAN. Password reset will be available when accounts open.</p>' +
      '<form id="form-forgot" novalidate>' +
        field('forgot-email', 'Email address', '<input class="input" id="forgot-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" required aria-describedby="forgot-email-hint">', 'We will send a reset link when accounts are available.') +
        '<div id="form-message" aria-live="polite"></div>' +
        '<button class="btn btn-primary btn-block" type="submit">Send reset link</button>' +
      '</form>' +
      '<p class="muted mt18"><a href="#/login">Back to sign in</a></p>';
  }

  function screenForgotSent() {
    return '<h1 class="display">Check your email</h1>' +
      '<div class="notice is-warning" role="status"><p><strong>No email has been sent.</strong> This preview doesn\'t have accounts or email yet, so nothing was sent and no account was checked.</p></div>' +
      '<p class="lede mt18">When YUMNAN accounts open, you will receive a reset link here if an account exists for that address.</p>' +
      '<p class="row-wrap mt18"><a class="btn btn-secondary" href="#/login">Back to sign in</a> <a class="btn btn-primary" href="#/demo-start">Explore the demo</a></p>';
  }

  function screenReset() {
    return '<h1 class="display">Choose a new password</h1>' +
      '<p class="lede">Password reset will work from the link we email you once accounts open. This preview can\'t reset a password.</p>' +
      '<form id="form-reset" novalidate>' +
        passwordField('reset-password', 'New password', 'At least 12 characters.', null) +
        passwordField('reset-confirm', 'Confirm new password', null, null) +
        '<div id="form-message" aria-live="polite"></div>' +
        '<button class="btn btn-primary btn-block" type="submit">Save new password</button>' +
      '</form>';
  }

  function screenPrivacy() {
    return '<h1 class="display">Privacy</h1>' +
      '<div class="notice is-warning"><p><strong>Draft, pending legal review.</strong> This notice describes the current preview. It will be replaced before any real household uses YUMNAN.</p></div>' +
      '<div class="stack mt18">' +
        '<div class="card"><h3>What this preview stores</h3><p class="small muted mt8">Nothing. The demo household is fictional sample data held in memory on this page and cleared when you leave the demo. Forms do not store or send what you type.</p></div>' +
        '<div class="card"><h3>Passwords</h3><p class="small muted mt8">Passwords are never stored, sent or displayed by this preview. When accounts open, passwords will be handled by our authentication provider.</p></div>' +
        '<div class="card"><h3>Your household\'s information</h3><p class="small muted mt8">When accounts open, your household\'s financial information stays within your household. Nothing is shared automatically. You will be able to export or delete your data.</p></div>' +
        '<div class="card"><h3>Offline use</h3><p class="small muted mt8">Household financial information is not available offline. The app stores only its own files on your device, so it can open without a connection.</p></div>' +
      '</div>' +
      '<p class="mt18"><a href="#/terms">Terms</a></p>';
  }

  function screenTerms() {
    return '<h1 class="display">Terms</h1>' +
      '<div class="notice is-warning"><p><strong>Draft, pending legal review.</strong> These terms describe the current preview only.</p></div>' +
      '<div class="stack mt18">' +
        '<div class="card"><h3>YUMNAN is not a bank</h3><p class="small muted mt8">YUMNAN helps households plan and track money. It doesn\'t hold or move money, and it doesn\'t provide financial advice.</p></div>' +
        '<div class="card"><h3>Preview features</h3><p class="small muted mt8">Some features are shown in a preview and are not yet available. Anything marked as a preview or as planned is not a promise of how it will work.</p></div>' +
        '<div class="card"><h3>Sample data</h3><p class="small muted mt8">Figures in the demo are fictional and illustrate how the app works. They are not real balances.</p></div>' +
      '</div>' +
      '<p class="mt18"><a href="#/privacy">Privacy</a></p>';
  }

  function screenHome() {
    var t = totals(), m = monthTotals();
    var budgets = state.data.budgets.slice(0, 3).map(function (b) {
      var spent = categorySpent(b.categoryId);
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + esc(categoryName(b.categoryId)) + '</div>' +
        progressBar(spent, b.amount) + '<div class="list-sub">' + paise(spent) + ' of ' + paise(b.amount) + '</div></div></div>';
    }).join('');
    var goals = state.data.goals.slice(0, 2).map(function (g) {
      var p = goalProgress(g.id);
      return '<a class="list-item" href="#/savings/' + esc(g.id) + '"><div class="list-main"><div class="list-title">' + esc(g.name) + '</div>' +
        progressBar(p, g.target) + '<div class="list-sub">' + paise(p) + ' of ' + paise(g.target) + '</div></div></a>';
    }).join('');
    var recent = sortedTransactions().slice(0, 5).map(txRow).join('');
    return '<div class="screen-head"><p class="eyebrow">' + esc(monthLabel()) + '</p><h1 class="display">Good to see you</h1><p>Here is where ' + esc(state.data.household.name.toLowerCase()) + ' stands this month.</p></div>' +
      '<section class="card" aria-labelledby="h-position"><div class="card-head"><h2 class="display" id="h-position" class="h-card">Current position</h2><span class="chip chip-neutral">Illustrative</span></div>' +
        '<div class="grid-2">' +
          '<div><div class="eyebrow">Available now</div><div class="amount amt-lg">' + paise(t.available) + '</div></div>' +
          '<div><div class="eyebrow">In savings goals</div><div class="amount amt-lg">' + paise(t.goals) + '</div></div>' +
          '<div><div class="eyebrow">Money in this month</div><div class="amount is-in">' + paise(m.income) + '</div></div>' +
          '<div><div class="eyebrow">Money out this month</div><div class="amount is-out">' + paise(m.expense) + '</div></div>' +
        '</div>' +
        '<p class="small muted mt12">Total household money: ' + paise(t.household) + ' (available plus savings goals).</p>' +
      '</section>' +
      '<section class="row-wrap" aria-label="Quick actions" class="my16"><a class="btn btn-primary" href="#/money/new?type=in">Add income</a><a class="btn btn-secondary" href="#/money/new?type=out">Add expense</a><a class="btn btn-secondary" href="#/money/new?type=transfer">Move money</a></section>' +
      '<div class="dash-grid">' +
        '<section aria-labelledby="h-budgets"><div class="card-head"><h2 class="display" id="h-budgets" class="h-sec-plain">Budgets this month</h2><a href="#/budgets">See all</a></div><div class="list">' + (budgets || '<div class="empty">No budgets yet.</div>') + '</div></section>' +
        '<section aria-labelledby="h-savings"><div class="card-head"><h2 class="display" id="h-savings" class="h-sec-plain">Savings progress</h2><a href="#/savings">See all</a></div><div class="list">' + (goals || '<div class="empty">No goals yet.</div>') + '</div></section>' +
      '</div>' +
      '<section class="mt18" aria-labelledby="h-recent"><div class="card-head"><h2 class="display" id="h-recent" class="h-sec-plain">Recent activity</h2><a href="#/money">All transactions</a></div><div class="list">' + (recent || '<div class="empty">Nothing recorded yet.</div>') + '</div></section>';
  }

  function txRow(t) {
    var sign = t.direction === 'in' ? 'is-in' : 'is-out';
    var prefix = t.direction === 'in' ? '+' : '−';
    return '<a class="list-item" href="#/transaction/' + esc(t.id) + '"><div class="list-main"><div class="list-title">' + esc(t.note || categoryName(t.categoryId)) + '</div>' +
      '<div class="list-sub">' + esc(dateLabel(t.date)) + ' · ' + esc(categoryName(t.categoryId)) + ' · ' + esc(accountName(t.accountId)) + '</div></div>' +
      '<span class="amount ' + sign + '">' + prefix + paise(t.amount) + '</span></a>';
  }

  function screenMoney() {
    var accounts = state.data.accounts.map(function (a) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + esc(a.name) + '</div><div class="list-sub">' + esc(a.type) + '</div></div><span class="amount">' + paise(accountBalance(a.id)) + '</span></div>';
    }).join('');
    var txs = sortedTransactions().map(txRow).join('');
    var transfers = state.data.transfers.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + esc(x.note || 'Transfer') + '</div><div class="list-sub">' + esc(dateLabel(x.date)) + ' · ' + esc(targetName(x.from)) + ' → ' + esc(targetName(x.to)) + '</div></div><span class="amount">' + paise(x.amount) + '</span></div>';
    }).join('');
    return '<div class="screen-head row"><div><h1 class="display">Money</h1><p>Accounts, income, spending and moves between them.</p></div><a class="btn btn-primary btn-small" href="#/money/new?type=out">Add entry</a></div>' +
      '<section aria-labelledby="h-acc"><h2 class="display" id="h-acc" class="h-sec">Accounts</h2><div class="list">' + accounts + '</div></section>' +
      '<section class="mt22" aria-labelledby="h-tx"><h2 class="display" id="h-tx" class="h-sec">Transactions</h2><div class="list">' + (txs || '<div class="empty"><h3>No transactions yet</h3><p>Add income or an expense to get started.</p></div>') + '</div></section>' +
      '<section class="mt22" aria-labelledby="h-tr"><h2 class="display" id="h-tr" class="h-sec">Transfers</h2><div class="list">' + (transfers || '<div class="empty">No transfers yet.</div>') + '</div></section>';
  }

  function accountOptions(selected) {
    return state.data.accounts.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a.id === selected ? ' selected' : '') + '>' + esc(a.name) + '</option>';
    }).join('');
  }
  function categoryOptions(kind) {
    return state.data.categories.filter(function (c) { return c.kind === kind; }).map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
    }).join('');
  }

  function screenMoneyNew(params) {
    var type = params.type === 'in' || params.type === 'transfer' ? params.type : 'out';
    var seg = [['in', 'Income'], ['out', 'Expense'], ['transfer', 'Transfer']].map(function (s) {
      return '<a class="btn btn-small ' + (s[0] === type ? 'btn-primary' : 'btn-secondary') + '" href="#/money/new?type=' + s[0] + '" aria-current="' + (s[0] === type) + '">' + s[1] + '</a>';
    }).join('');
    var common = field('new-amount', 'Amount (₹)', '<input class="input" id="new-amount" name="amount" type="text" inputmode="decimal" autocomplete="off" required aria-describedby="new-amount-hint" placeholder="0.00">', 'Enter the amount in rupees.') +
      field('new-date', 'Date', '<input class="input" id="new-date" name="date" type="date" value="' + esc(isoToday()) + '" required>', null) +
      field('new-note', 'Note (optional)', '<input class="input" id="new-note" name="note" type="text" maxlength="120" autocomplete="off">', null);
    var body;
    if (type === 'transfer') {
      var targets = '<optgroup label="Accounts">' + state.data.accounts.map(function (a) { return '<option value="account:' + esc(a.id) + '">' + esc(a.name) + '</option>'; }).join('') + '</optgroup>' +
        '<optgroup label="Savings goals">' + state.data.goals.map(function (g) { return '<option value="goal:' + esc(g.id) + '">' + esc(g.name) + '</option>'; }).join('') + '</optgroup>';
      body = field('new-from', 'From', '<select class="input" id="new-from" name="from" required>' + targets + '</select>', null) +
        field('new-to', 'To', '<select class="input" id="new-to" name="to" required>' + targets + '</select>', 'Moving money to a savings goal sets it aside. It is not spending.') + common;
    } else {
      body = field('new-account', 'Account', '<select class="input" id="new-account" name="account" required>' + accountOptions(state.data.accounts[0].id) + '</select>', null) +
        field('new-category', 'Category', '<select class="input" id="new-category" name="category" required>' + categoryOptions(type) + '</select>', null) + common;
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / New entry</p><h1 class="display">' + (type === 'in' ? 'Add income' : type === 'out' ? 'Add expense' : 'Move money') + '</h1></div>' +
      '<div class="sheet"><div class="segmented" role="group" aria-label="Entry type">' + seg + '</div>' +
      '<form id="form-entry" data-type="' + type + '" novalidate>' + body + '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt12"><button class="btn btn-primary" type="submit">Save in demo</button><a class="btn btn-secondary" href="#/money">Cancel</a></div></form></div>' +
      '<p class="small muted note-center mt14">Demo entries show how recording works. They are not saved to a real account.</p>';
  }

  function screenTransaction(id) {
    var t = find(state.data.transactions, id);
    if (!t) return emptyPage('Not found', 'That entry isn\'t in the demo any more.', '#/money');
    var confirm = state.confirm === 'tx:' + id;
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / Entry</p><h1 class="display">' + esc(t.note || categoryName(t.categoryId)) + '</h1></div>' +
      '<div class="card"><div class="grid-2">' +
        '<div><div class="eyebrow">Amount</div><div class="amount ' + (t.direction === 'in' ? 'is-in' : 'is-out') + ' amt-lg">' + (t.direction === 'in' ? '+' : '−') + paise(t.amount) + '</div></div>' +
        '<div><div class="eyebrow">Date</div><div>' + esc(dateLabel(t.date)) + '</div></div>' +
        '<div><div class="eyebrow">Category</div><div>' + esc(categoryName(t.categoryId)) + '</div></div>' +
        '<div><div class="eyebrow">Account</div><div>' + esc(accountName(t.accountId)) + '</div></div>' +
      '</div></div>' +
      '<div class="card"><h3>Delete this entry</h3><p class="small muted hint-block">Deleting removes it from the demo totals. Deletion keeps a record in the history of a real account, which this demo doesn\'t have.</p>' +
        (confirm ? '<div class="row-wrap"><button class="btn btn-primary btn-small" type="button" id="confirm-delete" data-id="' + esc(id) + '">Yes, delete in demo</button><button class="btn btn-secondary btn-small" type="button" id="cancel-delete">Keep it</button></div>'
                 : '<button class="btn btn-secondary btn-small" type="button" id="ask-delete">Delete entry</button>') +
      '</div>';
  }

  function screenBudgets() {
    var total = 0, spent = 0;
    var rows = state.data.budgets.map(function (b) {
      var s = categorySpent(b.categoryId);
      total += b.amount; spent += s;
      var remaining = b.amount - s;
      var status = s > b.amount ? 'Over this month\'s budget' : (s === b.amount ? 'Fully used this month' : (s >= b.amount * 0.8 ? 'Close to the limit' : 'On track'));
      return '<a class="list-item" href="#/budgets/' + esc(b.id) + '"><div class="list-main"><div class="list-title">' + esc(categoryName(b.categoryId)) + '</div>' +
        progressBar(s, b.amount) + '<div class="list-sub">' + esc(status) + ' · ' + paise(Math.abs(remaining)) + (remaining >= 0 ? ' left' : ' over') + '</div></div></a>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow">' + esc(monthLabel()) + '</p><h1 class="display">Budgets</h1><p>How much of each budget has been used this month.</p></div>' +
      '<section class="card"><div class="grid-2"><div><div class="eyebrow">Budgeted</div><div class="amount h-card">' + paise(total) + '</div></div><div><div class="eyebrow">Spent</div><div class="amount h-card">' + paise(spent) + '</div></div></div>' +
      '<p class="small muted mt10">Remaining: ' + paise(Math.max(0, total - spent)) + '</p></section>' +
      '<div class="list mt14">' + (rows || '<div class="empty">No budgets yet.</div>') + '</div>' +
      '<p class="small muted mt14">Budgets are for planning. Going over a budget is information, not a failure.</p>';
  }

  function screenBudget(id) {
    var b = find(state.data.budgets, id);
    if (!b) return emptyPage('Not found', 'That budget isn\'t in the demo.', '#/budgets');
    var s = categorySpent(b.categoryId);
    var rows = sortedTransactions().filter(function (t) { return t.categoryId === b.categoryId && t.direction === 'out'; }).map(txRow).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/budgets">Budgets</a> / ' + esc(categoryName(b.categoryId)) + '</p><h1 class="display">' + esc(categoryName(b.categoryId)) + '</h1></div>' +
      '<section class="card"><div class="grid-2"><div><div class="eyebrow">Spent this month</div><div class="amount h-card">' + paise(s) + '</div></div><div><div class="eyebrow">Budget</div><div class="amount h-card">' + paise(b.amount) + '</div></div></div>' +
        '<div class="mt14">' + progressBar(s, b.amount) + '</div>' +
        '<p class="small muted mt10">' + (s > b.amount ? 'Over by ' + paise(s - b.amount) : 'Remaining: ' + paise(b.amount - s)) + '</p></section>' +
      '<section class="card"><h2 class="display h-sec-sm">Change this budget</h2>' +
        '<form id="form-budget" data-id="' + esc(id) + '" novalidate>' + field('bud-amount', 'Monthly amount (₹)', '<input class="input" id="bud-amount" name="amount" type="text" inputmode="decimal" value="' + esc((b.amount / 100).toFixed(2)) + '" required>', 'Applies from next month in a real account.') +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Save budget in demo</button></form></section>' +
      '<section class="mt14"><h2 class="display h-sec-sm">Spending</h2><div class="list">' + (rows || '<div class="empty">Nothing spent in this category yet.</div>') + '</div></section>';
  }

  function screenSavings() {
    var rows = state.data.goals.map(function (g) {
      var p = goalProgress(g.id);
      return '<a class="list-item" href="#/savings/' + esc(g.id) + '"><div class="list-main"><div class="list-title">' + esc(g.name) + '</div>' +
        progressBar(p, g.target || p) + '<div class="list-sub">' + paise(p) + (g.target ? ' of ' + paise(g.target) : '') + (g.status === 'completed' ? ' · Completed' : '') + '</div></div></a>';
    }).join('');
    return '<div class="screen-head row"><div><h1 class="display">Savings</h1><p>Money set aside for things you are planning for.</p></div><a class="btn btn-primary btn-small" href="#/savings/new">New goal</a></div>' +
      '<div class="list">' + (rows || '<div class="empty"><h3>No goals yet</h3><p>Name something you are saving for.</p></div>') + '</div>' +
      '<p class="small muted mt14">Savings goals are allocations within your household money. They are not separate bank accounts.</p>';
  }

  function screenGoal(id) {
    var g = find(state.data.goals, id);
    if (!g) return emptyPage('Not found', 'That goal isn\'t in the demo.', '#/savings');
    var p = goalProgress(g.id);
    var contributions = state.data.transfers.filter(function (x) { return (x.to.type === 'goal' && x.to.id === id) || (x.from.type === 'goal' && x.from.id === id); })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; })
      .map(function (x) {
        var into = x.to.type === 'goal' && x.to.id === id;
        return '<div class="list-item static"><div class="list-main"><div class="list-title">' + (into ? 'Added' : 'Withdrawn') + '</div><div class="list-sub">' + esc(dateLabel(x.date)) + ' · ' + esc(into ? targetName(x.from) : targetName(x.to)) + '</div></div><span class="amount ' + (into ? 'is-in' : 'is-out') + '">' + (into ? '+' : '−') + paise(x.amount) + '</span></div>';
      }).join('');
    var canComplete = g.status === 'active' && g.target && p >= g.target;
    var canArchive = g.status !== 'archived' && p === 0;
    var lifecycle = '';
    if (canComplete) lifecycle += '<button class="btn btn-secondary btn-small" type="button" id="goal-complete" data-id="' + esc(id) + '">Mark as reached</button> ';
    if (g.status === 'completed') lifecycle += '<button class="btn btn-secondary btn-small" type="button" id="goal-reopen" data-id="' + esc(id) + '">Keep saving (reopen)</button> ';
    if (canArchive) lifecycle += '<button class="btn btn-secondary btn-small" type="button" id="goal-archive" data-id="' + esc(id) + '">Archive goal</button>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / Goal</p><h1 class="display">' + esc(g.name) + '</h1>' + (g.status === 'completed' ? '<p><span class="chip">Reached</span></p>' : '') + '</div>' +
      '<section class="card"><div class="grid-2"><div><div class="eyebrow">Saved so far</div><div class="amount h-card">' + paise(p) + '</div></div><div><div class="eyebrow">Target</div><div class="amount h-card">' + (g.target ? paise(g.target) : 'Open-ended') + '</div></div></div>' +
        (g.target ? '<div class="mt14">' + progressBar(p, g.target) + '</div>' : '') + (lifecycle ? '<div class="row-wrap mt14">' + lifecycle + '</div>' : '') + '</section>' +
      '<section class="card"><h2 class="display h-sec-sm">Move money</h2>' +
        '<form id="form-goal-move" data-id="' + esc(id) + '" novalidate>' +
          field('gm-type', 'Direction', '<select class="input" id="gm-type" name="direction"><option value="add">Add to this goal</option><option value="withdraw">Take out of this goal</option></select>', null) +
          field('gm-account', 'Account', '<select class="input" id="gm-account" name="account">' + accountOptions(state.data.accounts[0].id) + '</select>', null) +
          field('gm-amount', 'Amount (₹)', '<input class="input" id="gm-amount" name="amount" type="text" inputmode="decimal" required placeholder="0.00">', 'Withdrawals can\'t be more than what is saved.') +
          field('gm-date', 'Date', '<input class="input" id="gm-date" name="date" type="date" value="' + esc(isoToday()) + '" required>', null) +
          '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit" ' + (g.status === 'archived' ? 'disabled' : '') + '>Save in demo</button>' +
        '</form></section>' +
      '<section class="mt14"><h2 class="display h-sec-sm">History</h2><div class="list">' + (contributions || '<div class="empty">No moves yet.</div>') + '</div></section>';
  }

  function screenGoalNew() {
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / New goal</p><h1 class="display">New savings goal</h1><p>Give it a name. A target and date are optional.</p></div>' +
      '<div class="sheet"><form id="form-goal-new" novalidate>' +
        field('ng-name', 'Name', '<input class="input" id="ng-name" name="name" type="text" maxlength="80" required>', 'For example: School supplies, Holiday, Emergency fund.') +
        field('ng-target', 'Target (₹, optional)', '<input class="input" id="ng-target" name="target" type="text" inputmode="decimal" placeholder="0.00">', null) +
        field('ng-date', 'Target date (optional)', '<input class="input" id="ng-date" name="date" type="date">', null) +
        '<div id="form-message" aria-live="polite"></div>' +
        '<div class="row-wrap"><button class="btn btn-primary" type="submit">Create goal in demo</button><a class="btn btn-secondary" href="#/savings">Cancel</a></div>' +
      '</form></div>';
  }

  function screenHousehold() {
    var members = state.data.members.map(function (m) {
      return '<div class="list-item static"><span class="avatar" aria-hidden="true">' + esc(m.name.charAt(0)) + '</span><div class="list-main"><div class="list-title">' + esc(m.name) + '</div></div><span class="chip chip-neutral">' + esc(m.role) + '</span></div>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow">Household</p><h1 class="display">' + esc(state.data.household.name) + '</h1><p>Who looks after the household\'s money, and what each person can do.</p></div>' +
      '<section aria-labelledby="h-members"><h2 class="display" id="h-members" class="h-sec">Members</h2><div class="list">' + members + '</div></section>' +
      '<section class="card mt18" aria-labelledby="h-invite"><h2 class="display" id="h-invite" class="h-sec">Invite someone</h2>' +
        '<form id="form-invite" novalidate>' +
          field('inv-email', 'Email address', '<input class="input" id="inv-email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="off" required>', 'Invitations will be sent when accounts open.') +
          field('inv-role', 'Role', '<select class="input" id="inv-role" name="role"><option value="Member">Member: records money and savings</option><option value="Viewer">Viewer: can look, cannot change</option><option value="Admin">Admin: manages accounts and budgets</option></select>', null) +
          '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Continue</button>' +
        '</form></section>' +
      '<section class="card mt18" aria-labelledby="h-roles"><h2 class="display" id="h-roles" class="h-sec">What each role can do</h2>' +
        '<ul class="stack small">' +
          '<li><strong>Owner</strong>: everything, including ownership and deleting the household.</li>' +
          '<li><strong>Admin</strong>: manages accounts, categories, budgets and members (not owners).</li>' +
          '<li><strong>Member</strong>: records income, expenses, transfers and savings goals.</li>' +
          '<li><strong>Viewer</strong>: can see household money but can\'t change it.</li>' +
        '</ul></section>';
  }

  function screenSettings() {
    var standalone = isStandalone();
    var install = '';
    if (standalone) {
      install = '<p class="chip">Installed</p><p class="small muted mt8">YUMNAN is open as an app.</p>';
    } else if (state.install) {
      install = '<button class="btn btn-primary btn-small" type="button" id="install-app">Install YUMNAN</button><p class="small muted mt8">Adds YUMNAN to your home screen.</p>';
    } else {
      var p = platform();
      if (p === 'ios') install = '<ol class="stack small"><li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li></ol>';
      else if (p === 'android') install = '<ol class="stack small"><li>Open the browser menu (⋮).</li><li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li></ol><p class="small muted mt8">If that option isn\'t there, your browser may not support installing web apps. Chrome and Edge do.</p>';
      else install = '<p class="small muted">In Chrome or Edge, use the install icon in the address bar, or the browser menu, then choose <strong>Install YUMNAN</strong>.</p>';
    }
    return '<div class="screen-head"><p class="eyebrow">You</p><h1 class="display">Settings</h1></div>' +
      '<section class="card" aria-labelledby="h-profile"><h2 class="display" id="h-profile" class="h-sec-sm">Profile</h2>' +
        '<div class="list-item static pl0"><span class="avatar" aria-hidden="true">D</span><div class="list-main"><div class="list-title">Demo member</div><div class="list-sub">YUMNAN username: @demo-household</div></div></div>' +
        '<p class="small muted mt8">Your username is how you appear to your household. It is not a password.</p></section>' +
      '<section class="card" aria-labelledby="h-prefs"><h2 class="display" id="h-prefs" class="h-sec-sm">Preferences</h2>' +
        '<div class="list-item static pl0"><div class="list-main"><div class="list-title">Currency</div><div class="list-sub">Indian rupee (₹). More currencies come later.</div></div></div>' +
        '<div class="list-item static pl0"><div class="list-main"><div class="list-title">Language</div><div class="list-sub">English. More languages come later.</div></div></div></section>' +
      '<section class="card" aria-labelledby="h-security"><h2 class="display" id="h-security" class="h-sec-sm">Security</h2>' +
        '<p class="small muted">Sign-in, two-step verification, password changes and signing out of other devices will appear here when accounts open.</p>' +
        '<div class="row-wrap mt12"><button class="btn btn-secondary btn-small" type="button" disabled>Change password</button><button class="btn btn-secondary btn-small" type="button" disabled>Sign out everywhere</button></div></section>' +
      '<section class="card" aria-labelledby="h-data"><h2 class="display" id="h-data" class="h-sec-sm">Your data</h2>' +
        '<p class="small muted">Export and account deletion will be available when accounts open. You will always be able to take your household\'s information with you.</p>' +
        '<div class="row-wrap mt12"><button class="btn btn-secondary btn-small" type="button" disabled>Export data</button><button class="btn btn-secondary btn-small" type="button" disabled>Delete account</button></div></section>' +
      '<section class="card" aria-labelledby="h-install"><h2 class="display" id="h-install" class="h-sec-sm">Install YUMNAN</h2>' + install + '</section>' +
      '<section class="card" aria-labelledby="h-privacy"><h2 class="display" id="h-privacy" class="h-sec-sm">Privacy and legal</h2>' +
        '<p class="row-wrap"><a href="#/privacy">Privacy notice</a> · <a href="#/terms">Terms</a></p></section>' +
      '<section class="card" aria-labelledby="h-exit"><h2 class="display" id="h-exit" class="h-sec-sm">Leave the demo</h2>' +
        '<p class="small muted">Leaving clears the demo household from this page.</p>' +
        '<div class="row-wrap mt12"><button class="btn btn-primary btn-small" type="button" id="exit-demo">Exit demo and go to the website</button><button class="btn btn-secondary btn-small" type="button" id="clear-device">Clear YUMNAN data on this device</button></div></section>';
  }

  function emptyPage(title, text, back) {
    return '<div class="empty"><h1 class="display h-empty">' + esc(title) + '</h1><p class="empty-text">' + esc(text) + '</p><a class="btn btn-secondary" href="' + back + '">Go back</a></div>';
  }

  /* ---------- render ---------- */
  var SCREEN_TITLE = { home: 'Home', money: 'Money', budgets: 'Budgets', savings: 'Savings', household: 'Household', settings: 'You' };

  function render(r) {
    var root = document.getElementById('app');
    var main;
    if (PUBLIC.indexOf(r.name) >= 0) {
      var pub = { login: screenLogin, register: screenRegister, forgot: screenForgot, 'forgot-sent': screenForgotSent, reset: screenReset, privacy: screenPrivacy, terms: screenTerms }[r.name];
      root.innerHTML = publicLayout(pub());
      bindPublic(r.name);
    } else {
      var current = ({ 'money-new': 'money', transaction: 'money', budget: 'budgets', goal: 'savings', 'goal-new': 'savings' })[r.name] || r.name;
      var title = SCREEN_TITLE[current] || 'YUMNAN';
      var body;
      switch (r.name) {
        case 'home': body = screenHome(); break;
        case 'money': body = screenMoney(); break;
        case 'money-new': body = screenMoneyNew(r.params); break;
        case 'transaction': body = screenTransaction(r.id); break;
        case 'budgets': body = screenBudgets(); break;
        case 'budget': body = screenBudget(r.id); break;
        case 'savings': body = screenSavings(); break;
        case 'goal': body = screenGoal(r.id); break;
        case 'goal-new': body = screenGoalNew(); break;
        case 'household': body = screenHousehold(); break;
        case 'settings': body = screenSettings(); break;
        default: body = screenHome();
      }
      root.innerHTML = appLayout(current, title, body);
      bindApp(r);
    }
    applyBars(root);
    main = document.getElementById('main');
    if (main) main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  /* ---------- form handling (validation only; nothing is sent) ---------- */
  function message(form, kind, text) {
    var el = form.querySelector('#form-message');
    if (!el) return;
    el.className = kind === 'error' ? 'notice is-warning' : 'notice';
    el.innerHTML = '<p>' + esc(text) + '</p>';
  }
  function setError(form, id, text) {
    var input = form.querySelector('#' + id);
    if (!input) return;
    input.setAttribute('aria-invalid', 'true');
    var existing = document.getElementById(id + '-error');
    if (existing) existing.remove();
    var err = document.createElement('span');
    err.className = 'error-text';
    err.id = id + '-error';
    err.setAttribute('role', 'alert');
    err.textContent = text;
    input.parentNode.appendChild(err);
    var described = (input.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
    if (described.indexOf(err.id) < 0) described.push(err.id);
    input.setAttribute('aria-describedby', described.join(' '));
  }
  function clearErrors(form) {
    form.querySelectorAll('[aria-invalid="true"]').forEach(function (i) { i.removeAttribute('aria-invalid'); });
    form.querySelectorAll('.error-text').forEach(function (e) { e.remove(); });
  }
  function emailValid(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
  function handleValid(v) { return /^[a-z0-9_]{3,24}$/.test(v); }
  function clearSecret(form) {
    form.querySelectorAll('input[type="password"]').forEach(function (i) { i.value = ''; });
  }

  function bindPassToggles(root) {
    root.querySelectorAll('[data-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var input = document.getElementById(btn.getAttribute('data-toggle'));
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
        btn.setAttribute('aria-pressed', String(show));
        btn.setAttribute('aria-label', (show ? 'Hide' : 'Show') + ' password');
      });
    });
  }

  function bindPublic(name) {
    bindPassToggles(document.getElementById('app'));
    var enter = document.getElementById('enter-demo');
    if (enter) enter.addEventListener('click', enterDemo);
    var form = document.querySelector('#app form');
    if (!form) return;

    if (name === 'login') {
      form.addEventListener('submit', function (e) {
        e.preventDefault(); clearErrors(form);
        var email = form.email.value.trim();
        var pass = form.querySelector('#login-password').value;
        var ok = true;
        if (!emailValid(email)) { setError(form, 'login-email', 'Enter an email address, for example name@example.com.'); ok = false; }
        if (pass.length === 0) { setError(form, 'login-password', 'Enter your password.'); ok = false; }
        if (!ok) { message(form, 'error', 'Please check the highlighted fields.'); return; }
        clearSecret(form);
        message(form, 'info', 'Sign-in isn\'t available in this preview yet. Nothing was sent. Explore the demo to see the app.');
      });
    }

    if (name === 'register') {
      form.addEventListener('submit', function (e) {
        e.preventDefault(); clearErrors(form);
        var name2 = form.name.value.trim(), email = form.email.value.trim(), handle = form.handle.value.trim().toLowerCase();
        var p1 = form.querySelector('#reg-password').value, p2 = form.querySelector('#reg-confirm').value;
        var ok = true;
        if (!name2) { setError(form, 'reg-name', 'Enter your full name.'); ok = false; }
        if (!emailValid(email)) { setError(form, 'reg-email', 'Enter a valid email address.'); ok = false; }
        if (!handleValid(handle)) { setError(form, 'reg-handle', 'Use 3 to 24 lowercase letters, numbers or underscores.'); ok = false; }
        if (p1.length < 12) { setError(form, 'reg-password', 'Use at least 12 characters.'); ok = false; }
        if (p1 && p2 !== p1) { setError(form, 'reg-confirm', 'The passwords don\'t match.'); ok = false; }
        if (!form.terms.checked) { setError(form, 'reg-terms', 'Please accept the terms to continue.'); ok = false; }
        if (!ok) { message(form, 'error', 'Please check the highlighted fields.'); clearSecret(form); return; }
        clearSecret(form);
        message(form, 'info', 'Account creation isn\'t available in this preview yet. Nothing was created or sent. Explore the demo to see the app.');
      });
    }

    if (name === 'forgot') {
      form.addEventListener('submit', function (e) {
        e.preventDefault(); clearErrors(form);
        var email = form.email.value.trim();
        if (!emailValid(email)) { setError(form, 'forgot-email', 'Enter a valid email address.'); message(form, 'error', 'Please check the highlighted field.'); return; }
        go('#/forgot-sent');
      });
    }

    if (name === 'reset') {
      form.addEventListener('submit', function (e) {
        e.preventDefault(); clearErrors(form);
        var p1 = form.querySelector('#reset-password').value, p2 = form.querySelector('#reset-confirm').value;
        var ok = true;
        if (p1.length < 12) { setError(form, 'reset-password', 'Use at least 12 characters.'); ok = false; }
        if (p1 && p2 !== p1) { setError(form, 'reset-confirm', 'The passwords don\'t match.'); ok = false; }
        if (!ok) { message(form, 'error', 'Please check the highlighted fields.'); clearSecret(form); return; }
        clearSecret(form);
        message(form, 'info', 'Password reset isn\'t available in this preview yet. Nothing was changed.');
      });
    }
  }

  function bindApp(r) {
    bindPassToggles(document.getElementById('app'));
    var root = document.getElementById('app');
    var form = root.querySelector('form');
    if (form) {
      if (form.id === 'form-entry') bindEntryForm(form);
      if (form.id === 'form-budget') bindBudgetForm(form);
      if (form.id === 'form-goal-move') bindGoalMoveForm(form);
      if (form.id === 'form-goal-new') bindGoalNewForm(form);
      if (form.id === 'form-invite') bindInviteForm(form);
    }

    var ask = document.getElementById('ask-delete');
    if (ask) ask.addEventListener('click', function () { state.confirm = 'tx:' + r.id; route(); });
    var del = document.getElementById('confirm-delete');
    if (del) del.addEventListener('click', function () {
      var id = del.getAttribute('data-id');
      state.data.transactions = state.data.transactions.filter(function (t) { return t.id !== id; });
      state.confirm = null;
      setBanner('info', 'Entry removed from the demo.', null, null, true);
      go('#/money');
    });
    var keep = document.getElementById('cancel-delete');
    if (keep) keep.addEventListener('click', function () { state.confirm = null; route(); });

    var complete = document.getElementById('goal-complete');
    if (complete) complete.addEventListener('click', function () {
      var g = find(state.data.goals, complete.getAttribute('data-id'));
      if (g) { g.status = 'completed'; g.completedAt = isoToday(); }
      route();
    });
    var reopen = document.getElementById('goal-reopen');
    if (reopen) reopen.addEventListener('click', function () {
      var g = find(state.data.goals, reopen.getAttribute('data-id'));
      if (g) { g.status = 'active'; g.completedAt = null; }
      route();
    });
    var archive = document.getElementById('goal-archive');
    if (archive) archive.addEventListener('click', function () {
      var g = find(state.data.goals, archive.getAttribute('data-id'));
      if (g && goalProgress(g.id) === 0) { g.status = 'archived'; }
      route();
    });

    var install = document.getElementById('install-app');
    if (install) install.addEventListener('click', function () {
      if (!state.install) return;
      state.install.prompt();
      state.install.userChoice.finally(function () { state.install = null; route(); });
    });

    var exit = document.getElementById('exit-demo');
    if (exit) exit.addEventListener('click', exitDemo);
    var clear = document.getElementById('clear-device');
    if (clear) clear.addEventListener('click', function () {
      clearDeviceData();
      setBanner('info', 'YUMNAN data on this device has been cleared.', null, null, true);
    });
  }

  function bindEntryForm(form) {
    var type = form.getAttribute('data-type');
    form.addEventListener('submit', function (e) {
      e.preventDefault(); clearErrors(form);
      var amount = parseAmount(form.amount.value);
      var date = form.date.value;
      var ok = true;
      if (amount === null) { setError(form, 'new-amount', 'Enter an amount greater than zero, for example 250 or 1,250.50.'); ok = false; }
      if (!date || date > isoToday()) { setError(form, 'new-date', 'Choose today or an earlier date.'); ok = false; }
      if (type === 'transfer') {
        if (form.from.value === form.to.value) { setError(form, 'new-to', 'Choose a different place to move money to.'); ok = false; }
        if (ok && form.from.value.indexOf('goal:') === 0 && form.to.value.indexOf('goal:') === 0) { setError(form, 'new-to', 'Move money through an account first.'); ok = false; }
      }
      if (!ok) { message(form, 'error', 'Please check the highlighted fields.'); return; }

      var note = (form.note.value || '').trim().slice(0, 120);
      if (type === 'transfer') {
        var from = parseTarget(form.from.value), to = parseTarget(form.to.value);
        var movedIn = to.type === 'goal' && from.type === 'account' ? 'goal' : null;
        state.data.transfers.push({ id: uid('x'), date: date, from: from, to: to, amount: amount, note: note || (movedIn ? 'Set aside' : 'Transfer') });
      } else {
        state.data.transactions.push({ id: uid('t'), date: date, accountId: form.account.value, direction: type, amount: amount, categoryId: form.category.value, note: note });
      }
      setBanner('info', 'Saved in the demo only. Nothing was saved to a real account.', null, null, true);
      go('#/money');
    });
  }
  function parseTarget(v) { var parts = v.split(':'); return { type: parts[0] === 'goal' ? 'goal' : 'account', id: parts[1] }; }

  function bindBudgetForm(form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault(); clearErrors(form);
      var amount = parseAmount(form.amount.value);
      if (amount === null) { setError(form, 'bud-amount', 'Enter an amount greater than zero.'); message(form, 'error', 'Please check the highlighted field.'); return; }
      var b = find(state.data.budgets, form.getAttribute('data-id'));
      if (b) b.amount = amount;
      setBanner('info', 'Budget updated in the demo only.', null, null, true);
      go('#/budgets/' + b.id);
    });
  }

  function bindGoalMoveForm(form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault(); clearErrors(form);
      var goalId = form.getAttribute('data-id');
      var g = find(state.data.goals, goalId);
      var amount = parseAmount(form.amount.value);
      var ok = true;
      if (amount === null) { setError(form, 'gm-amount', 'Enter an amount greater than zero.'); ok = false; }
      if (!form.date.value || form.date.value > isoToday()) { setError(form, 'gm-date', 'Choose today or an earlier date.'); ok = false; }
      if (ok && form.direction.value === 'withdraw' && amount > goalProgress(goalId)) { setError(form, 'gm-amount', 'That is more than is saved in this goal.'); ok = false; }
      if (!ok || !g) { message(form, 'error', 'Please check the highlighted fields.'); return; }
      var acc = { type: 'account', id: form.account.value };
      var goal = { type: 'goal', id: goalId };
      state.data.transfers.push(form.direction.value === 'add'
        ? { id: uid('x'), date: form.date.value, from: acc, to: goal, amount: amount, note: 'Added to ' + g.name }
        : { id: uid('x'), date: form.date.value, from: goal, to: acc, amount: amount, note: 'Taken out of ' + g.name });
      setBanner('info', 'Saved in the demo only.', null, null, true);
      go('#/savings/' + goalId);
    });
  }

  function bindGoalNewForm(form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault(); clearErrors(form);
      var name = form.name.value.trim();
      var target = form.target.value.trim() ? parseAmount(form.target.value) : null;
      var ok = true;
      if (!name) { setError(form, 'ng-name', 'Give the goal a name.'); ok = false; }
      if (form.target.value.trim() && target === null) { setError(form, 'ng-target', 'Enter an amount greater than zero, or leave it empty.'); ok = false; }
      if (!ok) { message(form, 'error', 'Please check the highlighted fields.'); return; }
      var id = uid('goal-');
      state.data.goals.push({ id: id, name: name.slice(0, 80), target: target, startDate: isoToday(), targetDate: form.date.value || null, status: 'active', completedAt: null });
      setBanner('info', 'Goal created in the demo only.', null, null, true);
      go('#/savings/' + id);
    });
  }

  function bindInviteForm(form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault(); clearErrors(form);
      var email = form.email.value.trim();
      if (!emailValid(email)) { setError(form, 'inv-email', 'Enter a valid email address.'); message(form, 'error', 'Please check the highlighted field.'); return; }
      message(form, 'info', 'Invitations aren\'t sent in this preview. Nothing was sent to that address.');
    });
  }

  /* ---------- demo lifecycle ---------- */
  function enterDemo() {
    setBanner(null);
    state.data = seedDemo();
    state.demo = true;
    state.confirm = null;
    go('#/home');
  }
  function exitDemo() {
    state.data = null;
    state.demo = false;
    state.confirm = null;
    window.location.href = '/';
  }
  function clearDeviceData() {
    try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('yumnan.') === 0) localStorage.removeItem(k); });
    } catch (err) { /* storage unavailable: nothing to clear */ }
    state.data = null; state.demo = false;
  }

  /* ---------- install prompt ---------- */
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    state.install = { prompt: function () { return event.prompt(); }, userChoice: event.userChoice };
    if (location.hash.indexOf('#/settings') === 0) route();
  });
  window.addEventListener('appinstalled', function () { state.install = null; if (location.hash.indexOf('#/settings') === 0) route(); });

  /* ---------- service worker and updates ---------- */
  function showUpdate(registration) {
    setBanner('info', 'A new version of YUMNAN is ready. Reload when you are not in the middle of something.', 'Reload', 'banner-reload', true);
    var reload = document.getElementById('banner-reload');
    if (reload) reload.addEventListener('click', function () {
      if (registration.waiting) registration.waiting.postMessage('SKIP_WAITING');
    });
  }
  if ('serviceWorker' in navigator) {
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).then(function (registration) {
        if (registration.waiting && navigator.serviceWorker.controller) showUpdate(registration);
        registration.addEventListener('updatefound', function () {
          var incoming = registration.installing;
          if (!incoming) return;
          incoming.addEventListener('statechange', function () {
            if (incoming.state === 'installed' && navigator.serviceWorker.controller) showUpdate(registration);
          });
        });
      }).catch(function () { /* the app works without the service worker */ });
    });
  }

  /* ---------- connectivity ---------- */
  window.addEventListener('online', refreshOffline);
  window.addEventListener('offline', refreshOffline);

  /* ---------- boot ---------- */
  window.addEventListener('hashchange', route);
  document.addEventListener('DOMContentLoaded', function () {
    refreshOffline();
    if (!location.hash) location.hash = '#/home';
    route();
  });
  if (document.readyState !== 'loading') {
    refreshOffline();
    if (!location.hash) location.hash = '#/home';
    route();
  }
})();
