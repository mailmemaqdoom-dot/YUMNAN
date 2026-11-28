/* YUMNAN governance screens (Phase 13): who owns and manages the household, roles, privacy, invitations,
   ownership transfer and departure. Every rule comes from governance.js. Frontend demonstration only. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;
  function nameOf(id) { var m = Y.find(Y.state.data.members, id); return m ? m.name : 'Someone'; }
  function fmt(iso) { return iso ? Y.dateLabel(iso) : ''; }
  function ownerMember() { return Y.state.data.members.filter(function (m) { return m.role === 'Owner' && Y.activeMember(m); })[0]; }
  function sub(active) {
    var links = [['overview', '#/household/governance', 'Overview'], ['roles', '#/household/roles', 'Roles'], ['privacy', '#/household/privacy', 'Privacy'], ['transfer', '#/household/transfer', 'Ownership']];
    return '<nav class="daily-sub" aria-label="Governance sections">' + links.map(function (l) {
      return '<a class="btn btn-small ' + (l[0] === active ? 'btn-primary' : 'btn-secondary') + '" href="' + l[1] + '"' + (l[0] === active ? ' aria-current="page"' : '') + '>' + l[2] + '</a>';
    }).join('') + '</nav>';
  }
  function noticeDemo() { return '<p class="small muted mt10">A demonstration on this device. Real enforcement of these rules needs the backend.</p>'; }

  /* ---------- invitations: every status has a plain label ---------- */
  var INV = { pending: ['Waiting for a reply', 'neutral'], accepted: ['Accepted', 'ok'], declined: ['Declined', 'neutral'], expired: ['Expired', 'neutral'], cancelled: ['Cancelled', 'neutral'], draft: ['Draft', 'neutral'] };
  Y.inviteChip = function (state) {
    var s = Y.inviteStatus ? Y.inviteStatus({ state: state, expiresAt: null }) : state;
    var l = INV[s] || [s, 'neutral'];
    return '<span class="plan-chip plan-chip-' + l[1] + '">' + E(l[0]) + '</span>';
  };
  S.invites = function () {
    var inv = Y.state.data.invitations;
    var groups = [
      ['Waiting for a reply', inv.filter(function (i) { return Y.inviteStatus(i) === 'pending'; })],
      ['Drafts', inv.filter(function (i) { return Y.inviteStatus(i) === 'draft'; })],
      ['Accepted', inv.filter(function (i) { return Y.inviteStatus(i) === 'accepted'; })],
      ['Declined, expired or cancelled', inv.filter(function (i) { return ['declined', 'expired', 'cancelled'].indexOf(Y.inviteStatus(i)) >= 0; })]
    ];
    var body = groups.map(function (g) {
      return '<section class="mt18"><h2 class="h-card-title">' + g[0] + ' <span class="muted small">' + g[1].length + '</span></h2><div class="list">' +
        (g[1].map(function (i) {
          return '<a class="list-item" href="#/household/invites/' + E(i.id) + '"><span class="avatar av-sand" aria-hidden="true">' + E(i.name.charAt(0)) + '</span><div class="list-main"><div class="list-title">' + E(i.name) + '</div>' +
            '<div class="list-sub">' + E(i.role) + ' · ' + E(i.email) + '</div></div>' + Y.inviteChip(Y.inviteStatus(i)) + '</a>';
        }).join('') || '<div class="empty"><p>Nothing here.</p></div>') + '</div></section>';
    }).join('');
    return '<div class="screen-head row"><div><p class="eyebrow"><a href="#/household">Household</a> / Invitations</p><h1 class="display">Invitations</h1><p>Nothing is sent to a real inbox in this demonstration.</p></div>' +
      (Y.canInvite() ? '<a class="btn btn-primary btn-small" href="#/household/invites/new">New invitation</a>' : '') + '</div>' + Y.demoLabel() + body;
  };
  var inviteAcceptPage = S.inviteAccept;
  S.inviteAccept = function (id) {
    var html = inviteAcceptPage(id), i = Y.find(Y.state.data.invitations, id);
    if (!i || Y.inviteStatus(i) !== 'pending') return html;
    return html + '<div class="row-wrap mt10"><button class="btn btn-secondary" type="button" data-action="invite-decline-do" data-id="' + E(id) + '">Decline the invitation</button></div>';
  };

  /* ---------- the overview: who does what, in one place ---------- */
  S.householdGovernance = function () {
    var d = Y.state.data, me = Y.me(), owner = ownerMember(), g = Y.govOf(), t = g.transfer;
    var members = Y.activeMembers().map(function (m) {
      var remove = Y.canRemoveMember(me, m).ok ? '<a class="btn btn-secondary btn-small" href="#/household/members/' + E(m.id) + '/remove">Remove</a>' : '';
      return '<div class="gov-row"><div class="list-main"><div class="list-title">' + E(m.name) + (m.id === me.id ? ' <span class="muted small">(you)</span>' : '') + '</div>' +
        '<div class="small muted">@' + E(m.username) + ' · joined ' + E(fmt(m.joined)) + '</div></div>' + Y.roleChip(m.role) + (remove ? '<div class="gov-row-actions">' + remove + '</div>' : '') + '</div>';
    }).join('');
    var former = d.members.filter(function (m) { return !Y.activeMember(m); }).map(function (m) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(m.name) + '</div><div class="small muted">Was ' + E(m.role) + ' · ' + (m.status === 'left' ? 'left' : 'removed') + ' on ' + E(fmt(m.endedAt)) + '</div><div class="small muted">Their past entries stay in the household history.</div></div></li>';
    }).join('');
    var caps = Y.GOV_CAPS.filter(function (c) { return g.adminCan[c.key]; });
    var transferCard = '';
    if (!t || (t.status !== 'awaiting' && t.status !== 'accepted')) {
      transferCard = '<p class="small muted">No ownership change is in progress.</p>' + (Y.canTransferOwnership(me) ? '<a class="btn btn-secondary btn-small" href="#/household/transfer">Transfer ownership</a>' : '');
    } else if (t.status === 'awaiting') {
      transferCard = '<p><strong>' + E(nameOf(t.toId)) + '</strong> has been asked to take over as Owner. It takes effect only if they accept.</p>' +
        (me.id === t.toId ? '<div class="row-wrap"><button class="btn btn-primary btn-small" type="button" data-action="transfer-accept-confirm">Accept ownership</button><button class="btn btn-secondary btn-small" type="button" data-action="transfer-decline-confirm">Decline</button></div>' : '') +
        (me.role === 'Owner' ? '<div class="row-wrap mt10"><button class="btn btn-secondary btn-small" type="button" data-action="transfer-cancel-confirm">Cancel this request</button></div>' : '');
    } else {
      transferCard = '<p><strong>' + E(nameOf(t.toId)) + '</strong> accepted on ' + E(fmt(t.acceptedAt)) + '. Ownership moves on <strong>' + E(fmt(t.effectiveAt)) + '</strong>, after a ' + E(t.coolingOffDays) + '-day waiting period.</p>' +
        (me.role === 'Owner' ? '<div class="row-wrap mt10"><button class="btn btn-secondary btn-small" type="button" data-action="transfer-cancel-confirm">Cancel before it takes effect</button></div>' : '');
    }
    var history = g.history.slice(0, 12).map(function (h) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(h.text) + '</div><div class="small muted">' + E(fmt(h.at)) + '</div></div></li>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Governance</p><h1 class="display">Who does what</h1>' +
      '<p>Being part of a household doesn’t mean seeing everything in it. Here is who owns it, who manages it, and what each role can do.</p></div>' + sub('overview') + Y.demoLabel() +
      '<section class="card mt14" aria-labelledby="gv-owner"><h2 class="h-card-title" id="gv-owner">Owner</h2><p>' + E(owner ? owner.name : 'No Owner') + (me.role === 'Owner' ? ' · you' : '') + '</p>' +
        '<p class="small muted">The Owner sets up the household, manages privacy and ownership, and can change anyone’s role. Ownership moves only through a transfer that the new Owner accepts.</p></section>' +
      '<section class="card mt14" aria-labelledby="gv-transfer"><h2 class="h-card-title" id="gv-transfer">Ownership transfer</h2>' + transferCard + '</section>' +
      '<section class="mt14" aria-labelledby="gv-members"><h2 class="h-card-title" id="gv-members">Members</h2><div class="gov-list">' + members + '</div>' +
        (former ? '<h3 class="h-card-title mt14">Left or removed</h3><ul class="list">' + former + '</ul>' : '') + '</section>' +
      '<section class="card mt14" aria-labelledby="gv-admin"><h2 class="h-card-title" id="gv-admin">What Admins can do</h2>' +
        (caps.length ? '<ul class="stack small">' + caps.map(function (c) { return '<li><strong>' + E(c.label) + '</strong> — ' + E(c.explain) + '</li>'; }).join('') + '</ul>' : '<p class="small muted">Admins can’t change anything unless the Owner allows it.</p>') +
        '<p class="small muted mt10">Admins can never transfer ownership, remove the Owner or change the Owner’s role.</p></section>' +
      '<section class="mt14" aria-labelledby="gv-hist"><h2 class="h-card-title" id="gv-hist">Membership history</h2>' + (history ? '<ul class="list">' + history + '</ul>' : '<p class="small muted">Changes to roles, membership and ownership appear here.</p>') + '</section>' +
      '<div class="row-wrap mt18">' + (Y.canLeave(me).ok ? '<a class="btn btn-secondary btn-small" href="#/household/leave">Leave this household</a>' : '') + '</div>' + noticeDemo();
  };

  /* ---------- roles: Owner-only, reviewed before applied ---------- */
  S.householdRoles = function () {
    if (!Y.canChangePermissions()) return Y.unavailable('Only the Owner manages roles', 'Ask the Owner if you need a change.');
    var g = Y.govOf(), me = Y.me();
    var caps = Y.GOV_CAPS.map(function (c) {
      return '<div class="checkbox"><input id="cap-' + c.key + '" name="cap" type="checkbox" value="' + c.key + '"' + (g.adminCan[c.key] ? ' checked' : '') + '><div><label for="cap-' + c.key + '">' + E(c.label) + '</label><div class="small muted">' + E(c.explain) + '</div></div></div>';
    }).join('');
    var roles = Y.activeMembers().filter(function (m) { return m.role !== 'Owner'; }).map(function (m) {
      return '<div class="field"><label for="role-' + E(m.id) + '">' + E(m.name) + ' (now ' + E(m.role) + ')</label><select class="input" id="role-' + E(m.id) + '" name="role-' + E(m.id) + '">' +
        ['Admin', 'Member', 'Viewer'].map(function (r) { return '<option' + (r === m.role ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></div>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/governance">Governance</a> / Roles</p><h1 class="display">Roles and permissions</h1>' +
      '<p>You are the Owner, ' + E(me.name) + '. Choose what Admins can do, and each person’s role. You’ll review every change before it applies.</p></div>' + sub('roles') + Y.demoLabel() +
      '<form id="form-roles" novalidate><section class="card mt14"><h2 class="h-card-title">What Admins can do</h2><div class="stack">' + caps + '</div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Roles</h2><p class="small muted mb10">Owner’s role changes only through an ownership transfer.</p>' + roles + '</section>' +
      '<div id="form-message" aria-live="polite" class="mt10"></div><div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Review changes</button><a class="btn btn-secondary" href="#/household/governance">Cancel</a></div></form>';
  };
  Y.submitRoles = function (form, message) {
    var g = Y.govOf(), adminCan = {}, changes = [];
    Y.GOV_CAPS.forEach(function (c) {
      var el = form.querySelector('#cap-' + c.key);
      adminCan[c.key] = !!(el && el.checked);
      if (adminCan[c.key] !== !!g.adminCan[c.key]) changes.push({ kind: 'cap', label: c.label, to: adminCan[c.key] });
    });
    var roles = [];
    Y.activeMembers().filter(function (m) { return m.role !== 'Owner'; }).forEach(function (m) {
      var el = form.querySelector('#role-' + m.id);
      if (el && el.value !== m.role) { roles.push({ id: m.id, name: m.name, from: m.role, to: el.value }); changes.push({ kind: 'role', label: m.name, from: m.role, to: el.value }); }
    });
    if (!changes.length) return message(form, 'error', 'Nothing has changed yet.');
    Y.state.govDraft = { kind: 'roles', adminCan: adminCan, roles: roles, changes: changes };
    Y.state.sheet = { kind: 'gov-confirm' };
    return Y.route();
  };

  /* ---------- privacy: Owner-only, with an explanation beside each setting ---------- */
  S.householdPrivacy = function () {
    if (!Y.canManagePrivacy()) return Y.unavailable('Only the Owner manages privacy', 'Members see what the Owner has chosen to share.');
    var p = Y.state.data.privacy, g = Y.govOf();
    function radios(name, value, options) {
      return options.map(function (o) {
        return '<div class="checkbox"><input id="' + name + '-' + o[0] + '" name="' + name + '" type="radio" value="' + o[0] + '"' + (value === o[0] ? ' checked' : '') + '><div><label for="' + name + '-' + o[0] + '">' + E(o[1]) + '</label><div class="small muted">' + E(o[2]) + '</div></div></div>';
      }).join('');
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/governance">Governance</a> / Privacy</p><h1 class="display">Household privacy</h1>' +
      '<p>Choose what members can see. Private money stays private unless you decide otherwise, and every change is reviewed first.</p></div>' + sub('privacy') + Y.demoLabel() +
      '<form id="form-privacy" novalidate>' +
      '<section class="card mt14"><h2 class="h-card-title">Transactions</h2><p class="small muted mb10">Members always see their own entries. This setting is about everyone else’s.</p>' +
        radios('memberTransactions', p.memberTransactions, [['own', 'Own entries only', 'Members see only what they recorded. This is the default.'], ['household', 'Everyone’s entries', 'Members can see every entry in the household. Viewers never see entries.']]) + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Spending Plans</h2>' +
        radios('planVisibility', p.planVisibility, [['own', 'Own plan only', 'Members see only their own plan and its requests.'], ['household', 'Everyone’s plans', 'Members can see each other’s plan summaries. Requests stay private.']]) + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Savings goals</h2>' +
        radios('savingsVisibility', p.savingsVisibility, [['owner-admins', 'Owner and Admins', 'Members and Viewers see household totals only.'], ['everyone', 'Everyone, including members', 'Members can see each goal. Viewers still see totals only.']]) + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Household activity</h2><div class="checkbox"><input id="membersSeeActivity" name="membersSeeActivity" type="checkbox"' + (p.membersSeeActivity ? ' checked' : '') + '><div><label for="membersSeeActivity">Members can see shared activity</label><div class="small muted">Shared events like “Riya recorded an expense”. Private entry details never appear.</div></div></div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Ownership waiting period</h2><div class="field"><label for="coolingOffDays">Days between acceptance and ownership changing</label><input class="input" id="coolingOffDays" name="coolingOffDays" type="number" min="0" max="30" value="' + E(g.coolingOffDays) + '"><span class="hint">A demonstration default of 7 days. You can set it from 0 to 30.</span></div></section>' +
      '<div id="form-message" aria-live="polite" class="mt10"></div><div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Review changes</button><a class="btn btn-secondary" href="#/household/governance">Cancel</a></div></form>';
  };
  Y.submitPrivacy = function (form, message) {
    var v = {
      memberTransactions: (form.querySelector('input[name="memberTransactions"]:checked') || {}).value,
      planVisibility: (form.querySelector('input[name="planVisibility"]:checked') || {}).value,
      savingsVisibility: (form.querySelector('input[name="savingsVisibility"]:checked') || {}).value,
      membersSeeActivity: !!form.querySelector('#membersSeeActivity').checked,
      coolingOffDays: form.querySelector('#coolingOffDays').value
    };
    var check = Y.canManagePrivacy();
    if (!check) return message(form, 'error', 'Only the Owner can change privacy settings.');
    var p = Y.state.data.privacy, before = { memberTransactions: p.memberTransactions, planVisibility: p.planVisibility, savingsVisibility: p.savingsVisibility, membersSeeActivity: p.membersSeeActivity, coolingOffDays: Y.govOf().coolingOffDays };
    var changes = Object.keys(v).filter(function (k) { return String(v[k]) !== String(before[k]); });
    if (!changes.length) return message(form, 'error', 'Nothing has changed yet.');
    Y.state.govDraft = { kind: 'privacy', values: v, changes: changes.map(function (k) { return { kind: 'privacy', label: k, to: v[k] }; }) };
    Y.state.sheet = { kind: 'gov-confirm' };
    return Y.route();
  };

  Y.govConfirmHtml = function (draft) {
    if (!draft) return '';
    var lines = draft.changes.map(function (c) {
      if (c.kind === 'cap') return '<li>Admins: ' + E(c.label) + ' — ' + (c.to ? 'allowed' : 'not allowed') + '</li>';
      if (c.kind === 'role') return '<li>' + E(c.label) + ': ' + E(c.from) + ' → ' + E(c.to) + '</li>';
      return '<li>' + E(c.label.replace(/([A-Z])/g, ' $1').toLowerCase()) + ': ' + E(String(c.to)) + '</li>';
    }).join('');
    var consequence = draft.kind === 'roles' && draft.roles.some(function (r) { return r.to === 'Viewer'; }) ?
      '<p class="small muted mt10">A Viewer sees household totals only, and loses access to individual entries straight away.</p>' : '';
    return '<h2 class="sheet-title" id="sheet-title">Review these changes?</h2><ul class="stack small">' + lines + '</ul>' + consequence +
      '<p class="small muted mt10">Nothing takes effect until you confirm. Past entries are never changed by this.</p>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="gov-apply">Apply changes</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep as it is</button></div>';
  };

  /* ---------- ownership transfer: request, acceptance, decline, cancel, and what happens next ---------- */
  S.householdTransfer = function () {
    var me = Y.me(), t = Y.govOf().transfer, open = Y.transferOpen();
    var isRecipient = t && t.status === 'awaiting' && me.id === t.toId;
    if (!Y.canTransferOwnership(me) && !isRecipient) return Y.unavailable('Only the Owner can transfer ownership', 'If someone asks you to take over, you’ll see their request here.');
    var head = '<div class="screen-head"><p class="eyebrow"><a href="#/household/governance">Governance</a> / Ownership</p><h1 class="display">Ownership</h1>' +
      '<p>Ownership moves only when the new Owner accepts, and after a waiting period. Nothing changes before then.</p></div>' + sub('transfer') + Y.demoLabel();
    var status = '';
    if (isRecipient) {
      status = '<section class="card mt14"><h2 class="h-card-title">' + E(me.name) + ', you’ve been asked to take over</h2>' +
        '<p>If you accept, you become the Owner on ' + E(fmt(addWait(t))) + '. Until then, ' + E(nameOf(t.fromId)) + ' stays Owner. You can decline at any time before then.</p>' +
        '<p class="small muted">As Owner you’d manage privacy, roles and ownership, and you’d see all household entries.</p>' +
        '<div class="row-wrap mt10"><button class="btn btn-primary" type="button" data-action="transfer-accept-confirm">Accept ownership</button><button class="btn btn-secondary" type="button" data-action="transfer-decline-confirm">Decline</button></div></section>';
    } else if (open && open.status === 'awaiting') {
      status = '<section class="card mt14"><h2 class="h-card-title">Waiting for ' + E(nameOf(open.toId)) + '</h2><p>Asked on ' + E(fmt(open.requestedAt)) + '. It takes effect only if they accept, and then after ' + E(open.coolingOffDays) + ' days.</p>' +
        '<div class="row-wrap mt10"><button class="btn btn-secondary btn-small" type="button" data-action="transfer-cancel-confirm">Cancel this request</button></div></section>';
    } else if (open && open.status === 'accepted') {
      status = '<section class="card mt14"><h2 class="h-card-title">Accepted, waiting period running</h2><p>' + E(nameOf(open.toId)) + ' accepted on ' + E(fmt(open.acceptedAt)) + '. Ownership moves on <strong>' + E(fmt(open.effectiveAt)) + '</strong>.</p>' +
        '<div class="row-wrap mt10"><button class="btn btn-secondary btn-small" type="button" data-action="transfer-cancel-confirm">Cancel before it takes effect</button></div></section>';
    }
    var form = '';
    if (Y.canTransferOwnership(me) && !open) {
      var options = Y.activeMembers().filter(function (m) { return m.role !== 'Owner'; }).map(function (m) { return '<option value="' + E(m.id) + '">' + E(m.name) + ' · ' + E(m.role) + '</option>'; }).join('');
      form = '<section class="card mt14"><h2 class="h-card-title">Ask someone to take over</h2>' +
        (options ? '<form id="form-transfer" novalidate><div class="field"><label for="tr-to">Member</label><select class="input" id="tr-to" name="to">' + options + '</select><span class="hint">Only current members can be asked.</span></div>' +
          '<ul class="stack small"><li>They must accept. You stay the Owner until then.</li><li>After they accept, there is a ' + E(Y.govOf().coolingOffDays) + '-day waiting period.</li><li>You become an Admin, with the Admin permissions you have set.</li><li>Entries, balances and plans are not changed.</li></ul>' +
          '<div class="row-wrap mt10"><button class="btn btn-primary" type="submit">Review request</button></div></form>' : '<p class="small muted">Add another member first. Ownership can only go to someone in the household.</p>') + '</section>';
    }
    var past = Y.govOf().history.filter(function (h) { return h.type === 'transfer'; }).slice(0, 6).map(function (h) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(h.text) + '</div><div class="small muted">' + E(fmt(h.at)) + '</div></div></li>';
    }).join('');
    return head + status + form + (past ? '<section class="mt14"><h2 class="h-card-title">Transfer history</h2><ul class="list">' + past + '</ul></section>' : '') + noticeDemo();
  };
  function addWait(t) { return Y.addDays(Y.isoToday(), t.coolingOffDays); }
  Y.submitTransfer = function (form, message) {
    var to = form.querySelector('#tr-to').value;
    var m = Y.find(Y.state.data.members, to);
    if (!m || !Y.activeMember(m)) return message(form, 'error', 'Choose a current member of this household.');
    Y.state.sheet = { kind: 'confirm', title: 'Ask ' + m.name + ' to take over?', text: 'In this demonstration nobody is notified: they must be selected on this device and accept first. Nothing changes until then, and there is a waiting period after they accept.', action: 'transfer-request-do', id: m.id, label: 'Ask ' + m.name };
    return Y.route();
  };

  /* ---------- departure: a clear confirmation of what happens ---------- */
  function consequences(target) {
    return ['They lose access straight away.',
      'Their past entries, transfers and balances stay in the household, exactly as recorded.',
      'An active or paused Spending Plan for them is completed and kept on record.',
      'Any spending requests they have waiting are cancelled.'];
  }
  S.householdDepart = function (id) {
    var target = Y.find(Y.state.data.members, id), me = Y.me();
    var c = target ? Y.canRemoveMember(me, target) : { ok: false, reason: 'That person isn’t in this household.' };
    if (!c.ok) return Y.unavailable('You can’t remove this person', c.reason);
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/governance">Governance</a> / Remove</p><h1 class="display">Remove ' + E(target.name) + '?</h1>' +
      '<p>' + E(target.name) + ' is a ' + E(target.role) + '. Removing them ends their access. It doesn’t delete anything.</p></div>' + Y.demoLabel() +
      '<section class="card mt14"><h2 class="h-card-title">What happens</h2><ul class="stack small">' + consequences(target).map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></section>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary" type="button" data-action="member-remove-confirm" data-id="' + E(id) + '">Remove ' + E(target.name) + '</button><a class="btn btn-secondary" href="#/household/governance">Keep them</a></div>';
  };
  S.householdLeave = function () {
    var me = Y.me(), c = Y.canLeave(me);
    if (!c.ok) return Y.unavailable('You can’t leave yet', c.reason);
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/governance">Governance</a> / Leave</p><h1 class="display">Leave this household?</h1>' +
      '<p>You’ll stop seeing this household. Your past entries stay in its history.</p></div>' + Y.demoLabel() +
      '<section class="card mt14"><h2 class="h-card-title">What happens</h2><ul class="stack small">' + consequences(me).map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul></section>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary" type="button" data-action="household-leave-confirm">Leave household</button><a class="btn btn-secondary" href="#/household/governance">Stay</a></div>';
  };

  /* ---------- Viewers and members: savings detail is restricted by the same rules ---------- */
  var savingsPage = S.savings, goalPage = S.goal;
  S.savings = function () {
    if (Y.canViewGoalDetail()) return savingsPage();
    var s = Y.savingsSummary();
    return '<div class="screen-head"><p class="eyebrow">Savings</p><h1 class="display">Household savings</h1><p>Totals for the household. Individual goals are kept to the Owner and Admins.</p></div>' +
      '<section class="card mt14"><dl class="facts"><dt>Targets</dt><dd>' + E(Y.money(s.target)) + '</dd><dt>Saved</dt><dd>' + E(Y.money(s.saved)) + '</dd><dt>Progress</dt><dd>' + E(s.pct) + '%</dd></dl></section>';
  };
  S.goal = function (id) {
    if (Y.canViewGoalDetail()) return goalPage(id);
    return Y.unavailable('Goal details are private', 'Your household’s savings are shown as totals. The Owner decides who sees each goal.');
  };

  /* ---------- the household page links into governance ---------- */
  Y.governanceCard = function () {
    var me = Y.me(), t = Y.govOf().transfer;
    var note = t && t.status === 'awaiting' && me.id === t.toId ? 'You’ve been asked to take over as Owner. Review it.' : 'Who owns, manages and sees what.';
    return '<section class="card mt22" aria-labelledby="gv-home-title"><div class="card-head"><h2 class="h-card-title" id="gv-home-title">Governance and privacy</h2><a href="#/household/governance">Open</a></div><p class="small muted">' + E(note) + '</p></section>';
  };
})();

// A Viewer’s Money page explains what they can see, rather than implying there is nothing recorded.
(function () {
  'use strict';
  var Y = window.YUMNAN, S = window.YUMNAN.screens;
  var moneyPage = S.money;
  S.money = function (params) {
    var hidden = Y.state.data.transactions.length > 0 && Y.visibleTx().length === 0;
    if (!hidden) return moneyPage(params);
    var t = Y.monthTotals(Y.state.data.transactions);
    return '<div class="screen-head"><p class="eyebrow">Money</p><h1 class="display">Household totals</h1>' +
      '<p>Individual entries are kept to the people who recorded them, the Owner and Admins. Here are the household totals for this month.</p></div>' +
      '<section class="card mt14"><dl class="facts"><dt>Income this month</dt><dd>' + Y.esc(Y.money(t.income)) + '</dd><dt>Spending this month</dt><dd>' + Y.esc(Y.money(t.expense)) + '</dd></dl></section>' +
      '<p class="small muted mt10">Ask the Owner if you need more detail.</p>';
  };
})();
