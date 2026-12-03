'use strict';
/* Phase 11: household dashboard calculations. Each test feeds a summary shaped like dashboard_summary's output
   and checks the totals, the reconciliation, the period rules and the insights. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const { Y } = load();
const D = Y.dashModel;
const plain = (x) => JSON.parse(JSON.stringify(x));

const TODAY = '2026-12-03';

function summary(over) {
  return plain(Object.assign({
    today: TODAY, timezone: 'Asia/Kolkata', period: { from: '2026-11-01', to: '2026-11-30' },
    flows: [], categories: [], accounts: [], assets: [], liabilities: [], goals: [], planned_income: [],
    requests: [], gas: [], vehicle_spend: [], reminders: [], declarations: { latest_period: null, current_month_confirmed: false }
  }, over));
}

test('period choices resolve to inclusive calendar dates', () => {
  assert.deepStrictEqual(plain(D.resolvePeriod('this_month', TODAY)), { ok: true, kind: 'this_month', from: '2026-12-01', to: '2026-12-03', label: 'This month to date' });
  assert.deepStrictEqual([D.resolvePeriod('last_month', TODAY).from, D.resolvePeriod('last_month', TODAY).to], ['2026-11-01', '2026-11-30']);
  assert.deepStrictEqual([D.resolvePeriod('last_3', TODAY).from, D.resolvePeriod('last_3', TODAY).to], ['2026-09-01', '2026-11-30']);
  assert.deepStrictEqual([D.resolvePeriod('last_6', TODAY).from, D.resolvePeriod('last_6', TODAY).to], ['2026-06-01', '2026-11-30']);
  assert.deepStrictEqual([D.resolvePeriod('this_year', TODAY).from, D.resolvePeriod('this_year', TODAY).to], ['2026-01-01', '2026-12-03']);
});

test('last month uses the real length of February, including leap years', () => {
  assert.equal(D.resolvePeriod('last_month', '2028-03-10').to, '2028-02-29');
  assert.equal(D.resolvePeriod('last_month', '2027-03-10').to, '2027-02-28');
  assert.equal(D.resolvePeriod('last_month', '2027-01-05').from, '2026-12-01');
});

test('the period follows the date it is given (the household date, not the device date)', () => {
  assert.equal(D.resolvePeriod('this_month', '2026-01-01').to, '2026-01-01');
  assert.equal(D.resolvePeriod('this_year', '2026-01-01').to, '2026-01-01');
});

test('custom periods are refused when reversed, incomplete or in the future', () => {
  assert.equal(D.resolvePeriod('custom', TODAY, { from: '2026-11-10', to: '2026-11-01' }).ok, false);
  assert.equal(D.resolvePeriod('custom', TODAY, { from: '2026-11-01' }).ok, false);
  assert.equal(D.resolvePeriod('custom', TODAY, { from: '2026-11-01', to: '2026-12-20' }).ok, false);
  assert.equal(D.resolvePeriod('custom', TODAY, { from: '2026-11-01', to: '2026-11-30' }).ok, true);
  assert.equal(D.resolvePeriod('weekly', TODAY).ok, false);
});

test('months spanned counts calendar months touched by the period', () => {
  assert.equal(D.monthsSpanned('2026-09-01', '2026-11-30'), 3);
  assert.equal(D.monthsSpanned('2026-11-15', '2026-11-20'), 1);
  assert.equal(D.monthsSpanned('2026-11-30', '2027-01-01'), 3);
});

test('flows keep each currency separate and report counts and savings rate', () => {
  const s = summary({ flows: [
    { currency: 'INR', income_minor: 10000000, expense_minor: 6000000, income_count: 2, expense_count: 5 },
    { currency: 'KES', income_minor: 0, expense_minor: 250000, income_count: 0, expense_count: 3 }
  ] });
  const f = D.flowTotals(s);
  assert.deepStrictEqual(f.map((x) => x.currency), ['INR', 'KES']);
  assert.equal(f[0].net, 4000000);
  assert.equal(f[0].sample, 7);
  assert.equal(f[0].savingsRate, 0.4);
  assert.equal(f[1].savingsRate, null);
});

test('categories reconcile to the expense total per currency; a mismatch is reported', () => {
  const ok = summary({
    flows: [{ currency: 'INR', income_minor: 0, expense_minor: 900000, income_count: 0, expense_count: 2 }],
    categories: [
      { main: 'Food', sub: 'Groceries', currency: 'INR', minor: 600000, consumption: true },
      { main: 'Savings & Investments', sub: null, currency: 'INR', minor: 300000, consumption: false }
    ]
  });
  assert.equal(D.reconcile(ok).ok, true);
  const bad = summary({
    flows: [{ currency: 'INR', income_minor: 0, expense_minor: 900000, income_count: 0, expense_count: 2 }],
    categories: [{ main: 'Food', sub: null, currency: 'INR', minor: 500000, consumption: true }]
  });
  assert.equal(D.reconcile(bad).ok, false);
  assert.equal(D.reconcile(bad).rows[0].byCategory, 500000);
});

test('operating costs exclude savings; savings are reported separately', () => {
  const s = summary({ categories: [
    { main: 'Household Utilities', sub: 'Piped Gas', currency: 'INR', minor: 120000, consumption: true },
    { main: 'Food', sub: 'Groceries', currency: 'INR', minor: 80000, consumption: true },
    { main: 'Savings & Investments', sub: 'Fixed deposit', currency: 'INR', minor: 50000, consumption: false }
  ] });
  assert.deepStrictEqual(plain(D.operatingCosts(s)), { INR: { operating: 200000, savings: 50000 } });
});

test('cash balances use active accounts only and report mismatched rows without adding them', () => {
  const s = summary({ accounts: [
    { name: 'Current', currency: 'INR', archived: false, balance_minor: 500000, mismatched_rows: 0 },
    { name: 'Old', currency: 'INR', archived: true, balance_minor: 900000, mismatched_rows: 0 },
    { name: 'Wallet', currency: 'KES', archived: false, balance_minor: 30000, mismatched_rows: 1 }
  ] });
  const c = D.cashByCurrency(s);
  assert.deepStrictEqual(plain(c.totals), { INR: 500000, KES: 30000 });
  assert.equal(c.accounts, 2);
  assert.equal(c.mismatchedRows, 1);
  assert.equal(D.attention(s, TODAY).some((i) => i.level === 'needs' && i.dismissable === false), true);
});

test('net worth is assets minus liabilities per currency, with no currency conversion', () => {
  const s = summary({
    assets: [{ currency: 'INR', kind: 'property', minor: 800000000, count: 1 }, { currency: 'INR', kind: 'investment', minor: 50000000, count: 2 }],
    liabilities: [{ currency: 'INR', kind: 'loan', minor: 300000000, count: 1 }, { currency: 'GBP', kind: 'card', minor: 12000, count: 1 }]
  });
  const nw = plain(D.netWorth(s));
  assert.deepStrictEqual(nw.INR, { assets: 850000000, liabilities: 300000000, net: 550000000 });
  assert.deepStrictEqual(nw.GBP, { assets: 0, liabilities: 12000, net: -12000 });
});

test('goal progress is the recorded counter; reached goals and amounts to go are exact', () => {
  const s = summary({ goals: [
    { id: 'g1', name: 'Emergency', currency: 'INR', target_minor: 1000000, saved_minor: 250000 },
    { id: 'g2', name: 'Trip', currency: 'INR', target_minor: 200000, saved_minor: 200000 }
  ] });
  const g = plain(D.goalsView(s));
  assert.equal(g[0].percent, 25);
  assert.equal(g[0].toGo, 750000);
  assert.equal(g[0].reached, false);
  assert.equal(g[1].reached, true);
  assert.equal(g[1].toGo, 0);
});

test('planned income is multiplied by the months in the period and kept apart from actual income', () => {
  const s = summary({
    flows: [{ currency: 'INR', income_minor: 1500000, expense_minor: 0, income_count: 1, expense_count: 0 }],
    planned_income: [{ currency: 'INR', minor: 600000, count: 2 }]
  });
  const pva = plain(D.plannedVsActual(s, 3));
  assert.deepStrictEqual(pva.INR, { planned: 1800000, actual: 1500000, plannedMonths: 3 });
});

test('money requests are grouped by status; approval is not counted as spending', () => {
  const s = summary({
    flows: [{ currency: 'INR', income_minor: 0, expense_minor: 0, income_count: 0, expense_count: 0 }],
    requests: [
      { status: 'approved', currency: 'INR', minor: 250000, count: 1 },
      { status: 'pending', currency: 'INR', minor: 90000, count: 2 },
      { status: 'declined', currency: 'INR', minor: 40000, count: 1 }
    ]
  });
  const r = plain(D.requestTotals(s));
  assert.deepStrictEqual(r, { pending: { INR: 90000 }, approved: { INR: 250000 }, declined: { INR: 40000 } });
  assert.equal(D.flowTotals(s)[0].expense, 0);
});

test('vehicle and gas amounts are kept as separate groups and never mixed across units', () => {
  const s = summary({
    vehicle_spend: [{ source: 'fuel', currency: 'INR', minor: 400000, entries: 4 }, { source: 'other', currency: 'INR', minor: 90000, entries: 1 }],
    gas: [{ kind: 'lpg', currency: 'INR', minor: 110000, entries: 1 }, { kind: 'png', currency: 'INR', minor: 60000, entries: 2 }]
  });
  assert.deepStrictEqual(plain(D.vehicleSpend(s)), { fuel: { INR: 400000 }, other: { INR: 90000 } });
  assert.deepStrictEqual(plain(D.gasSpend(s)), { lpg: { INR: 110000 }, png: { INR: 60000 } });
});

test('reminders are overdue by date or odometer, coming up inside the lead window, otherwise later', () => {
  const base = { title: 'Service', due_on: null, due_odometer: null, current_odometer: null, lead_days: 30, lead_km: 500 };
  assert.equal(D.reminderStatus(Object.assign({}, base, { due_on: '2026-12-01' }), TODAY), 'overdue');
  assert.equal(D.reminderStatus(Object.assign({}, base, { due_odometer: 10000, current_odometer: 10000 }), TODAY), 'overdue');
  assert.equal(D.reminderStatus(Object.assign({}, base, { due_on: '2027-01-02' }), TODAY), 'coming');
  assert.equal(D.reminderStatus(Object.assign({}, base, { due_odometer: 10300, current_odometer: 9900 }), TODAY), 'coming');
  assert.equal(D.reminderStatus(Object.assign({}, base, { due_on: '2027-06-01', due_odometer: 20000, current_odometer: 9000 }), TODAY), 'later');
});

test('attention: overdue compliance can never be dismissed; only coming-up and information items can', () => {
  const s = summary({
    reminders: [
      { id: 'r1', title: 'Engine oil', vehicle: 'Swift', due_on: '2026-11-20', due_odometer: null, current_odometer: null, lead_days: 30, lead_km: 500 },
      { id: 'r2', title: 'Tyres', vehicle: 'Swift', due_on: '2027-01-01', due_odometer: null, current_odometer: null, lead_days: 30, lead_km: 500 }
    ],
    declarations: { latest_period: '2026-10', current_month_confirmed: false }
  });
  const all = D.attention(s, TODAY);
  const keys = all.map((i) => i.key);
  const everything = keys.concat(keys);
  const kept = D.applyDismissals(all, everything);
  assert.equal(kept.some((i) => i.key === 'rem:r1'), true, 'overdue reminder stays after a dismiss attempt');
  assert.equal(kept.some((i) => i.key === 'rem:r2'), false, 'coming-up reminder can be dismissed');
  assert.equal(kept.some((i) => i.key === 'decl:2026-12'), false, 'information item can be dismissed');
});

test('insights state their period and sample size; thin data makes no claim', () => {
  const thin = summary({ flows: [{ currency: 'INR', income_minor: 100000, expense_minor: 900000, income_count: 1, expense_count: 1 }] });
  const out = plain(D.insights(thin, 'November 2026'));
  assert.equal(out.length, 1);
  assert.match(out[0].text, /Not enough records/);
  assert.equal(out[0].sample, 2);
  assert.equal(out[0].period, 'November 2026');

  const spend = summary({
    flows: [{ currency: 'INR', income_minor: 5000000, expense_minor: 2000000, income_count: 2, expense_count: 6 }],
    categories: [
      { main: 'Food', sub: 'Groceries', currency: 'INR', minor: 1200000, consumption: true },
      { main: 'Transport', sub: 'Fuel', currency: 'INR', minor: 800000, consumption: true }
    ]
  });
  const ins = plain(D.insights(spend, 'November 2026'));
  assert.ok(ins.some((i) => /Groceries was 60% of operating spend in INR/.test(i.text) && i.sample === 6));
  assert.ok(ins.some((i) => /more than spending, by 60%/.test(i.text)));
});

test('preferences are cleaned: unknown periods fall back, attention cannot be hidden, lists are capped', () => {
  const p = plain(D.cleanPrefs({ period: 'forever', hidden: ['cash', 'attention', 'bogus'], dismissed: ['a', 5, 'b'] }));
  assert.equal(p.period, 'this_month');
  assert.deepStrictEqual(p.hidden, ['cash']);
  assert.deepStrictEqual(p.dismissed, ['a', 'b']);
  assert.deepStrictEqual(plain(D.cleanPrefs(null)), plain(D.defaultPrefs()));
  assert.equal(D.cleanPrefs({ period: 'last_6' }).period, 'last_6');
});
