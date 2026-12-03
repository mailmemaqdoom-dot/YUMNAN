'use strict';
// Vehicle logic: reminder and expiry status, money in whole paise, filters, and the payloads sent to the database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const { Y } = load();
const V = Y.vehicles;
const TODAY = '2026-12-03';
const plain = (x) => JSON.parse(JSON.stringify(x));

test('date-based reminders: overdue, due soon inside the notice window, upcoming, and completed', () => {
  const ctx = { today: TODAY, odometer: null };
  assert.equal(V.reminderStatus({ due_on: '2026-12-01', lead_days: 30 }, ctx), 'overdue');
  assert.equal(V.reminderStatus({ due_on: '2026-12-20', lead_days: 30 }, ctx), 'due_soon');
  assert.equal(V.reminderStatus({ due_on: '2027-06-01', lead_days: 30 }, ctx), 'upcoming');
  assert.equal(V.reminderStatus({ due_on: '2026-11-01', lead_days: 30, completed_on: '2026-11-02' }, ctx), 'completed');
});

test('odometer-based reminders use the remaining kilometres and the notice distance', () => {
  const r = { due_odometer: 52000, lead_km: 500 };
  assert.equal(V.reminderStatus(r, { today: TODAY, odometer: 49600 }), 'upcoming');
  assert.equal(V.reminderStatus(r, { today: TODAY, odometer: 51600 }), 'due_soon');
  assert.equal(V.reminderStatus(r, { today: TODAY, odometer: 52000 }), 'overdue');
});

test('a reminder with both a date and a reading shows the more urgent state', () => {
  const r = { due_on: '2027-06-01', lead_days: 30, due_odometer: 52000, lead_km: 500 };
  assert.equal(V.reminderStatus(r, { today: TODAY, odometer: 53000 }), 'overdue');
});

test('an odometer-only reminder without a current reading stays upcoming rather than guessing', () => {
  assert.equal(V.reminderStatus({ due_odometer: 52000, lead_km: 500 }, { today: TODAY, odometer: null }), 'upcoming');
});

test('remaining days and kilometres are reported, and open reminders sort most urgent first', () => {
  const ctx = { today: TODAY, odometer: 49600 };
  assert.deepEqual(plain(V.reminderRemaining({ due_on: '2026-12-13', due_odometer: 52000 }, ctx)), { days: 10, km: 2400 });
  const list = [
    { id: 'a', vehicle_id: 'v1', due_on: '2027-06-01', lead_days: 30, archived: false },
    { id: 'b', vehicle_id: 'v1', due_on: '2026-11-30', lead_days: 30, archived: false },
    { id: 'c', vehicle_id: 'v1', due_on: '2026-12-20', lead_days: 30, archived: false },
    { id: 'd', vehicle_id: 'v2', due_on: '2026-11-01', lead_days: 30, archived: false },
    { id: 'e', vehicle_id: 'v1', due_on: '2026-11-01', lead_days: 30, archived: true }
  ];
  assert.deepEqual(V.openReminders(list, 'v1', ctx).map((x) => x.reminder.id), ['b', 'c', 'a']);
});

test('expiries from the vehicle profile are dated, flagged and sorted soonest first', () => {
  const v = { insurance_expires: '2027-01-10', puc_expires: '2026-11-20', registration_expires: null, warranty_expires: '2030-01-01' };
  const items = plain(V.expiriesFor(v, TODAY));
  assert.deepEqual(items.map((i) => i.key), ['puc_expires', 'insurance_expires', 'warranty_expires']);
  assert.deepEqual(items.map((i) => i.status), ['overdue', 'upcoming', 'upcoming']);
  assert.equal(V.expiryStatus('2026-12-20', TODAY), 'due_soon');
});

test('money is held in whole paise, so decimal amounts add exactly', () => {
  assert.equal(V.toCents('2050.00'), 205000);
  assert.equal(V.toCents('49.5'), 4950);
  assert.equal(V.toCents(''), 0);
  assert.ok(Number.isNaN(V.toCents('12.345')), 'three decimal places are not money');
  assert.equal(V.toCents(0.1) + V.toCents(0.2), 30, 'binary floating point is never used for the sum');
  assert.equal(V.fromCents(30), '0.30');
  assert.equal(V.fromCents(-5), '-0.05');
});

test('totals are summed per currency and split by source', () => {
  const rows = [
    { vehicle_id: 'v1', source: 'maintenance', currency: 'INR', total: 2050 },
    { vehicle_id: 'v1', source: 'maintenance', currency: 'INR', total: '300.00' },
    { vehicle_id: 'v1', source: 'linked', currency: 'INR', total: 3500 },
    { vehicle_id: 'v1', source: 'linked', currency: 'USD', total: 10 },
    { vehicle_id: 'v2', source: 'maintenance', currency: 'INR', total: 600 }
  ];
  assert.deepEqual(plain(V.costSummary(rows, 'v1')), { maintenance: 'INR 2350.00', linked: 'INR 3500.00 · USD 10.00' });
  assert.equal(V.totalsText({}), '');
});

test('search and filters respect archiving and the category', () => {
  const vehicles = [
    { name: 'Family car', registration_number: 'KA01AB1234', vehicle_type: 'car', archived: false },
    { name: 'Old scooter', registration_number: null, vehicle_type: 'scooter', archived: true }
  ];
  assert.equal(V.filterVehicles(vehicles, { q: '' }).length, 1, 'archived vehicles are hidden by default');
  assert.equal(V.filterVehicles(vehicles, { q: 'ka01', status: 'active' })[0].name, 'Family car', 'registration numbers are searchable');
  assert.equal(V.filterVehicles(vehicles, { q: 'scooter', status: 'archived' })[0].name, 'Old scooter');
  assert.equal(V.filterVehicles(vehicles, { q: 'Scooter', status: 'active' }).length, 0);

  const records = [
    { category: 'engine_oil', provider: 'City Motors', archived: false },
    { category: 'battery', provider: 'City Motors', archived: false },
    { category: 'battery', provider: 'Spark', archived: true }
  ];
  assert.equal(V.filterRecords(records, { q: 'city', category: '' }).length, 2);
  assert.equal(V.filterRecords(records, { q: '', category: 'battery' }).length, 1, 'archived records are excluded');
});

test('vehicle details keep only accepted keys, normalise the plate, and omit blank optional fields', () => {
  const ok = V.vehicleDetails({ name: '  Family car ', vehicle_type: 'car', registration_number: ' ka 01 ab 1234 ', manufacture_year: '', notes: '  ', extra: 'x' }, { today: TODAY });
  assert.deepEqual(plain(ok.details), { name: 'Family car', vehicle_type: 'car', registration_number: 'KA01AB1234' });
});

test('vehicle details report the first problem with the field it belongs to', () => {
  assert.equal(V.vehicleDetails({ vehicle_type: 'car' }).error.field, 'name');
  assert.equal(V.vehicleDetails({ name: 'X', vehicle_type: 'spaceship' }).error.field, 'vehicle_type');
  assert.equal(V.vehicleDetails({ name: 'X', vehicle_type: 'car', manufacture_year: '1800' }).error.field, 'manufacture_year');
  assert.equal(V.vehicleDetails({ name: 'X', vehicle_type: 'car', purchase_price: '10.555' }).error.field, 'purchase_price');
  assert.equal(V.vehicleDetails({ name: 'X', vehicle_type: 'car', purchase_date: '2999-01-01' }, { today: TODAY }).error.field, 'purchase_date');
  assert.equal(V.vehicleDetails({ name: 'X', vehicle_type: 'car', registration_number: 'AB' }).error.field, 'registration_number');
});

test('service records: the service date cannot be in the future, and the next service cannot come before it', () => {
  const base = { category: 'periodic_service', service_on: '2026-08-01' };
  assert.deepEqual(plain(V.maintenanceDetails(Object.assign({}, base, { labour_cost: '1200', parts_cost: '800.50' }), { today: TODAY }).details),
    { category: 'periodic_service', service_on: '2026-08-01', labour_cost: '1200', parts_cost: '800.50' });
  assert.equal(V.maintenanceDetails({ category: 'other', service_on: '2999-01-01' }, { today: TODAY }).error.field, 'service_on');
  assert.equal(V.maintenanceDetails(Object.assign({}, base, { next_service_on: '2026-07-01' }), { today: TODAY }).error.field, 'next_service_on');
  assert.equal(V.maintenanceDetails({ category: 'nope', service_on: '2026-08-01' }, { today: TODAY }).error.field, 'category');
});

test('documents and reminders check their dates and require a trigger', () => {
  assert.equal(V.documentDetails({ doc_type: 'puc', title: 'PUC', issued_on: '2026-05-01', expires_on: '2026-04-01' }).error.field, 'expires_on');
  assert.equal(V.documentDetails({ doc_type: 'passport', title: 'x' }).error.field, 'doc_type');
  assert.equal(V.reminderDetails({ reminder_type: 'custom', title: 'Nothing due' }).error.field, 'due_on');
  assert.deepEqual(plain(V.reminderDetails({ reminder_type: 'oil_change', title: 'Oil', due_odometer: '52000', lead_km: '500' }).details),
    { reminder_type: 'oil_change', title: 'Oil', due_odometer: '52000', lead_km: '500' });
});

test('completing a reminder: the date cannot be in the future and the reading is a whole number', () => {
  assert.equal(V.completionValues({ completed_on: '2999-01-01' }, TODAY).error.field, 'completed_on');
  assert.equal(V.completionValues({ completed_on: '2026-11-20', completed_odometer: '49.5' }, TODAY).error.field, 'completed_odometer');
  assert.deepEqual(plain(V.completionValues({ completed_on: '2026-11-20', completed_odometer: '' }, TODAY).values), { completed_on: '2026-11-20', completed_odometer: null });
});

test('linking a cost: only expenses that are not already linked, in the same currency, are offered', () => {
  const txs = [
    { id: 't1', kind: 'expense', currency: 'INR' },
    { id: 't2', kind: 'expense', currency: 'INR' },
    { id: 't3', kind: 'income', currency: 'INR' },
    { id: 't4', kind: 'expense', currency: 'USD' },
    { id: 't5', kind: 'expense', currency: 'INR' }
  ];
  const links = [{ transaction_id: 't2', archived: false }, { transaction_id: 't5', archived: true }];
  const records = [{ transaction_id: 't1', archived: false }];
  assert.deepEqual(V.linkableTransactions(txs, links, records, 'INR').map((t) => t.id), ['t5']);
  assert.deepEqual(V.linkableTransactions(txs, [], [], null).map((t) => t.id), ['t1', 't2', 't4', 't5']);
});

test('dates: impossible dates are rejected and day arithmetic stays in calendar days', () => {
  assert.equal(V.validDate('2026-02-30'), false);
  assert.equal(V.validDate('2028-02-29'), true);
  assert.equal(V.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(V.dayDiff('2026-12-03', '2026-12-13'), 10);
});
