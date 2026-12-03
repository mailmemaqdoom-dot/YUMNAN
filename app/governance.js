/* YUMNAN household governance (Phase 13). One permission engine for roles, visibility, membership,
   invitations and ownership transfer. Screens and actions ask this module; they don't check roles themselves.

   Rules:
   - Permissions are evaluated in the active household, for the member who is acting in it.
   - Owner: everything, and the only role that can change permissions, privacy and ownership.
   - Admin: only the capabilities the Owner switched on for Admins. Never ownership, never the Owner.
   - Member: their own records, plus what the household privacy settings allow.
   - Viewer: household totals only. Never individual transactions, members’ breakdowns or plan details.
   - Being in a household never grants access to everything in it.
   Frontend demonstration only. Real enforcement needs the backend. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.GOV_CAPS = [
    { key: 'invite', label: 'Send invitations', perm: 'invite', explain: 'Invite people to join. In this demonstration nothing is sent to a real inbox.' },
    { key: 'manageMembers', label: 'Change roles and remove members', perm: 'manage_members', explain: 'Change the role of Members and Viewers, and remove them. Never the Owner.' },
    { key: 'editSettings', label: 'Edit household details', perm: 'manage_settings', explain: 'Change the household name and identifier.' },
    { key: 'manageBudgets', label: 'Manage budgets', perm: 'manage_budgets', explain: 'Create and change household budgets.' },
    { key: 'managePlans', label: 'Manage Spending Plans', perm: null, explain: 'Create, change, pause and complete plans for members.' },
    { key: 'reviewApprovals', label: 'Review spending requests', perm: null, explain: 'Approve or decline requests to spend under a plan.' },
    { key: 'disburseRequests', label: 'Record money handed out', perm: null, explain: 'Record disbursements of approved money requests, and confirm money returned.' },
    { key: 'moderate', label: 'Moderate Circle and Moments', perm: null, explain: 'Hide or remove posts, and review reports.' }
  ];
  Y.GOV_DEFAULT_ADMIN = { invite: false, manageMembers: false, editSettings: false, manageBudgets: true, managePlans: false, reviewApprovals: false, disburseRequests: false, moderate: false };
  Y.GOV_COOLING_OFF_DEFAULT = 7; // demonstration default, configurable by the Owner in privacy settings
  Y.GOV_PRIVACY_DEFAULT = { memberTransactions: 'own', planVisibility: 'own', savingsVisibility: 'owner-admins', membersSeeActivity: true };

  function capOf(key) { return Y.GOV_CAPS.filter(function (c) { return c.key === key; })[0] || null; }
  Y.govOf = function (d) {
    d = d || Y.state.data;
    if (!d.governance) d.governance = { adminCan: Object.assign({}, Y.GOV_DEFAULT_ADMIN), coolingOffDays: Y.GOV_COOLING_OFF_DEFAULT, transfer: null, history: [] };
    return d.governance;
  };
  Y.activeMember = function (m) { return !!m && (!m.status || m.status === 'active'); };
  Y.activeMembers = function (d) { return (d || Y.state.data).members.filter(Y.activeMember); };
  Y.me = function () {
    var d = Y.state.data, m = Y.find(d.members, Y.state.viewAs);
    if (!Y.activeMember(m)) m = Y.activeMembers(d)[0] || d.members[0];
    return m;
  };

  /* ---------- capabilities: the one question every action asks ---------- */
  Y.hasCap = function (key, m) {
    var cap = capOf(key), member = m || Y.me();
    if (!cap || !Y.activeMember(member)) return false;
    if (member.role === 'Owner') return true;
    if (member.role === 'Admin') return !!Y.govOf().adminCan[key];
    return !!(cap.perm && member.perms && member.perms[cap.perm]);
  };
  // The single answer to “may this person do this?”. Governance capabilities are checked by their own rules; their
  // older per-action names map to them; everything else uses the member’s own permission settings.
  var LEGACY_TO_GOV = { manage_budgets: 'manageBudgets', manage_settings: 'editSettings', manage_members: 'manageMembers' };
  Y.allowed = function (key, m) {
    m = m || Y.me();
    var cap = LEGACY_TO_GOV[key] || key;
    var isGov = (Y.GOV_CAPS || []).some(function (c) { return c.key === cap; });
    if (isGov) return Y.hasCap(cap, m);
    return m.role === 'Owner' || !!(m.perms && m.perms[key]);
  };
  Y.canInvite = function (m) { return Y.hasCap('invite', m); };
  Y.canManageMembers = function (m) { return Y.hasCap('manageMembers', m); };
  Y.canEditSettings = function (m) { return Y.hasCap('editSettings', m); };
  Y.canManageBudgets = function (m) { return Y.hasCap('manageBudgets', m); };
  Y.canManagePlans = function (m) { return Y.hasCap('managePlans', m); };
  Y.canReviewRequests = function (m) { return Y.hasCap('reviewApprovals', m); };
  Y.canModerate = function (m) { return Y.hasCap('moderate', m); };
  Y.canChangePermissions = function (m) { var x = m || Y.me(); return Y.activeMember(x) && x.role === 'Owner'; };
  Y.canManagePrivacy = function (m) { var x = m || Y.me(); return Y.activeMember(x) && x.role === 'Owner'; };
  Y.canTransferOwnership = function (m) { var x = m || Y.me(); return Y.activeMember(x) && x.role === 'Owner'; };
  Y.isOwnerNow = function (m) { return !!m && m.role === 'Owner' && Y.activeMember(m); };

  /* ---------- roles: who may change whose role or remove whom ---------- */
  Y.canChangeRole = function (actor, target, newRole) {
    if (!Y.activeMember(actor) || !target || target.role === 'Owner') return { ok: false, reason: 'The Owner’s role can only change through an ownership transfer.' };
    if (['Admin', 'Member', 'Viewer'].indexOf(newRole) < 0) return { ok: false, reason: 'Choose Admin, Member or Viewer.' };
    if (newRole === 'Admin' && actor.role !== 'Owner') return { ok: false, reason: 'Only the Owner can appoint Admins.' };
    if (actor.role === 'Owner') return { ok: true };
    if (actor.role === 'Admin' && Y.hasCap('manageMembers', actor) && ['Member', 'Viewer'].indexOf(target.role) >= 0) return { ok: true };
    return { ok: false, reason: 'Your role can’t change this person’s role.' };
  };
  Y.canRemoveMember = function (actor, target) {
    if (!Y.activeMember(actor) || !Y.activeMember(target)) return { ok: false, reason: 'This person is no longer a member.' };
    if (target.role === 'Owner') return { ok: false, reason: 'The Owner can’t be removed. Transfer ownership first.' };
    if (target.id === actor.id) return { ok: false, reason: 'To leave, use Leave household instead.' };
    if (actor.role === 'Owner') return { ok: true };
    if (actor.role === 'Admin' && Y.hasCap('manageMembers', actor) && ['Member', 'Viewer'].indexOf(target.role) >= 0) return { ok: true };
    return { ok: false, reason: 'Your role can’t remove this person.' };
  };
  Y.canLeave = function (actor) {
    if (!Y.activeMember(actor)) return { ok: false, reason: 'You are not a member of this household.' };
    if (actor.role === 'Owner') return { ok: false, reason: 'The Owner can’t leave yet. Transfer ownership to another member first.' };
    return { ok: true };
  };

  /* ---------- visibility: what a member may see, centrally ---------- */
  Y.canViewTxOf = function (t, m) {
    var who = m || Y.me();
    if (!Y.activeMember(who) || who.role === 'Viewer') return false;
    if (who.role === 'Owner') return true;
    if (t.memberId === who.id) return true;
    if (who.role === 'Admin') return !!(who.perms && who.perms.view_tx);
    return Y.state.data.privacy.memberTransactions === 'household';
  };
  Y.visibleTx = function () {
    return Y.state.data.transactions.filter(function (t) { return Y.canViewTxOf(t); });
  };
  Y.canSeeMemberBreakdown = function (m) { var x = m || Y.me(); return x.role === 'Owner' || x.role === 'Admin'; };
  Y.canViewGoalDetail = function (m) {
    var x = m || Y.me();
    if (x.role === 'Owner' || x.role === 'Admin') return true;
    if (x.role === 'Viewer') return false;
    return Y.state.data.privacy.savingsVisibility === 'everyone';
  };
  Y.canViewPlanOf = function (plan, m) {
    var x = m || Y.me();
    if (!Y.activeMember(x) || x.role === 'Viewer') return false;
    if (x.role === 'Owner' || plan.memberId === x.id) return true;
    if (x.role === 'Admin') return Y.canReviewRequests(x) || Y.canManagePlans(x);
    return Y.state.data.privacy.planVisibility === 'household';
  };
  Y.canViewRequest = function (r, m) {
    var x = m || Y.me();
    return Y.canReviewRequests(x) || r.memberId === x.id;
  };
  // Budgets assigned to one person show that person’s spending, so only Owners and Admins see them in detail.
  Y.canSeeMemberBudgets = function (m) { return Y.canSeeMemberBreakdown(m); };
  Y.activeBudgetsFor = function (m) {
    return Y.state.data.budgets.filter(function (b) {
      return b.status === 'active' && (!b.memberId || Y.canSeeMemberBudgets(m));
    });
  };

  /* ---------- invitations: pending, accepted, declined, expired, cancelled ---------- */
  Y.inviteStatus = function (i) {
    if (i.state === 'revoked') return 'cancelled';
    if ((i.state === 'sent' || i.state === 'pending') && i.expiresAt && i.expiresAt < Y.isoToday()) return 'expired';
    if (i.state === 'sent') return 'pending';
    return i.state;
  };
  Y.inviteCancel = function (id) {
    var i = Y.find(Y.state.data.invitations, id);
    if (!i || !Y.canInvite()) return { error: 'Your role can’t cancel invitations.' };
    if (Y.inviteStatus(i) !== 'pending') return { error: 'Only a pending invitation can be cancelled.' };
    i.state = 'revoked'; i.revokedAt = Y.isoToday();
    Y.govLog('invite', 'Invitation to ' + i.name + ' cancelled');
    return { ok: true };
  };
  Y.inviteDecline = function (id) {
    var i = Y.find(Y.state.data.invitations, id);
    if (!i || Y.inviteStatus(i) !== 'pending') return { error: 'This invitation isn’t open.' };
    i.state = 'declined'; i.declinedAt = Y.isoToday();
    Y.govLog('invite', i.name + ' declined the invitation');
    return { ok: true };
  };

  /* ---------- membership changes, each recorded in the household history ---------- */
  Y.govLog = function (type, text) {
    Y.govOf().history.unshift({ id: Y.uid('gh'), at: Y.isoToday(), type: type, text: text });
  };
  Y.changeRole = function (actor, targetId, newRole) {
    var target = Y.find(Y.state.data.members, targetId);
    var c = Y.canChangeRole(actor, target, newRole);
    if (!c.ok) return { error: c.reason };
    if (target.role === newRole) return { error: 'That is already their role.' };
    var old = target.role;
    target.role = newRole; target.perms = Object.assign({}, Y.ROLE_DEFAULTS[newRole]);
    Y.govLog('role', target.name + ' changed from ' + old + ' to ' + newRole + ' by ' + actor.name);
    return { ok: true };
  };
  // Removal and departure keep every transaction, transfer and balance. Only access ends.
  function endMembership(actor, target, status) {
    target.status = status; target.endedAt = Y.isoToday();
    Y.state.data.plans.forEach(function (p) {
      if (p.memberId === target.id && (p.status === 'active' || p.status === 'paused')) { Y.planSetStatus(p.id, 'completed'); }
    });
    Y.state.data.planRequests.forEach(function (r) { if (r.memberId === target.id && r.status === 'pending') { r.status = 'cancelled'; r.decidedAt = Y.isoToday(); } });
    var owner = Y.state.data.members.filter(function (m) { return m.role === 'Owner' && Y.activeMember(m); })[0];
    if (owner && Y.state.viewAs === target.id) Y.state.viewAs = owner.id;
  }
  Y.removeMember = function (actor, targetId) {
    var target = Y.find(Y.state.data.members, targetId);
    var c = Y.canRemoveMember(actor, target);
    if (!c.ok) return { error: c.reason };
    endMembership(actor, target, 'removed');
    Y.govLog('member', target.name + ' was removed from the household by ' + actor.name + '. Their past entries stay in the history.');
    return { ok: true };
  };
  Y.leaveHousehold = function (actor) {
    var c = Y.canLeave(actor);
    if (!c.ok) return { error: c.reason };
    endMembership(actor, actor, 'left');
    Y.govLog('member', actor.name + ' left the household. Their past entries stay in the history.');
    return { ok: true };
  };

  /* ---------- ownership transfer: explicit acceptance and a cooling-off period ---------- */
  Y.transferOpen = function () {
    var t = Y.govOf().transfer;
    return t && (t.status === 'awaiting' || t.status === 'accepted') ? t : null;
  };
  Y.transferRequest = function (actor, toId) {
    if (!Y.canTransferOwnership(actor)) return { error: 'Only the current Owner can transfer ownership.' };
    var to = Y.find(Y.state.data.members, toId);
    if (!to || !Y.activeMember(to)) return { error: 'Choose a current member of this household.' };
    if (to.id === actor.id || to.role === 'Owner') return { error: 'Ownership can only go to another member.' };
    if (Y.transferOpen()) return { error: 'A transfer is already in progress. Cancel it first, or wait for it to finish.' };
    var g = Y.govOf(), today = Y.isoToday();
    g.transfer = { id: Y.uid('tr-'), fromId: actor.id, toId: to.id, status: 'awaiting', requestedAt: today, acceptedAt: null,
      effectiveAt: null, completedAt: null, coolingOffDays: g.coolingOffDays };
    Y.govLog('transfer', actor.name + ' asked ' + to.name + ' to take over as Owner. It waits for ' + to.name + ' to accept.');
    return { ok: true, transfer: g.transfer };
  };
  Y.transferAccept = function (actor) {
    var t = Y.govOf().transfer;
    if (!t || t.status !== 'awaiting') return { error: 'There is no transfer waiting for an answer.' };
    if (actor.id !== t.toId) return { error: 'Only the person being asked can accept ownership.' };
    var today = Y.isoToday();
    t.status = 'accepted'; t.acceptedAt = today; t.effectiveAt = Y.addDays(today, t.coolingOffDays);
    Y.govLog('transfer', actor.name + ' accepted ownership. It takes effect on ' + Y.dateLabel(t.effectiveAt) + '.');
    return { ok: true, transfer: t };
  };
  Y.transferDecline = function (actor) {
    var t = Y.govOf().transfer;
    if (!t || t.status !== 'awaiting') return { error: 'There is no transfer waiting for an answer.' };
    if (actor.id !== t.toId) return { error: 'Only the person being asked can decline.' };
    t.status = 'declined';
    Y.govLog('transfer', actor.name + ' declined ownership. The Owner stays as it is.');
    return { ok: true };
  };
  Y.transferCancel = function (actor) {
    var t = Y.transferOpen();
    if (!t) return { error: 'There is no transfer to cancel.' };
    if (!Y.canTransferOwnership(actor)) return { error: 'Only the current Owner can cancel a transfer.' };
    t.status = 'cancelled';
    Y.govLog('transfer', 'The ownership transfer was cancelled by ' + actor.name + '.');
    return { ok: true };
  };
  // Applies an accepted transfer once its cooling-off period has passed. Runs on every screen change, idempotently.
  Y.processGovernance = function (today) {
    today = today || Y.isoToday();
    var t = Y.govOf().transfer;
    if (!t || t.status !== 'accepted' || today < t.effectiveAt) return false;
    var from = Y.find(Y.state.data.members, t.fromId), to = Y.find(Y.state.data.members, t.toId);
    if (!from || !to || !Y.activeMember(to)) { t.status = 'cancelled'; return false; }
    from.role = 'Admin'; from.perms = Object.assign({}, Y.ROLE_DEFAULTS.Admin);
    to.role = 'Owner'; to.perms = Object.assign({}, Y.ROLE_DEFAULTS.Owner);
    t.status = 'completed'; t.completedAt = today;
    Y.govLog('transfer', to.name + ' is now the Owner. ' + from.name + ' continues as an Admin.');
    return true;
  };

  /* ---------- privacy and governance settings: Owner only, saved as one change ---------- */
  Y.applyPrivacy = function (actor, values) {
    if (!Y.canManagePrivacy(actor)) return { error: 'Only the Owner can change privacy settings.' };
    var p = Y.state.data.privacy;
    if (['own', 'household'].indexOf(values.memberTransactions) < 0) return { error: 'Choose how members see transactions.' };
    if (['own', 'household'].indexOf(values.planVisibility) < 0) return { error: 'Choose how members see Spending Plans.' };
    if (['owner-admins', 'everyone'].indexOf(values.savingsVisibility) < 0) return { error: 'Choose who sees savings goals.' };
    // A missing value keeps the current waiting period; anything else must be a whole number of days from 0 to 30.
    var cool = values.coolingOffDays === undefined ? Y.govOf().coolingOffDays : Math.round(Number(values.coolingOffDays));
    if (!(cool >= 0 && cool <= 30)) return { error: 'The waiting period for ownership must be between 0 and 30 days.' };
    p.memberTransactions = values.memberTransactions; p.planVisibility = values.planVisibility;
    p.savingsVisibility = values.savingsVisibility; p.membersSeeActivity = !!values.membersSeeActivity;
    Y.govOf().coolingOffDays = cool;
    Y.govLog('privacy', 'Household privacy settings were updated by ' + actor.name + '.');
    return { ok: true };
  };
  Y.applyAdminPermissions = function (actor, adminCan) {
    if (!Y.canChangePermissions(actor)) return { error: 'Only the Owner can change what Admins can do.' };
    var g = Y.govOf(), changed = false;
    Y.GOV_CAPS.forEach(function (c) {
      var next = !!adminCan[c.key];
      if (next !== !!g.adminCan[c.key]) changed = true;
      g.adminCan[c.key] = next;
    });
    if (changed) Y.govLog('permissions', 'Admin permissions were updated by ' + actor.name + '.');
    return { ok: true };
  };

  /* ---------- migration: existing demonstrations keep their people, and gain the governance record ---------- */
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    var g = Y.govOf(d);
    d.members.forEach(function (m) { if (!m.status) m.status = 'active'; if (m.endedAt === undefined) m.endedAt = null; });
    d.privacy = Object.assign({}, Y.GOV_PRIVACY_DEFAULT, d.privacy || {});
    if (g.history === undefined) g.history = [];
    if (g.transfer === undefined) g.transfer = null;
    if (d.household.identifier === 'PARENTS' && !g.transfer && !g.seededTransfer) {
      // The Parents’ household has a transfer waiting for Alex to answer: a realistic state to review.
      g.transfer = { id: 'tr-parents-1', fromId: 'k1', toId: 'k2', status: 'awaiting', requestedAt: '2026-11-20', acceptedAt: null,
        effectiveAt: null, completedAt: null, coolingOffDays: g.coolingOffDays };
      g.history.unshift({ id: 'gh-p1', at: '2026-11-20', type: 'transfer', text: 'Grace asked Alex to take over as Owner. It waits for Alex to accept.' });
      g.seededTransfer = true;
    }
    if (d.household.identifier === 'MAPLE' && !d.members.some(function (m) { return m.id === 'm5'; }) && g.history.length === 0) {
      d.members.push({ id: 'm5', name: 'Noor', username: 'noor.s', role: 'Member', joined: '2026-05-02', avatar: 'av-rust', perms: Object.assign({}, Y.ROLE_DEFAULTS.Member), relationship: 'Friend', status: 'left', endedAt: '2026-10-30' });
      g.history.push({ id: 'gh-m1', at: '2026-10-30', type: 'member', text: 'Noor left the household. Their past entries stay in the history.' });
      g.history.push({ id: 'gh-m0', at: '2026-05-02', type: 'member', text: 'Noor joined as a Member.' });
    }
    return d;
  };
  // Budgets assigned to one person are shown only where that person's spending may be seen.
  Y.activeBudgets = function () { return Y.activeBudgetsFor(Y.me()); };
})();
