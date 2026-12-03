'use strict';
// Financial declaration (Phase 2): totals, ownership splits, multi-currency handling, validation, and the rules that
// keep confirmed declarations unchanged. Expected values are worked out by hand in the comments, not read back from
// the code under test.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const ALONE = { type: 'household', memberId: null, shares: null };

function decl(currency, items) {
  const base = { id: 'd-test', status: 'draft', currency, declaredOn: '2026-12-01', effectiveOn: '2026-12-01', items: {} };
  const kinds = ['cash', 'bank', 'fd', 'rd', 'gold', 'inv', 'other', 'loan', 'borrow', 'liab', 'card'];
  kinds.forEach((k) => { base.items[k] = (items && items[k]) || []; });
  return base;
}
function row(id, currency, extra) {
  return Object.assign({ id, currency, fx: null, own: ALONE, estimated: false, notes: null }, extra);
}

test('a single-currency declaration adds up by hand', () => {
  const { Y } = load();
  // Assets: cash 5,000 + bank 120,000 + FD 250,000 + gold 80,000 = 455,000 (in minor units: x100).
  // Liabilities: loan 300,000 + card 15,000 = 315,000. The card limit (5,00,000) is information only.
  const d = decl('INR', {
    cash: [row('c1', 'INR', { place: 'Cash in hand', amount: 500000 })],
    bank: [row('b1', 'INR', { bank: 'HDFC', balance: 12000000 })],
    fd: [row('f1', 'INR', { institution: 'SBI', value: 25000000 })],
    gold: [row('g1', 'INR', { description: 'Chain', value: 8000000 })],
    loan: [row('l1', 'INR', { lender: 'Bank', outstanding: 30000000 })],
    card: [row('k1', 'INR', { bank: 'Axis', outstanding: 1500000, limit: 50000000 })]
  });
  const c = Y.declCompute(d);
  assert.equal(c.assets, 45500000);
  assert.equal(c.liabilities, 31500000);
  assert.equal(c.netWorth, 14000000, 'net worth = assets − liabilities');
  assert.equal(c.availableCash, 12500000, 'cash plus bank balances only');
  assert.equal(c.bankBalances, 12000000);
  assert.equal(c.investments, 25000000, 'the FD is an investment, not spending money');
  assert.equal(c.goldValue, 8000000);
  assert.equal(c.outstandingDebt, 31500000);
  assert.equal(c.unresolved.length, 0);
});

test('joint ownership is split by percentage and the parts add back exactly', () => {
  const { Y } = load();
  // 1,000.01 (100,001 minor) shared 33.33% / 66.67%: flooring gives 33,330 and 66,670, one unit short,
  // so the spare unit goes to the first share. Expected parts: 33,331 and 66,670. Together they make the full 100,001.
  const joint = { type: 'joint', memberId: null, shares: [{ memberId: 'm-a', pct: 33.33 }, { memberId: 'm-b', pct: 66.67 }] };
  const d = decl('INR', { bank: [row('b1', 'INR', { bank: 'X', balance: 100001, own: joint })] });
  const c = Y.declCompute(d);
  assert.equal(c.assets, 100001, 'counted once in the household total');
  assert.equal(c.owners['m-a'].assets, 33331);
  assert.equal(c.owners['m-b'].assets, 66670);
  assert.equal(c.owners['m-a'].assets + c.owners['m-b'].assets, c.assets, 'shares reconcile to the total');
});

test('a 60/40 joint loan reduces each person’s net worth by their share only', () => {
  const { Y } = load();
  const joint = { type: 'joint', memberId: null, shares: [{ memberId: 'm-a', pct: 60 }, { memberId: 'm-b', pct: 40 }] };
  const d = decl('INR', {
    fd: [row('f1', 'INR', { institution: 'A', value: 10000000, own: { type: 'member', memberId: 'm-a', shares: null } })],
    loan: [row('l1', 'INR', { lender: 'Bank', outstanding: 5000000, own: joint })]
  });
  const c = Y.declCompute(d);
  // m-a: assets 100,000 − liabilities 30,000 = 70,000. m-b: 0 − 20,000 = −20,000. Household: 100,000 − 50,000 = 50,000.
  assert.equal(c.owners['m-a'].netWorth, 7000000);
  assert.equal(c.owners['m-b'].netWorth, -2000000);
  assert.equal(c.netWorth, 5000000);
  const sumOfOwners = Object.keys(c.owners).reduce((s, k) => s + c.owners[k].netWorth, 0);
  assert.equal(sumOfOwners, c.netWorth, 'owner net worths reconcile to the household net worth');
});

test('a household-owned asset is counted once and belongs to no person', () => {
  const { Y } = load();
  const d = decl('INR', { other: [row('o1', 'INR', { category: 'Property', description: 'Flat', value: 900000000, own: { type: 'household', memberId: null, shares: null } })] });
  const c = Y.declCompute(d);
  assert.equal(c.assets, 900000000);
  assert.equal(c.owners.household.assets, 900000000);
  assert.equal(Object.keys(c.owners).length, 1);
});

test('an entered exchange rate converts another currency, using the currency’s own decimal places', () => {
  const { Y } = load();
  // USD: 1,000.00 at 83.50 INR per USD = 83,500.00 INR = 8,350,000 minor units.
  // KWD: 1.000 KWD (1000 minor, 3 decimals) at 270 INR per KWD = 270.00 INR = 27,000 minor units.
  const d = decl('INR', {
    bank: [row('u1', 'USD', { bank: 'US', balance: 100000, fx: 83.5 }), row('k1', 'KWD', { bank: 'KW', balance: 1000, fx: 270 })]
  });
  const c = Y.declCompute(d);
  assert.equal(c.bankBalances, 8350000 + 27000);
  assert.equal(c.unresolved.length, 0);
});

test('an item in a currency without any rate is reported, not guessed or added', () => {
  const { Y } = load();
  const d = decl('INR', {
    bank: [row('ok', 'INR', { bank: 'A', balance: 100000 }), row('nr', 'ZZZ', { bank: 'B', balance: 999999 })]
  });
  const c = Y.declCompute(d);
  assert.equal(c.bankBalances, 100000, 'the unresolved item is excluded from every total');
  assert.equal(c.unresolved.length, 1);
  assert.equal(c.unresolved[0].id, 'nr');
});

test('saving an item checks its details and the joint percentages', () => {
  const { Y } = load();
  Y.previewSignIn();
  const draft = Y.declStart('fresh').draft;
  const base = { place: 'Cash in hand', amount: 1000, currency: draft.currency, fx: null, own: ALONE, estimated: false, notes: null };
  assert.ok(Y.declSaveItem(draft, 'cash', Object.assign({}, base, { place: null })).error, 'a required field is needed');
  const badJoint = Object.assign({}, base, { own: { type: 'joint', memberId: null, shares: [{ memberId: 'm-a', pct: 60 }, { memberId: 'm-b', pct: 30 }] } });
  assert.match(Y.declSaveItem(draft, 'cash', badJoint).error, /add up to 100%/);
  const oneOwner = Object.assign({}, base, { own: { type: 'joint', memberId: null, shares: [{ memberId: 'm-a', pct: 100 }] } });
  assert.ok(Y.declSaveItem(draft, 'cash', oneOwner).error, 'a joint item needs two people');
  const ok = Y.declSaveItem(draft, 'cash', base);
  assert.ok(ok.ok);
  assert.equal(draft.items.cash.length, 1);
});

test('confirmed declarations are frozen; an update leaves the original unchanged', () => {
  const { Y } = load();
  Y.previewSignIn();
  const txBefore = Y.state.data.transactions.length;
  const first = Y.declStart('fresh').draft;
  Y.declSaveItem(first, 'bank', row(undefined, first.currency, { bank: 'HDFC', balance: 12000000 }));
  assert.ok(Y.declConfirm(first, '2020-01-01').ok);
  assert.equal(first.status, 'confirmed');
  const originalNetWorth = first.summary.netWorth;
  assert.equal(Y.declCurrent().id, first.id);
  assert.equal(Y.declOpening().id, first.id);
  assert.ok(Y.declSaveItem(first, 'bank', row('x', first.currency, { bank: 'Z', balance: 1 })).error, 'a confirmed declaration can’t be edited');

  const update = Y.declStart('update').draft;
  assert.equal(update.supersedes, first.id);
  assert.equal(update.kind, 'update');
  const bankId = update.items.bank[0].id;
  Y.declSaveItem(update, 'bank', row(bankId, update.currency, { bank: 'HDFC', balance: 9000000 }), bankId);
  assert.ok(Y.declConfirm(update, '2020-06-01').ok);

  assert.equal(first.summary.netWorth, originalNetWorth, 'the original snapshot is not rewritten');
  assert.equal(first.items.bank[0].balance, 12000000, 'the original item is not rewritten');
  assert.equal(Y.declOpening().id, first.id, 'the opening position stays the first declaration');
  assert.equal(Y.declCurrent().id, update.id, 'the current position is the latest confirmed');
  assert.equal(Y.declCompute(update).bankBalances, 9000000);
  assert.equal(Y.state.data.transactions.length, txBefore, 'declarations never create transactions');
});

test('a confirmation is blocked while an item has no rate, and a draft can be discarded', () => {
  const { Y } = load();
  Y.previewSignIn();
  const d = Y.declStart('fresh').draft;
  Y.declSaveItem(d, 'bank', row(undefined, 'ZZZ', { bank: 'Odd', balance: 500 }));
  const blocked = Y.declConfirm(d, '2020-01-01');
  assert.match(blocked.error, /exchange rate/);
  assert.equal(d.status, 'draft');
  assert.ok(Y.declDiscard().ok);
  assert.equal(Y.declDraft(), null);
});

test('a future effective date is refused', () => {
  const { Y } = load();
  Y.previewSignIn();
  const d = Y.declStart('fresh').draft;
  assert.match(Y.declConfirm(d, '2999-01-01').error, /today or earlier/);
});

test('ownership splits and totals work for an empty declaration', () => {
  const { Y } = load();
  const c = Y.declCompute(decl('INR', {}));
  assert.equal(c.netWorth, 0);
  assert.equal(c.assets, 0);
  assert.equal(Object.keys(c.owners).length, 0);
});
