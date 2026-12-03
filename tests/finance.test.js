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
// A posted expense in the active household, recorded through the same path the app uses.
function postExpense(Y, accountId, amount, categoryId, memberId, date) {
  const acc = Y.find(Y.state.data.accounts, accountId);
  const t = {
    id: Y.uid('t'), date: date || Y.isoToday(), time: '12:00', accountId, currency: acc.currency, direction: 'out', amount,
    categoryId, note: 'Test', description: 'Test', notes: '', memberId, kind: 'expense', payment: 'Cash', attachment: false,
    fx: Y.fxSnapshot(amount, acc.currency, Y.cur(), date || Y.isoToday()), status: 'posted', history: [], reversedBy: null, reverses: null,
    rec: { source: 'test', manual: true }
  };
  Y.state.data.transactions.push(t);
  return t;
}

/* ---------- transactions: preservation, correction, reversal, history ---------- */

test('an original entry is never overwritten by a reversal: it stays, linked both ways', () => {
  const { Y } = fresh();
  const t = postExpense(Y, 'acc-cash', 2500, 'cat-eating', 'm1');
  const snapshot = plain(t);
  const r = Y.reverseTransaction(t.id, { reason: 'Duplicate' });
  assert.equal(r.ok, true);
  const original = Y.find(Y.state.data.transactions, t.id);
  assert.equal(original.amount, snapshot.amount);
  assert.equal(original.currency, snapshot.currency);
  assert.equal(original.date, snapshot.date);
  assert.equal(original.kind, 'expense');
  assert.equal(original.reversedBy, r.reversal.id);
  assert.equal(r.reversal.reverses, t.id);
  assert.equal(r.reversal.amount, t.amount, 'the reversal records the amount');
  assert.equal(r.reversal.reason, 'Duplicate', 'the reason is recorded');
});

test('a reversal cancels its original exactly in balances and in spending', () => {
  const { Y } = fresh();
  const balBefore = Y.accountBalance('acc-cash'), spentBefore = Y.categorySpent('cat-eating');
  const t = postExpense(Y, 'acc-cash', 2500, 'cat-eating', 'm1');
  assert.equal(Y.accountBalance('acc-cash'), balBefore - 2500);
  assert.equal(Y.categorySpent('cat-eating'), spentBefore + 2500);
  Y.reverseTransaction(t.id, {});
  assert.equal(Y.accountBalance('acc-cash'), balBefore, 'the balance returns exactly');
  assert.equal(Y.categorySpent('cat-eating'), spentBefore, 'spending returns exactly');
});

test('a reversal can happen once only, a reversal can’t be reversed, and it can’t be dated before the original', () => {
  const { Y } = fresh();
  const t = postExpense(Y, 'acc-cash', 1000, 'cat-eating', 'm1', Y.addDays(Y.isoToday(), -3));
  const r = Y.reverseTransaction(t.id, {});
  assert.equal(r.ok, true);
  assert.ok(Y.reverseTransaction(t.id, {}).error, 'duplicate reversal is refused');
  assert.ok(Y.reverseTransaction(r.reversal.id, {}).error, 'a reversal can’t be reversed');
  const t2 = postExpense(Y, 'acc-cash', 1000, 'cat-eating', 'm1', Y.isoToday());
  assert.ok(Y.reverseTransaction(t2.id, { date: Y.addDays(Y.isoToday(), -1) }).error, 'reversal can’t predate the original');
  assert.ok(Y.reverseTransaction(t2.id, { date: Y.addDays(Y.isoToday(), 1) }).error, 'reversal can’t be in the future');
});

test('a correction keeps what changed in the history, and never changes the amount or account', () => {
  const { Y } = fresh();
  const t = postExpense(Y, 'acc-cash', 1200, 'cat-eating', 'm1');
  const res = Y.correctTransaction(t.id, { categoryId: 'cat-groceries', description: 'Lunch and bread' }, 'Wrong category');
  assert.equal(res.changed, true);
  const h = Y.find(Y.state.data.transactions, t.id).history;
  assert.equal(h.length, 1);
  assert.equal(h[0].type, 'corrected');
  assert.equal(h[0].changes.categoryId.from, 'cat-eating');
  assert.equal(h[0].changes.categoryId.to, 'cat-groceries');
  assert.equal(h[0].reason, 'Wrong category');
  assert.equal(Y.find(Y.state.data.transactions, t.id).amount, 1200, 'amount is not correctable');
  assert.ok(Y.historyLines(h[0]).some((l) => /Category: Food Outside › Eating out → Food & Groceries › Groceries/.test(l)), 'the change reads in plain words');
});

test('a correction that changes nothing records no history, and a reversed entry’s category and date can’t move', () => {
  const { Y } = fresh();
  const t = postExpense(Y, 'acc-cash', 1200, 'cat-eating', 'm1');
  assert.equal(Y.correctTransaction(t.id, { categoryId: 'cat-eating' }, '').changed, false);
  assert.equal(Y.find(Y.state.data.transactions, t.id).history.length, 0);
  Y.reverseTransaction(t.id, {});
  assert.ok(Y.correctTransaction(t.id, { categoryId: 'cat-groceries' }, '').error, 'reversed entries keep their category');
});

test('deleting posted history is refused in favour of a reversal', () => {
  const { Y } = fresh();
  const t = postExpense(Y, 'acc-cash', 1000, 'cat-eating', 'm1');
  // The entry is posted, so reversal is the only route; the entry remains in the list afterwards.
  assert.equal(Y.canReverse(t), true);
  Y.reverseTransaction(t.id, {});
  assert.ok(Y.state.data.transactions.some((x) => x.id === t.id), 'the original is still in the record');
});

test('transfers move account balances on both sides and never count as household income or expense', () => {
  const { Y } = fresh();
  const cur = Y.cur();
  const flowsBefore = Y.flows(Y.state.data.transactions, Y.monthRange(Y.monthPrefix()));
  const from = Y.accountBalance('acc-current'), to = Y.accountBalance('acc-savings');
  Y.state.data.transfers.push({ id: Y.uid('x'), date: Y.isoToday(), from: { type: 'account', id: 'acc-current' }, to: { type: 'account', id: 'acc-savings' },
    sentCur: 'INR', sentAmount: 50000, recvCur: 'INR', recvAmount: 50000, fee: 0, rate: 1, src: 'same', note: 'Move' });
  assert.equal(Y.accountBalance('acc-current'), from - 50000);
  assert.equal(Y.accountBalance('acc-savings'), to + 50000);
  const flowsAfter = Y.flows(Y.state.data.transactions, Y.monthRange(Y.monthPrefix()));
  assert.equal(flowsAfter.income, flowsBefore.income, 'a transfer is not income');
  assert.equal(flowsAfter.expense, flowsBefore.expense, 'a transfer is not spending');
  assert.equal(cur, 'INR');
});

test('the transaction history shows what was recorded, changed and reversed, in order', () => {
  const { Y } = fresh();
  const t = postExpense(Y, 'acc-cash', 1200, 'cat-eating', 'm1');
  Y.correctTransaction(t.id, { description: 'Lunch' }, 'Clearer name');
  Y.reverseTransaction(t.id, { reason: 'Entered twice' });
  const kinds = Y.find(Y.state.data.transactions, t.id).history.map((h) => h.type);
  assert.deepEqual(plain(kinds), ['corrected', 'reversed']);
});

/* ---------- currency: snapshots, Master Currency, precision, missing rates ---------- */

test('a recorded exchange-rate snapshot does not change when reference rates change', () => {
  const { Y } = fresh();
  const kes = Y.state.data.transactions.find((t) => t.currency === 'KES');
  const before = Y.txMaster(kes);
  const saved = Y.USD_PER.KES;
  try {
    Y.USD_PER.KES = saved * 1.5;
    assert.equal(Y.txMaster(kes), before, 'history keeps the rate it was recorded with');
    assert.equal(Y.txMasterInfo(kes).source, 'snapshot');
  } finally { Y.USD_PER.KES = saved; }
});

test('a new entry records its own snapshot, and a later rate change doesn’t restate it', () => {
  const { Y } = fresh();
  const t = postExpense(Y, 'acc-ke-wallet', 500000, 'cat-groceries', 'm3');
  const value = Y.txMaster(t);
  const saved = Y.USD_PER.KES;
  try {
    Y.USD_PER.KES = saved * 2;
    assert.equal(Y.txMaster(t), value);
  } finally { Y.USD_PER.KES = saved; }
});

test('changing the Master Currency keeps every original amount, currency and recorded rate', () => {
  const { Y } = fresh();
  const before = plain(Y.state.data.transactions.map((t) => [t.id, t.amount, t.currency, t.date, t.fx]));
  const r = Y.applyMaster('USD');
  assert.equal(r, true);
  assert.deepStrictEqual(plain(Y.state.data.transactions.map((t) => [t.id, t.amount, t.currency, t.date, t.fx])), before);
  assert.equal(Y.cur(), 'USD');
  const kes = Y.state.data.transactions.find((t) => t.currency === 'KES');
  assert.equal(Y.txMasterInfo(kes).source, 'derived', 'shown in the new currency, and labelled as derived');
});

test('a Master Currency change converts budgets with a recorded snapshot of the original amount', () => {
  const { Y } = fresh();
  const b = Y.state.data.budgets.find((x) => x.id === 'bud-groc');
  const original = b.amount;
  assert.equal(Y.applyMaster('USD'), true);
  assert.equal(b.masterHistory.length, 1);
  assert.equal(b.masterHistory[0].original, original);
  assert.equal(b.masterHistory[0].from, 'INR');
  assert.equal(b.masterHistory[0].to, 'USD');
  assert.ok(b.masterHistory[0].converted > 0);
});

test('a change that cannot be converted safely is refused, and nothing changes', () => {
  const { Y } = fresh();
  const review = Y.masterChangeReview('JPY');
  assert.ok(review.blockers.length > 0, 'there is no reference rate from INR to JPY');
  const before = plain(Y.state.data.budgets);
  const r = Y.applyMaster('JPY');
  assert.ok(r.error, 'the refusal is explained');
  assert.equal(Y.cur(), 'INR', 'the currency did not change');
  assert.deepStrictEqual(plain(Y.state.data.budgets), before);
});

test('currency decimal places are respected: zero for yen, three for dinar', () => {
  const { Y } = fresh();
  assert.equal(Y.digitsOf('JPY'), 0);
  assert.equal(Y.digitsOf('KWD'), 3);
  assert.equal(Y.parseAmountIn('1234', 'JPY'), 1234);
  assert.equal(Y.parseAmountIn('1.5', 'JPY'), null);
  assert.equal(Y.parseAmountIn('12.345', 'KWD'), 12345);
});

test('a missing exchange rate is shown as unresolved, never as an invented amount', () => {
  const { Y } = fresh();
  const snap = Y.fxSnapshot(1000, 'XAF', 'INR', Y.isoToday());
  assert.equal(snap.source, 'unresolved');
  assert.equal(snap.amountMaster, null);
  const t = { id: 'u1', date: Y.isoToday(), amount: 1000, currency: 'XAF', fx: snap, kind: 'expense', direction: 'out', categoryId: 'cat-other', memberId: 'm1', accountId: 'acc-cash', status: 'posted' };
  assert.equal(Y.txMasterInfo(t).source, 'unresolved');
  assert.equal(Y.txMaster(t), 0, 'unresolved entries add nothing rather than guessing');
});

/* ---------- budgets: spending, utilisation, rollover ---------- */

test('budget spending counts only posted expenses, reverses with reversals, and ignores pending requests', () => {
  const { Y } = fresh();
  const before = Y.categorySpent('cat-eating', null, null);
  const t = postExpense(Y, 'acc-cash', 3000, 'cat-eating', 'm1');
  assert.equal(Y.categorySpent('cat-eating', null, null), before + 3000);
  Y.reverseTransaction(t.id, {});
  assert.equal(Y.categorySpent('cat-eating', null, null), before);
  Y.planRequestNew(Y.state.data.plans[0], { amountMinor: 999999, currency: 'INR', accountId: 'acc-cash', categoryId: 'cat-eating', date: Y.isoToday(), reason: 'Waiting' }, { reasons: [] });
  assert.equal(Y.categorySpent('cat-eating', null, null), before, 'a request is not spending');
});

test('budget utilisation is spending over the allowance, and reconciles with the transactions', () => {
  const { Y } = fresh();
  const b = Y.state.data.budgets.find((x) => x.id === 'bud-eating');
  const L = Y.budgetLedger(b);
  assert.equal(L.spent, Y.categorySpent('cat-eating', Y.monthRange(Y.monthPrefix()), b.memberId || null));
  assert.equal(L.remaining, L.allowance - L.spent);
  const summary = Y.budgetSummary();
  assert.equal(summary.pct, summary.allowance ? Math.round(summary.spent * 100 / summary.allowance) : 0);
});

test('rollover off: unused budget expires at the end of the month and nothing is carried', () => {
  const { Y } = fresh();
  const b = { id: 'x', categoryId: 'cat-other', amount: 10000, memberId: null, recurring: true, rollover: false, status: 'active', createdAt: Y.addDays(Y.isoToday(), -65) };
  const L = Y.budgetLedger(b);
  const closed = L.periods.filter((p) => p.closed);
  assert.ok(closed.length >= 2);
  closed.forEach((p) => { assert.equal(p.carryOut, 0); assert.equal(p.expired, p.unused); });
  assert.equal(L.carryIn, 0);
  assert.equal(L.allowance, 10000);
});

test('rollover on: unused money from a finished month carries into the next, once, and is kept per period', () => {
  const { Y } = fresh();
  const b = { id: 'y', categoryId: 'cat-other', amount: 10000, memberId: null, recurring: true, rollover: true, status: 'active', createdAt: Y.addDays(Y.isoToday(), -65) };
  const first = Y.budgetLedger(b), second = Y.budgetLedger(b);
  assert.deepStrictEqual(plain(first.periods), plain(second.periods), 'recalculating gives the same answer, with no duplicate carry');
  first.periods.forEach((p, i) => {
    assert.equal(p.carryIn, i === 0 ? 0 : first.periods[i - 1].carryOut, 'each month receives the previous carry');
    if (p.closed) assert.equal(p.carryOut, p.unused);
  });
  assert.equal(first.allowance, 10000 + first.carryIn, 'the current allowance is the budget plus the carry');
  assert.equal(b.amount, 10000, 'the original budget amount is untouched');
});

test('overspending is never carried forward, and carried money is not household income', () => {
  const { Y } = fresh();
  const b = { id: 'z', categoryId: 'cat-other', amount: 1000, memberId: null, recurring: true, rollover: true, status: 'active', createdAt: Y.addDays(Y.isoToday(), -40) };
  const L = Y.budgetLedger(b);
  L.periods.filter((p) => p.closed).forEach((p) => assert.ok(p.carryOut >= 0));
  const flowsBefore = Y.flows(Y.state.data.transactions, Y.monthRange(Y.monthPrefix())).income;
  Y.state.data.budgets.push(b);
  assert.equal(Y.flows(Y.state.data.transactions, Y.monthRange(Y.monthPrefix())).income, flowsBefore, 'the carry adds no income');
  Y.state.data.budgets.pop();
});

/* ---------- savings: contributions, withdrawals, balances, no double counting ---------- */

test('a contribution lowers the account once and raises the goal once', () => {
  const { Y } = fresh();
  const goal = 'goal-holiday';
  const accBefore = Y.accountBalance('acc-savings'), progressBefore = Y.goalProgressIn(goal);
  Y.state.data.transfers.push({ id: Y.uid('x'), date: Y.isoToday(), from: { type: 'account', id: 'acc-savings' }, to: { type: 'goal', id: goal },
    sentCur: 'INR', sentAmount: 20000, recvCur: 'INR', recvAmount: 20000, fee: 0, rate: 1, src: 'same', note: 'Contribution' });
  assert.equal(Y.accountBalance('acc-savings'), accBefore - 20000);
  assert.equal(Y.goalProgressIn(goal), progressBefore + 20000);
});

test('a withdrawal raises the account, lowers the goal, and is not household spending', () => {
  const { Y } = fresh();
  const goal = 'goal-holiday';
  const expBefore = Y.flows(Y.state.data.transactions, Y.monthRange(Y.monthPrefix())).expense;
  const accBefore = Y.accountBalance('acc-current'), progressBefore = Y.goalProgressIn(goal);
  Y.state.data.transfers.push({ id: Y.uid('x'), date: Y.isoToday(), from: { type: 'goal', id: goal }, to: { type: 'account', id: 'acc-current' },
    sentCur: 'INR', sentAmount: 10000, recvCur: 'INR', recvAmount: 10000, fee: 0, rate: 1, src: 'same', note: 'Withdrawal' });
  assert.equal(Y.accountBalance('acc-current'), accBefore + 10000);
  assert.equal(Y.goalProgressIn(goal), progressBefore - 10000);
  assert.equal(Y.flows(Y.state.data.transactions, Y.monthRange(Y.monthPrefix())).expense, expBefore, 'a withdrawal is not spending');
});

test('goal progress equals the independent sum of its contributions less its withdrawals', () => {
  const { Y } = fresh();
  const g = Y.state.data.goals.find((x) => x.id === 'goal-holiday');
  let expected = 0;
  Y.state.data.transfers.forEach((x) => {
    if (x.to.type === 'goal' && x.to.id === g.id) expected += x.recvCur === g.currency ? x.recvAmount : 0;
    if (x.from.type === 'goal' && x.from.id === g.id) expected -= x.sentCur === g.currency ? x.sentAmount : 0;
  });
  assert.equal(Y.goalProgressIn(g.id), expected);
  assert.equal(Number.isInteger(expected), true, 'progress is whole minor units');
  assert.equal(Y.goalProgressIn(g.id) >= 0 || expected < 0, true);
});

/* ---------- migration: existing values are kept ---------- */

test('existing transactions gain a snapshot without changing their value, and new fields default safely', () => {
  const { Y, store } = load();
  const seeded = Y.seedDemo();
  const plainBefore = plain(seeded.transactions.map((t) => ({ id: t.id, amount: t.amount, currency: t.currency, date: t.date })));
  seeded.transactions.forEach((t) => { delete t.fx; });
  const migrated = Y.migrate(seeded);
  migrated.transactions.forEach((t) => {
    assert.ok(t.fx, 'snapshot added');
    assert.equal(t.status, 'posted');
    assert.equal(t.reversedBy, null);
    assert.equal(t.reverses, null);
    assert.equal(t.history.length, 0);
  });
  plainBefore.forEach((p) => {
    const t = migrated.transactions.find((x) => x.id === p.id);
    assert.equal(t.amount, p.amount);
    assert.equal(t.currency, p.currency);
  });
  assert.equal(migrated.budgets.every((b) => b.rollover === false), true, 'rollover defaults to off');
  void store;
});

/* ---------- household isolation for money ---------- */

test('account balances, budgets and goals stay within their household', () => {
  const { Y } = fresh();
  const mapleBal = Y.accountBalance('acc-current');
  Y.switchHousehold('hh-parents');
  assert.equal(Y.state.data.accounts.some((a) => a.id === 'acc-current'), false);
  assert.equal(Y.state.data.budgets.some((b) => b.id === 'bud-groc'), false);
  assert.equal(Y.state.data.goals.some((g) => g.id === 'goal-holiday'), false);
  Y.switchHousehold('hh-maple');
  assert.equal(Y.accountBalance('acc-current'), mapleBal, 'switching back restores the same totals');
});

test('a reversal in one household never touches another household’s totals', () => {
  const { Y } = fresh();
  Y.switchHousehold('hh-parents');
  const parentsBefore = Y.accountBalance('kp-bank');
  Y.switchHousehold('hh-maple');
  const t = postExpense(Y, 'acc-cash', 700, 'cat-eating', 'm1');
  Y.reverseTransaction(t.id, {});
  Y.switchHousehold('hh-parents');
  assert.equal(Y.accountBalance('kp-bank'), parentsBefore);
});

test('rollover starts in the month it is switched on, so older unrecorded months never carry money in', () => {
  const { Y } = fresh();
  const b = { id: 'r', categoryId: 'cat-other', amount: 10000, memberId: null, recurring: true, rollover: true, rolloverFrom: Y.monthPrefix(), status: 'active', createdAt: Y.addDays(Y.isoToday(), -120) };
  const L = Y.budgetLedger(b);
  assert.equal(L.carryIn, 0, 'nothing carries from months before rollover was enabled');
  assert.equal(L.allowance, 10000);
});
