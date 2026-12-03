'use strict';
// Phase 4: savings guidance. Expected values are worked out by hand in the comments, from the calendar, closed-form
// arithmetic or the brief's rules. They are not read back from the code under test. Money is in minor units.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

// A clean household: the demonstration records are cleared so every figure here comes from what the test adds.
function env() {
  const e = load();
  e.Y.enterStore();
  e.Y.state.data.transactions = [];
  e.Y.state.data.transfers = [];
  return e;
}
const catId = (Y, name) => Y.state.data.categories.filter((c) => c.name === name)[0].id;
const accountInMaster = (Y) => Y.activeAccounts().filter((a) => a.currency === Y.cur())[0];
const lastMonth = (Y) => Y.shiftMonth(Y.monthPrefix(), 1);
function addTx(Y, o) {
  const acc = accountInMaster(Y);
  const t = {
    id: Y.uid('t'), date: o.date, time: '12:00', accountId: o.accountId || acc.id, currency: o.currency || acc.currency,
    direction: o.kind === 'income' ? 'in' : 'out', amount: o.amount, categoryId: o.categoryName ? catId(Y, o.categoryName) : null,
    note: o.note || 'Test', description: o.note || 'Test', notes: '', merchant: null, recurring: !!o.recurring, memberId: Y.state.data.members[0].id,
    kind: o.kind || 'expense', planId: null, payment: 'Cash', attachment: false,
    fx: Y.fxSnapshot(o.amount, o.currency || acc.currency, Y.cur(), o.date), status: 'posted', history: [], reversedBy: null, reverses: null,
    rec: { source: 'test', manual: true }
  };
  Y.state.data.transactions.push(t);
  return t;
}
const DAY = (m, d) => m + '-' + String(d).padStart(2, '0');
const toDate = (iso) => new Date(iso + 'T00:00:00Z');

/* ---------- micro-savings from ₹1: calendar-based ---------- */

test('₹1 a day follows the calendar: 31 days in January, 28 in February, 365 in a year', () => {
  const { Y } = env();
  assert.equal(Y.countOccurrences('daily', '2027-01-01', '2027-01-01', '2027-01-31'), 31);
  assert.equal(Y.countOccurrences('daily', '2027-01-01', '2027-02-01', '2027-02-28'), 28);
  assert.equal(Y.countOccurrences('daily', '2027-01-01', '2027-01-01', '2027-12-31'), 365);
  // ₹1 = 100 paise. A year of ₹1 a day is 36,500 paise. A typical month is 365 ÷ 12 ≈ 30.42 rupees, i.e. 3042 paise.
  assert.equal(Y.habitAverageMonthly(100, 'daily'), 3042);
});

test('₹5 and ₹10 a day in February 2027 (28 days): 14,000 and 28,000 paise', () => {
  const { Y } = env();
  const h5 = { amount: 500, frequency: 'daily', startDate: '2027-01-01', status: 'active', records: [] };
  const h10 = Object.assign({}, h5, { amount: 1000 });
  assert.equal(Y.habitPlanIn(h5, '2027-02-01', '2027-02-28'), 14000);
  assert.equal(Y.habitPlanIn(h10, '2027-02-01', '2027-02-28'), 28000);
});

test('₹50 a week starting Monday 4 January 2027: four weeks in January and February, five in March', () => {
  const { Y } = env();
  assert.equal(toDate('2027-01-04').getUTCDay(), 1, 'the start date is a Monday');
  const h = { amount: 5000, frequency: 'weekly', startDate: '2027-01-04', status: 'active', records: [] };
  // Mondays in January 2027: 4, 11, 18, 25. In February: 1, 8, 15, 22. In March: 1, 8, 15, 22, 29.
  assert.equal(Y.countOccurrences('weekly', h.startDate, '2027-01-01', '2027-01-31'), 4);
  assert.equal(Y.countOccurrences('weekly', h.startDate, '2027-02-01', '2027-02-28'), 4);
  assert.equal(Y.habitPlanIn(h, '2027-03-01', '2027-03-31'), 25000);
  // Average: ₹50 × 365 ÷ 7 ÷ 12 ≈ ₹217.26, i.e. 21726 paise, which the brief rounds to about ₹217.
  assert.equal(Y.habitAverageMonthly(5000, 'weekly'), 21726);
});

test('a monthly amount is once per calendar month, and a day that is not in a short month uses its last day', () => {
  const { Y } = env();
  // Start on 31 January: February has no 31st, so February uses the 28th and still counts once.
  assert.equal(Y.countOccurrences('monthly', '2027-01-31', '2027-01-01', '2027-02-28'), 2);
  assert.equal(Y.countOccurrences('monthly', '2027-01-15', '2027-01-01', '2027-03-31'), 3);
});

test('a paused or stopped habit adds nothing to projections; its records remain', () => {
  const { Y } = env();
  const h = { amount: 100, frequency: 'daily', startDate: '2027-01-01', status: 'paused', records: [{ date: '2027-01-02', amount: 100, key: '2027-01-02' }] };
  assert.equal(Y.habitPlanIn(h, '2027-01-01', '2027-01-31'), 0);
  assert.equal(Y.habitRecordedIn(h, '2027-01-01', '2027-01-31'), 100);
});

/* ---------- recording and duplicate prevention ---------- */

test('a saving is recorded once per period; a second record for the same day, week or month is refused', () => {
  const { Y } = env();
  const start = Y.addDays(Y.isoToday(), -20);
  const d = Y.habitSave({ title: 'Daily ₹1', amount: 100, frequency: 'daily', startDate: start, goalId: null }, null);
  assert.equal(d.ok, true);
  const daily = Y.guidanceData().habits.filter((x) => x.id === d.id)[0];
  assert.equal(Y.habitRecord(daily.id, { date: start, amount: 100 }).ok, true);
  assert.ok(Y.habitRecord(daily.id, { date: start, amount: 100 }).error, 'the same day cannot be recorded twice');
  assert.equal(Y.habitRecord(daily.id, { date: Y.addDays(start, 1), amount: 100 }).ok, true);
  assert.equal(Y.habitRecordedIn(daily, start, Y.isoToday()), 200);

  const w = Y.habitSave({ title: 'Weekly', amount: 5000, frequency: 'weekly', startDate: start, goalId: null }, null);
  const weekly = Y.guidanceData().habits.filter((x) => x.id === w.id)[0];
  assert.equal(Y.habitRecord(weekly.id, { date: start, amount: 5000 }).ok, true);
  assert.ok(Y.habitRecord(weekly.id, { date: Y.addDays(start, 3), amount: 5000 }).error, 'the same week cannot be recorded twice');
  assert.equal(Y.habitRecord(weekly.id, { date: Y.addDays(start, 7), amount: 5000 }).ok, true);
});

test('a record below ₹1, in the future or before the habit started is refused', () => {
  const { Y } = env();
  const start = Y.addDays(Y.isoToday(), -5);
  const made = Y.habitSave({ title: 'x', amount: 100, frequency: 'daily', startDate: start, goalId: null }, null);
  const h = Y.guidanceData().habits.filter((x) => x.id === made.id)[0];
  assert.equal(Y.habitRecord(h.id, { date: start, amount: 0 }).field, 'hr-amount');
  assert.equal(Y.habitRecord(h.id, { date: Y.addDays(Y.isoToday(), 2), amount: 100 }).field, 'hr-date');
  assert.equal(Y.habitRecord(h.id, { date: Y.addDays(start, -1), amount: 100 }).field, 'hr-date');
});

test('each habit counts for one goal; a recorded amount is counted under that habit only', () => {
  const { Y } = env();
  const start = Y.addDays(Y.isoToday(), -3);
  const goalA = Y.state.data.goals[0].id, goalB = Y.state.data.goals[1].id;
  const a = Y.guidanceData().habits.length; // before
  Y.habitSave({ title: 'A', amount: 100, frequency: 'daily', startDate: start, goalId: goalA }, null);
  Y.habitSave({ title: 'B', amount: 200, frequency: 'daily', startDate: start, goalId: goalB }, null);
  const [ha, hb] = Y.guidanceData().habits.slice(a);
  Y.habitRecord(ha.id, { date: start, amount: 100 });
  assert.equal(ha.goalId, goalA);
  assert.equal(hb.goalId, goalB);
  assert.equal(Y.habitRecordedIn(hb, start, Y.isoToday()), 0, 'habit B is unaffected by habit A’s record');
});

/* ---------- forecast: contributions, calendar and assumed growth ---------- */

test('contributions only: ₹1,000 a month for 12 months is ₹12,000; a one-time ₹5,000 adds to that', () => {
  const { Y } = env();
  const base = { daily: 0, weekly: 0, monthly: 100000, oneTime: 0, increasePct: 0, annualReturnPct: 0 };
  const r = Y.guideForecast(base, '2027-01-01', [3, 12]);
  assert.equal(r[3].contributed, 300000);
  assert.equal(r[3].value, 300000);
  assert.equal(r[12].contributed, 1200000);
  const lump = Y.guideForecast(Object.assign({}, base, { oneTime: 500000 }), '2027-01-01', [12]);
  assert.equal(lump[12].contributed, 1700000);
});

test('an assumed 12% yearly return is an effective annual rate: three months of ₹1,000 end near ₹3,028.56', () => {
  const { Y } = env();
  // Monthly rate q = 1.12^(1/12) − 1 ≈ 0.94888%. Closed form: 1000 × ((1+q)² + (1+q) + 1) = 3,028.56 rupees.
  const q = Math.pow(1.12, 1 / 12) - 1;
  const expected = 100000 * (Math.pow(1 + q, 2) + (1 + q) + 1);
  const r = Y.guideForecast({ daily: 0, weekly: 0, monthly: 100000, oneTime: 0, increasePct: 0, annualReturnPct: 12 }, '2027-01-01', [3]);
  assert.ok(Math.abs(r[3].value - expected) <= 1, 'value ' + r[3].value + ' vs ' + expected);
  assert.ok(Math.abs(r[3].growth - (expected - 300000)) <= 1);
});

test('a 10% yearly increase raises the second year to ₹1,100 a month', () => {
  const { Y } = env();
  const r = Y.guideForecast({ daily: 0, weekly: 0, monthly: 100000, oneTime: 0, increasePct: 10, annualReturnPct: 0 }, '2027-01-01', [24]);
  // Year one: 12 × 1000 = 12,000. Year two: 12 × 1100 = 13,200. Total 25,200 = 2,520,000 paise.
  assert.equal(r[24].contributed, 2520000);
});

test('daily amounts follow the calendar: ₹1 a day starting 1 February 2027 gives ₹28 in that month', () => {
  const { Y } = env();
  const r = Y.guideForecast({ daily: 100, weekly: 0, monthly: 0, oneTime: 0, increasePct: 0, annualReturnPct: 0 }, '2027-02-01', [1]);
  assert.equal(r[1].contributed, 2800);
});

/* ---------- debt repayment scenarios ---------- */

test('a loan with no interest clears in balance ÷ payment months, with no interest', () => {
  const { Y } = env();
  const r = Y.guideDebtRun(1000000, 0, 100000, 0);
  assert.equal(r.months, 10);
  assert.equal(r.interest, 0);
});

test('₹10,000 at 12% a year with ₹1,000 a month: about 10.59 months of payments, so 11 months and about ₹588 interest', () => {
  const { Y } = env();
  // Closed form: n = −ln(1 − rB/P) ÷ ln(1 + r) = −ln(0.9) ÷ ln(1.01) ≈ 10.588. Interest ≈ P·n − B ≈ 58,843 paise.
  const r = Y.guideDebtRun(1000000, 12, 100000, 0);
  assert.equal(r.months, 11);
  assert.ok(Math.abs(r.interest - 58843) < 150, 'interest within rounding of the closed form, got ' + r.interest);
});

test('an extra ₹500 a month on the same loan shortens it and saves interest', () => {
  const { Y } = env();
  const loan = { outstanding: 1000000, ratePct: 12, emi: 100000 };
  const c = Y.guideDebtCompare(loan, 50000);
  // Closed form with ₹1,500 a month: n ≈ 6.93, so 7 months. Interest ≈ 150,000 × 6.93 − 1,000,000 ≈ 39,905 paise.
  assert.equal(c.alt.months, 7);
  assert.equal(c.monthsSaved, 4);
  assert.ok(Math.abs(c.interestSaved - (58843 - 39905)) < 200, 'interest saved ≈ 18,938, got ' + c.interestSaved);
});

test('a payment that does not cover the interest never clears, and the engine says so', () => {
  const { Y } = env();
  // ₹10,000 at 12% a year owes ₹100 interest a month. A ₹50 payment cannot keep up.
  const r = Y.guideDebtRun(1000000, 12, 5000, 0);
  assert.equal(r.never, true);
});

test('no rate or no EMI: the comparison asks for the missing figure and invents nothing', () => {
  const { Y } = env();
  assert.equal(Y.guideDebtCompare({ outstanding: 1000000, ratePct: null, emi: 100000 }, 0).ready, false);
  assert.equal(Y.guideDebtCompare({ outstanding: 1000000, ratePct: 12, emi: null }, 0).ready, false);
});

/* ---------- emergency reserve ---------- */

test('emergency target is essential × months; the suggested monthly amount spreads the remainder over the months chosen', () => {
  const { Y } = env();
  // Essential ₹30,000 a month, 6 months = ₹1,80,000 target. Nothing saved: remaining ₹1,80,000, over 12 months = ₹15,000.
  const a = Y.guideEmergency({ essentialMonthly: 3000000, targetMonths: 6, saved: 0, monthsToTarget: 12 });
  assert.equal(a.target, 18000000);
  assert.equal(a.remaining, 18000000);
  assert.equal(a.suggested, 1500000);
  // Saved ₹45,000: progress 25%, remaining ₹1,35,000, over 12 months = ₹11,250.
  const b = Y.guideEmergency({ essentialMonthly: 3000000, targetMonths: 6, saved: 4500000, monthsToTarget: 12 });
  assert.equal(b.progress, 25);
  assert.equal(b.remaining, 13500000);
  assert.equal(b.suggested, 1125000);
});

test('with no spending record there is no emergency figure, and property or account balances are not counted', () => {
  const { Y } = env();
  assert.equal(Y.guideEmergency({ essentialMonthly: null, targetMonths: 6, saved: 0, monthsToTarget: 12 }).ready, false);
  assert.equal(Y.guideEmergencySaved(), 0, 'no emergency goal contribution, so nothing is counted');
});

/* ---------- health: income, spending, commitments and savings, without double counting ---------- */

test('health: income 50,000, spending 35,000, commitments 2,100, savings 5,000 give a surplus of 12,900 and a 10% savings rate', () => {
  const { Y } = env();
  const m = lastMonth(Y), d = DAY(m, 10), acc = accountInMaster(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: d, note: 'Salary' });
  addTx(Y, { amount: 3000000, date: d, categoryName: 'Groceries' });        // essential
  addTx(Y, { amount: 500000, date: d, categoryName: 'Movies' });            // discretionary
  addTx(Y, { amount: 800000, date: d, categoryName: 'Credit card payment' }); // not counted: the purchases already are
  addTx(Y, { amount: 200000, date: d, categoryName: 'Loan EMI' });          // debt repayment
  addTx(Y, { amount: 10000, date: d, categoryName: 'Late fees & penalties' }); // fee
  addTx(Y, { amount: 300000, date: d, categoryName: 'Recurring deposit' }); // savings category
  Y.state.data.transfers.push({ id: 'x1', date: d, from: { type: 'account', id: acc.id }, to: { type: 'goal', id: Y.state.data.goals[0].id },
    sentCur: acc.currency, sentAmount: 200000, recvCur: acc.currency, recvAmount: 200000, fee: 0, rate: 1, src: 'same', note: 'Set aside' });
  Y.state.data.transfers.push({ id: 'x2', date: d, from: { type: 'account', id: acc.id }, to: { type: 'account', id: acc.id },
    sentCur: acc.currency, sentAmount: 999999, recvCur: acc.currency, recvAmount: 999999, fee: 0, rate: 1, src: 'same', note: 'Move' });
  const h = Y.guideHealth(m);
  assert.equal(h.actualIncome, 5000000);
  assert.equal(h.spending, 3500000);
  assert.equal(h.commitments, 210000, 'loan repayment 2,000 plus late fee 100');
  // Surplus = 50,000 − 35,000 − 2,100 = 12,900 rupees = 1,290,000 paise.
  assert.equal(h.surplus, 1290000);
  // Savings = 3,000 entered as savings category + 2,000 to a goal = 5,000 rupees = 500,000 paise. Rate = 5,000 ÷ 50,000 = 10%.
  assert.equal(h.savingsContributions, 500000);
  assert.equal(h.savingsRate, 10);
  assert.equal(h.unallocated, 790000);
});

test('with negative surplus, no saving suggestion is made and an observation says where things stand', () => {
  const { Y } = env();
  const m = lastMonth(Y), d = DAY(m, 5);
  addTx(Y, { kind: 'income', amount: 100000, date: d });
  addTx(Y, { amount: 300000, date: d, categoryName: 'Groceries' });
  const h = Y.guideHealth(m);
  assert.ok(h.surplus < 0);
  const recs = Y.guideRecommendations(h);
  assert.equal(recs.filter((r) => r.kind === 'saving').length, 0);
  assert.ok(recs.some((r) => r.key.indexOf('spending-ahead') === 0 && r.kind === 'observation'));
});

test('with no income recorded, savings rate and surplus are not shown and the gap is named', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { amount: 300000, date: DAY(m, 5), categoryName: 'Groceries' });
  const h = Y.guideHealth(m);
  assert.equal(h.surplusKnown, false);
  assert.equal(h.savingsRate, null, 'zero income gives no savings rate');
  assert.ok(h.completeness.some((c) => /No income is recorded/.test(c)));
  assert.equal(Y.guideRecommendations(h).filter((r) => r.kind === 'saving').length, 0);
});

test('net worth is shown only from a confirmed declaration; without one it is missing and named', () => {
  const { Y } = env();
  const h = Y.guideHealth(lastMonth(Y));
  assert.equal(h.netWorth, null);
  assert.ok(h.completeness.some((c) => /No financial declaration/.test(c)));
});

test('an entry in a currency with no exchange rate is left out and counted, never guessed', () => {
  const { Y } = env();
  const m = lastMonth(Y), d = DAY(m, 8);
  addTx(Y, { kind: 'income', amount: 5000000, date: d });
  addTx(Y, { amount: 999999, date: d, categoryName: 'Groceries', currency: 'XQZ' });
  const h = Y.guideHealth(m);
  assert.equal(h.actualIncome, 5000000);
  assert.equal(h.essential, 0, 'the unconvertible entry is not in spending');
  assert.ok(h.completeness.some((c) => /no exchange rate/.test(c)));
});

test('reading guidance never changes transactions or transfers (historical integrity)', () => {
  const { Y } = env();
  const m = lastMonth(Y), d = DAY(m, 12);
  addTx(Y, { kind: 'income', amount: 5000000, date: d });
  addTx(Y, { amount: 40000, date: d, categoryName: 'Tea outside' });
  const before = JSON.stringify([Y.state.data.transactions, Y.state.data.transfers]);
  Y.guideSnapshot();
  Y.guideRecommendations(Y.guideHealth(m));
  assert.equal(JSON.stringify([Y.state.data.transactions, Y.state.data.transfers]), before);
});

/* ---------- recommendations: the figures, the gates and the methods ---------- */

test('outside tea and coffee: six purchases give a ₹5 step on two thirds to one third of them, ₹10 to ₹20 a month', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  for (let i = 1; i <= 6; i++) addTx(Y, { amount: 3000, date: DAY(m, i + 2), categoryName: i % 2 ? 'Tea outside' : 'Coffee outside' });
  const recs = Y.guideRecommendations(Y.guideHealth(m));
  const tea = recs.filter((r) => r.key === 'outside-tea')[0];
  assert.ok(tea, 'the tea suggestion is generated');
  // Step ₹5 = 500 paise. One third of 6 = 2 purchases → 1,000 paise. Two thirds of 6 = 4 purchases → 2,000 paise.
  assert.equal(tea.low, 1000);
  assert.equal(tea.high, 2000);
  assert.equal(tea.suggestedHabit.amount, 500);
  assert.equal(tea.confidence, 'medium', 'fewer than eight purchases');
  assert.ok(tea.method.length > 0 && tea.noticed.length > 0 && tea.why.length > 0 && tea.action.length > 0);
});

test('a suggestion never tells the person to stop enjoying something: its language is a choice, not an instruction to eliminate', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  for (let i = 1; i <= 6; i++) addTx(Y, { amount: 3000, date: DAY(m, i + 2), categoryName: 'Tea outside' });
  const tea = Y.guideRecommendations(Y.guideHealth(m)).filter((r) => r.key === 'outside-tea')[0];
  assert.ok(!/eliminate|stop|cut out|never/i.test(tea.action), 'action wording: ' + tea.action);
  assert.ok(/some of those days|choose/i.test(tea.action));
});

test('repeated small purchases: ten snacks under ₹100 total ₹500 and give 10% to 20% as the estimate', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  for (let i = 1; i <= 10; i++) addTx(Y, { amount: 5000, date: DAY(m, i), categoryName: 'Snacks' });
  const r = Y.guideRecommendations(Y.guideHealth(m)).filter((x) => x.key.indexOf('repeat-small:grp-outside') === 0)[0];
  assert.ok(r);
  assert.equal(r.low, 5000);   // 10% of 50,000 paise
  assert.equal(r.high, 10000); // 20%
});

test('possible duplicates are noticed and nothing is removed', () => {
  const { Y } = env();
  const m = lastMonth(Y), d = DAY(m, 9);
  addTx(Y, { kind: 'income', amount: 5000000, date: d });
  addTx(Y, { amount: 50000, date: d, categoryName: 'Movies' });
  addTx(Y, { amount: 50000, date: d, categoryName: 'Movies' });
  const recs = Y.guideRecommendations(Y.guideHealth(m));
  assert.ok(recs.some((r) => r.key.indexOf('duplicates:') === 0 && r.kind === 'observation'));
  assert.equal(Y.state.data.transactions.filter((t) => t.kind === 'expense').length, 2, 'both entries remain');
});

test('late fees are the most that could be avoided: low 0, high the full amount', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  addTx(Y, { amount: 10000, date: DAY(m, 3), categoryName: 'Late fees & penalties' });
  const r = Y.guideRecommendations(Y.guideHealth(m)).filter((x) => x.key.indexOf('late-fees:') === 0)[0];
  assert.equal(r.low, 0);
  assert.equal(r.high, 10000);
});

test('a starter habit appears only when income clearly exceeds spending; its estimate is ₹1 a day averaged over a year', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  addTx(Y, { amount: 100000, date: DAY(m, 2), categoryName: 'Groceries' });
  const r = Y.guideRecommendations(Y.guideHealth(m)).filter((x) => x.key === 'starter-habit')[0];
  assert.ok(r);
  assert.equal(r.low, 3042);
  assert.equal(r.suggestedHabit.amount, 100);
});

test('the emergency suggestion is capped by what is actually left over, and its low end never exceeds the surplus', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  addTx(Y, { amount: 3000000, date: DAY(m, 2), categoryName: 'Groceries' });
  const h = Y.guideHealth(m);
  const r = Y.guideRecommendations(h).filter((x) => x.key === 'emergency-gap')[0];
  // Essential ₹30,000 × 6 = ₹1,80,000 target, nothing saved, over 12 months = ₹15,000 a month = 1,500,000 paise.
  assert.equal(r.high, 1500000);
  assert.equal(r.low, Math.min(1500000, h.surplus));
  assert.equal(r.confidence, 'low', 'only one month of spending is recorded');
});

/* ---------- status: dismissed, snoozed and accepted suggestions ---------- */

test('a dismissed suggestion is hidden; a snoozed one is hidden until its date, then returns as new', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  for (let i = 1; i <= 6; i++) addTx(Y, { amount: 3000, date: DAY(m, i + 2), categoryName: 'Tea outside' });
  const recs = Y.guideRecommendations(Y.guideHealth(m));
  assert.ok(Y.guideVisible(recs).some((r) => r.key === 'outside-tea'));
  Y.guideSetStatus('outside-tea', 'dismissed');
  assert.ok(!Y.guideVisible(recs).some((r) => r.key === 'outside-tea'));
  Y.guideSetStatus('outside-tea', 'snoozed', Y.addDays(Y.isoToday(), 7));
  assert.ok(!Y.guideVisible(recs).some((r) => r.key === 'outside-tea'), 'hidden while snoozed');
  Y.guideSetStatus('outside-tea', 'snoozed', Y.addDays(Y.isoToday(), -1));
  const back = Y.guideVisible(recs).filter((r) => r.key === 'outside-tea')[0];
  assert.ok(back && back.status === 'new', 'returns as new after the snooze date');
});

test('the date a suggestion was generated is kept: it does not move when the list is rebuilt', () => {
  const { Y } = env();
  const m = lastMonth(Y);
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(m, 1) });
  for (let i = 1; i <= 6; i++) addTx(Y, { amount: 3000, date: DAY(m, i + 2), categoryName: 'Tea outside' });
  const recs = Y.guideRecommendations(Y.guideHealth(m));
  const first = Y.guideVisible(recs).filter((r) => r.key === 'outside-tea')[0].generatedOn;
  Y.guideSetStatus('outside-tea', 'accepted');
  const again = Y.guideVisible(recs).filter((r) => r.key === 'outside-tea')[0];
  assert.equal(again.generatedOn, first);
  assert.equal(again.status, 'accepted');
});

/* ---------- the one daily insight: only from real data ---------- */

test('with no real data there is no daily insight: nothing is invented', () => {
  const { Y } = env();
  const h = Y.guideHealth(lastMonth(Y));
  assert.equal(Y.guideDailyInsight(h, []), null);
});

test('a habit planned for today is the daily insight until it is recorded', () => {
  const { Y } = env();
  Y.habitSave({ title: 'Daily ₹1', amount: 100, frequency: 'daily', startDate: Y.isoToday(), goalId: null }, null);
  const i = Y.guideDailyInsight(Y.guideHealth(lastMonth(Y)), []);
  assert.equal(i.kind, 'habit');
});

/* ---------- screens render for a household with data ---------- */

test('the Savings & Insights screens render with data and show no undefined or NaN', () => {
  const { Y } = env();
  const S = Y.screens;
  const m = lastMonth(Y), d = DAY(m, 6), cur = Y.cur();
  addTx(Y, { kind: 'income', amount: 5000000, date: d });
  for (let i = 1; i <= 6; i++) addTx(Y, { amount: 3000, date: DAY(m, i + 2), categoryName: 'Tea outside' });
  Y.habitSave({ title: 'Daily ₹1', amount: 100, frequency: 'daily', startDate: Y.addDays(Y.isoToday(), -2), goalId: null }, null);
  Y.guideSetStatus('x', 'new');
  const pages = {
    overview: S.insights(),
    habits: S.insightsHabits({}),
    habitNew: S.insightsHabits({ new: 'outside-tea' }),
    goals: S.insightsGoals(),
    emergency: S.insightsEmergency(),
    forecast: S.insightsForecast(),
    debt: S.insightsDebt({}),
    dashboard: Y.insightsDashboardHtml()
  };
  Object.keys(pages).forEach((k) => {
    assert.equal(typeof pages[k], 'string', k);
    assert.ok(!/undefined|NaN/.test(pages[k]), k + ' shows no undefined or NaN');
  });
  assert.ok(pages.overview.indexOf('Where you can save') >= 0);
  assert.ok(pages.overview.indexOf('How these numbers are worked out') >= 0);
  assert.ok(cur.length > 0);
});

test('the report month is the last complete month when it has records, otherwise the current month, marked provisional', () => {
  const { Y } = env();
  const cp = Y.monthPrefix();
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(cp, 1) });
  assert.equal(Y.guideReportMonth(), cp, 'only this month has records');
  assert.ok(Y.guideHealth(cp).completeness.some((c) => /provisional/.test(c)), 'a partial month is labelled provisional');
  addTx(Y, { kind: 'income', amount: 5000000, date: DAY(lastMonth(Y), 1) });
  assert.equal(Y.guideReportMonth(), lastMonth(Y), 'a complete month with records is preferred');
});
