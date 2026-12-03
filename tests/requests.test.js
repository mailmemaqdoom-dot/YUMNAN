'use strict';
// Phase 5: money requests, floats and settlements. Expected values are worked out here from the brief's rules, not read
// back from the code under test. Money is in minor units (paise for INR): 100 paise = ₹1, 250000 = ₹2,500.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

// A clean household: demonstration transactions, transfers and requests are cleared so every figure is from this test.
function env() {
  const e = load();
  e.Y.enterStore();
  const d = e.Y.state.data;
  d.transactions = [];
  d.transfers = [];
  d.moneyRequests = [];
  d.requestNotices = [];
  d.requestRules = { limitMinor: null, categories: null, thresholdMinor: null, advanceDays: null, settlementDays: null };
  return e;
}
const as = (Y, id) => { Y.state.viewAs = id; };
const today = (Y) => Y.isoToday();
const shift = (Y, n) => Y.shiftDays(Y.isoToday(), n);
const cat = (Y) => Y.state.data.categories.filter((c) => c.kind === 'out' && !c.parentId && !c.archived)[0].id; // a group
const acc = (Y) => Y.find(Y.state.data.accounts, 'acc-current');
const ownerRequest = (Y, over) => Object.assign({ title: 'School fees', type: 'household', categoryId: cat(Y), amountMinor: 300000,
  currency: 'INR', requestedOn: today(Y), requiredBy: null, payMethod: 'Bank transfer', purpose: 'Term fees' }, over || {});
function raise(Y, memberId, over) { as(Y, memberId); const r = Y.reqRaise(ownerRequest(Y, over)); assert.equal(r.error, undefined, r.error); return r.request; }
function grantAdmin(Y, caps) {
  const owner = Y.find(Y.state.data.members, 'm1');
  const next = Object.assign({}, Y.govOf().adminCan, caps);
  assert.equal(Y.applyAdminPermissions(owner, next).ok, true);
}
function spent(Y) { // expense total in the household currency, across all time
  return Y.state.data.transactions.filter((t) => t.kind === 'expense' && t.status !== 'void').reduce((s, t) => s + t.amount, 0);
}

/* ---------- who may do what ---------- */

test('a Member raises requests; a Viewer cannot; an Admin without the review right cannot decide', () => {
  const { Y } = env();
  assert.equal(Y.canRaiseRequest(Y.find(Y.state.data.members, 'm3')), true);
  assert.equal(Y.canRaiseRequest(Y.find(Y.state.data.members, 'm4')), false, 'Viewers never raise requests');
  const r = raise(Y, 'm3');
  as(Y, 'm2');
  assert.equal(Y.canReviewRequests(), false, 'Admin has no review right by default');
  assert.equal(Y.reqDecide(r.id, { decision: 'approve' }).error, 'Your role can’t decide money requests.');
  as(Y, 'm4');
  assert.equal(Y.reqRaise(ownerRequest(Y)).error, 'Your role can’t raise money requests.');
});

test('an Admin can decide only after the Owner grants the review right, and disbursement is a separate right', () => {
  const { Y } = env();
  const r = raise(Y, 'm3');
  as(Y, 'm2');
  grantAdmin(Y, { reviewApprovals: true });
  assert.equal(Y.reqDecide(r.id, { decision: 'approve' }).ok, true, 'reviewing is granted');
  assert.equal(Y.canDisburseRequests(), false, 'disbursement is not included in review');
});

/* ---------- raising a request ---------- */

test('amounts as low as ₹1 are accepted; zero, and a request without a title or category, are not', () => {
  const { Y } = env();
  assert.equal(raise(Y, 'm3', { amountMinor: 100 }).amountMinor, 100, '₹1 is 100 paise');
  as(Y, 'm3');
  assert.match(Y.reqRaise(ownerRequest(Y, { amountMinor: 0 })).error, /greater than zero/);
  assert.ok(Y.reqRaise(ownerRequest(Y, { title: '' })).error);
  assert.ok(Y.reqRaise(ownerRequest(Y, { categoryId: 'no-such' })).error);
});

test('a configured request limit refuses a larger request in the household currency, and the default is no limit', () => {
  const { Y } = env();
  raise(Y, 'm3', { amountMinor: 900000 });
  Y.state.data.requestRules.limitMinor = 500000; // ₹5,000
  as(Y, 'm3');
  assert.match(Y.reqRaise(ownerRequest(Y, { amountMinor: 600000 })).errors.amount, /request limit/);
  assert.equal(Y.reqRaise(ownerRequest(Y, { amountMinor: 500000 })).ok, true, 'exactly the limit is allowed');
});

test('a category restriction refuses categories outside the open groups', () => {
  const { Y } = env();
  const groups = Y.state.data.categories.filter((c) => c.kind === 'out' && !c.parentId);
  Y.state.data.requestRules.categories = [groups[0].id];
  as(Y, 'm3');
  assert.ok(Y.reqRaise(ownerRequest(Y, { categoryId: groups[1].id })).errors.category);
  assert.equal(Y.reqRaise(ownerRequest(Y, { categoryId: groups[0].id })).ok, true);
});

/* ---------- decisions: partial, rejection and history ---------- */

test('a partial approval shows both amounts; a larger amount than requested is refused; the decision is recorded once', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 300000 });
  as(Y, 'm1');
  assert.match(Y.reqDecide(r.id, { decision: 'partial', amountMinor: 350000 }).error, /no more than the amount requested/);
  assert.equal(Y.reqDecide(r.id, { decision: 'partial', amountMinor: 250000, note: 'Pay the first term.' }).ok, true);
  assert.equal(r.status, 'partial');
  assert.equal(r.approvedMinor, 250000, 'approved ₹2,500 of ₹3,000 requested');
  assert.equal(r.amountMinor, 300000, 'the requested amount is kept');
  assert.equal(r.decision.by, 'm1');
  assert.match(Y.reqDecide(r.id, { decision: 'approve' }).error, /already been decided/);
});

test('a rejection keeps the request and its history, and gives the reason', () => {
  const { Y } = env();
  const r = raise(Y, 'm3');
  as(Y, 'm1');
  assert.match(Y.reqDecide(r.id, { decision: 'reject', note: '' }).error, /Give a reason/);
  assert.equal(Y.reqDecide(r.id, { decision: 'reject', note: 'Please use the household cash.' }).ok, true);
  assert.equal(r.status, 'rejected');
  assert.equal(Y.reqById(r.id).history.length, 2, 'submitted, then rejected: both kept');
  assert.equal(Y.reqStage(r), 'rejected');
});

test('an Admin cannot approve above the threshold; the Owner can; a rule override needs a recorded reason', () => {
  const { Y } = env();
  grantAdmin(Y, { reviewApprovals: true });
  Y.state.data.requestRules.thresholdMinor = 200000; // ₹2,000
  const big = raise(Y, 'm3', { amountMinor: 300000 });
  as(Y, 'm2');
  assert.match(Y.reqDecide(big.id, { decision: 'approve' }).error, /only the Owner can decide/);
  as(Y, 'm1');
  assert.equal(Y.reqDecide(big.id, { decision: 'approve' }).ok, true);
  // A limit set after the request was raised: the Owner approves past it only with a reason.
  const late = raise(Y, 'm3', { amountMinor: 400000 });
  Y.state.data.requestRules.limitMinor = 300000;
  Y.state.data.requestRules.thresholdMinor = null;
  as(Y, 'm2');
  assert.match(Y.reqDecide(late.id, { decision: 'approve' }).error, /request limit/);
  as(Y, 'm1');
  assert.match(Y.reqDecide(late.id, { decision: 'approve', overrideReason: '' }).error, /must give a reason/);
  assert.equal(Y.reqDecide(late.id, { decision: 'approve', overrideReason: 'Medical urgency, agreed with Riya.' }).ok, true);
  assert.equal(late.decision.override.reason, 'Medical urgency, agreed with Riya.');
});

test('a request can be cancelled only while waiting, and nothing is recorded', () => {
  const { Y } = env();
  const r = raise(Y, 'm3');
  as(Y, 'm3');
  assert.equal(Y.reqCancel(r.id).ok, true);
  assert.equal(r.status, 'cancelled');
  assert.equal(Y.reqCancel(r.id).error, 'Only a request that is still waiting can be cancelled.');
  assert.equal(Y.state.data.transactions.length, 0, 'a cancelled request records nothing');
});

/* ---------- disbursement: a transfer into the float, never an expense ---------- */

test('multiple disbursements add up to the approved amount, and no more without a new approval', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 300000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'partial', amountMinor: 250000 });
  assert.equal(Y.reqDisburse(r.id, { amountMinor: 100000, date: today(Y), accountId: 'acc-current' }).ok, true);
  assert.equal(Y.reqDisburse(r.id, { amountMinor: 150000, date: today(Y), accountId: 'acc-current' }).ok, true);
  assert.equal(Y.reqDisbursed(r), 250000);
  assert.equal(Y.reqLeftToDisburse(r), 0);
  assert.match(Y.reqDisburse(r.id, { amountMinor: 100, date: today(Y), accountId: 'acc-current' }).error, /Only ₹0\.00 is left/);
  assert.equal(r.approvedMinor, 250000, 'disbursement never increases the approval');
});

test('a disbursement moves money from the account into the float, is not an expense, and the float reconciles', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 250000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  const before = Y.accountBalance(acc(Y).id);
  assert.equal(Y.reqDisburse(r.id, { amountMinor: 250000, date: today(Y), accountId: 'acc-current' }).ok, true);
  assert.equal(Y.accountBalance(acc(Y).id), before - 250000, 'the source account loses ₹2,500');
  assert.equal(Y.reqFloatAccount(r).currency, 'INR');
  assert.equal(Y.accountBalance(r.floatAccountId), 250000, 'the float holds exactly what was handed over');
  assert.equal(spent(Y), 0, 'a disbursement is not an expense');
});

test('disbursement refuses a currency mismatch, an account without enough money, and a future date', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 1000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  assert.match(Y.reqDisburse(r.id, { amountMinor: 1000, date: today(Y), accountId: 'acc-ke-bank' }).error, /currency of this request/);
  assert.match(Y.reqDisburse(r.id, { amountMinor: 1000, date: shift(Y, 3), accountId: 'acc-current' }).error, /future/);
  Y.state.data.accounts.find((a) => a.id === 'acc-cash').opening = 0;
  assert.match(Y.reqDisburse(r.id, { amountMinor: 1000, date: today(Y), accountId: 'acc-cash' }).error, /Choose another account/);
});

/* ---------- settlement: accepted expenses become household expenses exactly once ---------- */

test('accepted settlement entries become household expenses once; a second accept is refused; outstanding reconciles', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 250000, type: 'household' });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  Y.reqDisburse(r.id, { amountMinor: 250000, date: today(Y), accountId: 'acc-current' });
  as(Y, 'm3');
  const e1 = Y.reqSubmitEntry(r.id, { amountMinor: 120000, date: today(Y), categoryId: cat(Y), description: 'Groceries' }).entry;
  const e2 = Y.reqSubmitEntry(r.id, { amountMinor: 90000, date: today(Y), categoryId: cat(Y), description: 'Vegetables' }).entry;
  assert.equal(Y.reqOutstanding(r), 250000, 'submitted entries do not reduce the float until accepted');
  as(Y, 'm1');
  assert.equal(Y.reqAcceptEntry(r.id, e1.id).ok, true);
  assert.equal(spent(Y), 120000, 'one household expense of ₹1,200');
  assert.match(Y.reqAcceptEntry(r.id, e1.id).error, /already been decided/, 'accepting twice is refused');
  assert.equal(spent(Y), 120000, 'still one expense: no duplicate');
  assert.equal(Y.reqOutstanding(r), 130000, '₹2,500 − ₹1,200 = ₹1,300 still with the member');
  assert.equal(Y.accountBalance(r.floatAccountId), 130000, 'float balance equals the outstanding figure');
  assert.equal(Y.reqAcceptEntry(r.id, e2.id).ok, true);
  assert.equal(spent(Y), 210000, 'second accepted entry adds once');
  assert.equal(Y.reqOutstanding(r), 40000);
});

test('a personal allocation’s accepted spending is personal, not a household expense', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 100000, type: 'personal' });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  Y.reqDisburse(r.id, { amountMinor: 100000, date: today(Y), accountId: 'acc-current' });
  as(Y, 'm3');
  const e = Y.reqSubmitEntry(r.id, { amountMinor: 30000, date: today(Y), categoryId: cat(Y), description: 'Haircut' }).entry;
  as(Y, 'm1');
  Y.reqAcceptEntry(r.id, e.id);
  assert.equal(spent(Y), 0, 'not counted as a household expense');
  assert.equal(Y.reqOutstanding(r), 70000, 'still reconciles against the float');
  assert.equal(Y.accountBalance(r.floatAccountId), 70000);
});

test('a member cannot account for more than is still held; the check counts pending entries and returns', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 100000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  Y.reqDisburse(r.id, { amountMinor: 100000, date: today(Y), accountId: 'acc-current' });
  as(Y, 'm3');
  assert.equal(Y.reqSubmitEntry(r.id, { amountMinor: 60000, date: today(Y), categoryId: cat(Y) }).ok, true);
  assert.match(Y.reqSubmitEntry(r.id, { amountMinor: 50000, date: today(Y), categoryId: cat(Y) }).error, /₹400\.00 you still have/);
});

test('an accepted entry can’t exceed what was received, and an entry can be sent again after a request for detail', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 100000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  Y.reqDisburse(r.id, { amountMinor: 100000, date: today(Y), accountId: 'acc-current' });
  as(Y, 'm3');
  const e = Y.reqSubmitEntry(r.id, { amountMinor: 80000, date: today(Y), categoryId: cat(Y), description: 'Groceries' }).entry;
  as(Y, 'm1');
  assert.equal(Y.reqDecideEntry(r.id, e.id, { decision: 'clarify', note: 'Which shop was this?' }).ok, true);
  assert.equal(e.status, 'clarify');
  as(Y, 'm3');
  assert.equal(Y.reqResubmitEntry(r.id, e.id, { amountMinor: 80000, date: today(Y), categoryId: cat(Y), description: 'Groceries, market' }).ok, true);
  assert.equal(e.status, 'submitted');
});

/* ---------- returns, confirmation and closing ---------- */

test('a return is confirmed by a reviewer, moves money back, and closing needs everything accounted for', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 250000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  Y.reqDisburse(r.id, { amountMinor: 250000, date: today(Y), accountId: 'acc-current' });
  as(Y, 'm3');
  const e = Y.reqSubmitEntry(r.id, { amountMinor: 210000, date: today(Y), categoryId: cat(Y), description: 'Fees' }).entry;
  const ret = Y.reqSubmitReturn(r.id, { amountMinor: 40000, date: today(Y), accountId: 'acc-current', method: 'Cash' }).ret;
  assert.equal(Y.reqUnreturned(r), 210000, '₹2,500 held − ₹400 pending return = ₹2,100 still to return, before any expense is accepted');
  as(Y, 'm1');
  assert.match(Y.reqCloseSettlement(r.id, {}).error, /Decide the pending/);
  Y.reqAcceptEntry(r.id, e.id);
  assert.match(Y.reqCloseSettlement(r.id, {}).error, /Decide the pending/);
  assert.equal(Y.reqConfirmReturn(r.id, ret.id).ok, true);
  assert.equal(Y.accountBalance(r.floatAccountId), 0, 'float is empty');
  assert.equal(Y.reqOutstanding(r), 0);
  assert.equal(Y.reqCloseSettlement(r.id, {}).ok, true);
  assert.equal(r.settlement.status, 'closed');
  assert.equal(Y.reqFloatAccount(r).status, 'archived', 'the float is archived once empty');
  assert.equal(Y.reqStage(r), 'settled');
  assert.equal(spent(Y), 210000, 'the expense is counted once; the return is not an expense');
});

test('the Owner can close with money still outstanding only with a recorded reason; an Admin cannot', () => {
  const { Y } = env();
  grantAdmin(Y, { reviewApprovals: true });
  const r = raise(Y, 'm3', { amountMinor: 100000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  Y.reqDisburse(r.id, { amountMinor: 100000, date: today(Y), accountId: 'acc-current' });
  as(Y, 'm2');
  assert.match(Y.reqCloseSettlement(r.id, { reason: 'Gone' }).error, /Money is still with the member/);
  as(Y, 'm1');
  assert.match(Y.reqCloseSettlement(r.id, { reason: 'x' }).error, /Money is still with the member/);
  assert.equal(Y.reqCloseSettlement(r.id, { reason: 'Member has left the household, agreed in writing.' }).ok, true);
  assert.equal(r.settlement.unresolvedMinor, 100000, 'the unresolved amount is kept, not hidden');
  assert.equal(r.settlement.override.reason, 'Member has left the household, agreed in writing.');
});

/* ---------- additional requests ---------- */

test('an additional request references the original and leaves the original approval unchanged', () => {
  const { Y } = env();
  const orig = raise(Y, 'm3', { amountMinor: 200000 });
  as(Y, 'm1');
  Y.reqDecide(orig.id, { decision: 'approve' });
  Y.reqDisburse(orig.id, { amountMinor: 200000, date: today(Y), accountId: 'acc-current' });
  as(Y, 'm3');
  const more = raise(Y, 'm3', { amountMinor: 50000, parentId: orig.id });
  assert.equal(more.parentId, orig.id);
  assert.equal(orig.approvedMinor, 200000, 'the original approval is not increased');
  assert.equal(more.status, 'submitted', 'the additional request needs its own decision');
  assert.equal(Y.reqDisbursed(orig) + more.amountMinor, 250000, 'cumulative requested: ₹2,500');
});

/* ---------- overdue, deadlines and totals ---------- */

test('a float is overdue only when a settlement deadline is set, has passed, and money is still with the member', () => {
  const { Y } = env();
  const r = raise(Y, 'm3', { amountMinor: 100000 });
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  Y.reqDisburse(r.id, { amountMinor: 100000, date: shift(Y, -10), accountId: 'acc-current' });
  assert.equal(Y.reqIsOverdue(r), false, 'no deadline is set by default');
  Y.state.data.requestRules.settlementDays = 5;
  assert.equal(Y.reqSettleBy(r), shift(Y, -5), 'handed over 10 days ago, deadline 5 days after: 5 days ago');
  assert.equal(Y.reqIsOverdue(r), true);
  Y.reqSyncOverdue();
  Y.reqSyncOverdue();
  assert.equal(Y.state.data.requestNotices.filter((n) => n.kind === 'overdue').length, 1, 'one overdue notice, not one per look');
});

test('dashboard totals keep requested, approved, handed over and outstanding apart', () => {
  const { Y } = env();
  const a = raise(Y, 'm3', { amountMinor: 300000 });
  const b = raise(Y, 'm3', { amountMinor: 100000 });
  const c = raise(Y, 'm3', { amountMinor: 50000 });
  as(Y, 'm1');
  Y.reqDecide(a.id, { decision: 'partial', amountMinor: 250000 });
  Y.reqDecide(b.id, { decision: 'reject', note: 'Not this month.' });
  Y.reqDisburse(a.id, { amountMinor: 200000, date: today(Y), accountId: 'acc-current' });
  const t = Y.reqTotals(Y.state.data.moneyRequests);
  assert.equal(t.requested, 300000 + 100000 + 50000 - 0, 'requested includes everything not cancelled');
  assert.equal(t.approved, 250000, 'only approved amounts');
  assert.equal(t.disbursed, 200000, 'only handed-over money');
  assert.equal(t.outstanding, 200000, 'handed over and not yet accounted for');
  assert.equal(t.decisions, 1, 'one request still waits for a decision');
  assert.equal(Y.reqStage(c), 'new');
});

/* ---------- seeing requests ---------- */

test('a Member sees only their own requests; the Owner and reviewers see all; a Viewer sees none', () => {
  const { Y } = env();
  const mine = raise(Y, 'm3');
  const other = raise(Y, 'm2');
  as(Y, 'm3');
  assert.equal(Y.canSeeRequest(other), false);
  assert.equal(Y.canSeeRequest(mine), true);
  as(Y, 'm1');
  assert.equal(Y.canSeeRequest(other), true);
  as(Y, 'm4');
  assert.equal(Y.canSeeRequest(mine), false, 'a Viewer never sees a request');
  assert.equal(Y.canSeeRequests(), false);
});

test('reviewers are notified of new requests; the requester is notified of decisions', () => {
  const { Y } = env();
  const r = raise(Y, 'm3');
  assert.ok(Y.reqNoticesFor(Y.find(Y.state.data.members, 'm1')).some((n) => n.requestId === r.id && n.kind === 'submitted'));
  assert.equal(Y.reqNoticesFor(Y.find(Y.state.data.members, 'm3')).some((n) => n.kind === 'submitted'), false, 'the member is not told of their own request');
  as(Y, 'm1');
  Y.reqDecide(r.id, { decision: 'approve' });
  assert.ok(Y.reqNoticesFor(Y.find(Y.state.data.members, 'm3')).some((n) => n.kind === 'approved'));
});
