/* YUMNAN application shell: routing, layout, events and the service worker.
   Loaded after core.js and the screen files. Frontend-only: nothing here calls a backend.
   Demo state lives in memory and is cleared on exit. Passwords are never stored or sent. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens, state = Y.state;
  var LOGO = '/Asset/YUMNAN-logo-2.0.png';
  var PUBLIC = ['login', 'start', 'start-household', 'start-owner', 'start-ready', 'forgot', 'forgot-sent', 'reset', 'privacy', 'terms'];
  var PROTECTED = ['home', 'money', 'money-new', 'categories', 'declare', 'net-worth', 'transaction','budgets', 'budget', 'savings', 'goal', 'goal-new', 'moments', 'circle-feed', 'circle-connections', 'circle-privacy', 'circle-new', 'circle-member', 'household', 'household-permissions', 'household-finance', 'household-members', 'household-member', 'household-invites', 'household-invite-new', 'household-invite', 'household-invite-preview', 'household-invite-join', 'household-activity', 'household-settings', 'household-setup', 'household-member-edit', 'settings', 'more', 'exchange', 'exchange-convert', 'exchange-actual', 'exchange-compare', 'exchange-history', 'exchange-transfer', 'account', 'account-new', 'account-edit', 'budget-new', 'budget-edit', 'goal-edit', 'moment', 'badges', 'badge', 'points', 'recognition', 'recognition-new', 'circle-post', 'circle-edit', 'circle-profile', 'circle-daily', 'circle-daily-archive', 'circle-daily-saved', 'circle-daily-settings', 'daily-editor', 'notifications', 'household-new','household-governance', 'household-roles', 'household-privacy', 'household-transfer', 'household-depart', 'household-leave', 'household-close', 'privacy-data', 'privacy-export', 'privacy-backup', 'privacy-delete', 'privacy-retention', 'household-plans', 'household-plan-new', 'household-plan', 'household-plan-edit', 'my-plan', 'income', 'income-sources', 'income-business', 'income-salary', 'insights', 'insights-habits', 'insights-goals', 'insights-emergency', 'insights-forecast', 'insights-debt', 'requests', 'request', 'request-new', 'request-review', 'request-review-detail', 'request-rules'];
  var NAV_OF = { categories: 'money', declare: 'home', 'net-worth': 'home','household-member-edit': 'household',moment: 'moments', badges: 'moments', badge: 'moments', points: 'moments', recognition: 'moments', 'recognition-new': 'moments', 'circle-daily': 'circle', 'circle-daily-archive': 'circle', 'circle-daily-saved': 'circle', 'circle-daily-settings': 'circle', 'daily-editor': 'circle', notifications: 'settings', 'household-new': 'household', 'household-governance': 'household', 'household-roles': 'household', 'household-privacy': 'household', 'household-transfer': 'household', 'household-depart': 'household', 'household-leave': 'household', 'household-close': 'household', 'privacy-data': 'settings', 'privacy-export': 'settings', 'privacy-backup': 'settings', 'privacy-delete': 'settings', 'privacy-retention': 'settings', 'household-plans': 'household', 'household-plan-new': 'household', 'household-plan': 'household', 'household-plan-edit': 'household', 'my-plan': 'more', income: 'money', 'income-sources': 'money', 'income-business': 'money', 'income-salary': 'money', insights: 'money', requests: 'money', request: 'money', 'request-new': 'money', 'request-review': 'money', 'request-review-detail': 'money', 'request-rules': 'money', 'insights-habits': 'money', 'insights-goals': 'money', 'insights-emergency': 'money', 'insights-forecast': 'money', 'insights-debt': 'money','circle-post': 'circle', 'circle-edit': 'circle','circle-profile': 'circle', 'account-edit': 'money', 'budget-new': 'budgets', 'budget-edit': 'budgets', 'goal-edit': 'savings', 'household-members': 'household', 'household-member': 'household', 'household-invites': 'household', 'household-invite-new': 'household', 'household-invite': 'household', 'household-invite-preview': 'household', 'household-invite-join': 'household', 'household-activity': 'household', 'household-settings': 'household', 'household-setup': 'household', exchange: 'exchange', 'exchange-convert': 'exchange', 'exchange-actual': 'exchange', 'exchange-compare': 'exchange', 'exchange-history': 'exchange', 'exchange-transfer': 'exchange', account: 'money', 'account-new': 'money', 'household-finance': 'household', home: 'home', money: 'money', 'money-new': 'money', transaction: 'money', budgets: 'budgets', budget: 'budgets', savings: 'savings', goal: 'savings', 'goal-new': 'savings', moments: 'moments', 'circle-feed': 'circle', 'circle-connections': 'circle', 'circle-privacy': 'circle', 'circle-new': 'circle', 'circle-member': 'circle', household: 'household', 'household-permissions': 'household', settings: 'settings', more: 'more' };
  var TITLE = { home: 'Home', money: 'Money', budgets: 'Budgets', savings: 'Savings', moments: 'Moments', circle: 'Circle', household: 'Household', settings: 'You', more: 'More' };

  Y.ICON = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    money: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/>',
    budget: '<circle cx="12" cy="12" r="8"/><path d="M12 12V4"/>',
    savings: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/>',
    moments: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    circle: '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
    household: '<circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c.6-3.3 3-5 6-5s5.4 1.7 6 5M15 15.2c2.6-.2 4.6 1.3 5.2 4"/>',
    you: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    exchange: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
    theme: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
  };
  function icon(name) {
    return '<svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + Y.ICON[name] + '</svg>';
  }

  /* Five bottom destinations; More holds the rest. Desktop top pill lists everything. */
  Y.navItems = function () {
    return [
      { key: 'home', label: 'Home', href: '#/home', icon: 'home', primary: true, hint: 'Your overview' },
      { key: 'money', label: 'Money', href: '#/money', icon: 'money', primary: true, hint: 'Income, spending and entries' },
      { key: 'budgets', label: 'Budgets', href: '#/budgets', icon: 'budget', primary: true, hint: 'Plans for each category' },
      { key: 'savings', label: 'Savings', href: '#/savings', icon: 'savings', primary: true, hint: 'Goals you are saving for' },
      { key: 'more', label: 'More', href: '#/more', icon: 'more', primary: true, hint: 'Everything else' },
      { key: 'exchange', label: 'Exchange', href: '#/exchange', icon: 'exchange', hint: 'Planned for a later phase' },
      { key: 'moments', label: 'Moments', href: '#/moments', icon: 'moments', hint: 'Points and badges, kept private' },
      { key: 'circle', label: 'Circle', href: '#/circle', icon: 'circle', hint: 'Private connections and updates' },
      { key: 'household', label: 'Household', href: '#/household', icon: 'household', hint: 'Members and permissions' },
      { key: 'settings', label: 'Settings', href: '#/settings', icon: 'you', hint: 'Profile, appearance, install and privacy' }
    ];
  };

  /* ---------- helpers ---------- */
  function setBanner(kind, text, action) {
    document.body.classList.toggle('has-banner', !!text);
    var el = document.getElementById('status-banner');
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ''; state.banner = null; return; }
    state.banner = text;
    el.hidden = false;
    el.className = 'status-banner' + (kind === 'warning' ? ' is-warning' : '');
    el.innerHTML = '<span>' + E(text) + '</span>' + (action ? '<button type="button" data-action="' + action.key + '">' + E(action.label) + '</button>' : '<button type="button" data-action="dismiss" aria-label="Dismiss">✕</button>');
    if (!action) {
      var token = Math.random();
      setBanner.token = token;
      setTimeout(function () { if (setBanner.token === token) setBanner(null); }, 6000);
    }
  }
  function showToast(text, warn) { setBanner(warn ? 'warning' : 'info', text); }
  var offlineNow = false;
  function refreshOffline() {
    if (!navigator.onLine) { offlineNow = true; setBanner('warning', 'You’re offline. Nothing is cached here, so household information won’t show until you reconnect.'); }
    else if (offlineNow) { offlineNow = false; setBanner('info', 'Back online. Demonstration data on this device is unchanged.'); }
  }

  function applyMotion(root) {
    root.querySelectorAll('[data-pct]').forEach(function (el) { el.style.width = el.getAttribute('data-pct') + '%'; });
    var rings = root.querySelectorAll('[data-ring]'), grows = root.querySelectorAll('[data-grow]'), lines = root.querySelectorAll('[data-line]'), counters = root.querySelectorAll('[data-count]');
    var still = Y.REDUCED;
    rings.forEach(function (el) { el.style.strokeDashoffset = still ? String(100 - Number(el.getAttribute('data-ring'))) : '100'; });
    grows.forEach(function (el) { el.style.transform = still ? 'scaleY(1)' : 'scaleY(0)'; });
    lines.forEach(function (el) { el.style.strokeDashoffset = still ? '0' : '1'; });
    if (!still) {
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        rings.forEach(function (el) { el.style.strokeDashoffset = String(100 - Number(el.getAttribute('data-ring'))); });
        grows.forEach(function (el) { el.style.transform = 'scaleY(1)'; });
        lines.forEach(function (el) { el.style.strokeDashoffset = '0'; });
      }); });
    }
    counters.forEach(function (el) {
      var target = Number(el.getAttribute('data-count')), signed = el.getAttribute('data-kind') === 'signed';
      if (still) return;
      var start = null, dur = 900;
      function frame(ts) {
        if (start === null) start = ts;
        var k = Math.min(1, (ts - start) / dur), eased = 1 - Math.pow(1 - k, 3), v = Math.round(target * eased);
        el.textContent = el.getAttribute('data-kind') === 'int' ? String(v) : signed ? (v < 0 ? '−' : v > 0 ? '+' : '') + Y.money(Math.abs(v)) : Y.money(v);
        if (k < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  }

  /* ---------- layouts ---------- */
  function publicLayout(body) {
    return '<div class="public">' +
      '<header class="public-head"><a href="/" aria-label="Back to the YUMNAN website"><img src="' + LOGO + '" alt="YUMNAN" width="1148" height="729"></a><a class="btn btn-secondary btn-small" href="/">Back to home</a></header>' +
      '<main id="main" class="public-body" tabindex="-1">' + body + '</main>' +
      '<footer class="public-foot"><p>YUMNAN is not a bank. <a href="#/privacy">Privacy</a> · <a href="#/terms">Terms</a></p></footer></div>';
  }
  function link(item, activeKey) {
    var on = item.key === activeKey;
    return '<a href="' + item.href + '" data-tip="' + E(item.label) + '"' + (on ? ' aria-current="page"' : '') + '>' + icon(item.icon) + '<span class="tab-label">' + E(item.label) + '</span></a>';
  }
  /* Active pill indicator is positioned after render (CSSOM), so it can glide between items. */
  function placeIndicators() {
    ['.tabbar', '.topnav'].forEach(function (sel) {
      var bar = document.querySelector(sel), ind = bar && bar.querySelector('.nav-indicator'), on = bar && bar.querySelector('[aria-current="page"]');
      if (!ind) return;
      if (!on) { ind.style.width = '0px'; return; }
      ind.style.width = on.offsetWidth + 'px';
      ind.style.transform = 'translateX(' + on.offsetLeft + 'px)';
    });
  }
  function appLayout(key, title, body) {
    var items = Y.navItems();
    var primary = items.filter(function (i) { return i.primary; });
    var primaryKeys = primary.map(function (i) { return i.key; });
    var tabKey = primaryKeys.indexOf(key) >= 0 ? key : 'more';
    var tabs = '<span class="nav-indicator" aria-hidden="true"></span>' + primary.map(function (i) { return link(i, tabKey); }).join('');
    var top = '<span class="nav-indicator" aria-hidden="true"></span>' + items.filter(function (i) { return i.key !== 'more'; }).map(function (i) { return link(i, key); }).join('');
    var options = Y.activeMembers().map(function (m) {
      return '<option value="' + E(m.id) + '"' + (m.id === Y.me().id ? ' selected' : '') + '>' + E(m.name) + ' · ' + E(m.role) + '</option>';
    }).join('');
    var hs = Y.householdSummary(Y.activeRecord()), hflag = Y.flagOf(Y.state.data.household.country);
    var strip = '<div class="demo-strip" role="region" aria-label="Household and demonstration controls">' +
      '<button class="hsw-switch" type="button" data-action="household-sheet" aria-haspopup="dialog"><span class="hsw-flag" aria-hidden="true">' + E(hflag) + '</span>' +
      '<span class="hsw-text"><span class="hsw-label">Household</span><span class="hsw-name">' + E(hs.name) + '</span></span>' +
      '<span class="hsw-meta">' + E(hs.role + ' · ' + hs.currency) + '</span><span class="hsw-caret" aria-hidden="true">▾</span><span class="sr">, switch household</span></button>' +
      (state.preview
        ? '<span class="strip-label">Signed in as</span><span class="strip-me">' + E(Y.me().name + ' · ' + Y.me().role) + '</span></div>'
        : '<span class="strip-label">Viewing as</span>' +
          '<label class="sr" for="view-as">Choose the demo member to view as</label><select class="input input-small" id="view-as">' + options + '</select></div>');
    var themeBtn = '<button class="btn btn-secondary btn-icon" type="button" data-action="theme-sheet" aria-label="Appearance: ' + E(themeLabel()) + '">' + icon('theme') + '</button>';
    return '<div class="app-column">' +
      '<header class="app-top"><a class="brand" href="#/home" aria-label="YUMNAN home"><img src="' + LOGO + '" alt="YUMNAN" width="1148" height="729"></a>' +
      '<nav class="topnav" id="topnav" aria-label="Main">' + top + '</nav>' +
      '<span class="app-top-title">' + E(title) + '</span>' +
      '<span class="app-top-actions"><span class="demo-pill">' + (state.preview ? 'Preview' : 'Demo') + '</span><button class="btn btn-secondary btn-icon nav-toggle" type="button" data-action="nav-toggle" aria-expanded="false" aria-controls="topnav" aria-label="Show destination names">⋯</button>' + themeBtn + '</span></header>' +
      strip + '<main id="main" class="app-main page-enter" tabindex="-1">' + body + '</main>' +
      fabHtml(key) +
      '<nav class="tabbar" aria-label="Main">' + tabs + '</nav>' +
      sheetHtml() +
      '</div>';
  }
  function themeLabel() { var c = document.documentElement.getAttribute('data-theme') || 'system'; return c === 'light' ? 'Light' : c === 'dark' ? 'Dark' : 'System'; }

  /* Floating action buttons: contextual per screen. Later phases supply the real flows. */
  function fabHtml(key) {
    var f = null;
    if (key === 'home' || key === 'money') f = Y.can('add_expense') ? { label: 'Add transaction', href: '#/money/new?type=out' } : null;
    if (key === 'budgets') f = Y.can('manage_budgets') ? { label: 'Create budget', href: '#/budgets/new' } : null;
    if (key === 'savings') f = Y.can('add_expense') ? { label: 'Add contribution', href: '#/money/new?type=transfer' } : null;
    if (key === 'circle' && location.hash.indexOf('#/circle/daily') !== 0) f = { label: 'Create post', href: '#/circle/new' };
    if (key === 'household' && location.hash.indexOf('#/household/plans') !== 0 && location.hash.indexOf('#/households') !== 0) f = Y.canInvite() ? { label: 'Invite member', href: '#/household' } : null;
    if (!f) return '';
    var inner = '<span class="fab-icon" aria-hidden="true">+</span><span>' + E(f.label) + '</span>';
    return '<div class="fab-wrap" data-fab><' + (f.href ? 'a href="' + f.href + '"' : 'button type="button" aria-disabled="true" data-action="soon"') +
      ' class="fab" aria-label="' + E(f.label) + '">' + inner + (f.href ? '</a>' : '</button>') + '</div>';
  }

  /* Bottom sheet: used for appearance and for confirming a share. */
  function sheetHtml() {
    var s = state.sheet;
    if (!s) return '';
    var body = '';
    if (s.kind === 'theme') {
      var cur = document.documentElement.getAttribute('data-theme') || 'system';
      body = '<h2 class="sheet-title" id="sheet-title">Appearance</h2><p class="small muted">Choose how YUMNAN looks on this device.</p><div class="mt14">' + themeOptions(cur, 'sheet') + '</div>';
    } else if (s.kind === 'gov-confirm') {
      body = Y.govConfirmHtml(state.govDraft);
    } else if (s.kind === 'reverse') {
      body = Y.reverseSheet(s.id);
    } else if (s.kind === 'plan-reject') {
      body = Y.planRejectSheet(s.id);
    } else if (s.kind === 'households') {
      body = Y.householdSheet();
    } else if (s.kind === 'perm-confirm') {
      body = Y.screens.permConfirm();
    } else if (s.kind === 'revoke') {
      body = Y.screens.inviteRevokeConfirm(s.id);
    } else if (s.kind === 'owner') {
      body = Y.screens.ownerConfirm(s.id);
    } else if (s.kind === 'confirm') {
      body = Y.confirmSheet(s);
    } else if (s.kind === 'master') {
      body = Y.screens.masterConfirm(s.code);
    } else if (s.kind === 'daily-share') {
      body = Y.dailyShareSheet(s.id);
    } else if (s.kind === 'share') {
      var a = Y.achievements().filter(function (x) { return x.id === s.id; })[0];
      if (a) body = '<h2 class="sheet-title" id="sheet-title">Share ' + E(a.name) + ' to Circle?</h2>' +
        '<p class="small muted">Only the badge name and its description are shared, and only with your connections. Nothing else from your account is included.</p>' +
        '<div class="checkbox mt14"><input id="share-ack" type="checkbox"><div><label for="share-ack">I understand this shares the badge name and description only.</label></div></div>' +
        '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="share-confirm" data-id="' + a.id + '">Share with connections</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Not now</button></div>';
    }
    return '<div class="sheet-overlay" data-sheet-overlay><div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" data-sheet>' +
      '<div class="sheet-handle" data-sheet-handle aria-hidden="true"></div>' + body + '</div></div>';
  }
  function themeOptions(current, where) {
    var opts = [['light', 'Light', 'is-light'], ['dark', 'Dark', 'is-dark'], ['system', 'System', 'is-system']];
    return '<div class="theme-options" role="radiogroup" aria-label="Theme" data-where="' + where + '">' + opts.map(function (o) {
      var on = o[0] === current;
      return '<button type="button" role="radio" class="theme-option" aria-checked="' + on + '" data-action="set-theme" data-value="' + o[0] + '">' +
        '<span class="theme-preview ' + o[2] + '" aria-hidden="true"><span></span><span></span></span>' + o[1] + (on ? ' <span class="sr">(selected)</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  Y.themeOptions = themeOptions;

  /* ---------- routing ---------- */
  function parseRoute() {
    var raw = (location.hash || '#/home').replace(/^#\/?/, '');
    var qi = raw.indexOf('?'), q = qi >= 0 ? raw.slice(qi + 1) : '';
    var path = (qi >= 0 ? raw.slice(0, qi) : raw).split('/').filter(Boolean);
    var params = {};
    q.split('&').forEach(function (pair) { if (!pair) return; var kv = pair.split('='); params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); });
    var a = path[0] || 'home', b = path[1] || null, c = path[2] || null, d = path[3] || null;
    if (a === 'demo' || a === 'demo-start') return { name: 'demo-start', params: params };
    if (a === 'cloud') {
      if (b === 'household' && c === 'new') return { name: 'cloud-household-new', params: params };
      if (b === 'household' && c && d === 'vehicles' && path[4] === 'new') return { name: 'cloud-vehicle-new', id: c, params: params };
      if (b === 'household' && c && d === 'vehicles' && path[4]) return { name: 'cloud-vehicle', id: c, vid: path[4], tab: path[5] || 'overview', params: params };
      if (b === 'household' && c && d === 'vehicles') return { name: 'cloud-vehicles', id: c, params: params };
      if (b === 'household' && c && d === 'fuel') return { name: 'cloud-fuel', id: c, params: params };
      if (b === 'household' && c && d === 'gas') return { name: 'cloud-gas', id: c, params: params };
      if (b === 'household' && c && d === 'dashboard') return { name: 'cloud-dashboard', id: c, params: params };
      if (b === 'household' && c) return { name: 'cloud-household', id: c, params: params };
      return { name: 'cloud-' + (b || 'home'), params: params };
    }
    if (a === 'start' || a === 'register') return { name: b === 'household' ? 'start-household' : b === 'owner' ? 'start-owner' : b === 'ready' ? 'start-ready' : 'start', params: params };
    if (a === 'money' && b === 'new') return { name: 'money-new', params: params };
    if (a === 'categories') return { name: 'categories', params: params };
    if (a === 'declare') return { name: 'declare', step: b || 'welcome', params: params };
    if (a === 'net-worth') return { name: 'net-worth', params: params };
    if (a === 'moments' && b === 'badges') return { name: 'badges', params: params };
    if (a === 'moments' && b === 'badge' && c) return { name: 'badge', id: c, params: params };
    if (a === 'moments' && b === 'points') return { name: 'points', params: params };
    if (a === 'moments' && b === 'recognition' && c === 'new') return { name: 'recognition-new', params: params };
    if (a === 'moments' && b === 'recognition') return { name: 'recognition', params: params };
    if (a === 'budgets' && b === 'new') return { name: 'budget-new', params: params };
    if (a === 'budgets' && b && c === 'edit') return { name: 'budget-edit', id: b, params: params };
    if (a === 'savings' && b && c === 'edit') return { name: 'goal-edit', id: b, params: params };
    if (a === 'account' && b && c === 'edit') return { name: 'account-edit', id: b, params: params };
    if (a === 'transaction' && b) return { name: 'transaction', id: b, params: params };
    if (a === 'budgets' && b) return { name: 'budget', id: b, params: params };
    if (a === 'savings' && b === 'new') return { name: 'goal-new', params: params };
    if (a === 'savings' && b) return { name: 'goal', id: b, params: params };
    if (a === 'daily-editor') return { name: 'daily-editor', params: params };
    if (a === 'notifications') return { name: 'notifications', params: params };
    if (a === 'circle' && b === 'daily') {
      var dailyName = c === 'archive' ? 'circle-daily-archive' : c === 'saved' ? 'circle-daily-saved' : c === 'settings' ? 'circle-daily-settings' : 'circle-daily';
      return { name: dailyName, params: params };
    }
    if (a === 'circle' && b === 'post' && c && d === 'edit') return { name: 'circle-edit', id: c, params: params };
    if (a === 'circle' && b === 'post' && c) return { name: 'circle-post', id: c, params: params };
    if (a === 'circle' && b === 'profile') return { name: 'circle-profile', params: params };
    if (a === 'circle') {
      if (b === 'connections') return { name: 'circle-connections', params: params };
      if (b === 'privacy') return { name: 'circle-privacy', params: params };
      if (b === 'new') return { name: 'circle-new', params: params };
      if (b === 'member' && c) return { name: 'circle-member', id: c, params: params };
      return { name: 'circle-feed', params: params };
    }
    if (a === 'households' && b === 'new') return { name: 'household-new', params: params };
    if (a === 'plan') return { name: 'my-plan', params: params };
    if (a === 'household' && b === 'plans') {
      if (c === 'new') return { name: 'household-plan-new', params: params };
      if (c && d === 'edit') return { name: 'household-plan-edit', id: c, params: params };
      if (c) return { name: 'household-plan', id: c, params: params };
      return { name: 'household-plans', params: params };
    }
    if (a === 'household' && b === 'permissions') return { name: 'household-permissions', params: params };
    if (a === 'household' && b === 'finance') return { name: 'household-finance', params: params };
    if (a === 'privacy-data') return { name: b === 'export' ? 'privacy-export' : b === 'backup' ? 'privacy-backup' : b === 'delete' ? 'privacy-delete' : b === 'retention' ? 'privacy-retention' : 'privacy-data', params: params };
    if (a === 'household' && b === 'close') return { name: 'household-close', params: params };
    if (a === 'household' && b === 'governance') return { name: 'household-governance', params: params };
    if (a === 'household' && b === 'roles') return { name: 'household-roles', params: params };
    if (a === 'household' && b === 'privacy') return { name: 'household-privacy', params: params };
    if (a === 'household' && b === 'transfer') return { name: 'household-transfer', params: params };
    if (a === 'household' && b === 'leave') return { name: 'household-leave', params: params };
    if (a === 'household' && b === 'members' && c && d === 'remove') return { name: 'household-depart', id: c, params: params };
    if (a === 'household' && b === 'members') return { name: 'household-members', params: params };
    if (a === 'household' && b === 'member' && c && d === 'edit') return { name: 'household-member-edit', id: c, params: params };
    if (a === 'household' && b === 'member' && c) return { name: 'household-member', id: c, params: params };
    if (a === 'household' && b === 'invites' && c === 'new') return { name: 'household-invite-new', params: params };
    if (a === 'household' && b === 'invites' && c && d === 'join') return { name: 'household-invite-preview', id: c, params: params };
    if (a === 'household' && b === 'invites' && c && d === 'accept') return { name: 'household-invite-join', id: c, params: params };
    if (a === 'household' && b === 'invites' && c) return { name: 'household-invite', id: c, params: params };
    if (a === 'household' && b === 'invites') return { name: 'household-invites', params: params };
    if (a === 'household' && b === 'activity') return { name: 'household-activity', params: params };
    if (a === 'household' && b === 'settings') return { name: 'household-settings', params: params };
    if (a === 'household' && b === 'setup') return { name: 'household-setup', params: params };
    if (a === 'account' && b === 'new') return { name: 'account-new', params: params };
    if (a === 'account' && b) return { name: 'account', id: b, params: params };
    if (a === 'requests') {
      if (b === 'new') return { name: 'request-new', params: params };
      if (b === 'review' && c) return { name: 'request-review-detail', id: c, params: params };
      if (b === 'review') return { name: 'request-review', params: params };
      if (b === 'rules') return { name: 'request-rules', params: params };
      if (b) return { name: 'request', id: b, params: params };
      return { name: 'requests', params: params };
    }
    if (a === 'insights') {
      if (b === 'habits') return { name: 'insights-habits', params: params };
      if (b === 'goals') return { name: 'insights-goals', params: params };
      if (b === 'emergency') return { name: 'insights-emergency', params: params };
      if (b === 'forecast') return { name: 'insights-forecast', params: params };
      if (b === 'debt') return { name: 'insights-debt', params: params };
      return { name: 'insights', params: params };
    }
    if (a === 'income') {
      if (b === 'sources') return { name: 'income-sources', params: params };
      if (b === 'business') return { name: 'income-business', params: params };
      if (b === 'salary' && c) return { name: 'income-salary', id: c, params: params };
      return { name: 'income', params: params };
    }
    if (a === 'exchange') {
      if (b === 'convert') return { name: 'exchange-convert', params: params };
      if (b === 'actual') return { name: 'exchange-actual', params: params };
      if (b === 'compare') return { name: 'exchange-compare', params: params };
      if (b === 'history') return { name: 'exchange-history', params: params };
      if (b === 'transfer' && c) return { name: 'exchange-transfer', id: c, params: params };
    }
    return { name: a, params: params };
  }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  Y.go = go;
  Y.route = function () { route(); };
  Y.flash = function (text) { setBanner('info', text); };

  function allowed(r) {
    switch (r.name) {
      case 'budgets': case 'budget': return Y.can('dash_household') || Y.can('manage_budgets');
      case 'savings': case 'goal': case 'goal-new': return Y.can('dash_household') || Y.can('manage_goals');
      default: return true;
    }
  }

  function route() {
    var r = parseRoute();
    if (r.name === 'demo-start') { enterDemo(); return; }
    if (r.name === 'login' && state.preview) { location.hash = '#/home'; return; }
    if (r.name.indexOf('cloud-') === 0) { renderCloud(r); return; }
    if (PUBLIC.indexOf(r.name) < 0 && PROTECTED.indexOf(r.name) < 0) r = { name: 'home', params: {} };
    if (PROTECTED.indexOf(r.name) >= 0 && !state.demo) {
      setBanner('warning', 'Sign-in isn’t available in this preview yet. You can explore the demo instead.');
      location.hash = '#/login';
      return;
    }
    if (r.name !== 'household-permissions') state.permDraft = null;
    if (state.demo) { Y.processGovernance(); Y.syncMoments(); Y.persist(); }
    render(r);
  }

  /* Real accounts. Signed-out visitors can only reach the sign-in, sign-up and recovery screens. */
  var CLOUD_SIGNED_IN = ['cloud-home', 'cloud-household-new', 'cloud-household', 'cloud-vehicles', 'cloud-vehicle-new', 'cloud-vehicle', 'cloud-fuel', 'cloud-gas', 'cloud-dashboard'];
  function renderCloud(r) {
    if (CLOUD_SIGNED_IN.indexOf(r.name) >= 0 && !Y.cloud.isSignedIn()) { location.hash = '#/cloud/sign-in'; return; }
    if (Y.cloudScreenNames.indexOf(r.name) < 0) { location.hash = Y.cloud.isSignedIn() ? '#/cloud/home' : '#/cloud/sign-in'; return; }
    var root = document.getElementById('app');
    root.innerHTML = publicLayout(Y.cloudScreenFor(r.name, r));
    applyMotion(root);
    placeIndicators();
    syncChrome();
    var main = document.getElementById('main');
    if (main) main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function render(r) {
    var root = document.getElementById('app');
    if (PUBLIC.indexOf(r.name) >= 0) {
      var pub = { login: S.login, start: S.start, 'start-household': S.startHousehold, 'start-owner': S.startOwner, 'start-ready': S.startReady, forgot: S.forgot, 'forgot-sent': S.forgotSent, reset: S.reset, privacy: S.privacy, terms: S.terms }[r.name];
      root.innerHTML = publicLayout(pub());
    } else {
      var key = NAV_OF[r.name] || 'home', body;
      if (!allowed(r)) body = Y.unavailable('Not available for your role', 'Your role can’t open this. The Owner can change access under Household permissions.');
      else body = screen(r);
      root.innerHTML = appLayout(key, TITLE[key] || 'YUMNAN', body);
    }
    applyMotion(root);
    placeIndicators();
    syncChrome();
    var main = document.getElementById('main');
    if (main) main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  /* ---------- desktop pill: expand to show names; collapse with Escape, outside clicks or navigation ---------- */
  function isNavExpanded() { var n = document.getElementById('topnav'); return !!(n && n.classList.contains('is-expanded')); }
  function setNavExpanded(on) {
    var n = document.getElementById('topnav'), t = document.querySelector('.nav-toggle');
    if (!n) return;
    n.classList.toggle('is-expanded', !!on);
    if (t) { t.setAttribute('aria-expanded', String(!!on)); t.setAttribute('aria-label', on ? 'Hide destination names' : 'Show destination names'); }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !isNavExpanded()) return;
    setNavExpanded(false);
    var t = document.querySelector('.nav-toggle'); if (t) t.focus();
  });
  document.addEventListener('mousedown', function (e) {
    if (!isNavExpanded() || (e.target.closest && (e.target.closest('#topnav') || e.target.closest('.nav-toggle')))) return;
    setNavExpanded(false);
  });

  /* ---------- chrome behaviour: hide the bottom pill on scroll-down, reveal on scroll-up ---------- */
  var lastY = 0, hideTimer = null, ticking = false;
  function setChromeHidden(hidden) {
    var focused = document.activeElement && document.activeElement.closest && document.activeElement.closest('.tabbar, .fab-wrap');
    if (hidden && focused) hidden = false;
    var bar = document.querySelector('.tabbar'), fab = document.querySelector('.fab-wrap');
    if (bar) bar.classList.toggle('is-hidden', hidden);
    if (fab) fab.classList.toggle('is-hidden', hidden);
  }
  function syncChrome() { setChromeHidden(false); lastY = window.scrollY; }
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var y = window.scrollY, dy = y - lastY;
      if (y < 40) setChromeHidden(false);
      else if (dy > 8) setChromeHidden(true);
      else if (dy < -4) setChromeHidden(false);
      lastY = y;
      clearTimeout(hideTimer);
      hideTimer = setTimeout(function () { setChromeHidden(false); }, 900);
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ---------- theme: Light, Dark or System; persisted; applied without a flash ---------- */
  var root0 = document.documentElement;
  var themeTimer = null;
  Y.setTheme = function (choice) {
    if (choice !== 'light' && choice !== 'dark' && choice !== 'system') return;
    var dark = choice === 'dark' || (choice === 'system' && !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
    root0.classList.add('theme-animating');
    clearTimeout(themeTimer);
    themeTimer = setTimeout(function () { root0.classList.remove('theme-animating'); }, 340);
    root0.setAttribute('data-theme', choice);
    root0.setAttribute('data-resolved', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#161A11' : '#414735');
    try { localStorage.setItem('yumnan.theme', choice); } catch (e) { /* storage unavailable: applies for this visit */ }
  };
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onSystem = function () {
      if ((root0.getAttribute('data-theme') || 'system') !== 'system') return;
      root0.setAttribute('data-resolved', mq.matches ? 'dark' : 'light');
    };
    if (mq.addEventListener) mq.addEventListener('change', onSystem); else if (mq.addListener) mq.addListener(onSystem);
  }

  function screen(r) {
    switch (r.name) {
      case 'home': return S.home();
      case 'money': return S.money(r.params);
      case 'money-new': return S.moneyNew(r.params);
      case 'categories': return S.categories();
      case 'declare': return S.declare(r.step, r.params);
      case 'income': return S.income(r.params);
      case 'income-sources': return S.incomeSources(r.params);
      case 'income-business': return S.business(r.params);
      case 'income-salary': return S.salary(r.id, r.params);
      case 'requests': return S.requests(r.params);
      case 'request-new': return S.requestNew(r.params);
      case 'request': return S.requestDetail(r.id);
      case 'request-review': return S.requestBoard(r.params);
      case 'request-review-detail': return S.requestReviewDetail(r.id);
      case 'request-rules': return S.requestRules();
      case 'insights': return S.insights(r.params);
      case 'insights-habits': return S.insightsHabits(r.params);
      case 'insights-goals': return S.insightsGoals(r.params);
      case 'insights-emergency': return S.insightsEmergency(r.params);
      case 'insights-forecast': return S.insightsForecast(r.params);
      case 'insights-debt': return S.insightsDebt(r.params);
      case 'net-worth': return S.netWorth(r.params);
      case 'transaction': return S.transaction(r.id);
      case 'budgets': return S.budgets(r.params);
      case 'budget-new': return S.budgetForm();
      case 'budget-edit': return S.budgetForm(r.id);
      case 'budget': return S.budget(r.id);
      case 'savings': return S.savings();
      case 'goal': return S.goal(r.id);
      case 'goal-new': return S.goalForm();
      case 'goal-edit': return S.goalForm(r.id);
      case 'moments': return S.moments();
      case 'badges': return S.badges();
      case 'badge': return S.badge(r.id);
      case 'points': return S.points();
      case 'recognition': return S.recognition();
      case 'recognition-new': return S.recognitionNew();
      case 'circle-post': return S.circlePost(r.id);
      case 'circle-edit': return S.circleEdit(r.id);
      case 'circle-profile': return S.circleProfile();
      case 'circle-feed': return S.circleFeed(r.params);
      case 'circle-new': return S.circleNew();
      case 'circle-connections': return S.circleConnections();
      case 'circle-privacy': return S.circlePrivacy();
      case 'circle-member': return S.circleMember(r.id);
      case 'circle-daily': return S.dailyToday(r.params);
      case 'circle-daily-archive': return S.dailyArchive();
      case 'circle-daily-saved': return S.dailySaved();
      case 'circle-daily-settings': return S.dailySettings();
      case 'daily-editor': return S.dailyEditor();
      case 'notifications': return S.notifications();
      case 'household': return S.household() + Y.plansHouseholdCard() + Y.governanceCard() + Y.closureCardHtml();
      case 'household-permissions': return S.householdPermissions(r.params);
      case 'household-new': return S.householdNew();
      case 'household-governance': return S.householdGovernance();
      case 'household-close': return S.householdClose();
      case 'privacy-data': return S.privacyCentre();
      case 'privacy-export': return S.privacyExport();
      case 'privacy-backup': return S.privacyBackup();
      case 'privacy-delete': return S.privacyDelete();
      case 'privacy-retention': return S.privacyRetention();
      case 'household-roles': return S.householdRoles();
      case 'household-privacy': return S.householdPrivacy();
      case 'household-transfer': return S.householdTransfer();
      case 'household-depart': return S.householdDepart(r.id);
      case 'household-leave': return S.householdLeave();
      case 'household-plans': return S.householdPlans();
      case 'household-plan-new': return S.householdPlanNew();
      case 'household-plan': return S.householdPlanDetail(r.id);
      case 'household-plan-edit': return S.householdPlanEdit(r.id);
      case 'my-plan': return S.myPlan();
      case 'settings': return S.settings();
      case 'more': return S.more();
      case 'exchange': return S.exchange();
      case 'exchange-convert': return S.convert();
      case 'exchange-actual': return S.actual();
      case 'exchange-compare': return S.compare();
      case 'exchange-history': return S.remitHistory();
      case 'exchange-transfer': return S.remitDetail(r.id);
      case 'household-finance': return S.householdFinance();
      case 'household-members': return S.household();
      case 'household-member': return S.memberProfile(r.id);
      case 'household-member-edit': return S.memberEdit(r.id);
      case 'household-invites': return S.invites();
      case 'household-invite-new': return S.inviteNew();
      case 'household-invite': return S.inviteDetail(r.id);
      case 'household-invite-preview': return S.inviteAccept(r.id);
      case 'household-invite-join': return S.inviteJoin(r.id);
      case 'household-activity': return S.activity(r.params);
      case 'household-settings': return S.householdSettings();
      case 'household-setup': if (!state.setup) Y.setupInit(); return S.setup();
      case 'account': return S.account(r.id);
      case 'account-new': return S.accountForm();
      case 'account-edit': return S.accountForm(r.id);
      default: return S.home();
    }
  }

  /* ---------- form helpers ---------- */
  function message(form, kind, text) {
    var el = form.querySelector('#form-message');
    if (!el) return;
    el.className = kind === 'error' ? 'notice is-warning' : 'notice';
    el.innerHTML = '<p>' + E(text) + '</p>';
  }
  function setError(form, id, text) {
    var input = form.querySelector('#' + id);
    if (!input) return;
    input.setAttribute('aria-invalid', 'true');
    var err = document.createElement('span');
    err.className = 'error-text';
    err.textContent = text;
    input.parentNode.appendChild(err);
  }
  function clearErrors(form) {
    form.querySelectorAll('[aria-invalid="true"]').forEach(function (i) { i.removeAttribute('aria-invalid'); });
    form.querySelectorAll('.error-text').forEach(function (e) { e.remove(); });
  }
  function emailOk(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
  function clearPasswords(form) { form.querySelectorAll('input[type="password"]').forEach(function (i) { i.value = ''; }); }

  /* ---------- demo lifecycle ---------- */
  function enterDemo() {
    if (state.preview) Y.previewSignOut();
    Y.enterStore();
    state.permDraft = null; state.shareDraft = null; state.confirm = null; state.sheet = null;
    setBanner(null);
    // Skeleton while the demo loads, so the first paint never looks empty.
    var root = document.getElementById('app');
    root.innerHTML = publicLayout(skeletonBody());
    setTimeout(function () { go('#/home'); }, 360);
  }
  function skeletonBody() {
    return '<div class="skeleton skeleton-title" aria-hidden="true"></div>' +
      '<div class="skeleton skeleton-line" aria-hidden="true"></div>' +
      '<div class="skeleton skeleton-card" aria-hidden="true"></div>' +
      '<div class="skeleton skeleton-card" aria-hidden="true"></div>' +
      '<p class="sr" role="status">' + Y.COPY.loading + '</p>';
  }
  function exitDemo() {
    state.data = null; state.demo = false; state.confirm = null;
    window.location.href = '/';
  }
  function clearDeviceData() {
    try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('yumnan.') === 0) localStorage.removeItem(k); }); } catch (err) { /* nothing stored */ }
    Y.clearAllHouseholds(); state.demo = false; state.preview = false;
    setBanner('info', 'YUMNAN data on this device has been cleared.');
    go('#/login');
  }

  /* ---------- combobox (searchable country and currency) ---------- */
  function comboFilter(input) {
    var kind = input.getAttribute('data-combo'), list = document.getElementById(input.id + '-list');
    var hidden = document.getElementById(input.id + '-value');
    hidden.value = '';
    var q = input.value.trim().toLowerCase();
    var all = kind === 'country' ? Y.countryList : Y.currencyList;
    var opts = all.filter(function (o) { return !q || o.search.indexOf(q) >= 0; }).slice(0, 40);
    list.innerHTML = opts.length ? opts.map(function (o, i) {
      return '<li role="option" id="' + input.id + '-opt-' + i + '" class="combo-option" data-value="' + E(o.value) + '" aria-selected="false">' + E(o.label) + '</li>';
    }).join('') : '<li class="combo-empty" role="option" aria-disabled="true">No matches. Try another spelling.</li>';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
  }
  function comboChoose(input, value) {
    var kind = input.getAttribute('data-combo'), list = document.getElementById(input.id + '-list');
    var hidden = document.getElementById(input.id + '-value');
    hidden.value = value;
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
    input.value = Y.comboLabel(kind, value);
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    if (kind === 'currency') input.setAttribute('data-touched', '1');
    if (kind === 'country' && Y.DEFAULT_CUR[value]) {
      var cv = document.getElementById('nh-currency-value'), ci = document.getElementById('nh-currency');
      if (cv && ci && ci.getAttribute('data-touched') !== '1') { cv.value = Y.DEFAULT_CUR[value]; ci.value = Y.comboLabel('currency', cv.value); cv.dispatchEvent(new Event('change', { bubbles: true })); }
    }
  }
  function comboKey(e) {
    var input = e.target, list = document.getElementById(input.id + '-list');
    if (list.hidden && e.key !== 'ArrowDown') return;
    var opts = Array.prototype.slice.call(list.querySelectorAll('.combo-option'));
    var idx = opts.findIndex(function (o) { return o.getAttribute('aria-selected') === 'true'; });
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) { comboFilter(input); opts = Array.prototype.slice.call(list.querySelectorAll('.combo-option')); }
      if (!opts.length) return;
      opts.forEach(function (o) { o.setAttribute('aria-selected', 'false'); });
      idx = e.key === 'ArrowDown' ? (idx + 1) % opts.length : (idx <= 0 ? opts.length - 1 : idx - 1);
      opts[idx].setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', opts[idx].id);
      opts[idx].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && idx >= 0) {
      e.preventDefault();
      comboChoose(input, opts[idx].getAttribute('data-value'));
    } else if (e.key === 'Escape') {
      list.hidden = true; input.setAttribute('aria-expanded', 'false');
    }
  }

  /* ---------- actions (buttons) ---------- */
  function post(id) { return Y.find(state.data.circle.posts, id); }
  function act(name, el) {
    if (name.indexOf('veh-') === 0) { Y.vehicleAction(name, el); return; }
    if (name.indexOf('fuel-') === 0) { Y.fuelAction(name, el); return; }
    if (name.indexOf('gas-') === 0) { Y.gasAction(name, el); return; }
    if (name.indexOf('dash-') === 0) { Y.dashAction(name, el); return; }
    var id = el.getAttribute('data-id'), d = state.data, c = d && d.circle;
    switch (name) {
      case 'dismiss': setBanner(null); return;
      case 'cloud-decide': { Y.cloudDecide(id, el.getAttribute('data-decision')); return; }
      case 'cloud-cat-pick': { Y.cloudPickCategory(id); return; }
      case 'cloud-cat-archive': { Y.cloudCategoryArchive(id, el.getAttribute('data-archive') === 'true'); return; }
      case 'cloud-sign-out': {
        Y.cloud.signOut().then(function () { Y.cloudState.households = null; Y.cloudState.pendingEmail = ''; go('#/cloud/sign-in'); });
        return;
      }
      case 'nav-toggle': { setNavExpanded(!isNavExpanded()); return; }
      case 'household-sheet': state.sheet = { kind: 'households' }; return route();
      case 'household-new': state.sheet = null; return go('#/households/new');
      case 'export-download': {
        if (!state.exportReady) return route();
        Y.downloadFile(state.exportReady.name, state.exportReady.mime, state.exportReady.text);
        return;
      }
      case 'export-clear': state.exportReady = null; return route();
      case 'export-history-clear': Y.clearExportHistory(); Y.flash('The export record was cleared. Your data is unchanged.'); return route();
      case 'backup-create': {
        var bk = Y.buildBackup();
        if (bk.error) { setBanner('warning', bk.error); return route(); }
        var text = JSON.stringify(bk, null, 2);
        var entries = bk.households.reduce(function (n, h) { return n + h.data.transactions.length; }, 0);
        state.backupReady = { text: text, name: 'yumnan-backup-' + Y.isoToday() + '.json', summary: bk.households.length + ' households and ' + entries + ' entries, saved with today’s date and version ' + bk.backupVersion + '.' };
        return route();
      }
      case 'backup-download': {
        if (!state.backupReady) return route();
        Y.downloadFile(state.backupReady.name, 'application/json', state.backupReady.text);
        return;
      }
      case 'restore-cancel': state.restorePreview = null; state.restoreFile = null; state.restoreDecisions = null; return route();
      case 'restore-apply-do': {
        var ra = Y.applyBackup(state.restoreFile, state.restoreDecisions); state.sheet = null;
        state.restorePreview = null; state.restoreFile = null; state.restoreDecisions = null;
        if (ra.error) { setBanner('warning', ra.error); return route(); }
        Y.persist(); Y.enterStore();
        Y.flash('Restored: ' + ra.added + ' added, ' + ra.replaced + ' replaced, ' + ra.kept + ' kept as they were.');
        return go('#/privacy-data/backup');
      }
      case 'delete-personal-confirm': state.sheet = { kind: 'confirm', title: 'Remove your preferences?', text: 'Your theme and Daily Hello choices are removed. Your entries, budgets, goals and membership stay exactly as they are.', action: 'delete-personal-do', id: '', label: 'Remove preferences' }; return route();
      case 'delete-personal-do': { Y.deletePersonalPreferences(); state.sheet = null; Y.flash('Your preferences were removed. Household records are unchanged.'); return route(); }
      case 'delete-device-confirm': state.sheet = { kind: 'confirm', title: 'Remove all YUMNAN data from this browser?', text: 'Everything YUMNAN keeps in this browser is removed, for every household on it. Nothing on a server is involved. If you may need it again, keep a backup file first.', action: 'delete-device-do', id: '', label: 'Remove everything here' }; return route();
      case 'delete-device-do': state.sheet = null; return clearDeviceData();
      case 'household-delete-confirm': state.sheet = { kind: 'confirm', title: 'Request deletion of this household’s data?', text: 'This records a request only. It isn’t carried out here, and financial history is kept while obligations apply.', action: 'household-delete-do', id: '', label: 'Record the request' }; return route();
      case 'household-delete-do': { var dr = Y.requestHouseholdDeletion(); state.sheet = null; if (dr.error) setBanner('warning', dr.error); else Y.flash('Request recorded. Nothing has been deleted.'); return route(); }
      case 'deletion-cancel': { var dc = Y.cancelDeletionRequest(id); if (dc.error) setBanner('warning', dc.error); else Y.flash('Request cancelled.'); return route(); }
      case 'closure-request-confirm': state.sheet = { kind: 'confirm', title: 'Start closing this household?', text: 'Its records stay on record. New entries and changes stop once it is closed. You can keep it open until you finish.', action: 'closure-request-do', id: '', label: 'Start closing' }; return route();
      case 'closure-request-do': { var cr = Y.requestClosure(); state.sheet = null; if (cr.error) setBanner('warning', cr.error); else Y.flash('Closing started. Nothing has been deleted.'); return route(); }
      case 'closure-cancel-confirm': state.sheet = { kind: 'confirm', title: 'Keep the household open?', text: 'Closing stops. Nothing has changed.', action: 'closure-cancel-do', id: '', label: 'Keep it open' }; return route();
      case 'closure-cancel-do': { var cc = Y.cancelClosure(); state.sheet = null; if (cc.error) setBanner('warning', cc.error); else Y.flash('The household stays open.'); return route(); }
      case 'closure-complete-confirm': state.sheet = { kind: 'confirm', title: 'Close this household?', text: 'Its records stay on record and become read-only. Other households you belong to are not affected. You can export a copy first.', action: 'closure-complete-do', id: '', label: 'Close the household' }; return route();
      case 'closure-complete-do': { var cd = Y.completeClosure(); state.sheet = null; if (cd.error) setBanner('warning', cd.error); else Y.flash('The household is closed. Its records are kept, read-only.'); return route(); }
      case 'gov-apply': {
        var gd = state.govDraft;
        if (!gd) return route();
        var errs = [];
        if (gd.kind === 'roles') {
          gd.roles.forEach(function (r) { var res = Y.changeRole(Y.me(), r.id, r.to); if (res.error) errs.push(res.error); });
          var ac = Y.applyAdminPermissions(Y.me(), gd.adminCan); if (ac.error) errs.push(ac.error);
        } else if (gd.kind === 'privacy') {
          var pr = Y.applyPrivacy(Y.me(), gd.values); if (pr.error) errs.push(pr.error);
        }
        state.govDraft = null; state.sheet = null;
        if (errs.length) { setBanner('warning', errs[0]); return route(); }
        Y.flash(gd.kind === 'roles' ? 'Roles and permissions updated. Each change is in the history.' : 'Privacy settings updated.');
        return route();
      }
      case 'transfer-request-do': {
        var trq = Y.transferRequest(Y.me(), id); state.sheet = null;
        if (trq.error) { setBanner('warning', trq.error); return route(); }
        Y.flash('Request sent. Nothing changes until they accept.');
        return go('#/household/transfer');
      }
      case 'transfer-accept-confirm': state.sheet = { kind: 'confirm', title: 'Accept ownership?', text: 'In this demonstration nobody else is notified: the member selected on this device accepts. You become the Owner once the waiting period has passed. Until then, the current Owner stays in charge.', action: 'transfer-accept-do', id: '', label: 'Accept ownership' }; return route();
      case 'transfer-accept-do': { var tac = Y.transferAccept(Y.me()); state.sheet = null; if (tac.error) setBanner('warning', tac.error); else Y.flash('Accepted. Ownership moves after the waiting period.'); return route(); }
      case 'transfer-decline-confirm': state.sheet = { kind: 'confirm', title: 'Decline ownership?', text: 'The current Owner stays as it is, and the request ends.', action: 'transfer-decline-do', id: '', label: 'Decline' }; return route();
      case 'transfer-decline-do': { var tdc = Y.transferDecline(Y.me()); state.sheet = null; if (tdc.error) setBanner('warning', tdc.error); else Y.flash('Declined. The Owner stays as it is.'); return route(); }
      case 'transfer-cancel-confirm': state.sheet = { kind: 'confirm', title: 'Cancel the ownership request?', text: 'Nothing has changed, so nothing needs undoing.', action: 'transfer-cancel-do', id: '', label: 'Cancel request' }; return route();
      case 'transfer-cancel-do': { var tcc = Y.transferCancel(Y.me()); state.sheet = null; if (tcc.error) setBanner('warning', tcc.error); else Y.flash('Ownership request cancelled.'); return route(); }
      case 'member-remove-confirm': state.sheet = { kind: 'confirm', title: 'Remove this person?', text: 'Their access ends straight away. Their past entries stay in the household, exactly as recorded.', action: 'member-remove-do', id: id, label: 'Remove' }; return route();
      case 'member-remove-do': { var rmv = Y.removeMember(Y.me(), id); state.sheet = null; if (rmv.error) { setBanner('warning', rmv.error); return route(); } Y.flash('Removed. Their past entries stay in the household history.'); return go('#/household/governance'); }
      case 'household-leave-confirm': state.sheet = { kind: 'confirm', title: 'Leave this household?', text: 'You’ll stop seeing it. Your past entries stay in its history.', action: 'household-leave-do', id: '', label: 'Leave household' }; return route();
      case 'household-leave-do': { var lvh = Y.leaveHousehold(Y.me()); state.sheet = null; if (lvh.error) { setBanner('warning', lvh.error); return route(); } Y.flash('You left the household. Your past entries stay in its history.'); return go('#/household/governance'); }
      case 'invite-decline-do': { var idc = Y.inviteDecline(id); if (idc.error) setBanner('warning', idc.error); else Y.flash('Invitation declined.'); return go('#/household/invites'); }
      case 'plan-activate': { var pa = Y.planSetStatus(id, 'active'); Y.flash(pa.error || 'Plan started. The member can see it now.'); return route(); }
      case 'plan-pause': { var pp = Y.planSetStatus(id, 'paused'); Y.flash(pp.error || 'Plan paused. New spending under it stops until you resume it.'); return route(); }
      case 'plan-resume': { var pr2 = Y.planSetStatus(id, 'active'); Y.flash(pr2.error || 'Plan resumed.'); return route(); }
      case 'plan-complete': state.sheet = { kind: 'confirm', title: 'Complete this plan?', text: 'Its history stays on record. Nothing more is allocated, and unused money is not carried forward. Spending already recorded stays exactly as it is.', action: 'plan-complete-do', id: id, label: 'Complete plan' }; return route();
      case 'plan-complete-do': { var pc = Y.planSetStatus(id, 'completed'); state.sheet = null; Y.flash(pc.error || 'Plan completed. Its history is kept.'); return route(); }
      case 'plan-discard': state.sheet = { kind: 'confirm', title: 'Discard this draft?', text: 'Nothing has started, so nothing is lost. Recorded spending is never affected.', action: 'plan-discard-do', id: id, label: 'Discard draft' }; return route();
      case 'plan-discard-do': { var pd = Y.planDiscard(id); state.sheet = null; if (pd.error) { Y.flash(pd.error); return route(); } Y.flash('Draft discarded.'); return go('#/household/plans'); }
      case 'request-approve': {
        var rq = Y.find(d.planRequests, id); if (!rq) return;
        var rqCat = Y.find(d.categories, rq.categoryId);
        state.sheet = { kind: 'confirm', title: 'Record this expense?', text: 'This records one expense of ' + Y.moneyIn(rq.amountMinor, rq.currency) + ' in ' + (rqCat ? rqCat.name : 'this category') + ', dated ' + Y.dateLabel(rq.date) + '. It is recorded once and linked to this request.', action: 'request-approve-do', id: id, label: 'Approve and record' };
        return route();
      }
      case 'request-approve-do': { var ra = Y.planDecide(id, 'approve', ''); state.sheet = null; if (ra.error) { setBanner('warning', ra.error); return route(); } Y.flash('Approved. One expense is recorded, and linked to this request.'); return route(); }
      case 'request-reject': state.sheet = { kind: 'plan-reject', id: id }; return route();
      case 'request-reject-do': { var noteEl = document.getElementById('reject-note'); var rj = Y.planDecide(id, 'reject', noteEl ? noteEl.value : ''); state.sheet = null; if (rj.error) { setBanner('warning', rj.error); return route(); } Y.flash('Not approved. Nothing was recorded.'); return route(); }
      case 'request-cancel': { var cx = Y.planCancelRequest(id); Y.flash(cx.error || 'Request cancelled. Nothing was recorded.'); return route(); }
      case 'household-switch': {
        state.sheet = null;
        if (Y.switchHousehold(id)) { Y.flash('Now managing ' + Y.state.data.household.name + '.'); }
        return go('#/home');
      }
      case 'start-demo': return enterDemo();
      case 'unlock-dismiss': state.newUnlocks = []; return route();
      case 'toggle-circle': { Y.toggleCircle(el.getAttribute('data-group'), el.getAttribute('data-key')); return route(); }
      case 'mute': { var mc = d.circle; if (mc.muted.indexOf(id) < 0) mc.muted.push(id); showToast('Posts from them are hidden from your feed. You can change this in Circle privacy.'); return route(); }
      case 'unmute': { d.circle.muted = d.circle.muted.filter(function (x) { return x !== id; }); return route(); }
      case 'cancel-request': { d.circle.outgoing = d.circle.outgoing.filter(function (x) { return x.id !== id; }); showToast('Request cancelled.'); return route(); }
      case 'post-restore': {
        if (!Y.canModerate()) { setBanner('warning', 'Your role can’t moderate Circle.'); return; } var mrs = Y.moderatePost(id, 'restored', ''); if (mrs.error) setBanner('warning', mrs.error); else showToast('Post restored after review. Recorded in moderation history.'); return route(); }
      case 'post-remove': {
        if (!Y.canModerate()) { setBanner('warning', 'Your role can’t moderate Circle.'); return; } var mrr = Y.moderatePost(id, 'removed', ''); if (mrr.error) setBanner('warning', mrr.error); else showToast('Post removed after review. Recorded in moderation history.'); return route(); }
      case 'comments-toggle': { var ct = post(id); if (ct) ct.commentsOff = !ct.commentsOff; return route(); }
      case 'post-save': {
        var sv = Y.circleToggleSave(id);
        if (sv.error) setBanner('warning', sv.error); else Y.flash(sv.saved ? 'Saved for later. Only you can see your saved list.' : 'Removed from your saved list.');
        return route();
      }
      case 'copy-link': {
        var link = location.href.split('#')[0] + '#/circle/post/' + id;
        var done = function () { showToast('Link copied. Only people who can see this post can open it.'); };
        var fail = function () { showToast('Copying isn’t available here. The link is ' + link, true); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, fail); else fail();
        return;
      }
      case 'dash-mode': { var dp = Y.dash(); dp.mode = el.getAttribute('data-value'); if (dp.mode === 'custom' && !dp.from) { dp.from = Y.addDays(Y.isoToday(), -30); dp.to = Y.isoToday(); } return route(); }
      case 'dash-shift': { var sp = Y.dash(); sp.offset = Math.max(0, sp.offset + Number(el.getAttribute('data-value'))); return route(); }
      case 'bill-paid': {
        var cm = Y.find(d.commitments, id);
        if (!cm || !Y.can('add_expense')) return;
        d.transactions.push({ id: Y.uid('t'), date: Y.isoToday(), time: new Date().toTimeString().slice(0, 5), accountId: cm.accountId, currency: cm.currency, direction: 'out', amount: cm.amount, categoryId: cm.categoryId, note: cm.name, description: cm.name, notes: '', memberId: Y.me().id, kind: 'expense', payment: 'Bank transfer', attachment: false, fx: Y.fxSnapshot(cm.amount, cm.currency, Y.cur(), Y.isoToday()), status: 'posted', history: [], reversedBy: null, reverses: null, rec: { source: 'Commitment marked paid', manual: false } });
        cm.paidMonth = Y.monthPrefix();
        showToast(cm.name + ' marked paid. Recorded as an expense on this device.');
        return route();
      }
      case 'account-archive': state.sheet = { kind: 'confirm', title: 'Archive this account?', text: 'It stops appearing in new entries. Its history stays, and you can restore it at any time.', action: 'account-archive-do', id: id, label: 'Archive account' }; return route();
      case 'account-archive-do': { var ar = Y.find(d.accounts, id); if (ar) ar.status = 'archived'; state.sheet = null; showToast('Account archived. Its history is kept.'); return route(); }
      case 'account-restore': { var rs = Y.find(d.accounts, id); if (rs) rs.status = 'active'; showToast('Account restored.'); return route(); }
      case 'budget-pause': { var bp = Y.find(d.budgets, id); if (bp) bp.status = 'paused'; showToast('Plan paused. It stops counting toward this month.'); return route(); }
      case 'budget-resume': { var br = Y.find(d.budgets, id); if (br) br.status = 'active'; showToast('Plan resumed.'); return route(); }
      case 'budget-archive': state.sheet = { kind: 'confirm', title: 'Archive this plan?', text: 'Its history stays visible under Archived. You can restore it later.', action: 'budget-archive-do', id: id, label: 'Archive plan' }; return route();
      case 'budget-archive-do': { var ba = Y.find(d.budgets, id); if (ba) ba.status = 'archived'; state.sheet = null; showToast('Plan archived.'); return route(); }
      case 'budget-restore': { var bro = Y.find(d.budgets, id); if (bro) bro.status = 'active'; showToast('Plan restored.'); return route(); }
      case 'goal-pause': { var gp = Y.find(d.goals, id); if (gp) gp.status = 'paused'; showToast('Goal paused. Savings already set aside stay put.'); return route(); }
      case 'goal-resume': { var gr = Y.find(d.goals, id); if (gr) gr.status = 'active'; showToast('Goal resumed.'); return route(); }
      case 'goal-archive': state.sheet = { kind: 'confirm', title: 'Archive this goal?', text: 'Its progress and history stay on record. You can restore it later.', action: 'goal-archive-do', id: id, label: 'Archive goal' }; return route();
      case 'goal-archive-do': { var gar = Y.find(d.goals, id); if (gar) gar.status = 'archived'; state.sheet = null; showToast('Goal archived.'); return route(); }
      case 'goal-restore': { var grs = Y.find(d.goals, id); if (grs) grs.status = 'active'; showToast('Goal restored.'); return route(); }
      case 'reset-demo': Y.resetAllDemo(); state.sheet = null; showToast('Demonstration data reset on this device.'); return go('#/home');
      case 'preview-sign-out': Y.previewSignOut(); setBanner('info', 'You’re signed out of the preview account.'); return go('#/login');
      case 'preview-reset': Y.previewResetData(); showToast('Preview data reset to the sample household.'); return go('#/home');
      case 'swap-convert': {
        var cv = state.convert, tmp = cv.from; cv.from = cv.to; cv.to = tmp;
        return route();
      }
      case 'refresh-rates': state.refreshedAt = Y.nowLabel(); showToast('Demonstration rates re-read at ' + state.refreshedAt + '. No live provider is connected.'); return route();
      case 'master-confirm': {
        var ack = document.getElementById('master-ack');
        if (!ack || !ack.checked) { showToast('Tick the box to confirm the change.', true); return; }
        var target = el.getAttribute('data-id');
        if (!Y.isOwner()) { showToast('Only the Owner can change the Master Currency.', true); return; }
        var mr = Y.applyMaster(target);
        if (mr && mr.error) { showToast(mr.error, true); return route(); }
        state.sheet = null;
        showToast('Household reporting is now in ' + target + '. Original amounts are unchanged.');
        return go('#/household/finance');
      }
      case 'cancel': state.confirm = null; state.shareDraft = null; state.sheet = null; return route();
      case 'sheet-close': state.sheet = null; return route();
      case 'theme-sheet': state.sheet = { kind: 'theme' }; return route();
      case 'set-theme': Y.setTheme(el.getAttribute('data-value')); return route();
      case 'income-remove': case 'salary-custom-remove': Y.incomeRemoveAction(name, el); return;
      case 'rec-accept': case 'rec-status': case 'habit-status': Y.savingsAction(name, el); return;
      case 'req-read': case 'req-review': case 'req-cancel': case 'req-entry-accept': case 'req-return-confirm': Y.requestAction(name, el); return;
      case 'soon': return showToast('This arrives in a later phase. Nothing is created yet.');
      case 'ask-delete': state.confirm = 'tx:' + id; return route();
      case 'decl-start': case 'decl-discard': case 'decl-remove': case 'decl-skip': return Y.declAction(name, el);
      case 'cat-archive': return Y.categoryArchiveAction(id, true);
      case 'cat-restore': return Y.categoryArchiveAction(id, false);
      case 'reverse-open': { state.sheet = { kind: 'reverse', id: id }; return route(); }
      case 'reverse-do': {
        var rvDate = document.getElementById('rev-date'), rvReason = document.getElementById('rev-reason');
        var rv = Y.reverseTransaction(id, { date: rvDate ? rvDate.value : Y.isoToday(), reason: rvReason ? rvReason.value : '' });
        state.sheet = null;
        if (rv.error) { setBanner('warning', rv.error); return route(); }
        Y.flash('Reversed. Both entries stay in the history and cancel out in totals.');
        return go('#/transaction/' + rv.reversal.id);
      }
      case 'confirm-delete': {
        // Posted entries are never deleted: a reversal keeps the record of what happened.
        setBanner('warning', 'Posted entries can’t be deleted, so the record stays. You can reverse the entry instead.');
        return route();
      }
      case 'goal-complete': { var g1 = Y.find(d.goals, id); if (g1) { g1.status = 'completed'; g1.completedAt = Y.isoToday(); } return route(); }
      case 'goal-reopen': { var g2 = Y.find(d.goals, id); if (g2) { g2.status = 'active'; g2.completedAt = null; } return route(); }
      case 'review-budgets':
        d.reviewed = true;
        d.moments.unshift({ when: 'Just now', text: 'Money Mindful: reviewed this month’s budgets' });
        setBanner('info', 'Nice work. Reviewing budgets is a real habit.');
        return route();
      case 'share-open': state.sheet = { kind: 'share', id: id }; return route();
      case 'share-confirm': {
        var ack = document.getElementById('share-ack');
        if (!d.privacy.circleAchievements) { showToast('Badge sharing is turned off in household settings.', true); state.sheet = null; return route(); }
        if (!ack || !ack.checked) { showToast('Tick the box to confirm what gets shared.', true); return; }
        state.sheet = null;
        var ach = Y.achievements().filter(function (a) { return a.id === id; })[0];
        if (!ach) return;
        c.posts.unshift({ id: Y.uid('p'), authorId: 'self', kind: 'achievement', text: 'Earned ' + ach.name, badge: { name: ach.name, desc: ach.desc }, when: 'Just now', visibility: 'Connections', reactions: { love: 0, well: 0, inspired: 0 }, mine: {}, comments: [], reported: false });
        state.shareDraft = null;
        setBanner('info', 'Shared with your connections.');
        return route();
      }
      case 'react': {
        var p = post(id), key = el.getAttribute('data-key');
        if (p) p.mine[key] = !p.mine[key];
        return route();
      }
      case 'daily-react': { Y.dailyToggleReaction(id, el.getAttribute('data-key')); return route(); }
      case 'daily-save': {
        var nowSaved = Y.dailyToggleSave(id);
        Y.flash(nowSaved ? 'Saved for later. Find it under Daily Hello, Saved.' : 'Removed from your saved messages.');
        return route();
      }
      case 'daily-share': case 'daily-share-circle': state.sheet = { kind: 'daily-share', id: id }; return route();
      case 'daily-share-do': {
        state.sheet = null;
        var dsr = Y.dailyShareToCircle(id);
        if (dsr.error) { setBanner('warning', dsr.error); return route(); }
        Y.flash('Shared to your Circle. Only your connections can see it.');
        return go('#/circle');
      }
      case 'ed-move': {
        if (!Y.isOwner()) { setBanner('warning', 'Only the Owner can change Daily Hello entries.'); return; }
        var em = Y.dailyEditTransition(id, el.getAttribute('data-to'));
        if (em.error) setBanner('warning', em.error); else Y.flash('Status updated on this device. Days already shown are unchanged.');
        return route();
      }
      case 'reveal': {
        var mrv = Y.moderatePost(id, 'shown', '');
        if (mrv.error) setBanner('warning', mrv.error);
        return route();
      }
      case 'delete-post': c.posts = c.posts.filter(function (x) { return x.id !== id; }); return route();
      case 'block': {
        if (c.blocked.indexOf(id) < 0) c.blocked.push(id);
        c.connections = c.connections.filter(function (x) { return x.id !== id; });
        setBanner('info', 'Blocked. They can’t see or reply to your updates. You can undo this in Circle privacy.');
        return go('#/circle');
      }
      case 'unblock': c.blocked = c.blocked.filter(function (x) { return x !== id; }); return route();
      case 'remove-conn': state.confirm = 'rm:' + id; return route();
      case 'remove-conn-confirm': c.connections = c.connections.filter(function (x) { return x.id !== id; }); state.confirm = null; setBanner('info', 'Connection removed.'); return go('#/circle/connections');
      case 'accept-inv': {
        var inv = Y.find(c.invites, id);
        if (inv) { c.connections.push({ id: inv.id, name: inv.name, username: inv.username }); c.invites = c.invites.filter(function (x) { return x.id !== id; }); }
        return route();
      }
      case 'decline-inv': c.invites = c.invites.filter(function (x) { return x.id !== id; }); return route();
      case 'toggle-priv': { var k = el.getAttribute('data-key'); c.privacy[k] = !c.privacy[k]; return route(); }
      case 'perm-focus': state.permFocus = id; return route();
      case 'perm-review': {
        if (!Y.permChanges().length) { showToast('No changes to review yet.'); return; }
        state.sheet = { kind: 'perm-confirm' };
        return route();
      }
      case 'perm-reset-role': {
        var rm = Y.find(d.members, id);
        if (rm && rm.role !== 'Owner') { state.permDraft = state.permDraft || JSON.parse(JSON.stringify(d.members)); Y.find(state.permDraft, id).perms = Object.assign({}, Y.ROLE_DEFAULTS[rm.role]); }
        return route();
      }
      case 'toggle-setting': {
        if (!Y.canEditSettings()) { setBanner('warning', 'Your role can’t change household settings.'); return; }
        var grp = el.getAttribute('data-group'), skey = el.getAttribute('data-key');
        d[grp][skey] = !d[grp][skey];
        return route();
      }
      case 'owner-open': return go('#/household/transfer');
      case 'owner-demo': showToast('Demonstration only. Nothing was transferred or deleted.'); return;
      case 'invite-send': {
        if (!Y.canInvite()) { setBanner('warning', 'Your role can’t send invitations.'); return; }
        var iv = Y.find(d.invitations, id);
        if (iv) { iv.state = 'sent'; iv.sentAt = Y.isoToday(); iv.expiresAt = Y.addDays(Y.isoToday(), 30); iv.revokedAt = null; }
        showToast('Invitation sent in the demo. No email was sent.');
        return route();
      }
      case 'invite-revoke': state.sheet = { kind: 'revoke', id: id }; return route();
      case 'invite-revoke-confirm': {
        var rv = Y.find(d.invitations, id);
        var rvr = Y.inviteCancel(id); if (rvr.error) setBanner('warning', rvr.error);
        state.sheet = null;
        showToast('Invitation cancelled in the demo.');
        return route();
      }
      case 'perm-save': {
        if (!Y.canChangePermissions()) { setBanner('warning', 'Only the Owner can change permissions.'); return; }
        var pack = document.getElementById('perm-ack');
        if (pack && !pack.checked) { showToast('Tick the box to confirm the changes.', true); return; }
        state.sheet = null;
        var draft = JSON.parse(JSON.stringify(state.permDraft || d.members));
        draft.forEach(function (m) { if (m.role === 'Owner') m.perms = Y.ROLE_DEFAULTS.Owner; });
        d.members = draft;
        d.activity.unshift({ when: 'Just now', text: 'Owner updated permissions in this demo' });
        d.events.unshift({ id: Y.uid('e'), at: Y.isoToday(), type: 'permission', actor: Y.me().id, scope: 'household', text: Y.me().name + ' changed household permissions' });
        state.permDraft = null;
        setBanner('info', Y.COPY.permissionsSaved);
        return route();
      }
      case 'perm-reset': state.permDraft = null; return route();
      case 'install':
        if (!state.install) return;
        state.install.prompt();
        state.install.userChoice.finally(function () { state.install = null; route(); });
        return;
      case 'exit-demo': return exitDemo();
      case 'clear-device': return clearDeviceData();
      case 'enter-demo': return enterDemo();
      default: return;
    }
  }

  /* ---------- new household form values (read by id, never through form properties) ---------- */
  function householdValues(form) {
    var n = form.querySelector('#nh-name'), c = form.querySelector('#nh-country-value'), k = form.querySelector('#nh-currency-value');
    return { name: n ? n.value.trim() : '', country: c ? c.value : '', currency: k ? k.value : '' };
  }

  /* ---------- form submissions (validation only; nothing is stored or sent) ---------- */
  function submit(form) {
    clearErrors(form);
    var id = form.id;
    if (id.indexOf('form-cloud-') === 0) return Y.submitCloud(form, message, setError);
    if (id.indexOf('form-veh-') === 0) return Y.submitVehicle(form, message, setError);
    if (id.indexOf('form-fuel-') === 0) return Y.submitFuel(form, message, setError);
    if (id.indexOf('form-gas-') === 0) return Y.submitGas(form, message, setError);
    if (id === 'form-dash-custom') return Y.submitDashCustom(form, message, setError);
    if (id === 'form-dash-prefs') return Y.submitDashPrefs(form, message, setError);
    if (id === 'form-login') {
      var ok = true;
      if (!emailOk(form.email.value.trim())) { setError(form, 'login-email', 'Enter an email address, for example name@example.com.'); ok = false; }
      if (!form.password.value) { setError(form, 'login-password', 'Enter your password.'); ok = false; }
      var typed = { email: form.email.value.trim().toLowerCase(), password: form.password.value };
      clearPasswords(form);
      if (!ok) return message(form, 'error', Y.COPY.invalid);
      return Y.previewPasswordOk(typed.password).then(function (good) {
        if (!good || typed.email !== Y.PREVIEW.email) return message(form, 'error', 'That email and password don’t match the preview account. Check them and try again.');
        Y.previewSignIn();
        setBanner('info', 'Signed in to the preview account. This is a demonstration sign-in on this device.');
        go('#/home');
      });
    }
    if (id === 'form-start-household') return Y.submitStartHousehold(form, message, setError);
    if (id === 'form-start-owner') return Y.submitStartOwner(form, message, setError);
    if (id === 'form-forgot') {
      if (!emailOk(form.email.value.trim())) { setError(form, 'forgot-email', 'Enter a valid email address.'); return message(form, 'error', Y.COPY.invalid); }
      return go('#/forgot-sent');
    }
    if (id === 'form-reset') {
      var p1 = form.querySelector('#reset-password').value;
      clearPasswords(form);
      if (p1.length < 12) { setError(form, 'reset-password', 'Use at least 12 characters.'); return message(form, 'error', Y.COPY.invalid); }
      return message(form, 'info', 'Password reset isn’t available in this preview. Nothing was changed.');
    }
    var d = state.data;
    if (!d) return;
    if (id === 'form-entry') {
      var type = form.getAttribute('data-type');
      if (type === 'in' && !Y.can('add_income')) return message(form, 'error', 'Your role can’t add income.');
      if (type !== 'in' && !Y.can('add_expense')) return message(form, 'error', 'Your role can’t add this.');
      return Y.submitEntry(form, type, message, setError);
    }
    if (id === 'form-tx-edit') return Y.submitTxEdit(form, message);
    if (id === 'form-decl-item') return Y.submitDeclItem(form, message, setError);
    if (id === 'form-income-source') return Y.submitIncomeSource(form, message, setError);
    if (id === 'form-salary') return Y.submitSalary(form, message, setError);
    if (id === 'form-salary-custom') return Y.submitSalaryCustom(form, message, setError);
    if (id === 'form-salary-received') return Y.submitSalaryReceived(form, message, setError);
    if (id === 'form-payslip') return Y.submitPayslip(form, message, setError);
    if (id === 'form-business') return Y.submitBusiness(form, message, setError);
    if (id === 'form-business-transfer') return Y.submitBusinessTransfer(form, message, setError);
    if (id.indexOf('form-request') === 0) return Y.submitRequestForm(form, message, setError);
    if (id === 'form-habit') return Y.submitHabit(form, message, setError);
    if (id.indexOf('form-habit-record-') === 0) return Y.submitHabitRecord(form, message, setError);
    if (id === 'form-emergency') return Y.submitEmergency(form, message, setError);
    if (id === 'form-forecast') return Y.submitForecast(form, message, setError);
    if (id === 'form-debt-sim') return Y.submitDebtSim(form, message, setError);
    if (id === 'form-decl-confirm') return Y.submitDeclConfirm(form, message, setError);
    if (id === 'form-cat-new') return Y.submitCategoryNew(form, message, setError);
    if (id === 'form-cat-rename') return Y.submitCategoryRename(form, message, setError);
    if (id === 'form-budget') return Y.submitBudget(form, form.getAttribute('data-id') || null, message, setError);
    if (id === 'form-goal-move') {
      if (!Y.can('manage_goals')) return message(form, 'error', 'Your role can’t move savings.');
      return Y.submitGoalMove(form, message, setError);
    }
    if (id === 'form-account') return Y.submitAccount(form, form.getAttribute('data-id') || null, message, setError);
    if (id === 'form-filter') return Y.submitFilter(form);
    if (id === 'form-dash-range') return Y.submitDashRange(form);
    if (id === 'form-invite-new') return Y.submitInviteNew(form, state.lastSubmitter, message, setError);
    if (id === 'form-onboard') return Y.submitJoin(form, message, setError);
    if (id === 'form-member-edit') return Y.submitMemberEdit(form, message, setError);
    if (id === 'form-household-settings') return Y.submitHouseholdSettings(form, message, setError);
    if (id === 'form-setup') return Y.submitSetup(form, state.lastSubmitter, message, setError);
    if (id === 'form-master') {
      var code = form.querySelector('#fin-master-value').value;
      if (!code) return message(form, 'error', 'Choose a currency from the list.');
      if (code === d.household.currency) return message(form, 'info', 'That is already the Master Currency.');
      state.sheet = { kind: 'master', code: code };
      return route();
    }
    if (id === 'form-goal') return Y.submitGoal(form, form.getAttribute('data-id') || null, message, setError);
    if (id === 'form-invite') {
      if (!Y.canInvite()) return message(form, 'error', 'Your role can’t invite members.');
      if (!emailOk(form.email.value.trim())) { setError(form, 'inv-email', 'Enter a valid email address.'); return message(form, 'error', Y.COPY.invalid); }
      return message(form, 'info', 'Invitations aren’t sent in this demonstration. Nothing was sent to that address.');
    }
    if (id === 'form-comment') {
      var cp = post(form.getAttribute('data-id')), txt = form.comment.value.trim().slice(0, 200);
      if (!txt) return;
      if (cp) cp.comments.push({ by: 'You', text: txt });
      return route();
    }
    if (id === 'form-report') {
      var rpr = Y.reportPost(form.getAttribute('data-id'), form.reason ? form.reason.value : '');
      if (rpr.error) { setBanner('warning', rpr.error); return route(); }
      setBanner('info', 'Thank you. The report is held for the household Owner to review. Nothing was sent to a server.');
      return route();
    }
    if (id === 'form-post') return Y.submitPost(form, message, setError);
    if (id === 'form-post-edit') return Y.submitPostEdit(form, message, setError);
    if (id === 'form-profile') return Y.submitProfile(form, message, setError);
    if (id === 'form-recognise') return Y.submitRecognise(form, message, setError);
    if (id === 'form-circle-invite') return Y.submitCircleInvite(form, message, setError);
    if (id === 'form-daily-prefs') return Y.submitDailyPrefs(form, message);
    if (id === 'form-household-new') return Y.submitHouseholdNew(form, message, setError);
    if (id === 'form-roles') return Y.submitRoles(form, message);
    if (id === 'form-export') return Y.submitExport(form, message);
    if (id === 'form-restore') return Y.submitRestore(form, message);
    if (id === 'form-retention') return Y.submitRetention(form, message);
    if (id === 'form-privacy') return Y.submitPrivacy(form, message);
    if (id === 'form-transfer') return Y.submitTransfer(form, message);
    if (id === 'form-plan') return Y.submitPlan(form, message, setError, state.lastSubmitter ? state.lastSubmitter.getAttribute('data-intent') : null);
    if (id === 'form-plan-request') return Y.submitPlanRequest(form, message);
    if (id === 'form-daily-note') return Y.submitDailyNote(form);
    if (id === 'form-ed-new') return Y.submitEditorNew(form, message);
    if (id === 'form-ed-schedule') return Y.submitEditorSchedule(form, message);
    if (id === 'form-engage') return Y.submitEngage(form, message);

  }
  function parseTarget(v) { var p = v.split(':'); return { type: p[0] === 'goal' ? 'goal' : 'account', id: p[1] }; }

  /* ---------- wiring (delegated, so it survives re-rendering) ---------- */
  function onClick(e) {
    var t = e.target.closest ? e.target : e.target.parentElement;
    if (!t) return;
    if (t.hasAttribute('data-sheet-overlay')) { state.sheet = null; return route(); }
    var tog = t.closest('[data-toggle]');
    if (tog) {
      var inp = document.getElementById(tog.getAttribute('data-toggle')), show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      tog.textContent = show ? 'Hide' : 'Show';
      tog.setAttribute('aria-pressed', String(show));
      return;
    }
    var combo = t.closest('.combo-option');
    if (combo) {
      e.preventDefault();
      var inputEl = combo.parentNode.parentNode.querySelector('[data-combo]');
      comboChoose(inputEl, combo.getAttribute('data-value'));
      return;
    }
    var catPick = t.closest('[data-cat-pick]');
    if (catPick) { e.preventDefault(); Y.categoryPick(catPick); return; }
    var btn = t.closest('[data-action]');
    if (btn) { e.preventDefault(); act(btn.getAttribute('data-action'), btn); }
  }
  var LIVE_FORMS = ['form-entry', 'form-account', 'form-convert', 'form-actual', 'form-master', 'form-goal-move'];
  function liveRefresh(el) {
    if (el && el.form && el.form.id === 'form-plan' && state.data) { Y.planLiveUpdate(el.form); return; }
    if (el && el.form && el.form.id === 'form-household-new') {
      var rv = document.getElementById('hsw-review');
      if (rv) rv.innerHTML = Y.householdReviewHtml(householdValues(el.form));
      return;
    }
    if (el && el.form && (el.form.id === 'form-post' || el.form.id === 'form-post-edit') && state.data) {
      var pv = document.getElementById('post-preview');
      if (pv) pv.innerHTML = Y.postPreviewHtml(el.form);
      return;
    }
    if (el && el.form && LIVE_FORMS.indexOf(el.form.id) >= 0 && state.data) Y.liveUpdate(el.form);
  }
  function onInput(e) {
    if (e.target.hasAttribute && e.target.hasAttribute('data-combo')) comboFilter(e.target);
    if (e.target.hasAttribute && e.target.hasAttribute('data-cat-search')) Y.categorySearch(e.target);
    if (e.target.hasAttribute && e.target.hasAttribute('data-cloud-cat-search')) Y.cloudCategorySearch(e.target);
    if (e.target.hasAttribute && e.target.hasAttribute('data-veh-search')) Y.vehicleSearch(e.target);
    if (e.target.hasAttribute && e.target.hasAttribute('data-fuel-search')) Y.fuelSearch(e.target);
    if (e.target.form && e.target.form.hasAttribute('data-fuel-form')) Y.fuelLive(e.target.form);
    liveRefresh(e.target);
  }
  function onChange(e) {
    var el = e.target;
    if (el.hasAttribute && el.hasAttribute('data-backup-input')) { Y.readBackupFile(el.files && el.files[0]); return; }
    if (el.form && el.form.id === 'form-cloud-tx') { Y.cloudTxChanged(el.form); return; }
    if (el.hasAttribute && el.hasAttribute('data-veh-filter')) { Y.vehicleSearch(el); return; }
    if (el.hasAttribute && el.hasAttribute('data-fuel-filter')) { Y.fuelSearch(el); return; }
    if (el.form && el.form.hasAttribute('data-fuel-form')) Y.fuelLive(el.form);
    liveRefresh(el);
    if (el.hasAttribute && el.hasAttribute('data-media-input')) {
      var rec = Y.readMediaFile(el.files && el.files[0]), mm = document.getElementById('media-msg');
      if (rec.error) { if (mm) mm.textContent = rec.error; el.value = ''; Y.setPendingMedia(null); }
      else if (rec.url) { if (mm) mm.textContent = ''; Y.setPendingMedia(rec); if (el.form) { var ks = el.form.querySelector('[data-post-kind]'); if (ks) ks.value = rec.kind; } }
      else { Y.setPendingMedia(null); }
      if (el.form) { var pvw = document.getElementById('post-preview'); if (pvw) pvw.innerHTML = Y.postPreviewHtml(el.form); }
    }
    if (el.hasAttribute && el.hasAttribute('data-post-kind') && el.form) { var pvk = document.getElementById('post-preview'); if (pvk) pvk.innerHTML = Y.postPreviewHtml(el.form); }
    if (el.hasAttribute && el.hasAttribute('data-audience-select') && el.form) { var pf = el.form.querySelector('[data-people]'); if (pf) pf.hidden = el.value !== 'Selected people'; }
    if (el.id === 'new-from' && el.form) { /* transfer: account currency drives the amount label and preview */ }
    if (el.hasAttribute && el.hasAttribute('data-own-type')) Y.declOwnChange(el);
    if (el.id === 'view-as') {
      state.viewAs = el.value;
      state.permDraft = null;
      var r = parseRoute();
      if (!allowed(r) || PROTECTED.indexOf(r.name) < 0) { location.hash = '#/home'; return; }
      return route();
    }
    if (el.hasAttribute('data-perm')) {
      var draft = state.permDraft || (state.permDraft = JSON.parse(JSON.stringify(state.data.members)));
      var m = Y.find(draft, el.getAttribute('data-member'));
      if (m && m.role !== 'Owner') m.perms[el.getAttribute('data-perm')] = el.checked;
      var sum = document.getElementById('perm-summary');
      if (sum) sum.innerHTML = Y.permSummaryHtml();
      var any = Y.permChanges().length > 0;
      document.querySelectorAll('[data-action="perm-review"], [data-action="perm-reset"]').forEach(function (b) { b.disabled = !any; });
      return;
    }
    if (el.hasAttribute('data-role')) {
      var dr = state.permDraft || (state.permDraft = JSON.parse(JSON.stringify(state.data.members)));
      var mm = Y.find(dr, el.getAttribute('data-role'));
      if (mm && mm.role !== 'Owner') { mm.role = el.value; mm.perms = Object.assign({}, Y.ROLE_DEFAULTS[el.value]); }
      return route();
    }
  }
  function onSubmit(e) {
    e.preventDefault();
    state.lastSubmitter = e.submitter || null;
    submit(e.target);
  }
  function onKeydown(e) {
    if (e.target.hasAttribute && e.target.hasAttribute('data-combo')) comboKey(e);
  }
  /* Swipe the sheet handle down to dismiss. */
  var drag = null;
  function onPointerDown(e) {
    var h = e.target.closest && e.target.closest('[data-sheet-handle]');
    if (!h) return;
    drag = { y: e.clientY, dy: 0, sheet: h.parentNode };
    h.setPointerCapture && h.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e) {
    if (!drag) return;
    drag.dy = Math.max(0, e.clientY - drag.y);
    drag.sheet.style.transform = 'translateY(' + drag.dy + 'px)';
  }
  function onPointerUp() {
    if (!drag) return;
    var close = drag.dy > 90;
    drag.sheet.style.transform = '';
    drag = null;
    if (close) { state.sheet = null; route(); }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.sheet) { state.sheet = null; route(); }
  });
  function onDocDown(e) {
    if (!e.target.closest || e.target.closest('.combo')) return;
    document.querySelectorAll('.combo-list').forEach(function (l) { l.hidden = true; });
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
    setBanner('info', 'A new version of YUMNAN is ready. Reload when you are not in the middle of something.', { key: 'reload', label: 'Reload' });
    state.reloadRegistration = registration;
  }
  if ('serviceWorker' in navigator) {
    var reloading = false;
    // Reload only when a page that was already controlled gets a new version. A first install must not reload the page.
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadController && !reloading) { reloading = true; window.location.reload(); } });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).then(function (reg) {
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
        reg.addEventListener('updatefound', function () {
          var incoming = reg.installing;
          if (!incoming) return;
          incoming.addEventListener('statechange', function () { if (incoming.state === 'installed' && navigator.serviceWorker.controller) showUpdate(reg); });
        });
      }).catch(function () { /* the app works without the service worker */ });
    });
  }

  /* ---------- boot ---------- */
  var root = document.getElementById('app');
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('keydown', onKeydown);
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', onPointerUp);
  root.addEventListener('pointercancel', onPointerUp);
  document.addEventListener('mousedown', onDocDown);
  document.getElementById('status-banner').addEventListener('click', function (e) {
    var b = e.target.closest('[data-action]');
    if (!b) return;
    if (b.getAttribute('data-action') === 'reload' && state.reloadRegistration && state.reloadRegistration.waiting) state.reloadRegistration.waiting.postMessage('SKIP_WAITING');
    else setBanner(null);
  });
  var resizeTimer = null;
  window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(placeIndicators, 120); });
  window.addEventListener('online', refreshOffline);
  window.addEventListener('offline', refreshOffline);
  window.addEventListener('hashchange', route);
  function boot() {
    refreshOffline();
    if (Y.previewSignedIn()) Y.enterPreview();
    if (!location.hash) location.hash = '#/home';
    route();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
