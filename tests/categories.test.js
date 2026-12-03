'use strict';
// Expense categories (Phase 1): the 19-group tree, idempotent placement of existing categories, management rules,
// archiving, and roll-up of subcategory spending into groups. Uses the preview household so the data is realistic.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const GROUPS = [
  'Food & Groceries', 'Food Outside', 'Personal Care', 'Household', 'Utilities', 'Transport', 'Healthcare',
  'Children & Education', 'Clothing & Footwear', 'Financial Commitments', 'Savings & Investments', 'Family & Social',
  'Housing', 'Entertainment', 'Shopping', 'Travel', 'Pets', 'Gifts & Donations', 'Miscellaneous'
];

function expenseGroups(Y) {
  return Y.state.data.categories.filter((c) => !c.parentId && c.kind === 'out');
}

test('the tree holds the 19 expense groups, each with subcategories', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.migrate(Y.state.data);
  const names = expenseGroups(Y).map((c) => c.name);
  for (const g of GROUPS) assert.ok(names.includes(g), `missing group ${g}`);
  for (const g of expenseGroups(Y).filter((c) => GROUPS.includes(c.name))) {
    const kids = Y.state.data.categories.filter((c) => c.parentId === g.id);
    assert.ok(kids.length >= 5, `${g.name} has ${kids.length} subcategories`);
    const seen = kids.map((c) => c.name.toLowerCase());
    assert.equal(new Set(seen).size, seen.length, `${g.name} has duplicate subcategory names`);
  }
});

test('placing the tree twice changes nothing the second time', () => {
  const { Y } = load();
  Y.previewSignIn();
  const once = JSON.stringify(Y.migrate(Y.state.data));
  const twice = JSON.stringify(Y.migrate(JSON.parse(once)));
  assert.equal(twice, once);
});

test('existing categories keep their ids and move under their group, without duplicates', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.migrate(Y.state.data);
  const groceries = Y.find(Y.state.data.categories, 'cat-groceries');
  assert.ok(groceries, 'the legacy Groceries id still exists');
  assert.equal(groceries.parentId, 'grp-food');
  const count = Y.state.data.categories.filter((c) => c.name.toLowerCase() === 'groceries').length;
  assert.equal(count, 1, 'Groceries is not duplicated');
});

test('spending on a subcategory counts toward its group', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.migrate(Y.state.data);
  assert.equal(Y.categoryCovers('cat-groceries', ['grp-food']), true);
  assert.equal(Y.categoryCovers('cat-groceries', ['grp-utilities']), false);
  assert.equal(Y.categoryRoot('cat-groceries'), 'grp-food');
  assert.equal(Y.categoryPath('cat-groceries'), 'Food & Groceries › Groceries');
});

test('a Member cannot add, rename or archive categories', () => {
  const { Y } = load();
  Y.previewSignIn();
  assert.equal(Y.me().role, 'Member');
  assert.ok(Y.addCategory({ name: 'Tea', parentId: 'grp-food' }).error);
  assert.ok(Y.renameCategory('cat-groceries', 'Shop').error);
  assert.ok(Y.setCategoryArchived('cat-groceries', true).error);
});

test('an Admin can add a subcategory, but not duplicate a name within the same group', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.migrate(Y.state.data);
  Y.me().perms = Object.assign({}, Y.ROLE_DEFAULTS.Admin);
  const ok = Y.addCategory({ name: '  Tea  ', parentId: 'grp-outside' });
  assert.ok(ok.ok, 'the new subcategory is added');
  assert.equal(Y.find(Y.state.data.categories, ok.id).name, 'Tea');
  assert.ok(Y.addCategory({ name: 'tea', parentId: 'grp-outside' }).error, 'duplicate ignoring case is refused');
  assert.ok(Y.addCategory({ name: 'Groceries', parentId: 'grp-food' }).error, 'duplicate in the same group is refused');
  assert.ok(Y.addCategory({ name: 'Groceries', parentId: 'grp-outside' }).ok, 'the same name in a different group is allowed');
  assert.ok(Y.addCategory({ name: 'Nested', parentId: ok.id }).error, 'subcategories cannot be nested further');
  assert.ok(Y.addCategory({ name: '', parentId: 'grp-outside' }).error, 'a name is required');
});

test('archiving hides a category from pickers, keeps it readable, and restores it', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.migrate(Y.state.data);
  Y.me().perms = Object.assign({}, Y.ROLE_DEFAULTS.Admin);
  assert.ok(Y.setCategoryArchived('cat-groceries', true).ok);
  assert.equal(Y.categorySelectable(Y.find(Y.state.data.categories, 'cat-groceries')), false);
  assert.equal(Y.categoryOptgroups('out', null, false).includes('value="cat-groceries"'), false);
  assert.equal(Y.categoryOptgroups('out', 'cat-groceries', false).includes('value="cat-groceries"'), true, 'a selected archived category still reads correctly');
  assert.equal(Y.categoryPath('cat-groceries'), 'Food & Groceries › Groceries', 'history still shows the name');
  assert.ok(Y.setCategoryArchived('cat-groceries', false).ok);
  assert.equal(Y.categorySelectable(Y.find(Y.state.data.categories, 'cat-groceries')), true);
});

test('a subcategory cannot be restored while its group is archived', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.migrate(Y.state.data);
  Y.me().perms = Object.assign({}, Y.ROLE_DEFAULTS.Admin);
  Y.setCategoryArchived('cat-groceries', true);
  Y.setCategoryArchived('grp-food', true);
  assert.equal(Y.categorySelectable(Y.find(Y.state.data.categories, 'cat-groceries')), false);
  assert.match(Y.setCategoryArchived('cat-groceries', false).error, /Restore its group first/);
  assert.ok(Y.setCategoryArchived('grp-food', false).ok);
  assert.ok(Y.setCategoryArchived('cat-groceries', false).ok);
});

test('income and expense categories stay apart in pickers', () => {
  const { Y } = load();
  Y.previewSignIn();
  Y.migrate(Y.state.data);
  const income = Y.categoryOptgroups('in', null, false);
  assert.equal(income.includes('value="cat-groceries"'), false);
});

test('payment methods include the standard list and keep a legacy value', () => {
  const { Y } = load();
  assert.equal(JSON.stringify(Y.PAYMENT_METHODS), JSON.stringify(['Cash', 'UPI', 'Debit card', 'Credit card', 'Bank transfer', 'Other']));
  const html = Y.paymentOptions('Old method');
  assert.match(html, />Old method</);
  assert.match(html, />UPI</);
});
