'use strict';
// Structural regression tests: no helper may be defined twice, there is one permission authority, and the
// country and currency reference data stays in one place with full coverage.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load } = require('./helpers');

const APP = path.join(__dirname, '..', 'app');
// Modules in the order index.html loads them.
const ORDER = ['core.js', 'finance.js', 'moments.js', 'brand.js', 'daily.js', 'reference.js', 'format.js', 'households.js', 'plans.js', 'screens-money.js', 'screens-household.js', 'screens-finance.js', 'screens-dashboard.js', 'screens-moments.js', 'screens-circle.js', 'screens-daily.js', 'screens-households.js', 'screens-plans.js', 'screens-account.js', 'screens-onboarding.js', 'screens-exchange.js', 'forms-finance.js', 'ledger.js', 'screens-ledger.js', 'governance.js', 'screens-governance.js', 'data-control.js', 'screens-privacy.js', 'engagement.js', 'categories.js', 'declaration.js', 'statutory.js', 'income.js', 'income-screens.js', 'guidance-engine.js', 'savings-screens.js', 'requests.js', 'screens-requests.js', 'screens-engage.js', 'forms-moments.js', 'cloud.js', 'screens-cloud.js', 'vehicles.js', 'fuel.js', 'screens-vehicles.js', 'screens-fuel.js', 'gas.js', 'screens-gas.js', 'dashboard-cloud.js', 'screens-dashboard-cloud.js', 'app.js'];
// Deliberate wrapper chains: each module wraps the previous migration step by design.
const WRAPPER_CHAINS = new Set(['migrate']);

test('every browser module listed in index.html is loaded by the tests in the same order', () => {
  const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
  const listed = [...html.matchAll(/src="\/app\/([^"]+\.js)"/g)].map((m) => m[1]).filter((f) => f !== 'theme-init.js');
  assert.deepStrictEqual(listed, ORDER, 'the module order used by the tests matches index.html');
});

test('no helper is defined in more than one module (apart from deliberate wrapper chains)', () => {
  const defs = {};
  ORDER.forEach((f) => {
    const src = fs.readFileSync(path.join(APP, f), 'utf8');
    const re = /^[ \t]*Y\.([A-Za-z_]\w*)[ \t]*=/gm;
    let m;
    while ((m = re.exec(src))) (defs[m[1]] = defs[m[1]] || []).push(f);
  });
  const dup = Object.keys(defs).filter((k) => defs[k].length > 1 && !WRAPPER_CHAINS.has(k));
  assert.deepStrictEqual(dup, [], 'duplicated helpers: ' + dup.map((k) => k + ' (' + defs[k].join(', ') + ')').join('; '));
});

test('country and currency reference data is defined once, with full coverage', () => {
  const { Y } = load();
  const src = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
  assert.equal(/CUR_OF_COUNTRY/.test(src('core.js')), false, 'no second country-to-currency map in core');
  assert.ok(Y.COUNTRIES.length >= 249, 'every country and territory is still covered');
  assert.ok(Y.CURRENCY_CODES.length >= 8, 'a currency list is present');
  assert.equal(Y.countryInfo('IN').currency, 'INR');
  assert.equal(Y.countryInfo('KE').currency, 'KES');
});

/* ---------- one permission authority ---------- */

function membersWithRoles() {
  const env = load();
  env.Y.enterStore();
  return { Y: env.Y, ids: { Owner: 'm1', Admin: 'm2', Member: 'm3', Viewer: 'm4' } };
}

test('every legacy permission name agrees with the governance rule for the same capability', () => {
  const { Y, ids } = membersWithRoles();
  const pairs = [['manage_budgets', 'manageBudgets'], ['manage_settings', 'editSettings'], ['manage_members', 'manageMembers']];
  Object.keys(ids).forEach((role) => {
    Y.state.viewAs = ids[role];
    const m = Y.me();
    pairs.forEach(([legacy, gov]) => {
      assert.equal(Y.can(legacy), Y.hasCap(gov, m), role + ': ' + legacy + ' matches ' + gov);
      assert.equal(Y.allowed(legacy, m), Y.hasCap(gov, m), role + ': allowed() uses the same rule');
    });
  });
});

test('the role matrix: Owner does everything, Admin manages budgets only, Member records and posts, Viewer only views', () => {
  const { Y, ids } = membersWithRoles();
  const expect = {
    Owner: { manage_budgets: true, manage_settings: true, manage_members: true, post_circle: true, invite: true, moderate: true },
    Admin: { manage_budgets: true, manage_settings: false, manage_members: false, post_circle: true, invite: false, moderate: false },
    Member: { manage_budgets: false, manage_settings: false, manage_members: false, post_circle: true, invite: false, moderate: false },
    Viewer: { manage_budgets: false, manage_settings: false, manage_members: false, post_circle: false, invite: false, moderate: false },
  };
  Object.keys(expect).forEach((role) => {
    Y.state.viewAs = ids[role];
    Object.keys(expect[role]).forEach((key) => {
      assert.equal(Y.allowed(key, Y.me()), expect[role][key], role + ' ' + key);
    });
  });
});
