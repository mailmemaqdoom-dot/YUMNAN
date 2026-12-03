/* YUMNAN household registry (Phase 10). A user can belong to several independent households.
   Architecture:
   - Each household is one self-contained record: { id, data, viewAs }. Its data holds every record that
     belongs to it (accounts, transactions, budgets, goals, members, Circle, Moments, Daily Hello choices).
   - Exactly one household is active. Y.state.data always points at the active household’s data, so every
     screen reads one household and cannot mix records from two.
   - Switching swaps that pointer and resets transient screen state. Nothing is copied between households.
   - Roles are contextual: the same person can be Owner in one household and Member in another.
   Frontend demonstration only, saved on this device. This is NOT server-side isolation or security. */
(function () {
  'use strict';
  var Y = window.YUMNAN;
  var STORE_V2 = 'yumnan.demo.v2', STORE_V1 = 'yumnan.demo.v1';
  var STORE_PREVIEW = 'yumnan.preview.v1', SESSION_KEY = 'yumnan.preview.session';
  // The preview account: one standard household user, evaluated on this device. Not production authentication.
  Y.PREVIEW = {
    email: 'preview@yumnan.test',
    name: 'Mohamed',
    username: 'mohamed.preview',
    userId: 'u-preview',
    // SHA-256 of 'yumnan-preview-v1:' followed by the password. A fixed frontend gate, visible in this file by design.
    passwordHash: '9215638b391d3274be0c42cd0d385fd6c9ca7b6c166cd2292ceff9e85dad4567'
  };
  // The signed-in user. The demonstration user is u-alex, a member of each demonstration household.
  function setUser(id) { Y.USER_ID = id; }
  setUser('u-alex');
  Y.state.households = Y.state.households || [];
  Y.state.activeId = Y.state.activeId || null;

  /* ---------- migration: the Maple household keeps its existing id, and the user is linked to it ---------- */
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    d.members.forEach(function (m) { if (!m.userId && m.username === 'alex.owner') m.userId = Y.USER_ID; });
    return d;
  };

  /* ---------- lookups ---------- */
  Y.activeRecord = function () { return Y.find(Y.state.households, Y.state.activeId) || Y.state.households[0] || null; };
  Y.userMemberOf = function (data) {
    return data.members.filter(function (m) { return m.userId === Y.USER_ID; })[0] || data.members[0];
  };
  Y.householdSummary = function (rec) {
    var h = rec.data.household, me = Y.userMemberOf(rec.data);
    return { id: rec.id, name: h.name, country: h.country, currency: h.currency, role: me.role, active: rec.id === Y.state.activeId };
  };
  Y.householdList = function () { return Y.state.households.map(Y.householdSummary); };

  /* ---------- building households ---------- */
  function member(id, name, username, role, userId, joined, avatar) {
    return { id: id, name: name, username: username, role: role, joined: joined, avatar: avatar || 'av-olive',
      perms: Object.assign({}, Y.ROLE_DEFAULTS[role]), userId: userId || null };
  }
  function blankData(opts) {
    var today = Y.isoToday();
    var categories = JSON.parse(JSON.stringify(Y.seedDemo().categories));
    return {
      household: { id: null, name: opts.name, identifier: opts.identifier, country: opts.country, currency: opts.currency, tz: opts.tz || null, created: today, avatar: opts.avatar || 'av-clay' },
      members: [],
      accounts: [], categories: categories, budgets: [], transactions: [], transfers: [], goals: [], commitments: [],
      history: [], reviewed: false, dash: null, invitations: [], events: [],
      privacy: { membersSeeActivity: true, membersSeeBalances: false, membersSeeOthersPermissions: false, circleAchievements: true, allowInvites: true, financeSummaryForAdmins: true },
      notify: { invites: true, ownEntries: true, permissionChanges: true, weeklySummary: false },
      activity: [{ when: 'Today', text: 'Household created' }],
      moments: [],
      circle: { connections: [], invites: [], outgoing: [], blocked: [], muted: [], posts: [], privacy: { achievements: true, requests: true, discoverable: false } }
    };
  }
  function rec(id, data, viewAs) {
    data.household.id = id;
    return { id: id, data: Y.migrate(data), viewAs: viewAs };
  }
  function txn(id, date, accountId, currency, direction, amount, categoryId, note, memberId) {
    return { id: id, date: date, time: '12:00', accountId: accountId, currency: currency, direction: direction, amount: amount, categoryId: categoryId, note: note, description: note, notes: '', memberId: memberId, kind: direction === 'in' ? 'income' : 'expense', payment: 'Bank transfer', attachment: false, rec: { source: 'Recorded in this household’s currency', manual: true } };
  }

  // Parents’ household: Kenyan shillings, Alex is a Member here while Grace is the Owner.
  Y.seedParents = function () {
    var cp = Y.monthPrefix(), dd = Y.dayIn, d = blankData({ name: 'Parents’ household', identifier: 'PARENTS', country: 'KE', currency: 'KES', tz: 'Africa/Nairobi', avatar: 'av-moss' });
    d.household.created = '2026-03-02';
    d.members = [member('k1', 'Grace', 'grace.k', 'Owner', null, '2026-03-02', 'av-moss'), member('k2', 'Alex', 'alex.owner', 'Member', Y.USER_ID, '2026-04-10', 'av-olive')];
    d.accounts = [
      { id: 'kp-bank', name: 'Household bank account', type: 'Bank', currency: 'KES', opening: 8000000, status: 'active', notes: '', owner: 'household' },
      { id: 'kp-cash', name: 'Cash at home', type: 'Cash', currency: 'KES', opening: 150000, status: 'active', notes: '', owner: 'k1' }
    ];
    d.budgets = [{ id: 'kb-groc', categoryId: 'cat-groceries', amount: 2500000, status: 'active', recurring: true, memberId: null, createdAt: '2026-03-02' }];
    d.transactions = [
      txn('kt1', dd(cp, 2), 'kp-bank', 'KES', 'in', 12000000, 'cat-salary', 'Monthly income', 'k1'),
      txn('kt2', dd(cp, 5), 'kp-bank', 'KES', 'out', 3200000, 'cat-groceries', 'Weekly groceries', 'k2'),
      txn('kt3', dd(cp, 9), 'kp-cash', 'KES', 'out', 45000, 'cat-transport', 'Matatu fares', 'k2')
    ];
    d.goals = [{ id: 'kg-trip', name: 'Family trip to the coast', description: 'A week together by the sea.', icon: 'holiday', target: 15000000, currency: 'KES', status: 'active', completedAt: null, targetDate: '2027-08-31', createdAt: '2026-03-02' }];
    d.transfers = [{ id: 'kx1', date: dd(cp, 6), from: { type: 'account', id: 'kp-bank' }, to: { type: 'goal', id: 'kg-trip' }, sentCur: 'KES', sentAmount: 1000000, recvCur: 'KES', recvAmount: 1000000, fee: 0, rate: 1, src: 'same', note: 'Trip fund' }];
    d.activity = [{ when: 'This month', text: 'Grace set up the household' }, { when: 'This month', text: 'Alex joined as a Member' }];
    return rec('hh-parents', d, 'k2');
  };

  // Personal household: sterling, one account, Alex as Owner. Nothing recorded yet, so the empty states show.
  Y.seedPersonal = function () {
    var d = blankData({ name: 'Personal household', identifier: 'PERSONAL', country: 'GB', currency: 'GBP', tz: 'Europe/London', avatar: 'av-sand' });
    d.household.created = '2026-11-02';
    d.members = [member('q1', 'Alex', 'alex.owner', 'Owner', Y.USER_ID, '2026-11-02', 'av-olive')];
    d.accounts = [{ id: 'gp-current', name: 'Current account', type: 'Bank', currency: 'GBP', opening: 250000, status: 'active', notes: '', owner: 'household' }];
    d.activity = [{ when: 'Today', text: 'Household created' }];
    return rec('hh-personal', d, 'q1');
  };

  /* ---------- the store: switching, creating and persisting ---------- */
  function transientReset() {
    var s = Y.state;
    s.permDraft = null; s.confirm = null; s.sheet = null; s.shareDraft = null; s.dash = null;
    s.mediaUrls = {}; s.pendingMedia = null; s.newUnlocks = []; s.setup = null;
  }
  function activate(r) {
    Y.state.activeId = r.id;
    Y.state.data = r.data;
    Y.state.viewAs = r.viewAs || Y.userMemberOf(r.data).id;
    var cur = r.data.household.currency;
    Y.state.convert = { from: cur, to: cur === 'USD' ? 'EUR' : 'USD', amount: '100000' };
    if (r.data.members[1]) Y.state.permFocus = r.data.members[1].id;
    transientReset();
  }
  function syncActive() {
    var r = Y.activeRecord();
    if (r && Y.state.data) { r.data = Y.state.data; r.viewAs = Y.state.viewAs; }
  }

  Y.persist = function () {
    if (!Y.state.demo || !Y.state.households.length) return;
    syncActive();
    var payload = JSON.stringify({ v: 2, activeId: Y.state.activeId, households: Y.state.households.map(function (r) { return { id: r.id, viewAs: r.viewAs, data: r.data }; }) });
    try {
      // A preview session writes only its own store, so demonstration data is never changed by it.
      if (Y.state.preview) { localStorage.setItem(STORE_PREVIEW, payload); return; }
      localStorage.setItem(STORE_V2, payload);
      localStorage.removeItem(STORE_V1);
    } catch (e) { /* storage unavailable: works for this visit */ }
  };

  // Loads saved households. Older single-household saves become the Maple Court household.
  Y.restore = function () {
    try {
      var raw = localStorage.getItem(STORE_V2);
      if (raw) {
        var o2 = JSON.parse(raw);
        if (o2 && o2.v === 2 && o2.households && o2.households.length) {
          return { activeId: o2.activeId, households: o2.households.map(function (h) { return rec(h.id, h.data, h.viewAs); }) };
        }
      }
      var old = localStorage.getItem(STORE_V1);
      if (old) {
        var o1 = JSON.parse(old);
        if (o1 && o1.v === 1 && o1.data && o1.data.household && o1.data.transactions) {
          var maple = rec('hh-maple', o1.data, o1.viewAs || 'm1');
          return { activeId: maple.id, households: [maple, Y.seedParents(), Y.seedPersonal()] };
        }
      }
    } catch (e) { /* unreadable: start fresh */ }
    return null;
  };
  Y.resetDemo = function () {
    try { localStorage.removeItem(STORE_V2); localStorage.removeItem(STORE_V1); } catch (e) { /* nothing stored */ }
  };

  // Enters the demonstration: loads saved households or seeds all three demonstration households.
  Y.enterStore = function () {
    setUser('u-alex'); Y.state.preview = false;
    var saved = Y.restore();
    if (saved) {
      Y.state.households = saved.households;
      var target = Y.find(saved.households, saved.activeId) || saved.households[0];
      activate(target);
    } else {
      Y.state.households = [
        rec('hh-maple', Y.seedDemo(), 'm1'),
        Y.seedParents(),
        Y.seedPersonal()
      ];
      activate(Y.state.households[0]);
    }
    Y.state.demo = true;
  };
  Y.resetAllDemo = function () {
    Y.resetDemo();
    Y.state.households = [];
    Y.enterStore();
  };
  Y.clearAllHouseholds = function () {
    Y.state.households = []; Y.state.activeId = null; Y.state.data = null;
  };

  /* ---------- the preview account (frontend only, for product evaluation) ---------- */
  function readStore(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function toHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  Y.hashPreviewPassword = function (password) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode('yumnan-preview-v1:' + password)).then(toHex);
  };
  Y.previewPasswordOk = function (password) {
    return Y.hashPreviewPassword(password).then(function (h) { return h === Y.PREVIEW.passwordHash; });
  };

  // The preview household: a Standard household user (Member) in a household with an Owner, an Admin and a Viewer.
  // Every figure is fictional and sits in its own store, so it never touches the demonstration households.
  Y.seedPreview = function () {
    var cp = Y.monthPrefix(), dd = Y.dayIn, p = Y.PREVIEW;
    var d = blankData({ name: 'Preview household', identifier: 'PREVIEW', country: 'GB', currency: 'GBP', tz: 'Europe/London', avatar: 'av-sand' });
    d.household.created = '2026-10-01';
    d.members = [
      member('p1', 'Ana', 'ana.preview', 'Owner', null, '2026-10-01', 'av-moss'),
      member('p2', 'Ben', 'ben.preview', 'Admin', null, '2026-10-05', 'av-rust'),
      member('p3', p.name, p.username, 'Member', p.userId, '2026-10-08', 'av-olive'),
      member('p4', 'Lena', 'lena.preview', 'Viewer', null, '2026-10-12', 'av-clay')
    ];
    d.accounts = [
      { id: 'pv-current', name: 'Current account', type: 'Bank', currency: 'GBP', opening: 320000, status: 'active', notes: '', owner: 'household' },
      { id: 'pv-savings', name: 'Savings account', type: 'Bank', currency: 'GBP', opening: 500000, status: 'active', notes: '', owner: 'household' },
      { id: 'pv-cash', name: 'Cash', type: 'Cash', currency: 'GBP', opening: 20000, status: 'active', notes: '', owner: 'household' }
    ];
    d.budgets = [
      { id: 'pv-b-groc', categoryId: 'cat-groceries', amount: 45000, status: 'active', recurring: true, memberId: null, createdAt: '2026-10-01' },
      { id: 'pv-b-eat', categoryId: 'cat-eating', amount: 12000, status: 'active', recurring: true, memberId: null, createdAt: '2026-10-01' },
      { id: 'pv-b-bills', categoryId: 'cat-bills', amount: 110000, status: 'active', recurring: true, memberId: null, createdAt: '2026-10-01' }
    ];
    d.transactions = [
      txn('pvt1', dd(cp, 1), 'pv-current', 'GBP', 'in', 280000, 'cat-salary', 'Monthly salary', 'p1'),
      txn('pvt2', dd(cp, 2), 'pv-current', 'GBP', 'out', 110000, 'cat-bills', 'Council tax', 'p1'),
      txn('pvt3', dd(cp, 3), 'pv-current', 'GBP', 'out', 9400, 'cat-bills', 'Electricity', 'p2'),
      txn('pvt4', dd(cp, 5), 'pv-current', 'GBP', 'out', 6850, 'cat-groceries', 'Weekly shop', 'p3'),
      txn('pvt5', dd(cp, 9), 'pv-current', 'GBP', 'out', 2450, 'cat-eating', 'Takeaway', 'p3'),
      txn('pvt6', dd(cp, 11), 'pv-cash', 'GBP', 'out', 4000, 'cat-transport', 'Bus pass top-up', 'p3'),
      txn('pvt7', dd(cp, 14), 'pv-current', 'GBP', 'in', 35000, 'cat-other-in', 'Freelance project', 'p2')
    ];
    d.goals = [{ id: 'pv-g1', name: 'Holiday fund', description: 'A week away in the spring.', icon: 'holiday', target: 150000, currency: 'GBP', status: 'active', completedAt: null, targetDate: '2027-04-30', createdAt: '2026-10-01' }];
    d.transfers = [{ id: 'pvx1', date: dd(cp, 6), from: { type: 'account', id: 'pv-savings' }, to: { type: 'goal', id: 'pv-g1' }, sentCur: 'GBP', sentAmount: 20000, recvCur: 'GBP', recvAmount: 20000, fee: 0, rate: 1, src: 'same', note: 'Holiday fund' }];
    d.activity = [{ when: 'This month', text: 'Ana set up the preview household' }, { when: 'This month', text: 'Mohamed joined as a Member' }];
    return rec('hh-preview', d, 'p3');
  };

  // Enters the preview household as its Member. The view is pinned to that member: there is no other member to switch to.
  Y.enterPreview = function () {
    setUser(Y.PREVIEW.userId);
    Y.state.preview = true;
    var saved = readStore(STORE_PREVIEW);
    var list = saved && saved.v === 2 && saved.households && saved.households.length
      ? saved.households.map(function (h) { return rec(h.id, h.data, h.viewAs); })
      : [Y.seedPreview()];
    Y.state.households = list;
    var target = Y.find(list, saved && saved.activeId) || list[0];
    activate(target);
    Y.state.viewAs = Y.userMemberOf(target.data).id;
    Y.state.demo = true;
    Y.persist();
  };
  Y.previewSignedIn = function () {
    var s = readStore(SESSION_KEY);
    return !!(s && s.v === 1 && s.email === Y.PREVIEW.email);
  };
  Y.previewSignIn = function () {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ v: 1, email: Y.PREVIEW.email, at: new Date().toISOString() })); } catch (e) { /* storage unavailable: signed in for this visit */ }
    Y.enterPreview();
  };
  // Signing out keeps the preview household on this device; it only forgets the session.
  Y.previewSignOut = function () {
    if (Y.state.demo) Y.persist();
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* nothing stored */ }
    Y.state.preview = false; Y.state.demo = false;
    Y.clearAllHouseholds();
  };
  Y.previewResetData = function () {
    try { localStorage.removeItem(STORE_PREVIEW); } catch (e) { /* nothing stored */ }
    Y.enterPreview();
  };

  Y.switchHousehold = function (id) {
    var target = Y.find(Y.state.households, id);
    if (!target || id === Y.state.activeId) return false;
    syncActive();
    activate(target);
    Y.persist();
    return true;
  };

  /* ---------- creating a household ---------- */
  function newIdentifier(name) {
    var base = String(name || 'HOUSEHOLD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'HOME';
    return base + Math.floor(100 + Math.random() * 900);
  }
  Y.householdDraftValid = function (v) {
    var errors = {};
    if (!v.name) errors.name = 'Give your household a name.';
    else if (v.name.length > 40) errors.name = 'Keep the name to 40 characters or fewer.';
    if (!v.country) errors.country = 'Choose the country the household is based in.';
    if (!v.currency) errors.currency = 'Choose a Master Currency from the list.';
    return errors;
  };
  // Creates an independent household with the current user as its Owner, then makes it active.
  Y.createHousehold = function (v) {
    var me = Y.userMemberOf(Y.state.data);
    var id = Y.uid('hh-');
    var d = blankData({ name: v.name, identifier: newIdentifier(v.name), country: v.country, currency: v.currency, avatar: 'av-clay' });
    d.members = [member('m1', me.name, me.username, 'Owner', Y.USER_ID, Y.isoToday(), me.avatar)];
    var r = rec(id, d, 'm1');
    syncActive();
    Y.state.households.push(r);
    activate(r);
    Y.persist();
    return r;
  };

  /* ---------- the review panel (live, before anything is created) ---------- */
  Y.householdReviewHtml = function (v) {
    var c = v.country ? Y.countryInfo(v.country) : null;
    var rows = [
      ['Name', v.name || 'Not yet named'],
      ['Based in', c ? Y.flagOf(c.code) + ' ' + Y.countryName(c.code) : 'Not chosen yet'],
      ['Master Currency', v.currency ? v.currency + ' · ' + Y.currencyName(v.currency) : 'Not chosen yet'],
      ['Your role', 'Owner of this household']
    ];
    return '<dl class="hsw-review">' + rows.map(function (r) {
      return '<div><dt>' + Y.esc(r[0]) + '</dt><dd>' + Y.esc(r[1]) + '</dd></div>';
    }).join('') + '</dl>' +
      '<p class="small muted">Starts empty: no accounts, entries or goals yet. Your other households stay exactly as they are.</p>';
  };
})();
