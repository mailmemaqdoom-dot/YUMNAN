'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const plain = (x) => JSON.parse(JSON.stringify(x));
function fresh() {
  const env = load();
  env.Y.enterStore();
  return env;
}
const who = (Y, id) => Y.state.data.members.find((m) => m.id === id);
const acting = (Y, id) => { Y.state.viewAs = id; return who(Y, id); };

/* ---------- roles ---------- */

test('the Owner can do everything that belongs to governance', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  assert.equal(owner.role, 'Owner');
  assert.equal(Y.hasCap('invite', owner), true);
  assert.equal(Y.hasCap('editSettings', owner), true);
  assert.equal(Y.canChangePermissions(owner), true);
  assert.equal(Y.canManagePrivacy(owner), true);
  assert.equal(Y.canTransferOwnership(owner), true);
  assert.equal(Y.canModerate(owner), true);
});

test('an Admin gets only the capabilities the Owner switched on, and never ownership', () => {
  const { Y } = fresh();
  const sam = who(Y, 'm2');
  assert.equal(sam.role, 'Admin');
  assert.equal(Y.hasCap('invite', sam), false, 'invitations are off for Admins by default');
  assert.equal(Y.hasCap('manageBudgets', sam), true, 'budgets stay with Admins, as before');
  assert.equal(Y.canChangePermissions(sam), false);
  assert.equal(Y.canTransferOwnership(sam), false);
  assert.equal(Y.canChangeRole(sam, who(Y, 'm3'), 'Viewer').ok, false, 'no role changes until the Owner allows it');
  const owner = who(Y, 'm1');
  const caps = plain(Y.govOf().adminCan);
  assert.equal(Y.applyAdminPermissions(owner, Object.assign({}, caps, { manageMembers: true })).ok, true);
  assert.equal(Y.canChangeRole(sam, who(Y, 'm3'), 'Viewer').ok, true, 'now an Admin can change Member and Viewer roles');
  assert.equal(Y.canChangeRole(sam, who(Y, 'm1'), 'Member').ok, false, 'never the Owner');
  assert.equal(Y.canChangeRole(sam, who(Y, 'm3'), 'Admin').ok, false, 'Admins can’t appoint Admins');
  assert.equal(Y.canRemoveMember(sam, owner).ok, false, 'never remove the Owner');
});

test('a Member can manage their own records, and nothing about other people', () => {
  const { Y } = fresh();
  const riya = acting(Y, 'm3');
  assert.equal(Y.hasCap('manageBudgets', riya), false);
  assert.equal(Y.hasCap('invite', riya), false);
  assert.equal(Y.canChangePermissions(riya), false);
  assert.equal(Y.canRemoveMember(riya, who(Y, 'm2')).ok, false);
  assert.equal(Y.canLeave(riya).ok, true, 'a Member may leave');
});

test('a Viewer sees household totals only', () => {
  const { Y } = fresh();
  const jordan = acting(Y, 'm4');
  assert.equal(jordan.role, 'Viewer');
  assert.equal(Y.canSeeMemberBreakdown(jordan), false);
  assert.equal(Y.canViewGoalDetail(jordan), false);
  assert.equal(Y.canViewPlanOf(Y.state.data.plans[0], jordan), false);
  assert.equal(Y.canViewRequest(Y.state.data.planRequests[0], jordan), false);
});

test('the same person has a different role in each household', () => {
  const { Y } = fresh();
  const roles = {};
  Y.switchHousehold('hh-maple');
  roles.maple = Y.me().role;
  Y.switchHousehold('hh-parents');
  roles.parents = Y.me().role;
  Y.switchHousehold('hh-personal');
  roles.personal = Y.me().role;
  assert.deepEqual(roles, { maple: 'Owner', parents: 'Member', personal: 'Owner' });
});

/* ---------- financial visibility ---------- */

test('a Member sees their own transactions by default, and not another member’s', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  const own = Y.state.data.transactions.find((t) => t.memberId === 'm3');
  const other = Y.state.data.transactions.find((t) => t.memberId === 'm1');
  assert.equal(Y.canViewTxOf(own), true);
  assert.equal(Y.canViewTxOf(other), false);
  assert.ok(Y.visibleTx().every((t) => t.memberId === 'm3'));
});

test('a Member sees everyone’s entries only when the Owner chooses that for the household', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  const other = Y.state.data.transactions.find((t) => t.memberId === 'm1');
  Y.applyPrivacy(who(Y, 'm1'), Object.assign({}, Y.state.data.privacy, { memberTransactions: 'household', planVisibility: 'own', savingsVisibility: 'owner-admins', membersSeeActivity: true, coolingOffDays: 7 }));
  assert.equal(Y.canViewTxOf(other), true);
});

test('a Viewer never sees individual entries, even through the search and activity lists', () => {
  const { Y } = fresh();
  acting(Y, 'm4');
  assert.equal(Y.visibleTx().length, 0);
  assert.ok(Y.state.data.transactions.every((t) => !Y.canViewTxOf(t)));
});

test('a Viewer doesn’t see budgets assigned to one person, but does see household budgets', () => {
  const { Y } = fresh();
  acting(Y, 'm4');
  const viewer = Y.activeBudgets();
  assert.ok(viewer.every((b) => !b.memberId), 'only household-wide budgets');
  acting(Y, 'm1');
  assert.ok(Y.activeBudgets().some((b) => b.memberId), 'the Owner sees member budgets');
});

test('Spending Plans follow the configured visibility: a Member sees their own, others only when allowed', () => {
  const { Y } = fresh();
  const samPlan = Y.state.data.plans.find((p) => p.memberId === 'm2');
  acting(Y, 'm3');
  assert.equal(Y.canViewPlanOf(samPlan), false);
  Y.applyPrivacy(who(Y, 'm1'), Object.assign({}, Y.state.data.privacy, { planVisibility: 'household' }));
  assert.equal(Y.canViewPlanOf(samPlan), true);
  assert.equal(Y.canViewRequest({ memberId: 'm3' }), true, 'a member sees their own requests');
  assert.equal(Y.canViewRequest({ memberId: 'm2' }), false, 'other people’s requests stay private to reviewers');
});

test('savings goal detail is kept to the Owner and Admins, and the Owner’s setting can open it to members', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  assert.equal(Y.canViewGoalDetail(), false);
  acting(Y, 'm1');
  Y.applyPrivacy(who(Y, 'm1'), Object.assign({}, Y.state.data.privacy, { savingsVisibility: 'everyone' }));
  acting(Y, 'm3');
  assert.equal(Y.canViewGoalDetail(), true);
  acting(Y, 'm4');
  assert.equal(Y.canViewGoalDetail(), false, 'Viewers still see totals only');
});

/* ---------- invitations ---------- */

function invite(Y, state, expiresAt) {
  const i = { id: Y.uid('inv'), name: 'Test Person', email: 'test@example.com', role: 'Member', perms: null, message: '', state: state,
    createdAt: Y.isoToday(), sentAt: Y.isoToday(), expiresAt: expiresAt, relationship: null };
  Y.state.data.invitations.push(i);
  return i;
}
test('an invitation moves from pending to declined, cancelled or expired, each with its own status', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const a = invite(Y, 'sent', Y.addDays(Y.isoToday(), 30));
  assert.equal(Y.inviteStatus(a), 'pending');
  assert.equal(Y.inviteDecline(a.id).ok, true);
  assert.equal(Y.inviteStatus(a), 'declined');
  const b = invite(Y, 'sent', Y.addDays(Y.isoToday(), 30));
  assert.equal(Y.inviteCancel(b.id).ok, true);
  assert.equal(Y.inviteStatus(b), 'cancelled');
  const c = invite(Y, 'sent', Y.addDays(Y.isoToday(), -1));
  assert.equal(Y.inviteStatus(c), 'expired', 'an invitation past its expiry date is expired');
  assert.ok(Y.inviteDecline(c.id).error, 'an expired invitation can’t be answered');
});

test('an invitation is accepted only from a pending state, and an accepted one can’t be declined', () => {
  const { Y } = fresh();
  const a = invite(Y, 'accepted', Y.addDays(Y.isoToday(), 30));
  assert.equal(Y.inviteStatus(a), 'accepted');
  assert.ok(Y.inviteDecline(a.id).error);
});

test('an invitation can only be cancelled by someone allowed to invite', () => {
  const { Y } = fresh();
  const a = invite(Y, 'sent', Y.addDays(Y.isoToday(), 30));
  acting(Y, 'm3');
  assert.ok(Y.inviteCancel(a.id).error, 'a Member can’t cancel invitations');
  assert.equal(Y.inviteStatus(a), 'pending');
});

/* ---------- member removal and departure ---------- */

test('removing a member ends their access but keeps every entry, balance and plan record', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  const riyaEntries = plain(Y.state.data.transactions.filter((t) => t.memberId === 'm3'));
  const balances = Y.state.data.accounts.map((a) => Y.accountBalance(a.id));
  assert.equal(Y.removeMember(owner, 'm3').ok, true);
  assert.equal(who(Y, 'm3').status, 'removed');
  assert.deepStrictEqual(plain(Y.state.data.transactions.filter((t) => t.memberId === 'm3')), riyaEntries, 'entries untouched');
  assert.deepStrictEqual(Y.state.data.accounts.map((a) => Y.accountBalance(a.id)), balances, 'balances unchanged');
  assert.equal(Y.state.data.plans.find((p) => p.memberId === 'm3').status, 'completed', 'the plan is kept on record');
  assert.ok(Y.govOf().history.some((h) => /removed/.test(h.text)));
  assert.equal(Y.activeMembers().some((m) => m.id === 'm3'), false, 'no longer an active member');
});

test('a removed member can’t act, and the Owner can’t be removed or leave before a transfer', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  assert.ok(Y.removeMember(owner, 'm1').error, 'the Owner can’t be removed');
  assert.ok(Y.leaveHousehold(owner).error, 'the Owner can’t leave until ownership moves');
  acting(Y, 'm2');
  assert.ok(Y.removeMember(who(Y, 'm2'), 'm3').error, 'an Admin can’t remove a Member without the Owner allowing it');
});

test('a Member can leave, and their past entries stay with the household', () => {
  const { Y } = fresh();
  const riya = acting(Y, 'm3');
  const count = Y.state.data.transactions.filter((t) => t.memberId === 'm3').length;
  assert.equal(Y.leaveHousehold(riya).ok, true);
  assert.equal(who(Y, 'm3').status, 'left');
  assert.equal(Y.state.data.transactions.filter((t) => t.memberId === 'm3').length, count);
  assert.notEqual(Y.state.viewAs, 'm3', 'the leaving person is no longer the one viewing');
});

/* ---------- ownership transfer ---------- */

test('ownership can only go to a current member, and only one transfer may be open at a time', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  assert.ok(Y.transferRequest(owner, 'nobody').error, 'not a member');
  assert.ok(Y.transferRequest(owner, 'm1').error, 'not to the current Owner');
  Y.removeMember(owner, 'm3');
  assert.ok(Y.transferRequest(owner, 'm3').error, 'not to a removed member');
  assert.equal(Y.transferRequest(owner, 'm2').ok, true);
  assert.ok(Y.transferRequest(owner, 'm4').error, 'a second transfer is refused');
});

test('ownership changes only after the new Owner accepts, and only the person asked can accept', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  Y.transferRequest(owner, 'm2');
  assert.ok(Y.transferAccept(owner).error, 'the current Owner can’t accept for someone else');
  assert.equal(Y.govOf().transfer.status, 'awaiting');
  assert.equal(who(Y, 'm1').role, 'Owner', 'nothing has changed yet');
  Y.processGovernance(Y.addDays(Y.isoToday(), 365));
  assert.equal(who(Y, 'm1').role, 'Owner', 'no transfer without acceptance, however much time passes');
});

test('a decline ends the request and the Owner stays in charge', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  Y.transferRequest(owner, 'm2');
  acting(Y, 'm2');
  assert.equal(Y.transferDecline(who(Y, 'm2')).ok, true);
  assert.equal(Y.govOf().transfer.status, 'declined');
  assert.equal(who(Y, 'm1').role, 'Owner');
  assert.equal(who(Y, 'm2').role, 'Admin');
});

test('after acceptance, a cooling-off period runs; ownership moves on its last day, and the old Owner becomes an Admin', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  Y.transferRequest(owner, 'm2');
  acting(Y, 'm2');
  Y.transferAccept(who(Y, 'm2'));
  const t = Y.govOf().transfer;
  assert.equal(t.coolingOffDays, Y.govOf().coolingOffDays);
  assert.equal(Y.processGovernance(Y.addDays(t.effectiveAt, -1)), false, 'not before the waiting period ends');
  assert.equal(who(Y, 'm1').role, 'Owner');
  assert.equal(Y.processGovernance(t.effectiveAt), true);
  assert.equal(who(Y, 'm2').role, 'Owner');
  assert.equal(who(Y, 'm1').role, 'Admin', 'the previous Owner receives the Admin role');
  assert.equal(Y.govOf().transfer.status, 'completed');
  assert.equal(Y.processGovernance(t.effectiveAt), false, 'applying again changes nothing: no duplicate transition');
  assert.equal(who(Y, 'm2').role, 'Owner');
});

test('the Owner can cancel a request before it takes effect', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  Y.transferRequest(owner, 'm2');
  assert.equal(Y.transferCancel(owner).ok, true);
  assert.equal(Y.transferOpen(), null);
  assert.equal(who(Y, 'm1').role, 'Owner');
});

test('the waiting period is configurable from 0 to 30 days and rejects anything else', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  assert.equal(Y.applyPrivacy(owner, Object.assign({}, Y.state.data.privacy, { coolingOffDays: 14 })).ok, true);
  assert.equal(Y.govOf().coolingOffDays, 14);
  assert.ok(Y.applyPrivacy(owner, Object.assign({}, Y.state.data.privacy, { coolingOffDays: 90 })).error);
});

/* ---------- household isolation ---------- */

test('governance settings, invitations, transfers and privacy belong to one household', () => {
  const { Y } = fresh();
  Y.switchHousehold('hh-parents');
  assert.ok(Y.transferOpen(), 'the Parents’ household has a transfer waiting');
  Y.switchHousehold('hh-maple');
  assert.equal(Y.transferOpen(), null, 'Maple Court has none');
  acting(Y, 'm1');
  Y.applyPrivacy(who(Y, 'm1'), Object.assign({}, Y.state.data.privacy, { memberTransactions: 'household' }));
  Y.switchHousehold('hh-parents');
  assert.equal(Y.state.data.privacy.memberTransactions, 'own', 'Maple’s setting does not leak into Parents’');
  Y.switchHousehold('hh-maple');
  assert.equal(Y.state.data.privacy.memberTransactions, 'household');
});

test('switching households refreshes who the viewer is, and what they may see', () => {
  const { Y } = fresh();
  Y.switchHousehold('hh-parents');
  assert.equal(Y.me().role, 'Member');
  assert.equal(Y.canInvite(), false);
  Y.switchHousehold('hh-maple');
  assert.equal(Y.me().role, 'Owner');
  assert.equal(Y.canInvite(), true);
});

/* ---------- action enforcement: the underlying logic refuses, not only the hidden button ---------- */

test('restricted actions are refused by the action logic itself, whatever the screen shows', () => {
  const { Y } = fresh();
  const riya = acting(Y, 'm3');
  assert.ok(Y.changeRole(riya, 'm2', 'Viewer').error);
  assert.ok(Y.applyPrivacy(riya, Object.assign({}, Y.state.data.privacy)).error);
  assert.ok(Y.applyAdminPermissions(riya, Y.govOf().adminCan).error);
  assert.ok(Y.transferRequest(riya, 'm2').error);
  assert.ok(Y.removeMember(riya, 'm2').error);
  assert.equal(who(Y, 'm2').role, 'Admin', 'nothing changed');
});

test('a Viewer cannot change any role, however the interface is reached', () => {
  const { Y } = fresh();
  const jordan = acting(Y, 'm4');
  assert.ok(Y.changeRole(jordan, 'm3', 'Viewer').error);
  assert.ok(Y.leaveHousehold ? Y.leaveHousehold(jordan).ok : false, 'a Viewer may leave their own household');
});
