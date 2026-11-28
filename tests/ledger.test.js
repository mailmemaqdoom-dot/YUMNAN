'use strict';
// Financial integrity tests. Expected values are worked out by hand from fixed fixtures (in the comments),
// not taken from the application's own output. Amounts are whole minor units (INR paise).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const plain = (x) => JSON.parse(JSON.stringify(x));
const TODAY = new Date(2026, 10, 29, 12, 0); // 29 November 2026, local noon

function fixture() {
  const env = load();
  const Y = env.Y;
  Y.enterStore();
  Y.clock = () => TODAY;
  Y.state.viewAs = 'm1';
  const d = Y.state.data;
  // A clean, known household: two INR accounts, one KES account, the Owner and a Member. Seeded data is replaced.
  d.accounts = [
    { id: 'a1', name: 'Current', type: 'Bank', currency: 'INR', opening: 100000, status: 'active' },
    { id: 'a2', name: 'Savings', type: 'Bank', currency: 'INR', opening: 0, status: 'active' },
    { id: 'a3', name: 'Kenya bank', type: 'Bank', currency: 'KES', opening: 0, status: 'active' },
  ];
  d.transactions = [];
  d.transfers = [];
  d.goals = [];
  d.budgets = [];
  d.plans = [];
  d.planRequests = [];
  d.pointAwards = [];
  const tx = (o) => Object.assign({ time: '12:00', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null,
    rec: { source: 'test', manual: true }, notes: '', description: o.note || '', fx: Y.fxSnapshot(o.amount, o.currency, 'INR', o.date) }, o);
  // t1: income 50,000 into a1 on 2 Nov.
  d.transactions.push(tx({ id: 't1', date: '2026-11-02', accountId: 'a1', currency: 'INR', direction: 'in', amount: 50000, categoryId: 'cat-other', note: 'Pay', memberId: 'm1', kind: 'income' }));
  // t2: groceries 20,000 out of a1 on 10 Nov (Owner).
  d.transactions.push(tx({ id: 't2', date: '2026-11-10', accountId: 'a1', currency: 'INR', direction: 'out', amount: 20000, categoryId: 'cat-groceries', note: 'Weekly shop', memberId: 'm1', kind: 'expense' }));
  // t3: groceries 5,000 out of a1 on 12 Nov (Owner).
  d.transactions.push(tx({ id: 't3', date: '2026-11-12', accountId: 'a1', currency: 'INR', direction: 'out', amount: 5000, categoryId: 'cat-groceries', note: 'Milk and bread', memberId: 'm1', kind: 'expense' }));
  // x1: transfer 10,000 from a1 to a2 on 11 Nov.
  d.transfers.push({ id: 'x1', date: '2026-11-11', time: '12:00', from: { type: 'account', id: 'a1' }, to: { type: 'account', id: 'a2' }, sentCur: 'INR', sentAmount: 10000, recvCur: 'INR', recvAmount: 10000, fee: 0, rate: 1, src: 'same', note: 'Move to savings' });
  return { env, Y, d };
}

/* ---------- account balances: opening + every movement ---------- */

test('an account balance is its opening balance plus income, minus expenses and transfers out', () => {
  const { Y } = fixture();
  // a1: 100,000 + 50,000 (income) - 20,000 - 5,000 (expenses) - 10,000 (transfer out) = 115,000
  assert.equal(Y.accountBalance('a1'), 115000);
  // a2: 0 + 10,000 (transfer in) = 10,000
  assert.equal(Y.accountBalance('a2'), 10000);
  // a3 has no movements: its opening balance.
  assert.equal(Y.accountBalance('a3'), 0);
});

test('a transfer leaves the total of the household’s accounts unchanged', () => {
  const { Y } = fixture();
  const total = Y.state.data.accounts.reduce((s, a) => s + Y.accountBalance(a.id), 0);
  // Before the transfer the same entries give a1 125,000 and a2 0 (total 125,000); the transfer moves 10,000 and creates none.
  assert.equal(total, 115000 + 10000 + 0);
});

/* ---------- category spending and monthly totals ---------- */

test('category spending for the month counts expenses, not income', () => {
  const { Y } = fixture();
  // Groceries: 20,000 + 5,000 = 25,000. Income of 50,000 is not spending.
  assert.equal(Y.categorySpent('cat-groceries'), 25000);
  const m = Y.monthTotals(Y.state.data.transactions);
  assert.equal(m.income, 50000);
  assert.equal(m.expense, 25000);
});

/* ---------- reversals and corrections ---------- */

test('reversing an expense restores the account and removes it from spending, and both entries stay on record', () => {
  const { Y, d } = fixture();
  const r = Y.reverseTransaction('t2', { date: '2026-11-29', reason: 'Entered twice' });
  assert.equal(r.ok, true);
  // a1: 115,000 + 20,000 back = 135,000
  assert.equal(Y.accountBalance('a1'), 135000);
  // Groceries: 25,000 - 20,000 = 5,000
  assert.equal(Y.categorySpent('cat-groceries'), 5000);
  assert.equal(Y.monthTotals(d.transactions).expense, 5000);
  // The original and its reversal are both kept.
  assert.equal(d.transactions.filter((t) => t.id === 't2').length, 1);
  assert.equal(d.transactions.some((t) => t.reverses === 't2'), true);
});

test('a second reversal of the same entry is refused and adds nothing', () => {
  const { Y, d } = fixture();
  Y.reverseTransaction('t2', { date: '2026-11-29', reason: 'once' });
  const before = d.transactions.length;
  const again = Y.reverseTransaction('t2', { date: '2026-11-29', reason: 'twice' });
  assert.ok(again.error);
  assert.equal(d.transactions.length, before);
  assert.equal(Y.accountBalance('a1'), 135000, 'balance unchanged by the refused attempt');
});

test('a correction changes the description and records history, but never the amount or the balance', () => {
  const { Y, d } = fixture();
  const before = Y.accountBalance('a1');
  const r = Y.correctTransaction('t3', { description: 'Food shop' });
  assert.ok(!r.error, 'correction accepted');
  const t = d.transactions.find((x) => x.id === 't3');
  assert.equal(t.description, 'Food shop');
  assert.equal(t.amount, 5000);
  assert.equal(t.history.length, 1);
  assert.equal(t.history[0].type, 'corrected');
  assert.equal(Y.accountBalance('a1'), before);
});

/* ---------- budgets and rollover ---------- */

test('a budget with rollover carries unused allowance from closed months into the next', () => {
  const { Y, d } = fixture();
  d.budgets.push({ id: 'bud-x', categoryId: 'cat-groceries', amount: 30000, memberId: null, recurring: true, rollover: true, rolloverFrom: '2026-09', createdAt: '2026-09-01', status: 'active' });
  const ledger = Y.budgetLedger(d.budgets[0]);
  const periods = ledger.periods || ledger;
  const byMonth = Object.fromEntries(periods.map((p) => [p.month, p]));
  // September: allowance 30,000, nothing spent, 30,000 unused rolls forward.
  assert.equal(byMonth['2026-09'].allowance, 30000);
  assert.equal(byMonth['2026-09'].carryOut, 30000);
  // October: allowance 30,000 + 30,000 = 60,000, nothing spent, 60,000 rolls forward.
  assert.equal(byMonth['2026-10'].allowance, 60000);
  assert.equal(byMonth['2026-10'].carryOut, 60000);
  // November: allowance 30,000 + 60,000 = 90,000; spent 25,000; 65,000 remains.
  assert.equal(byMonth['2026-11'].allowance, 90000);
  assert.equal(byMonth['2026-11'].spent, 25000);
  assert.equal(byMonth['2026-11'].remaining, 65000);
});

test('a budget without rollover does not carry unused allowance forward', () => {
  const { Y, d } = fixture();
  d.budgets.push({ id: 'bud-y', categoryId: 'cat-groceries', amount: 30000, memberId: null, recurring: true, rollover: false, createdAt: '2026-09-01', status: 'active' });
  const periods = Y.budgetLedger(d.budgets[0]).periods || Y.budgetLedger(d.budgets[0]);
  const nov = periods.find((p) => p.month === '2026-11');
  assert.equal(nov.allowance, 30000, 'no carry-in');
  assert.equal(nov.remaining, 5000);
});

/* ---------- savings: contributions and withdrawals ---------- */

test('savings progress rises with contributions and falls with withdrawals, and no account is debited by a withdrawal', () => {
  const { Y, d } = fixture();
  d.goals.push({ id: 'goal-x', name: 'Fund', target: 100000, currency: 'INR', status: 'active', createdAt: '2026-11-01', targetDate: null });
  // Contribution of 20,000 from a1 into the fund on 15 Nov.
  d.transfers.push({ id: 'x2', date: '2026-11-15', time: '12:00', from: { type: 'account', id: 'a1' }, to: { type: 'goal', id: 'goal-x' }, sentCur: 'INR', sentAmount: 20000, recvCur: 'INR', recvAmount: 20000, fee: 0, rate: 1, src: 'same', note: 'Set aside' });
  // Withdrawal of 5,000 from the fund to a2 on 20 Nov.
  d.transfers.push({ id: 'x3', date: '2026-11-20', time: '12:00', from: { type: 'goal', id: 'goal-x' }, to: { type: 'account', id: 'a2' }, sentCur: 'INR', sentAmount: 5000, recvCur: 'INR', recvAmount: 5000, fee: 0, rate: 1, src: 'same', note: 'Take out' });
  assert.equal(Y.goalProgressIn('goal-x'), 15000, '20,000 in less 5,000 out');
  // a1: 115,000 - 20,000 = 95,000. a2: 10,000 + 5,000 = 15,000 (the withdrawal credits a2; it does not debit any account).
  assert.equal(Y.accountBalance('a1'), 95000);
  assert.equal(Y.accountBalance('a2'), 15000);
});

/* ---------- historical exchange-rate snapshots and Master Currency ---------- */

test('an entry keeps the exchange rate it was recorded with, even after the Master Currency changes', () => {
  const { Y, d } = fixture();
  d.transactions.push({ id: 't4', date: '2026-11-05', time: '12:00', accountId: 'a3', currency: 'KES', direction: 'out', amount: 300000, categoryId: 'cat-groceries', note: 'Market', description: 'Market', notes: '', memberId: 'm1', kind: 'expense', payment: 'Cash', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true },
    fx: { master: 'INR', rate: 0.65, amountMaster: 195000, date: '2026-11-05', source: 'fixture' } });
  const snapshot = plain(d.transactions.find((t) => t.id === 't4').fx);
  const balances = Object.fromEntries(d.accounts.map((a) => [a.id, Y.accountBalance(a.id)]));
  Y.applyMaster('USD');
  assert.deepStrictEqual(plain(d.transactions.find((t) => t.id === 't4').fx), snapshot, 'the recorded rate is kept');
  assert.deepStrictEqual(Object.fromEntries(d.accounts.map((a) => [a.id, Y.accountBalance(a.id)])), balances, 'balances unchanged');
});

/* ---------- Spending Plans: allocations, limits, periods, carry-forward, reconciliation ---------- */

function planFor(Y, o) {
  const v = Y.planValidate(o);
  assert.ok(!v.errors || Object.keys(v.errors).length === 0, 'the test plan is valid: ' + JSON.stringify(v.errors || v));
  return { id: o.id, memberId: o.memberId, status: 'active', periodType: o.periodType, start: o.start, end: o.end || null, carry: !!o.carry, completedAt: null,
    createdAt: o.start, note: '', termsLog: [{ from: o.start, terms: v.terms }] };
}

test('a plan’s remaining allowance is its allocation less its covered spending, and uncovered spending is shown apart', () => {
  const { Y, d } = fixture();
  d.transactions.push(
    { id: 'p1', date: '2026-11-03', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 300000, categoryId: 'cat-groceries', note: 'Shop', description: 'Shop', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 300000, date: '2026-11-03', source: 'same' } },
    { id: 'p2', date: '2026-11-20', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 200000, categoryId: 'cat-groceries', note: 'Shop', description: 'Shop', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 200000, date: '2026-11-20', source: 'same' } },
    { id: 'p3', date: '2026-11-21', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 100000, categoryId: 'cat-other', note: 'Gift', description: 'Gift', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 100000, date: '2026-11-21', source: 'same' } });
  // Allocation 10,000.00 for groceries only, 8,000.00 overall. Riya is the member.
  const plan = planFor(Y, { id: 'pl-t', memberId: 'm3', amountMinor: 1000000, overallMinor: 800000, periodType: 'monthly', start: '2026-11-01', categoryMode: 'permitted', categories: ['cat-groceries'] });
  d.plans.push(plan);
  const u = Y.planUsageIn(plan, '2026-11-01', '2026-11-30');
  assert.equal(u.spent, 500000, 'groceries: 3,000 + 2,000');
  assert.equal(u.outside, 100000, 'the gift is outside the allocation and is not counted as spending on it');
  assert.equal(u.count, 2);
  const current = Y.planLedger(plan, '2026-11-29').current;
  assert.equal(current.allowance, 1000000);
  assert.equal(current.remaining, 500000, 'allocation 10,000 less covered spending 5,000');
});

test('a monthly plan that keeps unused allowance carries it into the next month', () => {
  const { Y, d } = fixture();
  d.transactions.push({ id: 'c1', date: '2026-10-08', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 300000, categoryId: 'cat-groceries', note: 'Shop', description: 'Shop', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 300000, date: '2026-10-08', source: 'same' } });
  d.transactions.push({ id: 'c2', date: '2026-11-08', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 500000, categoryId: 'cat-groceries', note: 'Shop', description: 'Shop', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 500000, date: '2026-11-08', source: 'same' } });
  const plan = planFor(Y, { id: 'pl-c', memberId: 'm3', amountMinor: 1000000, overallMinor: 1000000, periodType: 'monthly', start: '2026-10-01', carry: true, categoryMode: 'all' });
  d.plans.push(plan);
  const periods = Y.planLedger(plan, '2026-11-29').periods;
  const oct = periods.find((p) => p.start === '2026-10-01');
  const nov = periods.find((p) => p.start === '2026-11-01');
  // October: 10,000 allocated, 3,000 spent, 7,000 unused carries.
  assert.equal(oct.unused, 700000);
  assert.equal(oct.carryOut, 700000);
  // November: 10,000 + 7,000 = 17,000 allowed, 5,000 spent, 12,000 remains.
  assert.equal(nov.allowance, 1700000);
  assert.equal(nov.remaining, 1200000);
});

test('a weekly plan runs seven-day periods from its start day', () => {
  const { Y, d } = fixture();
  const plan = planFor(Y, { id: 'pl-w', memberId: 'm3', amountMinor: 200000, overallMinor: 200000, periodType: 'weekly', start: '2026-11-02', categoryMode: 'all' });
  d.plans.push(plan);
  const current = Y.planLedger(plan, '2026-11-29').current;
  // 2 Nov + 3 weeks = 23 Nov; the period runs 23 to 29 November.
  assert.equal(current.start, '2026-11-23');
  assert.equal(current.end, '2026-11-29');
});

test('a custom plan covers exactly its chosen dates and is marked ended after them', () => {
  const { Y, d } = fixture();
  const plan = planFor(Y, { id: 'pl-cu', memberId: 'm3', amountMinor: 50000, overallMinor: 50000, periodType: 'custom', start: '2026-11-05', end: '2026-11-20', categoryMode: 'all' });
  d.plans.push(plan);
  const led = Y.planLedger(plan, '2026-11-29');
  assert.equal(led.periods.length, 1);
  assert.equal(led.periods[0].start, '2026-11-05');
  assert.equal(led.periods[0].end, '2026-11-20');
  assert.equal(led.ended, true, 'after 20 November the custom plan has ended');
});

test('an approved request records exactly one expense; a second approval is refused and adds nothing', () => {
  const { Y, d } = fixture();
  const plan = planFor(Y, { id: 'pl-r', memberId: 'm3', amountMinor: 1000000, overallMinor: 1000000, periodType: 'monthly', start: '2026-11-01', categoryMode: 'all' });
  d.plans.push(plan);
  d.planRequests.push({ id: 'rq-t', planId: 'pl-r', memberId: 'm3', status: 'pending', amountMinor: 45000, currency: 'INR', accountId: 'a1', categoryId: 'cat-other', date: '2026-11-18', reason: 'Books', transactionId: null, decidedAt: null, decisionNote: '' });
  Y.state.viewAs = 'm1';
  const before = d.transactions.length;
  const first = Y.planDecide('rq-t', 'approve', 'Yes');
  assert.ok(!first.error, 'first approval accepted');
  assert.equal(d.transactions.length, before + 1, 'exactly one expense recorded');
  const second = Y.planDecide('rq-t', 'approve', 'Again');
  assert.ok(second.error, 'second approval refused');
  assert.equal(d.transactions.length, before + 1, 'no duplicate expense');
  assert.equal(Y.accountBalance('a1'), 115000 - 45000, 'the approved expense is counted once');
});

test('a rejected request records nothing, and a Member cannot decide a request', () => {
  const { Y, d } = fixture();
  d.plans.push(planFor(Y, { id: 'pl-j', memberId: 'm3', amountMinor: 1000000, overallMinor: 1000000, periodType: 'monthly', start: '2026-11-01', categoryMode: 'all' }));
  d.planRequests.push({ id: 'rq-j', planId: 'pl-j', memberId: 'm3', status: 'pending', amountMinor: 9000, currency: 'INR', accountId: 'a1', categoryId: 'cat-other', date: '2026-11-18', reason: 'Snack', transactionId: null, decidedAt: null, decisionNote: '' });
  const before = d.transactions.length;
  Y.state.viewAs = 'm3';
  assert.ok(Y.planDecide('rq-j', 'approve', '').error, 'a Member cannot decide');
  Y.state.viewAs = 'm1';
  assert.ok(!Y.planDecide('rq-j', 'reject', 'Not this time').error);
  assert.equal(d.transactions.length, before, 'a rejected request records nothing');
  assert.ok(Y.planDecide('rq-j', 'approve', '').error, 'a decided request cannot be decided again');
});

/* ---------- duplicate-entry warning for manual expenses ---------- */

test('a manual entry that repeats an existing one (same day, account, amount, kind and description) is flagged', () => {
  const { Y } = fixture();
  const dupe = Y.findPossibleDuplicate({ accountId: 'a1', date: '2026-11-10', amount: 20000, kind: 'expense', description: 'weekly shop' });
  assert.ok(dupe, 'matched on description, ignoring case');
  assert.equal(dupe.id, 't2');
});

test('entries that differ in any one of the five fields are not flagged, and reversed entries do not count', () => {
  const { Y } = fixture();
  const base = { accountId: 'a1', date: '2026-11-10', amount: 20000, kind: 'expense', description: 'Weekly shop' };
  assert.equal(Y.findPossibleDuplicate(Object.assign({}, base, { amount: 20001 })), null);
  assert.equal(Y.findPossibleDuplicate(Object.assign({}, base, { date: '2026-11-11' })), null);
  assert.equal(Y.findPossibleDuplicate(Object.assign({}, base, { accountId: 'a2' })), null);
  assert.equal(Y.findPossibleDuplicate(Object.assign({}, base, { kind: 'income' })), null);
  assert.equal(Y.findPossibleDuplicate(Object.assign({}, base, { description: 'Monthly shop' })), null);
  Y.reverseTransaction('t2', { date: '2026-11-29', reason: 'x' });
  assert.equal(Y.findPossibleDuplicate(base), null, 'a reversed entry no longer counts as recorded');
});

/* ---------- reconciliation: Spending Plan usage equals the entries it covers ---------- */

test('Spending Plan usage reconciles with a hand-summed list of the member’s covered entries', () => {
  const { Y, d } = fixture();
  d.transactions.push({ id: 'r1', date: '2026-11-04', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 70000, categoryId: 'cat-groceries', note: 'A', description: 'A', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 70000, date: '2026-11-04', source: 'same' } });
  d.transactions.push({ id: 'r2', date: '2026-11-07', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 30000, categoryId: 'cat-groceries', note: 'B', description: 'B', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 30000, date: '2026-11-07', source: 'same' } });
  d.transactions.push({ id: 'r3', date: '2026-11-08', time: '12:00', accountId: 'a1', currency: 'INR', direction: 'out', amount: 40000, categoryId: 'cat-groceries', note: 'C', description: 'C', notes: '', memberId: 'm3', kind: 'expense', payment: 'Bank transfer', attachment: false, history: [], reversedBy: null, reverses: null, status: 'posted', planId: null, rec: { source: 'test', manual: true }, fx: { master: 'INR', rate: 1, amountMaster: 40000, date: '2026-11-08', source: 'same' } });
  Y.reverseTransaction('r3', { date: '2026-11-29', reason: 'Wrong' });
  const plan = planFor(Y, { id: 'pl-rec', memberId: 'm3', amountMinor: 1000000, overallMinor: 1000000, periodType: 'monthly', start: '2026-11-01', categoryMode: 'permitted', categories: ['cat-groceries'] });
  d.plans.push(plan);
  // Hand sum of groceries entries by Riya in November: 70,000 + 30,000, and the reversed 40,000 nets to zero.
  const handSum = 70000 + 30000;
  assert.equal(Y.planUsageIn(plan, '2026-11-01', '2026-11-30').spent, handSum);
  assert.equal(Y.planLedger(plan, '2026-11-29').current.spent, handSum);
});
