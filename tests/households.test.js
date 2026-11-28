'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

// Each test loads a fresh sandbox, so no state leaks between tests.
function fresh() {
  const env = load();
  env.Y.enterStore();
  return env;
}
const snapshot = (Y, id) => JSON.stringify(Y.state.households.find((r) => r.id === id).data);
// Objects built inside the sandbox have their own prototypes, so compare plain copies.
const plain = (x) => JSON.parse(JSON.stringify(x));

test('a new visitor gets three independent demonstration households, with Maple Court active', () => {
  const { Y } = fresh();
  assert.equal(Y.state.households.length, 3);
  assert.deepStrictEqual(plain(Y.state.households.map((r) => r.id)), ['hh-maple', 'hh-parents', 'hh-personal']);
  assert.equal(Y.state.activeId, 'hh-maple');
  assert.equal(Y.state.data, Y.state.households[0].data);
});

test('each household carries its own Master Currency, and the active one is the one the app reads', () => {
  const { Y } = fresh();
  assert.equal(Y.cur(), 'INR');
  Y.switchHousehold('hh-parents');
  assert.equal(Y.cur(), 'KES');
  Y.switchHousehold('hh-personal');
  assert.equal(Y.cur(), 'GBP');
});

test('records never leak between households: each one only holds its own accounts and entries', () => {
  const { Y } = fresh();
  const accountsOf = (id) => Y.state.households.find((r) => r.id === id).data.accounts.map((a) => a.id);
  assert.ok(accountsOf('hh-maple').includes('acc-current'));
  assert.ok(!accountsOf('hh-parents').includes('acc-current'));
  assert.ok(!accountsOf('hh-personal').includes('acc-current'));
  // Every transaction points at an account in the same household.
  for (const r of Y.state.households) {
    const ids = new Set(r.data.accounts.map((a) => a.id));
    for (const t of r.data.transactions) assert.ok(ids.has(t.accountId), `${r.id}: ${t.id} points outside its household`);
  }
});

test('switching households changes every screen’s data source, and only the active household is visible', () => {
  const { Y } = fresh();
  const mapleTx = Y.state.data.transactions.length;
  Y.switchHousehold('hh-parents');
  assert.equal(Y.state.data.household.name, 'Parents’ household');
  assert.notEqual(Y.state.data.transactions.length, mapleTx);
  assert.ok(Y.state.data.transactions.every((t) => t.currency === 'KES'));
  Y.switchHousehold('hh-personal');
  assert.equal(Y.state.data.transactions.length, 0, 'the personal household starts with no entries');
});

test('switching clears transient screen state so nothing from one household reaches another', () => {
  const { Y } = fresh();
  Y.state.sheet = { kind: 'confirm' };
  Y.state.confirm = 'tx:t1';
  Y.state.dash = { mode: 'custom', offset: 3, from: '2026-01-01', to: '2026-02-01' };
  Y.state.mediaUrls = { p9: 'blob:old' };
  Y.switchHousehold('hh-parents');
  assert.equal(Y.state.sheet, null);
  assert.equal(Y.state.confirm, null);
  assert.equal(Y.state.dash, null);
  assert.deepStrictEqual(plain(Y.state.mediaUrls), {});
  assert.equal(Y.state.convert.from, 'KES', 'the converter starts from the new Master Currency');
});

test('roles are contextual: Alex owns Maple Court, is a Member of the Parents’ household, and owns the Personal one', () => {
  const { Y } = fresh();
  assert.equal(Y.me().role, 'Owner');
  assert.equal(Y.can('manage_budgets'), true);
  Y.switchHousehold('hh-parents');
  assert.equal(Y.me().name, 'Alex');
  assert.equal(Y.me().role, 'Member');
  assert.equal(Y.can('manage_budgets'), false, 'a Member in this household cannot manage its budgets');
  assert.equal(Y.isOwner(), false);
  Y.switchHousehold('hh-personal');
  assert.equal(Y.isOwner(), true);
});

test('changing one household’s Master Currency does not touch any other household', () => {
  const { Y } = fresh();
  const parentsBefore = snapshot(Y, 'hh-parents');
  const mapleBefore = snapshot(Y, 'hh-maple');
  Y.switchHousehold('hh-personal');
  // The Owner of this household changes its Master Currency; the other two are untouched.
  Y.applyMaster('EUR');
  assert.equal(Y.cur(), 'EUR');
  assert.equal(snapshot(Y, 'hh-parents'), parentsBefore);
  assert.equal(snapshot(Y, 'hh-maple'), mapleBefore);
});

test('changing Master Currency keeps every original transaction and its recorded currency and amount', () => {
  const { Y } = fresh();
  Y.switchHousehold('hh-maple');
  const before = JSON.stringify(Y.state.data.transactions);
  Y.applyMaster('USD');
  assert.equal(JSON.stringify(Y.state.data.transactions), before, 'transactions are never converted or rewritten');
  assert.equal(Y.cur(), 'USD');
});

test('creating a household adds an independent, empty household where the user is the Owner', () => {
  const { Y } = fresh();
  const others = ['hh-maple', 'hh-parents', 'hh-personal'].map((id) => snapshot(Y, id));
  const r = Y.createHousehold({ name: 'Shared flat', country: 'DE', currency: 'EUR' });
  assert.equal(Y.state.households.length, 4);
  assert.equal(Y.state.activeId, r.id, 'the new household becomes the active one');
  assert.equal(Y.cur(), 'EUR');
  assert.equal(Y.state.data.household.country, 'DE');
  assert.equal(Y.state.data.accounts.length, 0);
  assert.equal(Y.state.data.transactions.length, 0);
  assert.equal(Y.isOwner(), true);
  assert.equal(Y.state.data.members.length, 1);
  assert.equal(Y.state.data.household.id, r.id);
  // The three existing households are exactly as they were.
  ['hh-maple', 'hh-parents', 'hh-personal'].forEach((id, i) => assert.equal(snapshot(Y, id), others[i]));
});

test('the household switcher list shows every household with the user’s own role in each', () => {
  const { Y } = fresh();
  const list = Y.householdList();
  assert.deepStrictEqual(plain(list.map((h) => [h.name, h.role])), [
    ['The Maple Court household', 'Owner'],
    ['Parents’ household', 'Member'],
    ['Personal household', 'Owner']
  ]);
  assert.equal(list.filter((h) => h.active).length, 1);
});

test('draft validation requires a name, a country and a Master Currency, and enforces the name length', () => {
  const { Y } = fresh();
  assert.ok(Y.householdDraftValid({ name: '', country: 'DE', currency: 'EUR' }).name);
  assert.ok(Y.householdDraftValid({ name: 'Flat', country: '', currency: 'EUR' }).country);
  assert.ok(Y.householdDraftValid({ name: 'Flat', country: 'DE', currency: '' }).currency);
  assert.ok(Y.householdDraftValid({ name: 'x'.repeat(41), country: 'DE', currency: 'EUR' }).name);
  assert.equal(Object.keys(Y.householdDraftValid({ name: 'Flat', country: 'DE', currency: 'EUR' })).length, 0);
});

test('the store persists every household and restores them with the active one', () => {
  const env = fresh();
  const { Y, store } = env;
  Y.state.demo = true;
  Y.switchHousehold('hh-parents');
  Y.createHousehold({ name: 'Garden club', country: 'AU', currency: 'AUD' });
  Y.persist();
  assert.ok(store.get('yumnan.demo.v2'), 'saved under the v2 key');
  // Simulate a reload: a fresh sandbox sharing the same local storage.
  const reloaded = load();
  reloaded.store.set('yumnan.demo.v2', store.get('yumnan.demo.v2'));
  reloaded.Y.enterStore();
  assert.equal(reloaded.Y.state.households.length, 4);
  assert.equal(reloaded.Y.state.data.household.name, 'Garden club');
  assert.equal(reloaded.Y.cur(), 'AUD');
});

test('an older single-household save migrates to the Maple Court household', () => {
  const { Y, store } = load();
  const seeded = Y.seedDemo();
  store.set('yumnan.demo.v1', JSON.stringify({ v: 1, data: seeded, viewAs: 'm2' }));
  Y.enterStore();
  assert.equal(Y.state.households[0].id, 'hh-maple');
  assert.equal(Y.state.data.transactions.length, seeded.transactions.length);
  assert.equal(Y.state.viewAs, 'm2');
  assert.equal(Y.state.households.length, 3, 'the example households are added alongside it');
});

test('reset returns to the three demonstration households', () => {
  const { Y } = fresh();
  Y.createHousehold({ name: 'Temporary', country: 'DE', currency: 'EUR' });
  Y.resetAllDemo();
  assert.equal(Y.state.households.length, 3);
  assert.equal(Y.state.activeId, 'hh-maple');
});
