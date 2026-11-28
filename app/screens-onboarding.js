/* YUMNAN onboarding (Phase 6): welcome, household, owner, and a clear summary. Preview only. Nothing is
   created on a server or in an account, and no password is collected. Currency is never asked for here:
   the Master Currency is a household financial setting, chosen later. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = (Y.screens = Y.screens || {});
  var TIMEZONES = [['Asia/Kolkata', 'India (Asia/Kolkata)'], ['Africa/Nairobi', 'East Africa (Africa/Nairobi)'], ['Africa/Lusaka', 'Zambia (Africa/Lusaka)'], ['Asia/Dubai', 'Gulf (Asia/Dubai)'], ['Europe/London', 'United Kingdom (Europe/London)'], ['America/New_York', 'Eastern US (America/New_York)']];

  Y.onboard = function () {
    if (!Y.state.onboard) Y.state.onboard = { household: '', country: 'IN', timezone: 'Asia/Kolkata', owner: { name: '', username: '', email: '' } };
    return Y.state.onboard;
  };

  function steps(n) {
    var labels = ['Welcome', 'Household', 'You', 'Ready'];
    return '<ol class="ob-steps" aria-label="Setup progress">' + labels.map(function (l, i) {
      return '<li class="' + (i + 1 < n ? 'done' : i + 1 === n ? 'current' : '') + '"' + (i + 1 === n ? ' aria-current="step"' : '') + '><span>' + (i + 1) + '</span>' + E(l) + '</li>';
    }).join('') + '</ol>';
  }

  S.start = function () {
    return '<div class="ob-hero"><p class="eyebrow">Welcome to YUMNAN</p><h1 class="display">Money managed. <em>Life made calmer.</em></h1>' +
      '<p class="lede">Setting up takes a couple of minutes. You name your household, add yourself as its Owner, and then explore. Nothing is saved to a real account yet.</p></div>' +
      '<ul class="ob-points"><li><strong>Clarity.</strong> One clear place for every account, in any currency.</li><li><strong>Control.</strong> You decide who sees what.</li><li><strong>Encouragement.</strong> Recognition for steady habits, never pressure.</li></ul>' +
      '<div class="row-wrap mt18"><a class="btn btn-primary btn-block" href="#/start/household">Begin setup</a></div>' +
      '<div class="row-wrap mt10"><a class="btn btn-secondary btn-block" href="#/demo">Explore the demo first</a></div>' +
      '<p class="muted mt18 small">Already here before? <a href="#/login">Sign in preview</a></p>';
  };

  S.startHousehold = function () {
    var o = Y.onboard();
    var tz = TIMEZONES.map(function (t) { return '<option value="' + t[0] + '"' + (o.timezone === t[0] ? ' selected' : '') + '>' + E(t[1]) + '</option>'; }).join('');
    return steps(2) + '<h1 class="display">Name your household</h1><p class="lede">Something everyone will recognise. You can change it later in household settings.</p>' +
      '<form id="form-start-household" novalidate>' +
      '<div class="field"><label for="sh-name">Household name</label><input class="input" id="sh-name" name="household" type="text" maxlength="40" required value="' + E(o.household) + '" placeholder="For example: The Maple Court household" aria-describedby="sh-name-hint"><span class="hint" id="sh-name-hint">Shown on invitations and your home screen.</span></div>' +
      Y.comboHtml('sh-country', 'Primary country or location', 'country', o.country, 'Helps us suggest sensible regional settings.') +
      '<div class="field"><label for="sh-tz">Time zone</label><select class="input" id="sh-tz" name="timezone">' + tz + '</select><span class="hint">Used for dates and reminders. Your currency is chosen separately, later.</span></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt14"><a class="btn btn-secondary" href="#/start">Back</a><button class="btn btn-primary" type="submit">Continue</button></div></form>';
  };

  S.startOwner = function () {
    var o = Y.onboard();
    return steps(3) + '<h1 class="display">Your Owner profile</h1><p class="lede">You will manage the household’s settings and permissions. Others will see your display name and username.</p>' +
      '<form id="form-start-owner" novalidate>' +
      '<div class="field"><label for="so-name">Your name</label><input class="input" id="so-name" name="name" type="text" autocomplete="name" maxlength="60" required value="' + E(o.owner.name) + '"></div>' +
      '<div class="field"><label for="so-user">Username</label><input class="input" id="so-user" name="username" type="text" autocapitalize="none" spellcheck="false" maxlength="24" required value="' + E(o.owner.username) + '" aria-describedby="so-user-hint"><span class="hint" id="so-user-hint">3 to 24 letters, numbers, dots or underscores. It doesn’t need to match anyone else’s.</span></div>' +
      '<div class="field"><label for="so-email">Email address</label><input class="input" id="so-email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="email" required value="' + E(o.owner.email) + '" aria-describedby="so-email-hint"><span class="hint" id="so-email-hint">Used later for invitations and account recovery. Nothing is sent now.</span></div>' +
      '<div class="checkbox"><input id="so-age" name="age" type="checkbox" required><div><label for="so-age">I am 18 or older.</label></div></div>' +
      '<div class="checkbox"><input id="so-terms" name="terms" type="checkbox" required><div><label for="so-terms">I have read the <a href="#/terms">terms</a> and the <a href="#/privacy">privacy notice</a>. Both are drafts pending review.</label></div></div>' +
      '<p class="small muted">No password is collected in this preview. Sign-in will be set up when accounts open.</p>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt14"><a class="btn btn-secondary" href="#/start/household">Back</a><button class="btn btn-primary" type="submit">Review</button></div></form>';
  };

  S.startReady = function () {
    var o = Y.onboard();
    if (!o.household || !o.owner.name) return Y.unavailable('Let’s start from the beginning', 'Your setup details are not complete yet.') + '<p class="mt14"><a class="btn btn-primary" href="#/start">Start setup</a></p>';
    return steps(4) + '<h1 class="display">Here is your household</h1>' +
      '<section class="card ready-card"><dl class="facts"><dt>Household</dt><dd>' + E(o.household) + '</dd><dt>Location</dt><dd>' + E(Y.countryName(o.country)) + '</dd><dt>Time zone</dt><dd>' + E(o.timezone) + '</dd><dt>Owner</dt><dd>' + E(o.owner.name) + ' · @' + E(o.owner.username) + '</dd></dl></section>' +
      '<div class="notice mt14" role="status"><p><strong>Preview only.</strong> Nothing has been created on a server or in an account. Your details stay on this device for the demonstration.</p></div>' +
      '<p class="small muted mt14">Your Master Currency is chosen in Household financial settings, after you open the app. Accounts can use any currency.</p>' +
      '<div class="row-wrap mt18"><button class="btn btn-primary" type="button" data-action="start-demo">Open the demo household</button><a class="btn btn-secondary" href="#/start/owner">Edit my details</a></div>';
  };

  Y.submitStartHousehold = function (form, message, setError) {
    var name = form.household.value.trim(), c = form.querySelector('#sh-country-value').value, tz = form.timezone.value;
    if (name.length < 2) { setError(form, 'sh-name', 'Give your household a name, for example The Maple Court household.'); return message(form, 'error', 'Please check the highlighted field.'); }
    if (!c) { setError(form, 'sh-country', 'Choose a country from the list.'); return message(form, 'error', 'Please check the highlighted field.'); }
    var o = Y.onboard(); o.household = name.slice(0, 40); o.country = c; o.timezone = tz;
    return Y.go('#/start/owner');
  };

  Y.submitStartOwner = function (form, message, setError) {
    var name = form.querySelector('#so-name').value.trim(), user = form.username.value.trim().toLowerCase(), email = form.email.value.trim(), bad = false;
    if (name.length < 2) { setError(form, 'so-name', 'Enter your name.'); bad = true; }
    if (!/^[a-z0-9_.]{3,24}$/.test(user)) { setError(form, 'so-user', 'Use 3 to 24 letters, numbers, dots or underscores.'); bad = true; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setError(form, 'so-email', 'Enter a valid email address.'); bad = true; }
    if (!form.age.checked) { setError(form, 'so-age', 'YUMNAN is for adults. Please confirm you are 18 or older.'); bad = true; }
    if (!form.terms.checked) { setError(form, 'so-terms', 'Please accept to continue.'); bad = true; }
    if (bad) return message(form, 'error', 'Please check the highlighted fields.');
    var o = Y.onboard(); o.owner = { name: name.slice(0, 60), username: user, email: email };
    return Y.go('#/start/ready');
  };
})();
