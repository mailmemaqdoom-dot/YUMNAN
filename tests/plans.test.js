'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

// Objects created inside the sandbox have their own prototypes, so compare plain copies.
const plain = (x) => JSON.parse(JSON.stringify(x));
function fresh() {
  const env = load();
  env.Y.enterStore();
  return env;
}
// Independent recalculation straight from transactions: the rule the ledger must agree with.
function independentSpent(Y, memberId, from, to, covered) {
  let spent = 0;
  Y.state.data.transactions.forEach((t) => {
    if (t.memberId !== memberId || t.date < from || t.date > to) return;
    if (t.kind !== 'expense' && t.kind !== 'refund') return;
    if (!covered(t.categoryId)) return;
    spent += Y.txMaster(t) * (t.kind === 'refund' ? -1 : 1);
  });
  return spent;
}
const balances = (Y) => Y.state.data.accounts.map((a) => [a.id, Y.accountBalance(a.id)]);

/* ---------- the demonstration household ---------- */

test('the Maple Court demonstration has consistent plans, requests and linked transactions', () => {
  const { Y } = fresh();
  const plans = plain(Y.state.data.plans);
  assert.deepStrictEqual(plans.map((p) => p.memberId).sort(), ['m2', 'm3']);
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  assert.equal(riya.periodType, 'monthly');
  assert.equal(riya.carry, false, 'Riya’s unused amount expires');
  const sam = Y.state.data.plans.find((p) => p.id === 'pl-sam');
  assert.equal(sam.carry, true, 'Sam’s unused amount carries forward');
  // Every approved request points to exactly one existing transaction, and that transaction points back.
  Y.state.data.planRequests.filter((r) => r.status === 'approved').forEach((r) => {
    const t = Y.state.data.transactions.find((x) => x.id === r.transactionId);
    assert.ok(t, 'approved request has a transaction');
    assert.equal(t.requestId, r.id);
    assert.equal(t.memberId, r.memberId);
  });
  assert.ok(Y.state.data.planRequests.some((r) => r.status === 'pending'));
  assert.ok(Y.state.data.planRequests.some((r) => r.status === 'rejected'));
});

test('usage shown for Riya matches an independent recalculation from her transactions', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const L = Y.planLedger(riya, Y.isoToday());
  const c = L.current;
  assert.ok(c, 'a current period exists');
  const expected = independentSpent(Y, 'm3', c.start, c.end, (cat) => c.terms.categories.indexOf(cat) >= 0);
  assert.equal(c.spent, expected);
  assert.equal(c.remaining, c.allowance - expected);
});

test('category limits are checked against that category’s own usage', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const c = Y.planLedger(riya, Y.isoToday()).current;
  const groceries = c.byCategory['cat-groceries'] || 0;
  assert.equal(groceries, independentSpent(Y, 'm3', c.start, c.end, (cat) => cat === 'cat-groceries'));
  assert.equal(Y.planState(riya, Y.planLedger(riya, Y.isoToday())) === 'exceeded', groceries > c.terms.categoryLimits['cat-groceries'] || c.spent > c.overallCap);
});

test('spending outside the covered categories is shown separately and does not reduce the allocation', () => {
  const { Y } = fresh();
  const sam = Y.state.data.plans.find((p) => p.id === 'pl-sam');
  const c = Y.planLedger(sam, Y.isoToday()).periods[0];
  const restricted = independentSpent(Y, 'm2', c.start, c.end, (cat) => ['cat-school', 'cat-medical'].indexOf(cat) >= 0);
  assert.equal(c.outside, restricted, 'restricted spending is reported outside the plan');
  assert.equal(c.spent, independentSpent(Y, 'm2', c.start, c.end, (cat) => ['cat-school', 'cat-medical'].indexOf(cat) < 0));
});

/* ---------- carry-forward and expiry ---------- */

test('with carry-forward on, unused allocation moves to the next period and overspending is not carried', () => {
  const { Y } = fresh();
  const sam = Y.state.data.plans.find((p) => p.id === 'pl-sam');
  const L = Y.planLedger(sam, Y.isoToday());
  L.periods.forEach((p, i) => {
    assert.equal(p.carryIn, i === 0 ? 0 : L.periods[i - 1].carryOut, `period ${i} receives the previous carry`);
    assert.equal(p.allowance, p.terms.amount + p.carryIn);
    if (p.closed) assert.equal(p.carryOut, Math.max(0, p.allowance - p.spent));
    assert.ok(p.carryOut >= 0, 'overspending never becomes a negative carry');
  });
});

test('with carry-forward off, unused allocation expires and is never carried', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const L = Y.planLedger(riya, Y.isoToday());
  L.periods.filter((p) => p.closed).forEach((p) => {
    assert.equal(p.carryOut, 0);
    assert.equal(p.expired, p.unused);
  });
});

test('carry-forward is calculated once per period and never double counts', () => {
  const { Y } = fresh();
  const sam = Y.state.data.plans.find((p) => p.id === 'pl-sam');
  const a = Y.planLedger(sam, Y.isoToday()), b = Y.planLedger(sam, Y.isoToday());
  assert.deepStrictEqual(plain(a.periods), plain(b.periods), 'recalculating gives the same answer');
  const total = a.periods.reduce((s, p) => s + p.spent, 0);
  assert.equal(total, independentSpent(Y, 'm2', a.periods[0].start, a.periods[a.periods.length - 1].end, (cat) => ['cat-school', 'cat-medical'].indexOf(cat) < 0));
});

/* ---------- period boundaries ---------- */

test('monthly periods keep their anchor day and clamp at the end of short months', () => {
  const { Y } = fresh();
  const p = { id: 'x', memberId: 'm3', status: 'active', periodType: 'monthly', start: '2026-01-31', carry: false, termsLog: [{ from: '2026-01-31', terms: {} }] };
  assert.equal(Y.planIndexOf(p, '2026-02-27'), 0);
  assert.equal(Y.planIndexOf(p, '2026-02-28'), 1, 'February starts on its last day, 28 February');
  assert.equal(Y.planIndexOf(p, '2026-03-30'), 1);
  assert.equal(Y.planIndexOf(p, '2026-03-31'), 2);
  assert.equal(Y.planIndexOf(p, '2025-12-31'), -1, 'before the plan starts');
});

test('weekly periods run seven days from the start, with no gaps or overlaps', () => {
  const { Y } = fresh();
  const p = { id: 'x', memberId: 'm2', status: 'active', periodType: 'weekly', start: '2026-11-02', carry: false, termsLog: [{ from: '2026-11-02', terms: {} }] };
  assert.equal(Y.planIndexOf(p, '2026-11-08'), 0);
  assert.equal(Y.planIndexOf(p, '2026-11-09'), 1);
  assert.equal(Y.planIndexOf(p, '2026-11-15'), 1);
  assert.equal(Y.planIndexOf(p, '2026-11-16'), 2);
});

test('custom periods are a single window that ends on its last day', () => {
  const { Y } = fresh();
  const p = { id: 'x', memberId: 'm2', status: 'active', periodType: 'custom', start: '2026-12-01', end: '2026-12-15', carry: true, termsLog: [{ from: '2026-12-01', terms: { amount: 100, overallLimit: 100, categoryMode: 'all', categories: [], categoryLimits: {}, mayExceed: false, exceedNeedsApproval: false, approvalPolicy: 'none', approvalAbove: 0 } }] };
  const L = Y.planLedger(p, '2026-12-20');
  assert.equal(L.periods.length, 1);
  assert.equal(L.periods[0].closed, true);
  assert.equal(L.ended, true, 'a custom period that has finished is shown as completed');
  assert.equal(L.next, null, 'custom periods do not renew');
  assert.equal(Y.planLedger(p, '2026-12-10').current.k, 0);
});

test('changing terms logs the change from its date, so earlier periods keep the terms they had', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const before = Y.planTermsAt(riya, riya.start).amount;
  const edited = Y.planSave({
    memberId: 'm3', amountMinor: 2000000, overallMinor: null, periodType: 'monthly', start: riya.start, end: '',
    carry: false, categoryMode: 'all', categories: [], limits: {}, mayExceed: false, exceedNeedsApproval: false,
    approvalPolicy: 'none', approvalAbove: null, note: ''
  }, riya.id);
  assert.ok(edited.plan, 'the edit is accepted');
  assert.equal(Y.planTermsAt(riya, riya.start).amount, before, 'the start of the period keeps its original terms');
  assert.equal(Y.planTermsAt(riya, Y.isoToday()).amount, 2000000, 'today uses the new terms');
});

/* ---------- validation: conflicting configurations are explained ---------- */

const base = (over) => Object.assign({ memberId: 'm4', amountMinor: 1500000, overallMinor: null, periodType: 'monthly', start: '2026-11-01', end: '',
  carry: false, categoryMode: 'all', categories: [], limits: {}, mayExceed: false, exceedNeedsApproval: false, approvalPolicy: 'none', approvalAbove: null, note: '' }, over);

test('category limits that add up to more than the overall limit are refused, with the amounts in plain words', () => {
  const { Y } = fresh();
  const r = Y.planValidate(base({ categoryMode: 'permitted', categories: ['cat-groceries', 'cat-eating'], limits: { 'cat-groceries': 1000000, 'cat-eating': 700000 } }));
  assert.ok(r.errors.limits, 'the conflict is explained');
  assert.match(r.errors.limits, /more than the/);
});

test('a permitted-category plan needs at least one expense category, and income categories are not allowed', () => {
  const { Y } = fresh();
  assert.ok(Y.planValidate(base({ categoryMode: 'permitted', categories: [] })).errors.categories);
  assert.ok(Y.planValidate(base({ categoryMode: 'restricted', categories: ['cat-salary'] })).errors.categories, 'income is not an expense category');
});

test('the overall limit can’t be higher than the allocation, and custom dates must run forwards', () => {
  const { Y } = fresh();
  assert.ok(Y.planValidate(base({ overallMinor: 2000000 })).errors.overall);
  assert.ok(Y.planValidate(base({ periodType: 'custom', start: '2026-11-10', end: '2026-11-05' })).errors.end);
  assert.ok(Y.planValidate(base({ amountMinor: 0 })).errors.amount);
  assert.ok(Y.planValidate(base({ memberId: 'nobody' })).errors.member, 'only members of this household');
});

test('creating a plan for a member who is not in this household is refused', () => {
  const { Y } = fresh();
  const res = Y.planSave(base({ memberId: 'k1' }), null);
  assert.ok(res.errors.member);
  assert.equal(Y.state.data.plans.filter((p) => p.memberId === 'k1').length, 0);
});

/* ---------- status transitions ---------- */

test('plan status moves only along allowed paths', () => {
  const { Y } = fresh();
  const res = Y.planSave(base({ memberId: 'm4' }), null);
  const id = res.plan.id;
  assert.equal(Y.planSetStatus(id, 'paused').error !== undefined, true, 'a draft cannot be paused');
  assert.equal(Y.planSetStatus(id, 'active').ok, true);
  assert.equal(Y.planSetStatus(id, 'paused').ok, true);
  assert.equal(Y.planSetStatus(id, 'active').ok, true, 'paused plans can resume');
  assert.equal(Y.planSetStatus(id, 'completed').ok, true);
  assert.equal(Y.planSetStatus(id, 'active').error !== undefined, true, 'completed is final');
  assert.equal(Y.find(Y.state.data.plans, id).completedAt, Y.isoToday());
});

test('only one active or paused plan per member in a household, and drafts can be discarded', () => {
  const { Y } = fresh();
  const a = Y.planSave(base({ memberId: 'm4' }), null).plan;
  Y.planSetStatus(a.id, 'active');
  const b = Y.planSave(base({ memberId: 'm4' }), null).plan;
  assert.ok(Y.planSetStatus(b.id, 'active').error, 'a second active plan for the same member is refused');
  assert.equal(Y.planDiscard(a.id).error !== undefined, true, 'running plans are not discarded');
  assert.equal(Y.planDiscard(b.id).ok, true);
});

/* ---------- the expense decision ---------- */

test('an expense within the plan is recorded once, linked to the plan', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const before = Y.state.data.transactions.length;
  const gate = Y.planGate(riya, { amountMinor: 1000, currency: 'INR', categoryId: 'cat-transport', date: Y.isoToday() });
  assert.equal(gate.action, 'record');
  assert.equal(gate.planId, riya.id);
  assert.equal(Y.state.data.transactions.length, before, 'checking an expense writes nothing');
});

test('when going over the plan is not allowed, the expense is blocked and nothing is recorded', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const gate = Y.planGate(riya, { amountMinor: 99999999, currency: 'INR', categoryId: 'cat-other', date: Y.isoToday() });
  assert.equal(gate.action, 'block');
  assert.ok(gate.reasons.indexOf('overall-limit') >= 0 || gate.reasons.indexOf('category-limit') >= 0);
});

test('an expense in a category the plan doesn’t cover is blocked for a permitted-only plan', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const gate = Y.planGate(riya, { amountMinor: 1000, currency: 'INR', categoryId: 'cat-school', date: Y.isoToday() });
  assert.equal(gate.action, 'block');
  assert.deepEqual(plain(gate.reasons), ['not-permitted']);
});

test('approval is required above an amount, and an approval-needed expense becomes a request, not a transaction', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const txBefore = Y.state.data.transactions.length;
  const gate = Y.planGate(riya, { amountMinor: 150000, currency: 'INR', categoryId: 'cat-eating', date: Y.isoToday() });
  assert.equal(gate.action, 'request');
  assert.equal(Y.state.data.transactions.length, txBefore, 'no transaction until approved');
  const req = Y.planRequestNew(riya, { amountMinor: 150000, currency: 'INR', accountId: 'acc-cash', categoryId: 'cat-eating', date: Y.isoToday(), reason: 'Test' }, gate);
  assert.equal(req.status, 'pending');
  assert.equal(Y.state.data.transactions.length, txBefore);
});

test('approving a request records exactly one expense, and a second approval is refused', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const req = Y.planRequestNew(riya, { amountMinor: 150000, currency: 'INR', accountId: 'acc-cash', categoryId: 'cat-other', date: Y.isoToday(), reason: 'Shoes' }, { reasons: ['approval'] });
  const txBefore = Y.state.data.transactions.length, balBefore = Y.accountBalance('acc-cash');
  assert.equal(Y.planDecide(req.id, 'approve', '').ok, true);
  assert.equal(Y.state.data.transactions.length, txBefore + 1, 'exactly one transaction');
  assert.equal(Y.accountBalance('acc-cash'), balBefore - 150000, 'the account moves by the expense, once');
  const t = Y.state.data.transactions.find((x) => x.id === req.transactionId);
  assert.equal(t.planId, riya.id);
  assert.equal(t.requestId, req.id);
  assert.equal(Y.planDecide(req.id, 'approve', '').error !== undefined, true, 'a decided request can’t be approved again');
  assert.equal(Y.state.data.transactions.length, txBefore + 1);
});

test('a rejected or cancelled request records nothing, and its status is final', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const txBefore = Y.state.data.transactions.length;
  const r1 = Y.planRequestNew(riya, { amountMinor: 5000, currency: 'INR', accountId: 'acc-cash', categoryId: 'cat-other', date: Y.isoToday(), reason: 'A' }, { reasons: [] });
  assert.equal(Y.planDecide(r1.id, 'reject', 'Maybe next time').ok, true);
  const r2 = Y.planRequestNew(riya, { amountMinor: 5000, currency: 'INR', accountId: 'acc-cash', categoryId: 'cat-other', date: Y.isoToday(), reason: 'B' }, { reasons: [] });
  assert.equal(Y.planCancelRequest(r2.id).ok, true);
  assert.equal(Y.planDecide(r2.id, 'approve', '').error !== undefined, true, 'cancelled is final');
  assert.equal(Y.state.data.transactions.length, txBefore);
});

/* ---------- transaction usage: corrections and reversals ---------- */

test('correcting a covered expense’s details keeps its usage, and only a reversal changes it, once', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const t = Y.state.data.transactions.find((x) => x.id === 't5');
  const before = Y.planLedger(riya).current.spent;
  assert.equal(Y.correctTransaction(t.id, { description: 'Corrected note' }, 'typo').ok, true);
  assert.equal(Y.planLedger(riya).current.spent, before, 'a note correction never changes money');
  assert.equal(Y.reverseTransaction(t.id, { reason: 'duplicate' }).ok, true);
  assert.equal(Y.planLedger(riya).current.spent, before - Y.txMaster(t), 'the reversal removes the amount exactly once');
  assert.ok(Y.reverseTransaction(t.id, {}).error, 'a second reversal is refused');
  assert.equal(Y.planLedger(riya).current.spent, before - Y.txMaster(t));
});

test('deleting a covered expense removes it from usage once, and a refund reduces usage', () => {
  const { Y } = fresh();
  const riya = Y.state.data.plans.find((p) => p.id === 'pl-riya');
  const before = Y.planLedger(riya).current.spent;
  const t = Y.state.data.transactions.find((x) => x.id === 't5');
  const removed = Y.txMaster(t);
  Y.state.data.transactions = Y.state.data.transactions.filter((x) => x.id !== 't5');
  assert.equal(Y.planLedger(riya).current.spent, before - removed);
  Y.state.data.transactions.push({ id: 'ref-test', date: Y.isoToday(), time: '12:00', accountId: 'acc-cash', currency: 'INR', direction: 'in', amount: 1000,
    categoryId: 'cat-transport', note: 'Refund', description: 'Refund', notes: '', memberId: 'm3', kind: 'refund', payment: 'Cash', attachment: false, rec: { source: 'test', manual: true } });
  assert.equal(Y.planLedger(riya).current.spent, before - removed - Y.txMaster(Y.state.data.transactions[Y.state.data.transactions.length - 1]));
});

/* ---------- balances: plans never move money ---------- */

test('creating, changing, pausing and completing plans never changes an account balance', () => {
  const { Y } = fresh();
  const before = balances(Y);
  const res = Y.planSave(base({ memberId: 'm4', periodType: 'monthly' }), null);
  Y.planSetStatus(res.plan.id, 'active');
  Y.planSetStatus(res.plan.id, 'paused');
  Y.planSave(base({ memberId: 'm4', amountMinor: 900000 }), res.plan.id);
  Y.planSetStatus(res.plan.id, 'active');
  Y.planSetStatus(res.plan.id, 'completed');
  assert.deepStrictEqual(plain(balances(Y)), plain(before));
});

/* ---------- household isolation ---------- */

test('each household sees only its own plans, and roles are read in the active household', () => {
  const { Y } = fresh();
  assert.ok(Y.state.data.plans.some((p) => p.id === 'pl-riya'));
  Y.switchHousehold('hh-parents');
  assert.equal(Y.state.data.plans.length, 0, 'the Parents’ household has no Maple plans');
  assert.equal(Y.planPlanFor('m3'), null, 'Riya is not a member here, so has no plan here');
  assert.equal(Y.isOwner(), false, 'Alex is a Member in this household');
  Y.switchHousehold('hh-maple');
  assert.ok(Y.state.data.plans.some((p) => p.id === 'pl-riya'));
  assert.equal(Y.isOwner(), true);
});

test('a plan created in one household never appears in another, and requests stay with their household', () => {
  const { Y } = fresh();
  Y.switchHousehold('hh-personal');
  const member = Y.state.data.members[0].id;
  const res = Y.planSave(base({ memberId: member, amountMinor: 50000, periodType: 'weekly', start: Y.isoToday() }), null);
  assert.ok(res.plan, 'the Owner of the personal household can plan for herself');
  Y.switchHousehold('hh-maple');
  assert.equal(Y.state.data.plans.some((p) => p.id === res.plan.id), false, 'not visible in Maple Court');
  Y.switchHousehold('hh-personal');
  assert.equal(Y.state.data.plans.some((p) => p.id === res.plan.id), true);
});

test('allocations use the active household’s Master Currency', () => {
  const { Y } = fresh();
  assert.equal(Y.cur(), 'INR');
  Y.switchHousehold('hh-parents');
  assert.equal(Y.cur(), 'KES');
  Y.switchHousehold('hh-maple');
  assert.equal(Y.cur(), 'INR');
});
