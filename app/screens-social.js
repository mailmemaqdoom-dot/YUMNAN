/* YUMNAN screens: Moments (achievements) and Circle (private, invitation-only demonstration). */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  /* ---------- Moments ---------- */
  S.moments = function () {
    var info = Y.pointsInfo(), ach = Y.achievements(), me = Y.me();
    var toNext = info.nextAt ? info.nextAt - info.total : 0;
    var hero = '<section class="moment-hero"><div><p class="eyebrow">Your points</p><p class="points">' + info.total + '</p>' +
      '<p class="small">' + E(info.level) + (info.next ? ' · ' + toNext + ' points to ' + E(info.next[1]) : ' · the top level') + '</p></div>' +
      '<div class="moment-hero-side"><p class="small">' + info.earned + ' from milestones, ' + info.activity + ' from recording your own entries this month.</p>' +
      '<p class="small">Points recognise recording and reviewing. They don’t reward spending less.</p></div></section>';
    var tiles = ach.map(function (a) {
      var done = a.cur >= a.target, pct = Math.min(100, Math.round(a.cur * 100 / a.target));
      var shared = Y.state.data.circle.posts.some(function (p) { return p.kind === 'achievement' && p.badge && p.badge.name === a.name && p.authorId === 'self'; });
      var actions = '';
      if (done && !shared) actions = '<button class="btn btn-secondary btn-small" type="button" data-action="share-open" data-id="' + a.id + '">Share to Circle</button>';
      if (done && shared) actions = '<p class="small muted">Shared to your Circle feed</p>';
      if (!done && a.id === 'money-mindful') actions = '<button class="btn btn-secondary btn-small" type="button" data-action="review-budgets">Mark budgets reviewed</button>';
      return '<article class="badge ' + (done ? 'is-earned' : '') + '"><div class="badge-mark" aria-hidden="true">' + (done ? '✦' : '○') + '</div>' +
        '<h3><a href="#/moments/' + a.id + '">' + E(a.name) + '</a></h3><p class="small muted">' + E(a.desc) + '</p>' +
        '<div class="mt10">' + Y.progress(pct) + '</div><p class="small muted mt8">' + (done ? 'Earned · ' + a.points + ' points' : (a.unit === '%' ? Math.round(a.cur) + '% of 25%' : a.cur + ' of ' + a.target) + ' · ' + a.points + ' points') + '</p>' +
        (actions ? '<div class="mt10">' + actions + '</div>' : '') + '</article>';
    }).join('');
    var share = '';
    if (false) { // share confirmation is a bottom sheet now (see app.js)
      var a = Y.find(ach.map(function (x) { return { id: x.id, name: x.name, desc: x.desc }; }), Y.state.shareDraft);
      if (a) share = '<section class="card share-card" role="region" aria-labelledby="share-h"><h2 class="h-card-title" id="share-h">Share ' + E(a.name) + ' to Circle?</h2>' +
        '<p class="small muted">Only the badge name and its description are shared, and only with your connections. Nothing else from your account is included.</p>' +
        '<div class="checkbox"><input id="share-ack" type="checkbox"><div><label for="share-ack">I understand this shares the badge name and description only.</label></div></div>' +
        '<div class="row-wrap"><button class="btn btn-primary btn-small" type="button" data-action="share-confirm" data-id="' + a.id + '">Share with connections</button><button class="btn btn-secondary btn-small" type="button" data-action="cancel">Not now</button></div></section>';
    }
    var recent = Y.state.data.moments.map(function (m) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(m.text) + '</div><div class="list-sub">' + E(m.when) + '</div></div></div>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow">Moments</p><h1 class="display">Your progress, privately</h1><p>Achievements stay with you unless you choose to share one. There are no leaderboards and no comparisons with other households.</p></div>' +
      hero + share +
      '<h2 class="h-card-title mt22">Badge collection</h2><div class="badge-grid">' + tiles + '</div>' +
      '<section class="mt22"><h2 class="h-card-title">Recent achievements</h2><div class="list">' + (recent || Y.empty('Nothing yet', 'Milestones you reach will appear here.')) + '</div></section>' +
      '<p class="small muted mt14">Signed in as the demonstration member ' + E(me.name) + '. Moments are private by default.</p>';
  };
  function peopleChoices(selected) {
    var cs = Y.state.data.circle.connections;
    return '<fieldset class="field fieldset people-pick" data-people hidden><legend>Choose who can see it</legend>' + (cs.length ? cs.map(function (c) {
      return '<label class="radio"><input type="checkbox" name="people" value="' + E(c.id) + '"' + (selected.indexOf(c.id) >= 0 ? ' checked' : '') + '> ' + E(c.name) + ' <span class="small muted">@' + E(c.username) + '</span></label>';
    }).join('') : '<p class="small muted">Connect with someone first, then choose them here.</p>') + '</fieldset>';
  }
  Y.peopleChoices = peopleChoices;
  function audienceForm(p) {
    var opts = ['Connections', 'Selected people', 'Only me'].map(function (o) { return '<option' + (o === p.visibility ? ' selected' : '') + '>' + o + '</option>'; }).join('');
    return '<details class="sub"><summary>Change who can see this</summary><form id="form-post-vis" data-id="' + p.id + '" novalidate><label class="sr" for="pv-' + p.id + '">Visibility</label><select class="input" id="pv-' + p.id + '" name="visibility" data-audience-select>' + opts + '</select>' +
      peopleChoices(p.audience || []).replace('data-people hidden', p.visibility === 'Selected people' ? 'data-people' : 'data-people hidden') + '<button class="btn btn-secondary btn-small mt8" type="submit">Save visibility</button></form></details>';
  }
  // Badge detail: how it is earned, progress, history and sharing.
  Y.momentDetail = function (id) {
    var a = Y.achievements().filter(function (x) { return x.id === id; })[0];
    if (!a) return Y.unavailable('Not found', 'That badge isn\u2019t in your collection.');
    var done = a.cur >= a.target, pct = Math.min(100, Math.round(a.cur * 100 / a.target));
    var history = Y.state.data.moments.filter(function (m) { return m.text.indexOf(a.name) >= 0; });
    var shared = Y.state.data.circle.posts.some(function (p) { return p.kind === 'achievement' && p.badge && p.badge.name === a.name && p.authorId === 'self'; });
    var share = done && !shared ? '<button class="btn btn-secondary btn-small" type="button" data-action="share-open" data-id="' + a.id + '">Share to Circle</button>' : (done ? '<p class="small muted">Shared with your connections.</p>' : '');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/moments">Moments</a> / Badge</p><h1 class="display">' + E(a.name) + '</h1><p>' + E(a.desc) + '</p></div>' +
      '<section class="card badge-detail ' + (done ? 'is-earned' : '') + '"><div class="badge-mark" aria-hidden="true">' + (done ? '✦' : '○') + '</div>' +
      '<p class="mt10"><strong>' + (done ? 'Earned' : 'In progress') + '</strong> · ' + a.points + ' points</p>' + Y.progress(pct) +
      '<p class="small muted mt8">' + (a.unit === '%' ? Math.round(a.cur) + '% of ' + a.target + '%' : a.cur + ' of ' + a.target) + '</p>' +
      '<div class="mt14">' + share + '</div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">How it is earned</h2><p class="small muted">' + E(a.desc) + ' Points come from milestones and from recording your own entries. They never come from spending less.</p></section>' +
      '<section class="mt14"><h2 class="h-card-title">History</h2><div class="list">' + (history.length ? history.map(function (m) { return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(m.text) + '</div><div class="list-sub">' + E(m.when) + '</div></div></div>'; }).join('') : Y.empty('No history yet', 'Progress on this badge will be recorded here.')) + '</div></section>' +
      '<p class="mt14 row-wrap"><a class="btn btn-secondary btn-small" href="#/moments">Back to Moments</a></p>';
  };
  Y.momentsTeaser = function () {
    var info = Y.pointsInfo();
    return '<section class="card mt18 teaser"><div><p class="eyebrow">Moments</p><p class="h-card-title">' + info.total + ' points · ' + E(info.level) + '</p></div><a class="btn btn-secondary btn-small" href="#/moments">See progress</a></section>';
  };

  /* ---------- Circle ---------- */
  function circleTabs(active) {
    var t = [['feed', '#/circle', 'Feed'], ['connections', '#/circle/connections', 'Connections'], ['privacy', '#/circle/privacy', 'Privacy']];
    return '<nav class="segmented seg-tabs" aria-label="Circle sections">' + t.map(function (x) {
      return '<a class="btn btn-small ' + (x[0] === active ? 'btn-primary' : 'btn-secondary') + '" href="' + x[1] + '"' + (x[0] === active ? ' aria-current="page"' : '') + '>' + x[2] + '</a>';
    }).join('') + '</nav>';
  }
  function authorOf(p) {
    if (p.authorId === 'self') return { name: 'You', username: Y.me().username, id: 'self' };
    var c = Y.find(Y.state.data.circle.connections, p.authorId);
    return c ? { name: c.name, username: c.username, id: c.id } : null;
  }
  function visiblePost(p) {
    var c = Y.state.data.circle;
    if (p.visibility === 'Only me' && p.authorId === 'self') return false;
    if (p.authorId !== 'self' && c.blocked.indexOf(p.authorId) >= 0) return false;
    return !!authorOf(p);
  }
  function mediaBlock(p) {
    if (p.kind === 'image') return '<div class="media media-image" role="img" aria-label="' + E(p.media) + '"><span>Illustrative photo</span></div>';
    if (p.kind === 'video') return '<div class="media media-video"><span class="play" aria-hidden="true">▶</span><span>' + E(p.media) + '</span></div>';
    return '';
  }
  function postCard(p) {
    var a = authorOf(p), mine = p.authorId === 'self';
    var reactions = Y.REACTIONS.map(function (r) {
      var n = (p.reactions[r.key] || 0) + (p.mine[r.key] ? 1 : 0);
      return '<button class="reaction" type="button" data-action="react" data-id="' + p.id + '" data-key="' + r.key + '" aria-pressed="' + !!p.mine[r.key] + '">' + E(r.label) + ' <span>' + n + '</span></button>';
    }).join('');
    var comments = p.comments.map(function (c) { return '<li><strong>' + E(c.by) + '</strong> ' + E(c.text) + '</li>'; }).join('');
    var badge = p.kind === 'achievement' ? '<div class="badge-inline"><span class="badge-mark" aria-hidden="true">✦</span><div><strong>' + E(p.badge.name) + '</strong><div class="small muted">' + E(p.badge.desc) + '</div></div></div>' : '';
    var body;
    if (p.reported && !p.revealed) {
      body = '<p class="small muted">Hidden while we review a report.</p><button class="btn btn-secondary btn-small" type="button" data-action="reveal" data-id="' + p.id + '">Show post anyway</button>';
    } else {
      body = (p.text ? '<p class="post-text">' + E(p.text) + '</p>' : '') + mediaBlock(p) + badge +
        '<div class="reactions" role="group" aria-label="Reactions">' + reactions + '</div>' +
        '<details class="post-more"><summary>Comments (' + p.comments.length + ')</summary>' +
          (comments ? '<ul class="comments">' + comments + '</ul>' : '<p class="small muted">No comments yet.</p>') +
          '<form class="comment-form" id="form-comment" data-id="' + p.id + '" novalidate><label class="sr" for="cm-' + p.id + '">Write a comment</label><input class="input" id="cm-' + p.id + '" name="comment" maxlength="200" placeholder="Write a comment"><button class="btn btn-secondary btn-small" type="submit">Post</button></form></details>';
    }
    var menu = '<details class="post-menu"><summary aria-label="More options for this post">More</summary><div class="menu-body">' +
      (mine ? audienceForm(p) + '<button class="btn btn-secondary btn-small" type="button" data-action="delete-post" data-id="' + p.id + '">Delete my post</button>'
        : '<details class="sub"><summary>Report this post</summary><form id="form-report" data-id="' + p.id + '" novalidate><label class="sr" for="rp-' + p.id + '">Reason</label><select class="input" id="rp-' + p.id + '" name="reason">' + Y.REPORT_REASONS.map(function (r) { return '<option>' + E(r) + '</option>'; }).join('') + '</select><button class="btn btn-secondary btn-small mt8" type="submit">Send report</button></form></details>' +
          '<button class="btn btn-secondary btn-small" type="button" data-action="block" data-id="' + a.id + '">Block ' + E(a.name) + '</button>') +
      '</div></details>';
    return '<article class="post card"><header class="post-head"><span class="avatar" aria-hidden="true">' + E(a.name.charAt(0)) + '</span><div class="list-main"><a class="post-author" href="' + (mine ? '#/circle' : '#/circle/member/' + E(a.id)) + '">' + E(a.name) + '</a><div class="small muted">@' + E(a.username) + ' · ' + E(p.when) + ' · ' + E(p.visibility) + '</div></div>' + menu + '</header>' + body + '</article>';
  }
  S.circleFeed = function () {
    var posts = Y.state.data.circle.posts.filter(visiblePost);
    return '<div class="screen-head row"><div><h1 class="display">Circle</h1><p>Private by default. You only see people you have connected with.</p></div><a class="btn btn-primary btn-small" href="#/circle/new">Share an update</a></div>' +
      circleTabs('feed') +
      '<div class="notice mt14"><p class="small">Circle never shares bank balances, salaries, expenses, transactions, savings or household reports. Those are blocked before posting.</p></div>' +
      '<div class="stack mt14">' + (posts.map(postCard).join('') || Y.empty('Nothing here yet', 'Connect with people you trust to see their updates.')) + '</div>';
  };
  S.circleNew = function () {
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / New update</p><h1 class="display">Share an update</h1><p>Choose who can see it. Nothing is shared publicly.</p></div>' +
      '<div class="sheet"><form id="form-post" novalidate>' +
      '<div class="field"><label for="po-kind">Type</label><select class="input" id="po-kind" name="kind"><option value="text">Text</option><option value="image">Photo (placeholder in this demo)</option><option value="video">Video (placeholder in this demo)</option></select></div>' +
      '<div class="field"><label for="po-text">Your update</label><textarea class="input textarea" id="po-text" name="text" rows="4" maxlength="500" required aria-describedby="po-text-hint"></textarea><span class="hint" id="po-text-hint">Share what you are proud of, learning or planning. Keep money details out.</span></div>' +
      '<div class="field"><label for="po-vis">Who can see it</label><select class="input" id="po-vis" name="visibility" data-audience-select><option value="Connections">My connections</option><option value="Selected people">Selected people</option><option value="Only me">Only me</option></select></div>' +
      peopleChoices([]) +
      '<div class="checkbox"><input id="po-ack" name="ack" type="checkbox" required><div><label for="po-ack">This post contains no bank balances, salaries, expenses, transactions, savings or household reports.</label></div></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap"><button class="btn btn-primary" type="submit">Post to Circle</button><a class="btn btn-secondary" href="#/circle">Cancel</a></div></form></div>';
  };
  S.circleConnections = function () {
    var c = Y.state.data.circle;
    var conns = c.connections.map(function (x) {
      var rm = Y.state.confirm === 'rm:' + x.id;
      return '<div class="list-item static"><span class="avatar" aria-hidden="true">' + E(x.name.charAt(0)) + '</span><div class="list-main"><div class="list-title">' + E(x.name) + '</div><div class="list-sub">@' + E(x.username) + '</div></div>' +
        (rm ? '<button class="btn btn-primary btn-small" type="button" data-action="remove-conn-confirm" data-id="' + x.id + '">Remove</button><button class="btn btn-secondary btn-small" type="button" data-action="cancel">Keep</button>'
          : '<button class="btn btn-secondary btn-small" type="button" data-action="remove-conn" data-id="' + x.id + '">Remove connection</button>') + '</div>';
    }).join('');
    var invites = c.invites.map(function (i) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(i.name) + '</div><div class="list-sub">Wants to connect · @' + E(i.username) + '</div></div>' +
        '<button class="btn btn-primary btn-small" type="button" data-action="accept-inv" data-id="' + i.id + '">Accept</button> <button class="btn btn-secondary btn-small" type="button" data-action="decline-inv" data-id="' + i.id + '">Decline</button></div>';
    }).join('');
    return '<div class="screen-head"><h1 class="display">Circle</h1><p>Connections happen by invitation only.</p></div>' + circleTabs('connections') +
      '<section class="mt14"><h2 class="h-card-title">Your connections</h2><div class="list">' + (conns || Y.empty('No connections yet', 'Invite someone you trust.')) + '</div></section>' +
      '<section class="mt18"><h2 class="h-card-title">Invitations</h2><div class="list">' + (invites || Y.empty('No invitations waiting', 'Invitations you receive appear here.')) + '</div></section>' +
      '<section class="card mt18"><h2 class="h-card-title">Invite someone</h2><form id="form-circle-invite" novalidate>' +
      '<div class="field"><label for="ci-user">Their YUMNAN username</label><input class="input" id="ci-user" name="username" type="text" autocapitalize="none" spellcheck="false" maxlength="24" aria-describedby="ci-hint"><span class="hint" id="ci-hint">Invitations aren’t sent in this demonstration.</span></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Send invitation</button></form></section>';
  };
  S.circleMember = function (id) {
    var x = Y.find(Y.state.data.circle.connections, id);
    if (!x) return Y.unavailable('Not available', 'This person isn’t in your Circle.');
    var posts = Y.state.data.circle.posts.filter(function (p) { return p.authorId === id && visiblePost(p); });
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle/connections">Connections</a> / Profile</p><h1 class="display">' + E(x.name) + '</h1><p>@' + E(x.username) + '</p></div>' +
      '<section class="card"><p class="small muted">You see only what they share with connections.</p><div class="row-wrap mt12">' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="remove-conn" data-id="' + id + '">Remove connection</button>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="block" data-id="' + id + '">Block</button></div></section>' +
      '<section class="mt14"><h2 class="h-card-title">Shared updates</h2><div class="stack">' + (posts.map(postCard).join('') || Y.empty('Nothing shared yet', 'Updates they share with you appear here.')) + '</div></section>';
  };
  S.circlePrivacy = function () {
    var c = Y.state.data.circle, p = c.privacy;
    function toggle(key, label, desc) {
      return '<div class="checkbox"><button class="switch" type="button" role="switch" aria-checked="' + !!p[key] + '" data-action="toggle-priv" data-key="' + key + '"><span class="switch-dot" aria-hidden="true"></span><span class="sr">' + E(label) + '</span></button><div><strong>' + E(label) + '</strong><div class="small muted">' + E(desc) + '</div></div></div>';
    }
    var blocked = c.blocked.map(function (id) {
      var n = Y.find(Y.state.data.circle.connections, id);
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(n ? n.name : 'Blocked person') + '</div></div><button class="btn btn-secondary btn-small" type="button" data-action="unblock" data-id="' + id + '">Unblock</button></div>';
    }).join('');
    return '<div class="screen-head"><h1 class="display">Circle privacy</h1><p>Your choices, in plain words.</p></div>' + circleTabs('privacy') +
      '<section class="card mt14">' + toggle('achievements', 'Share achievements with connections', 'Only when you choose to share a badge from Moments.') +
      toggle('requests', 'Accept connection invitations', 'Turn off to stop new invitations reaching you.') +
      toggle('discoverable', 'Let people find me by name', 'Off by default. Finding someone needs their exact username.') + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Never shared automatically</h2><ul class="stack small"><li>Bank balances and account details</li><li>Salaries and income</li><li>Expenses and transactions</li><li>Savings balances and goals</li><li>Household financial reports</li></ul></section>' +
      '<section class="mt14"><h2 class="h-card-title">Blocked people</h2><div class="list">' + (blocked || Y.empty('Nobody is blocked', 'People you block can’t see or reply to your updates.')) + '</div></section>' +
      '<p class="small muted mt14">Reports and blocks are recorded in this demonstration only. Moderation runs on the production service, which isn’t part of this preview.</p>';
  };
})();
