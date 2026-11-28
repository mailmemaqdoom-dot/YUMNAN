/* YUMNAN Privacy & Data Centre (Phase 14): ownership, export, backup and restore, deletion, retention,
   household closure, and what departure means. Logic is in data-control.js; permissions in governance.js.
   Everything here runs in this browser. Nothing is sent anywhere, and no deletion reaches a server. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;
  function money(minor, cur) { return Y.moneyIn(minor, cur); }
  function dl(iso) { return iso ? Y.dateLabel(iso) : ''; }
  function sub(active) {
    var links = [['centre', '#/privacy-data', 'Overview'], ['export', '#/privacy-data/export', 'Export'], ['backup', '#/privacy-data/backup', 'Backup'],
      ['delete', '#/privacy-data/delete', 'Deletion'], ['retention', '#/privacy-data/retention', 'Retention']];
    return '<nav class="daily-sub" aria-label="Privacy and data sections">' + links.map(function (l) {
      return '<a class="btn btn-small ' + (l[0] === active ? 'btn-primary' : 'btn-secondary') + '" href="' + l[1] + '"' + (l[0] === active ? ' aria-current="page"' : '') + '>' + l[2] + '</a>';
    }).join('') + '</nav>';
  }
  function closureLabel(rec) {
    var s = rec.data.closure ? rec.data.closure.status : 'active';
    return { active: 'Active', pending: 'Closure pending', closed: 'Closed' }[s] || 'Active';
  }
  function notice(text) { return '<div class="notice mt14"><p class="small">' + E(text) + '</p></div>'; }
  function limits() {
    return '<section class="card mt14" aria-labelledby="lim-title"><h2 class="h-card-title" id="lim-title">What this demonstration can’t do yet</h2><ul class="stack small">' +
      '<li>Your data lives in this browser. It isn’t copied to a cloud and doesn’t follow you to another device.</li>' +
      '<li>Clearing browser data for this site removes it. A backup file you keep yourself is the only copy outside this browser.</li>' +
      '<li>Deletion requests are recorded for transparency. They are not carried out on any server.</li>' +
      '<li>Export and backup files are generated when you ask. They aren’t certified records or statements.</li></ul></section>';
  }

  /* ---------- the Privacy & Data Centre overview ---------- */
  S.privacyCentre = function () {
    var own = Y.dataOwnership();
    var houses = Y.state.households.map(function (r) {
      var sum = Y.householdSummary(r);
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(sum.name) + '</div>' +
        '<div class="small muted">Your role: ' + E(sum.role) + ' · ' + E(closureLabel(r)) + '</div></div>' + (sum.active ? '<span class="chip">Managing now</span>' : '') + '</li>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/settings">You</a> / Privacy &amp; data</p><h1 class="display">Your information</h1>' +
      '<p>What YUMNAN keeps, who owns it, and what you can do with it.</p></div>' + sub('centre') + Y.demoLabel() +
      '<section class="card mt14" aria-labelledby="own-you"><h2 class="h-card-title" id="own-you">Yours</h2><p class="small muted mb10">These belong to you, whichever household you are in.</p><ul class="stack small">' +
        own.personal.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></section>' +
      '<section class="card mt14" aria-labelledby="own-house"><h2 class="h-card-title" id="own-house">Each household’s</h2><p class="small muted mb10">These belong to the household they were recorded in. Leaving a household never moves them, and never deletes them.</p><ul class="stack small">' +
        own.household.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></section>' +
      '<section class="mt14" aria-labelledby="own-list"><h2 class="h-card-title" id="own-list">Your households</h2><ul class="list">' + houses + '</ul></section>' +
      '<section class="mt14" aria-labelledby="own-who"><h2 class="h-card-title" id="own-who">Who can see what</h2><p class="small muted">Members see their own entries. The Owner sees the household. Viewers see totals only. Your role is different in each household, and your access follows the household you are managing.</p>' +
        '<div class="row-wrap mt10"><a class="btn btn-secondary btn-small" href="#/household/governance">Roles and privacy</a></div></section>' +
      '<section class="card mt14" aria-labelledby="own-how"><h2 class="h-card-title" id="own-how">How this browser stores data</h2><ul class="stack small">' +
        '<li>Everything is stored in this browser, on this device, for this site.</li>' +
        '<li>Other people can’t see it, and it isn’t sent anywhere.</li>' +
        '<li>Clearing site data, using a private window, or switching browsers or devices means it won’t be there.</li></ul></section>' +
      limits() +
      '<section class="mt14"><div class="stack">' +
        '<a class="card" href="#/privacy-data/export"><div class="list-title">Export a copy</div><div class="small muted">Your own entries and profile, or a household’s records, as JSON or CSV.</div></a>' +
        '<a class="card" href="#/privacy-data/backup"><div class="list-title">Backup and restore</div><div class="small muted">Keep a file of this browser’s data, and bring it back if you need to.</div></a>' +
        '<a class="card" href="#/privacy-data/delete"><div class="list-title">Deletion</div><div class="small muted">What can be removed, what is kept, and why.</div></a>' +
        '<a class="card" href="#/privacy-data/retention"><div class="list-title">Retention choices</div><div class="small muted">How activity and Moments are shown, and what keeps the financial record.</div></a>' +
      '</div></section>';
  };

  /* ---------- export ---------- */
  // Used when the format is CSV and the scope is the household: which table to export.
  function csvTablesBlock() {
    return '<section class="card mt14" aria-labelledby="ex-table-title"><h2 class="h-card-title" id="ex-table-title">CSV table (household records)</h2>' +
      '<p class="small muted">Used only for CSV exports of this household. Each table is one spreadsheet.</p><div class="stack">' +
      Y.HOUSEHOLD_CSV_TABLES.map(function (t, i) {
        return '<div class="checkbox"><input id="ex-tbl-' + t.key + '" name="table" type="radio" value="' + t.key + '"' + (i === 0 ? ' checked' : '') + '><div><label for="ex-tbl-' + t.key + '">' + E(t.label) + '</label><div class="small muted">' + E(t.hint) + '</div></div></div>';
      }).join('') + '</div></section>';
  }
  S.privacyExport = function () {
    var isOwner = Y.isOwner(), ready = Y.state.exportReady;
    var rec = Y.activeRecord();
    var hhLine = '<p class="small"><strong>Household:</strong> ' + E(rec.data.household.name) + ' (' + E(rec.data.household.identifier) + ')</p>';
    var scopes = '<div class="checkbox"><input id="ex-personal" name="scope" type="radio" value="personal" checked><div><label for="ex-personal">Your information</label><div class="small muted">Your profile, your preferences, and the entries you recorded in each household you belong to.</div></div></div>' +
      (isOwner ? '<div class="checkbox"><input id="ex-household" name="scope" type="radio" value="household"><div><label for="ex-household">This household’s records</label><div class="small muted">Everything in ' + E(rec.data.household.name) + ': accounts, every entry with its history, budgets, goals, plans, members and roles.</div></div></div>' :
        '<div class="notice mt10"><p class="small">Only the Owner can export a household’s full records. You can export your own information above.</p></div>');
    var formats = '<div class="checkbox"><input id="ex-json" name="format" type="radio" value="json" checked><div><label for="ex-json">JSON</label><div class="small muted">Everything, structured, for moving or keeping a complete copy.</div></div></div>' +
      '<div class="checkbox"><input id="ex-csv" name="format" type="radio" value="csv"><div><label for="ex-csv">CSV</label><div class="small muted">Entries as a spreadsheet table, with currency codes and the rate used.</div></div></div>';
    var readyBlock = ready ? '<section class="card mt14" aria-live="polite"><h2 class="h-card-title">Ready</h2><p class="small">' + E(ready.summary) + '</p><p class="small muted">The file is made in your browser and downloads to this device.</p>' +
      '<div class="row-wrap mt10"><button class="btn btn-primary" type="button" data-action="export-download">Download ' + E(ready.name) + '</button><button class="btn btn-secondary btn-small" type="button" data-action="export-clear">Clear</button></div></section>' : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/privacy-data">Privacy &amp; data</a> / Export</p><h1 class="display">Export a copy</h1>' +
      '<p>Choose what to include and how. You only get what you’re allowed to see.</p></div>' + sub('export') + Y.demoLabel() +
      '<form id="form-export" novalidate><section class="card mt14"><h2 class="h-card-title">What to include</h2>' + hhLine + '<div class="stack mt10">' + scopes + '</div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Format</h2><div class="stack">' + formats + '</div></section>' +
      (isOwner ? csvTablesBlock() : '') +
      '<div id="form-message" aria-live="polite" class="mt10"></div><div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Create export</button></div></form>' + readyBlock +
      notice(Y.EXPORT_NOTICE);
  };
  Y.submitExport = function (form, message) {
    var scope = (form.querySelector('input[name="scope"]:checked') || {}).value || 'personal';
    var format = (form.querySelector('input[name="format"]:checked') || {}).value || 'json';
    var rec = Y.activeRecord();
    var householdName = rec.data.household.name;
    if (scope === 'household' && !Y.isOwner()) return message(form, 'error', 'Only the Owner can export this household’s full records.');
    var text, summary, name;
    if (scope === 'household') {
      var h = Y.exportHouseholdData(rec);
      if (h.error) return message(form, 'error', h.error);
      if (format === 'csv') {
        var tableKey = (form.querySelector('input[name="table"]:checked') || {}).value || 'entries';
        var cs = Y.householdCSV(rec, tableKey);
        if (cs.error) return message(form, 'error', cs.error);
        text = cs.csv;
        var label = Y.HOUSEHOLD_CSV_TABLES.filter(function (t) { return t.key === tableKey; })[0].label;
        summary = label + ' table, as a spreadsheet, for ' + rec.data.household.name + '.';
      }
      else { text = JSON.stringify(h, null, 2); summary = h.members.length + ' members, ' + h.accounts.length + ' accounts, ' + h.transactions.length + ' entries, ' + h.budgets.length + ' budgets, ' + h.goals.length + ' goals and ' + h.spendingPlans.length + ' plans.'; }
      name = Y.exportFileName('household', format, rec.data.household.identifier);
    } else {
      var p = Y.exportPersonalData();
      if (format === 'csv') { text = Y.personalEntriesCSV(); summary = 'Your entries across ' + p.households.length + ' households.'; }
      else { text = JSON.stringify(p, null, 2); summary = 'Your profile, preferences, memberships and entries across ' + p.households.length + ' households.'; }
      name = Y.exportFileName('personal', format, null);
    }
    Y.recordExport(scope, format, householdName);
    Y.state.exportReady = { text: text, name: name, mime: format === 'csv' ? 'text/csv' : 'application/json', summary: summary };
    return Y.route();
  };

  /* ---------- backup and restore ---------- */
  S.privacyBackup = function () {
    var ready = Y.state.backupReady, preview = Y.state.restorePreview;
    var decisions = '';
    if (preview) {
      var rows = preview.preview.map(function (p) {
        var state = !p.existing ? 'New on this device' : p.identical ? 'Already here, identical' : 'Already here, different';
        var choice = p.existing && !p.identical ? '<div class="checkbox"><input id="rs-keep-' + E(p.id) + '" name="rs-' + E(p.id) + '" type="radio" value="keep" checked><div><label for="rs-keep-' + E(p.id) + '">Keep what is here</label></div></div>' +
          '<div class="checkbox"><input id="rs-replace-' + E(p.id) + '" name="rs-' + E(p.id) + '" type="radio" value="replace"><div><label for="rs-replace-' + E(p.id) + '">Replace it with the backup</label><div class="small muted">Replaces this household’s records on this device. Nothing else is touched.</div></div></div>' : '';
        return '<section class="card mt10"><h3 class="h-card-title">' + E(p.name) + '</h3><p class="small muted">' + E(p.identifier || p.id) + ' · ' + E(p.currency) + ' · ' + E(p.transactions) + ' entries · ' + E(p.accounts) + ' accounts</p><p class="small">' + E(state) + '</p>' + choice + '</section>';
      }).join('');
      var warn = preview.warnings.map(function (w) { return '<div class="notice is-warning mt10"><p class="small">' + E(w) + '</p></div>'; }).join('');
      var errs = preview.errors.map(function (w) { return '<div class="notice is-warning mt10"><p class="small">' + E(w) + '</p></div>'; }).join('');
      decisions = '<section class="mt14" aria-labelledby="rs-title"><h2 class="h-card-title" id="rs-title">Restore preview</h2><p class="small muted">Nothing changes until you confirm. Entries are never merged or duplicated: a household is added, kept, or replaced as a whole.</p>' +
        errs + warn + '<form id="form-restore" novalidate>' + rows + '<div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Review restore</button><button class="btn btn-secondary" type="button" data-action="restore-cancel">Cancel</button></div></form></section>';
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/privacy-data">Privacy &amp; data</a> / Backup</p><h1 class="display">Backup and restore</h1>' +
      '<p>A backup file holds everything in this browser, for every household on it. Keep it somewhere safe.</p></div>' + sub('backup') + Y.demoLabel() +
      '<section class="card mt14" aria-labelledby="bk-make"><h2 class="h-card-title" id="bk-make">Make a backup</h2><p class="small muted">The file lists its date, version and households, so it can be checked before it is used. It isn’t encrypted, so store it as you would any personal document.</p>' +
        (ready ? '<p class="small">' + E(ready.summary) + '</p><div class="row-wrap mt10"><button class="btn btn-primary" type="button" data-action="backup-download">Download ' + E(ready.name) + '</button></div>' :
          '<div class="row-wrap mt10"><button class="btn btn-primary" type="button" data-action="backup-create">Create backup file</button></div>') + '</section>' +
      '<section class="card mt14" aria-labelledby="bk-restore"><h2 class="h-card-title" id="bk-restore">Restore from a file</h2><p class="small muted">Choose a YUMNAN backup file. It is checked first, and you see exactly what would change.</p>' +
        '<div class="field"><label for="backup-file">Backup file</label><input class="input file-input" id="backup-file" type="file" accept="application/json,.json" data-backup-input><span class="hint">Only backups made by YUMNAN are accepted.</span></div>' +
        '<p id="backup-msg" class="small error-text" aria-live="polite"></p></section>' + decisions +
      limits();
  };
  Y.readBackupFile = function (file) {
    var msg = document.getElementById('backup-msg');
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { if (msg) msg.textContent = 'That file is too large to be a YUMNAN backup.'; return; }
    var reader = new FileReader();
    reader.onload = function () {
      var obj = null;
      try { obj = JSON.parse(String(reader.result)); } catch (e) { obj = null; }
      var check = Y.validateBackup(obj);
      if (!obj || !check.ok) {
        Y.state.restorePreview = null;
        Y.state.restoreFile = null;
        if (msg) msg.textContent = (check.errors.join(' ') || 'This file couldn’t be read as a YUMNAN backup.');
        return;
      }
      Y.state.restoreFile = obj;
      Y.state.restorePreview = check;
      Y.route();
    };
    reader.onerror = function () { if (msg) msg.textContent = 'This file couldn’t be read. Try the file again.'; };
    reader.readAsText(file);
  };
  Y.submitRestore = function (form, message) {
    var decisions = {};
    Y.state.restorePreview.preview.forEach(function (p) {
      var el = form.querySelector('input[name="rs-' + p.id + '"]:checked');
      decisions[p.id] = el ? el.value : 'keep';
    });
    Y.state.restoreDecisions = decisions;
    var summary = Y.state.restorePreview.preview.map(function (p) {
      return p.name + ': ' + (!p.existing ? 'added' : decisions[p.id] === 'replace' ? 'replaced' : 'kept');
    });
    Y.state.sheet = { kind: 'confirm', title: 'Restore from this backup?', text: summary.join('. ') + '. Nothing else on this device is changed, and no entry is duplicated.', action: 'restore-apply-do', id: '', label: 'Restore' };
    return Y.route();
  };

  /* ---------- deletion ---------- */
  function deletionBlock(kind, title, desc, action, label) {
    var s = Y.deletionSummary(kind);
    return '<section class="card mt14" aria-labelledby="del-' + kind + '"><h2 class="h-card-title" id="del-' + kind + '">' + E(title) + '</h2><p class="small muted">' + E(desc) + '</p>' +
      '<div class="grid-2"><div><h3 class="eyebrow">Removed</h3><ul class="small stack">' + s.removes.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div><h3 class="eyebrow">Kept</h3><ul class="small stack">' + s.keeps.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></div></div>' +
      '<div class="row-wrap mt10">' + action + '</div>' + (label || '') + '</section>';
  }
  S.privacyDelete = function () {
    var me = Y.me(), isOwner = Y.isOwner();
    var reqs = Y.state.data.deletionRequests.map(function (r) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">Household data deletion requested</div><div class="small muted">' + E(dl(r.requestedAt)) + ' · ' + (r.status === 'requested' ? 'Recorded only. Not carried out in this demonstration.' : 'Cancelled') + '</div></div>' +
        (r.status === 'requested' ? '<button class="btn btn-secondary btn-small" type="button" data-action="deletion-cancel" data-id="' + E(r.id) + '">Cancel request</button>' : '') + '</li>';
    }).join('');
    var householdAction = isOwner ?
      '<button class="btn btn-secondary btn-small" type="button" data-action="household-delete-confirm">Request deletion of this household’s data</button>' :
      '<p class="small muted">Only the Owner can request deletion of household records. Members can remove their own personal preferences.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/privacy-data">Privacy &amp; data</a> / Deletion</p><h1 class="display">Deletion</h1>' +
      '<p>Deletion is always explicit. Financial history is kept, and posted entries are reversed rather than erased.</p></div>' + sub('delete') + Y.demoLabel() +
      deletionBlock('personal', 'Your personal preferences', 'Your theme and Daily Hello choices. Your entries and membership stay as they are.', '<button class="btn btn-secondary btn-small" type="button" data-action="delete-personal-confirm">Remove my preferences</button>') +
      '<section class="card mt14" aria-labelledby="del-household"><h2 class="h-card-title" id="del-household">This household’s records</h2>' +
        '<p class="small muted">Household financial records are kept while financial and legal obligations apply. Nothing here is deleted by a single tap.</p>' + householdAction +
        (reqs ? '<ul class="list mt10">' + reqs + '</ul>' : '') + '</section>' +
      deletionBlock('account', 'Everything in this browser', 'Removes all of YUMNAN’s data from this device, for every household on it. Make a backup first if you may need it.', '<button class="btn btn-secondary btn-small" type="button" data-action="delete-device-confirm">Remove all YUMNAN data from this browser</button>') +
      notice('Nothing you delete here reaches another device or a server, because none is involved in this demonstration. ' + me.name + ' is the account holder for this browser.');
  };

  /* ---------- retention ---------- */
  S.privacyRetention = function () {
    var p = Y.state.data.dataPrefs;
    function radios(name, value, options) {
      return options.map(function (o) {
        return '<div class="checkbox"><input id="' + name + '-' + o[0] + '" name="' + name + '" type="radio" value="' + o[0] + '"' + (value === o[0] ? ' checked' : '') + '><div><label for="' + name + '-' + o[0] + '">' + E(o[1]) + '</label><div class="small muted">' + E(o[2]) + '</div></div></div>';
      }).join('');
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/privacy-data">Privacy &amp; data</a> / Retention</p><h1 class="display">Retention choices</h1>' +
      '<p>How your history is shown. These choices never delete financial records.</p></div>' + sub('retention') + Y.demoLabel() +
      '<form id="form-retention" novalidate><section class="card mt14"><h2 class="h-card-title">Your activity</h2>' +
        radios('personalActivity', p.personalActivity, [['keep', 'Keep it in view', 'Your activity stays in your lists.'], ['archive', 'Move it out of view', 'Hidden from your lists. Nothing is deleted, and it can be shown again.']]) + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Moments and Circle, if you leave</h2>' +
        radios('momentsOnLeave', p.momentsOnLeave, [['keep', 'Keep them with the household', 'Your posts stay where they were shared.'], ['hide-on-leave', 'Hide them from the feed', 'They stop showing in Circle, and stay on record for the household.']]) + '</section>' +
      '<div id="form-message" aria-live="polite" class="mt10"></div><div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Save choices</button></div></form>' +
      '<section class="card mt14" aria-labelledby="ret-states"><h2 class="h-card-title" id="ret-states">What the words mean</h2><dl class="facts"><dt>Active</dt><dd>In use, and shown in your lists.</dd>' +
        '<dt>Archived</dt><dd>Kept, but hidden from your lists. You can bring it back.</dd><dt>Pending deletion</dt><dd>A request has been recorded. It is not carried out here.</dd>' +
        '<dt>Retained financial record</dt><dd>Kept while financial and legal obligations apply. YUMNAN doesn’t guess at periods for these.</dd></dl></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Export history</h2><p class="small muted">' + E(p.exports.length) + ' exports recorded. The record notes what was exported and when, never the file.</p>' +
        '<div class="row-wrap mt10"><button class="btn btn-secondary btn-small" type="button" data-action="export-history-clear">Clear the export record</button></div></section>';
  };
  Y.submitRetention = function (form, message) {
    var r = Y.setRetention({ personalActivity: (form.querySelector('input[name="personalActivity"]:checked') || {}).value, momentsOnLeave: (form.querySelector('input[name="momentsOnLeave"]:checked') || {}).value });
    if (r.error) return message(form, 'error', r.error);
    Y.flash('Retention choices saved on this device.');
    return Y.route();
  };

  /* ---------- household closure: the Owner’s workflow, with states and consequences ---------- */
  S.householdClose = function () {
    if (!Y.isOwner()) return Y.unavailable('Only the Owner can close the household', 'Ask the Owner if you need this household closed.');
    var status = Y.closureStatus(), blockers = Y.closureBlockers().filter(function (b) { return b.indexOf('Only the Owner') < 0; });
    var members = Y.activeMembers().map(function (m) { return '<li>' + E(m.name) + ' · ' + E(m.role) + '</li>'; }).join('');
    var state = status === 'closed' ? 'Closed' : status === 'pending' ? 'Closure pending' : 'Active';
    var actions = '';
    if (status === 'active') actions = blockers.length ? '<div class="notice is-warning mt10"><p class="small">' + E(blockers[0]) + '</p></div>' :
      '<button class="btn btn-secondary" type="button" data-action="closure-request-confirm">Start closing this household</button>';
    if (status === 'pending') actions = '<button class="btn btn-primary" type="button" data-action="closure-complete-confirm">Close the household</button><button class="btn btn-secondary btn-small" type="button" data-action="closure-cancel-confirm">Keep it open</button>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Close</p><h1 class="display">Close this household</h1><p>Its records stay on record, read-only. Nothing is deleted by closing.</p></div>' +
      Y.demoLabel() + '<section class="card mt14"><dl class="facts"><dt>Household</dt><dd>' + E(Y.state.data.household.name) + ' · ' + E(Y.state.data.household.identifier) + '</dd><dt>State</dt><dd>' + E(state) + '</dd></dl></section>' +
      '<section class="card mt14" aria-labelledby="cl-mem"><h2 class="h-card-title" id="cl-mem">Who is in it</h2><ul class="stack small">' + members + '</ul></section>' +
      '<section class="card mt14" aria-labelledby="cl-what"><h2 class="h-card-title" id="cl-what">What closing means</h2><ul class="stack small">' +
        '<li>New entries, budgets, goals, plans and invitations can’t be added or changed.</li>' +
        '<li>Every transaction, balance, transfer and history stays exactly as recorded.</li>' +
        '<li>Open Spending Plans and budgets stop accepting new spending. Their records remain.</li>' +
        '<li>Moments and Circle posts stay on record, and aren’t shown as new activity.</li>' +
        '<li>Other households you belong to are not affected.</li></ul></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Before you close</h2><p class="small muted">Export a copy first. You can do that at any time.</p><div class="row-wrap mt10"><a class="btn btn-secondary btn-small" href="#/privacy-data/export">Export this household</a></div></section>' +
      '<div class="mt14">' + actions + '</div>' + notice('This closes the household in this browser only. Nothing is sent to a server or to the other members’ devices.');
  };

  /* ---------- departure: the explanation before a person decides ---------- */
  var leavePage = S.householdLeave;
  S.householdLeave = function () {
    var html = leavePage();
    if (!Y.canLeave(Y.me()).ok) return html;
    var rec = Y.activeRecord(), s = Y.departureSummary(rec);
    var extra = '<section class="card mt14" aria-labelledby="lv-data"><h2 class="h-card-title" id="lv-data">What stays with you, and with the household</h2><ul class="stack small">' +
      '<li>Your ' + E(s.entries) + ' entries stay with ' + E(s.household) + ', with their history. They are not deleted.</li>' +
      (s.plansEnding ? '<li>Your active Spending Plan is completed and kept on record.</li>' : '') +
      '<li>Your Moments and Circle posts: ' + (Y.state.data.dataPrefs.momentsOnLeave === 'hide-on-leave' ? 'your choice to hide them is saved, but this demonstration does not yet hide them when you leave. They remain visible.' : 'they stay with the household, where you shared them.') + '</li>' +
      '<li>Your personal details and preferences stay with your browser.</li>' +
      (s.otherHouseholds.length ? '<li>Your membership of ' + E(s.otherHouseholds.join(', ')) + ' is not affected.</li>' : '') + '</ul>' +
      '<div class="row-wrap mt10"><a class="btn btn-secondary btn-small" href="#/privacy-data/export">Export first</a></div></section>';
    return html + extra;
  };

  /* ---------- Settings and More lead to the Centre ---------- */
  var settingsPage = S.settings;
  S.settings = function () {
    return settingsPage() + '<section class="card mt14"><a href="#/privacy-data" class="list-item">' + Y.ICON.you + '<div class="list-main"><div class="list-title">Privacy &amp; data</div><div class="list-sub">What belongs to you, export, backup, deletion and retention</div></div></a></section>';
  };
  var morePage = S.more;
  S.more = function () {
    return morePage() + '<section class="card mt14"><a href="#/privacy-data" class="list-item">' + Y.ICON.you + '<div class="list-main"><div class="list-title">Privacy &amp; data</div><div class="list-sub">Export, backup, deletion and retention</div></div></a></section>';
  };
  // The Owner’s closure entry point on the household overview.
  Y.closureCardHtml = function () {
    if (!Y.isOwner()) return '';
    var status = Y.closureStatus();
    var note = status === 'closed' ? 'This household is closed. Its records are kept, read-only.' : status === 'pending' ? 'Closure is pending. Finish it or keep the household open.' : 'Close the household when you no longer need it open. Nothing is deleted.';
    return '<section class="card mt22" aria-labelledby="cl-home"><div class="card-head"><h2 class="h-card-title" id="cl-home">Closing the household</h2><a href="#/household/close">Open</a></div><p class="small muted">' + Y.esc(note) + '</p></section>';
  };

})();
