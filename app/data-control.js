/* YUMNAN data ownership and user control (Phase 14). Pure logic: exports, backups, closure, deletion, retention.
   Screens are in screens-privacy.js. Frontend demonstration only.

   Ownership, in plain terms:
   - Your personal details and device preferences belong to you.
   - Each household's records belong to that household. Leaving never moves them, and never deletes them.
   - Export gives you a copy of what you are allowed to see. It never includes secrets or internal settings.

   Honest limits: everything lives in this browser. Nothing here is a cloud backup, a server-side deletion,
   or a legal record. Deletion requests are recorded for transparency and are not carried out remotely. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  var FORMAT = 'yumnan-export', FORMAT_VERSION = '1.0', BACKUP = 'yumnan-backup', BACKUP_VERSION = 1;
  var THEME_KEY = 'yumnan.theme';

  Y.DATA_CONVENTIONS = 'Dates are calendar days (YYYY-MM-DD). Amounts are whole numbers in minor units (for example 1050 is 10.50 for a two-decimal currency). Each amount is shown with its currency code.';
  Y.EXPORT_NOTICE = 'A demonstration export from this browser. It is a copy for your own use, not an official statement or a legal record.';

  /* ---------- data ownership: stored with the household, or with you ---------- */
  Y.dataOwnership = function () {
    return {
      personal: ['Your name, username and profile picture', 'Display preferences such as theme', 'Your Daily Hello choices', 'Your membership record in each household'],
      household: ['Household name, identifier and settings', 'Accounts and every transaction, with its history', 'Budgets and their rollovers', 'Savings goals and transfers', 'Spending Plans and spending requests', 'Members, roles, invitations and membership history', 'Moments, Circle posts and household privacy settings']
    };
  };

  /* ---------- migration: every household gains its closure state and your data preferences ---------- */
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    if (!d.closure) d.closure = { status: 'active', requestedAt: null, closedAt: null };
    if (!d.dataPrefs) d.dataPrefs = { personalActivity: 'keep', momentsOnLeave: 'keep', exports: [] };
    if (!d.deletionRequests) d.deletionRequests = [];
    return d;
  };

  /* ---------- closure: the Owner’s workflow, with its states ---------- */
  Y.householdOpen = function (d) { var c = (d || Y.state.data).closure; return !c || c.status !== 'closed'; };
  Y.closureStatus = function (d) { var c = (d || Y.state.data).closure; return c ? c.status : 'active'; };
  Y.closureBlockers = function () {
    var out = [];
    if (Y.transferOpen && Y.transferOpen()) out.push('An ownership transfer is still waiting to be resolved. Finish or cancel it first.');
    if (!Y.isOwner()) out.push('Only the Owner can close the household.');
    return out;
  };
  Y.requestClosure = function () {
    var blockers = Y.closureBlockers();
    if (blockers.length) return { error: blockers[0] };
    if (Y.closureStatus() !== 'active') return { error: 'The household is already closing or closed.' };
    Y.state.data.closure = { status: 'pending', requestedAt: Y.isoToday(), closedAt: null };
    Y.govLog && Y.govLog('closure', 'Closing the household was requested by ' + Y.me().name + '. Nothing has been deleted.');
    return { ok: true };
  };
  Y.cancelClosure = function () {
    if (Y.closureStatus() !== 'pending') return { error: 'There is no closure in progress.' };
    Y.state.data.closure = { status: 'active', requestedAt: null, closedAt: null };
    Y.govLog && Y.govLog('closure', 'Closing the household was cancelled by ' + Y.me().name + '.');
    return { ok: true };
  };
  Y.completeClosure = function () {
    var blockers = Y.closureBlockers();
    if (blockers.length) return { error: blockers[0] };
    if (Y.closureStatus() !== 'pending') return { error: 'Request the closure first.' };
    Y.state.data.closure = { status: 'closed', requestedAt: Y.state.data.closure.requestedAt, closedAt: Y.isoToday() };
    Y.govLog && Y.govLog('closure', 'The household was closed by ' + Y.me().name + '. Its records are kept, read-only.');
    return { ok: true };
  };

  /* ---------- who may see a household’s full records: its Owner, and nobody else ---------- */
  // The viewer is the member selected for that household. Only an active Owner passes.
  Y.ownerOfRecord = function (rec) {
    if (!rec || !rec.data || !rec.data.members) return false;
    var id = rec.id === Y.state.activeId ? Y.state.viewAs : rec.viewAs;
    var m = Y.find(rec.data.members, id);
    return !!m && m.role === 'Owner' && (!m.status || m.status === 'active');
  };

  /* ---------- export: only what the person may see ---------- */
  function minorToText(minor, cur) {
    var digits = Y.digitsOf(cur);
    return (minor / Math.pow(10, digits)).toFixed(digits);
  }
  Y.exportMeta = function (scope, householdData) {
    var h = householdData ? householdData.household : null;
    return {
      format: FORMAT, formatVersion: FORMAT_VERSION, exportedAt: new Date().toISOString(), scope: scope,
      household: h ? { id: h.id, name: h.name, identifier: h.identifier, country: h.country } : null,
      masterCurrency: h ? h.currency : null, dateConventions: Y.DATA_CONVENTIONS, notice: Y.EXPORT_NOTICE
    };
  };
  // Your own entries in one household, with their history, and nothing that belongs to other people.
  function ownEntries(d, memberId) {
    return d.transactions.filter(function (t) { return t.memberId === memberId; }).map(function (t) {
      return {
        id: t.id, date: t.date, time: t.time || null, accountId: t.accountId, currency: t.currency, amountMinor: t.amount,
        direction: t.direction, kind: t.kind, categoryId: t.categoryId, description: t.description || t.note || '',
        status: t.status || 'posted', reverses: t.reverses || null, reversedBy: t.reversedBy || null,
        fx: t.fx ? { master: t.fx.master, rate: t.fx.rate, rateDate: t.fx.date, amountMaster: t.fx.amountMaster } : null,
        history: (t.history || []).map(function (h) { return { type: h.type, at: h.at, reason: h.reason || '' }; })
      };
    });
  }
  // Household export: the full record for the Owner. Other roles never reach this function.
  Y.exportHouseholdData = function (householdRec) {
    if (!Y.ownerOfRecord(householdRec)) return { error: 'Only the Owner can export this household’s full records.' };
    var d = householdRec.data, h = d.household;
    return {
      meta: Y.exportMeta('household', d),
      household: { id: h.id, name: h.name, identifier: h.identifier, country: h.country, masterCurrency: h.currency, created: h.created, closure: d.closure },
      members: d.members.map(function (m) { return { id: m.id, name: m.name, username: m.username, role: m.role, status: m.status || 'active', joined: m.joined, endedAt: m.endedAt || null }; }),
      accounts: d.accounts.map(function (a) { return { id: a.id, name: a.name, type: a.type, currency: a.currency, opening: a.opening, status: a.status || 'active' }; }),
      categories: d.categories.map(function (c) { return { id: c.id, name: c.name, kind: c.kind }; }),
      transactions: d.transactions.map(function (t) {
        return Object.assign({ memberId: t.memberId }, ownEntries(Object.assign({}, d, { transactions: [t] }), t.memberId)[0]);
      }),
      transfers: d.transfers.map(function (x) { return { id: x.id, date: x.date, from: x.from, to: x.to, sentCurrency: x.sentCur, sentAmountMinor: x.sentAmount, recvCurrency: x.recvCur, recvAmountMinor: x.recvAmount, fee: x.fee, rate: x.rate, note: x.note || '' }; }),
      budgets: d.budgets.map(function (b) { return { id: b.id, categoryId: b.categoryId, amountMinor: b.amount, memberId: b.memberId, recurring: b.recurring, rollover: !!b.rollover, status: b.status, createdAt: b.createdAt }; }),
      goals: d.goals.map(function (g) { return { id: g.id, name: g.name, targetMinor: g.target, currency: g.currency, status: g.status, targetDate: g.targetDate || null }; }),
      spendingPlans: d.plans.map(function (p) { return { id: p.id, memberId: p.memberId, status: p.status, periodType: p.periodType, start: p.start, end: p.end || null, carry: !!p.carry, termsLog: p.termsLog }; }),
      spendingRequests: d.planRequests.map(function (r) { return { id: r.id, planId: r.planId, memberId: r.memberId, status: r.status, amountMinor: r.amountMinor, currency: r.currency, categoryId: r.categoryId, date: r.date, reason: r.reason || '', transactionId: r.transactionId || null, decidedAt: r.decidedAt || null, decisionNote: r.decisionNote || '' }; }),
      governanceHistory: (d.governance && d.governance.history || []).map(function (x) { return { at: x.at, type: x.type, text: x.text }; }),
      privacy: d.privacy,
      circlePosts: d.circle.posts.map(function (p) { return { id: p.id, authorId: p.authorId, kind: p.kind, text: p.text || '', visibility: p.visibility, createdWhen: p.when || null }; })
    };
  };
  // Your personal export: your profile, your device preferences, your membership in each household, and only your own entries.
  Y.exportPersonalData = function () {
    var me = Y.me();
    var households = Y.state.households.map(function (rec) {
      var m = Y.userMemberOf(rec.data);
      return { household: { id: rec.id, name: rec.data.household.name, identifier: rec.data.household.identifier },
        membership: { memberId: m.id, role: m.role, status: m.status || 'active', joined: m.joined },
        entries: ownEntries(rec.data, m.id) };
    });
    var theme = null;
    try { theme = localStorage.getItem(THEME_KEY); } catch (e) { theme = null; }
    return {
      meta: Y.exportMeta('personal', null),
      profile: { name: me.name, username: me.username, avatar: me.avatar, bio: me.bio || '' },
      preferences: { theme: theme || 'system', dailyHello: Y.state.data ? Y.state.data.daily.prefs : null },
      households: households,
      exportHistory: Y.state.data ? Y.state.data.dataPrefs.exports : []
    };
  };

  /* ---------- CSV: spreadsheet-ready, with quoting that keeps commas and line breaks safe ---------- */
  Y.csvCell = function (v) {
    var s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  Y.toCSV = function (columns, rows) {
    var head = columns.map(Y.csvCell).join(',');
    var body = rows.map(function (r) { return columns.map(function (c) { return Y.csvCell(r[c]); }).join(','); });
    return [head].concat(body).join('\r\n') + '\r\n';
  };
  Y.transactionsCSV = function (d) {
    var cols = ['id', 'date', 'time', 'account', 'currency', 'amount', 'direction', 'kind', 'category', 'member', 'description', 'status', 'reverses_id', 'reversed_by_id', 'master_currency', 'rate_to_master', 'rate_date', 'amount_master'];
    var rows = d.transactions.map(function (t) {
      var acc = Y.find(d.accounts, t.accountId), cat = Y.find(d.categories, t.categoryId), m = Y.find(d.members, t.memberId);
      var fx = t.fx || {};
      return { id: t.id, date: t.date, time: t.time || '', account: acc ? acc.name : '', currency: t.currency, amount: minorToText(t.amount, t.currency),
        direction: t.direction, kind: t.kind, category: cat ? cat.name : '', member: m ? m.name : '', description: t.description || t.note || '',
        status: t.status || 'posted', reverses_id: t.reverses || '', reversed_by_id: t.reversedBy || '', master_currency: fx.master || d.household.currency,
        rate_to_master: fx.rate === null || fx.rate === undefined ? '' : Number(fx.rate).toFixed(6), rate_date: fx.date || '',
        amount_master: fx.amountMaster === null || fx.amountMaster === undefined ? '' : minorToText(fx.amountMaster, fx.master || d.household.currency) };
    });
    return Y.toCSV(cols, rows);
  };
  Y.personalEntriesCSV = function () {
    var rows = [];
    Y.exportPersonalData().households.forEach(function (h) {
      h.entries.forEach(function (e) { rows.push({ household: h.household.name, id: e.id, date: e.date, currency: e.currency, amount: minorToText(e.amountMinor, e.currency), kind: e.kind, description: e.description, status: e.status }); });
    });
    return Y.toCSV(['household', 'id', 'date', 'currency', 'amount', 'kind', 'description', 'status'], rows);
  };

  /* ---------- household CSV tables: one spreadsheet-ready table per kind of record, Owner only ---------- */
  Y.HOUSEHOLD_CSV_TABLES = [
    { key: 'entries', label: 'Entries', hint: 'Every entry, with currency codes and the rate used.' },
    { key: 'accounts', label: 'Accounts', hint: 'Each account with its currency and opening balance.' },
    { key: 'budgets', label: 'Budgets', hint: 'Budgets, with their member and rollover setting.' },
    { key: 'goals', label: 'Savings goals', hint: 'Goals with their target and status.' },
    { key: 'plans', label: 'Spending Plans', hint: 'Each plan’s member, period, carry-forward and status.' },
    { key: 'requests', label: 'Spending requests', hint: 'Requests with their status and decision.' }
  ];
  function tableName(d, list, id) { var x = Y.find(list, id); return x ? x.name : ''; }
  function csvTable(d, key) {
    var cur = d.household.currency;
    if (key === 'accounts') return Y.toCSV(['id', 'name', 'type', 'currency', 'opening', 'status'], d.accounts.map(function (a) {
      return { id: a.id, name: a.name, type: a.type, currency: a.currency, opening: minorToText(a.opening || 0, a.currency), status: a.status || 'active' }; }));
    if (key === 'budgets') return Y.toCSV(['id', 'category', 'amount', 'currency', 'member', 'recurring', 'rollover', 'status', 'created'], d.budgets.map(function (b) {
      return { id: b.id, category: tableName(d, d.categories, b.categoryId), amount: minorToText(b.amount, cur), currency: cur,
        member: b.memberId ? tableName(d, d.members, b.memberId) : 'Household', recurring: !!b.recurring, rollover: !!b.rollover, status: b.status, created: b.createdAt || '' }; }));
    if (key === 'goals') return Y.toCSV(['id', 'name', 'target', 'currency', 'status', 'target_date'], d.goals.map(function (g) {
      return { id: g.id, name: g.name, target: minorToText(g.target || 0, g.currency), currency: g.currency, status: g.status, target_date: g.targetDate || '' }; }));
    if (key === 'plans') return Y.toCSV(['id', 'member', 'status', 'period', 'start', 'end', 'carry_forward'], d.plans.map(function (p) {
      return { id: p.id, member: tableName(d, d.members, p.memberId), status: p.status, period: p.periodType, start: p.start, end: p.end || '', carry_forward: !!p.carry }; }));
    if (key === 'requests') return Y.toCSV(['id', 'plan', 'member', 'status', 'amount', 'currency', 'category', 'date', 'reason', 'decided_on', 'decision_note'], d.planRequests.map(function (r) {
      return { id: r.id, plan: r.planId, member: tableName(d, d.members, r.memberId), status: r.status, amount: minorToText(r.amountMinor, r.currency), currency: r.currency,
        category: tableName(d, d.categories, r.categoryId), date: r.date, reason: r.reason || '', decided_on: r.decidedAt || '', decision_note: r.decisionNote || '' }; }));
    return Y.transactionsCSV(d);
  }
  // The CSV for a household: only its Owner gets it. Any other caller is refused by this function.
  Y.householdCSV = function (rec, key) {
    if (!Y.ownerOfRecord(rec)) return { error: 'Only the Owner can export this household’s full records.' };
    var table = key || 'entries';
    if (!Y.HOUSEHOLD_CSV_TABLES.some(function (t) { return t.key === table; })) return { error: 'Choose one of the tables to export.' };
    return { csv: csvTable(rec.data, table), table: table };
  };

  Y.exportFileName = function (scope, format, identifier) {
    var today = Y.isoToday();
    var base = 'yumnan-' + (identifier ? String(identifier).toLowerCase().replace(/[^a-z0-9]/g, '') : 'personal') + '-' + scope + '-' + today;
    return base + (format === 'csv' ? '.csv' : '.json');
  };
  // Records only the fact of an export (scope, format, date). The file itself is never stored.
  Y.recordExport = function (scope, format, householdName) {
    var list = Y.state.data.dataPrefs.exports;
    list.unshift({ id: Y.uid('ex'), at: Y.isoToday(), scope: scope, format: format, household: householdName || null });
    if (list.length > 50) list.length = 50;
  };

  /* ---------- backup: a local file you keep yourself ---------- */
  // Only households you own are included. Other households never enter a backup you make.
  Y.buildBackup = function () {
    var owned = Y.state.households.filter(function (r) { return Y.ownerOfRecord(r); });
    if (!owned.length) return { error: 'Only an Owner can make a backup of household records. Switch to a household you own.' };
    var excluded = Y.state.households.length - owned.length;
    return {
      format: BACKUP, backupVersion: BACKUP_VERSION, createdAt: new Date().toISOString(),
      note: 'A local copy of this browser’s demonstration data. Keep it safe; it is not a cloud backup.' + (excluded ? ' ' + excluded + ' household(s) where you are not the Owner are not included.' : ''),
      activeHouseholdId: Y.state.activeId, excludedHouseholds: excluded,
      households: owned.map(function (r) { return { id: r.id, data: JSON.parse(JSON.stringify(r.data)), viewAs: r.viewAs }; })
    };
  };
  // One household’s problems, in plain language. An empty list means the household can be restored.
  function householdProblems(h, seen) {
    var out = [];
    if (!h || typeof h !== 'object' || typeof h.id !== 'string' || !h.id) return ['has no identifier'];
    if (seen[h.id]) return ['is listed twice'];
    var d = h.data;
    if (!d || !d.household) return ['has no household record'];
    if (d.household.id !== h.id) return ['doesn’t match its identifier'];
    var cur = d.household.currency;
    if (Y.CURRENCY_CODES.indexOf(cur) < 0) return ['uses a currency this version doesn’t recognise (' + cur + ')'];
    ['members', 'accounts', 'transactions', 'budgets', 'goals', 'plans', 'planRequests', 'transfers'].forEach(function (k) { if (!Array.isArray(d[k])) out.push('is missing its ' + k + ' list'); });
    if (out.length) return out;
    var validCur = function (c) { return Y.CURRENCY_CODES.indexOf(c) >= 0; };
    var ids = function (list) { var s = {}, dup = false; list.forEach(function (x) { if (!x || s[x.id]) dup = true; if (x) s[x.id] = true; }); return { set: s, dup: dup }; };
    var mem = ids(d.members), acc = ids(d.accounts), tx = ids(d.transactions);
    if (mem.dup) out.push('lists a member more than once');
    if (acc.dup) out.push('lists an account more than once');
    if (tx.dup) out.push('contains the same entry twice');
    if (!d.members.some(function (m) { return m.role === 'Owner'; })) out.push('has no Owner');
    d.accounts.forEach(function (a) {
      if (!validCur(a.currency)) out.push('account “' + (a.name || a.id) + '” uses an unknown currency');
      if (!Number.isInteger(a.opening || 0)) out.push('account “' + (a.name || a.id) + '” has an opening balance that is not whole minor units');
    });
    d.transactions.forEach(function (t) {
      var where = 'entry ' + t.id;
      if (!Number.isInteger(t.amount) || t.amount < 0) out.push(where + ' has an amount that is not a whole, positive number of minor units');
      if (!validCur(t.currency)) out.push(where + ' uses an unknown currency');
      if (!acc.set[t.accountId]) out.push(where + ' points to an account that is not in this household');
      if (!mem.set[t.memberId]) out.push(where + ' points to a member that is not in this household');
      if (t.direction !== 'in' && t.direction !== 'out') out.push(where + ' has an unknown direction');
      if (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) out.push(where + ' has a date that is not YYYY-MM-DD');
      if (t.reverses && !tx.set[t.reverses]) out.push(where + ' reverses an entry that is not in the backup');
      if (t.reversedBy && !tx.set[t.reversedBy]) out.push(where + ' is reversed by an entry that is not in the backup');
      if (t.fx) {
        if (!validCur(t.fx.master)) out.push(where + ' has a Master Currency snapshot with an unknown currency');
        if (t.fx.amountMaster !== null && t.fx.amountMaster !== undefined && !Number.isInteger(t.fx.amountMaster)) out.push(where + ' has a converted amount that is not whole minor units');
      }
    });
    d.transfers.forEach(function (x) {
      [x.from, x.to].forEach(function (e) {
        var found = !!e && (e.type === 'goal' ? (d.goals || []).some(function (g) { return g.id === e.id; }) : e.type === 'account' && !!acc.set[e.id]);
        if (!found) out.push('transfer ' + x.id + ' points to an account or goal that is not in this household');
      });
    });
    try { Y.migrate(JSON.parse(JSON.stringify(d))); } catch (e) { out.push('could not be read by this version'); }
    return out;
  }
  // Checks a backup before anything is changed. ok is true only when no household has a problem.
  Y.validateBackup = function (obj) {
    if (!obj || typeof obj !== 'object' || obj.format !== BACKUP) return { ok: false, errors: ['This file isn’t a YUMNAN backup.'], warnings: [], preview: [], households: [] };
    if (obj.backupVersion !== BACKUP_VERSION) return { ok: false, errors: ['This backup was made by a different version of YUMNAN (' + obj.backupVersion + '). This version can only restore version ' + BACKUP_VERSION + '.'], warnings: [], preview: [], households: [] };
    if (!Array.isArray(obj.households) || !obj.households.length) return { ok: false, errors: ['The backup has no households in it.'], warnings: [], preview: [], households: [] };
    var errors = [], warnings = [], preview = [], outcomes = [], seen = {};
    obj.households.forEach(function (h) {
      var problems = householdProblems(h, seen);
      var name = (h && h.data && h.data.household && h.data.household.name) || 'a household';
      if (h && typeof h.id === 'string' && h.id) seen[h.id] = true;
      outcomes.push({ id: h && h.id || null, name: name, ok: problems.length === 0, problems: problems });
      problems.forEach(function (p) { errors.push(name + ' ' + p + '.'); });
      if (!problems.length) {
        var d = h.data, existing = Y.state.households && Y.find(Y.state.households, h.id);
        preview.push({ id: h.id, name: d.household.name, currency: d.household.currency, transactions: d.transactions.length,
          accounts: d.accounts.length, existing: !!existing, identical: !!existing && JSON.stringify(existing.data) === JSON.stringify(d) });
      }
    });
    if (preview.some(function (p) { return p.existing && !p.identical; })) warnings.push('Some households already exist on this device with different details. You choose whether to keep or replace them.');
    // A backup with any problem is not restorable as a whole: nothing is applied from it.
    return { ok: errors.length === 0 && preview.length > 0, errors: errors, warnings: warnings, preview: preview, households: outcomes };
  };
  // Applies a validated backup. Decisions: 'add' for new households, 'replace' or 'keep' for existing ones. Never merges entries.
  Y.applyBackup = function (obj, decisions) {
    var check = Y.validateBackup(obj);
    if (!check.ok) return { error: 'This backup has problems, so nothing was restored. ' + (check.errors[0] || '') };
    var added = 0, replaced = 0, kept = 0;
    obj.households.forEach(function (h) {
      var p = check.preview.filter(function (x) { return x.id === h.id; })[0];
      if (!p) return;
      var existingIdx = Y.state.households.findIndex(function (r) { return r.id === h.id; });
      if (existingIdx < 0) {
        Y.state.households.push({ id: h.id, data: Y.migrate(JSON.parse(JSON.stringify(h.data))), viewAs: h.viewAs || null });
        added++;
      } else if (decisions && decisions[h.id] === 'replace') {
        Y.state.households[existingIdx] = { id: h.id, data: Y.migrate(JSON.parse(JSON.stringify(h.data))), viewAs: h.viewAs || null };
        replaced++;
      } else {
        kept++;
      }
    });
    if (added || replaced) Y.persist();
    return { ok: true, added: added, replaced: replaced, kept: kept };
  };

  /* ---------- deletion: explicit, bounded, and honest about what is kept ---------- */
  // Personal preferences only. Household financial records are never touched.
  Y.deletePersonalPreferences = function () {
    try { localStorage.removeItem(THEME_KEY); } catch (e) { /* nothing stored */ }
    if (Y.state.data) Y.state.data.daily.prefs = Object.assign({}, Y.state.data.daily.prefs, { show: true, feed: true, notify: { on: false, time: '08:00', quietFrom: '21:00', quietTo: '07:00' } });
    return { ok: true };
  };
  // Owner only. Recorded as a request; nothing is deleted or sent anywhere in this demonstration.
  Y.requestHouseholdDeletion = function () {
    if (!Y.isOwner()) return { error: 'Only the Owner can request deletion of household data.' };
    if (Y.transferOpen && Y.transferOpen()) return { error: 'Finish the ownership transfer before requesting deletion.' };
    var r = { id: Y.uid('dr'), scope: 'household', requestedAt: Y.isoToday(), status: 'requested', by: Y.me().id };
    Y.state.data.deletionRequests.unshift(r);
    return { ok: true, request: r };
  };
  Y.cancelDeletionRequest = function (id) {
    var r = Y.find(Y.state.data.deletionRequests, id);
    if (!r || r.status !== 'requested') return { error: 'That request can’t be cancelled.' };
    r.status = 'cancelled';
    return { ok: true };
  };
  // What a deletion of each kind would and would not affect. Plain text for the confirmation screens.
  Y.deletionSummary = function (kind) {
    if (kind === 'personal') return { removes: ['Your theme choice on this device', 'Your Daily Hello choices for this household'], keeps: ['Every entry you recorded, which stays with its household', 'Your membership and its history', 'All household financial records'] };
    if (kind === 'account') return { removes: ['Everything YUMNAN stores in this browser, for every household on this device'], keeps: ['Nothing on this device survives. Households you share with others still exist for their other members, but not on this device.'] };
    return { removes: ['A request to delete this household’s data, recorded for transparency'], keeps: ['The household’s financial records, which are kept while financial and legal obligations apply', 'Posted entries are reversed, not deleted'] };
  };

  /* ---------- retention: choices, never invented legal periods ---------- */
  Y.setRetention = function (prefs) {
    var p = Y.state.data.dataPrefs;
    if (['keep', 'archive'].indexOf(prefs.personalActivity) < 0) return { error: 'Choose how personal activity is shown.' };
    if (['keep', 'hide-on-leave'].indexOf(prefs.momentsOnLeave) < 0) return { error: 'Choose what happens to your Moments when you leave.' };
    p.personalActivity = prefs.personalActivity; p.momentsOnLeave = prefs.momentsOnLeave;
    return { ok: true };
  };
  Y.clearExportHistory = function () { Y.state.data.dataPrefs.exports = []; return { ok: true }; };

  /* ---------- departure: what happens, stated before the person decides ---------- */
  Y.departureSummary = function (rec) {
    var m = Y.userMemberOf(rec.data), mine = rec.data.transactions.filter(function (t) { return t.memberId === m.id; }).length;
    var plans = rec.data.plans.filter(function (p) { return p.memberId === m.id && (p.status === 'active' || p.status === 'paused'); }).length;
    var moments = rec.data.circle.posts.filter(function (p) { return p.authorId === m.id || p.authorId === 'self'; }).length;
    return {
      household: rec.data.household.name, role: m.role, entries: mine, plansEnding: plans, moments: moments,
      otherHouseholds: Y.state.households.filter(function (r) { return r.id !== rec.id; }).map(function (r) { return r.data.household.name; })
    };
  };
  /* ---------- download: the file is made in this browser and saved by the browser’s own download ---------- */
  Y.downloadFile = function (name, mime, text) {
    var blob = new Blob([text], { type: mime + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return true;
  };
})();
