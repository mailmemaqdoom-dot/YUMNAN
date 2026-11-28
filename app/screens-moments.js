/* YUMNAN Moments screens (Phase 5): recognition home, points, badges and household recognition.
   Recognition only. Nothing here changes financial records, and no amounts appear in shared recognition. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  var CAT_GLYPH = { consistency: '✦', budget: '◔', savings: '◎', household: '⌂', milestones: '★' };
  Y.catGlyph = function (c) { return CAT_GLYPH[c] || '•'; };
  function memberName(id) { return id === 'household' ? 'The household' : Y.memberName(id); }
  function when(iso) { return iso ? Y.dateLabel(iso) : ''; }

  // A single badge tile. Earned badges glow softly; locked ones show calm progress, never a red X.
  Y.badgeTile = function (a) {
    var done = a.cur >= a.target, pct = Math.min(100, Math.round(a.cur * 100 / a.target));
    var date = done ? Y.unlockDate(Y.me().id, a.id) : null;
    return '<a class="badge-tile ' + (done ? 'is-earned' : 'is-locked') + '" href="#/moments/badge/' + E(a.id) + '">' +
      '<span class="badge-mark" aria-hidden="true">' + (done ? Y.catGlyph(a.cat) : '○') + '</span>' +
      '<span class="bt-name">' + E(a.name) + '</span>' +
      (done ? '<span class="small muted">Earned' + (date ? ' · ' + E(when(date)) : '') + '</span>' : '<span class="meter"><span data-pct="' + pct + '"></span></span><span class="small muted">' + pct + '% there</span>') +
      '</a>';
  };

  Y.unlockBanner = function () {
    var list = Y.state.newUnlocks || [];
    if (!list.length) return '';
    var a = list[0];
    return '<section class="unlock-card" role="status" aria-live="polite"><span class="unlock-mark" aria-hidden="true">' + Y.catGlyph(a.cat) + '</span>' +
      '<div class="list-main"><p class="eyebrow">Badge unlocked</p><p class="unlock-name">' + E(a.name) + '</p><p class="small muted">' + E(a.desc) + '</p></div>' +
      '<div class="unlock-actions"><a class="btn btn-secondary btn-small" href="#/moments/badge/' + E(a.id) + '">View</a>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="unlock-dismiss">Thanks</button></div></section>';
  };

  Y.recognitionCard = function (r) {
    var kind = Y.RECOG_KINDS.filter(function (k) { return k.id === r.kind; })[0] || { label: 'Appreciation', glyph: '♡' };
    return '<article class="recog-card"><span class="recog-glyph" aria-hidden="true">' + kind.glyph + '</span><div class="list-main">' +
      '<p class="eyebrow">' + E(kind.label) + '</p><p class="recog-msg">“' + E(r.message) + '”</p>' +
      '<p class="small muted">From ' + E(memberName(r.from)) + ' to ' + E(memberName(r.to)) + ' · ' + E(when(r.date)) + '</p></div></article>';
  };

  /* ---------- Moments home ---------- */
  S.moments = function () {
    var info = Y.pointsInfo(), me = Y.me();
    var span = info.nextAt ? info.nextAt - info.floor : 1, into = info.total - info.floor;
    var pct = info.nextAt ? Math.round(into * 100 / span) : 100;
    var hero = '<section class="moment-hero"><div class="mh-top"><div><p class="eyebrow">Your recognition</p>' +
      '<p class="points" data-count="' + info.total + '" data-kind="int">' + info.total + '</p><p class="mh-level">' + E(info.level) + '</p></div>' +
      '<span class="mh-glyph" aria-hidden="true"><svg viewBox="0 0 64 64" width="64" height="64"><path d="M32 54V30" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M32 32c-2-12-12-16-20-14 2 10 10 16 20 14z" fill="currentColor"/><path d="M32 30c2-11 11-16 19-14-2 10-10 15-19 14z" fill="currentColor" opacity="0.7"/></svg></span></div>' +
      '<div class="mh-progress"><div class="meter meter-light"><span data-pct="' + pct + '"></span></div><p class="small">' +
      (info.next ? E(info.toNext) + ' points to ' + E(info.next[1]) : 'You have reached the top demonstration level.') + '</p></div>' +
      '<p class="small mh-note">Points recognise recording, reviewing and planning. They never reward spending more.</p>' +
      '<a class="mh-link" href="#/moments/points">How points work and your history</a></section>';
    var unlocked = Y.achievements().filter(function (a) { return a.cur >= a.target; }).length;
    var total = Y.achievements().length;
    var next = Y.achievements().filter(function (a) { return a.cur < a.target; }).sort(function (a, b) { return b.cur / b.target - a.cur / a.target; }).slice(0, 3);
    var badges = '<section class="mt22"><div class="card-head"><h2 class="h-card-title">Badges</h2><a href="#/moments/badges">Collection · ' + unlocked + ' of ' + total + '</a></div>' +
      '<div class="badge-row">' + next.map(Y.badgeTile).join('') + '</div></section>';
    var timeline = [];
    info.awards.slice(0, 6).forEach(function (a) { timeline.push({ date: a.date, glyph: '+' + a.points, text: a.label, tone: 'pts' }); });
    Y.state.data.circle && Y.achievements().filter(function (a) { return a.cur >= a.target && Y.unlockDate(me.id, a.id); }).slice(0, 3).forEach(function (a) {
      timeline.push({ date: Y.unlockDate(me.id, a.id), glyph: Y.catGlyph(a.cat), text: 'Unlocked ' + a.name, tone: 'badge' });
    });
    Y.recognitionsFor(me.id).slice(0, 3).forEach(function (r) {
      timeline.push({ date: r.date, glyph: '♡', text: (r.to === me.id ? 'Appreciation from ' + memberName(r.from) : 'Appreciation shared in the household'), tone: 'recog' });
    });
    timeline.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var tl = timeline.slice(0, 8).map(function (t) {
      return '<li class="tl-item tone-' + t.tone + '"><span class="tl-badge" aria-hidden="true">' + E(t.glyph) + '</span><div><div class="list-title">' + E(t.text) + '</div><div class="small muted">' + E(when(t.date)) + '</div></div></li>';
    }).join('');
    var timelineHtml = '<section class="mt22"><h2 class="h-card-title">Your recognition timeline</h2>' + (tl ? '<ol class="timeline-list">' + tl + '</ol>' : Y.empty('Your timeline starts here', 'Record an entry or review a budget and your recognition will appear.')) +
      '<p class="small mt8"><a href="#/moments/points">Full points history</a></p></section>';
    var mil = Y.householdMilestones();
    var householdHtml = '';
    if (Y.can('view_activity') || Y.can('view_members')) {
      householdHtml = '<section class="mt22"><div class="card-head"><h2 class="h-card-title">Household milestones</h2><a href="#/moments/recognition">Appreciation</a></div>' +
        '<div class="milestone-list">' + (mil.slice(0, 3).map(function (m) {
          return '<div class="milestone ' + (m.tone || '') + '"><span class="ms-glyph" aria-hidden="true">★</span><div><p>' + E(m.text) + '</p><p class="small muted">' + E(when(m.when)) + '</p></div></div>';
        }).join('') || Y.empty('Shared milestones will appear here', 'Savings goals and reviews the household completes together show up here.')) + '</div></section>';
    }
    var recog = Y.can('view_members') ? '<section class="mt22"><div class="card-head"><h2 class="h-card-title">Recent appreciation</h2>' + (Y.canRecognise() ? '<a class="btn btn-secondary btn-small" href="#/moments/recognition/new">Say thank you</a>' : '') + '</div>' +
      (Y.recognitionsFor(me.id).slice(0, 2).map(Y.recognitionCard).join('') || Y.empty('No appreciation yet', 'Thank someone when they keep things moving. It means a lot.')) + '</section>' : '';
    var shareNote = Y.canPostCircle() ? '' : '';
    return '<div class="screen-head"><p class="eyebrow">Moments</p><h1 class="display">Your effort, recognised</h1><p>Small steps, shared with care. Nothing here is a competition.</p></div>' +
      Y.unlockBanner() + hero + badges + timelineHtml + householdHtml + recog + shareNote;
  };
  Y.momentsTeaser = function () { return ''; };

  /* ---------- badge collection ---------- */
  S.badges = function () {
    var all = Y.achievements(), done = all.filter(function (a) { return a.cur >= a.target; }).length;
    var groups = Y.BADGE_CATEGORIES.map(function (c) {
      var items = all.filter(function (a) { return a.cat === c[0]; });
      return '<section class="mt18"><h2 class="h-card-title">' + E(c[1]) + ' <span class="muted small">' + items.filter(function (a) { return a.cur >= a.target; }).length + ' of ' + items.length + '</span></h2>' +
        '<div class="badge-grid">' + items.map(Y.badgeTile).join('') + '</div></section>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/moments">Moments</a> / Badges</p><h1 class="display">Badge collection</h1><p>' + done + ' of ' + all.length + ' earned. Badges recognise how you look after things, never how much you have.</p></div>' + groups;
  };

  /* ---------- badge detail ---------- */
  S.badge = function (id) {
    var a = Y.badgeById(id);
    if (!a) return Y.unavailable('Not found', 'That badge isn’t in your collection.');
    var done = a.cur >= a.target, pct = Math.min(100, Math.round(a.cur * 100 / a.target));
    var date = done ? Y.unlockDate(Y.me().id, a.id) : null;
    var shared = Y.state.data.circle.posts.some(function (p) { return p.kind === 'achievement' && p.badge && p.badge.name === a.name && p.authorId === 'self'; });
    var canShare = done && !shared && Y.canPostCircle() && Y.state.data.privacy.circleAchievements;
    var share = canShare ? '<button class="btn btn-secondary btn-small" type="button" data-action="share-open" data-id="' + E(a.id) + '">Share to Circle</button>' :
      (done && shared ? '<p class="small muted">Shared with your connections.</p>' : (done && !Y.state.data.privacy.circleAchievements ? '<p class="small muted">Badge sharing is turned off in household settings.</p>' : ''));
    var history = Y.state.data.pointAwards.filter(function (x) { return x.memberId === Y.me().id && x.label.indexOf(a.name) >= 0; });
    return '<div class="screen-head"><p class="eyebrow"><a href="#/moments/badges">Badges</a> / ' + E(Y.BADGE_CATEGORIES.filter(function (c) { return c[0] === a.cat; })[0][1]) + '</p><h1 class="display">' + E(a.name) + '</h1><p>' + E(a.desc) + '</p></div>' +
      '<section class="card badge-detail ' + (done ? 'is-earned' : '') + '"><span class="badge-mark badge-mark-lg" aria-hidden="true">' + (done ? Y.catGlyph(a.cat) : '○') + '</span>' +
      '<p class="mt10"><strong>' + (done ? 'Earned' : 'Not yet') + '</strong>' + (date ? ' · ' + E(when(date)) : '') + '</p>' +
      '<div class="mt10 meter"><span data-pct="' + pct + '"></span></div><p class="small muted mt8">' + (a.unit ? Math.round(a.cur) + ' of ' + a.target + ' ' + E(a.unit) : (a.cur >= a.target ? 'Complete' : Math.round(a.cur) + ' of ' + a.target)) + '</p>' +
      '<div class="mt14">' + share + '</div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">How to earn it</h2><p class="small">' + E(a.criteria) + '</p><p class="small muted mt8">Badges recognise positive habits. They never show or reward amounts.</p></section>' +
      (history.length ? '<section class="mt14"><h2 class="h-card-title">Related points</h2><div class="list">' + history.map(Y.pointRow).join('') + '</div></section>' : '');
  };

  /* ---------- points ---------- */
  Y.pointRow = function (a) {
    return '<div class="list-item static point-row"><span class="pt-badge" aria-hidden="true">+' + a.points + '</span><div class="list-main"><div class="list-title">' + E(a.label) + '</div>' +
      '<div class="list-sub">' + E(when(a.date)) + ' · ' + E(Y.ruleById(a.rule).label) + '</div></div></div>';
  };
  S.points = function () {
    var info = Y.pointsInfo(), me = Y.me();
    var mine = info.awards;
    var byMonth = {};
    mine.forEach(function (a) { var k = a.date.slice(0, 7); (byMonth[k] = byMonth[k] || []).push(a); });
    var history = Object.keys(byMonth).sort().reverse().map(function (k) {
      var sum = byMonth[k].reduce(function (s, a) { return s + a.points; }, 0);
      return '<section class="mt18"><div class="card-head"><h2 class="h-card-title">' + E(Y.monthName(k)) + '</h2><span class="chip chip-neutral">+' + sum + '</span></div><div class="list">' + byMonth[k].map(Y.pointRow).join('') + '</div></section>';
    }).join('');
    var rules = '<section class="card rules-card"><h2 class="h-card-title">Demonstration rules</h2><p class="small muted mb10">These point values and levels are for this demonstration. They are not financial policy.</p>' +
      '<dl class="rules">' + Y.POINT_RULES.map(function (r) { return '<div class="rule-row"><dt>' + E(r.label) + '</dt><dd><span class="pt-badge">+' + r.points + '</span><span class="small muted">' + E(r.limit) + '</span></dd></div>'; }).join('') + '</dl>' +
      '<p class="small muted mt10">Duplicate rewards are prevented: each qualifying record can only award points once. Recording the same entry twice earns nothing extra. Levels: ' + Y.LEVELS.map(function (l) { return l[1] + ' (' + l[0] + ')'; }).join(' · ') + '.</p></section>';
    var hh = info.household ? '<section class="mt18"><h2 class="h-card-title">Shared household milestones</h2><p class="small muted">Milestones belong to the household and are not added to personal points.</p><div class="list">' +
      Y.pointsAwardsAll().filter(function (a) { return a.memberId === 'household'; }).map(Y.pointRow).join('') + '</div></section>' : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/moments">Moments</a> / Points</p><h1 class="display">' + E(info.total) + ' points</h1><p>' + E(info.level) + ' for ' + E(me.name) + '.</p></div>' +
      '<section class="card"><div class="meter"><span data-pct="' + (info.nextAt ? Math.round((info.total - info.floor) * 100 / (info.nextAt - info.floor)) : 100) + '"></span></div><p class="small mt8">' +
      (info.next ? E(info.toNext) + ' points to ' + E(info.next[1]) : 'Top demonstration level reached.') + '</p></section>' +
      rules + (history || Y.empty('No points yet', 'Record an entry or review a budget to start your history.')) + hh;
  };
  Y.pointsAwardsAll = function () { return Y.state.data.pointAwards.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }); };

  /* ---------- household recognition ---------- */
  S.recognition = function () {
    var me = Y.me();
    var mil = Y.householdMilestones();
    var received = Y.state.data.recognitions.filter(function (r) { return r.to === me.id || r.to === 'household' || r.from === me.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var form = Y.canRecognise() ? '<a class="btn btn-primary btn-small" href="#/moments/recognition/new">Say thank you</a>' : '<p class="small muted">Appreciation is sent by members with this permission. You can still read what’s shared.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/moments">Moments</a> / Household</p><h1 class="display">Household appreciation</h1><p>Voluntary and kind. Thank people for the effort they put in.</p></div>' +
      '<div class="row-wrap">' + form + '</div>' +
      '<section class="mt18"><h2 class="h-card-title">Shared milestones</h2><div class="milestone-list">' + (mil.map(function (m) {
        return '<div class="milestone ' + (m.tone || '') + '"><span class="ms-glyph" aria-hidden="true">★</span><div><p>' + E(m.text) + '</p><p class="small muted">' + E(when(m.when)) + '</p></div></div>';
      }).join('') || Y.empty('No shared milestones yet', 'They appear as the household reaches them together.')) + '</div></section>' +
      '<section class="mt18"><h2 class="h-card-title">Appreciation</h2><div class="stack">' + (received.map(Y.recognitionCard).join('') || Y.empty('No appreciation yet', 'Kind words will appear here.')) + '</div></section>';
  };
  S.recognitionNew = function () {
    if (!Y.canRecognise()) return Y.unavailable('Not available for your role', 'Your role doesn’t include sending appreciation. The Owner can change this under Household permissions.');
    var me = Y.me();
    var to = '<option value="household">The household</option>' + Y.state.data.members.filter(function (m) { return m.id !== me.id; }).map(function (m) { return '<option value="' + E(m.id) + '">' + E(m.name) + '</option>'; }).join('');
    var kinds = Y.RECOG_KINDS.map(function (k) { return '<option value="' + k.id + '">' + E(k.label) + '</option>'; }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/moments/recognition">Household</a> / Say thank you</p><h1 class="display">Say thank you</h1><p>Recognise effort, not amounts. Kind words only.</p></div>' +
      '<div class="sheet"><form id="form-recognise" novalidate>' +
      '<div class="field"><label for="rc-to">To</label><select class="input" id="rc-to" name="to">' + to + '</select></div>' +
      '<div class="field"><label for="rc-kind">For</label><select class="input" id="rc-kind" name="kind" data-recog-kind>' + kinds + '</select></div>' +
      '<div class="field"><label for="rc-msg">Your message</label><textarea class="input textarea" id="rc-msg" name="message" rows="3" maxlength="200" required>' + E(Y.RECOG_TEMPLATES[Y.RECOG_KINDS[0].id]) + '</textarea><span class="hint">Up to 200 characters. Please don’t include money details.</span></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Send appreciation</button></form></div>';
  };
  Y.RECOG_TEMPLATES = {
    consistency: 'Thank you for keeping our records so steady. It makes things easier for everyone.',
    savings: 'Thank you for supporting our savings goal. It means a lot to the household.',
    budget: 'Thank you for reviewing the budgets with us. That kind of care helps.',
    organisation: 'Thank you for helping us stay organised. It keeps the house calmer.',
    milestone: 'Congratulations on reaching this together. We did it as a team.'
  };
})();
