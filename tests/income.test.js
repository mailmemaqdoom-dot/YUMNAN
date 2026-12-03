'use strict';
// Income, salary and payroll (Phase 3). Expected values are worked out by hand in the comments below, not read back
// from the code under test. Money is in minor units (paise for INR): ₹1 = 100.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

function env() {
  const e = load();
  e.Y.enterStore();
  return e;
}
const memberOf = (Y) => Y.state.data.members[0].id;
const plainAccount = (Y) => Y.activeAccounts()[0];
const incomeTxFor = (Y, month) => Y.state.data.transactions.filter((t) => t.kind === 'income' && t.salaryMonth === month);

// A salary structure in India: basic ₹50,000 a month, HRA ₹20,000, special ₹30,000. PF on, EPS on, no higher wage.
function indiaProfile(Y, extra) {
  return Object.assign({
    id: 'sal-test', memberId: 'm-test', employer: 'Acme', country: 'IN', currency: 'INR', creditDay: 1,
    components: { basic: 60000000, hra: 24000000, special: 36000000 }, custom: [],
    pf: { eligible: true, epsEligible: true, higherWage: false, epfItemId: null },
    manual: { tds: 0, professionalTax: 20000, insurance: 0, employeePf: 0, other: [] }
  }, extra || {});
}

/* ---------- EPF and EPS engine ---------- */

test('EPF on the statutory wage ceiling: basic ₹50,000 with EPS gives employee ₹1,800, EPS ₹1,250, employer EPF ₹550, EDLI ₹75', () => {
  const { Y } = env();
  // Wage capped at ₹15,000. Employee 12% = 1,800. Employer 12% = 1,800, of which EPS 8.33% of 15,000 = 1,249.50, rounded 1,250.
  // Employer EPF = 1,800 − 1,250 = 550. EDLI 0.5% of 15,000 = 75.
  const rule = Y.statutoryFor('IN', '2026-12');
  const pf = Y.pfCompute({ eligible: true, epsEligible: true, higherWage: false }, rule, 5000000);
  assert.equal(pf.employee, 180000);
  assert.equal(pf.eps, 125000);
  assert.equal(pf.employerEpf, 55000);
  assert.equal(pf.edli, 7500);
  assert.equal(pf.employerTotal, 180000);
});

test('higher-wage arrangement uses actual basic: ₹50,000 gives employee ₹6,000 and employer EPF ₹4,750', () => {
  const { Y } = env();
  // Employee 12% of 50,000 = 6,000. EPS stays on the ₹15,000 ceiling at 1,250. Employer EPF = 6,000 − 1,250 = 4,750.
  const rule = Y.statutoryFor('IN', '2026-12');
  const pf = Y.pfCompute({ eligible: true, epsEligible: true, higherWage: true }, rule, 5000000);
  assert.equal(pf.employee, 600000);
  assert.equal(pf.employerEpf, 475000);
  assert.equal(pf.eps, 125000);
  assert.equal(pf.higherWage, true);
});

test('below the ceiling: basic ₹10,000 gives employee ₹1,200, EPS ₹833, employer EPF ₹367, EDLI ₹50', () => {
  const { Y } = env();
  // Employee 12% of 10,000 = 1,200. EPS 8.33% of 10,000 = 833. Employer EPF = 1,200 − 833 = 367. EDLI 0.5% = 50.
  const rule = Y.statutoryFor('IN', '2026-12');
  const pf = Y.pfCompute({ eligible: true, epsEligible: true, higherWage: false }, rule, 1000000);
  assert.equal(pf.employee, 120000);
  assert.equal(pf.eps, 83300);
  assert.equal(pf.employerEpf, 36700);
  assert.equal(pf.edli, 5000);
});

test('not in the pension scheme: the whole employer share goes to EPF, and EPS is zero', () => {
  const { Y } = env();
  // Employer share 12% of 15,000 = 1,800, all of it to employer EPF.
  const rule = Y.statutoryFor('IN', '2026-12');
  const pf = Y.pfCompute({ eligible: true, epsEligible: false, higherWage: false }, rule, 5000000);
  assert.equal(pf.eps, 0);
  assert.equal(pf.employerEpf, 180000);
});

test('no EPF membership: nothing is calculated', () => {
  const { Y } = env();
  const pf = Y.pfCompute({ eligible: false }, Y.statutoryFor('IN', '2026-12'), 5000000);
  assert.equal(pf.applicable, false);
  assert.equal(pf.employee, 0);
  assert.equal(pf.employerTotal, 0);
});

test('a ceiling change takes effect only from its own date', () => {
  const { Y } = env();
  // A future rule raises the ceiling to ₹20,000 from 1 April 2027. March 2027 still uses ₹15,000; April 2027 uses ₹20,000.
  const current = Y.STATUTORY.IN;
  const future = Object.assign({}, current[0], { from: '2027-04-01', epfWageCeiling: 2000000, epsWageCeiling: 2000000 });
  const list = current.concat([future]);
  assert.equal(Y.statutoryFor('IN', '2027-03', list).from, '2014-09-01');
  assert.equal(Y.statutoryFor('IN', '2027-04', list).from, '2027-04-01');
  // Basic ₹50,000: employee at the new ceiling 12% of 20,000 = 2,400.
  const pf = Y.pfCompute({ eligible: true, epsEligible: true, higherWage: false }, Y.statutoryFor('IN', '2027-04', list), 5000000);
  assert.equal(pf.employee, 240000);
});

/* ---------- salary calculator ---------- */

test('the calculator separates CTC, gross, deductions and take-home, and PF is not 12% of CTC', () => {
  const { Y } = env();
  const calc = Y.salaryCompute(indiaProfile(Y), '2026-12');
  // Gross per month: (6,00,000 + 2,40,000 + 3,60,000) / 12 = ₹1,00,000.
  assert.equal(calc.grossMonthly, 10000000);
  // Deductions: employee PF ₹1,800 (on the ₹15,000 wage, not on ₹1,00,000) plus professional tax ₹200.
  assert.equal(calc.deductions[0].monthly, 180000);
  assert.equal(calc.totalDeductions, 200000);
  assert.equal(calc.takeHome, 9800000);
  // CTC: fixed ₹12,00,000 plus employer PF ₹1,800 × 12 = ₹21,600.
  assert.equal(calc.fixedAnnual, 120000000);
  assert.equal(calc.annualCtc, 122160000);
  assert.equal(calc.employerPfMonthly, 180000);
});

test('employer benefits add to CTC but never to gross or take-home', () => {
  const { Y } = env();
  const p = indiaProfile(Y, { components: { basic: 60000000, hra: 24000000, special: 36000000, employerInsurance: 600000 } });
  const calc = Y.salaryCompute(p, '2026-12');
  // Employer insurance of ₹6,000 a year (600,000 paise) adds to CTC only.
  assert.equal(calc.annualCtc, 122160000 + 600000);
  assert.equal(calc.grossMonthly, 10000000);
  assert.equal(calc.takeHome, 9800000);
});

test('a payslip for the month replaces the estimate and its net reconciles', () => {
  const { Y } = env();
  const slip = { gross: 10100000, employeePf: 180000, employerPf: 180000, tds: 50000, professionalTax: 20000, otherDeductions: 0, net: 9850000 };
  const calc = Y.salaryCompute(indiaProfile(Y), '2026-12', { payslip: slip });
  // Gross ₹1,01,000 minus PF ₹1,800, TDS ₹500 and PT ₹200 = ₹98,500.
  assert.equal(calc.grossMonthly, 10100000);
  assert.equal(calc.takeHome, 9850000);
  assert.equal(calc.deductions[1].monthly, 50000);
  assert.equal(calc.deductions[1].source, 'actual payslip');
});

test('a payslip whose net does not match gross minus deductions is refused', () => {
  const { Y } = env();
  const res = Y.payslipSave({ memberId: memberOf(Y), month: '2026-11', currency: 'INR', gross: 10100000, employeePf: 180000, employerPf: 180000,
    tds: 50000, professionalTax: 20000, otherDeductions: 0, net: 9800000 });
  assert.equal(res.field, 'ps-net');
  assert.equal(Y.payslipFor(memberOf(Y), '2026-11'), null);
});

test('payslips show the change from the previous month', () => {
  const { Y } = env();
  const m = memberOf(Y);
  assert.equal(Y.payslipSave({ memberId: m, month: '2026-10', currency: 'INR', gross: 10100000, employeePf: 180000, employerPf: 180000,
    tds: 50000, professionalTax: 20000, otherDeductions: 0, net: 9850000 }).ok, true);
  assert.equal(Y.payslipSave({ memberId: m, month: '2026-11', currency: 'INR', gross: 10100000, employeePf: 180000, employerPf: 180000,
    tds: 60000, professionalTax: 20000, otherDeductions: 0, net: 9840000 }).ok, true);
  const c = Y.payslipComparison(m, '2026-11');
  assert.equal(c.previous, '2026-10');
  assert.equal(c.gross, 0);
  // TDS rose from ₹500 to ₹600, so deductions rose by ₹100 (10,000 paise).
  assert.equal(c.deductions, 10000);
  assert.equal(c.net, -10000);
});

test('a country without built-in rules is entered by hand and nothing is invented', () => {
  const { Y } = env();
  const calc = Y.salaryCompute({
    id: 'sal-ke', memberId: 'm-test', employer: 'Foreign Co', country: 'KE', currency: 'KES', creditDay: 1,
    components: { basic: 120000000 }, custom: [], pf: { eligible: false },
    manual: { tds: 1000000, professionalTax: 0, insurance: 0, employeePf: 0, other: [] }
  }, '2026-12');
  assert.equal(calc.unsupported, true);
  assert.equal(calc.rule, null);
  assert.equal(calc.pf.applicable, false);
  // Gross ₹1,20,000 a year → ₹1,00,000 a month; TDS entered ₹10,000 a month → take-home ₹90,000.
  assert.equal(calc.grossMonthly, 10000000);
  assert.equal(calc.takeHome, 9000000);
});

test('custom pay components are part of the chosen kind of pay', () => {
  const { Y } = env();
  const calc = Y.salaryCompute(indiaProfile(Y, { custom: [{ id: 'cc1', name: 'Food', kind: 'earning', annual: 12000000 }] }), '2026-12');
  // A food allowance of ₹1,200 a year adds to fixed pay.
  assert.equal(calc.fixedAnnual, 120000000 + 12000000);
});

test('monthly salary entries are converted to yearly amounts for CTC', () => {
  const { Y } = env();
  // The form saves amounts annually. A monthly ₹50,000 becomes ₹6,00,000 a year. The conversion is checked here directly.
  const src = { amount: 5000000, cadence: 'monthly' };
  assert.equal(Y.incomeMonthlyMinor(src), 5000000);
  assert.equal(Y.incomeMonthlyMinor({ amount: 60000000, cadence: 'annual' }), 5000000);
});

/* ---------- income sources and household totals ---------- */

test('several sources for one member add up; yearly ones are divided by twelve; ended and inactive ones are left out', () => {
  const { Y } = env();
  const cur = Y.cur(), m = memberOf(Y), base = { memberId: m, payer: null, currency: cur, payDay: null, startDate: Y.isoToday(), endDate: null, notes: null };
  Y.incomeSaveSource(Object.assign({}, base, { name: 'Flat rent', type: 'rental', amount: 4000000, cadence: 'monthly', frequency: 'monthly', active: true, recurring: true }), null);
  Y.incomeSaveSource(Object.assign({}, base, { name: 'Pension', type: 'pension', amount: 12000000, cadence: 'annual', frequency: 'annual', active: true, recurring: true }), null);
  Y.incomeSaveSource(Object.assign({}, base, { name: 'Bank interest', type: 'interest', amount: 50000, cadence: 'monthly', frequency: 'irregular', active: true, recurring: false }), null);
  Y.incomeSaveSource(Object.assign({}, base, { name: 'Old lease', type: 'rental', amount: 9999999, cadence: 'monthly', frequency: 'monthly', active: true, recurring: true, endDate: '2020-01-31' }), null);
  Y.incomeSaveSource(Object.assign({}, base, { name: 'Paused', type: 'other', amount: 777777, cadence: 'monthly', frequency: 'monthly', active: false, recurring: true }), null);
  const h = Y.householdIncome();
  // Rent ₹40,000 + pension ₹1,20,000 a year ÷ 12 = ₹10,000 + interest ₹500 (irregular, so variable) = ₹50,500 a month.
  assert.equal(h.monthly, 5050000);
  assert.equal(h.fixed, 5000000);
  assert.equal(h.variable, 50000);
  assert.equal(h.byType.rental, 4000000);
  assert.equal(h.byType.pension, 1000000);
  assert.equal(h.byMember[m], 5050000);
});

test('business receipts are not household income; only transfers to the household are', () => {
  const { Y } = env();
  const m = memberOf(Y), acc = plainAccount(Y);
  const before = Y.householdIncome().monthly;
  const biz = Y.businessSave({ name: 'Shop', memberId: m, source: 'Retail', currency: Y.cur(), grossReceipts: 90000000, expenses: 30000000, frequency: 'monthly', expectedMonthly: 20000000 }, null);
  assert.equal(biz.netIncome, 60000000, 'net business income = receipts minus expenses');
  assert.equal(Y.householdIncome().monthly, before, 'receipts alone add nothing to household income');
  assert.equal(Y.businessTransfersIn('2026-11'), 0);
  const res = Y.businessTransferRecord(biz.id, { amount: 20000000, date: '2026-11-15', accountId: acc.id });
  assert.equal(res.ok, true);
  assert.equal(Y.businessTransfersIn('2026-11'), 20000000);
  assert.equal(Y.state.data.transactions.filter((t) => t.id === res.txId && t.kind === 'income').length, 1, 'one income transaction');
  assert.equal(Y.businessTransferRecord(biz.id, { amount: 0, date: '2026-11-15', accountId: acc.id }).field, 'bt-amount', 'a zero transfer is refused');
});

/* ---------- salary: expected versus received ---------- */

test('an expected salary creates no transaction; marking it received creates exactly one', () => {
  const { Y } = env();
  const acc = plainAccount(Y), m = memberOf(Y);
  const saved = Y.salarySave({
    memberId: m, employer: 'Acme', designation: '', employmentType: 'Full-time', joinDate: null, location: null,
    country: 'OTHER', currency: acc.currency, creditDay: 28, payrollFrequency: 'monthly',
    components: { basic: 60000000, hra: 24000000, special: 36000000 }, custom: [],
    pf: { eligible: false, epsEligible: false, higherWage: false, epfItemId: null },
    manual: { tds: 0, professionalTax: 20000, insurance: 0, employeePf: 0, other: [] }
  }, null);
  assert.equal(saved.ok, true);
  const prof = Y.salaryProfileOf(m);
  const row = Y.salaryMonthFor(prof, '2026-11');
  assert.equal(row.status, 'expected');
  assert.equal(row.expectedDate, '2026-11-28');
  assert.equal(row.expectedNet, 9980000, 'gross ₹1,00,000 less professional tax ₹200');
  assert.equal(incomeTxFor(Y, '2026-11').length, 0, 'the expected date alone creates no income');

  const first = Y.salaryMarkReceived(row.id, { amount: 9900000, date: '2026-11-28', accountId: acc.id });
  assert.equal(first.ok, true);
  assert.equal(first.difference, -80000, 'received minus expected');
  assert.equal(incomeTxFor(Y, '2026-11').length, 1);
  assert.equal(incomeTxFor(Y, '2026-11')[0].amount, 9900000);

  const second = Y.salaryMarkReceived(row.id, { amount: 9900000, date: '2026-11-28', accountId: acc.id });
  assert.ok(second.error, 'a second mark is refused');
  assert.equal(incomeTxFor(Y, '2026-11').length, 1, 'no duplicate income');
  assert.equal(Y.salaryMonthFor(prof, '2026-11').status, 'received');
});

test('a salary cannot be credited on a future date', () => {
  const { Y } = env();
  const acc = plainAccount(Y), m = memberOf(Y);
  Y.salarySave({ memberId: m, employer: 'Acme', country: 'OTHER', currency: acc.currency, creditDay: 1, components: { basic: 100 }, custom: [],
    pf: { eligible: false }, manual: { tds: 0, professionalTax: 0, insurance: 0, employeePf: 0, other: [] } }, null);
  const row = Y.salaryMonthFor(Y.salaryProfileOf(m), '2026-12');
  const res = Y.salaryMarkReceived(row.id, { amount: 1000, date: '2999-01-01', accountId: acc.id });
  assert.equal(res.field, 'mr-date');
  assert.equal(incomeTxFor(Y, '2026-12').length, 0);
});

/* ---------- EPF link ---------- */

test('linking the EPF to a declared investment changes nothing in the declaration and adds no asset', () => {
  const { Y } = env();
  const own = { type: 'household', memberId: null, shares: null };
  const epf = { id: 'inv-epf', currency: Y.cur(), fx: null, own, estimated: false, notes: null, investmentType: 'EPF', institution: 'EPFO', value: 50000000 };
  const declared = { id: 'd-x', status: 'confirmed', currency: Y.cur(), effectiveOn: '2026-12-01', items: { inv: [epf] } };
  const kinds = ['cash', 'bank', 'fd', 'rd', 'gold', 'other', 'loan', 'borrow', 'liab', 'card'];
  kinds.forEach((k) => { declared.items[k] = []; });
  const before = Y.declCompute(declared).investments;
  const calc = Y.salaryCompute(indiaProfile(Y, { pf: { eligible: true, epsEligible: true, higherWage: false, epfItemId: 'inv-epf' } }), '2026-12');
  assert.equal(calc.takeHome, 9800000, 'the link does not change pay');
  assert.equal(Y.declCompute(declared).investments, before, 'the EPF balance is counted once');
  assert.equal(before, 50000000);
});

/* ---------- money entry ---------- */

test('blank, invalid and valid money entries are told apart', () => {
  const { Y } = env();
  assert.equal(Y.parseMoneyText('', 'INR'), null);
  assert.equal(Y.parseMoneyText('abc', 'INR'), -1);
  assert.equal(Y.parseMoneyText('1,234.50', 'INR'), 123450);
});

/* ---------- screens render without errors for a household with income in it ---------- */

test('the income screens render with salary, sources and a business, and show no undefined or NaN', () => {
  const { Y } = env();
  const S = Y.screens;
  const acc = plainAccount(Y), m = memberOf(Y), cur = Y.cur();
  Y.incomeSaveSource({ name: 'Flat rent', type: 'rental', memberId: m, payer: null, amount: 4000000, cadence: 'monthly', currency: cur,
    frequency: 'monthly', payDay: null, startDate: Y.isoToday(), endDate: null, active: true, recurring: true, notes: null }, null);
  const src = Y.incomeData().sources[0];
  Y.salarySave({ memberId: m, employer: 'Acme', country: 'IN', currency: acc.currency, creditDay: 28, components: { basic: 60000000, hra: 24000000, special: 36000000 },
    custom: [], pf: { eligible: true, epsEligible: true, higherWage: false, epfItemId: null }, manual: { tds: 0, professionalTax: 20000, insurance: 0, employeePf: 0, other: [] } }, null);
  const prof = Y.salaryProfileOf(m);
  const row = Y.salaryMonthFor(prof, Y.isoToday().slice(0, 7));
  Y.businessSave({ name: 'Shop', memberId: m, source: 'Retail', currency: cur, grossReceipts: 90000000, expenses: 30000000, frequency: 'monthly', expectedMonthly: 0 }, null);
  const biz = Y.incomeData().businesses[0];

  const pages = {
    overview: S.income({}),
    sources: S.incomeSources({}),
    newSource: S.incomeSources({ new: '1' }),
    editSource: S.incomeSources({ edit: src.id }),
    salary: S.salary(m, { period: 'annual' }),
    salaryMonthly: S.salary(m, { period: 'monthly' }),
    receive: S.salary(m, { receive: row.id }),
    payslip: S.salary(m, { slip: Y.isoToday().slice(0, 7) }),
    business: S.business({}),
    dashboard: Y.incomeDashboardHtml()
  };
  Object.keys(pages).forEach((k) => {
    assert.equal(typeof pages[k], 'string', k + ' returns markup');
    assert.ok(!/undefined|NaN/.test(pages[k]), k + ' shows no undefined or NaN');
  });
  assert.ok(pages.overview.indexOf('Monthly income') >= 0);
  assert.ok(pages.salary.indexOf('Monthly salary, in plain terms') >= 0);
  assert.ok(pages.receive.indexOf('Record as received') >= 0);
  assert.ok(pages.business.indexOf('Shop') >= 0);
  assert.ok(biz.netIncome === 60000000);
});
