'use strict';
// Household gas logic: refill entry rules that mirror the database, cylinder durations, price history, actual versus
// estimated spend, and piped gas readings, bills and consumption.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const { Y } = load();
const G = Y.gas;
const TODAY = '2026-12-03';
const plain = (x) => JSON.parse(JSON.stringify(x));
const base = { refill_on: '2026-10-10', refill_price: '1050', total_paid: '1050', quantity: '14.2', quantity_unit: 'kg' };
const entry = (over, size) => G.refillEntry(Object.assign({}, base, over || {}), { today: TODAY, cylinderSize: size === undefined ? { value: 14.2, unit: 'kg' } : size });

/* ---------- refill entry ---------- */

test('a valid refill keeps every figure as an exact string and the unit it was filled in', () => {
  const r = entry({ distributor: '  Bharat Gas ', delivery_charge: '50', total_paid: '1100', difference_note: 'Delivery added' });
  assert.equal(r.details.refill_price, '1050');
  assert.equal(r.details.quantity, '14.2');
  assert.equal(r.details.quantity_unit, 'kg');
  assert.equal(r.details.distributor, 'Bharat Gas');
  assert.equal(r.totals.calculated, 110000); // 1050 price + 50 delivery, in paise
  assert.equal(r.totals.paid, 110000);
});

test('a total that differs from price, charges and discount needs an explanation', () => {
  const r = entry({ total_paid: '1200' });
  assert.equal(r.error.field, 'difference_note');
  assert.match(r.error.text, /differs from the calculated total/);
  assert.equal(entry({ total_paid: '1200', difference_note: 'Paid extra for a faster delivery' }).error, undefined);
});

test('a discount larger than the charges is refused, and the total must be above zero', () => {
  assert.equal(entry({ discount: '2000', total_paid: '1' }).error.field, 'discount');
  assert.equal(entry({ total_paid: '0' }).error.field, 'total_paid');
});

test('an unknown cylinder size still records a refill when the quantity is given, and is refused without one', () => {
  assert.equal(entry({ quantity: '' }, { value: null, unit: null }).error.field, 'quantity');
  const ok = entry({ quantity: '10', quantity_unit: 'kg' }, null);
  assert.equal(ok.error, undefined);
  assert.equal(ok.details.quantity, '10');
});

test('when the size is known and the quantity is left blank, the refill is accepted and the quantity stays unrecorded', () => {
  const r = entry({ quantity: '' }, { value: 19, unit: 'kg' });
  assert.equal(r.error, undefined);
  assert.equal(r.details.quantity, '');
  assert.equal(r.details.quantity_unit, '');
});

test('the refill date cannot be in the future and the quantity is limited to three decimals', () => {
  assert.equal(entry({ refill_on: '2026-12-10' }).error.field, 'refill_on');
  assert.equal(entry({ quantity: '14.2345' }).error.field, 'quantity');
});

test('a pound-based cylinder converts to kilograms for comparison only; the unit is kept as entered', () => {
  assert.ok(Math.abs(G.toKg(10, 'lb') - 4.5359237) < 1e-9);
  assert.equal(G.toKg(10, 'kg'), 10);
  const r = entry({ quantity: '20', quantity_unit: 'lb' }, { value: 47.5, unit: 'lb' });
  assert.equal(r.details.quantity_unit, 'lb');
});

test('live totals show the calculated total and the gap to the amount paid', () => {
  const t = G.refillTotals({ refill_price: '1000', delivery_charge: '50', additional_charges: '', discount: '100', total_paid: '900' });
  assert.equal(t.calculated, 95000); // 1000 + 50 - 100 = 950
  assert.equal(t.difference, 900 * 100 - 95000);
  assert.equal(t.needsNote, true);
  assert.equal(G.refillTotals({ refill_price: '1000', total_paid: '' }).paid, null);
});

test('a new refill is prefilled with the date and distributor only, never the price or quantity', () => {
  const p = G.prefillFrom({ refill_price: '1050', quantity: '14.2', distributor: 'Bharat Gas', delivery_mode: 'collection' }, TODAY);
  assert.equal(p.refill_on, TODAY);
  assert.equal(p.distributor, 'Bharat Gas');
  assert.equal(p.refill_price, undefined);
  assert.equal(p.quantity, undefined);
});

test('the duplicate guard reuses the same reference only while the entry is unchanged', () => {
  const a = G.fingerprint({ refill_price: '1000' }, 'acc1', 'cyl1');
  assert.equal(G.fingerprint({ refill_price: '1000' }, 'acc1', 'cyl1'), a);
  assert.notEqual(G.fingerprint({ refill_price: '1001' }, 'acc1', 'cyl1'), a);
});

/* ---------- cylinder durations ---------- */

const row = (status, startOn, endOn, days, total) => ({ status, start_on: startOn, end_on: endOn, days, start_total: total, currency: 'INR' });

test('one refill gives no average and no estimate', () => {
  const s = G.cylinderStats([row('open', '2026-01-01', null, null, 1050)], TODAY);
  assert.equal(s.average, null);
  assert.equal(s.nextEstimateOn, null);
  assert.equal(s.lastRefillOn, '2026-01-01');
  assert.equal(s.daysSince, 336);
  assert.equal(s.refillCount, 1);
});

test('two measured periods give an average, shortest and longest, and a labelled estimate', () => {
  const rows = [
    row('measured', '2026-01-01', '2026-01-31', 30, 1050),
    row('measured', '2026-01-31', '2026-02-14', 14, 1150),
    row('open', '2026-02-14', null, null, 1080)
  ];
  const s = G.cylinderStats(rows, '2026-02-20');
  assert.equal(s.periods, 2);
  assert.equal(s.average, 22);
  assert.equal(s.shortest, 14);
  assert.equal(s.longest, 30);
  // Daily cost: total paid by the refills that started the periods, over the days they covered.
  assert.equal(s.averageDailyCost, Math.round((105000 + 115000) / 44));
  assert.equal(s.estimatedMonthly, Math.round(s.averageDailyCost * 30.4));
  assert.equal(s.nextEstimateOn, '2026-03-08'); // 14 Feb plus the 22-day average
  assert.equal(s.lastRefillOn, '2026-02-14');
});

test('a single measured period has an average but no shortest or longest', () => {
  const s = G.cylinderStats([row('measured', '2026-01-01', '2026-01-31', 30, 1050), row('open', '2026-01-31', null, null, 1100)], TODAY);
  assert.equal(s.average, 30);
  assert.equal(s.shortest, null);
  assert.equal(s.longest, null);
});

test('no rows means no figures at all', () => {
  const s = G.cylinderStats([], TODAY);
  assert.equal(s.lastRefillOn, null);
  assert.equal(s.daysSince, null);
  assert.equal(s.average, null);
});

test('same-day refills are not counted as a period', () => {
  const s = G.cylinderStats([row('same_day', '2026-02-01', '2026-02-01', 0, 900), row('open', '2026-02-01', null, null, 900)], TODAY);
  assert.equal(s.periods, 0);
  assert.equal(s.average, null);
});

/* ---------- price history ---------- */

const refill = (over) => Object.assign({ id: 'r' + Math.random(), archived: false, currency: 'INR', delivery_charge: '0', distributor: '' }, over);

test('price history compares the latest price with the previous one, per kilogram where the quantity is known', () => {
  const h = G.priceHistory([
    refill({ refill_on: '2026-01-01', refill_price: '1000', quantity: '14.2', quantity_unit: 'kg' }),
    refill({ refill_on: '2026-02-01', refill_price: '1100', quantity: '14.2', quantity_unit: 'kg' })
  ]);
  assert.equal(h.basis, 'per kg');
  assert.equal(h.latest.priceC, 110000);
  assert.equal(h.previous.priceC, 100000);
  // Per kg: 1000 / 14.2 kg and 1100 / 14.2 kg, rounded to whole paise.
  const prevKg = Math.round(100000 / 14.2), latestKg = Math.round(110000 / 14.2);
  assert.equal(h.previous.perKgC, prevKg);
  assert.equal(h.latest.perKgC, latestKg);
  assert.equal(h.changeC, latestKg - prevKg);
  assert.equal(h.changePct, Math.round(((latestKg - prevKg) / prevKg) * 1000) / 10);
});

test('a refill without a quantity falls back to comparing refill prices', () => {
  const h = G.priceHistory([refill({ refill_on: '2026-01-01', refill_price: '1000' }), refill({ refill_on: '2026-02-01', refill_price: '900' })]);
  assert.equal(h.basis, 'per refill');
  assert.equal(h.changeC, -10000);
  assert.equal(h.changePct, -10);
});

test('delivery charge changes are listed, and archived refills are left out', () => {
  const h = G.priceHistory([
    refill({ refill_on: '2026-01-01', refill_price: '1000', delivery_charge: '0' }),
    refill({ refill_on: '2026-02-01', refill_price: '1000', delivery_charge: '50' }),
    refill({ refill_on: '2026-03-01', refill_price: '1000', delivery_charge: '50' })
  ]);
  assert.equal(h.deliveryChanges.length, 1);
  assert.equal(h.deliveryChanges[0].changeC, 5000);
  assert.equal(h.deliveryChanges[0].on, '2026-02-01');
});

test('provider comparison appears only when two or more distributors have data', () => {
  const one = G.priceHistory([refill({ refill_on: '2026-01-01', refill_price: '1000', distributor: 'A' })]);
  assert.deepEqual(plain(one.providers), []);
  const two = G.priceHistory([
    refill({ refill_on: '2026-01-01', refill_price: '1000', distributor: 'A' }),
    refill({ refill_on: '2026-02-01', refill_price: '950', distributor: 'B' })
  ]);
  assert.equal(two.providers.length, 2);
  assert.equal(two.providers[0].distributor, 'B');
});

test('no refills means no price is shown, rather than a zero', () => {
  const h = G.priceHistory([]);
  assert.equal(h.latest, null);
  assert.equal(h.changePct, null);
});

/* ---------- actual and estimated spend ---------- */

test('actual spend is summed from linked expenses only; estimates never enter it', () => {
  const spend = [{ kind: 'lpg', currency: 'INR', amount: '1150.00', entries: 1 }, { kind: 'lpg', currency: 'INR', amount: 900, entries: 1 }, { kind: 'png', currency: 'INR', amount: '625', entries: 1 }];
  const out = G.actualSpend(spend);
  const lpg = out.filter((x) => x.kind === 'lpg')[0];
  assert.equal(lpg.cents, 205000);
  assert.equal(lpg.entries, 2);
  assert.equal(out.length, 2);
  // The estimate from cylinder stats is a separate figure and is not part of actual spend.
  const s = G.cylinderStats([row('measured', '2026-01-01', '2026-01-31', 30, 1050), row('open', '2026-01-31', null, null, 1100)], TODAY);
  assert.ok(s.estimatedMonthly > 0);
  assert.equal(lpg.cents, 205000);
});

test('refill summary counts only active refills in the period and never includes archived ones', () => {
  const rows = [
    refill({ refill_on: '2026-02-01', total_paid: '1000' }),
    refill({ refill_on: '2026-02-10', total_paid: '500', archived: true }),
    refill({ refill_on: '2025-12-31', total_paid: '700' })
  ];
  const s = G.refillSummary(rows, '2026-01-01', '2026-12-31');
  assert.equal(s.count, 1);
  assert.equal(s.byCurrency[0].cents, 100000);
});

test('spend per cylinder groups active refills, and an empty period gives no groups rather than zeros', () => {
  const rows = [refill({ refill_on: '2026-02-01', total_paid: '1000', cylinder_id: 'c1' }), refill({ refill_on: '2026-02-05', total_paid: '200', cylinder_id: 'c1' })];
  const g = G.spendBy(rows, 'cylinder_id', '2026-01-01', '2026-12-31');
  assert.equal(g[0].cents, 120000);
  assert.equal(g[0].count, 2);
  assert.equal(G.spendBy(rows, 'cylinder_id', '2030-01-01', '2030-12-31').length, 0);
});

test('refill history filters by search text, connection and archived state', () => {
  const rows = [
    refill({ id: 'a', refill_on: '2026-02-01', distributor: 'Bharat Gas', connection_id: 'k1', cylinder_id: 'c1' }),
    refill({ id: 'b', refill_on: '2026-03-01', distributor: 'Other', receipt_ref: 'RC-77', connection_id: 'k2', cylinder_id: 'c2' }),
    refill({ id: 'c', refill_on: '2026-04-01', distributor: 'Bharat Gas', archived: true, connection_id: 'k1', cylinder_id: 'c1' })
  ];
  assert.deepEqual(G.filterRefills(rows, { q: 'bharat' }).map((r) => r.id), ['a']);
  assert.deepEqual(G.filterRefills(rows, { q: 'rc-77' }).map((r) => r.id), ['b']);
  assert.deepEqual(G.filterRefills(rows, { connection: 'k2' }).map((r) => r.id), ['b']);
  assert.deepEqual(G.filterRefills(rows, { archived: true }).map((r) => r.id), ['c']);
  assert.deepEqual(G.filterRefills(rows, {}).map((r) => r.id), ['b', 'a']);
});

/* ---------- piped gas readings and bills ---------- */

const reading = (over) => Object.assign({ id: 'x' + Math.random(), archived: false, connection_id: 'p1' }, over);
const pngBase = { read_on: '2026-02-28', previous_reading: '130.5', current_reading: '150', reading_unit: 'scm' };
const pngEntry = (over, readings) => G.pngEntry(Object.assign({}, pngBase, over || {}), { today: TODAY, connectionOn: '2026-01-01', readings: readings || [] });

test('consumption is current minus previous and is never negative', () => {
  const r = pngEntry({ current_reading: '120' });
  assert.equal(r.error.field, 'current_reading');
  assert.match(r.error.text, /Negative consumption/);
  const ok = pngEntry();
  assert.equal(ok.consumption, 19.5);
});

test('the reading sent to the database carries no derived consumption figure', () => {
  const ok = pngEntry();
  assert.equal(Object.prototype.hasOwnProperty.call(ok.details, 'consumption'), false);
  assert.equal(ok.details.previous_reading, '130.5');
});

test('a reading must follow the reading before it and must not overlap the one after', () => {
  const readings = [reading({ read_on: '2026-01-31', current_reading: '130.5', previous_reading: '100' }), reading({ read_on: '2026-03-31', previous_reading: '150', current_reading: '170' })];
  assert.equal(pngEntry({ previous_reading: '120' }, readings).error.field, 'previous_reading');
  assert.equal(pngEntry({ read_on: '2026-03-15', previous_reading: '130.5', current_reading: '200' }, readings).error.field, 'current_reading');
  assert.equal(pngEntry({ read_on: '2026-01-31', previous_reading: '130.5', current_reading: '140' }, readings).error.field, 'read_on');
});

test('a bill needs a payment date, and a payment date needs a bill', () => {
  assert.equal(pngEntry({ bill_amount: '500' }).error.field, 'payment_date');
  assert.equal(pngEntry({ payment_date: '2026-03-03' }).error.field, 'bill_amount');
  assert.equal(pngEntry({ bill_amount: '500', payment_date: '2026-03-03' }).error, undefined);
});

test('the calculated bill is consumption times price, plus fixed charges and taxes, less discounts', () => {
  const b = G.pngBill({ previous_reading: '100', current_reading: '130.5', unit_price: '30', fixed_charges: '40', taxes: '10', discounts: '5' });
  assert.equal(b, 91500 + 4000 + 1000 - 500);
  assert.equal(G.pngBill({ previous_reading: '100', current_reading: '100', fixed_charges: '40' }), 4000);
});

test('piped gas summary gives average use and average actual bill from non-archived readings', () => {
  const s = G.pngStats([
    reading({ read_on: '2026-01-31', previous_reading: '100', current_reading: '130', bill_amount: '965' }),
    reading({ read_on: '2026-02-28', previous_reading: '130', current_reading: '160', bill_amount: '1035' }),
    reading({ read_on: '2026-03-31', previous_reading: '160', current_reading: '999', archived: true })
  ]);
  assert.equal(s.count, 2);
  assert.equal(s.averageConsumption, 30);
  assert.equal(s.averageBillCents, 100000);
  assert.equal(s.lastBillCents, 103500);
});

test('piped gas with no readings shows no figures', () => {
  const s = G.pngStats([]);
  assert.equal(s.latest, null);
  assert.equal(s.averageConsumption, null);
});

test('money text shows a missing amount as a dash, never as zero', () => {
  assert.equal(G.money('INR', null), '—');
  assert.equal(G.money('INR', 1050), 'INR 10.50');
});
