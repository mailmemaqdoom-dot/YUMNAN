/* YUMNAN screens: household identity, permissions, settings, more, and the public preview screens. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function permList(m) {
    var yes = Y.PERMS.filter(function (p) { return m.role === 'Owner' || m.perms[p.key]; }).map(function (p) { return p.label; });
    var no = Y.PERMS.filter(function (p) { return !(m.role === 'Owner' || m.perms[p.key]); }).map(function (p) { return p.label; });
    return { yes: yes, no: no };
  }

  /* ---------- more ---------- */
  S.more = function () {
    var items = Y.navItems(true).filter(function (i) { return !i.primary; }).map(function (i) {
      return '<a class="list-item" href="' + i.href + '">' + Y.ICON[i.icon] + '<div class="list-main"><div class="list-title">' + E(i.label) + '</div><div class="list-sub">' + E(i.hint) + '</div></div></a>';
    }).join('');
    return '<div class="screen-head"><h1 class="display">More</h1><p>Everything else in YUMNAN.</p></div><div class="list">' + items + ('<a class="list-item" href="#/requests">' + Y.ICON.money + '<div class="list-main"><div class="list-title">Money requests</div><div class="list-sub">Ask for money, track approvals, and settle what you spent</div></div></a>') + (Y.state.data.plans.length ? '<a class="list-item" href="#/my-plan">' + Y.ICON.money + '<div class="list-main"><div class="list-title">My spending plan</div><div class="list-sub">What is available to you, and what is waiting for approval</div></div></a>' : '') + '</div>';
  };

  /* ---------- settings ---------- */
  S.settings = function () {
    var me = Y.me(), h = Y.state.data.household;
    var install = '';
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    if (standalone) install = '<p>' + Y.chip('Installed') + '</p><p class="small muted mt8">YUMNAN is open as an app.</p>';
    else if (Y.state.install) install = '<button class="btn btn-primary btn-small" type="button" data-action="install">Install YUMNAN</button><p class="small muted mt8">Adds YUMNAN to your home screen.</p>';
    else {
      var ua = navigator.userAgent || '';
      if (/iPhone|iPad|iPod/.test(ua)) install = '<ol class="stack small"><li>Open this page in Safari.</li><li>Tap Share, then <strong>Add to Home Screen</strong>.</li></ol>';
      else if (/Android/.test(ua)) install = '<ol class="stack small"><li>Open the browser menu.</li><li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li></ol>';
      else install = '<p class="small muted">In Chrome or Edge, use the install icon in the address bar, then choose <strong>Install YUMNAN</strong>.</p>';
    }
    return '<div class="screen-head"><p class="eyebrow">You</p><h1 class="display">Settings</h1></div>' +
      '<section class="card"><h2 class="h-card-title">Profile</h2><div class="list-item static pl0"><span class="avatar" aria-hidden="true">' + E(me.name.charAt(0)) + '</span><div class="list-main"><div class="list-title">' + E(me.name) + '</div><div class="list-sub">@' + E(me.username) + ' · ' + E(me.role) + '</div></div></div>' +
        (Y.state.preview ? '<p class="small muted mt8">Preview account · Standard household user · Active. A demonstration sign-in, not production security.</p>' : '') +
        '<p class="small muted mt8">Your username is how your household and Circle see you. It isn’t a password.</p></section>' +
      '<section class="card mt14" aria-labelledby="h-appearance"><h2 class="h-card-title" id="h-appearance">Appearance</h2><p class="small muted mb10">Light, Dark or System. System follows your device. Your choice is remembered on this device.</p>' + Y.themeOptions(document.documentElement.getAttribute('data-theme') || 'system', 'settings') + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Household</h2><p class="small">' + E(h.name) + ' · ' + E(h.identifier) + '</p><p class="small muted">' + E(Y.countryName(h.country)) + ' · currency ' + E(h.currency) + '. Country and currency can differ, and the currency sets how amounts show.</p></section>' +
      (Y.state.preview ? '' : '<section class="card mt14"><h2 class="h-card-title">Viewing as</h2><p class="small muted">Switching the member in the demo bar changes what this device shows. It is not a sign-in.</p></section>') +
      '<section class="card mt14"><h2 class="h-card-title">Install YUMNAN</h2>' + install + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Security and data</h2><p class="small muted">' + (Y.state.preview ? 'The preview sign-in is a demonstration gate on this device, not production security. Real accounts, two-step verification, password changes, export and account deletion arrive later.' : 'Sign-in, two-step verification, password changes, export and account deletion arrive with accounts.') + '</p>' +
        '<div class="row-wrap mt12"><button class="btn btn-secondary btn-small" type="button" disabled>Change password</button><button class="btn btn-secondary btn-small" type="button" disabled>Export data</button></div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Privacy and legal</h2><p class="row-wrap"><a href="#/privacy">Privacy notice</a> · <a href="#/terms">Terms</a></p></section>' +
      (Y.state.preview
        ? '<section class="card mt14"><h2 class="h-card-title">Preview account</h2><p class="small muted">Signing out returns you to the sign-in page. Your preview household stays on this device until you reset it.</p>' +
          '<div class="row-wrap mt12"><button class="btn btn-primary btn-small" type="button" data-action="preview-sign-out">Sign out</button><button class="btn btn-secondary btn-small" type="button" data-action="preview-reset">Reset preview data</button><button class="btn btn-secondary btn-small" type="button" data-action="clear-device">Clear YUMNAN data on this device</button></div></section>'
        : '<section class="card mt14"><h2 class="h-card-title">Leave the demo</h2><p class="small muted">Leaving clears the sample household from this page.</p>' +
          '<div class="row-wrap mt12"><button class="btn btn-secondary btn-small" type="button" data-action="reset-demo">Reset demonstration data</button><button class="btn btn-primary btn-small" type="button" data-action="exit-demo">Exit demo and go to the website</button><button class="btn btn-secondary btn-small" type="button" data-action="clear-device">Clear YUMNAN data on this device</button></div></section>');
  };

  /* ---------- public preview screens ---------- */
  S.login = function () {
    return '<h1 class="display">Sign in to the preview</h1><div class="notice is-warning" role="note"><p><strong>Preview account for product evaluation.</strong> This sign-in is a demonstration gate: the account and its household stay on this device, nothing is sent, and it is not secure production authentication.</p></div>' +
      '<form id="form-login" novalidate>' +
      '<div class="field"><label for="login-email">Email address</label><input class="input" id="login-email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" required></div>' +
      '<div class="field"><label for="login-password">Password</label><div class="input-wrap"><input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required><button type="button" class="toggle-visibility" data-toggle="login-password" aria-pressed="false">Show</button></div></div>' +
      '<p class="row-wrap jc-between"><a href="#/forgot">Forgot password?</a></p>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Sign in</button></form>' +
      '<p class="muted mt18">New to YUMNAN? <a href="#/start">Create an account</a></p>' +
      '<div class="demo-band"><h3>Want to see the app first?</h3><p class="small">Explore a fictional household. Nothing you do is saved to an account.</p><p class="mt10"><a class="btn btn-secondary btn-small" href="#/demo">Explore the YUMNAN demo</a></p></div>';
  };

  S.forgot = function () {
    return '<h1 class="display">Forgot your password?</h1><p class="lede">Password reset arrives with accounts. This preview doesn’t send anything.</p>' +
      '<form id="form-forgot" novalidate><div class="field"><label for="forgot-email">Email address</label><input class="input" id="forgot-email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="email" required></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Continue</button></form>' +
      '<p class="muted mt18"><a href="#/login">Back to sign in</a></p>';
  };
  S.forgotSent = function () {
    return '<h1 class="display">Check your email</h1><div class="notice is-warning" role="status"><p><strong>No email has been sent.</strong> This preview has no accounts or email, so nothing was checked or sent.</p></div>' +
      '<p class="lede mt18">Once accounts open, a reset link goes to the address on file, if there is an account for it.</p>' +
      '<p class="row-wrap mt18"><a class="btn btn-secondary" href="#/login">Back to sign in</a> <a class="btn btn-primary" href="#/demo">Explore the demo</a></p>';
  };
  S.reset = function () {
    return '<h1 class="display">Choose a new password</h1><p class="lede">Reset works from the link we email once accounts open. This preview can’t change a password.</p>' +
      '<form id="form-reset" novalidate><div class="field"><label for="reset-password">New password</label><div class="input-wrap"><input class="input" id="reset-password" type="password" autocomplete="new-password" minlength="12" required><button type="button" class="toggle-visibility" data-toggle="reset-password" aria-pressed="false">Show</button></div></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Save new password</button></form>';
  };
  S.privacy = function () {
    return '<h1 class="display">Privacy</h1><div class="notice is-warning"><p><strong>Draft, pending legal review.</strong> This describes the current preview.</p></div>' +
      '<div class="stack mt18"><div class="card"><h3>This preview stores</h3><p class="small muted mt8">Nothing. The household, members and Circle posts are fictional and held in memory on this page. Forms don’t store or send what you type.</p></div>' +
      '<div class="card"><h3>Passwords</h3><p class="small muted mt8">Passwords are never stored, sent or displayed by this preview.</p></div>' +
      '<div class="card"><h3>Your household’s information</h3><p class="small muted mt8">When accounts open, household financial information stays within the household. Nothing is shared automatically.</p></div></div>';
  };
  S.terms = function () {
    return '<h1 class="display">Terms</h1><div class="notice is-warning"><p><strong>Draft, pending legal review.</strong></p></div>' +
      '<div class="stack mt18"><div class="card"><h3>YUMNAN is not a bank</h3><p class="small muted mt8">It helps households plan and track money. It doesn’t hold or move money and doesn’t give financial advice.</p></div>' +
      '<div class="card"><h3>Sample data</h3><p class="small muted mt8">Households, members, figures and Circle posts in the demo are fictional.</p></div></div>';
  };
})();
