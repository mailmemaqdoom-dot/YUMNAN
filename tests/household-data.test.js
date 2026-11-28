'use strict';
// Household records, exports and accountability. Expected values come from the fixture below, not from the app.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const plain = (x) => JSON.parse(JSON.stringify(x));
function fresh() {
  const env = load();
  env.Y.enterStore();
  return env;
}
const rec = (Y, id) => Y.state.households.find((r) => r.id === id);

/* ---------- GAP-09: CSV tables, owner only ---------- */

test('each household CSV table has its own header and one row per record', () => {
  const { Y } = fresh();
  Y.state.viewAs = 'm1';
  const r = rec(Y, 'hh-maple');
  const rows = (text) => text.trim().split(/\r\n/);
  const accounts = rows(Y.householdCSV(r, 'accounts').csv);
  assert.equal(accounts[0], 'id,name,type,currency,opening,status');
  assert.equal(accounts.length - 1, r.data.accounts.length, 'one row per account');
  const budgets = rows(Y.householdCSV(r, 'budgets').csv);
  assert.equal(budgets.length - 1, r.data.budgets.length);
  const goals = rows(Y.householdCSV(r, 'goals').csv);
  assert.equal(goals.length - 1, r.data.goals.length);
  const plans = rows(Y.householdCSV(r, 'plans').csv);
  assert.equal(plans.length - 1, r.data.plans.length);
  const requests = rows(Y.householdCSV(r, 'requests').csv);
  assert.equal(requests.length - 1, r.data.planRequests.length);
});

test('a CSV account row shows the opening balance in whole currency units with its currency code', () => {
  const { Y } = fresh();
  Y.state.viewAs = 'm1';
  const r = rec(Y, 'hh-maple');
  const text = Y.householdCSV(r, 'accounts').csv;
  // acc-current opens with 15,000,000 minor units of INR (two decimals): 150000.00
  assert.ok(text.indexOf('acc-current,India current account,Bank,INR,150000.00,active') >= 0, text.split('\r\n')[1]);
});

test('a CSV table for an unknown kind is refused', () => {
  const { Y } = fresh();
  Y.state.viewAs = 'm1';
  assert.ok(Y.householdCSV(rec(Y, 'hh-maple'), 'secrets').error);
});

test('household CSV tables are refused for a Member, a Viewer and an Admin of that household', () => {
  const { Y } = fresh();
  const r = rec(Y, 'hh-maple');
  for (const who of ['m2', 'm3', 'm4']) {
    Y.state.viewAs = who;
    ['entries', 'accounts', 'budgets', 'goals', 'plans', 'requests'].forEach((t) => {
      assert.ok(Y.householdCSV(r, t).error, who + ' cannot export ' + t);
    });
  }
});

/* ---------- GAP-05: who changed an entry is recorded and shown ---------- */

test('a correction records the member who made it, and the history shows that name', () => {
  const { Y } = fresh();
  Y.state.viewAs = 'm1';
  const d = Y.state.data;
  Y.correctTransaction('t2', { description: 'Weekly shop, corrected' });
  const h = d.transactions.find((t) => t.id === 't2').history.slice(-1)[0];
  assert.equal(h.by, 'm1');
  assert.equal(h.byName, 'Alex');
  assert.ok(Y.historyLines(h).some((line) => /Changed by Alex/.test(line)), 'the history line names the member');
});

test('a reversal records the member who made it', () => {
  const { Y } = fresh();
  Y.state.viewAs = 'm1';
  const d = Y.state.data;
  const target = d.transactions.find((t) => t.kind === 'expense' && !t.reversedBy && !t.reverses);
  Y.reverseTransaction(target.id, { date: Y.isoToday(), reason: 'Entered twice' });
  const h = d.transactions.find((t) => t.id === target.id).history.slice(-1)[0];
  assert.equal(h.type, 'reversed');
  assert.equal(h.byName, 'Alex');
});

test('an older change with no recorded member is labelled as such, not given a made-up name', () => {
  const { Y } = fresh();
  const lines = Y.historyLines({ type: 'corrected', at: '2026-11-02', changes: {} });
  assert.ok(lines.some((line) => /member is not recorded/.test(line)));
});

/* ---------- GAP-20: a Viewer sees household totals, not individual entries ---------- */

test('a Viewer sees the same household totals as the Owner, but no individual entries', () => {
  const { Y } = fresh();
  Y.state.viewAs = 'm1';
  const ownerTotals = Y.monthTotals(Y.state.data.transactions);
  Y.state.viewAs = 'm4';
  const viewerTotals = Y.monthTotals(Y.state.data.transactions);
  assert.deepStrictEqual(plain(viewerTotals), plain(ownerTotals), 'the household totals are the same for both');
  assert.equal(Y.visibleTx().length, 0, 'the Viewer sees no individual entries');
});

/* ---------- GAP-27: deletion requests are the Owner’s, visible, and can be cancelled ---------- */

test('only the Owner can request household deletion; the request can then be cancelled', () => {
  const { Y } = fresh();
  Y.state.viewAs = 'm3';
  assert.ok(Y.requestHouseholdDeletion().error, 'a Member cannot');
  Y.state.viewAs = 'm1';
  const made = Y.requestHouseholdDeletion();
  assert.equal(made.ok, true);
  assert.equal(Y.state.data.deletionRequests[0].status, 'requested');
  assert.equal(Y.cancelDeletionRequest(made.request.id).ok, true);
  assert.equal(Y.state.data.deletionRequests[0].status, 'cancelled');
  assert.ok(Y.cancelDeletionRequest(made.request.id).error, 'a cancelled request cannot be cancelled again');
});
