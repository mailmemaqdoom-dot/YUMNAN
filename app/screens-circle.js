/* YUMNAN Circle (Phase 5): a private, supportive community space. Demonstration only.
   Financial information is never posted. Media is previewed from the device in this session and never uploaded. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;
  var KIND = { text: 'Post', image: 'Photo', video: 'Video', achievement: 'Achievement', milestone: 'Milestone', tip: 'Helpful tip', reflection: 'Reflection', question: 'Question' };
  var MAX_IMG = 10 * 1024 * 1024, MAX_VID = 25 * 1024 * 1024;

  function circle() { return Y.state.data.circle; }
  function mediaUrls() { return (Y.state.mediaUrls = Y.state.mediaUrls || {}); }
  function authorOf(p) {
    if (p.authorId === 'self') { var me = Y.me(); return { id: me.id, name: me.name, username: me.username, avatar: me.avatar, self: true }; }
    var c = Y.find(circle().connections, p.authorId);
    if (c) return { id: c.id, name: c.name, username: c.username, avatar: c.avatar || 'av-sand' };
    var m = Y.find(Y.state.data.members, p.authorId);
    return m ? { id: m.id, name: m.name, username: m.username, avatar: m.avatar } : null;
  }
  function visiblePost(p) {
    var c = circle();
    if (p.visibility === 'Only me' && p.authorId !== 'self') return false;
    if (p.visibility === 'Only me') return false;
    if (p.authorId !== 'self' && (c.blocked.indexOf(p.authorId) >= 0 || c.muted.indexOf(p.authorId) >= 0)) return false;
    if (p.reported && !p.revealed && c.privacy.reportsHoldPosts) return true;
    return !!authorOf(p);
  }
  Y.circleVisiblePost = visiblePost;
  function kindOf(p) { return p.kind || 'text'; }
  function when(iso) { return iso ? Y.dateLabel(iso) : ''; }

  function tabs(active) {
    var t = [['feed', '#/circle', 'Feed'], ['daily', '#/circle/daily', 'Daily Hello'], ['connections', '#/circle/connections', 'Connections'], ['privacy', '#/circle/privacy', 'Privacy']];
    return '<nav class="segmented seg-tabs" aria-label="Circle sections">' + t.map(function (x) {
      return '<a class="btn btn-small ' + (x[0] === active ? 'btn-primary' : 'btn-secondary') + '" href="' + x[1] + '"' + (x[0] === active ? ' aria-current="page"' : '') + '>' + x[2] + '</a>';
    }).join('') + '</nav>';
  }

  function mediaBlock(p) {
    if (kindOf(p) !== 'image' && kindOf(p) !== 'video') return '';
    var url = mediaUrls()[p.id];
    if (kindOf(p) === 'image') {
      return url ? '<figure class="media-frame"><img class="media-img" src="' + url + '" alt="' + E(p.media || 'Photo shared by ' + (authorOf(p) || {}).name) + '"></figure>'
        : '<div class="media media-image" role="img" aria-label="' + E(p.media || 'Photo') + '"><span>' + E(p.media || 'Photo') + '</span><span class="small">Previews from this session only</span></div>';
    }
    return url ? '<figure class="media-frame"><video class="media-vid" src="' + url + '" controls preload="metadata" playsinline></video></figure>'
      : '<div class="media media-video"><span class="play" aria-hidden="true">▶</span><span>' + E(p.media || 'Video') + '</span><span class="small">Previews from this session only</span></div>';
  }

  function reactionsHtml(p) {
    var can = Y.canPostCircle();
    return '<div class="reactions" role="group" aria-label="Reactions">' + Y.REACTIONS.map(function (r) {
      var n = (p.reactions[r.key] || 0) + (p.mine[r.key] ? 1 : 0);
      return can ? '<button class="reaction" type="button" data-action="react" data-id="' + p.id + '" data-key="' + r.key + '" aria-pressed="' + !!p.mine[r.key] + '">' + E(r.label) + ' <span>' + n + '</span></button>'
        : '<span class="reaction is-static">' + E(r.label) + ' <span>' + n + '</span></span>';
    }).join('') + '</div>';
  }
  function commentsHtml(p) {
    var list = p.comments.map(function (c) { return '<li><strong>' + E(c.by) + '</strong> ' + E(c.text) + '</li>'; }).join('');
    var canComment = Y.canPostCircle() && !p.commentsOff;
    return '<details class="post-more"' + (p.comments.length ? '' : '') + '><summary>Comments (' + p.comments.length + ')' + (p.commentsOff ? ' · turned off' : '') + '</summary>' +
      (list ? '<ul class="comments">' + list + '</ul>' : '<p class="small muted">No comments yet.</p>') +
      (canComment ? '<form class="comment-form" id="form-comment" data-id="' + p.id + '" novalidate><label class="sr" for="cm-' + p.id + '">Write a comment</label><input class="input" id="cm-' + p.id + '" name="comment" maxlength="200" placeholder="Write something kind"><button class="btn btn-secondary btn-small" type="submit">Post</button></form>'
        : (p.commentsOff ? '<p class="small muted">Comments are turned off for this post.</p>' : '')) + '</details>';
  }

  Y.postCard = function (p, opts) {
    opts = opts || {};
    var a = authorOf(p), mine = p.authorId === 'self', k = kindOf(p);
    if (!a) return '';
    var head = '<header class="post-head"><a class="avatar-link" href="' + (mine ? '#/circle/profile' : '#/circle/member/' + E(a.id)) + '" aria-label="View profile">' + Y.avatarHtml(a.avatar || 'av-olive', a.name.charAt(0)) + '</a>' +
      '<div class="list-main"><a class="post-author" href="' + (mine ? '#/circle/profile' : '#/circle/member/' + E(a.id)) + '">' + E(a.name) + '</a>' +
      '<div class="small muted">@' + E(a.username) + ' · ' + E(p.when || when(p.createdAt)) + ' · ' + E(p.visibility) + (p.edited ? ' · edited' : '') + '</div></div>' +
      '<span class="chip chip-neutral">' + E(KIND[k] || 'Post') + '</span></header>';
    var body;
    if (p.reported && !p.revealed && circle().privacy.reportsHoldPosts) {
      body = '<p class="small muted">Hidden while a report is reviewed.</p>' + (Y.isOwner() ? '' : '') + '<button class="btn btn-secondary btn-small" type="button" data-action="reveal" data-id="' + p.id + '">Show post anyway</button>';
    } else {
      body = (p.text ? '<p class="post-text">' + E(p.text) + '</p>' : '') + mediaBlock(p) +
        (k === 'achievement' && p.badge ? '<div class="badge-inline"><span class="badge-mark" aria-hidden="true">✦</span><div><strong>' + E(p.badge.name) + '</strong><div class="small muted">' + E(p.badge.desc) + '</div></div></div>' : '') +
        (k === 'milestone' ? '<p class="small muted">A milestone shared as a percentage, with no amounts.</p>' : '') +
        (opts.detail || Y.canPostCircle() ? reactionsHtml(p) : reactionsHtml(p)) + commentsHtml(p);
    }
    var menu = '<details class="post-menu"><summary aria-label="More options for this post">More</summary><div class="menu-body">' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="post-save" data-id="' + p.id + '" aria-pressed="' + Y.circleIsSaved(p.id) + '">' + (Y.circleIsSaved(p.id) ? 'Saved' : 'Save for later') + '</button>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="copy-link" data-id="' + p.id + '">Copy link</button>' +
      (mine ? '<a class="btn btn-secondary btn-small" href="#/circle/post/' + E(p.id) + '/edit">Edit post</a>' +
        (Y.canPostCircle() ? '<button class="btn btn-secondary btn-small" type="button" data-action="comments-toggle" data-id="' + p.id + '">' + (p.commentsOff ? 'Turn comments on' : 'Turn comments off') + '</button>' : '') +
        '<button class="btn btn-secondary btn-small" type="button" data-action="delete-post" data-id="' + p.id + '">Delete my post</button>'
        : '<details class="sub"><summary>Report this post</summary><form id="form-report" data-id="' + p.id + '" novalidate><label class="sr" for="rp-' + p.id + '">Reason</label><select class="input" id="rp-' + p.id + '" name="reason">' + Y.REPORT_REASONS.map(function (r) { return '<option>' + E(r) + '</option>'; }).join('') + '</select><button class="btn btn-secondary btn-small mt8" type="submit">Send report</button></form></details>' +
          '<button class="btn btn-secondary btn-small" type="button" data-action="mute" data-id="' + a.id + '">Hide posts from ' + E(a.name) + '</button>' +
          '<button class="btn btn-secondary btn-small" type="button" data-action="block" data-id="' + a.id + '">Block ' + E(a.name) + '</button>') +
      '</div></details>';
    return '<article class="post card" id="post-' + p.id + '">' + head + body + menu + '</article>';
  };

  /* ---------- feed ---------- */
  S.circleFeed = function (params) {
    var f = (params && params.f) || 'all';
    var posts = circle().posts.filter(visiblePost).filter(function (p) {
      var k = kindOf(p);
      if (f === 'yumnan') return false;
      if (f === 'saved') return Y.circleIsSaved(p.id);
      if (f === 'moments') return k === 'moment';
      if (f === 'stories') return k === 'achievement' || k === 'milestone';
      if (f === 'ideas') return k === 'tip' || k === 'question' || k === 'reflection';
      return true;
    });
    var chips = [['all', 'All'], ['moments', 'Moments'], ['stories', 'Stories'], ['ideas', 'Tips and questions'], ['saved', 'Saved'], ['yumnan', 'From YUMNAN']].map(function (c) {
      return '<a class="btn btn-small ' + (c[0] === f ? 'btn-primary' : 'btn-secondary') + '" href="#/circle?f=' + c[0] + '"' + (c[0] === f ? ' aria-current="page"' : '') + '>' + c[1] + '</a>';
    }).join('');
    var composer = Y.canPostCircle() ? '<a class="composer-teaser" href="#/circle/new"><span class="avatar av-clay" aria-hidden="true">' + E(Y.me().name.charAt(0)) + '</span><span>Share an update, a tip or a question…</span></a>'
      : '<p class="small muted">Posting is turned off for your role or in household settings. You can still read and react where allowed.</p>';
    return '<div class="screen-head"><p class="eyebrow">Circle</p><h1 class="display">A kind corner of YUMNAN</h1><p>Private by default. You only see people you have connected with, and nothing financial is ever posted.</p></div>' +
      tabs('feed') + composer + '<div class="chip-scroll mt14">' + chips + '</div>' +
      (f === 'yumnan'
        ? '<section class="mt14" aria-label="From YUMNAN">' + (Y.dailyPrefs().show ? Y.dailyCard(Y.dailyAt(Y.dayKey()), Y.dayKey(), { compact: true }) : '<div class="notice"><p class="small">Daily Hello is turned off on this device.</p></div>') +
          '<h2 class="h-card-title mt18">Recent Daily Hellos</h2>' + Y.dailyFeedArchive(5) + '<p class="small mt10"><a href="#/circle/daily/archive">See the last thirty days</a></p></section>'
        : '<div class="stack mt14">' + ((f === 'all' ? Y.dailyFeedCard() : '') + posts.map(function (p) { return Y.postCard(p); }).join('') || Y.empty('Nothing here yet', Y.COPY.noCircle)) + '</div>');
  };

  S.circlePost = function (id) {
    var p = Y.find(circle().posts, id);
    if (!p || !visiblePost(p)) return Y.unavailable('Not available', 'This post isn’t available to you.');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / Post</p></div>' + Y.postCard(p, { detail: true }) +
      '<p class="small muted mt14"><a href="#/circle">Back to the feed</a></p>';
  };

  /* ---------- composer (create and edit) with media preview ---------- */
  function audienceFields(selected) {
    var cs = circle().connections;
    return '<fieldset class="field fieldset people-pick" data-people' + (selected && selected.length ? '' : ' hidden') + '><legend>Choose who can see it</legend>' + (cs.length ? cs.map(function (c) {
      return '<label class="radio"><input type="checkbox" name="people" value="' + E(c.id) + '"' + ((selected || []).indexOf(c.id) >= 0 ? ' checked' : '') + '> ' + E(c.name) + ' <span class="small muted">@' + E(c.username) + '</span></label>';
    }).join('') : '<p class="small muted">Connect with someone first, then choose them here.</p>') + '</fieldset>';
  }
  Y.postPreviewHtml = function (form) {
    var kind = form.kind.value, text = form.text.value.trim();
    var pm = state_pending();
    var fake = { id: 'preview', authorId: 'self', kind: kind === 'text' && pm ? (pm.kind === 'video' ? 'video' : 'image') : kind, text: text, media: pm ? pm.name : (kind === 'image' ? 'Photo' : kind === 'video' ? 'Video' : ''), visibility: form.visibility.value, reactions: { love: 0, well: 0, inspired: 0 }, mine: {}, comments: [], when: 'Preview' };
    if (pm) mediaUrls().preview = pm.url;
    var html = Y.postCard(fake);
    if (pm) delete mediaUrls().preview;
    return text || pm || kind !== 'text' ? html : '<p class="small muted">Your preview appears here as you write.</p>';
  };
  function state_pending() { return Y.state.pendingMedia || null; }

  function composer(p, edit) {
    var kind = p ? kindOf(p) : 'text';
    var kinds = [['text', 'Post'], ['moment', 'A Moment'], ['tip', 'Helpful tip'], ['question', 'Question'], ['reflection', 'Reflection'], ['image', 'Photo'], ['video', 'Video']].map(function (k) {
      return '<option value="' + k[0] + '"' + (kind === k[0] ? ' selected' : '') + '>' + k[1] + '</option>';
    }).join('');
    var vis = ['Connections', 'Selected people', 'Only me'].map(function (v) { return '<option' + (p && p.visibility === v ? ' selected' : (!p && v === 'Connections' ? ' selected' : '')) + '>' + v + '</option>'; }).join('');
    var existing = p && (kindOf(p) === 'image' || kindOf(p) === 'video') ? '<p class="small muted">Current media: ' + E(p.media || '') + (mediaUrls()[p.id] ? '' : ' (preview from an earlier session isn’t kept)') + '</p>' : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / ' + (edit ? 'Edit post' : 'New post') + '</p><h1 class="display">' + (edit ? 'Edit your post' : 'Share with care') + '</h1><p>Kind, helpful and personal. Please keep money details out.</p></div>' +
      '<div class="composer-grid"><div class="sheet"><form id="' + (edit ? 'form-post-edit' : 'form-post') + '"' + (edit ? ' data-id="' + E(p.id) + '"' : '') + ' novalidate>' +
      '<div class="field"><label for="po-kind">Type</label><select class="input" id="po-kind" name="kind" data-post-kind>' + kinds + '</select></div>' +
      '<div class="field"><label for="po-moment">Moment category</label><select class="input" id="po-moment" name="momentCategory">' + Y.MOMENT_CATEGORIES.map(function (m) { return '<option value="' + m.id + '"' + (p && p.momentCategory === m.id ? ' selected' : '') + '>' + E(m.label) + '</option>'; }).join('') + '</select><span class="hint">Only used for A Moment. Celebrate people and progress, never amounts.</span></div>' +
      '<div class="field"><label for="po-text">Your words</label><textarea class="input textarea" id="po-text" name="text" rows="4" maxlength="500" aria-describedby="po-text-hint">' + E(p ? p.text : '') + '</textarea><span class="hint" id="po-text-hint">Share what you’re proud of, learning, or planning.</span></div>' +
      (edit ? existing : '<div class="field"><label for="po-media">Photo or video (optional)</label><input class="input file-input" id="po-media" name="media" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" data-media-input><span class="hint">Shown here as a preview only. Nothing is uploaded. Photos up to 10 MB, videos up to 25 MB.</span><p id="media-msg" class="small error-text" aria-live="polite"></p></div>') +
      '<div class="field"><label for="po-vis">Who can see it</label><select class="input" id="po-vis" name="visibility" data-audience-select>' + vis + '</select></div>' +
      audienceFields(p && p.audience) +
      '<div class="checkbox"><input id="po-ack" name="ack" type="checkbox"' + (edit ? ' checked' : '') + '><div><label for="po-ack">This post contains no bank balances, salaries, expenses, transactions, savings amounts or household reports.</label></div></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt12"><button class="btn btn-primary" type="submit">' + (edit ? 'Save changes' : 'Post to Circle') + '</button><a class="btn btn-secondary" href="#/circle">Cancel</a></div></form></div>' +
      '<aside class="preview-pane" aria-label="Preview"><p class="eyebrow">Preview</p><div id="post-preview">' + (p ? Y.postCard(p) : '<p class="small muted">Your preview appears here as you write.</p>') + '</div></aside></div>';
  }
  S.circleNew = function () {
    if (!Y.canPostCircle()) return Y.unavailable('Posting is turned off', 'Your role, or the household’s Circle setting, doesn’t allow posting right now.');
    return composer(null, false);
  };
  S.circleEdit = function (id) {
    var p = Y.find(circle().posts, id);
    if (!p || p.authorId !== 'self') return Y.unavailable('Not available', 'Only your own posts can be edited.');
    return composer(p, true);
  };

  /* ---------- connections ---------- */
  S.circleConnections = function () {
    var c = circle();
    var conns = c.connections.map(function (x) {
      var rm = Y.state.confirm === 'rm:' + x.id;
      return '<div class="list-item static"><span class="avatar av-sand" aria-hidden="true">' + E(x.name.charAt(0)) + '</span><div class="list-main"><div class="list-title">' + E(x.name) + '</div><div class="list-sub">@' + E(x.username) + ' · connected</div></div>' +
        (rm ? '<button class="btn btn-primary btn-small" type="button" data-action="remove-conn-confirm" data-id="' + x.id + '">Remove</button><button class="btn btn-secondary btn-small" type="button" data-action="cancel">Keep</button>'
          : '<button class="btn btn-secondary btn-small" type="button" data-action="remove-conn" data-id="' + x.id + '">Remove</button>') + '</div>';
    }).join('');
    var inv = c.invites.map(function (i) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(i.name) + '</div><div class="list-sub">Wants to connect · @' + E(i.username) + '</div></div>' +
        '<button class="btn btn-primary btn-small" type="button" data-action="accept-inv" data-id="' + i.id + '">Accept</button> <button class="btn btn-secondary btn-small" type="button" data-action="decline-inv" data-id="' + i.id + '">Decline</button></div>';
    }).join('');
    var out = c.outgoing.map(function (o) {
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(o.name) + '</div><div class="list-sub">Request sent · waiting for a reply</div></div>' +
        '<button class="btn btn-secondary btn-small" type="button" data-action="cancel-request" data-id="' + o.id + '">Cancel</button></div>';
    }).join('');
    var canInvite = Y.canPostCircle() || Y.canInvite();
    return '<div class="screen-head"><h1 class="display">Circle</h1><p>Connections happen by invitation only. Nobody is added without a reply.</p></div>' + tabs('connections') +
      '<section class="mt14"><h2 class="h-card-title">Your connections</h2><div class="list">' + (conns || Y.empty('No connections yet', 'Invite someone you trust.')) + '</div></section>' +
      '<section class="mt18"><h2 class="h-card-title">Requests for you</h2><div class="list">' + (inv || Y.empty('No requests waiting', 'Requests you receive appear here.')) + '</div></section>' +
      '<section class="mt18"><h2 class="h-card-title">Requests you sent</h2><div class="list">' + (out || Y.empty('Nothing pending', 'Requests you send appear here until they are answered.')) + '</div></section>' +
      (canInvite ? '<section class="card mt18"><h2 class="h-card-title">Invite someone</h2><form id="form-circle-invite" novalidate>' +
        '<div class="field"><label for="ci-user">Their YUMNAN username</label><input class="input" id="ci-user" name="username" type="text" autocapitalize="none" spellcheck="false" maxlength="24" aria-describedby="ci-hint"><span class="hint" id="ci-hint">The request waits for them to reply. Nothing is sent to a real inbox in this demonstration.</span></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Send request (demo)</button></form></section>' : '');
  };

  /* ---------- profiles ---------- */
  S.circleProfile = function () {
    var me = Y.me(), ach = Y.achievements().filter(function (a) { return a.cur >= a.target; });
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle">Circle</a> / Your profile</p><h1 class="display">Your profile</h1><p>What others see when they visit you in Circle.</p></div>' +
      '<section class="member-profile">' + Y.avatarHtml(me.avatar || 'av-olive', me.name.charAt(0), 'xl') + '<h2 class="h-card-title mt10">' + E(me.name) + '</h2><p class="small muted">@' + E(me.username) + ' · joined ' + E(Y.dateLabel(me.joined)) + '</p>' +
      '<p class="mt10">' + E(me.bio || 'Add a short line about yourself.') + '</p>' +
      '<p class="small mt10">' + (ach.length ? ach.length + ' badge' + (ach.length === 1 ? '' : 's') + ' earned' : 'No badges yet') + '</p></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Edit profile</h2><form id="form-profile" novalidate>' +
      '<div class="field"><label for="pf-name">Display name</label><input class="input" id="pf-name" name="name" type="text" maxlength="40" value="' + E(me.name) + '" required><span class="hint">Shown across your household and Circle.</span></div>' +
      '<div class="field"><label for="pf-bio">About you (optional)</label><textarea class="input textarea" id="pf-bio" name="bio" rows="3" maxlength="160">' + E(me.bio || '') + '</textarea></div>' +
      '<fieldset class="field fieldset"><legend>Profile picture</legend><div class="avatar-picks">' + ['av-olive', 'av-clay', 'av-moss', 'av-sand', 'av-rust', 'av-oat'].map(function (a) {
        return '<label class="avatar-pick"><input type="radio" name="avatar" value="' + a + '"' + (me.avatar === a ? ' checked' : '') + '><span class="avatar ' + a + '" aria-hidden="true">' + E(me.name.charAt(0)) + '</span><span class="sr">' + a.replace('av-', '') + '</span></label>';
      }).join('') + '</div></fieldset><div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Save profile</button></form></section>' +
      '<p class="mt14"><a href="#/circle/privacy">Profile and privacy settings</a></p>';
  };
  S.circleMember = function (id) {
    var m = Y.find(Y.state.data.members, id), c = Y.find(circle().connections, id);
    if (!m && !c) return Y.unavailable('Not available', 'This person isn’t in your Circle.');
    if (m && m.id === Y.me().id) return S.circleProfile();
    var name = m ? m.name : c.name, username = m ? m.username : c.username;
    var ach = m ? Y.achievements(id).filter(function (a) { return a.cur >= a.target; }) : [];
    var posts = circle().posts.filter(function (p) { return p.authorId === id && visiblePost(p); });
    var status = c ? 'Connected' : (circle().outgoing.some(function (o) { return o.id === id; }) ? 'Request sent' : 'Not connected');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/circle/connections">Connections</a> / Profile</p></div>' +
      '<section class="member-profile">' + Y.avatarHtml(m ? m.avatar : 'av-sand', name.charAt(0), 'xl') + '<h1 class="display mt10">' + E(name) + '</h1><p class="small muted">@' + E(username) + (m ? ' · joined ' + E(Y.dateLabel(m.joined)) : '') + ' · ' + E(status) + '</p>' +
      (m && m.bio ? '<p class="mt10">' + E(m.bio) + '</p>' : '') +
      (ach.length ? '<div class="chip-row mt10">' + ach.map(function (a) { return '<span class="chip chip-neutral">' + E(a.name) + '</span>'; }).join('') + '</div>' : '') +
      '<p class="small muted mt10">Only what this person shares is shown here. No financial information is ever part of a profile.</p>' +
      '<div class="row-wrap mt12">' + (c ? '<button class="btn btn-secondary btn-small" type="button" data-action="remove-conn" data-id="' + E(id) + '">Remove connection</button>' : '') +
      '<button class="btn btn-secondary btn-small" type="button" data-action="block" data-id="' + E(id) + '">Block</button></div></section>' +
      '<section class="mt14"><h2 class="h-card-title">Shared posts</h2><div class="stack">' + (posts.map(function (p) { return Y.postCard(p); }).join('') || Y.empty('Nothing shared yet', 'Posts this person shares with connections appear here.')) + '</div></section>';
  };

  /* ---------- privacy, moderation and household Circle settings ---------- */
  function toggle(group, key, label, desc) {
    var on = !!Y.state.data.circle[group][key];
    return '<div class="checkbox setting-row"><button class="switch" type="button" role="switch" aria-checked="' + on + '" data-action="toggle-circle" data-group="' + group + '" data-key="' + key + '"><span class="switch-dot" aria-hidden="true"></span><span class="sr">' + E(label) + '</span></button>' +
      '<div><strong>' + E(label) + '</strong><div class="small muted">' + E(desc) + '</div></div></div>';
  }
  S.circlePrivacy = function () {
    var c = circle();
    var blocked = c.blocked.map(function (id) {
      var n = Y.find(Y.state.data.members, id) || Y.find(c.connections, id);
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(n ? n.name : 'Blocked person') + '</div></div><button class="btn btn-secondary btn-small" type="button" data-action="unblock" data-id="' + id + '">Unblock</button></div>';
    }).join('');
    var muted = c.muted.map(function (id) {
      var n = Y.find(c.connections, id) || Y.find(Y.state.data.members, id);
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(n ? n.name : 'Someone') + '</div><div class="list-sub">Their posts are hidden from your feed</div></div><button class="btn btn-secondary btn-small" type="button" data-action="unmute" data-id="' + id + '">Show again</button></div>';
    }).join('');
    var reported = c.posts.filter(function (p) { return p.reported; });
    var queue = Y.isOwner() ? '<section class="card mt14"><h2 class="h-card-title">Reports to review</h2><p class="small muted mb10">Only the Owner sees the review queue. Reported posts stay hidden until someone decides.</p><div class="stack">' +
      (reported.map(function (p) {
        var a = authorOf(p);
        return '<div class="queue-row"><div class="list-main"><div class="list-title">' + E(a ? a.name : 'Post') + ' · ' + E(KIND[kindOf(p)] || 'Post') + '</div><div class="small muted">' + E((p.text || '').slice(0, 80)) + '</div></div>' +
          '<div class="row-wrap"><button class="btn btn-secondary btn-small" type="button" data-action="post-restore" data-id="' + p.id + '">Restore</button><button class="btn btn-secondary btn-small" type="button" data-action="post-remove" data-id="' + p.id + '">Remove</button></div></div>';
      }).join('') || Y.empty('Nothing to review', 'Reports appear here if someone raises one.')) + '</div></section>' : '';
    var household = Y.isOwner() ? '<section class="card mt14"><h2 class="h-card-title">Household Circle settings</h2><p class="small muted mb10">Owner only. These set how the household uses Circle.</p>' +
      toggle('privacy', 'householdCirclePosting', 'Members can post to Circle', 'Turn off to keep posting to Owners and Admins only.') +
      toggle('privacy', 'reportsHoldPosts', 'Hold reported posts until reviewed', 'Reported posts stay hidden until the Owner decides.') + '</section>' : '';
    return '<div class="screen-head"><h1 class="display">Circle privacy</h1><p>Your choices, in plain words. Nothing is shared without your say-so.</p></div>' + tabs('privacy') +
      '<section class="card mt14"><h2 class="h-card-title">Your profile</h2>' +
      toggle('privacy', 'achievements', 'Share badges with connections', 'Only when you choose to share a badge. Financial details are never included.') +
      toggle('privacy', 'requests', 'Accept connection requests', 'Turn off to stop new requests reaching you.') +
      toggle('privacy', 'discoverable', 'Let people find me by name', 'Off by default. People need your exact username.') + '</section>' +
      household +
      queue +
      '<section class="mt14"><h2 class="h-card-title">Moderation history</h2>' + Y.moderationHistoryHtml() + '</section>' +
      '<section class="mt14"><h2 class="h-card-title">Hidden from your feed</h2><div class="list">' + (muted || Y.empty('Nothing hidden', 'Use “Hide posts” on a post to quiet someone without disconnecting.')) + '</div></section>' +
      '<section class="mt14"><h2 class="h-card-title">Blocked people</h2><div class="list">' + (blocked || Y.empty('Nobody is blocked', 'People you block can’t see or reply to your updates.')) + '</div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Never shared automatically</h2><ul class="stack small"><li>Bank balances, accounts and transactions</li><li>Salaries and income</li><li>Expenses and budgets</li><li>Savings amounts</li><li>Household financial reports</li></ul></section>';
  };
  Y.toggleCircle = function (group, key) { var c = circle(); c[group][key] = !c[group][key]; };
  Y.circleTabs = tabs;
  Y.circleAuthor = authorOf;
})();
