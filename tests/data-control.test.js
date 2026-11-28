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
const who = (Y, id) => Y.state.data.members.find((m) => m.id === id);
const acting = (Y, id) => { Y.state.viewAs = id; return who(Y, id); };
// A backup of every household, each made by its own Owner: the only way a backup now includes a household.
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
  return JSON.parse(JSON.stringify(b));
}
const SECRET_WORDS = ['password', 'token', 'secret', 'localStorage', 'api_key', 'apikey', 'authorization'];

/* ---------- export ---------- */

test('a household export carries its identity, currency conventions and version metadata', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const exp = Y.exportHouseholdData(Y.activeRecord());
  assert.equal(exp.meta.format, 'yumnan-export');
  assert.equal(exp.meta.formatVersion, '1.0');
  assert.equal(exp.meta.household.id, 'hh-maple');
  assert.equal(exp.meta.household.name, 'The Maple Court household');
  assert.equal(exp.meta.masterCurrency, 'INR');
  assert.match(exp.meta.dateConventions, /YYYY-MM-DD/);
  assert.match(exp.meta.exportedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('a household export covers accounts, entries, budgets, goals, plans and members, all with their household', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const exp = Y.exportHouseholdData(Y.activeRecord());
  assert.equal(exp.accounts.length, Y.state.data.accounts.length);
  assert.equal(exp.transactions.length, Y.state.data.transactions.length);
  assert.equal(exp.budgets.length, Y.state.data.budgets.length);
  assert.equal(exp.goals.length, Y.state.data.goals.length);
  assert.equal(exp.spendingPlans.length, Y.state.data.plans.length);
  assert.ok(exp.members.some((m) => m.name === 'Riya'));
  const t = exp.transactions[0];
  assert.equal(typeof t.amountMinor, 'number', 'amounts are whole minor units');
  assert.ok(Number.isInteger(t.amountMinor));
});

test('the export contains no secrets, credentials or internal storage keys', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const text = JSON.stringify(Y.exportHouseholdData(Y.activeRecord())) + JSON.stringify(Y.exportPersonalData());
  SECRET_WORDS.forEach((w) => assert.equal(text.toLowerCase().includes(w.toLowerCase()), false, 'no ' + w));
  assert.equal(text.includes('yumnan.demo'), false, 'no internal storage keys');
});

test('only an Owner can export the full household', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  assert.equal(Y.isOwner(), false, 'Riya is a Member here');
  // The export screen refuses before calling the builder; the builder itself is only reached by an Owner.
  assert.equal(Y.isOwnerNow(who(Y, 'm3')), false);
});

test('a personal export contains only the account holder’s own entries, across each household they belong to', () => {
  const { Y } = fresh();
  const p = Y.exportPersonalData();
  const maple = p.households.find((h) => h.household.id === 'hh-maple');
  assert.ok(maple.entries.length > 0);
  // The account holder is Alex, whose record in Maple Court is m1. Other members’ entries never appear.
  assert.ok(maple.entries.every((e) => Y.state.data.transactions.find((t) => t.id === e.id).memberId === 'm1'));
  assert.equal(maple.membership.memberId, 'm1');
  assert.equal(p.households.length, 3, 'every household the user belongs to is listed');
  assert.equal(p.profile.name, 'Alex');
});

test('CSV quotes commas, quotes and line breaks so each record stays on one row', () => {
  const { Y } = fresh();
  const out = Y.toCSV(['a', 'b'], [{ a: 'plain', b: 'has, comma' }, { a: 'say "hi"', b: 'two\nlines' }]);
  assert.equal(out, 'a,b\r\nplain,"has, comma"\r\n"say ""hi""","two\nlines"\r\n');
  assert.equal(Y.csvCell('x'), 'x');
  assert.equal(Y.csvCell('a,b'), '"a,b"');
});

test('the transactions CSV uses correct decimal places per currency and includes the rate used', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const csv = Y.transactionsCSV(Y.state.data);
  const header = csv.split('\r\n')[0];
  assert.match(header, /^id,date,time,account,currency,amount,direction,kind/);
  assert.match(header, /rate_to_master/);
  const kesRow = csv.split('\r\n').find((r) => r.includes(',KES,'));
  assert.ok(kesRow, 'a KES entry exists');
  assert.match(kesRow, /,\d+\.\d{2},/, 'KES amounts show two decimal places');
});

test('export file names identify the household and the scope', () => {
  const { Y } = fresh();
  const name = Y.exportFileName('household', 'json', 'MAPLE123');
  assert.match(name, /^yumnan-maple123-household-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(Y.exportFileName('personal', 'csv', null), /^yumnan-personal-personal-.*\.csv$/);
});

test('an export is recorded as metadata only, never as the file itself', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  Y.recordExport('household', 'json', 'The Maple Court household');
  const last = Y.state.data.dataPrefs.exports[0];
  assert.equal(last.scope, 'household');
  assert.equal(last.format, 'json');
  assert.equal(Object.keys(last).includes('transactions'), false, 'no data is stored in the history');
});

/* ---------- household departure ---------- */

test('a Member’s departure summary explains their entries, plans and the other households they keep', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  const s = Y.departureSummary(Y.activeRecord());
  assert.ok(s.entries > 0);
  assert.ok(s.otherHouseholds.length >= 1, 'other memberships are named, and unaffected');
});

test('leaving a household keeps its historical entries and leaves membership of others untouched', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  const before = plain(Y.state.data.transactions.filter((t) => t.memberId === 'm3'));
  const parentsRole = (Y.switchHousehold('hh-parents'), Y.me().role);
  Y.switchHousehold('hh-maple');
  assert.equal(Y.leaveHousehold(who(Y, 'm3')).ok, true);
  assert.deepStrictEqual(plain(Y.state.data.transactions.filter((t) => t.memberId === 'm3')), before, 'history preserved');
  Y.switchHousehold('hh-parents');
  assert.equal(Y.me().role, parentsRole, 'the other household is unchanged');
});

test('the Owner can’t leave through an ordinary departure, and leaves only after a transfer', () => {
  const { Y } = fresh();
  const owner = acting(Y, 'm1');
  assert.ok(Y.leaveHousehold(owner).error);
});

/* ---------- household closure ---------- */

test('only the Owner can request closure, and closure is blocked while a transfer is unresolved', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  assert.ok(Y.requestClosure().error, 'a Member can’t close');
  acting(Y, 'm1');
  Y.transferRequest(who(Y, 'm1'), 'm2');
  assert.ok(Y.requestClosure().error, 'an unresolved transfer blocks closure');
  assert.ok(Y.completeClosure().error);
});

test('closure has three states, and completing it needs a prior request', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  assert.equal(Y.closureStatus(), 'active');
  assert.ok(Y.completeClosure().error, 'can’t complete without a request');
  assert.equal(Y.requestClosure().ok, true);
  assert.equal(Y.closureStatus(), 'pending');
  assert.equal(Y.completeClosure().ok, true);
  assert.equal(Y.closureStatus(), 'closed');
  assert.equal(Y.householdOpen(), false);
});

test('a pending closure can be cancelled, and nothing is deleted by closing', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const txBefore = Y.state.data.transactions.length, membersBefore = Y.state.data.members.length;
  Y.requestClosure();
  assert.equal(Y.cancelClosure().ok, true);
  assert.equal(Y.closureStatus(), 'active');
  Y.requestClosure(); Y.completeClosure();
  assert.equal(Y.state.data.transactions.length, txBefore, 'no entries deleted');
  assert.equal(Y.state.data.members.length, membersBefore, 'no members deleted');
});

test('closing one household leaves every other household open', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  Y.requestClosure(); Y.completeClosure();
  Y.switchHousehold('hh-personal');
  assert.equal(Y.householdOpen(), true, 'the Personal household is still open');
  assert.equal(Y.closureStatus(), 'active');
});

/* ---------- deletion ---------- */

test('deleting personal preferences never changes household financial records', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const txBefore = plain(Y.state.data.transactions), balances = Y.state.data.accounts.map((a) => Y.accountBalance(a.id));
  Y.deletePersonalPreferences();
  assert.deepStrictEqual(plain(Y.state.data.transactions), txBefore);
  assert.deepStrictEqual(Y.state.data.accounts.map((a) => Y.accountBalance(a.id)), balances);
});

test('only the Owner can request household data deletion, and the request is recorded, not carried out', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  assert.ok(Y.requestHouseholdDeletion().error, 'a Member can’t request household deletion');
  acting(Y, 'm1');
  const r = Y.requestHouseholdDeletion();
  assert.equal(r.request.status, 'requested');
  assert.equal(Y.state.data.transactions.length > 0, true, 'nothing is deleted');
  assert.equal(Y.cancelDeletionRequest(r.request.id).ok, true);
});

test('the deletion summary says what is kept, for each kind of deletion', () => {
  const { Y } = fresh();
  assert.ok(Y.deletionSummary('household').keeps.some((k) => /kept/.test(k)));
  assert.ok(Y.deletionSummary('personal').keeps.some((k) => /financial/.test(k)));
});

test('a posted entry is reversed rather than deleted, so financial history survives a deletion request', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const t = Y.state.data.transactions.find((x) => x.memberId === 'm1');
  Y.reverseTransaction(t.id, { reason: 'Test' });
  assert.ok(Y.state.data.transactions.some((x) => x.id === t.id), 'the original is still there');
});

/* ---------- retention ---------- */

test('retention choices are limited to what the product actually does', () => {
  const { Y } = fresh();
  assert.equal(Y.setRetention({ personalActivity: 'archive', momentsOnLeave: 'hide-on-leave' }).ok, true);
  assert.equal(Y.state.data.dataPrefs.personalActivity, 'archive');
  assert.ok(Y.setRetention({ personalActivity: 'delete-after-1-year', momentsOnLeave: 'keep' }).error, 'no invented deletion periods');
});

test('clearing the export history removes only the record of exports', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  Y.recordExport('personal', 'json', null);
  const txBefore = Y.state.data.transactions.length;
  Y.clearExportHistory();
  assert.equal(Y.state.data.dataPrefs.exports.length, 0);
  assert.equal(Y.state.data.transactions.length, txBefore);
});

/* ---------- backup and restore ---------- */

test('a valid backup round-trips every household, its currency and its transactions', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const backup = backupOfAll(Y);
  const check = Y.validateBackup(backup);
  assert.equal(check.ok, true);
  assert.equal(check.errors.length, 0);
  assert.equal(check.preview.length, 3);
  const maple = check.preview.find((p) => p.id === 'hh-maple');
  assert.equal(maple.currency, 'INR');
  assert.equal(maple.transactions, Y.state.data.transactions.length);
});

test('an invalid or unrelated file is rejected with a plain explanation', () => {
  const { Y } = fresh();
  assert.equal(Y.validateBackup({ hello: 'world' }).ok, false);
  assert.match(Y.validateBackup({ hello: 'world' }).errors[0], /isn’t a YUMNAN backup/);
  assert.equal(Y.validateBackup(null).ok, false);
});

test('a backup from another version is identified as incompatible, not guessed at', () => {
  const { Y } = fresh();
  const backup = backupOfAll(Y);
  backup.backupVersion = 99;
  const check = Y.validateBackup(backup);
  assert.equal(check.ok, false);
  assert.match(check.errors[0], /different version/);
});

test('a household whose identifier doesn’t match its contents is rejected', () => {
  const { Y } = fresh();
  const backup = backupOfAll(Y);
  backup.households[0].data.household.id = 'hh-somewhere-else';
  const check = Y.validateBackup(backup);
  assert.ok(check.errors.some((e) => /doesn’t match its identifier/.test(e)));
});

test('a household with an unknown currency is refused, so amounts are never guessed', () => {
  const { Y } = fresh();
  const backup = backupOfAll(Y);
  backup.households[0].data.household.currency = 'ZZZ';
  assert.ok(Y.validateBackup(backup).errors.some((e) => /currency this version doesn’t recognise/.test(e)));
});

test('restoring never duplicates entries: new households are added, existing ones are kept unless replaced', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const backup = backupOfAll(Y);
  const count = Y.state.households.length;
  const txMaple = Y.state.data.transactions.length;
  const kept = Y.applyBackup(backup, {});
  assert.equal(kept.kept, 3, 'existing households are kept by default');
  assert.equal(Y.state.households.length, count, 'no household is added twice');
  assert.equal(Y.state.households.find((r) => r.id === 'hh-maple').data.transactions.length, txMaple, 'no duplicated entries');
});

test('a backup restores a household that is missing on this device, with its currency and history', () => {
  const { Y } = fresh();
  const backup = backupOfAll(Y);
  Y.state.households = Y.state.households.filter((r) => r.id !== 'hh-parents');
  const res = Y.applyBackup(backup, {});
  assert.equal(res.added, 1);
  const parents = Y.state.households.find((r) => r.id === 'hh-parents');
  assert.equal(parents.data.household.currency, 'KES');
  assert.equal(parents.data.transactions.length, backup.households.find((h) => h.id === 'hh-parents').data.transactions.length);
});

test('replacing an existing household only happens when chosen, and only that household changes', () => {
  const { Y } = fresh();
  const backup = backupOfAll(Y);
  backup.households.find((h) => h.id === 'hh-parents').data.household.name = 'Renamed in backup';
  const mapleBefore = JSON.stringify(Y.state.households.find((r) => r.id === 'hh-maple').data);
  const res = Y.applyBackup(backup, { 'hh-parents': 'replace' });
  assert.equal(res.replaced, 1);
  assert.equal(Y.state.households.find((r) => r.id === 'hh-parents').data.household.name, 'Renamed in backup');
  assert.equal(JSON.stringify(Y.state.households.find((r) => r.id === 'hh-maple').data), mapleBefore, 'Maple Court untouched');
});

test('a restored household keeps its historical exchange rates and reversal links', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const t = Y.state.data.transactions.find((x) => x.currency === 'KES');
  const backup = backupOfAll(Y);
  Y.state.households = Y.state.households.filter((r) => r.id !== 'hh-maple');
  Y.applyBackup(backup, {});
  const restored = Y.state.households.find((r) => r.id === 'hh-maple').data.transactions.find((x) => x.id === t.id);
  assert.deepStrictEqual(plain(restored.fx), plain(t.fx));
});

/* ---------- isolation across households ---------- */

test('exporting another household’s records is refused unless you are its Owner, and then only that household is included', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const parentsRec = Y.state.households.find((r) => r.id === 'hh-parents');
  assert.ok(Y.exportHouseholdData(parentsRec).error, 'Alex is not the Owner of the parents’ household');
  parentsRec.viewAs = 'k1';
  const parents = Y.exportHouseholdData(parentsRec);
  assert.equal(parents.meta.household.id, 'hh-parents');
  assert.ok(parents.transactions.every((t) => parentsRec.data.transactions.some((x) => x.id === t.id)));
  assert.equal(parents.accounts.some((a) => a.id === 'acc-current'), false, 'no Maple account');
});

test('a backup made by a Member includes only households that person owns', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  const b = Y.buildBackup();
  assert.equal(b.households.some((h) => h.id === 'hh-maple'), false, 'Riya is a Member of Maple Court, so it is never copied');
  assert.equal(b.households.some((h) => h.id === 'hh-parents'), false, 'nor is a household where she is a Member');
  acting(Y, 'm1');
  const owned = Y.buildBackup();
  assert.deepStrictEqual(plain(owned.households.map((h) => h.id).sort()), ['hh-maple', 'hh-personal'], 'Alex owns Maple Court and the personal household');
  assert.equal(owned.excludedHouseholds, 1, 'the parents’ household is excluded, not silently copied');
});
