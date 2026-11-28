/* YUMNAN Moments and Circle forms (Phase 5). Validation and demonstration state only.
   Media is previewed from the device through a local object URL. It is never uploaded. */
(function () {
  'use strict';
  var Y = window.YUMNAN;
  var MAX_IMG = 10 * 1024 * 1024, MAX_VID = 25 * 1024 * 1024;
  var IMG = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], VID = ['video/mp4', 'video/webm', 'video/quicktime'];

  function people(form) { return [].slice.call(form.querySelectorAll('input[name="people"]:checked')).map(function (x) { return x.value; }); }

  // Reads a chosen local file and returns a preview record, or an error message.
  Y.readMediaFile = function (file) {
    if (!file) return { error: null };
    var isImg = IMG.indexOf(file.type) >= 0, isVid = VID.indexOf(file.type) >= 0;
    if (!isImg && !isVid) return { error: 'That file type isn’t supported. Choose a JPEG, PNG, WebP, GIF, MP4, WebM or MOV file.' };
    if (isImg && file.size > MAX_IMG) return { error: 'Photos need to be 10 MB or smaller.' };
    if (isVid && file.size > MAX_VID) return { error: 'Videos need to be 25 MB or smaller.' };
    return { kind: isImg ? 'image' : 'video', name: file.name.slice(0, 80), url: URL.createObjectURL(file) };
  };
  Y.setPendingMedia = function (rec) {
    if (Y.state.pendingMedia && Y.state.pendingMedia.url) { try { URL.revokeObjectURL(Y.state.pendingMedia.url); } catch (e) { /* already released */ } }
    Y.state.pendingMedia = rec || null;
  };

  // A new post. Financial wording is refused, sharing audience must be explicit, and media must match the type.
  Y.submitPost = function (form, message, setError) {
    var d = Y.state.data, kind = form.kind.value, text = form.text.value.trim(), vis = form.visibility.value, aud = people(form), bad = false;
    var pm = Y.state.pendingMedia || null;
    if (!Y.canPostCircle()) return message(form, 'error', 'Posting is turned off for your role or in household settings.');
    if (!text && !pm) { setError(form, 'po-text', 'Write something, or add a photo or video.'); bad = true; }
    if (text && Y.FINANCIAL_PATTERN.test(text)) { setError(form, 'po-text', 'This looks like financial information. Circle doesn’t allow it.'); bad = true; }
    if (vis === 'Selected people' && !aud.length) { setError(form, 'po-vis', 'Choose at least one person, or pick another option.'); bad = true; }
    if (!form.ack.checked) { setError(form, 'po-ack', 'Please confirm the post contains no financial information.'); bad = true; }
    if (kind === 'image' && (!pm || pm.kind !== 'image')) { setError(form, 'po-media', 'Choose a photo to share, or change the type.'); bad = true; }
    if (kind === 'video' && (!pm || pm.kind !== 'video')) { setError(form, 'po-media', 'Choose a video to share, or change the type.'); bad = true; }
    if (bad) return message(form, 'error', Y.COPY.invalid);
    var finalKind = pm ? pm.kind : kind;
    var momentCategory = null;
    if (kind === 'moment') {
      var mcEl = form.querySelector('#po-moment');
      momentCategory = mcEl ? mcEl.value : null;
      var mErrs = Y.validateMoment({ category: momentCategory, text: text, hasMedia: !!pm });
      if (mErrs.length) { setError(form, 'po-moment', mErrs[0]); return message(form, 'error', Y.COPY.invalid); }
      finalKind = 'moment';
    }
    var id = Y.uid('p');
    d.circle.posts.unshift({ id: id, authorId: 'self', kind: finalKind, text: text, media: pm ? pm.name : undefined, mediaKind: pm ? pm.kind : undefined,
      when: 'Just now', createdAt: Y.isoToday(), momentCategory: momentCategory, visibility: vis, audience: vis === 'Selected people' ? aud : [], reactions: { love: 0, well: 0, inspired: 0 }, mine: {}, comments: [], commentsOff: false, reported: false });
    if (pm) { (Y.state.mediaUrls = Y.state.mediaUrls || {})[id] = pm.url; Y.state.pendingMedia = null; }
    Y.flash('Posted to Circle. Only the people you chose can see it.');
    return Y.go('#/circle');
  };

  Y.submitPostEdit = function (form, message, setError) {
    var p = Y.find(Y.state.data.circle.posts, form.getAttribute('data-id'));
    if (!p || p.authorId !== 'self') return message(form, 'error', 'Only your own posts can be edited.');
    var text = form.text.value.trim(), vis = form.visibility.value, aud = people(form), bad = false;
    if (!text && !p.media) { setError(form, 'po-text', 'Write something to share.'); bad = true; }
    if (text && Y.FINANCIAL_PATTERN.test(text)) { setError(form, 'po-text', 'This looks like financial information. Circle doesn’t allow it.'); bad = true; }
    if (vis === 'Selected people' && !aud.length) { setError(form, 'po-vis', 'Choose at least one person.'); bad = true; }
    if (!form.ack.checked) { setError(form, 'po-ack', 'Please confirm the post contains no financial information.'); bad = true; }
    if (bad) return message(form, 'error', Y.COPY.invalid);
    Object.assign(p, { text: text, visibility: vis, audience: vis === 'Selected people' ? aud : [], edited: true, kind: p.kind });
    Y.flash('Post updated.');
    return Y.go('#/circle/post/' + p.id);
  };

  Y.submitCircleInvite = function (form, message, setError) {
    var c = Y.state.data.circle, u = form.username.value.trim().toLowerCase();
    if (!/^[a-z0-9_.]{3,24}$/.test(u)) { setError(form, 'ci-user', 'Use 3 to 24 letters, numbers, dots or underscores.'); return message(form, 'error', Y.COPY.invalid); }
    if (c.connections.some(function (x) { return x.username === u; })) return message(form, 'info', 'You are already connected with @' + u + '.');
    if (c.outgoing.some(function (x) { return x.username === u; })) return message(form, 'info', 'A request to @' + u + ' is already waiting.');
    c.outgoing.unshift({ id: Y.uid('o'), name: '@' + u, username: u, date: Y.isoToday() });
    Y.flash('Request sent in the demo. It waits for a reply.');
    return Y.route();
  };

  Y.submitProfile = function (form, message, setError) {
    var m = Y.me(), name = form.name.value.trim(), bio = form.bio.value.trim().slice(0, 160);
    var pick = form.querySelector('input[name="avatar"]:checked');
    if (name.length < 2) { setError(form, 'pf-name', 'Enter a display name.'); return message(form, 'error', Y.COPY.invalid); }
    Object.assign(m, { name: name.slice(0, 40), bio: bio, avatar: pick ? pick.value : m.avatar });
    Y.flash('Profile saved on this device.');
    return Y.route();
  };

  // Appreciation: kind words, never amounts. Requires the recognise permission.
  Y.submitRecognise = function (form, message, setError) {
    if (!Y.canRecognise()) return message(form, 'error', 'Your role can’t send appreciation.');
    var msg = form.message.value.trim().slice(0, 200), to = form.to.value, kind = form.kind.value;
    if (msg.length < 3) { setError(form, 'rc-msg', 'Write a short message.'); return message(form, 'error', Y.COPY.invalid); }
    if (Y.FINANCIAL_PATTERN.test(msg)) { setError(form, 'rc-msg', 'Please keep money details out of appreciation.'); return message(form, 'error', Y.COPY.invalid); }
    if (to !== 'household' && to === Y.me().id) return message(form, 'error', 'Choose someone else.');
    Y.state.data.recognitions.unshift({ id: Y.uid('r'), from: Y.me().id, to: to, kind: kind, message: msg, date: Y.isoToday() });
    Y.flash(Y.COPY.recognitionSent);
    return Y.go('#/moments/recognition');
  };
})();
