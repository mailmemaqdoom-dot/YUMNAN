/* YUMNAN screens for Moments, Circle moderation history, the Daily Hello editor and notification preferences (Phase 15).
   Rules are in engagement.js and daily.js. Frontend demonstration only. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  var ACTION_LABEL = { reported: 'Reported', restored: 'Restored', removed: 'Removed', shown: 'Shown anyway' };
  Y.moderationHistoryHtml = function () {
    var log = Y.state.data.circle.modLog || [];
    if (!log.length) return '<p class="small muted">Reports and moderation decisions appear here, with the reason and who decided.</p>';
    return '<ul class="list">' + log.slice(0, 12).map(function (m) {
      var who = Y.find(Y.state.data.members, m.by);
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(ACTION_LABEL[m.action] || m.action) + '</div>' +
        '<div class="small muted">' + E(who ? who.name : 'Someone') + ' · ' + E(Y.dateLabel(m.at)) + (m.reason ? ' · ' + E(m.reason) : '') + '</div></div></li>';
    }).join('') + '</ul>';
  };

  /* ---------- Daily Hello sharing: an explicit, confirmed step ---------- */
  Y.dailyShareSheet = function (id) {
    var it = Y.dailyItem(id);
    if (!it) return '';
    return '<h2 class="sheet-title" id="sheet-title">Share this to Circle?</h2>' +
      '<p class="small muted">This posts the headline and message to your Circle, visible to your connections. Nothing from your money records is included.</p>' +
      '<blockquote class="invite-msg">' + E(it.headline) + '</blockquote>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="daily-share-do" data-id="' + E(id) + '">Share to Circle</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Not now</button></div>';
  };

  /* ---------- the Daily Hello editor (internal, Owner-only in this demonstration) ---------- */
  var GROUP_LABEL = { draft: 'Draft', pending: 'Pending review', approved: 'Approved', scheduled: 'Scheduled', published: 'Published', archived: 'Archived' };
  var NEXT = {
    draft: [['pending', 'Send for review']],
    pending: [['approved', 'Approve'], ['draft', 'Send back to draft']],
    approved: [['published', 'Publish now'], ['draft', 'Send back to draft']],
    scheduled: [['published', 'Publish now'], ['archived', 'Archive']],
    published: [['archived', 'Archive']],
    archived: [['published', 'Publish again']]
  };
  S.dailyEditor = function () {
    if (!Y.isOwner()) return Y.unavailable('The Daily Hello editor is internal', 'Content is prepared by YUMNAN’s editorial team, not by households.');
    var lib = Y.DAILY_LIBRARY;
    var groups = Y.DAILY_STATES.map(function (st) {
      var items = lib.filter(function (it) { return it.status === st; });
      return '<section class="mt18" aria-labelledby="ed-' + st + '"><h2 class="h-card-title" id="ed-' + st + '">' + E(GROUP_LABEL[st]) + ' <span class="muted small">' + items.length + '</span></h2>' +
        (items.length ? '<div class="stack mt10">' + items.map(function (it) {
          var win = it.from && it.from > '2000-01-01' ? ' · from ' + E(Y.dateLabel(it.from)) : '';
          var moves = (NEXT[st] || []).map(function (m) {
            return '<button class="btn btn-secondary btn-small" type="button" data-action="ed-move" data-id="' + E(it.id) + '" data-to="' + m[0] + '">' + E(m[1]) + '</button>';
          }).join('');
          return '<article class="card"><div class="list-title">' + E(it.headline) + '</div><p class="small muted">' + E(Y.dailyCategory(it.cat).label) + win + ' · ' + E(it.id) + '</p>' +
            '<p class="small">' + E(it.message) + '</p><div class="row-wrap">' + moves + '</div></article>';
        }).join('') + '</div>' : '<p class="small muted mt10">Nothing here.</p>') + '</section>';
    }).join('');
    var approved = lib.filter(function (it) { return it.status === 'approved'; });
    var schedule = approved.length ? '<section class="card mt18" aria-labelledby="ed-sched"><h2 class="h-card-title" id="ed-sched">Schedule an approved entry</h2>' +
      '<form id="form-ed-schedule" novalidate><div class="field"><label for="ed-pick">Entry</label><select class="input" id="ed-pick" name="entry">' +
      approved.map(function (it) { return '<option value="' + E(it.id) + '">' + E(it.headline) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="ed-day">Start on</label><input class="input" id="ed-day" name="from" type="date" min="' + E(Y.isoToday()) + '" value="' + E(Y.addDays(Y.isoToday(), 7)) + '"></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Schedule</button></form></section>' : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/settings">You</a> / Editor</p><h1 class="display">Daily Hello editor</h1>' +
      '<p>Entries move through review before they reach anyone’s Daily Hello.</p></div>' + Y.demoLabel() +
      '<div class="notice mt14"><p class="small">This is an internal tool for YUMNAN’s own content. In this demonstration one person does every step, so no independent review actually takes place. A real team needs a second reviewer and a server to publish.</p></div>' +
      '<section class="card mt14" aria-labelledby="ed-new"><h2 class="h-card-title" id="ed-new">New draft</h2><form id="form-ed-new" novalidate>' +
      '<div class="field"><label for="ed-cat">Category</label><select class="input" id="ed-cat" name="cat">' + Y.DAILY_CATEGORIES.map(function (c) { return '<option value="' + c.key + '">' + E(c.label) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="ed-head">Headline</label><input class="input" id="ed-head" name="headline" type="text" maxlength="90"></div>' +
      '<div class="field"><label for="ed-msg">Main message</label><textarea class="input textarea" id="ed-msg" name="message" rows="3" maxlength="300"></textarea></div>' +
      '<div class="field"><label for="ed-sup">Supporting thought (optional)</label><input class="input" id="ed-sup" name="support" type="text" maxlength="200"></div>' +
      '<div class="field"><label for="ed-tip">Something to try (optional)</label><input class="input" id="ed-tip" name="tip" type="text" maxlength="200"></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Save draft</button></form></section>' +
      schedule + groups;
  };
  Y.submitEditorNew = function (form, message) {
    var v = { cat: form.querySelector('#ed-cat').value, headline: form.querySelector('#ed-head').value, message: form.querySelector('#ed-msg').value,
      support: form.querySelector('#ed-sup').value, tip: form.querySelector('#ed-tip').value };
    var r = Y.dailyAddCandidate(v);
    if (r.error) return message(form, 'error', r.error);
    Y.flash('Draft saved. It isn’t in anyone’s Daily Hello until it is approved and published.');
    return Y.route();
  };
  Y.submitEditorSchedule = function (form, message) {
    var id = form.querySelector('#ed-pick').value, day = form.querySelector('#ed-day').value;
    var r = Y.dailyEditTransition(id, 'scheduled', { from: day });
    if (r.error) return message(form, 'error', r.error);
    Y.flash('Scheduled. It joins the rotation from ' + Y.dateLabel(day) + '. Days before that are unchanged.');
    return Y.route();
  };

  /* ---------- notification preferences: choices only, no delivery is claimed ---------- */
  S.notifications = function () {
    var p = Y.engagePrefs();
    function check(name, label, desc, on) {
      return '<div class="checkbox"><input id="ng-' + name + '" name="' + name + '" type="checkbox"' + (on ? ' checked' : '') + '><div><label for="ng-' + name + '">' + E(label) + '</label><div class="small muted">' + E(desc) + '</div></div></div>';
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/settings">You</a> / Notifications</p><h1 class="display">Notification choices</h1>' +
      '<p>What you would like to hear about. Quiet by default, and never a reason to open the app.</p></div>' + Y.demoLabel() +
      '<div class="notice mt14"><p class="small"><strong>Nothing is sent yet.</strong> This demonstration has no email or push delivery, so these choices are saved on this device only. They will apply once a delivery service exists.</p></div>' +
      '<form id="form-engage" novalidate><section class="card mt14"><h2 class="h-card-title">What you’d like to know about</h2><div class="stack">' +
      check('dailyHello', 'Daily Hello', 'A short, calm message each morning, if you want one.', p.dailyHello) +
      check('moments', 'Household Moments', 'When someone shares a Moment with the household.', p.moments) +
      check('circle', 'Circle activity', 'New posts and replies from your connections.', p.circle) +
      check('recognition', 'Recognition', 'When someone thanks you or the household.', p.recognition) +
      '</div></section><section class="card mt14"><h2 class="h-card-title">Summary</h2>' +
      '<div class="radio-stack"><div class="checkbox"><input id="dg-off" name="digest" type="radio" value="off"' + (p.digest !== 'weekly' ? ' checked' : '') + '><div><label for="dg-off">No summary</label><div class="small muted">Nothing extra arrives.</div></div></div>' +
      '<div class="checkbox"><input id="dg-weekly" name="digest" type="radio" value="weekly"' + (p.digest === 'weekly' ? ' checked' : '') + '><div><label for="dg-weekly">A weekly summary by email, when available</label><div class="small muted">A calm recap of the household’s week. Email is not available in this demonstration.</div></div></div></div></section>' +
      '<div id="form-message" aria-live="polite" class="mt10"></div><div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Save choices</button></div></form>';
  };
  Y.submitEngage = function (form, message) {
    var r = Y.setEngagePrefs({
      dailyHello: !!form.querySelector('#ng-dailyHello').checked, moments: !!form.querySelector('#ng-moments').checked,
      circle: !!form.querySelector('#ng-circle').checked, recognition: !!form.querySelector('#ng-recognition').checked,
      digest: (form.querySelector('input[name="digest"]:checked') || {}).value
    });
    if (r.error) return message(form, 'error', r.error);
    Y.flash('Choices saved on this device. Nothing has been sent.');
    return Y.route();
  };
})();
