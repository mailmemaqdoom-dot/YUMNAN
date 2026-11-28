/* YUMNAN Daily Hello screens (Phase 9). Lives inside Circle and is recognisably official, never a member post.
   Shows only general, educational content. Never shows balances, amounts or private activity. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;
  var ISO = /^\d{4}-\d{2}-\d{2}$/;

  function validDay(v) {
    if (!v || !ISO.test(v)) return null;
    var today = Y.dayKey();
    if (v > today || Y.dayNumber(today) - Y.dayNumber(v) > 365) return null;
    return v;
  }
  function ctaAllowed(cta) {
    return !cta.perms || cta.perms.some(function (p) { return Y.can(p); });
  }

  /* Original, abstract illustrations. Colours come from the stylesheet, so they follow Light, Dark and System. */
  var ART = {
    morning: '<rect class="da-bg" width="320" height="120"/><circle class="da-sun" cx="236" cy="62" r="34"/><path class="da-hill" d="M0 88C60 60 120 74 170 86S280 96 320 78V120H0Z"/><path class="da-line" d="M0 104C70 96 140 110 220 102S300 98 320 104"/>',
    thought: '<rect class="da-bg" width="320" height="120"/><circle class="da-sun" cx="160" cy="60" r="30"/><circle class="da-bg" cx="172" cy="50" r="26"/><circle class="da-hill" cx="92" cy="34" r="3"/><circle class="da-hill" cx="236" cy="28" r="2.5"/><circle class="da-hill" cx="252" cy="84" r="2"/><path class="da-hill" d="M0 100C80 88 160 104 240 96S300 92 320 98V120H0Z"/>',
    money: '<rect class="da-bg" width="320" height="120"/><ellipse class="da-sun" cx="160" cy="80" rx="58" ry="14"/><rect class="da-hill" x="102" y="64" width="116" height="16"/><ellipse class="da-sun" cx="160" cy="64" rx="58" ry="14"/><rect class="da-hill" x="122" y="42" width="76" height="12"/><ellipse class="da-sun" cx="160" cy="42" rx="38" ry="9"/>',
    budget: '<rect class="da-bg" width="320" height="120"/><rect class="da-hill" x="92" y="72" width="30" height="30"/><rect class="da-sun" x="134" y="52" width="30" height="50"/><rect class="da-hill" x="176" y="38" width="30" height="64"/><rect class="da-sun" x="218" y="60" width="30" height="42"/><path class="da-line" d="M80 30H250"/>',
    savings: '<rect class="da-bg" width="320" height="120"/><path class="da-hill" d="M136 22h48v12q22 8 22 34v26q0 14-14 14h-64q-14 0-14-14V68q0-26 22-34z"/><path class="da-sun" d="M140 70h40v30q0 8-8 8h-24q-8 0-8-8z"/><path class="da-line" d="M120 104H200"/>',
    moments: '<rect class="da-bg" width="320" height="120"/><circle class="da-sun" cx="128" cy="60" r="20"/><circle class="da-hill" cx="160" cy="50" r="24"/><circle class="da-sun" cx="192" cy="62" r="18"/><path class="da-line" d="M90 100H230"/>',
    steps: '<rect class="da-bg" width="320" height="120"/><ellipse class="da-hill" cx="110" cy="86" rx="26" ry="10"/><ellipse class="da-sun" cx="160" cy="70" rx="22" ry="8"/><ellipse class="da-hill" cx="208" cy="54" rx="18" ry="7"/><path class="da-line" d="M70 104H250"/>'
  };
  function art(cat) {
    return '<svg viewBox="0 0 320 120" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden="true">' + (ART[cat] || ART.morning) + '</svg>';
  }

  function tools(it, key) {
    var reactions = Y.DAILY_REACTIONS.map(function (r) {
      return '<button class="reaction" type="button" data-action="daily-react" data-id="' + E(it.id) + '" data-key="' + r.key + '" aria-pressed="' + Y.dailyReacted(it.id, r.key) + '">' + E(r.label) + '</button>';
    }).join('');
    return '<div class="daily-tools"><div class="reactions" role="group" aria-label="React to this Daily Hello">' + reactions + '</div>' +
      '<div class="row-wrap"><button class="btn btn-secondary btn-small" type="button" data-action="daily-save" data-id="' + E(it.id) + '" aria-pressed="' + Y.dailySaved(it.id) + '">Save for later</button>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="daily-share-circle" data-id="' + E(it.id) + '">Share to Circle</button></div></div>';
  }

  /* One Daily Hello. Compact in the Circle feed; full on its own page. */
  Y.dailyCard = function (it, key, opts) {
    opts = opts || {};
    if (!it) return '<section class="card daily-card"><p class="small muted">No Daily Hello is scheduled for this day. Check back tomorrow.</p></section>';
    var cat = Y.dailyCategory(it.cat);
    return '<article class="card daily-card" data-cat="' + cat.key + '" aria-labelledby="dt-' + E(it.id) + '">' +
      '<header class="daily-head"><span class="official-mark" aria-hidden="true">Y</span>' +
      '<div class="list-main"><div class="post-author">YUMNAN</div><div class="small muted"><span class="official-tag">Official Daily Hello</span>' + (key ? ' · ' + E(Y.dayShort(key)) : '') + '</div></div>' +
      '<span class="chip chip-neutral">' + E(cat.label) + '</span></header>' +
      '<div class="daily-art" data-cat="' + cat.key + '">' + art(it.visual) + '</div>' +
      '<h2 class="daily-title" id="dt-' + E(it.id) + '">' + E(it.headline) + '</h2>' +
      '<p class="daily-msg">' + E(it.message) + '</p>' +
      '<p class="daily-support">' + E(it.support) + '</p>' +
      (!opts.compact && it.tip ? '<div class="daily-tip"><p class="eyebrow">Something to try</p><p>' + E(it.tip) + '</p></div>' : '') +
      (!opts.compact && it.cta && ctaAllowed(it.cta) ? '<p class="mt10"><a class="btn btn-secondary btn-small" href="' + E(it.cta.href) + '">' + E(it.cta.label) + '</a></p>' : '') +
      (opts.compact ? '<p class="small mt10"><a href="#/circle/daily">Open today’s Daily Hello</a></p>' : '') +
      tools(it, key) + '</article>';
  };

  /* Circle feed: one official card at the top, never more, so household conversation stays first. */
  Y.dailyFeedCard = function () {
    var p = Y.dailyPrefs();
    if (!p.show || !p.feed) return '';
    var key = Y.dayKey();
    return '<section aria-label="From YUMNAN">' + Y.dailyCard(Y.dailyAt(key), key, { compact: true }) + '</section>';
  };
  Y.dailyFeedArchive = function (count) {
    var today = Y.dayKey(), out = [];
    for (var k = 0; k < count; k++) {
      var key = Y.dayKeyAdd(today, -k), it = Y.dailyAt(key);
      if (!it) continue;
      out.push('<li class="list-item"><div class="list-main"><div class="list-title"><a href="#/circle/daily?d=' + key + '">' + E(it.headline) + '</a></div>' +
        '<div class="list-sub">' + E(Y.dayLabel(key)) + ' · ' + E(Y.dailyCategory(it.cat).label) + '</div></div></li>');
    }
    return '<ul class="list" aria-label="Recent Daily Hellos">' + out.join('') + '</ul>';
  };

  /* Home: a quiet teaser. It shows once per day as a card, never as a banner or a notification. */
  Y.dailyTeaser = function () {
    if (!Y.dailyPrefs().show) return '';
    var key = Y.dayKey(), it = Y.dailyAt(key);
    if (!it) return '';
    return '<section class="card daily-teaser mt14" aria-labelledby="dtz-title"><div class="daily-teaser-row"><span class="official-mark" aria-hidden="true">Y</span>' +
      '<div class="list-main"><p class="eyebrow">Your Daily Hello</p><h2 class="h-card-title" id="dtz-title">' + E(it.headline) + '</h2></div></div>' +
      '<p class="small muted">' + E(Y.dailyCategory(it.cat).label) + '</p>' +
      '<a class="btn btn-secondary btn-small mt8" href="#/circle/daily">Read today’s</a></section>';
  };

  function sub(active) {
    var links = [['today', '#/circle/daily', 'Today'], ['archive', '#/circle/daily/archive', 'Previous'], ['saved', '#/circle/daily/saved', 'Saved'], ['settings', '#/circle/daily/settings', 'Settings']];
    return '<nav class="daily-sub" aria-label="Daily Hello sections">' + links.map(function (l) {
      return '<a class="btn btn-small ' + (l[0] === active ? 'btn-primary' : 'btn-secondary') + '" href="' + l[1] + '"' + (l[0] === active ? ' aria-current="page"' : '') + '>' + l[2] + '</a>';
    }).join('') + '</nav>';
  }

  /* ---------- the Daily Hello page (today, or a previous day from the archive) ---------- */
  S.dailyToday = function (params) {
    var today = Y.dayKey(), key = validDay(params && params.d) || today, isToday = key === today;
    var it = Y.dailyAt(key), first = Y.me().name.split(' ')[0];
    var head = '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / Daily Hello</p>' +
      '<h1 class="display">' + E(isToday ? Y.greetingFor(first) + '.' : 'A previous Daily Hello') + '</h1>' +
      '<p>' + E(Y.dayLabel(key)) + (isToday ? '' : ' · from your archive') + '</p></div>';
    var off = !Y.dailyPrefs().show ? '<div class="notice mt14"><p class="small">Daily Hello is turned off on this device. Turn it on in Daily Hello settings.</p></div>' : '';
    var note = Y.dailyNote(key);
    var reflection = isToday
      ? '<section class="card mt14" aria-labelledby="refl-title"><h2 class="h-card-title" id="refl-title">A small reflection (optional)</h2><p class="small mb10">' + E(Y.dailyPrompt(key)) + '</p>' +
        '<form id="form-daily-note" data-day="' + key + '" novalidate><div class="field"><label class="sr" for="dn-text">Your reflection</label><textarea class="input textarea" id="dn-text" name="note" rows="3" maxlength="280">' + E(note) + '</textarea><span class="hint">Kept on this device, for this demonstration. Never shared, and never needed.</span></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Save reflection</button></form></section>'
      : (note ? '<section class="card mt14" aria-labelledby="refl-title"><h2 class="h-card-title" id="refl-title">Your reflection from that day</h2><p>' + E(note) + '</p></section>' : '');
    return head + sub('today') + off + Y.dailyCard(it, key) + reflection +
      '<p class="small muted mt18">Each day’s message is chosen on this device from YUMNAN’s own library. Nothing is sent by a server, and nothing is scheduled.</p>';
  };

  /* ---------- previous Daily Hellos, most recent first ---------- */
  S.dailyArchive = function () {
    var today = Y.dayKey(), rows = [];
    for (var k = 0; k < 30; k++) {
      var key = Y.dayKeyAdd(today, -k), it = Y.dailyAt(key);
      if (!it) continue;
      rows.push('<li class="list-item"><div class="list-main"><div class="list-title"><a href="#/circle/daily?d=' + key + '">' + E(it.headline) + '</a></div>' +
        '<div class="list-sub">' + E(Y.dayLabel(key)) + ' · ' + E(Y.dailyCategory(it.cat).label) + (Y.dailySaved(it.id) ? ' · saved' : '') + '</div></div></li>');
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / Daily Hello</p><h1 class="display">Previous Daily Hellos</h1>' +
      '<p>The last thirty days. Come back whenever you like. There is nothing to catch up on.</p></div>' + sub('archive') +
      '<ul class="list mt14" aria-label="Previous Daily Hellos">' + rows.join('') + '</ul>';
  };

  /* ---------- saved for later ---------- */
  S.dailySaved = function () {
    var ids = Y.state.data.daily.saved.map(Y.dailyItem).filter(Boolean);
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / Daily Hello</p><h1 class="display">Saved for later</h1>' +
      '<p>Messages you chose to keep. Only you can see this list.</p></div>' + sub('saved') +
      '<div class="stack mt14">' + (ids.map(function (it) { return Y.dailyCard(it, null, { compact: true }); }).join('') ||
        Y.empty('Nothing saved yet', 'Save a Daily Hello to come back to it later.')) + '</div>';
  };

  /* ---------- preferences: what the household sees, and what a future service could deliver ---------- */
  function timeOptions(selected) {
    var out = [];
    for (var h = 6; h <= 10; h++) for (var m = 0; m < 60; m += 30) {
      var v = (h < 10 ? '0' : '') + h + ':' + (m ? '30' : '00');
      if (h === 10 && m) break;
      out.push('<option value="' + v + '"' + (v === selected ? ' selected' : '') + '>' + v + '</option>');
    }
    return out.join('');
  }
  S.dailySettings = function () {
    var p = Y.dailyPrefs(), n = p.notify;
    var cats = Y.DAILY_CATEGORIES.map(function (c) {
      var on = p.categories.indexOf(c.key) >= 0;
      return '<div class="checkbox"><input id="dp-cat-' + c.key + '" type="checkbox" name="cat" value="' + c.key + '"' + (on ? ' checked' : '') + '><div><label for="dp-cat-' + c.key + '">' + E(c.label) + '</label></div></div>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / Daily Hello</p><h1 class="display">Daily Hello settings</h1>' +
      '<p>Choose how often YUMNAN’s Daily Hello appears, and what kinds of messages you would like. Nothing here is required.</p></div>' + sub('settings') + '<p class="small mt10"><a href="#/notifications">Notification choices</a>' + (Y.isOwner() ? ' · <a href="#/daily-editor">Daily Hello editor (internal)</a>' : '') + '</p>' +
      '<section class="card mt14"><form id="form-daily-prefs" novalidate>' +
      '<h2 class="h-card-title">Showing Daily Hello</h2>' +
      '<div class="checkbox"><input id="dp-show" type="checkbox"' + (p.show ? ' checked' : '') + '><div><label for="dp-show">Show Daily Hello</label><div class="small muted">A calm card on Home and in Circle. You can always skip it.</div></div></div>' +
      '<div class="checkbox"><input id="dp-feed" type="checkbox"' + (p.feed ? ' checked' : '') + '><div><label for="dp-feed">Show it in the Circle feed</label><div class="small muted">Only one official card appears at the top of the feed.</div></div></div>' +
      '<fieldset class="field fieldset mt14"><legend>Kinds of messages</legend><p class="small muted mb10">At least one must stay on.</p><div class="stack">' + cats + '</div></fieldset>' +
      '<div class="field"><label for="dp-language">Language</label><select class="input" id="dp-language" name="language" disabled><option>English</option></select><span class="hint">More languages will arrive when translations are ready.</span></div>' +
      '<h2 class="h-card-title mt18">Notifications</h2>' +
      '<div class="notice"><p class="small">These are preferences only. This demonstration cannot schedule or deliver notifications, and it does not ask your browser for permission. Nothing will be sent to you yet.</p></div>' +
      '<div class="checkbox mt10"><input id="dp-notify" type="checkbox"' + (n.on ? ' checked' : '') + '><div><label for="dp-notify">Remember a morning reminder preference</label><div class="small muted">Saved on this device for a future version.</div></div></div>' +
      '<div class="grid-2 mt10"><div class="field"><label for="dp-time">Preferred time</label><select class="input" id="dp-time" name="time">' + timeOptions(n.time) + '</select></div></div>' +
      '<div class="grid-2"><div class="field"><label for="dp-quiet-from">Quiet hours from</label><input class="input" id="dp-quiet-from" name="quietFrom" type="time" value="' + E(n.quietFrom) + '"></div>' +
      '<div class="field"><label for="dp-quiet-to">Quiet hours until</label><input class="input" id="dp-quiet-to" name="quietTo" type="time" value="' + E(n.quietTo) + '"></div></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small mt12" type="submit">Save choices</button></form></section>';
  };
})();
