/* YUMNAN Moments, Circle and Daily Hello rules (Phase 15). Logic only; screens are in screens-engage.js.
   - Moments celebrate people and progress. They never carry money amounts, balances or account details.
   - Circle is a private household space. Nothing here is public, and nothing is shared without an explicit action.
   - Moderation belongs to the Owner and anyone the Owner has allowed. Every moderation action is recorded.
   - Notifications are preferences only. No delivery is claimed: this demonstration has no delivery service.
   Frontend demonstration only. Real moderation and delivery need the backend. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.MOMENT_CATEGORIES = [
    { id: 'small-win', label: 'Small win', hint: 'A little step that went well.' },
    { id: 'savings-milestone', label: 'Savings milestone', hint: 'Share the progress, never the balance.' },
    { id: 'household-achievement', label: 'Household achievement', hint: 'Something the household did together.' },
    { id: 'thoughtful-gesture', label: 'Thoughtful gesture', hint: 'Someone looked out for someone else.' },
    { id: 'family-moment', label: 'Family moment', hint: 'A good time shared at home.' },
    { id: 'personal-progress', label: 'Personal progress', hint: 'Growth you are proud of.' },
    { id: 'everyday-appreciation', label: 'Everyday appreciation', hint: 'Thanks for ordinary things.' }
  ];
  Y.momentLabel = function (id) {
    var c = Y.find(Y.MOMENT_CATEGORIES, id);
    return c ? c.label : 'Moment';
  };

  /* ---------- Moments: a category, optional words or a photo, and never money ---------- */
  Y.validateMoment = function (v) {
    var errs = [];
    if (!v.category || !Y.find(Y.MOMENT_CATEGORIES, v.category)) errs.push('Choose a Moment category.');
    if (!v.text && !v.hasMedia) errs.push('Write a few words, or add a photo.');
    if (v.text && Y.FINANCIAL_PATTERN.test(v.text)) errs.push('Moments celebrate people and progress. Please keep money amounts, balances and account details out.');
    return errs;
  };

  /* ---------- Circle: saving, reporting and moderation, each with a record ---------- */
  Y.moderationLog = function (action, postId, reason) {
    var c = Y.state.data.circle;
    c.modLog = c.modLog || [];
    c.modLog.unshift({ id: Y.uid('mod-'), at: Y.isoToday(), action: action, postId: postId, by: Y.me().id, reason: (reason || '').slice(0, 160) });
    if (c.modLog.length > 200) c.modLog.length = 200;
  };
  Y.circlePost = function (id) { return Y.find(Y.state.data.circle.posts, id); };
  Y.circleIsSaved = function (id) { return (Y.state.data.circle.saved || []).indexOf(id) >= 0; };
  // Saving is personal and reversible. It doesn’t tell anyone else.
  Y.circleToggleSave = function (id) {
    var p = Y.circlePost(id);
    if (!p || !Y.circleVisiblePost(p)) return { error: 'That post isn’t available to you.' };
    var c = Y.state.data.circle;
    c.saved = c.saved || [];
    var i = c.saved.indexOf(id);
    if (i >= 0) c.saved.splice(i, 1); else c.saved.unshift(id);
    return { ok: true, saved: i < 0 };
  };
  // Anyone who can see a post can report it. The report holds the post until the Owner decides.
  Y.reportPost = function (id, reason) {
    var p = Y.circlePost(id);
    if (!p || !Y.circleVisiblePost(p)) return { error: 'That post isn’t available to you.' };
    p.reported = true; p.revealed = false;
    Y.moderationLog('reported', id, reason);
    return { ok: true };
  };
  // Moderation: restore, remove, or show a held post. Only people allowed to moderate can do this.
  Y.moderatePost = function (id, action, reason) {
    if (!Y.canModerate()) return { error: 'Your role can’t moderate Circle. The Owner can allow Admins to.' };
    var c = Y.state.data.circle, p = Y.circlePost(id);
    if (!p) return { error: 'That post isn’t in this household.' };
    if (action === 'restored') { p.reported = false; p.revealed = false; }
    else if (action === 'shown') { p.revealed = true; }
    else if (action === 'removed') { c.posts = c.posts.filter(function (x) { return x.id !== id; }); c.saved = (c.saved || []).filter(function (x) { return x !== id; }); }
    else return { error: 'Unknown moderation action.' };
    Y.moderationLog(action, id, reason);
    return { ok: true };
  };

  /* ---------- Daily Hello: sharing to Circle is always explicit and always the person’s own act ---------- */
  Y.dailyShareToCircle = function (itemId) {
    if (!Y.canPostCircle()) return { error: 'Posting to Circle is turned off for your role or in household settings.' };
    var it = Y.dailyItem(itemId);
    if (!it) return { error: 'That Daily Hello isn’t in the library.' };
    var p = {
      id: Y.uid('p'), authorId: 'self', kind: 'tip', text: it.headline + '\n\n' + it.message + '\n\n— shared from Daily Hello',
      when: 'Just now', createdAt: Y.isoToday(), visibility: 'Connections', audience: [], source: 'daily',
      reactions: { love: 0, well: 0, inspired: 0 }, mine: {}, comments: [], commentsOff: false, reported: false
    };
    if (Y.FINANCIAL_PATTERN.test(p.text)) return { error: 'That message can’t be shared to Circle.' };
    Y.state.data.circle.posts.unshift(p);
    return { ok: true, post: p };
  };

  /* ---------- notification preferences: saved as choices, never as delivery ---------- */
  Y.ENGAGE_DEFAULT = { dailyHello: true, moments: true, circle: true, recognition: true, digest: 'off' };
  Y.engagePrefs = function () { return Y.state.data.engage || Y.ENGAGE_DEFAULT; };
  Y.setEngagePrefs = function (v) {
    var out = {
      dailyHello: !!v.dailyHello, moments: !!v.moments, circle: !!v.circle, recognition: !!v.recognition,
      digest: v.digest === 'weekly' ? 'weekly' : 'off'
    };
    if (['off', 'weekly'].indexOf(v.digest) < 0) return { error: 'Choose how often the summary arrives: off or weekly.' };
    Y.state.data.engage = out;
    return { ok: true, prefs: out };
  };

  /* ---------- migration: existing households keep everything, and gain the new fields ---------- */
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    d.circle.saved = d.circle.saved || [];
    d.circle.modLog = d.circle.modLog || [];
    d.engage = d.engage || Object.assign({}, Y.ENGAGE_DEFAULT);
    d.pointAwards.forEach(function (a) { if (a.revoked === undefined) a.revoked = null; });
    var maple = d.household.identifier === 'MAPLE';
    if (maple && !d.circle.posts.some(function (p) { return p.kind === 'moment'; }) && !d.circle.momentSeeded) {
      // Demonstration Moments: they celebrate people and progress, with no amounts.
      d.circle.posts.unshift(
        { id: 'pm-1', authorId: 'm1', kind: 'moment', momentCategory: 'savings-milestone', text: 'The holiday fund has passed the quarter mark. Lovely to watch it grow together.', when: '3 days ago', createdAt: '2026-11-26', visibility: 'Connections', audience: [], reactions: { love: 3, well: 2, inspired: 1 }, mine: {}, comments: [], commentsOff: false, reported: false },
        { id: 'pm-2', authorId: 'm3', kind: 'moment', momentCategory: 'family-moment', text: 'Everyone cooked together on Sunday. Best meal we have had in weeks.', when: '5 days ago', createdAt: '2026-11-24', visibility: 'Connections', audience: [], reactions: { love: 4, well: 1, inspired: 0 }, mine: {}, comments: [], commentsOff: false, reported: false }
      );
      d.circle.momentSeeded = true;
      d.circle.saved = d.circle.saved.length ? d.circle.saved : ['p2'];
      if (!d.circle.modLog.length) d.circle.modLog = [{ id: 'mod-seed-1', at: '2026-11-18', action: 'restored', postId: 'p2', by: 'm1', reason: 'Checked, and kept' }];
    }
    return d;
  };
})();
