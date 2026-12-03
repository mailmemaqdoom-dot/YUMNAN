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
      return '<section class="card mt12"><h2 class="h-card-title">' + E(h.name) + '</h2><p class="small muted mt8">' + E(r.role) + ' · ' + E(h.master_currency) + (h.country_code ? ' · ' + E(COUNTRIES[h.country_code] || h.country_code) : '') + '</p></section>';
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

  var SCREENS = {
    'cloud-sign-in': S.cloudSignIn,
    'cloud-sign-up': S.cloudSignUp,
    'cloud-check': S.cloudCheck,
    'cloud-forgot': S.cloudForgot,
    'cloud-reset': S.cloudReset,
    'cloud-home': S.cloudHome,
    'cloud-household-new': S.cloudHouseholdNew
  };
  Y.cloudScreenFor = function (name) { return SCREENS[name] ? SCREENS[name]() : ''; };
  Y.cloudScreenNames = Object.keys(SCREENS);

  /* ---------- submissions ---------- */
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
      var name = form.name.value.trim(), em = form.email.value.trim().toLowerCase(), p = form.password.value;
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
      var hn = form.name.value.trim(), cur = form.currency.value, country = form.country.value, tz = form.timezone.value.trim();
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
    return null;
  };
})();
