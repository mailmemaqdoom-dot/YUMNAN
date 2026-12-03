/* YUMNAN cloud screens: real sign-up, sign-in, email confirmation, password reset, sign-out,
   and first-household onboarding. Everything here talks to Supabase through Y.cloud. Demonstration data is not used.
   Authorisation is enforced by the database (RLS and security-definer functions); these screens only guide people. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc;
  var S = (Y.screens = Y.screens || {});

  var CURRENCIES = { INR: 'Indian rupee', GBP: 'Pound sterling', USD: 'US dollar', EUR: 'Euro', AED: 'UAE dirham', SGD: 'Singapore dollar', AUD: 'Australian dollar', CAD: 'Canadian dollar' };
  var COUNTRIES = { IN: 'India', GB: 'United Kingdom', US: 'United States', AE: 'United Arab Emirates', SG: 'Singapore', AU: 'Australia', CA: 'Canada', IE: 'Ireland' };
  var MIN_PASSWORD = 12;

  /* Holds the state the screens share. The email entered on sign-up is kept here, not in the address bar. */
  Y.cloudState = Y.cloudState || { pendingEmail: '', households: null, loading: false, error: '' };

  function emailOk(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254; }
  function tzOk(v) {
    try { new Intl.DateTimeFormat('en-GB', { timeZone: v }); return true; } catch (e) { return false; }
  }
  function defaultTimezone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'; } catch (e) { return 'Asia/Kolkata'; }
  }

  function options(map, selected) {
    return Object.keys(map).map(function (k) {
      return '<option value="' + E(k) + '"' + (k === selected ? ' selected' : '') + '>' + E(map[k]) + ' (' + E(k) + ')</option>';
    }).join('');
  }

  function fieldPassword(id, name, label, autocomplete) {
    return '<div class="field"><label for="' + id + '">' + label + '</label><div class="input-wrap"><input class="input" id="' + id + '" name="' + name + '" type="password" autocomplete="' + autocomplete + '" minlength="' + MIN_PASSWORD + '" required><button type="button" class="toggle-visibility" data-toggle="' + id + '" aria-pressed="false">Show</button></div></div>';
  }

  /* ---------- public screens ---------- */
  S.cloudSignIn = function () {
    return '<h1 class="display">Sign in to your household</h1>' +
      '<p class="lede">For your real household account. The demonstration is separate and never uses your details.</p>' +
      '<form id="form-cloud-signin" novalidate>' +
      '<div class="field"><label for="cloud-signin-email">Email address</label><input class="input" id="cloud-signin-email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" required></div>' +
      fieldPassword('cloud-signin-password', 'password', 'Password', 'current-password') +
      '<p class="row-wrap jc-between"><a href="#/cloud/forgot">Forgot password?</a></p>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Sign in</button></form>' +
      '<p class="muted mt18">New here? <a href="#/cloud/sign-up">Create an account</a></p>';
  };

  S.cloudSignUp = function () {
    return '<h1 class="display">Create your account</h1>' +
      '<p class="lede">You’ll confirm your email before your household is created.</p>' +
      '<form id="form-cloud-signup" novalidate>' +
      '<div class="field"><label for="cloud-signup-name">Your name</label><input class="input" id="cloud-signup-name" name="name" autocomplete="name" maxlength="60" required></div>' +
      '<div class="field"><label for="cloud-signup-email">Email address</label><input class="input" id="cloud-signup-email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" required></div>' +
      fieldPassword('cloud-signup-password', 'password', 'Password (at least ' + MIN_PASSWORD + ' characters)', 'new-password') +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Create account</button></form>' +
      '<p class="muted mt18">Already have an account? <a href="#/cloud/sign-in">Sign in</a></p>';
  };

  S.cloudCheck = function () {
    var email = Y.cloudState.pendingEmail;
    return '<h1 class="display">Check your email</h1>' +
      '<p class="lede">We sent a link to ' + (email ? '<strong>' + E(email) + '</strong>' : 'your address') + '. Open it to confirm your account.</p>' +
      '<form id="form-cloud-resend" novalidate><div id="form-message" aria-live="polite"></div>' +
      '<p class="row-wrap"><button class="btn btn-secondary" type="submit">Send the link again</button> <a class="btn btn-primary" href="#/cloud/sign-in">Go to sign in</a></p></form>';
  };

  S.cloudForgot = function () {
    return '<h1 class="display">Reset your password</h1>' +
      '<p class="lede">If an account exists for this address, we’ll send a link to choose a new password.</p>' +
      '<form id="form-cloud-forgot" novalidate>' +
      '<div class="field"><label for="cloud-forgot-email">Email address</label><input class="input" id="cloud-forgot-email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="email" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Send reset link</button></form>' +
      '<p class="muted mt18"><a href="#/cloud/sign-in">Back to sign in</a></p>';
  };

  S.cloudReset = function () {
    if (!Y.cloud.isSignedIn()) {
      return '<h1 class="display">This link has expired</h1><p class="lede">Request a new reset link to choose a password.</p>' +
        '<p class="row-wrap"><a class="btn btn-primary" href="#/cloud/forgot">Request a new link</a></p>';
    }
    return '<h1 class="display">Choose a new password</h1>' +
      '<form id="form-cloud-reset" novalidate>' + fieldPassword('cloud-reset-password', 'password', 'New password (at least ' + MIN_PASSWORD + ' characters)', 'new-password') +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Save new password</button></form>';
  };

  /* ---------- signed-in screens ---------- */
  function loadHouseholds() {
    var st = Y.cloudState;
    if (st.loading) return;
    st.loading = true; st.error = '';
    Y.cloud.select('household_members?select=role,households(id,name,master_currency,country_code)&status=eq.active&order=created_at.asc')
      .then(function (rows) {
        st.households = (rows || []).filter(function (r) { return r.households; });
      }, function (err) {
        st.error = (err && err.message) || 'Could not load your households.';
        st.households = st.households || [];
      })
      .then(function () { st.loading = false; Y.route(); });
  }

  S.cloudHome = function () {
    var st = Y.cloudState;
    if (st.households === null && !st.loading) loadHouseholds();
    var list;
    if (st.households === null) list = '<p class="muted" role="status">Loading your households…</p>';
    else if (st.error) list = '<div class="notice is-warning" role="alert"><p>' + E(st.error) + '</p></div>';
    else if (!st.households.length) list = '<div class="card"><h2 class="h-card-title">No household yet</h2><p class="small muted mt8">Create a household to start. You’ll be its Owner.</p><p class="mt12"><a class="btn btn-primary btn-small" href="#/cloud/household/new">Create a household</a></p></div>';
    else list = st.households.map(function (r) {
      var h = r.households;
      return '<section class="card mt12"><h2 class="h-card-title"><a href="#/cloud/household/' + E(h.id) + '">' + E(h.name) + '</a></h2><p class="small muted mt8">' + E(r.role) + ' · ' + E(h.master_currency) + (h.country_code ? ' · ' + E(COUNTRIES[h.country_code] || h.country_code) : '') + '</p></section>';
    }).join('');
    var user = Y.cloud.user();
    var who = user && user.user_metadata && user.user_metadata.display_name ? user.user_metadata.display_name : (user && user.email) || '';
    return '<h1 class="display">Your households</h1>' +
      (who ? '<p class="lede">Signed in as ' + E(who) + '.</p>' : '') + list +
      (st.households && st.households.length ? '<p class="mt18"><a class="btn btn-secondary btn-small" href="#/cloud/household/new">Create another household</a></p>' : '') +
      '<p class="mt18 row-wrap"><button class="btn btn-secondary btn-small" type="button" data-action="cloud-sign-out">Sign out</button></p>';
  };

  S.cloudHouseholdNew = function () {
    return '<h1 class="display">Set up your household</h1>' +
      '<p class="lede">You’ll be the Owner. You can invite others and set their access later.</p>' +
      '<form id="form-cloud-household" novalidate>' +
      '<div class="field"><label for="cloud-hh-name">Household name</label><input class="input" id="cloud-hh-name" name="name" maxlength="60" required><p class="small muted">For example, “Sharma Flat”.</p></div>' +
      '<div class="field"><label for="cloud-hh-country">Country</label><select class="input" id="cloud-hh-country" name="country" required>' + options(COUNTRIES, 'IN') + '</select></div>' +
      '<div class="field"><label for="cloud-hh-currency">Master currency</label><select class="input" id="cloud-hh-currency" name="currency" required>' + options(CURRENCIES, 'INR') + '</select><p class="small muted">Totals across the household are shown in this currency. Each amount keeps its own currency.</p></div>' +
      '<div class="field"><label for="cloud-hh-tz">Time zone</label><input class="input" id="cloud-hh-tz" name="timezone" value="' + E(defaultTimezone()) + '" maxlength="60" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Create household</button></form>' +
      '<p class="muted mt18"><a href="#/cloud/home">Back to your households</a></p>';
  };

  /* ---------- household money: accounts, categories and transactions, read and written through RLS-protected functions ---------- */
  var KINDS = { bank: 'Bank', cash: 'Cash', wallet: 'Wallet', card: 'Card', investment: 'Investment', other: 'Other' };
  var MONEY = /^\d{1,12}(\.\d{1,2})?$/;

  function loadDetail(id) {
    var d = { id: id, loading: true, ready: false, error: '', accounts: [], categories: [], transactions: [] };
    Y.cloudState.detail = d;
    var q = 'household_id=eq.' + encodeURIComponent(id);
    Promise.all([
      Y.cloud.select('accounts?select=id,name,kind,currency,opening_balance,archived&' + q + '&order=created_at.asc'),
      Y.cloud.select('categories?select=id,name,kind&' + q + '&archived=eq.false&order=name.asc'),
      Y.cloud.select('transactions?select=id,kind,amount,currency,occurred_on,memo,account_id,category_id&' + q + '&order=occurred_on.desc,created_at.desc&limit=50')
    ]).then(function (r) {
      d.accounts = r[0] || []; d.categories = r[1] || []; d.transactions = r[2] || [];
    }, function (err) {
      d.error = (err && err.message) || 'Could not load this household.';
    }).then(function () { d.loading = false; d.ready = true; Y.route(); });
  }

  function money(amount, cur) {
    var n = Number(amount);
    return E(cur) + ' ' + (isFinite(n) ? n.toFixed(2) : '—');
  }

  function today() {
    var t = new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  }

  S.cloudHousehold = function (ctx) {
    var id = ctx && ctx.id;
    if (!id) return '<p>That household was not found.</p>';
    var d = Y.cloudState.detail;
    if (!d || d.id !== id) { loadDetail(id); d = Y.cloudState.detail; }
    if (!d.ready) return '<p class="muted" role="status">Loading household money…</p>';
    if (d.error) return '<div class="notice is-warning" role="alert"><p>' + E(d.error) + '</p></div><p class="mt12"><a href="#/cloud/home">Back to your households</a></p>';

    var hid = E(id);
    var accounts = d.accounts.filter(function (a) { return !a.archived; });
    var accountList = accounts.length ? accounts.map(function (a) {
      return '<li><strong>' + E(a.name) + '</strong> · ' + E(KINDS[a.kind] || a.kind) + ' · ' + E(a.currency) + ' · opening ' + money(a.opening_balance, a.currency) + '</li>';
    }).join('') : '<li class="muted">No accounts yet.</li>';
    var catOptions = d.categories.map(function (c) { return '<option value="' + E(c.id) + '">' + E(c.name) + ' (' + E(c.kind) + ')</option>'; }).join('');
    var accOptions = accounts.map(function (a) { return '<option value="' + E(a.id) + '">' + E(a.name) + ' · ' + E(a.currency) + '</option>'; }).join('');
    var txList = d.transactions.length ? '<ul class="list-plain">' + d.transactions.map(function (t) {
      var acc = d.accounts.filter(function (a) { return a.id === t.account_id; })[0];
      return '<li>' + E(t.occurred_on) + ' · ' + (t.kind === 'income' ? 'In' : 'Out') + ' ' + money(t.amount, t.currency) + (acc ? ' · ' + E(acc.name) : '') + (t.memo ? ' · ' + E(t.memo) : '') + '</li>';
    }).join('') + '</ul>' : '<p class="muted">No transactions recorded yet.</p>';

    return '<h1 class="display">Household money</h1>' +
      '<section class="card mt12"><h2 class="h-card-title">Accounts</h2><ul class="list-plain">' + accountList + '</ul></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Add an account</h2>' +
      '<form id="form-cloud-account" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-acc-name">Account name</label><input class="input" id="cloud-acc-name" name="name" maxlength="80" required></div>' +
      '<div class="field"><label for="cloud-acc-kind">Type</label><select class="input" id="cloud-acc-kind" name="kind">' + Object.keys(KINDS).map(function (k) { return '<option value="' + k + '">' + KINDS[k] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="cloud-acc-currency">Currency</label><select class="input" id="cloud-acc-currency" name="currency">' + options(CURRENCIES, 'INR') + '</select></div>' +
      '<div class="field"><label for="cloud-acc-opening">Opening balance</label><input class="input" id="cloud-acc-opening" name="opening" inputmode="decimal" value="0"></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Add account</button></form></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Record a transaction</h2>' +
      (accounts.length ? '<form id="form-cloud-tx" data-household="' + hid + '" novalidate>' +
        '<div class="field"><label for="cloud-tx-kind">Type</label><select class="input" id="cloud-tx-kind" name="kind"><option value="expense">Expense</option><option value="income">Income</option></select></div>' +
        '<div class="field"><label for="cloud-tx-account">Account</label><select class="input" id="cloud-tx-account" name="account">' + accOptions + '</select></div>' +
        '<div class="field"><label for="cloud-tx-category">Category (optional)</label><select class="input" id="cloud-tx-category" name="category"><option value="">No category</option>' + catOptions + '</select></div>' +
        '<div class="field"><label for="cloud-tx-amount">Amount</label><input class="input" id="cloud-tx-amount" name="amount" inputmode="decimal" required><p class="small muted">In the account’s currency.</p></div>' +
        '<div class="field"><label for="cloud-tx-date">Date</label><input class="input" id="cloud-tx-date" name="occurred" type="date" value="' + today() + '" required></div>' +
        '<div class="field"><label for="cloud-tx-memo">Note (optional)</label><input class="input" id="cloud-tx-memo" name="memo" maxlength="200"></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Record transaction</button></form>'
        : '<p class="muted">Add an account first.</p>') + '</section>' +
      '<section class="card mt12"><h2 class="h-card-title">Recent transactions</h2>' + txList + '</section>' +
      '<p class="mt18"><a href="#/cloud/home">Back to your households</a></p>';
  };

  var SCREENS = {
    'cloud-sign-in': S.cloudSignIn,
    'cloud-sign-up': S.cloudSignUp,
    'cloud-check': S.cloudCheck,
    'cloud-forgot': S.cloudForgot,
    'cloud-reset': S.cloudReset,
    'cloud-home': S.cloudHome,
    'cloud-household-new': S.cloudHouseholdNew,
    'cloud-household': S.cloudHousehold
  };
  Y.cloudScreenFor = function (name, ctx) { return SCREENS[name] ? SCREENS[name](ctx) : ''; };
  Y.cloudScreenNames = Object.keys(SCREENS);

  /* ---------- submissions ---------- */
  /* form.name is the form’s own property, so named controls are read through form.elements. */
  function fld(form, n) { return form.elements && form.elements.namedItem ? form.elements.namedItem(n) : form[n]; }
  function busy(form, on) {
    var b = form.querySelector('button[type="submit"]');
    if (b) { b.disabled = on; b.setAttribute('aria-busy', String(on)); }
  }
  function clearPasswords(form) {
    Array.prototype.forEach.call(form.querySelectorAll('input[type="password"]'), function (i) { i.value = ''; });
  }

  Y.submitCloud = function (form, message, setError) {
    var id = form.id;
    if (id === 'form-cloud-signin') {
      var email = form.email.value.trim().toLowerCase(), pw = form.password.value;
      if (!emailOk(email)) { setError(form, 'cloud-signin-email', 'Enter a valid email address.'); return; }
      if (!pw) { setError(form, 'cloud-signin-password', 'Enter your password.'); return; }
      busy(form, true);
      return Y.cloud.signIn(email, pw).then(function () {
        clearPasswords(form); Y.cloudState.households = null; Y.go('#/cloud/home');
      }, function (err) {
        clearPasswords(form); busy(form, false);
        message(form, 'error', err.message || Y.cloud.friendly('unknown'));
      });
    }
    if (id === 'form-cloud-signup') {
      var name = fld(form, 'name').value.trim(), em = form.email.value.trim().toLowerCase(), p = form.password.value;
      if (!name) { setError(form, 'cloud-signup-name', 'Enter your name.'); return; }
      if (!emailOk(em)) { setError(form, 'cloud-signup-email', 'Enter a valid email address.'); return; }
      if (p.length < MIN_PASSWORD) { setError(form, 'cloud-signup-password', 'Use at least ' + MIN_PASSWORD + ' characters.'); return; }
      busy(form, true);
      return Y.cloud.signUp(em, p, name).then(function (res) {
        clearPasswords(form);
        Y.cloudState.pendingEmail = em;
        Y.cloudState.households = null;
        Y.go(res.needsConfirmation ? '#/cloud/check' : '#/cloud/home');
      }, function (err) {
        clearPasswords(form); busy(form, false);
        message(form, 'error', err.message);
      });
    }
    if (id === 'form-cloud-resend') {
      var pending = Y.cloudState.pendingEmail;
      if (!pending) { message(form, 'error', 'Sign up again to get a new link.'); return; }
      busy(form, true);
      return Y.cloud.resendConfirmation(pending).then(function () {
        busy(form, false); message(form, 'info', 'We sent the link again. Check your inbox and spam folder.');
      }, function (err) { busy(form, false); message(form, 'error', err.message); });
    }
    if (id === 'form-cloud-forgot') {
      var fe = form.email.value.trim().toLowerCase();
      if (!emailOk(fe)) { setError(form, 'cloud-forgot-email', 'Enter a valid email address.'); return; }
      busy(form, true);
      return Y.cloud.requestPasswordReset(fe).then(function () {
        busy(form, false);
        message(form, 'info', 'If an account exists for that address, a reset link is on its way.');
      }, function (err) { busy(form, false); message(form, 'error', err.message); });
    }
    if (id === 'form-cloud-reset') {
      var np = form.password.value;
      if (np.length < MIN_PASSWORD) { setError(form, 'cloud-reset-password', 'Use at least ' + MIN_PASSWORD + ' characters.'); return; }
      busy(form, true);
      return Y.cloud.updatePassword(np).then(function () {
        clearPasswords(form); Y.go('#/cloud/home');
      }, function (err) { clearPasswords(form); busy(form, false); message(form, 'error', err.message); });
    }
    if (id === 'form-cloud-household') {
      var hn = fld(form, 'name').value.trim(), cur = form.currency.value, country = form.country.value, tz = form.timezone.value.trim();
      if (hn.length < 2 || hn.length > 60) { setError(form, 'cloud-hh-name', 'Use between 2 and 60 characters.'); return; }
      if (!CURRENCIES[cur]) { setError(form, 'cloud-hh-currency', 'Choose a currency from the list.'); return; }
      if (!COUNTRIES[country]) { setError(form, 'cloud-hh-country', 'Choose a country from the list.'); return; }
      if (!tzOk(tz)) { setError(form, 'cloud-hh-tz', 'Enter a time zone such as Asia/Kolkata.'); return; }
      busy(form, true);
      return Y.cloud.rpc('create_household', { p_name: hn, p_currency: cur, p_country: country, p_timezone: tz }).then(function () {
        Y.cloudState.households = null;
        Y.go('#/cloud/home');
      }, function (err) { busy(form, false); message(form, 'error', err.message); });
    }
    if (id === 'form-cloud-account') {
      var ah = form.getAttribute('data-household');
      var an = fld(form, 'name').value.trim(), ak = form.kind.value, ac = form.currency.value, ao = form.opening.value.trim() || '0';
      if (an.length < 1 || an.length > 80) { setError(form, 'cloud-acc-name', 'Use 1 to 80 characters.'); return; }
      if (!KINDS[ak]) { setError(form, 'cloud-acc-kind', 'Choose a type from the list.'); return; }
      if (!CURRENCIES[ac]) { setError(form, 'cloud-acc-currency', 'Choose a currency from the list.'); return; }
      if (!MONEY.test(ao)) { setError(form, 'cloud-acc-opening', 'Enter an amount such as 1500 or 1500.50.'); return; }
      busy(form, true);
      return Y.cloud.rpc('create_account', { p_household: ah, p_name: an, p_kind: ak, p_currency: ac, p_opening: ao }).then(function () {
        Y.cloudState.detail = null; Y.route();
      }, function (err) { busy(form, false); message(form, 'error', err.message); });
    }
    if (id === 'form-cloud-tx') {
      var th = form.getAttribute('data-household');
      var tk = form.kind.value, ta = form.amount.value.trim(), tdt = form.occurred.value, tacc = form.account.value, tcat = form.category.value || null, tm = form.memo.value.trim();
      if (!MONEY.test(ta) || Number(ta) <= 0) { setError(form, 'cloud-tx-amount', 'Enter an amount greater than zero, such as 250 or 250.50.'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tdt)) { setError(form, 'cloud-tx-date', 'Choose a date.'); return; }
      if (!tacc) { setError(form, 'cloud-tx-account', 'Choose an account.'); return; }
      busy(form, true);
      return Y.cloud.rpc('record_transaction', { p_household: th, p_account: tacc, p_category: tcat, p_kind: tk, p_amount: ta, p_occurred: tdt, p_memo: tm || null }).then(function () {
        Y.cloudState.detail = null; Y.route();
      }, function (err) { busy(form, false); message(form, 'error', err.message); });
    }
    return null;
  };
})();
