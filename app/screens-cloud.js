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
    var d = { id: id, loading: true, ready: false, error: '', accounts: [], categories: [], transactions: [], income: [], assets: [], liabilities: [], goals: [], declarations: [], requests: [], totals: [] };
    Y.cloudState.detail = d;
    var q = 'household_id=eq.' + encodeURIComponent(id);
    Promise.all([
      Y.cloud.select('accounts?select=id,name,kind,currency,opening_balance,archived&' + q + '&order=created_at.asc'),
      Y.cloud.select('categories?select=id,parent_id,name,kind,is_system,archived&or=(is_system.eq.true,household_id.eq.' + encodeURIComponent(id) + ')&order=sort_order.asc,name.asc'),
      Y.cloud.select('transactions?select=id,kind,amount,currency,occurred_on,memo,account_id,category_id,payment_method,merchant,description,recurring,details&' + q + '&order=occurred_on.desc,created_at.desc&limit=50'),
      Y.cloud.select('income_sources?select=id,name,kind,currency,monthly_amount&' + q + '&order=created_at.asc'),
      Y.cloud.select('assets?select=id,name,kind,currency,value&' + q + '&order=created_at.asc'),
      Y.cloud.select('liabilities?select=id,name,kind,currency,balance&' + q + '&order=created_at.asc'),
      Y.cloud.select('savings_goals?select=id,name,currency,target_amount,saved_amount&' + q + '&order=created_at.asc'),
      Y.cloud.select('declarations?select=id,period,currency,monthly_income,total_assets,total_liabilities,net_worth&' + q + '&order=period.desc'),
      Y.cloud.select('money_requests?select=id,amount,currency,purpose,status,requested_by,decision_note,created_at&' + q + '&order=created_at.desc&limit=30'),
      Y.cloud.rpc('category_totals', { p_household: id, p_from: monthStart(), p_to: today() }).catch(function () { return []; })
    ]).then(function (r) {
      d.accounts = r[0] || []; d.categories = r[1] || []; d.transactions = r[2] || [];
      d.income = r[3] || []; d.assets = r[4] || []; d.liabilities = r[5] || []; d.goals = r[6] || [];
      d.declarations = r[7] || []; d.requests = r[8] || []; d.totals = r[9] || [];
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

  var INCOME_KINDS = { salary: 'Salary', business: 'Business', other: 'Other' };
  var ASSET_KINDS = { property: 'Property', vehicle: 'Vehicle', investment: 'Investment', cash_equivalent: 'Cash equivalent', other: 'Other' };
  var LIAB_KINDS = { loan: 'Loan', card: 'Credit card', other: 'Other' };

  function lastMonth() {
    var t = new Date();
    t.setMonth(t.getMonth() - 1);
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0');
  }

  function kindSelect(id, map) {
    return '<select class="input" id="' + id + '" name="kind">' + Object.keys(map).map(function (k) { return '<option value="' + k + '">' + E(map[k]) + '</option>'; }).join('') + '</select>';
  }

  function listOf(rows, render) { return rows.length ? rows.map(render).join('') : '<li class="muted">None yet.</li>'; }

  /* ---------- expense taxonomy: main → subcategory → optional detail ---------- */
  function monthStart() { return today().slice(0, 8) + '01'; }
  function newKey() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = new Uint8Array(16); window.crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  var FUEL_SUBS = ['Petrol', 'Diesel', 'CNG', 'EV Charging'];
  var FUEL_TYPES = { petrol: 'Petrol', diesel: 'Diesel', cng: 'CNG', ev: 'Electric' };
  var PAYMENTS = { cash: 'Cash', upi: 'UPI', debit_card: 'Debit card', credit_card: 'Credit card', bank_transfer: 'Bank transfer', other: 'Other' };

  function catById(d, id) { return d.categories.filter(function (c) { return c.id === id; })[0] || null; }
  function catLabel(d, c) {
    if (!c) return 'Uncategorised';
    if (!c.parent_id) return c.name;
    var p = catById(d, c.parent_id);
    return (p ? p.name + ' › ' : '') + c.name;
  }
  /* Only active subcategories take a transaction; mains are groups. Archived ones stay visible in history. */
  function pickerOptions(d, q, kind, selectedId) {
    var needle = (q || '').trim().toLowerCase();
    return d.categories.filter(function (m) { return !m.parent_id && !m.archived; }).map(function (m) {
      var subs = d.categories.filter(function (s) {
        if (s.parent_id !== m.id || s.archived || s.kind !== kind) return false;
        return !needle || s.name.toLowerCase().indexOf(needle) >= 0 || m.name.toLowerCase().indexOf(needle) >= 0;
      });
      if (!subs.length) return '';
      return '<optgroup label="' + E(m.name) + '">' + subs.map(function (s) {
        return '<option value="' + E(s.id) + '"' + (s.id === selectedId ? ' selected' : '') + '>' + E(s.name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
  }
  /* Which contextual block a category needs: fuel, LPG cylinder, or none. */
  function contextFor(d, c) {
    if (!c || !c.parent_id) return '';
    var p = catById(d, c.parent_id);
    if (p && p.name === 'Transport' && FUEL_SUBS.indexOf(c.name) >= 0) return 'fuel';
    if (c.name === 'LPG Cylinder') return 'lpg';
    return '';
  }
  /* Recent and frequent: most used first, ties broken by most recent use. Transactions arrive newest first. */
  function quickPicks(d) {
    var count = {}, last = {};
    d.transactions.forEach(function (t, i) {
      if (!t.category_id) return;
      count[t.category_id] = (count[t.category_id] || 0) + 1;
      if (last[t.category_id] === undefined) last[t.category_id] = i;
    });
    return Object.keys(count).filter(function (id) {
      var c = catById(d, id); return c && c.parent_id && !c.archived;
    }).sort(function (x, y) { return (count[y] - count[x]) || (last[x] - last[y]); }).slice(0, 6);
  }
  function txKey() { return Y.cloudState.txKey || (Y.cloudState.txKey = newKey()); }

  function fuelFieldsHtml() {
    return '<div class="field"><label for="cloud-tx-odo">Odometer (km)</label><input class="input" id="cloud-tx-odo" name="odometer" inputmode="numeric" maxlength="8"></div>' +
      '<div class="field"><label for="cloud-tx-fueltype">Fuel type</label><select class="input" id="cloud-tx-fueltype" name="fueltype"><option value="">Not recorded</option>' + Object.keys(FUEL_TYPES).map(function (k) { return '<option value="' + k + '">' + FUEL_TYPES[k] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="cloud-tx-qty">Quantity (litres, kg or kWh)</label><input class="input" id="cloud-tx-qty" name="quantity" inputmode="decimal"></div>' +
      '<div class="field"><label for="cloud-tx-unit">Price per unit</label><input class="input" id="cloud-tx-unit" name="unitprice" inputmode="decimal"></div>' +
      '<div class="field"><label for="cloud-tx-station">Station</label><input class="input" id="cloud-tx-station" name="station" maxlength="80"></div>' +
      '<div class="field"><label for="cloud-tx-refill">Fill-up</label><select class="input" id="cloud-tx-refill" name="refill"><option value="full">Full tank</option><option value="partial">Partial</option></select></div>';
  }
  function lpgFieldsHtml() {
    return '<div class="field"><label for="cloud-tx-gas">Gas connection</label><input class="input" id="cloud-tx-gas" name="gasconnection" maxlength="80"></div>' +
      '<div class="field"><label for="cloud-tx-kg">Cylinder size (kg)</label><input class="input" id="cloud-tx-kg" name="cylinderkg" inputmode="decimal"></div>' +
      '<div class="field"><label for="cloud-tx-refilldate">Refill date</label><input class="input" id="cloud-tx-refilldate" name="refilldate" type="date"></div>' +
      '<div class="field"><label for="cloud-tx-refillprice">Cylinder price</label><input class="input" id="cloud-tx-refillprice" name="refillprice" inputmode="decimal"></div>' +
      '<div class="field"><label for="cloud-tx-delivery">Delivery charge</label><input class="input" id="cloud-tx-delivery" name="delivery" inputmode="decimal"></div>';
  }
  function txFormHtml(d, hid, accounts) {
    var accOptions = accounts.map(function (a) { return '<option value="' + E(a.id) + '">' + E(a.name) + ' · ' + E(a.currency) + '</option>'; }).join('');
    var quick = quickPicks(d).map(function (id) {
      var c = catById(d, id);
      return '<button class="btn btn-secondary btn-small" type="button" data-action="cloud-cat-pick" data-id="' + E(id) + '">' + E(c.name) + '</button>';
    }).join('');
    return '<form id="form-cloud-tx" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-tx-kind">Type</label><select class="input" id="cloud-tx-kind" name="kind"><option value="expense">Expense</option><option value="income">Income</option></select></div>' +
      '<div class="field"><label for="cloud-tx-account">Account</label><select class="input" id="cloud-tx-account" name="account">' + accOptions + '</select></div>' +
      '<div class="field"><label for="cloud-tx-cat-search">Find a category</label><input class="input" id="cloud-tx-cat-search" type="search" data-cloud-cat-search autocomplete="off" placeholder="For example petrol or groceries"></div>' +
      (quick ? '<div class="row-wrap mt8" role="group" aria-label="Recent and frequent categories">' + quick + '</div>' : '') +
      '<div class="field"><label for="cloud-tx-category">Category</label><select class="input" id="cloud-tx-category" name="category"><option value="">No category</option>' + pickerOptions(d, '', 'expense', '') + '</select></div>' +
      '<div class="field"><label for="cloud-tx-amount">Total amount</label><input class="input" id="cloud-tx-amount" name="amount" inputmode="decimal" required><p class="small muted">In the account’s currency. At least 1.</p></div>' +
      '<div class="field"><label for="cloud-tx-date">Date</label><input class="input" id="cloud-tx-date" name="occurred" type="date" value="' + today() + '" required></div>' +
      '<div class="field"><label for="cloud-tx-payment">Payment method</label><select class="input" id="cloud-tx-payment" name="payment"><option value="">Not recorded</option>' + Object.keys(PAYMENTS).map(function (k) { return '<option value="' + k + '">' + PAYMENTS[k] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="cloud-tx-merchant">Merchant (optional)</label><input class="input" id="cloud-tx-merchant" name="merchant" maxlength="80"></div>' +
      '<div class="field"><label for="cloud-tx-desc">Description (optional)</label><input class="input" id="cloud-tx-desc" name="description" maxlength="120"></div>' +
      '<div class="field"><label for="cloud-tx-memo">Note (optional)</label><input class="input" id="cloud-tx-memo" name="memo" maxlength="200"></div>' +
      '<div class="field"><label><input type="checkbox" id="cloud-tx-recurring" name="recurring"> This repeats regularly</label></div>' +
      '<fieldset class="fieldset" id="cloud-tx-fuel" hidden><legend>Fuel details</legend>' + fuelFieldsHtml() + '</fieldset>' +
      '<fieldset class="fieldset" id="cloud-tx-lpg" hidden><legend>Gas cylinder details</legend>' + lpgFieldsHtml() + '</fieldset>' +
      '<input type="hidden" name="clientKey" value="' + E(txKey()) + '">' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Record transaction</button></form>';
  }
  /* Rebuilds the category list for the chosen type and search text, and shows the matching details block. */
  function refreshTx(form, keepId) {
    var d = Y.cloudState.detail;
    if (!d || !form) return;
    var sel = fld(form, 'category'), keep = keepId !== undefined ? keepId : sel.value;
    var q = form.querySelector('#cloud-tx-cat-search');
    sel.innerHTML = '<option value="">No category</option>' + pickerOptions(d, q ? q.value : '', fld(form, 'kind').value, keep);
    var ctx = contextFor(d, catById(d, sel.value));
    form.querySelector('#cloud-tx-fuel').hidden = ctx !== 'fuel';
    form.querySelector('#cloud-tx-lpg').hidden = ctx !== 'lpg';
  }
  Y.cloudTxChanged = function (form) { refreshTx(form); };
  Y.cloudCategorySearch = function (input) { if (input.form) refreshTx(input.form); };
  Y.cloudPickCategory = function (id) {
    var form = document.getElementById('form-cloud-tx'), d = Y.cloudState.detail, c = d && catById(d, id);
    if (!form || !c) return;
    fld(form, 'kind').value = c.kind;
    var q = form.querySelector('#cloud-tx-cat-search'); if (q) q.value = '';
    refreshTx(form, id);
  };

  Y.cloudCategoryArchive = function (id, archive) {
    return Y.cloud.rpc('set_custom_category_archived', { p_category: id, p_archived: archive }).then(function () {
      Y.cloudState.detail = null; Y.route();
    }, function (err) {
      Y.cloudState.catNotice = (err && err.message) || 'That change could not be saved.';
      Y.cloudState.detail = null; Y.route();
    });
  };

  function customCatHtml(d, hid) {
    var notice = Y.cloudState.catNotice; Y.cloudState.catNotice = '';
    var mine = d.categories.filter(function (c) { return !c.is_system; });
    var list = mine.length ? '<ul class="list-plain">' + mine.map(function (c) {
      var act = c.archived
        ? '<button class="btn btn-secondary btn-small" type="button" data-action="cloud-cat-archive" data-id="' + E(c.id) + '" data-archive="false">Restore</button>'
        : '<button class="btn btn-secondary btn-small" type="button" data-action="cloud-cat-archive" data-id="' + E(c.id) + '" data-archive="true">Archive</button>';
      return '<li>' + E(catLabel(d, c)) + ' · ' + E(c.kind) + (c.archived ? ' · archived' : '') + ' ' + act + '</li>';
    }).join('') + '</ul>' : '<p class="muted">No custom categories yet.</p>';
    var mains = d.categories.filter(function (c) { return !c.parent_id && !c.archived; });
    var parentOpts = '<option value="">New main category</option>' + mains.map(function (m) { return '<option value="' + E(m.id) + '">' + E(m.name) + ' (' + E(m.kind) + ')</option>'; }).join('');
    var renameOpts = mine.filter(function (c) { return !c.archived; }).map(function (c) { return '<option value="' + E(c.id) + '">' + E(catLabel(d, c)) + '</option>'; }).join('');
    return '<section class="card mt12"><h2 class="h-card-title">Categories</h2>' +
      (notice ? '<div class="notice is-warning" role="alert"><p>' + E(notice) + '</p></div>' : '') +
      '<p class="small muted">Standard categories are shared and cannot be changed. Your own sit beside them. Archiving keeps past transactions.</p>' +
      list +
      '<form id="form-cloud-cat-new" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-cat-name">New category name</label><input class="input" id="cloud-cat-name" name="name" maxlength="60" required></div>' +
      '<div class="field"><label for="cloud-cat-parent">Place it under</label><select class="input" id="cloud-cat-parent" name="parent">' + parentOpts + '</select></div>' +
      '<div class="field"><label for="cloud-cat-kind">Type (for a new main category)</label><select class="input" id="cloud-cat-kind" name="kind"><option value="expense">Expense</option><option value="income">Income</option></select></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Add category</button></form>' +
      (renameOpts ? '<form id="form-cloud-cat-rename" data-household="' + hid + '" novalidate class="mt12">' +
        '<div class="field"><label for="cloud-cat-rename-pick">Rename a category</label><select class="input" id="cloud-cat-rename-pick" name="category">' + renameOpts + '</select></div>' +
        '<div class="field"><label for="cloud-cat-rename-name">New name</label><input class="input" id="cloud-cat-rename-name" name="name" maxlength="60" required></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Rename</button></form>' : '') +
      '</section>';
  }
  function totalsHtml(d) {
    var rows = d.totals || [];
    if (!rows.length) return '<p class="muted">Nothing recorded this month yet.</p>';
    function block(list, title) {
      if (!list.length) return '';
      return '<h3 class="small">' + E(title) + '</h3><ul class="list-plain">' + list.map(function (r) {
        return '<li>' + E(r.main_name) + ' › ' + E(r.sub_name) + ' · ' + money(r.total, r.currency) + '</li>';
      }).join('') + '</ul>';
    }
    return block(rows.filter(function (r) { return r.is_consumption; }), 'Spending') +
      block(rows.filter(function (r) { return !r.is_consumption; }), 'Savings and investments (not counted as spending)');
  }

  function modulesHtml(d, hid) {
    var me = Y.cloud.user();
    var mine = me ? me.id : '';
    var goalOptions = d.goals.map(function (g) { return '<option value="' + E(g.id) + '">' + E(g.name) + '</option>'; }).join('');
    var decls = d.declarations.length ? '<ul class="list-plain">' + d.declarations.map(function (x) {
      return '<li><strong>' + E(x.period) + '</strong> · net worth ' + money(x.net_worth, x.currency) + ' · assets ' + money(x.total_assets, x.currency) + ' · liabilities ' + money(x.total_liabilities, x.currency) + ' · monthly income ' + money(x.monthly_income, x.currency) + '</li>';
    }).join('') + '</ul>' : '<p class="muted">No declarations confirmed yet.</p>';
    var reqs = d.requests.length ? '<ul class="list-plain">' + d.requests.map(function (r) {
      var mineReq = r.requested_by === mine;
      var status = r.status === 'pending' ? 'Waiting for a decision' : (r.status === 'approved' ? 'Approved' : 'Declined');
      var actions = (r.status === 'pending' && !mineReq)
        ? '<p class="row-wrap mt8"><button class="btn btn-primary btn-small" type="button" data-action="cloud-decide" data-id="' + E(r.id) + '" data-decision="approved">Approve</button> <button class="btn btn-secondary btn-small" type="button" data-action="cloud-decide" data-id="' + E(r.id) + '" data-decision="declined">Decline</button></p>'
        : '';
      return '<li><strong>' + money(r.amount, r.currency) + '</strong> for ' + E(r.purpose) + ' · ' + (mineReq ? 'Your request' : 'Requested by a member') + ' · ' + status + (r.decision_note ? ' · “' + E(r.decision_note) + '”' : '') + actions + '</li>';
    }).join('') + '</ul>' : '<p class="muted">No requests yet.</p>';

    return '<section class="card mt12"><h2 class="h-card-title">Income</h2><ul class="list-plain">' + listOf(d.income, function (x) {
        return '<li>' + E(x.name) + ' · ' + E(INCOME_KINDS[x.kind] || x.kind) + ' · ' + money(x.monthly_amount, x.currency) + ' a month</li>';
      }) + '</ul>' +
      '<form id="form-cloud-income" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-inc-name">Source name</label><input class="input" id="cloud-inc-name" name="name" maxlength="80" required></div>' +
      '<div class="field"><label for="cloud-inc-kind">Type</label>' + kindSelect('cloud-inc-kind', INCOME_KINDS) + '</div>' +
      '<div class="field"><label for="cloud-inc-currency">Currency</label><select class="input" id="cloud-inc-currency" name="currency">' + options(CURRENCIES, 'INR') + '</select></div>' +
      '<div class="field"><label for="cloud-inc-monthly">Monthly amount</label><input class="input" id="cloud-inc-monthly" name="monthly" inputmode="decimal" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Add income</button></form></section>' +

      '<section class="card mt12"><h2 class="h-card-title">Assets</h2><ul class="list-plain">' + listOf(d.assets, function (x) {
        return '<li>' + E(x.name) + ' · ' + E(ASSET_KINDS[x.kind] || x.kind) + ' · ' + money(x.value, x.currency) + '</li>';
      }) + '</ul>' +
      '<form id="form-cloud-asset" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-ast-name">Asset name</label><input class="input" id="cloud-ast-name" name="name" maxlength="80" required></div>' +
      '<div class="field"><label for="cloud-ast-kind">Type</label>' + kindSelect('cloud-ast-kind', ASSET_KINDS) + '</div>' +
      '<div class="field"><label for="cloud-ast-currency">Currency</label><select class="input" id="cloud-ast-currency" name="currency">' + options(CURRENCIES, 'INR') + '</select></div>' +
      '<div class="field"><label for="cloud-ast-value">Current value</label><input class="input" id="cloud-ast-value" name="value" inputmode="decimal" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Add asset</button></form></section>' +

      '<section class="card mt12"><h2 class="h-card-title">Liabilities</h2><ul class="list-plain">' + listOf(d.liabilities, function (x) {
        return '<li>' + E(x.name) + ' · ' + E(LIAB_KINDS[x.kind] || x.kind) + ' · owed ' + money(x.balance, x.currency) + '</li>';
      }) + '</ul>' +
      '<form id="form-cloud-liability" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-liab-name">Name</label><input class="input" id="cloud-liab-name" name="name" maxlength="80" required></div>' +
      '<div class="field"><label for="cloud-liab-kind">Type</label>' + kindSelect('cloud-liab-kind', LIAB_KINDS) + '</div>' +
      '<div class="field"><label for="cloud-liab-currency">Currency</label><select class="input" id="cloud-liab-currency" name="currency">' + options(CURRENCIES, 'INR') + '</select></div>' +
      '<div class="field"><label for="cloud-liab-balance">Amount owed</label><input class="input" id="cloud-liab-balance" name="balance" inputmode="decimal" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Add liability</button></form></section>' +

      '<section class="card mt12"><h2 class="h-card-title">Savings goals</h2><ul class="list-plain">' + listOf(d.goals, function (g) {
        var left = Number(g.target_amount) - Number(g.saved_amount);
        return '<li><strong>' + E(g.name) + '</strong>: ' + money(g.saved_amount, g.currency) + ' of ' + money(g.target_amount, g.currency) + (left > 0 ? ' · ' + money(left, g.currency) + ' to go' : ' · reached') + '</li>';
      }) + '</ul>' +
      '<form id="form-cloud-goal" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-goal-name">New goal</label><input class="input" id="cloud-goal-name" name="name" maxlength="80" required></div>' +
      '<div class="field"><label for="cloud-goal-currency">Currency</label><select class="input" id="cloud-goal-currency" name="currency">' + options(CURRENCIES, 'INR') + '</select></div>' +
      '<div class="field"><label for="cloud-goal-target">Target</label><input class="input" id="cloud-goal-target" name="target" inputmode="decimal" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Create goal</button></form>' +
      (d.goals.length ? '<form id="form-cloud-goal-add" data-household="' + hid + '" novalidate class="mt12">' +
        '<div class="field"><label for="cloud-goal-pick">Add to a goal</label><select class="input" id="cloud-goal-pick" name="goal">' + goalOptions + '</select></div>' +
        '<div class="field"><label for="cloud-goal-amount">Amount</label><input class="input" id="cloud-goal-amount" name="amount" inputmode="decimal" required></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Add to goal</button></form>' : '') + '</section>' +

      '<section class="card mt12"><h2 class="h-card-title">Monthly declaration</h2>' + decls +
      '<form id="form-cloud-declare" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-decl-period">Month (YYYY-MM)</label><input class="input" id="cloud-decl-period" name="period" value="' + lastMonth() + '" pattern="[0-9]{4}-(0[1-9]|1[0-2])" required><p class="small muted">Confirming freezes this month. Income, assets and liabilities in other currencies must be removed first.</p></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Confirm declaration</button></form></section>' +

      '<section class="card mt12"><h2 class="h-card-title">Money requests</h2>' + reqs +
      '<form id="form-cloud-request" data-household="' + hid + '" novalidate>' +
      '<div class="field"><label for="cloud-req-amount">Amount</label><input class="input" id="cloud-req-amount" name="amount" inputmode="decimal" required></div>' +
      '<div class="field"><label for="cloud-req-currency">Currency</label><select class="input" id="cloud-req-currency" name="currency">' + options(CURRENCIES, 'INR') + '</select></div>' +
      '<div class="field"><label for="cloud-req-purpose">What is it for?</label><input class="input" id="cloud-req-purpose" name="purpose" maxlength="200" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Raise request</button></form></section>';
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
    var txList = d.transactions.length ? '<ul class="list-plain">' + d.transactions.map(function (t) {
      var acc = d.accounts.filter(function (a) { return a.id === t.account_id; })[0];
      var extras = [];
      if (t.payment_method) extras.push(PAYMENTS[t.payment_method] || t.payment_method);
      if (t.merchant) extras.push(t.merchant);
      if (t.recurring) extras.push('repeats');
      return '<li>' + E(t.occurred_on) + ' · ' + (t.kind === 'income' ? 'In' : 'Out') + ' ' + money(t.amount, t.currency) + ' · ' + E(catLabel(d, catById(d, t.category_id))) + (acc ? ' · ' + E(acc.name) : '') + (extras.length ? ' · ' + E(extras.join(' · ')) : '') + (t.memo ? ' · ' + E(t.memo) : '') + '</li>';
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
      '<p class="mt12"><a href="#/cloud/household/' + hid + '/vehicles">Vehicles and maintenance</a></p>' +
      '<p class="mt12"><a href="#/cloud/household/' + hid + '/fuel">Fuel and mileage</a></p>' +
      '<p class="mt12"><a href="#/cloud/household/' + hid + '/dashboard">Household dashboard</a></p>' +
      '<p class="mt12"><a href="#/cloud/household/' + hid + '/gas">Household gas</a></p>' +
      '<section class="card mt12"><h2 class="h-card-title">Record a transaction</h2>' +
      (accounts.length ? txFormHtml(d, hid, accounts) : '<p class="muted">Add an account first.</p>') + '</section>' +
      '<section class="card mt12"><h2 class="h-card-title">This month by category</h2>' + totalsHtml(d) + '</section>' +
      '<section class="card mt12"><h2 class="h-card-title">Recent transactions</h2>' + txList + '</section>' +
      customCatHtml(d, hid) +
      modulesHtml(d, hid) +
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
    'cloud-household': S.cloudHousehold,
    /* Defined in screens-vehicles.js, which loads after this file; resolved when a page is drawn. */
    'cloud-vehicles': function (c) { return S.cloudVehicles(c); },
    'cloud-vehicle-new': function (c) { return S.cloudVehicleNew(c); },
    'cloud-vehicle': function (c) { return S.cloudVehicle(c); },
    'cloud-fuel': function (c) { return S.cloudFuel(c); },
    'cloud-gas': function (c) { return S.cloudGas(c); },
    'cloud-dashboard': function (c) { return S.cloudDashboard(c); }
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
      var th = form.getAttribute('data-household'), dd = Y.cloudState.detail || { categories: [] };
      var tk = fld(form, 'kind').value, ta = fld(form, 'amount').value.trim(), tdt = fld(form, 'occurred').value, tacc = fld(form, 'account').value;
      var tcat = fld(form, 'category').value || null, tm = fld(form, 'memo').value.trim();
      var tpay = fld(form, 'payment').value || null, tmer = fld(form, 'merchant').value.trim(), tdesc = fld(form, 'description').value.trim();
      if (!MONEY.test(ta) || Number(ta) < 1) { setError(form, 'cloud-tx-amount', 'Enter an amount of at least 1, such as 250 or 250.50.'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tdt)) { setError(form, 'cloud-tx-date', 'Choose a date.'); return; }
      if (!tacc) { setError(form, 'cloud-tx-account', 'Choose an account.'); return; }
      if (tpay && !PAYMENTS[tpay]) { setError(form, 'cloud-tx-payment', 'Choose a payment method from the list.'); return; }
      var det = {}, ctx = contextFor(dd, catById(dd, tcat)), bad = null;
      if (ctx === 'fuel') bad = fuelDetails(form, det);
      if (ctx === 'lpg') bad = lpgDetails(form, det);
      if (bad) { setError(form, bad.field, bad.text); return; }

      var args = { p_household: th, p_account: tacc, p_category: tcat, p_kind: tk, p_amount: ta, p_occurred: tdt, p_memo: tm || null,
        p_payment_method: tpay, p_merchant: tmer || null, p_description: tdesc || null, p_recurring: fld(form, 'recurring').checked, p_details: det };
      /* One key per distinct submission: a retry of the same entry is safe, while an edited entry gets a fresh key. */
      var fp = JSON.stringify(args);
      if (Y.cloudState.txFp !== fp) { Y.cloudState.txKey = null; Y.cloudState.txFp = fp; }
      args.p_client_key = txKey();
      busy(form, true);
      return Y.cloud.rpc('record_transaction', args).then(function () {
        Y.cloudState.txKey = null; Y.cloudState.txFp = ''; Y.cloudState.detail = null; Y.route();
      }, function (err) { busy(form, false); message(form, 'error', err.message); });
    }
    if (id.indexOf('form-cloud-') === 0 && MODULE_FORMS[id]) return MODULE_FORMS[id](form, message, setError);
    return null;
  };

  /* Contextual details: fill `det` and return null, or return { field, text } for the first problem. Empty optional fields are left out. */
  function fuelDetails(form, det) {
    var v = fld(form, 'odometer').value.trim();
    if (v) { if (!/^\d{1,7}$/.test(v)) return { field: 'cloud-tx-odo', text: 'Enter the odometer reading in whole kilometres.' }; det.odometer_km = Number(v); }
    v = fld(form, 'fueltype').value;
    if (v) { if (!FUEL_TYPES[v]) return { field: 'cloud-tx-fueltype', text: 'Choose a fuel type from the list.' }; det.fuel_type = v; }
    v = fld(form, 'quantity').value.trim();
    if (v) { if (!moneyOk(v)) return { field: 'cloud-tx-qty', text: 'Enter a quantity greater than zero.' }; det.quantity_litres = Number(v); }
    v = fld(form, 'unitprice').value.trim();
    if (v) { if (!moneyOrZero(v)) return { field: 'cloud-tx-unit', text: 'Enter a price such as 104.50.' }; det.unit_price = Number(v); }
    v = fld(form, 'station').value.trim();
    if (v) { if (v.length > 80) return { field: 'cloud-tx-station', text: 'Use 80 characters or fewer.' }; det.fuel_station = v; }
    det.refill_type = fld(form, 'refill').value === 'partial' ? 'partial' : 'full';
    return null;
  }
  function lpgDetails(form, det) {
    var v = fld(form, 'gasconnection').value.trim();
    if (v) { if (v.length > 80) return { field: 'cloud-tx-gas', text: 'Use 80 characters or fewer.' }; det.gas_connection = v; }
    v = fld(form, 'cylinderkg').value.trim();
    if (v) { if (!moneyOk(v)) return { field: 'cloud-tx-kg', text: 'Enter a cylinder size such as 14.2.' }; det.cylinder_kg = Number(v); }
    v = fld(form, 'refilldate').value;
    if (v) { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { field: 'cloud-tx-refilldate', text: 'Choose a date.' }; det.refill_date = v; }
    v = fld(form, 'refillprice').value.trim();
    if (v) { if (!moneyOk(v)) return { field: 'cloud-tx-refillprice', text: 'Enter a price such as 1100.' }; det.refill_price = Number(v); }
    v = fld(form, 'delivery').value.trim();
    if (v) { if (!moneyOrZero(v)) return { field: 'cloud-tx-delivery', text: 'Enter a charge such as 50, or 0.' }; det.delivery_charge = Number(v); }
    return null;
  }

  /* Each module form validates first, then calls one database function. Success reloads the household. */
  function callFn(form, message, fn, args) {
    busy(form, true);
    return Y.cloud.rpc(fn, args).then(function () {
      Y.cloudState.detail = null; Y.route();
    }, function (err) { busy(form, false); message(form, 'error', err.message); });
  }
  function reject(setError, form, field, text) { setError(form, field, text); return null; }
  function moneyOk(v) { return MONEY.test(v) && Number(v) > 0; }
  function moneyOrZero(v) { return MONEY.test(v); }
  function name80(v) { return v.length >= 1 && v.length <= 80; }

  var MODULE_FORMS = {
    'form-cloud-cat-new': function (form, message, setError) {
      var hid = form.getAttribute('data-household'), n = fld(form, 'name').value.trim(), par = fld(form, 'parent').value || null, k = fld(form, 'kind').value;
      if (!name80(n) || n.length > 60) return reject(setError, form, 'cloud-cat-name', 'Use 1 to 60 characters.');
      /* A subcategory takes its main category's type, so the database never sees a mismatch from this form. */
      var main = par && Y.cloudState.detail ? catById(Y.cloudState.detail, par) : null;
      if (main) k = main.kind;
      if (!main && ['expense', 'income'].indexOf(k) < 0) return reject(setError, form, 'cloud-cat-kind', 'Choose a type.');
      return callFn(form, message, 'create_custom_category', { p_household: hid, p_parent: par, p_name: n, p_kind: k });
    },
    'form-cloud-cat-rename': function (form, message, setError) {
      var cid = fld(form, 'category').value, rn = fld(form, 'name').value.trim();
      if (!cid) return reject(setError, form, 'cloud-cat-rename-pick', 'Choose a category.');
      if (!name80(rn) || rn.length > 60) return reject(setError, form, 'cloud-cat-rename-name', 'Use 1 to 60 characters.');
      return callFn(form, message, 'rename_custom_category', { p_category: cid, p_name: rn });
    },
    'form-cloud-income': function (form, message, setError) {
      var hid = form.getAttribute('data-household'), n = fld(form, 'name').value.trim(), k = form.kind.value, c = form.currency.value, m = form.monthly.value.trim();
      if (!name80(n)) return reject(setError, form, 'cloud-inc-name', 'Use 1 to 80 characters.');
      if (!INCOME_KINDS[k]) return reject(setError, form, 'cloud-inc-kind', 'Choose a type.');
      if (!CURRENCIES[c]) return reject(setError, form, 'cloud-inc-currency', 'Choose a currency.');
      if (!moneyOrZero(m)) return reject(setError, form, 'cloud-inc-monthly', 'Enter an amount such as 80000 or 80000.50.');
      return callFn(form, message, 'add_income_source', { p_household: hid, p_name: n, p_kind: k, p_currency: c, p_monthly: m });
    },
    'form-cloud-asset': function (form, message, setError) {
      var hid = form.getAttribute('data-household'), n = fld(form, 'name').value.trim(), k = form.kind.value, c = form.currency.value, v = form.value.value.trim();
      if (!name80(n)) return reject(setError, form, 'cloud-ast-name', 'Use 1 to 80 characters.');
      if (!ASSET_KINDS[k]) return reject(setError, form, 'cloud-ast-kind', 'Choose a type.');
      if (!CURRENCIES[c]) return reject(setError, form, 'cloud-ast-currency', 'Choose a currency.');
      if (!moneyOrZero(v)) return reject(setError, form, 'cloud-ast-value', 'Enter an amount such as 5000000.');
      return callFn(form, message, 'add_asset', { p_household: hid, p_name: n, p_kind: k, p_currency: c, p_value: v });
    },
    'form-cloud-liability': function (form, message, setError) {
      var hid = form.getAttribute('data-household'), n = fld(form, 'name').value.trim(), k = form.kind.value, c = form.currency.value, b = form.balance.value.trim();
      if (!name80(n)) return reject(setError, form, 'cloud-liab-name', 'Use 1 to 80 characters.');
      if (!LIAB_KINDS[k]) return reject(setError, form, 'cloud-liab-kind', 'Choose a type.');
      if (!CURRENCIES[c]) return reject(setError, form, 'cloud-liab-currency', 'Choose a currency.');
      if (!moneyOrZero(b)) return reject(setError, form, 'cloud-liab-balance', 'Enter an amount such as 2000000.');
      return callFn(form, message, 'add_liability', { p_household: hid, p_name: n, p_kind: k, p_currency: c, p_balance: b });
    },
    'form-cloud-goal': function (form, message, setError) {
      var hid = form.getAttribute('data-household'), n = fld(form, 'name').value.trim(), c = form.currency.value, t = form.target.value.trim();
      if (!name80(n)) return reject(setError, form, 'cloud-goal-name', 'Use 1 to 80 characters.');
      if (!CURRENCIES[c]) return reject(setError, form, 'cloud-goal-currency', 'Choose a currency.');
      if (!moneyOk(t)) return reject(setError, form, 'cloud-goal-target', 'Enter a target greater than zero.');
      return callFn(form, message, 'create_savings_goal', { p_household: hid, p_name: n, p_currency: c, p_target: t });
    },
    'form-cloud-goal-add': function (form, message, setError) {
      var g = form.goal.value, a = form.amount.value.trim();
      if (!g) return reject(setError, form, 'cloud-goal-pick', 'Choose a goal.');
      if (!moneyOk(a)) return reject(setError, form, 'cloud-goal-amount', 'Enter an amount greater than zero.');
      return callFn(form, message, 'add_to_savings_goal', { p_goal: g, p_amount: a });
    },
    'form-cloud-declare': function (form, message, setError) {
      var hid = form.getAttribute('data-household'), p = form.period.value.trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p)) return reject(setError, form, 'cloud-decl-period', 'Use the form YYYY-MM, such as 2026-11.');
      return callFn(form, message, 'confirm_declaration', { p_household: hid, p_period: p });
    },
    'form-cloud-request': function (form, message, setError) {
      var hid = form.getAttribute('data-household'), a = form.amount.value.trim(), c = form.currency.value, p = form.purpose.value.trim();
      if (!moneyOk(a)) return reject(setError, form, 'cloud-req-amount', 'Enter an amount greater than zero.');
      if (!CURRENCIES[c]) return reject(setError, form, 'cloud-req-currency', 'Choose a currency.');
      if (!p) return reject(setError, form, 'cloud-req-purpose', 'Say what the money is for.');
      return callFn(form, message, 'raise_money_request', { p_household: hid, p_amount: a, p_currency: c, p_purpose: p });
    }
  };

  /* Approve or decline a request from its button. Errors from the database are shown in the banner. */
  Y.cloudDecide = function (requestId, decision) {
    return Y.cloud.rpc('decide_money_request', { p_request: requestId, p_decision: decision, p_note: null }).then(function () {
      Y.cloudState.detail = null; Y.route();
    }, function (err) { Y.flash(err.message); });
  };
})();
