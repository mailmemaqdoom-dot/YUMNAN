/* YUMNAN screens: household identity, permissions, settings, more, and the public preview screens. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function permList(m) {
    var yes = Y.PERMS.filter(function (p) { return m.role === 'Owner' || m.perms[p.key]; }).map(function (p) { return p.label; });
    var no = Y.PERMS.filter(function (p) { return !(m.role === 'Owner' || m.perms[p.key]); }).map(function (p) { return p.label; });
    return { yes: yes, no: no };
  }

  /* ---------- household ---------- */
  S.household = function () {
    var h = Y.state.data.household, me = Y.me();
    var members = Y.state.data.members.map(function (m) {
      return '<div class="list-item static"><span class="avatar" aria-hidden="true">' + E(m.name.charAt(0)) + '</span><div class="list-main"><div class="list-title">' + E(m.name) + (m.id === me.id ? ' (you)' : '') + '</div><div class="list-sub">@' + E(m.username) + '</div></div>' + Y.chip(m.role, m.role === 'Owner' ? '' : 'neutral') + '</div>';
    }).join('');
    var mine = permList(me);
    var access = '<section class="card mt14"><h2 class="h-card-title">Your access</h2>' +
      '<p class="small muted">' + E(Y.ROLE_BLURB[me.role]) + '</p>' +
      '<details class="mt10"><summary>What you can do (' + mine.yes.length + ')</summary><ul class="stack small">' + mine.yes.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></details>' +
      '<details class="mt8"><summary>What you can’t do (' + mine.no.length + ')</summary><ul class="stack small">' + mine.no.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></details></section>';
    var invite = Y.can('invite')
      ? '<section class="card mt14"><h2 class="h-card-title">Invite someone</h2><form id="form-invite" novalidate>' +
        '<div class="field"><label for="inv-email">Email address</label><input class="input" id="inv-email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="off" required><span class="hint">Invitations aren’t sent in this demonstration.</span></div>' +
        '<div class="field"><label for="inv-role">Starting role</label><select class="input" id="inv-role" name="role"><option value="Member">Member: records their own money</option><option value="Viewer">Viewer: read-only, as shared</option></select></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Continue</button></form></section>'
      : '<section class="card mt14"><h2 class="h-card-title">Invite someone</h2><p class="small muted">Your role can’t invite members. The Owner can allow this under permissions.</p></section>';
    var perms = Y.can('manage_functions') || me.role === 'Owner' ? '<a class="btn btn-secondary btn-small" href="#/household/permissions">Permissions and roles</a>' : '<p class="small muted">Only the Owner can change permissions.</p>';
    return '<div class="screen-head"><p class="eyebrow">Household</p><h1 class="display">' + E(h.name) + '</h1>' +
      '<p>Identifier <strong>' + E(h.identifier) + '</strong> · ' + E(Y.countryName(h.country)) + ' · ' + E(h.currency) + '</p></div>' +
      '<div class="notice"><p class="small">Sample household for this demonstration. Names, usernames and roles are fictional.</p></div>' +
      '<section class="mt14"><div class="card-head"><h2 class="h-card-title">Members</h2></div><div class="list">' + members + '</div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Permissions</h2><p class="small muted">The Owner decides what each person can see and do. Changes are shown to everyone before they are saved.</p><div class="mt10">' + perms + '</div></section>' +
      access + invite;
  };

  S.householdPermissions = function () {
    var me = Y.me();
    if (!Y.state.permDraft) Y.state.permDraft = JSON.parse(JSON.stringify(Y.state.data.members));
    var draft = Y.state.permDraft;
    var readOnly = me.role !== 'Owner';
    var focus = Y.find(draft, Y.state.permFocus) || draft[1];
    if (focus.role === 'Owner') focus = draft[1];
    var segs = draft.filter(function (m) { return m.role !== 'Owner'; }).map(function (m) {
      var on = m.id === focus.id;
      return '<button class="btn btn-small ' + (on ? 'btn-primary' : 'btn-secondary') + '" type="button" data-action="perm-focus" data-id="' + m.id + '" aria-pressed="' + on + '">' + E(m.name) + '</button>';
    }).join('');
    var toggles = Y.PERMS.map(function (p) {
      var on = focus.role === 'Owner' || !!focus.perms[p.key];
      var disabled = readOnly || focus.role === 'Owner';
      return '<div class="checkbox perm-row"><input id="pm-' + p.key + '" type="checkbox" data-perm="' + p.key + '" data-member="' + focus.id + '"' + (on ? ' checked' : '') + (disabled ? ' disabled' : '') + '><div><label for="pm-' + p.key + '">' + E(p.label) + '</label>' +
        (p.sensitive ? '<div class="small"><span class="chip chip-neutral">Sensitive</span> Granted only on purpose.</div>' : '') + '</div></div>';
    }).join('');
    var roleSel = '<div class="field"><label for="role-' + focus.id + '">Role</label><select class="input" id="role-' + focus.id + '" data-role="' + focus.id + '"' + (readOnly ? ' disabled' : '') + '>' +
      ['Admin', 'Member', 'Viewer'].map(function (r) { return '<option' + (r === focus.role ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select><span class="hint">' + E(Y.ROLE_BLURB[focus.role]) + '</span></div>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Permissions</p><h1 class="display">Permissions and roles</h1>' +
      '<p>' + (readOnly ? 'Only the Owner can change permissions. You can see the current settings.' : 'Choose what each person can see and do. The Owner is always in full control.') + '</p></div>' +
      '<div class="notice"><p class="small"><strong>Owner only:</strong> change ownership, appoint Admins, change Owner privileges, delete the household. These can’t be delegated.</p></div>' +
      '<div class="segmented seg-people" role="group" aria-label="Choose a member">' + segs + '</div>' +
      '<section class="card mt14"><h2 class="h-card-title">' + E(focus.name) + ' <span class="muted">@' + E(focus.username) + '</span></h2>' + roleSel + '<div class="perm-list mt10">' + toggles + '</div></section>' +
      '<section class="card mt14" aria-live="polite"><h2 class="h-card-title">Summary before saving</h2><div id="perm-summary">' + Y.permSummaryHtml() + '</div>' +
      (readOnly ? '' : '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="perm-save">Save changes in demo</button><button class="btn btn-secondary btn-small" type="button" data-action="perm-reset">Discard changes</button></div>') + '</section>' +
      '<p class="small muted mt14">Demonstration only. The permissions shown here are not enforced by a server yet.</p>';
  };

  Y.permSummaryHtml = function () {
    var saved = Y.state.data.members, draft = Y.state.permDraft || saved, lines = [];
    draft.forEach(function (m) {
      var s = Y.find(saved, m.id);
      if (!s || m.role === 'Owner') return;
      if (m.role !== s.role) lines.push(m.name + ': role changes from ' + s.role + ' to ' + m.role + '.');
      Y.PERMS.forEach(function (p) {
        if (!!m.perms[p.key] !== !!s.perms[p.key]) lines.push(m.name + ': ' + (m.perms[p.key] ? 'gains' : 'loses') + ' "' + p.label + '".');
      });
    });
    var body = lines.length ? '<ul class="stack small">' + lines.map(function (l) { return '<li>' + E(l) + '</li>'; }).join('') + '</ul>' : '<p class="small muted">No changes yet.</p>';
    var people = draft.filter(function (m) { return m.role !== 'Owner'; }).map(function (m) {
      var pl = permList(m);
      return '<div class="split-row"><div class="split-label"><strong>' + E(m.name) + ' (' + E(m.role) + ')</strong></div><p class="small">Can: ' + E(pl.yes.length ? pl.yes.join(', ') : 'nothing extra') + '.</p><p class="small muted">Cannot: ' + E(pl.no.length ? pl.no.join(', ') : 'nothing') + '.</p></div>';
    }).join('');
    return body + '<details class="mt10"><summary>Full effect on each person</summary>' + people + '</details>';
  };

  /* ---------- more ---------- */
  S.more = function () {
    var items = Y.navItems(true).filter(function (i) { return !i.primary; }).map(function (i) {
      return '<a class="list-item" href="' + i.href + '">' + Y.ICON[i.icon] + '<div class="list-main"><div class="list-title">' + E(i.label) + '</div><div class="list-sub">' + E(i.hint) + '</div></div></a>';
    }).join('');
    return '<div class="screen-head"><h1 class="display">More</h1><p>Everything else in YUMNAN.</p></div><div class="list">' + items + '</div>';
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
        '<p class="small muted mt8">Your username is how your household and Circle see you. It isn’t a password.</p></section>' +
      '<section class="card mt14" aria-labelledby="h-appearance"><h2 class="h-card-title" id="h-appearance">Appearance</h2><p class="small muted mb10">Light, Dark or System. System follows your device. Your choice is remembered on this device.</p>' + Y.themeOptions(document.documentElement.getAttribute('data-theme') || 'system', 'settings') + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Household</h2><p class="small">' + E(h.name) + ' · ' + E(h.identifier) + '</p><p class="small muted">' + E(Y.countryName(h.country)) + ' · currency ' + E(h.currency) + '. Country and currency can differ, and the currency sets how amounts show.</p></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Viewing as</h2><p class="small muted">Switching the member in the demo bar changes what this device shows. It is not a sign-in.</p></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Install YUMNAN</h2>' + install + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Security and data</h2><p class="small muted">Sign-in, two-step verification, password changes, export and account deletion arrive with accounts.</p>' +
        '<div class="row-wrap mt12"><button class="btn btn-secondary btn-small" type="button" disabled>Change password</button><button class="btn btn-secondary btn-small" type="button" disabled>Export data</button></div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Privacy and legal</h2><p class="row-wrap"><a href="#/privacy">Privacy notice</a> · <a href="#/terms">Terms</a></p></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Leave the demo</h2><p class="small muted">Leaving clears the sample household from this page.</p>' +
        '<div class="row-wrap mt12"><button class="btn btn-primary btn-small" type="button" data-action="exit-demo">Exit demo and go to the website</button><button class="btn btn-secondary btn-small" type="button" data-action="clear-device">Clear YUMNAN data on this device</button></div></section>';
  };

  /* ---------- exchange (planned) ---------- */
  S.exchange = function () {
    return '<div class="screen-head"><p class="eyebrow">More</p><h1 class="display">Exchange</h1><p>Planned for a later phase.</p></div>' +
      '<section class="card"><h2 class="h-card-title">Coming later</h2><p class="small muted">Exchange is where money moves between currencies inside your household, for households that use more than one. It isn’t available yet, and nothing here converts or moves money.</p>' +
      '<p class="small muted mt10">Your primary currency is set during household setup and works without it.</p></section>';
  };

  /* ---------- public preview screens ---------- */
  S.login = function () {
    return '<h1 class="display">Sign in</h1><p class="lede">Accounts open in a later phase. Until then you can look around the demo.</p>' +
      '<form id="form-login" novalidate>' +
      '<div class="field"><label for="login-email">Email address</label><input class="input" id="login-email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" required></div>' +
      '<div class="field"><label for="login-password">Password</label><div class="input-wrap"><input class="input" id="login-password" name="password" type="password" autocomplete="current-password" required><button type="button" class="toggle-visibility" data-toggle="login-password" aria-pressed="false">Show</button></div></div>' +
      '<p class="row-wrap jc-between"><a href="#/forgot">Forgot password?</a></p>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Sign in</button></form>' +
      '<p class="muted mt18">New to YUMNAN? <a href="#/register">Create an account</a></p>' +
      '<div class="demo-band"><h3>Want to see the app first?</h3><p class="small">Explore a fictional household. Nothing you do is saved to an account.</p><p class="mt10"><a class="btn btn-secondary btn-small" href="#/demo">Explore the YUMNAN demo</a></p></div>';
  };

  S.register = function () {
    return '<h1 class="display">Create your household</h1><p class="lede">This preview shows how sign-up will work. Accounts open in a later phase, so nothing is created here.</p>' +
      '<form id="form-register" novalidate>' +
      '<div class="field"><label for="reg-name">Your full name</label><input class="input" id="reg-name" name="name" type="text" autocomplete="name" required maxlength="60"></div>' +
      '<div class="field"><label for="reg-email">Email address</label><input class="input" id="reg-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" required></div>' +
      '<div class="field"><label for="reg-handle">Your username</label><input class="input" id="reg-handle" name="handle" type="text" autocomplete="off" autocapitalize="none" required maxlength="24" aria-describedby="reg-handle-hint"><span class="hint" id="reg-handle-hint">3 to 24 letters, numbers or underscores. Each member has their own, so it doesn’t need to match anyone else’s.</span></div>' +
      '<div class="field"><label for="reg-household">Household name</label><input class="input" id="reg-household" name="household" type="text" maxlength="40" required aria-describedby="reg-household-hint"><span class="hint" id="reg-household-hint">For example: Maple Court household. Your household identifier is made from it.</span></div>' +
      Y.comboHtml('reg-country', 'Country', 'country', 'IN', 'Choose where your household is based. You can pick a currency separately.') +
      Y.comboHtml('reg-currency', 'Primary currency', 'currency', 'INR', 'Amounts will show in this currency. More currencies can be used later.') +
      '<div class="field"><label for="reg-password">Password</label><div class="input-wrap"><input class="input" id="reg-password" name="password" type="password" autocomplete="new-password" minlength="12" required aria-describedby="reg-password-hint"><button type="button" class="toggle-visibility" data-toggle="reg-password" aria-pressed="false">Show</button></div><span class="hint" id="reg-password-hint">At least 12 characters.</span></div>' +
      '<div class="field"><label for="reg-confirm">Confirm password</label><div class="input-wrap"><input class="input" id="reg-confirm" name="confirm" type="password" autocomplete="new-password" minlength="12" required><button type="button" class="toggle-visibility" data-toggle="reg-confirm" aria-pressed="false">Show</button></div></div>' +
      '<div class="checkbox"><input id="reg-terms" name="terms" type="checkbox" required><div><label for="reg-terms">I agree to the <a href="#/terms">Terms</a> and have read the <a href="#/privacy">Privacy notice</a>.</label></div></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-block" type="submit">Preview household setup</button></form>' +
      '<p class="muted mt18">Already have an account? <a href="#/login">Sign in</a></p>';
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
