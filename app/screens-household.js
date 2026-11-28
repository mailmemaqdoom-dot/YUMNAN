/* YUMNAN household management (Phase 3): profile, member directory, permissions, invitations,
   activity, settings and household setup. Demonstration only. Frontend permission checks are not security:
   enforcement arrives with the backend phase. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  var AVATARS = [['av-olive', 'Olive'], ['av-clay', 'Clay'], ['av-moss', 'Moss'], ['av-sand', 'Sand'], ['av-rust', 'Rust'], ['av-oat', 'Oat']];
  var INVITE_LABEL = { draft: 'Draft', sent: 'Sent', pending: 'Pending', accepted: 'Accepted', expired: 'Expired', revoked: 'Revoked' };
  var INVITE_TONE = { draft: 'neutral', sent: '', pending: '', accepted: 'ok', expired: 'neutral', revoked: 'neutral' };
  var EVENT_ICON = { expense: '−', goal: '◎', budget: '◔', permission: '⚑', invite: '✉', achievement: '✦', joined: '+' };

  /* ---------- shared helpers ---------- */
  Y.avatarHtml = function (cls, initial, size) {
    return '<span class="avatar ' + E(cls) + (size ? ' avatar-' + size : '') + '" aria-hidden="true">' + E(initial) + '</span>';
  };
  Y.memberAvatar = function (m, size) { return Y.avatarHtml(m.avatar || 'av-olive', m.name.charAt(0), size); };
  Y.householdAvatar = function (size) {
    var h = Y.state.data.household;
    return Y.avatarHtml(h.avatar || 'av-clay', h.name.replace(/^The /, '').charAt(0), size || 'lg');
  };
  Y.visibleEvents = function () {
    var me = Y.me(), canSee = Y.can('view_activity');
    return Y.state.data.events.filter(function (e) {
      return (e.scope === 'household' && canSee) || e.actor === me.id;
    }).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
  };
  Y.memberEntriesThisMonth = function (id) {
    var p = Y.monthPrefix();
    return Y.state.data.transactions.filter(function (t) { return t.memberId === id && t.date.slice(0, 7) === p; }).length;
  };
  Y.recentActivityFor = function (id) {
    return Y.visibleEvents().filter(function (e) { return e.actor === id; })[0] || null;
  };
  Y.dateOnly = function (iso) { return iso ? Y.dateLabel(iso) : '—'; };
  Y.roleChip = function (role) { return Y.chip(role, role === 'Owner' ? '' : 'neutral'); };
  Y.inviteChip = function (st) { return '<span class="chip' + (INVITE_TONE[st] ? ' chip-' + INVITE_TONE[st] : '') + '">' + E(INVITE_LABEL[st] || st) + '</span>'; };
  Y.demoLabel = function () { return '<span class="demo-tag">Demonstration</span>'; };

  /* ---------- permission summaries ---------- */
  Y.permChanges = function () {
    var saved = Y.state.data.members, draft = Y.state.permDraft || saved, out = [];
    draft.forEach(function (m) {
      var s = Y.find(saved, m.id);
      if (!s || m.role === 'Owner') return;
      if (m.role !== s.role) out.push({ who: m.name, what: 'Role', from: s.role, to: m.role });
      Y.PERMS.forEach(function (p) {
        if (!!m.perms[p.key] !== !!s.perms[p.key]) out.push({ who: m.name, what: p.label, from: s.perms[p.key] ? 'On' : 'Off', to: m.perms[p.key] ? 'On' : 'Off' });
      });
    });
    return out;
  };
  Y.permSummaryHtml = function () {
    var changes = Y.permChanges();
    var list = changes.length
      ? '<ul class="change-list">' + changes.map(function (c) {
          return '<li><span class="change-who">' + E(c.who) + '</span><span class="change-what">' + E(c.what) + '</span><span class="change-ba"><span class="ba-from">' + E(c.from) + '</span> → <span class="ba-to">' + E(c.to) + '</span></span></li>';
        }).join('') + '</ul>'
      : '<p class="small muted">No changes yet. Toggle a permission above to see the before-and-after here.</p>';
    return '<p class="small"><strong>' + changes.length + '</strong> change' + (changes.length === 1 ? '' : 's') + ' waiting to be applied.</p>' + list;
  };
  Y.permGroupsHtml = function (m, editable) {
    return Y.PERM_GROUPS.map(function (g, gi) {
      var items = Y.PERMS.filter(function (p) { return p.group === g.id; });
      var on = items.filter(function (p) { return m.role === 'Owner' || m.perms[p.key]; }).length;
      var rows = items.map(function (p) {
        var checked = m.role === 'Owner' || !!m.perms[p.key];
        var inherited = Y.isInherited(m, p.key);
        var disabled = !editable || m.role === 'Owner';
        return '<div class="perm-row"><div class="perm-main"><input id="pm-' + p.key + '" type="checkbox" data-perm="' + p.key + '" data-member="' + E(m.id) + '"' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + '>' +
          '<div><label for="pm-' + p.key + '">' + E(p.label) + '</label><div class="small muted">' + E(p.desc) + '</div>' +
          '<div class="chip-row">' + (p.sensitive ? '<span class="chip chip-sensitive">Sensitive</span>' : '') +
          (inherited ? '<span class="chip chip-neutral">From role</span>' : '<span class="chip chip-changed">Changed for ' + E(m.name) + '</span>') + '</div></div></div></div>';
      }).join('');
      return '<details class="perm-group"' + (gi === 0 ? ' open' : '') + '><summary><span>' + E(g.title) + '</span><span class="small muted">' + on + ' of ' + items.length + ' on</span></summary>' +
        '<p class="small muted group-hint">' + E(g.hint) + '</p><div class="perm-list">' + rows + '</div></details>';
    }).join('');
  };

  /* ---------- household overview ---------- */
  S.household = function () {
    var h = Y.state.data.household, members = Y.state.data.members;
    var created = Y.dateLabel(h.created);
    var profile = '<section class="household-hero"><div class="hh-top">' + Y.householdAvatar('xl') +
      '<div class="hh-title"><p class="eyebrow">Household</p><h1 class="display">' + E(h.name) + '</h1>' +
      '<p class="hh-ident"><span class="ident-chip">' + E(h.identifier) + '</span> <span class="small">' + E(Y.countryName(h.country)) + ' · ' + E(h.currency) + '</span></p></div></div>' +
      '<dl class="hh-facts"><div><dt>Created</dt><dd>' + E(created) + '</dd></div><div><dt>Members</dt><dd>' + Y.activeMembers().length + '</dd></div>' +
      '<div><dt>Master Currency</dt><dd>' + E(h.currency) + '</dd></div><div><dt>Location</dt><dd>' + E(Y.countryName(h.country)) + '</dd></div></dl>' +
      '<div class="row-wrap mt14">' + (Y.can('manage_settings') ? '<a class="btn btn-secondary btn-small" href="#/household/settings">Household settings</a>' : '') +
      (Y.canInvite() ? '<a class="btn btn-primary btn-small" href="#/household/invites/new">Invite a member</a>' : '') + '</div></section>';
    var dir = '';
    if (Y.can('view_members')) {
      dir = '<section class="mt22"><div class="card-head"><h2 class="h-card-title">Members</h2>' + (Y.isOwner() ? '<a href="#/household/permissions">Permissions</a>' : '') + '</div>' +
        '<div class="member-grid">' + members.filter(Y.activeMember).map(function (m) {
          var total = Y.PERMS.length, n = Y.permCount(m), part = Y.memberEntriesThisMonth(m.id), recent = Y.recentActivityFor(m.id);
          return '<article class="member-card"><header class="member-head">' + Y.memberAvatar(m, 'lg') +
            '<div class="list-main"><div class="member-name">' + E(m.name) + (m.id === Y.me().id ? ' <span class="muted small">(you)</span>' : '') + '</div>' +
            '<div class="small muted">@' + E(m.username) + '</div>' + (Y.relationshipPhrase(m) ? '<div class="small rel">' + E(Y.relationshipPhrase(m)) + '</div>' : '') + '</div>' + Y.roleChip(m.role) + '</header>' +
            '<div class="perm-summary"><div class="small"><strong>' + n + '</strong> of ' + total + ' permissions</div>' + Y.progress(n * 100 / total) + '</div>' +
            (Y.can('view_activity') ? '<p class="small muted">Household participation: ' + part + ' entr' + (part === 1 ? 'y' : 'ies') + ' this month</p>' : '') +
            '<p class="small muted recent">' + (recent ? E(recent.text) + ' · ' + E(Y.dateLabel(recent.at)) : 'No shared activity yet') + '</p>' +
            '<a class="btn btn-secondary btn-small btn-block" href="#/household/member/' + E(m.id) + '">View profile</a></article>';
        }).join('') + '</div></section>';
    }
    var quick = '<section class="mt22 quick-grid">' +
      (Y.canInvite() || Y.isOwner() ? '<a class="action-tile" href="#/household/invites"><span class="action-title">Invitations</span><span class="small muted">Pending, accepted and drafts</span></a>' : '') +
      (Y.can('view_activity') ? '<a class="action-tile" href="#/household/activity"><span class="action-title">Household activity</span><span class="small muted">Shared events you can see</span></a>' : '') +
      '<a class="action-tile" href="#/household/finance"><span class="action-title">Financial settings</span><span class="small muted">Master Currency and rates</span></a>' +
      (Y.isOwner() ? '<a class="action-tile" href="#/household/setup"><span class="action-title">Set up a new household</span><span class="small muted">Guided onboarding (demo)</span></a>' : '') +
      '</section>';
    return '<div class="screen-head"><p class="eyebrow">Demonstration household</p></div>' + profile +
      (Y.can('view_members') ? '' : Y.notice('Your role doesn’t include the member directory. You can still see your own access below.')) +
      dir + quick + Y.myAccessHtml();
  };

  Y.myAccessHtml = function () {
    var me = Y.me(), n = Y.permCount(me);
    var can = Y.PERMS.filter(function (p) { return me.role === 'Owner' || me.perms[p.key]; }).map(function (p) { return p.label; });
    var cannot = Y.PERMS.filter(function (p) { return !(me.role === 'Owner' || me.perms[p.key]); }).map(function (p) { return p.label; });
    return '<section class="card mt22"><h2 class="h-card-title">Your access</h2><p class="small muted">' + E(Y.ROLE_BLURB[me.role]) + '</p>' +
      '<details class="mt10"><summary>What you can do (' + n + ')</summary><ul class="stack small">' + can.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></details>' +
      '<details class="mt8"><summary>What you can’t do (' + cannot.length + ')</summary><ul class="stack small">' + cannot.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></details>' +
      '<p class="small muted mt10">Shown for this demonstration. Real access will be enforced by the server once accounts exist.</p></section>';
  };

  /* ---------- member profile ---------- */
  S.memberProfile = function (id) {
    var m = Y.find(Y.state.data.members, id);
    if (!m) return Y.unavailable('Not found', 'That member isn’t in this household.');
    if (!Y.can('view_members')) return Y.unavailable('Not available for your role', 'The member directory isn’t part of your role.');
    var recent = Y.visibleEvents().filter(function (e) { return e.actor === m.id; }).slice(0, 4);
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Member</p></div>' +
      '<section class="member-profile"><header class="mp-head">' + Y.memberAvatar(m, 'xl') + '<div class="list-main"><h1 class="display">' + E(m.name) + '</h1><p class="small muted">@' + E(m.username) + '</p></div>' + Y.roleChip(m.role) + '</header>' +
      '<p class="small mt10">' + E(Y.ROLE_BLURB[m.role]) + '</p>' +
      '<dl class="facts mt14">' + (Y.relationshipPhrase(m) ? '<dt>Relationship to Household Owner</dt><dd>' + E(Y.relationshipPhrase(m)) + '</dd>' : '') + '<dt>Joined</dt><dd>' + E(Y.dateLabel(m.joined)) + '</dd><dt>Permissions</dt><dd>' + Y.permCount(m) + ' of ' + Y.PERMS.length + '</dd>' +
      (Y.can('view_activity') ? '<dt>Entries this month</dt><dd>' + Y.memberEntriesThisMonth(m.id) + '</dd>' : '') + '</dl></section>' +
      (Y.isOwner() && m.role !== 'Owner' ? '<p class="small mt8"><a href="#/household/member/' + E(m.id) + '/edit">Edit this person’s details</a></p>' : '') + '<section class="card mt14"><div class="card-head"><h2 class="h-card-title">Assigned permissions</h2>' + (Y.isOwner() ? '<a href="#/household/permissions" data-focus="' + E(m.id) + '" class="small">Edit</a>' : '') + '</div>' +
      (m.role === 'Owner' ? '<p class="small muted">The Owner holds every permission.</p>' : '<p class="small muted">' + (Y.isOwner() ? 'Open this in Permissions to change anything.' : 'Only the Owner can change these.') + '</p>') +
      '<div class="perm-readonly">' + Y.permGroupsHtml(m, false) + '</div></section>' +
      '<section class="mt14"><h2 class="h-card-title">Recent shared activity</h2><div class="list">' +
      (recent.length ? recent.map(function (e) { return Y.eventRow(e); }).join('') : Y.empty('Nothing shared yet', 'Activity this person shares with the household appears here.')) + '</div></section>';
  };

  /* ---------- permissions (Owner edits; others see read-only) ---------- */
  S.householdPermissions = function (params) {
    if (!Y.state.permDraft) Y.state.permDraft = JSON.parse(JSON.stringify(Y.state.data.members));
    var draft = Y.state.permDraft, owner = Y.isOwner();
    var focus = Y.find(draft, Y.state.permFocus) || draft[1];
    if (focus.role === 'Owner') focus = draft[1];
    var segs = draft.filter(function (m) { return m.role !== 'Owner'; }).map(function (m) {
      var on = m.id === focus.id, changed = Y.permChanges().some(function (c) { return c.who === m.name; });
      return '<button class="btn btn-small ' + (on ? 'btn-primary' : 'btn-secondary') + '" type="button" data-action="perm-focus" data-id="' + E(m.id) + '" aria-pressed="' + on + '">' + E(m.name) + (changed ? ' •' : '') + '</button>';
    }).join('');
    var roleSel = '<div class="field"><label for="role-' + E(focus.id) + '">Role</label><select class="input" id="role-' + E(focus.id) + '" data-role="' + E(focus.id) + '"' + (owner ? '' : ' disabled') + '>' +
      ['Admin', 'Member', 'Viewer'].map(function (r) { return '<option' + (r === focus.role ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select>' +
      '<span class="hint">' + E(Y.ROLE_BLURB[focus.role]) + ' Changing the role resets this person to that role’s defaults.</span></div>';
    var hasChanges = Y.permChanges().length > 0;
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Permissions</p><h1 class="display">Permissions and roles</h1>' +
      '<p>' + (owner ? 'Choose what each person can see and do. Changes are reviewed before they apply.' : 'Only the Owner can change permissions. This is a read-only view.') + '</p></div>' +
      '<div class="notice"><p class="small"><strong>Owner only:</strong> transfer ownership, delete the household, appoint or remove Admins, change Owner privileges. Admins can’t grant themselves anything.</p></div>' +
      '<div class="seg-people" role="group" aria-label="Choose a member">' + segs + '</div>' +
      '<section class="card mt14"><div class="list-item static pl0">' + Y.memberAvatar(focus) + '<div class="list-main"><div class="list-title">' + E(focus.name) + '</div><div class="list-sub">@' + E(focus.username) + '</div></div>' + Y.roleChip(focus.role) + '</div>' +
        roleSel + '<div class="row-wrap mt8">' + Y.chip(Y.permCount(focus) + ' of ' + Y.PERMS.length + ' on') + (owner && focus.role !== 'Owner' ? '<button class="btn btn-secondary btn-small" type="button" data-action="perm-reset-role" data-id="' + E(focus.id) + '">Reset to role defaults</button>' : '') + '</div></section>' +
      '<section class="mt14">' + Y.permGroupsHtml(focus, owner) + '</section>' +
      '<section class="card mt14" aria-live="polite"><h2 class="h-card-title">Before and after</h2><div id="perm-summary">' + Y.permSummaryHtml() + '</div>' +
        (owner ? '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="perm-review"' + (hasChanges ? '' : ' disabled') + '>Review changes</button><button class="btn btn-secondary btn-small" type="button" data-action="perm-reset"' + (hasChanges ? '' : ' disabled') + '>Discard changes</button></div>' : '') + '</section>' +
      '<p class="small muted mt14">Demonstration only. These permissions are not enforced by a server yet.</p>';
  };
  S.permConfirm = function () {
    var changes = Y.permChanges();
    if (!changes.length) return '<p class="small muted">There are no changes to apply.</p>';
    return '<h2 class="sheet-title" id="sheet-title">Apply ' + changes.length + ' permission change' + (changes.length === 1 ? '' : 's') + '?</h2>' +
      '<ul class="change-list">' + changes.map(function (c) { return '<li><span class="change-who">' + E(c.who) + '</span><span class="change-what">' + E(c.what) + '</span><span class="change-ba"><span class="ba-from">' + E(c.from) + '</span> → <span class="ba-to">' + E(c.to) + '</span></span></li>'; }).join('') + '</ul>' +
      '<p class="small muted mt10">Each person will see a notice if their access changes. Nothing is saved to a real account.</p>' +
      '<div class="checkbox mt14"><input id="perm-ack" type="checkbox"><div><label for="perm-ack">I have checked these changes.</label></div></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="perm-save">Apply in demo</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep editing</button></div>';
  };

  /* ---------- invitations ---------- */
  S.invites = function () {
    var inv = Y.state.data.invitations, groups = [
      ['Waiting for a reply', inv.filter(function (i) { return i.state === 'sent' || i.state === 'pending'; })],
      ['Drafts', inv.filter(function (i) { return i.state === 'draft'; })],
      ['Accepted', inv.filter(function (i) { return i.state === 'accepted'; })],
      ['Expired or revoked', inv.filter(function (i) { return i.state === 'expired' || i.state === 'revoked'; })]
    ];
    var body = groups.map(function (g) {
      return '<section class="mt18"><h2 class="h-card-title">' + g[0] + ' <span class="muted small">' + g[1].length + '</span></h2><div class="list">' +
        (g[1].map(function (i) {
          return '<a class="list-item" href="#/household/invites/' + E(i.id) + '"><span class="avatar av-sand" aria-hidden="true">' + E(i.name.charAt(0)) + '</span><div class="list-main"><div class="list-title">' + E(i.name) + '</div>' +
            '<div class="list-sub">' + E(i.role) + ' · ' + E(i.email) + '</div></div>' + Y.inviteChip(i.state) + '</a>';
        }).join('') || '<div class="empty"><p>Nothing here.</p></div>') + '</div></section>';
    }).join('');
    return '<div class="screen-head row"><div><p class="eyebrow"><a href="#/household">Household</a> / Invitations</p><h1 class="display">Invitations</h1><p>Nothing is sent to a real inbox in this demonstration.</p></div>' +
      (Y.canInvite() ? '<a class="btn btn-primary btn-small" href="#/household/invites/new">New invitation</a>' : '') + '</div>' +
      Y.demoLabel() + body;
  };
  S.inviteNew = function () {
    if (!Y.canInvite()) return Y.unavailable('Not available for your role', 'Only people the Owner allows can send invitations.');
    var roles = Y.isOwner() ? ['Member', 'Viewer', 'Admin'] : ['Member', 'Viewer'];
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/invites">Invitations</a> / New</p><h1 class="display">Invite a member</h1><p>Tell them who you are inviting and what they can do. You can adjust permissions later.</p></div>' +
      Y.demoLabel() +
      '<div class="sheet mt14"><form id="form-invite-new" novalidate>' +
      '<div class="field"><label for="inv-name">Their name</label><input class="input" id="inv-name" name="name" type="text" maxlength="60" required></div>' +
      '<div class="field"><label for="inv-email">Email address</label><input class="input" id="inv-email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="off" required><span class="hint">Used only to send the invitation. Not shown to other members.</span></div>' +
      '<div class="field"><label for="inv-role">Proposed role</label><select class="input" id="inv-role" name="role">' + roles.map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select>' +
        '<span class="hint">' + (Y.isOwner() ? 'Only the Owner can appoint Admins.' : 'Admins can invite Members and Viewers.') + '</span></div>' +
      '<div class="field"><label for="inv-rel">Relationship to Household Owner (optional)</label><select class="input" id="inv-rel" name="relationship"><option value="">Prefer not to say</option>' + Y.RELATIONSHIPS.map(function (r) { return '<option>' + E(r) + '</option>'; }).join('') + '</select><span class="hint">For context only. It never sets permissions.</span></div>' + '<div class="field"><label for="inv-msg">Personal message (optional)</label><textarea class="input textarea" id="inv-msg" name="message" rows="3" maxlength="300"></textarea></div>' +
      '<div class="notice"><p class="small">Starting permissions follow the role. Nothing beyond the role is granted until the Owner sets it.</p></div>' +
      '<div id="form-message" aria-live="polite" class="mt10"></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-secondary" type="submit" name="intent" value="draft">Save as draft</button>' +
      '<button class="btn btn-primary" type="submit" name="intent" value="send">Send invitation (demo)</button></div></form></div>';
  };
  S.inviteDetail = function (id) {
    var i = Y.find(Y.state.data.invitations, id);
    if (!i) return Y.unavailable('Not found', 'That invitation isn’t in the demo.');
    var timeline = [['Created', i.createdAt]];
    if (i.sentAt) timeline.push(['Sent (demo)', i.sentAt]);
    if (i.acceptedAt) timeline.push(['Accepted (demo)', i.acceptedAt]);
    if (i.revokedAt) timeline.push(['Revoked', i.revokedAt]);
    if (i.state === 'expired') timeline.push(['Expired', i.expiresAt]);
    var actions = '';
    if (Y.canInvite()) {
      if (i.state === 'draft') actions += '<button class="btn btn-primary btn-small" type="button" data-action="invite-send" data-id="' + E(id) + '">Send invitation (demo)</button>';
      if (i.state === 'expired' || i.state === 'revoked') actions += '<button class="btn btn-primary btn-small" type="button" data-action="invite-send" data-id="' + E(id) + '">Send again (demo)</button>';
      if (i.state === 'sent' || i.state === 'pending') actions += '<button class="btn btn-secondary btn-small" type="button" data-action="invite-revoke" data-id="' + E(id) + '">Cancel invitation</button>';
    }
    if (i.state === 'sent' || i.state === 'pending') actions += '<a class="btn btn-secondary btn-small" href="#/household/invites/' + E(id) + '/join">Preview what they see</a>';
    if (i.state === 'accepted' && i.memberId) actions += '<a class="btn btn-secondary btn-small" href="#/household/member/' + E(i.memberId) + '">Open member profile</a>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/invites">Invitations</a> / Detail</p><h1 class="display">' + E(i.name) + '</h1><p>' + Y.inviteChip(i.state) + ' Proposed role: ' + E(i.role) + '</p></div>' + Y.demoLabel() +
      '<section class="card mt14"><dl class="facts"><dt>Email</dt><dd>' + E(i.email) + '</dd><dt>Household</dt><dd>' + E(Y.state.data.household.name) + '</dd><dt>Identifier</dt><dd>' + E(Y.state.data.household.identifier) + '</dd><dt>Expires</dt><dd>' + E(i.expiresAt ? Y.dateLabel(i.expiresAt) : 'When sent') + '</dd></dl>' +
      (i.message ? '<blockquote class="invite-msg">' + E(i.message) + '</blockquote>' : '') + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Timeline</h2><ol class="timeline">' + timeline.map(function (t) {
        return '<li><span class="tl-dot" aria-hidden="true"></span><div><div class="list-title">' + E(t[0]) + '</div><div class="small muted">' + E(Y.dateLabel(t[1])) + '</div></div></li>';
      }).join('') + '</ol></section>' +
      (actions ? '<div class="row-wrap mt14">' + actions + '</div>' : '');
  };
  S.inviteRevokeConfirm = function (id) {
    var i = Y.find(Y.state.data.invitations, id);
    return '<h2 class="sheet-title" id="sheet-title">Cancel the invitation to ' + E(i ? i.name : 'this person') + '?</h2>' +
      '<p class="small muted">They won’t be able to join with this invitation. You can send a new one later.</p>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="invite-revoke-confirm" data-id="' + E(id) + '">Cancel invitation</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep it</button></div>';
  };
  S.inviteAccept = function (id) {
    var i = Y.find(Y.state.data.invitations, id);
    if (!i || (i.state !== 'sent' && i.state !== 'pending')) return Y.unavailable('This invitation isn’t open', 'It may have been accepted, expired or cancelled.');
    var preview = Y.PERMS.filter(function (p) { return Y.ROLE_DEFAULTS[i.role][p.key]; }).map(function (p) { return '<li>' + E(p.label) + '</li>'; }).join('');
    return '<div class="join-hero">' + Y.householdAvatar('xl') + '<p class="eyebrow">Invitation preview</p><h1 class="display">Join ' + E(Y.state.data.household.name) + '</h1>' +
      '<p class="small muted">Identifier ' + E(Y.state.data.household.identifier) + ' · invited as ' + E(i.role) + '</p></div>' + Y.demoLabel() +
      (i.message ? '<blockquote class="invite-msg">' + E(i.message) + '</blockquote>' : '') +
      '<section class="card mt14"><h2 class="h-card-title">What you’ll be able to do</h2><ul class="stack small">' + preview + '</ul>' +
      '<p class="small muted mt10">You won’t see other members’ private transactions unless the Owner gives you that permission.</p></section>' +
      '<div class="row-wrap mt14"><a class="btn btn-primary" href="#/household/invites/' + E(id) + '/accept">Accept (demonstration)</a><a class="btn btn-secondary" href="#/household/invites/' + E(id) + '">Back</a></div>';
  };
  S.inviteJoin = function (id) {
    var i = Y.find(Y.state.data.invitations, id);
    if (!i || (i.state !== 'sent' && i.state !== 'pending')) return Y.unavailable('This invitation isn’t open', 'Ask the household to send a new one.');
    var pick = AVATARS.map(function (a, k) {
      return '<label class="avatar-pick"><input type="radio" name="avatar" value="' + a[0] + '"' + (k === 0 ? ' checked' : '') + '><span class="avatar ' + a[0] + '" aria-hidden="true">' + E(i.name.charAt(0)) + '</span><span class="sr">' + a[1] + '</span></label>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow">Welcome</p><h1 class="display">Set up your membership</h1><p>Your own name and username. Other members see these, not your email.</p></div>' + Y.demoLabel() +
      '<div class="sheet mt14"><form id="form-onboard" data-id="' + E(id) + '" novalidate>' +
      '<div class="field"><label for="ob-name">Display name</label><input class="input" id="ob-name" name="name" type="text" maxlength="60" required value="' + E(i.name) + '"></div>' +
      '<div class="field"><label for="ob-user">Username</label><input class="input" id="ob-user" name="username" type="text" autocapitalize="none" spellcheck="false" maxlength="24" required aria-describedby="ob-user-hint"><span class="hint" id="ob-user-hint">3 to 24 letters, numbers, dots or underscores. Must be unique in the household.</span></div>' +
      '<fieldset class="field fieldset"><legend>Profile picture</legend><div class="avatar-picks">' + pick + '</div></fieldset>' +
      '<div class="checkbox"><input id="ob-terms" name="terms" type="checkbox" required><div><label for="ob-terms">I accept the household’s rules and the <a href="#/privacy">privacy notice</a>.</label></div></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<button class="btn btn-primary btn-block" type="submit">Join household (demo)</button></form></div>';
  };

  /* ---------- member details: relationship is optional and never changes permissions ---------- */
  S.memberEdit = function (id) {
    var m = Y.find(Y.state.data.members, id);
    if (!m || !Y.isOwner()) return Y.unavailable('Only the Owner can edit this', 'Member details are managed by the Owner.');
    if (m.role === 'Owner') return Y.unavailable('The Owner’s details', 'Your own details are edited in Settings.');
    var cur = m.relationship || '';
    var known = Y.RELATIONSHIPS.indexOf(cur) >= 0;
    var opts = '<option value="">Prefer not to say</option>' + Y.RELATIONSHIPS.map(function (r) { return '<option' + ((known && cur === r) || (!known && cur && r === 'Other') ? ' selected' : '') + '>' + E(r) + '</option>'; }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/member/' + E(m.id) + '">' + E(m.name) + '</a> / Details</p><h1 class="display">' + E(m.name) + '</h1><p>Only you, as the Owner, can see and change this. It describes the relationship. It never changes what someone can do.</p></div>' +
      '<div class="sheet"><form id="form-member-edit" data-id="' + E(m.id) + '" novalidate>' +
      '<div class="field"><label for="me-rel">Relationship to Household Owner</label><select class="input" id="me-rel" name="relationship">' + opts + '</select><span class="hint">Optional. Choose “Other” to describe it in your own words.</span></div>' +
      '<div class="field" id="me-note-wrap"><label for="me-note">Your own description (optional)</label><input class="input" id="me-note" name="note" type="text" maxlength="40" value="' + E(m.relationshipNote || (known ? '' : cur)) + '" placeholder="For example: Godmother"></div>' +
      '<div class="notice"><p class="small">Permissions are set separately, under Permissions and roles. Relationship is never used to decide access.</p></div>' +
      '<div id="form-message" aria-live="polite"></div><div class="row-wrap mt12"><button class="btn btn-primary" type="submit">Save details</button><a class="btn btn-secondary" href="#/household/member/' + E(m.id) + '">Cancel</a></div></form></div>';
  };
  Y.submitMemberEdit = function (form, message) {
    if (!Y.isOwner()) return message(form, 'error', 'Only the Owner can change this.');
    var m = Y.find(Y.state.data.members, form.getAttribute('data-id'));
    if (!m || m.role === 'Owner') return message(form, 'error', 'This person can’t be changed here.');
    var rel = form.relationship.value, note = form.note.value.trim().slice(0, 40);
    if (rel === 'Other' && !note) return message(form, 'error', 'Add a short description, or choose another option.');
    m.relationship = rel || null;
    m.relationshipNote = rel === 'Other' ? note : null;
    Y.state.data.activity.unshift({ when: 'Just now', text: 'Owner updated ' + m.name + '’s details' });
    Y.flash(Y.COPY.updated);
    return Y.go('#/household/member/' + m.id);
  };

  /* ---------- activity ---------- */
  Y.eventRow = function (e) {
    var actor = Y.find(Y.state.data.members, e.actor);
    return '<div class="list-item static event"><span class="event-ico" aria-hidden="true">' + (EVENT_ICON[e.type] || '•') + '</span><div class="list-main"><div class="list-title">' + E(e.text) + '</div>' +
      '<div class="list-sub">' + E(Y.dateLabel(e.at)) + (actor && e.scope === 'self' ? ' · private to ' + E(actor.name) : '') + '</div></div></div>';
  };
  S.activity = function (params) {
    var filter = (params && params.f) || 'all';
    var list = Y.visibleEvents().filter(function (e) {
      if (filter === 'all') return true;
      if (filter === 'money') return e.type === 'expense';
      if (filter === 'goals') return e.type === 'goal' || e.type === 'budget';
      if (filter === 'people') return e.type === 'joined' || e.type === 'invite';
      if (filter === 'permissions') return e.type === 'permission';
      return true;
    });
    var chips = [['all', 'All'], ['money', 'Money'], ['goals', 'Goals and budgets'], ['people', 'People'], ['permissions', 'Permissions']].map(function (c) {
      return '<a class="btn btn-small ' + (c[0] === filter ? 'btn-primary' : 'btn-secondary') + '" href="#/household/activity?f=' + c[0] + '"' + (c[0] === filter ? ' aria-current="page"' : '') + '>' + c[1] + '</a>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Activity</p><h1 class="display">Household activity</h1><p>Only events you are allowed to see. Amounts and private entries never appear here.</p></div>' +
      '<div class="chip-scroll">' + chips + '</div>' +
      '<div class="list mt14">' + (list.length ? list.map(Y.eventRow).join('') : Y.empty('Nothing to show', Y.can('view_activity') ? 'No events match this filter yet.' : 'Your role doesn’t include shared household activity. Your own events still show here.')) + '</div>';
  };

  /* ---------- household settings ---------- */
  function toggleRow(group, key, label, desc) {
    var on = !!Y.state.data[group][key];
    return '<div class="checkbox setting-row"><button class="switch" type="button" role="switch" aria-checked="' + on + '" data-action="toggle-setting" data-group="' + group + '" data-key="' + key + '"><span class="switch-dot" aria-hidden="true"></span><span class="sr">' + E(label) + '</span></button>' +
      '<div><strong>' + E(label) + '</strong><div class="small muted">' + E(desc) + '</div></div></div>';
  }
  S.householdSettings = function () {
    var h = Y.state.data.household, canEdit = Y.can('manage_settings') || Y.isOwner();
    var pick = AVATARS.map(function (a) {
      return '<label class="avatar-pick"><input type="radio" name="avatar" value="' + a[0] + '"' + (h.avatar === a[0] ? ' checked' : '') + (canEdit ? '' : ' disabled') + '><span class="avatar ' + a[0] + '" aria-hidden="true">' + E(h.name.replace(/^The /, '').charAt(0)) + '</span><span class="sr">' + a[1] + '</span></label>';
    }).join('');
    var identity = '<section class="card"><h2 class="h-card-title">Household identity</h2>' +
      (canEdit ? '' : '<p class="small muted">You can see these settings. Only the Owner, or an Admin given this permission, can change them.</p>') +
      '<form id="form-household-settings" novalidate>' +
      '<div class="field"><label for="hs-name">Household name</label><input class="input" id="hs-name" name="name" type="text" maxlength="40" value="' + E(h.name) + '"' + (canEdit ? '' : ' disabled') + '></div>' +
      '<div class="field"><label for="hs-ident">Household identifier</label><input class="input" id="hs-ident" name="identifier" type="text" maxlength="12" value="' + E(h.identifier) + '"' + (canEdit ? '' : ' disabled') + ' aria-describedby="hs-ident-hint"><span class="hint" id="hs-ident-hint">Letters and numbers, 3 to 12 characters. Shown on invitations.</span></div>' +
      '<fieldset class="field fieldset"><legend>Household picture</legend><div class="avatar-picks">' + pick + '</div></fieldset>' +
      '<div class="field"><span class="field-label">Location</span><p class="small">' + E(Y.countryName(h.country)) + ' · ' + E(h.currency) + ' is the Master Currency</p><a class="small" href="#/household/finance">Change Master Currency</a></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      (canEdit ? '<button class="btn btn-primary btn-small" type="submit">Save household identity (demo)</button>' : '') + '</form></section>';
    var privacy = '<section class="card mt14"><h2 class="h-card-title">Privacy</h2><p class="small muted mb10">Household membership doesn’t give access to everyone’s private information.</p>' +
      toggleRow('privacy', 'membersSeeActivity', 'Members see shared household activity', 'Turn off to limit activity to the Owner.') +
      toggleRow('privacy', 'membersSeeBalances', 'Members see household balances', 'Only people with household-wide balance access see totals in any case.') +
      toggleRow('privacy', 'membersSeeOthersPermissions', 'Members see each other’s permissions', 'Off by default. Permissions are the Owner’s to share.') +
      toggleRow('privacy', 'financeSummaryForAdmins', 'Admins see the household finance summary', 'Admins still need the reports permission for detail.') +
      toggleRow('privacy', 'allowInvites', 'Allow Admins to send invitations', 'Admins only invite when this is on and they have the permission.') +
      toggleRow('privacy', 'circleAchievements', 'Allow badges to be shared to Circle', 'Financial details can never be posted to Circle, whatever this says.') + '</section>';
    var notify = '<section class="card mt14"><h2 class="h-card-title">Notifications</h2>' +
      toggleRow('notify', 'invites', 'Invitation updates', 'When an invitation is accepted, expires or is cancelled.') +
      toggleRow('notify', 'ownEntries', 'Reminders for my entries', 'Gentle reminders to record your own spending.') +
      toggleRow('notify', 'permissionChanges', 'Permission changes', 'When your access changes.') +
      toggleRow('notify', 'weeklySummary', 'Weekly household summary', 'Off by default.') + '</section>';
    var links = '<section class="card mt14"><h2 class="h-card-title">Manage</h2><div class="stack">' +
      '<a class="action-tile" href="#/household/members"><span class="action-title">Members and roles</span><span class="small muted">Profiles and assigned permissions</span></a>' +
      (Y.canInvite() || Y.isOwner() ? '<a class="action-tile" href="#/household/invites"><span class="action-title">Invitation management</span><span class="small muted">Draft, pending, accepted, expired and revoked</span></a>' : '') +
      (Y.can('view_activity') ? '<a class="action-tile" href="#/household/activity"><span class="action-title">Household activity</span><span class="small muted">Visibility follows your permissions</span></a>' : '') + '</div></section>';
    var owner = Y.isOwner() ? '<section class="card mt14 danger-zone"><h2 class="h-card-title">Owner controls</h2><p class="small muted">These are the Owner’s alone. They are demonstrations here.</p><div class="row-wrap mt10">' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="owner-open" data-id="transfer">Transfer ownership</button>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="owner-open" data-id="delete">Delete household</button></div></section>'
      : '<section class="card mt14"><h2 class="h-card-title">Owner controls</h2><p class="small muted">Only the Owner can transfer ownership or delete the household.</p></section>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Settings</p><h1 class="display">Household settings</h1><p>Shared by everyone in ' + E(h.name) + '. Changes here are a demonstration.</p></div>' +
      identity + privacy + notify + links + owner;
  };
  S.ownerConfirm = function (kind) {
    if (kind === 'transfer') return '<h2 class="sheet-title" id="sheet-title">Transfer ownership?</h2><p class="small muted">In a real household, ownership moves to one other member and you become an Admin. This preview shows the steps only and changes nothing.</p>' +
      '<ol class="stack small"><li>Choose the new Owner.</li><li>Both of you confirm.</li><li>The change is recorded in household activity.</li></ol>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="owner-demo" data-id="transfer">Show transfer steps (demo)</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Close</button></div>';
    return '<h2 class="sheet-title" id="sheet-title">Delete this household?</h2><p class="small muted">Deleting removes the household for everyone and cannot be undone. In this preview nothing is deleted.</p>' +
      '<div class="checkbox mt14"><input id="del-ack" type="checkbox"><div><label for="del-ack">I understand this would remove the household for every member.</label></div></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-secondary btn-small" type="button" data-action="owner-demo" data-id="delete">Show deletion steps (demo)</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep household</button></div>';
  };

  /* ---------- household setup (new household, guided) ---------- */
  var SETUP_STEPS = ['Name', 'Location', 'Picture', 'Identifier', 'Master Currency', 'Review'];
  S.setup = function () {
    if (!Y.isOwner()) return Y.unavailable('Only the Owner sets up a household', 'Ask the Owner to change household details.');
    var st = Y.state.setup, step = st.step;
    var progress = '<div class="step-bar" role="progressbar" aria-valuemin="1" aria-valuemax="6" aria-valuenow="' + step + '" aria-label="Setup progress"><span data-pct="' + Math.round(step * 100 / 6) + '"></span></div>' +
      '<p class="small muted">Step ' + step + ' of 6 · ' + E(SETUP_STEPS[step - 1]) + '</p>';
    var body = '';
    if (step === 1) body = '<div class="field"><label for="su-name">Household name</label><input class="input" id="su-name" name="name" type="text" maxlength="40" value="' + E(st.name) + '" required><span class="hint">For example: Magdoom Family, or The Maple Court household.</span></div>';
    if (step === 2) body = Y.comboHtml('su-country', 'Primary country or location', 'country', st.country, 'Where the household is based. You can choose a different currency next.');
    if (step === 3) body = '<fieldset class="field fieldset"><legend>Household picture</legend><div class="avatar-picks">' + AVATARS.map(function (a) {
      return '<label class="avatar-pick"><input type="radio" name="avatar" value="' + a[0] + '"' + (st.avatar === a[0] ? ' checked' : '') + '><span class="avatar ' + a[0] + '" aria-hidden="true">' + E((st.name || 'H').charAt(0)) + '</span><span class="sr">' + a[1] + '</span></label>';
    }).join('') + '</div><span class="hint">Pick a colour now. A photo can be added later in settings.</span></fieldset>';
    if (step === 4) body = '<div class="field"><label for="su-ident">Household identifier</label><input class="input" id="su-ident" name="identifier" type="text" maxlength="12" value="' + E(st.identifier) + '" required><span class="hint">Letters and numbers, 3 to 12 characters. Invitations show it so people know which household they are joining.</span></div>';
    if (step === 5) body = Y.comboHtml('su-currency', 'Master Currency', 'currency', st.currency, 'The currency your household is reported in. Accounts can still use any currency.');
    if (step === 6) body = '<dl class="facts"><dt>Name</dt><dd>' + E(st.name) + '</dd><dt>Location</dt><dd>' + E(Y.countryName(st.country)) + '</dd><dt>Identifier</dt><dd>' + E(st.identifier) + '</dd><dt>Master Currency</dt><dd>' + E(st.currency) + '</dd><dt>Picture</dt><dd>' + E(st.avatar.replace('av-', '')) + '</dd></dl>' +
      '<p class="small muted mt14">Creating the household is a demonstration. Nothing is stored and no account is created.</p>';
    var back = step > 1 ? '<button class="btn btn-secondary" type="button" data-action="setup-back">Back</button>' : '';
    var next = step < 6 ? '<button class="btn btn-primary" type="submit" name="intent" value="next">Continue</button>'
      : '<button class="btn btn-primary" type="submit" name="intent" value="create">Create household and continue</button>';
    return '<div class="screen-head"><p class="eyebrow">New household · demonstration</p><h1 class="display">Set up your household</h1></div>' + progress +
      '<div class="sheet mt14"><form id="form-setup" data-step="' + step + '" novalidate>' + body + '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt14">' + back + next + '</div></form></div>';
  };
  Y.setupInit = function () {
    var h = Y.state.data.household;
    Y.state.setup = { step: 1, name: '', country: h.country, avatar: 'av-clay', identifier: '', currency: h.currency };
  };

  /* ---------- form submissions for household screens ---------- */
  Y.submitSetup = function (form, submitter, message, setError) {
    var st = Y.state.setup, intent = submitter && submitter.value;
    if (st.step === 1) {
      var n = form.querySelector('#su-name') ? form.querySelector('#su-name').value.trim() : '';
      if (n.length < 2) { setError(form, 'su-name', 'Give the household a name.'); return message(form, 'error', Y.COPY.invalid); }
      st.name = n.slice(0, 40);
      if (!st.identifier) st.identifier = st.name.replace(/^The /i, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8);
    } else if (st.step === 2) {
      var c = form.querySelector('#su-country-value').value;
      if (!c) { setError(form, 'su-country', 'Choose a country from the list.'); return message(form, 'error', Y.COPY.invalid); }
      st.country = c;
    } else if (st.step === 3) {
      var pick = form.querySelector('input[name="avatar"]:checked');
      st.avatar = pick ? pick.value : st.avatar;
    } else if (st.step === 4) {
      var id = form.querySelector('#su-ident').value.trim().toUpperCase();
      if (!/^[A-Z0-9]{3,12}$/.test(id)) { setError(form, 'su-ident', 'Use 3 to 12 letters or numbers.'); return message(form, 'error', Y.COPY.invalid); }
      st.identifier = id;
    } else if (st.step === 5) {
      var cur = form.querySelector('#su-currency-value').value;
      if (!cur) { setError(form, 'su-currency', 'Choose a currency from the list.'); return message(form, 'error', Y.COPY.invalid); }
      st.currency = cur;
    }
    if (intent === 'create' || (st.step === 6 && intent !== 'next')) {
      var h = Y.state.data.household;
      h.name = st.name; h.identifier = st.identifier; h.country = st.country; h.avatar = st.avatar;
      if (st.currency !== h.currency) Y.applyMaster(st.currency);
      Y.state.setup = null;
      Y.flash('Household created in the demo. Nothing was saved to a real account.');
      return Y.go('#/home');
    }
    st.step = Math.min(6, st.step + 1);
    return Y.route();
  };

  Y.submitInviteNew = function (form, submitter, message, setError) {
    if (!Y.canInvite()) return message(form, 'error', 'Your role can’t send invitations.');
    var name = form.querySelector('#inv-name').value.trim(), email = form.querySelector('#inv-email').value.trim();
    var bad = false;
    if (!name) { setError(form, 'inv-name', 'Enter their name.'); bad = true; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setError(form, 'inv-email', 'Enter a valid email address.'); bad = true; }
    if (bad) return message(form, 'error', Y.COPY.invalid);
    var role = form.querySelector('#inv-role').value;
    if (role === 'Admin' && !Y.isOwner()) return message(form, 'error', 'Only the Owner can appoint Admins.');
    var send = submitter && submitter.value === 'send';
    var today = Y.isoToday();
    Y.state.data.invitations.unshift({ id: Y.uid('inv'), name: name.slice(0, 60), email: email, role: role, perms: null, relationship: (form.querySelector('#inv-rel') || { value: '' }).value || null, message: form.querySelector('#inv-msg').value.trim().slice(0, 300),
      state: send ? 'sent' : 'draft', createdAt: today, sentAt: send ? today : null, expiresAt: send ? Y.addDays(today, 30) : null });
    Y.flash(send ? 'Invitation sent in the demo. No email was sent.' : 'Draft saved. Nothing was sent.');
    return Y.go('#/household/invites');
  };
  Y.addDays = function (iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  Y.submitJoin = function (form, message, setError) {
    var id = form.getAttribute('data-id'), inv = Y.find(Y.state.data.invitations, id), d = Y.state.data;
    var name = form.querySelector('#ob-name').value.trim(), user = form.querySelector('#ob-user').value.trim().toLowerCase();
    var bad = false;
    if (!name) { setError(form, 'ob-name', 'Enter your display name.'); bad = true; }
    if (!/^[a-z0-9_.]{3,24}$/.test(user)) { setError(form, 'ob-user', 'Use 3 to 24 letters, numbers, dots or underscores.'); bad = true; }
    else if (d.members.some(function (m) { return m.username === user; })) { setError(form, 'ob-user', 'That username is already taken in this household.'); bad = true; }
    if (!form.querySelector('#ob-terms').checked) { setError(form, 'ob-terms', 'Please accept to continue.'); bad = true; }
    if (bad || !inv) return message(form, 'error', Y.COPY.invalid);
    var pick = form.querySelector('input[name="avatar"]:checked');
    var perms = Object.assign({}, Y.ROLE_DEFAULTS[inv.role]);
    var mid = Y.uid('m');
    d.members.push({ id: mid, name: name.slice(0, 60), username: user, role: inv.role, joined: Y.isoToday(), avatar: pick ? pick.value : 'av-sand', perms: perms, relationship: inv.relationship || null });
    inv.state = 'accepted'; inv.acceptedAt = Y.isoToday(); inv.memberId = mid;
    d.events.unshift({ id: Y.uid('e'), at: Y.isoToday(), type: 'joined', actor: mid, scope: 'household', text: name.slice(0, 60) + ' joined the household as ' + inv.role });
    Y.state.viewAs = mid;
    Y.flash('Welcome to the household. You are now viewing as ' + name + ' (demo).');
    return Y.go('#/home');
  };

  Y.submitHouseholdSettings = function (form, message, setError) {
    if (!Y.canEditSettings()) return message(form, 'error', 'Your role can’t change household settings.');
    var name = form.querySelector('#hs-name').value.trim(), ident = form.querySelector('#hs-ident').value.trim().toUpperCase();
    var pick = form.querySelector('input[name="avatar"]:checked');
    var bad = false;
    if (name.length < 2) { setError(form, 'hs-name', 'Enter a household name.'); bad = true; }
    if (!/^[A-Z0-9]{3,12}$/.test(ident)) { setError(form, 'hs-ident', 'Use 3 to 12 letters or numbers.'); bad = true; }
    if (bad) return message(form, 'error', Y.COPY.invalid);
    var h = Y.state.data.household;
    h.name = name.slice(0, 40); h.identifier = ident; if (pick) h.avatar = pick.value;
    Y.flash('Household identity saved in the demo.');
    return Y.route();
  };
})();
