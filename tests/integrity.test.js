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
const pad = (n) => (n < 10 ? '0' : '') + n;
const localKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

// A backup of every household, each made by its own Owner (the only way a household enters a backup).
function backupOfAll(Y) {
  const savedViewAs = Y.state.viewAs;
  const saved = Y.state.households.map((r) => [r, r.viewAs]);
  saved.forEach(([r]) => {
    const owner = r.data.members.find((m) => m.role === 'Owner');
    if (r.id === Y.state.activeId) Y.state.viewAs = owner.id; else r.viewAs = owner.id;
  });
  const b = Y.buildBackup();
  saved.forEach(([r, v]) => { r.viewAs = v; });
  Y.state.viewAs = savedViewAs;
  return plain(b);
}

/* ---------- GAP-02: one device-local date, independent of UTC ---------- */

test('the app’s “today” is the local calendar day of the clock, at every hour of the day', () => {
  const { Y } = fresh();
  for (let h = 0; h < 24; h++) {
    for (const minute of [0, 29, 59]) {
      const local = new Date(2026, 10, 29, h, minute); // local components; independent of the machine's time zone
      Y.clock = () => local;
      assert.equal(Y.isoToday(), localKey(local), 'hour ' + h + ':' + minute);
    }
  }
});

test('the Daily Hello day and the transaction date always agree on the same clock', () => {
  const { Y } = fresh();
  [new Date(2026, 0, 1, 0, 5), new Date(2026, 11, 31, 23, 55), new Date(2026, 2, 29, 1, 30)].forEach((d) => {
    Y.clock = () => d;
    assert.equal(Y.isoToday(), Y.dayKey(d));
    assert.equal(Y.isoToday(), localKey(d));
  });
});

test('a valid local date is never refused as “future” because the UTC date is still the day before', () => {
  const { Y } = fresh();
  const local = new Date(2026, 10, 29, 0, 30); // just after local midnight
  Y.clock = () => local;
  const entered = '2026-11-29';
  assert.equal(entered > Y.isoToday(), false, 'today is not in the future');
  assert.equal(entered <= Y.isoToday(), true);
});

/* ---------- GAP-03: backup validation says ok only when nothing is wrong ---------- */

test('an untouched backup validates with ok: true and no errors', () => {
  const { Y } = fresh();
  const check = Y.validateBackup(backupOfAll(Y));
  assert.equal(check.ok, true);
  assert.equal(check.errors.length, 0);
  assert.ok(check.households.every((h) => h.ok));
});

test('a tampered currency gives ok: false, with the error named against its household', () => {
  const { Y } = fresh();
  const b = backupOfAll(Y);
  b.households[0].data.household.currency = 'ZZZ';
  const check = Y.validateBackup(b);
  assert.equal(check.ok, false);
  assert.ok(check.errors.some((e) => /uses a currency this version doesn’t recognise/.test(e)));
  assert.equal(check.households[0].ok, false);
});

test('a negative or fractional amount is refused, not silently accepted', () => {
  const { Y } = fresh();
  const b = backupOfAll(Y);
  b.households[0].data.transactions[0].amount = -500;
  b.households[0].data.transactions[1].amount = 12.5;
  const check = Y.validateBackup(b);
  assert.equal(check.ok, false);
  assert.ok(check.errors.some((e) => /whole, positive number of minor units/.test(e)));
});

test('an entry that points to an account missing from its household is refused', () => {
  const { Y } = fresh();
  const b = backupOfAll(Y);
  b.households[0].data.transactions[0].accountId = 'acc-does-not-exist';
  const check = Y.validateBackup(b);
  assert.equal(check.ok, false);
  assert.ok(check.errors.some((e) => /points to an account that is not in this household/.test(e)));
});

test('a reversal link to an entry outside the backup is refused', () => {
  const { Y } = fresh();
  const b = backupOfAll(Y);
  const t = b.households[0].data.transactions.find((x) => !x.reverses);
  t.reverses = 'tx-missing';
  assert.equal(Y.validateBackup(b).ok, false);
});

test('a household with no Owner, or a member listed twice, is refused', () => {
  const { Y } = fresh();
  const noOwner = backupOfAll(Y);
  noOwner.households[0].data.members.forEach((m) => { if (m.role === 'Owner') m.role = 'Member'; });
  assert.ok(Y.validateBackup(noOwner).errors.some((e) => /has no Owner/.test(e)));
  const dup = backupOfAll(Y);
  dup.households[0].data.members.push(plain(dup.households[0].data.members[0]));
  assert.ok(Y.validateBackup(dup).errors.some((e) => /lists a member more than once/.test(e)));
});

test('a backup where one household is valid and another is not is never reported as a success', () => {
  const { Y } = fresh();
  const b = backupOfAll(Y);
  b.households[1].data.household.currency = 'ZZZ';
  const check = Y.validateBackup(b);
  assert.equal(check.ok, false, 'overall validation fails');
  assert.equal(check.households.filter((h) => h.ok).length, b.households.length - 1, 'the valid household is still reported as valid');
  assert.equal(check.households[1].ok, false, 'the bad household is named');
});

test('a backup with any problem is not applied at all: nothing on this device changes', () => {
  const { Y } = fresh();
  const b = backupOfAll(Y);
  b.households[0].data.transactions[0].amount = -1;
  const before = JSON.stringify(Y.state.households);
  const res = Y.applyBackup(b, {});
  assert.ok(res.error, 'refused');
  assert.equal(JSON.stringify(Y.state.households), before, 'no household changed');
});

test('a backup from a different format or version is refused with a plain explanation', () => {
  const { Y } = fresh();
  assert.equal(Y.validateBackup({ format: 'something-else' }).ok, false);
  const b = backupOfAll(Y);
  b.backupVersion = 99;
  assert.match(Y.validateBackup(b).errors[0], /different version/);
});
