'use strict';
// The preview account: a frontend-only sign-in for product evaluation. These tests check that it is
// isolated from the demonstration households, runs as a standard Member, and keeps its data on this device.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const DEMO_KEY = 'yumnan.demo.v2';
const PREVIEW_KEY = 'yumnan.preview.v1';
const SESSION_KEY = 'yumnan.preview.session';

test('the preview password check accepts only the preview credentials', async () => {
  const { Y } = load();
  assert.equal(await Y.previewPasswordOk('PreviewOnly-2026'), true);
  assert.equal(await Y.previewPasswordOk('previewonly-2026'), false);
  assert.equal(await Y.previewPasswordOk(''), false);
  assert.match(Y.PREVIEW.passwordHash, /^[0-9a-f]{64}$/);
  assert.equal(Y.PREVIEW.email, 'preview@yumnan.test');
});

test('signing in creates an isolated preview household with Mohamed as a Member', () => {
  const { Y, store } = load();
  Y.previewSignIn();
  assert.equal(Y.state.preview, true);
  assert.equal(Y.state.demo, true);
  assert.equal(Y.state.households.length, 1, 'only the preview household is loaded');
  assert.equal(Y.state.households[0].id, 'hh-preview');
  assert.equal(Y.me().name, 'Mohamed');
  assert.equal(Y.me().role, 'Member');
  assert.equal(Y.state.viewAs, Y.me().id, 'the view is pinned to the preview member');
  assert.equal(store.has(PREVIEW_KEY), true, 'preview data has its own store');
  assert.equal(store.has(DEMO_KEY), false, 'no demonstration data is written');
  assert.equal(store.has(SESSION_KEY), true);
});

test('the preview member has realistic permissions and no Owner or Admin power', () => {
  const { Y } = load();
  Y.previewSignIn();
  const roles = Y.state.data.members.map((m) => `${m.name}:${m.role}`).join(' ');
  assert.equal(roles, 'Ana:Owner Ben:Admin Mohamed:Member Lena:Viewer');
  assert.equal(Y.me().role, 'Member');
  assert.equal(Y.can('add_expense'), true, 'a Member can record spending');
  assert.equal(Y.can('manage_budgets'), false, 'a Member cannot manage budgets');
  assert.equal(Y.can('manage_members'), false, 'a Member cannot manage members');
  assert.equal(Y.can('edit_settings'), false, 'a Member cannot change household settings');
});

test('the sample household has accounts, budgets, entries and a goal', () => {
  const { Y } = load();
  Y.previewSignIn();
  const d = Y.state.data;
  assert.equal(d.household.currency, 'GBP');
  assert.equal(d.accounts.length, 3);
  assert.equal(d.budgets.length, 3);
  assert.equal(d.transactions.length, 7);
  assert.equal(d.goals.length, 1);
  assert.equal(d.transfers.length, 1);
});

test('preview changes never touch the demonstration store', () => {
  const { Y, store } = load();
  Y.enterStore();                       // the demonstration households, saved as usual
  Y.persist();
  const demoBefore = store.get(DEMO_KEY);
  Y.previewSignIn();
  Y.state.data.transactions.push({ id: 'preview-extra', date: Y.isoToday(), accountId: 'pv-cash', currency: 'GBP', direction: 'out', amount: 100, categoryId: 'cat-groceries', note: 'Test', description: 'Test', notes: '', memberId: 'p3', kind: 'expense', payment: 'Cash', attachment: false, rec: { source: 'test', manual: true } });
  Y.persist();
  assert.equal(store.get(DEMO_KEY), demoBefore, 'demonstration store is unchanged');
  assert.match(store.get(PREVIEW_KEY), /preview-extra/);
});

test('signing out keeps the preview household and forgets only the session', () => {
  const { Y, store } = load();
  Y.previewSignIn();
  Y.state.data.transactions.push({ id: 'kept', date: Y.isoToday(), accountId: 'pv-cash', currency: 'GBP', direction: 'out', amount: 250, categoryId: 'cat-groceries', note: 'Kept', description: 'Kept', notes: '', memberId: 'p3', kind: 'expense', payment: 'Cash', attachment: false, rec: { source: 'test', manual: true } });
  Y.previewSignOut();
  assert.equal(Y.previewSignedIn(), false);
  assert.equal(store.has(SESSION_KEY), false);
  assert.equal(Y.state.preview, false);
  assert.equal(Y.state.demo, false);
  assert.equal(Y.state.households.length, 0);
  Y.previewSignIn();
  assert.equal(Y.state.data.transactions.some((t) => t.id === 'kept'), true, 'entries survive sign-out and sign-in');
});

test('resetting the preview data restores the sample household', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.state.data.transactions.push({ id: 'temp', date: Y.isoToday(), accountId: 'pv-cash', currency: 'GBP', direction: 'out', amount: 1, categoryId: 'cat-groceries', note: 'Temp', description: 'Temp', notes: '', memberId: 'p3', kind: 'expense', payment: 'Cash', attachment: false, rec: { source: 'test', manual: true } });
  Y.previewResetData();
  assert.equal(Y.state.data.transactions.some((t) => t.id === 'temp'), false);
  assert.equal(Y.state.data.transactions.length, 7);
});

test('a signed-out session is not treated as signed in', () => {
  const { Y, store } = load();
  assert.equal(Y.previewSignedIn(), false);
  store.set(SESSION_KEY, JSON.stringify({ v: 1, email: 'someone@example.com', at: 'x' }));
  assert.equal(Y.previewSignedIn(), false, 'only the preview email counts');
});
