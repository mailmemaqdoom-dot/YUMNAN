'use strict';
// Fuel logic: entry validation that mirrors the database, live totals, odometer warnings, history filters and mileage summaries.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const { Y } = load();
const F = Y.fuel;
const TODAY = '2026-12-03';
const plain = (x) => JSON.parse(JSON.stringify(x));
const base = { occurred_on: '2026-10-10', occurred_time: '09:30', fuel_kind: 'petrol', quantity: '15', unit_price: '100', total_amount: '1500', is_full: 'true' };
const ctx = { today: TODAY, vehicleFuel: 'petrol' };
const entry = (over) => F.entryDetails(Object.assign({}, base, over || {}), ctx);

test('a valid petrol fill becomes a payload with exact strings and the chosen unit', () => {
  const r = entry({ odometer: '48500', station_name: '  City Fuel ', payment_method: 'upi' });
  assert.deepEqual(plain(r.details), {
    occurred_at: '2026-10-10T09:30', fuel_kind: 'petrol', quantity: '15', unit_price: '100', total_amount: '1500',
    is_full: 'true', starts_new_odometer: 'false', odometer: '48500', station_name: 'City Fuel', payment_method: 'upi'
  });
  assert.equal(F.unitFor('petrol'), 'L');
  assert.equal(F.unitFor('cng'), 'kg');
  assert.equal(F.unitFor('electric'), 'kWh');
});

test('the date defaults the time to midday only when the form leaves it blank', () => {
  assert.equal(entry({ occurred_time: '' }).details.occurred_at, '2026-10-10T12:00');
});

test('fuel must belong to the vehicle: a diesel fill on a petrol car is refused', () => {
  assert.equal(entry({ fuel_kind: 'diesel' }).error.field, 'fuel_kind');
  assert.equal(F.entryDetails(Object.assign({}, base, { fuel_kind: 'diesel' }), { today: TODAY, vehicleFuel: 'hybrid' }).details.fuel_kind, 'diesel');
  assert.equal(F.entryDetails(Object.assign({}, base, { fuel_kind: 'petrol' }), { today: TODAY, vehicleFuel: 'lpg' }).error.field, 'fuel_kind');
});

test('money must agree: quantity times price has to match the total, with rounding room only', () => {
  assert.equal(entry({ total_amount: '1499.90' }).details.total_amount, '1499.90', 'a paisa-level rounding gap is accepted');
  assert.equal(entry({ total_amount: '2000' }).error.field, 'total_amount');
  assert.equal(entry({ quantity: '0' }).error.field, 'quantity');
  assert.equal(entry({ quantity: '1.0001' }).error.field, 'quantity', 'four decimals are not stored');
  assert.equal(entry({ unit_price: '' }).error.field, 'unit_price');
});

test('dates: a future fill is refused and an impossible date is refused', () => {
  assert.equal(entry({ occurred_on: '2026-12-04' }).error.field, 'occurred_on');
  assert.equal(entry({ occurred_on: '2026-02-30' }).error.field, 'occurred_on');
  assert.equal(entry({ occurred_on: TODAY }).error === undefined, true, 'today is allowed');
});

test('a new odometer series needs a reading, and a full-tank answer is required', () => {
  assert.equal(entry({ starts_new_odometer: 'true' }).error.field, 'odometer');
  assert.equal(entry({ is_full: '' }).error.field, 'is_full');
  assert.equal(entry({ odometer: '12.5' }).error.field, 'odometer');
});

test('free text is length-limited and the payment method must be on the list', () => {
  assert.equal(entry({ station_name: 'x'.repeat(81) }).error.field, 'station_name');
  assert.equal(entry({ payment_method: 'bitcoin' }).error.field, 'payment_method');
});

test('live total appears only once quantity and price are valid', () => {
  assert.equal(F.liveTotal('15', '100'), '1500.00');
  assert.equal(F.liveTotal('12.345', '99.995'), '1234.44');
  assert.equal(F.liveTotal('', '100'), '');
  assert.equal(F.liveTotal('abc', '100'), '');
});

test('previous reading ignores archived and reading-free records and respects the date', () => {
  const recs = [
    { id: 'a', vehicle_id: 'v1', odometer: 48000, occurred_at: '2026-09-01T10:00', archived: false },
    { id: 'b', vehicle_id: 'v1', odometer: 48900, occurred_at: '2026-10-01T10:00', archived: true },
    { id: 'c', vehicle_id: 'v1', odometer: null, occurred_at: '2026-10-02T10:00', archived: false },
    { id: 'd', vehicle_id: 'v1', odometer: 48500, occurred_at: '2026-10-05T10:00', archived: false },
    { id: 'e', vehicle_id: 'v2', odometer: 100, occurred_at: '2026-10-06T10:00', archived: false }
  ];
  assert.equal(F.previousReading(recs, 'v1', null).id, 'd');
  assert.equal(F.previousReading(recs, 'v1', '2026-10-03T00:00').id, 'a');
  assert.equal(F.previousReading(recs, 'v3', null), null);
});

test('odometer warnings flag lower readings and large jumps without blocking the save', () => {
  const prev = { odometer: 48500 };
  assert.equal(F.odometerWarning('48400', prev, false).kind, 'lower');
  assert.equal(F.odometerWarning('48400', prev, true), null, 'a declared new odometer is not a warning');
  assert.equal(F.odometerWarning('51000', prev, false).kind, 'jump');
  assert.equal(F.odometerWarning('48600', prev, false), null);
  assert.equal(F.odometerWarning('', prev, false), null);
});

test('history filters combine vehicle, fuel type, dates, station and text, and respect archiving', () => {
  const recs = [
    { id: '1', vehicle_id: 'v1', fuel_kind: 'petrol', occurred_at: '2026-10-01T09:00', station_name: 'City Fuel', location: null, notes: 'Full tank', archived: false },
    { id: '2', vehicle_id: 'v1', fuel_kind: 'diesel', occurred_at: '2026-10-15T09:00', station_name: 'Highway Pump', location: 'NH48', notes: null, archived: false },
    { id: '3', vehicle_id: 'v2', fuel_kind: 'electric', occurred_at: '2026-11-01T09:00', station_name: null, location: 'Home', notes: null, archived: false },
    { id: '4', vehicle_id: 'v1', fuel_kind: 'petrol', occurred_at: '2026-10-20T09:00', station_name: 'City Fuel', location: null, notes: null, archived: true }
  ];
  assert.deepEqual(F.filterRecords(recs, { vehicle: 'v1' }).map((r) => r.id), ['1', '2']);
  assert.deepEqual(F.filterRecords(recs, { kind: 'petrol' }).map((r) => r.id), ['1']);
  assert.deepEqual(F.filterRecords(recs, { from: '2026-10-10', to: '2026-10-31' }).map((r) => r.id), ['2']);
  assert.deepEqual(F.filterRecords(recs, { station: 'city' }).map((r) => r.id), ['1']);
  assert.deepEqual(F.filterRecords(recs, { q: 'nh48' }).map((r) => r.id), ['2'], 'location text is searchable');
  assert.deepEqual(F.filterRecords(recs, { archived: true }).map((r) => r.id), ['4'], 'archived records only when asked for');
});

test('sorting by date, total and unit price', () => {
  const recs = [
    { id: 'a', occurred_at: '2026-10-01T09:00', total_amount: '1500.00', unit_price: '100.5' },
    { id: 'b', occurred_at: '2026-11-01T09:00', total_amount: '900.50', unit_price: '99.9' },
    { id: 'c', occurred_at: '2026-09-01T09:00', total_amount: '2000.00', unit_price: '101' }
  ];
  assert.deepEqual(F.sortRecords(recs, 'date_desc').map((r) => r.id), ['b', 'a', 'c']);
  assert.deepEqual(F.sortRecords(recs, 'date_asc').map((r) => r.id), ['c', 'a', 'b']);
  assert.deepEqual(F.sortRecords(recs, 'total_desc').map((r) => r.id), ['c', 'a', 'b']);
  assert.deepEqual(F.sortRecords(recs, 'price_asc').map((r) => r.id), ['b', 'a', 'c']);
});

test('price history is oldest first and follows the same filters', () => {
  const recs = [
    { id: 'a', vehicle_id: 'v1', fuel_kind: 'petrol', occurred_at: '2026-10-05T09:00', unit_price: '101.5', station_name: 'X', currency: 'INR', archived: false },
    { id: 'b', vehicle_id: 'v1', fuel_kind: 'petrol', occurred_at: '2026-10-01T09:00', unit_price: '100', station_name: 'Y', currency: 'INR', archived: false },
    { id: 'c', vehicle_id: 'v1', fuel_kind: 'diesel', occurred_at: '2026-10-02T09:00', unit_price: '95', station_name: 'Y', currency: 'INR', archived: false }
  ];
  const h = plain(F.priceHistory(recs, { kind: 'petrol' }));
  assert.deepEqual(h.map((x) => x.date), ['2026-10-01', '2026-10-05']);
  assert.equal(h[1].unit_price, 101.5);
});

test('mileage uses only measured intervals: average is distance over fuel, cost per km uses the same intervals', () => {
  const rows = [
    { status: 'measured', fuel_kind: 'petrol', end_on: '2026-10-10T09:00', distance: 500, quantity: '35.000', mileage: '14.29', cost: '3500.00', currency: 'INR' },
    { status: 'measured', fuel_kind: 'petrol', end_on: '2026-10-20T09:00', distance: 300, quantity: '30.000', mileage: '10.00', cost: '3000.00', currency: 'INR' },
    { status: 'missing_reading', fuel_kind: 'petrol', end_on: '2026-10-25T09:00', distance: null, quantity: '5.000', mileage: null, cost: '500.00', currency: 'INR' },
    { status: 'open', fuel_kind: 'petrol', end_on: null, distance: null, quantity: '10.000', mileage: null, cost: '1000.00', currency: 'INR' }
  ];
  const s = plain(F.mileageSummary(rows));
  assert.equal(s.measured, 2);
  assert.equal(s.incomplete, 2, 'incomplete and open intervals are counted, never averaged');
  assert.equal(s.last, 10);
  assert.equal(s.best, 14.29);
  assert.equal(s.average, 12.31, '800 km on 65 L');
  assert.equal(s.distance, 800);
  assert.equal(s.costPerKm, '8.13', 'INR 6500 over 800 km');
  assert.equal(s.unit, 'km/L');
  assert.equal(plain(F.mileageSummary([])).complete, false, 'no measured intervals means no figures');
});

test('electric and CNG summaries use their own units', () => {
  const s = plain(F.mileageSummary([{ status: 'measured', fuel_kind: 'electric', end_on: '2026-10-06', distance: 100, quantity: '5.000', mileage: '20.00', cost: '40.00', currency: 'INR' }]));
  assert.equal(s.unit, 'km/kWh');
  assert.equal(F.efficiencyUnit('cng'), 'km/kg');
});

test('dates follow the household time zone: a fill just after midnight in India is that day, not the UTC day before', () => {
  assert.deepEqual(plain(F.localParts('2026-10-09T19:00:00+00:00', 'Asia/Kolkata')), { date: '2026-10-10', time: '00:30' });
  assert.deepEqual(plain(F.localParts('2026-10-10T04:00:00+00:00', 'Asia/Kolkata')), { date: '2026-10-10', time: '09:30' });
  const recs = [{ id: 'x', vehicle_id: 'v1', fuel_kind: 'petrol', occurred_at: '2026-10-09T19:00:00+00:00', local_date: '2026-10-10', local_stamp: '2026-10-10T00:30', odometer: 100, archived: false }];
  assert.equal(F.filterRecords(recs, { from: '2026-10-10', to: '2026-10-10' }).length, 1);
  assert.equal(F.previousReading(recs, 'v1', '2026-10-10T09:00').id, 'x');
  assert.equal(F.previousReading(recs, 'v1', '2026-10-10T00:10'), null, 'a reading later the same day is not previous');
});

test('monthly spend and distance, split by currency; distance follows the interval end date', () => {
  const recs = [
    { occurred_at: '2026-10-01T09:00', total_amount: '1500.00', currency: 'INR', archived: false },
    { occurred_at: '2026-10-20T09:00', total_amount: '500.50', currency: 'INR', archived: false },
    { occurred_at: '2026-11-02T09:00', total_amount: '900.00', currency: 'INR', archived: true }
  ];
  const ints = [{ status: 'measured', end_on: '2026-10-20T09:00', distance: 300, currency: 'INR' }];
  const m = plain(F.monthly(recs, ints));
  assert.deepEqual(m, [{ month: '2026-10', currency: 'INR', spendCents: 200050, distance: 300, litres: 0 }]);
  assert.equal(F.monthLabel('2026-10'), 'Oct 2026');
  assert.equal(plain(F.spendByCurrency(recs)).INR, 200050, 'archived spend is excluded');
  assert.equal(F.spendText({ INR: 200050, USD: 1000 }), 'INR 2000.50 · USD 10.00');
});
