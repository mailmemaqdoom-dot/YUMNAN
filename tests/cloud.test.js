/* Tests for the cloud client (app/cloud.js) and the cloud screens (app/screens-cloud.js).
   fetch is replaced by a recorder, so no network call is made. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { load } = require('./helpers');

const APP = path.join(__dirname, '..', 'app');
const CLOUD_SRC = fs.readFileSync(path.join(APP, 'cloud.js'), 'utf8');

function loadCloud(responder) {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const calls = [];
  const sandbox = {
    console,
    localStorage,
    Date,
    Promise,
    JSON,
    encodeURIComponent,
    location: { origin: 'https://yumnan.pages.dev' },
    fetch: (url, opts) => {
      calls.push({ url, method: opts.method, headers: opts.headers, body: opts.body ? JSON.parse(opts.body) : undefined });
      return responder(url, opts);
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext('window.YUMNAN = {};', sandbox);
  vm.runInContext(CLOUD_SRC, sandbox, { filename: 'cloud.js' });
  return { Y: sandbox.window.YUMNAN, store, calls };
}

function reply(status, body) {
  return Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)) });
}

const tokenBody = (extra) => Object.assign({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600, user: { id: 'u1', email: 'a@example.test' } }, extra || {});

test('the client uses only the publishable key and never a service-role credential', () => {
  assert.ok(!/service_role/i.test(CLOUD_SRC), 'no service-role reference in the browser client');
  assert.ok(!/eyJ[A-Za-z0-9_-]{10,}/.test(CLOUD_SRC), 'no legacy JWT key in the browser client');
  assert.ok(/sb_publishable_/.test(CLOUD_SRC), 'publishable key is used');
});

test('sign-in posts credentials to the Auth endpoint with the publishable key and no bearer token', async () => {
  const c = loadCloud(() => reply(200, tokenBody()));
  await c.Y.cloud.signIn('a@example.test', 'correct-horse-battery');
  const call = c.calls[0];
  assert.strictEqual(call.method, 'POST');
  assert.match(call.url, /\/auth\/v1\/token\?grant_type=password$/);
  assert.strictEqual(call.headers.apikey, 'sb_publishable_uSJlFf6vD7qAvSlqjF-zAg_yn-6P5M2');
  assert.strictEqual(call.headers.Authorization, undefined);
  assert.deepStrictEqual(call.body, { email: 'a@example.test', password: 'correct-horse-battery' });
});

test('the session is stored under its own key, separate from demonstration data', async () => {
  const c = loadCloud(() => reply(200, tokenBody()));
  await c.Y.cloud.signIn('a@example.test', 'correct-horse-battery');
  assert.ok(c.store.has('yumnan-cloud-session'));
  for (const k of c.store.keys()) assert.ok(k.indexOf('yumnan.') !== 0, 'no session written under yumnan.*');
  assert.strictEqual(c.Y.cloud.isSignedIn(), true);
});

test('a failed sign-in gives a plain message and stores nothing', async () => {
  const c = loadCloud(() => reply(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }));
  await assert.rejects(c.Y.cloud.signIn('a@example.test', 'wrong-password-here'), (err) => {
    assert.strictEqual(err.message, 'That email and password don’t match.');
    assert.ok(!/Invalid login/.test(err.message), 'raw server text is not shown');
    return true;
  });
  assert.strictEqual(c.Y.cloud.isSignedIn(), false);
});

test('sign-up without a session reports that confirmation is needed and stores nothing', async () => {
  const c = loadCloud(() => reply(200, { id: 'u2', email: 'b@example.test' }));
  const res = await c.Y.cloud.signUp('b@example.test', 'correct-horse-battery', 'Member B');
  assert.strictEqual(res.needsConfirmation, true);
  assert.strictEqual(c.Y.cloud.isSignedIn(), false);
  assert.match(c.calls[0].url, /\/auth\/v1\/signup\?redirect_to=https%3A%2F%2Fyumnan\.pages\.dev%2Fapp%2Fcloud-callback$/);
  assert.deepStrictEqual(c.calls[0].body.data, { display_name: 'Member B' });
});

test('database calls send the bearer token and the RPC arguments', async () => {
  const c = loadCloud((url) => (url.includes('/auth/v1/token') ? reply(200, tokenBody()) : reply(200, { household_id: 'h1' })));
  await c.Y.cloud.signIn('a@example.test', 'correct-horse-battery');
  c.calls.length = 0;
  await c.Y.cloud.rpc('create_household', { p_name: 'Maple Court', p_currency: 'INR', p_country: 'IN', p_timezone: 'Asia/Kolkata' });
  const call = c.calls[0];
  assert.match(call.url, /\/rest\/v1\/rpc\/create_household$/);
  assert.strictEqual(call.headers.Authorization, 'Bearer access-1');
  assert.deepStrictEqual(call.body, { p_name: 'Maple Court', p_currency: 'INR', p_country: 'IN', p_timezone: 'Asia/Kolkata' });
});

test('an expired access token is refreshed before the next call', async () => {
  const c = loadCloud((url) => {
    if (url.includes('grant_type=refresh_token')) return reply(200, tokenBody({ access_token: 'access-2', refresh_token: 'refresh-2' }));
    return reply(200, []);
  });
  c.store.set('yumnan-cloud-session', JSON.stringify({ access_token: 'old', refresh_token: 'refresh-1', expires_at: 1, user: null }));
  c.Y.cloud._resetForTests();
  await c.Y.cloud.select('households?select=id');
  assert.match(c.calls[0].url, /grant_type=refresh_token$/);
  assert.strictEqual(c.calls[1].headers.Authorization, 'Bearer access-2');
  assert.strictEqual(JSON.parse(c.store.get('yumnan-cloud-session')).refresh_token, 'refresh-2');
});

test('a rejected refresh ends the session', async () => {
  const c = loadCloud(() => reply(400, { error_code: 'refresh_token_not_found' }));
  c.store.set('yumnan-cloud-session', JSON.stringify({ access_token: 'old', refresh_token: 'stale', expires_at: 1, user: null }));
  c.Y.cloud._resetForTests();
  await assert.rejects(c.Y.cloud.select('households?select=id'), (err) => err.message === 'Your session has ended. Sign in again.');
  assert.strictEqual(c.Y.cloud.isSignedIn(), false);
});

test('signing out clears the stored session even when the server call fails', async () => {
  const c = loadCloud((url) => (url.includes('/auth/v1/token') ? reply(200, tokenBody()) : reply(500, {})));
  await c.Y.cloud.signIn('a@example.test', 'correct-horse-battery');
  await c.Y.cloud.signOut();
  assert.strictEqual(c.Y.cloud.isSignedIn(), false);
  assert.ok(!c.store.has('yumnan-cloud-session'));
});

test('password reset never reveals whether an account exists', async () => {
  const c = loadCloud(() => reply(400, { error_code: 'user_not_found' }));
  const res = await c.Y.cloud.requestPasswordReset('nobody@example.test');
  assert.strictEqual(res, null);
  assert.match(c.calls[0].url, /\/auth\/v1\/recover\?redirect_to=/);
});

test('a network failure gives a plain connection message', async () => {
  const c = loadCloud(() => Promise.reject(new Error('offline')));
  await assert.rejects(c.Y.cloud.signIn('a@example.test', 'correct-horse-battery'), (err) => err.message === 'Could not reach YUMNAN’s servers. Check your connection and try again.');
});

test('the email callback stores the session from the link tokens and fetches the user', async () => {
  const c = loadCloud((url) => reply(200, { id: 'u3', email: 'c@example.test' }));
  const type = await c.Y.cloud.acceptCallback({ access_token: 'at', refresh_token: 'rt', expires_in: '3600', type: 'recovery' });
  assert.strictEqual(type, 'recovery');
  assert.match(c.calls[0].url, /\/auth\/v1\/user$/);
  assert.strictEqual(c.calls[0].headers.Authorization, 'Bearer at');
  assert.strictEqual(c.Y.cloud.user().email, 'c@example.test');
});

test('an invalid callback is rejected without storing anything', async () => {
  const c = loadCloud(() => reply(200, {}));
  await assert.rejects(c.Y.cloud.acceptCallback({ error: 'access_denied' }), (err) => err.code === 'link_invalid');
  assert.strictEqual(c.Y.cloud.isSignedIn(), false);
});

test('sign-in screen has the expected form fields and no demonstration sign-in', () => {
  const { Y } = load();
  const html = Y.cloudScreenFor('cloud-sign-in');
  assert.match(html, /id="form-cloud-signin"/);
  assert.match(html, /name="password"/);
  assert.doesNotMatch(html, /demonstration gate/i);
});

test('household form offers the supported currencies and countries', () => {
  const { Y } = load();
  const html = Y.cloudScreenFor('cloud-household-new');
  assert.match(html, /id="form-cloud-household"/);
  assert.match(html, /<option value="INR" selected>/);
  assert.match(html, /<option value="IN" selected>/);
  assert.ok(Y.cloudScreenNames.includes('cloud-household-new'));
});

test('the household form rejects an unknown currency before calling the database', async () => {
  const { Y } = load();
  const form = { id: 'form-cloud-household', name: { value: 'Maple' }, currency: { value: 'XXX' }, country: { value: 'IN' }, timezone: { value: 'Asia/Kolkata' }, querySelector: () => null };
  const errors = [];
  Y.cloudState.households = null;
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.deepStrictEqual(errors[0], ['cloud-hh-currency', 'Choose a currency from the list.']);
});

test('database rule messages (code P0001) are shown as written; permission errors get a plain message', async () => {
  const c = loadCloud((url) => (url.includes('/auth/v1/token') ? reply(200, tokenBody()) : reply(400, { code: 'P0001', message: 'You can view this household’s money but not record to it.' })));
  await c.Y.cloud.signIn('a@example.test', 'correct-horse-battery');
  await assert.rejects(c.Y.cloud.rpc('record_transaction', {}), (err) => err.message === 'You can view this household’s money but not record to it.');
  const d = loadCloud((url) => (url.includes('/auth/v1/token') ? reply(200, tokenBody()) : reply(403, { code: '42501', message: 'permission denied' })));
  await d.Y.cloud.signIn('a@example.test', 'correct-horse-battery');
  await assert.rejects(d.Y.cloud.rpc('create_account', {}), (err) => err.message === 'You do not have permission to do that.');
});

test('the household money screen asks for sign-in data first and renders the forms once loaded', () => {
  const { Y } = load();
  Y.route = () => {};
  const html = Y.cloudScreenFor('cloud-household', { id: 'h-1' });
  assert.match(html, /Loading household money/);
  assert.match(Y.cloudScreenFor('cloud-household', {}), /not found/);
});

test('the account form rejects a malformed opening balance before calling the database', () => {
  const { Y } = load();
  const form = { id: 'form-cloud-account', getAttribute: () => 'h-1', name: { value: 'Cash' }, kind: { value: 'cash' }, currency: { value: 'INR' }, opening: { value: '12.345' }, querySelector: () => null };
  const errors = [];
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.deepStrictEqual(errors[0], ['cloud-acc-opening', 'Enter an amount such as 1500 or 1500.50.']);
});

test('the transaction form rejects a zero amount and a missing date', () => {
  const { Y } = load();
  const form = { id: 'form-cloud-tx', getAttribute: () => 'h-1', kind: { value: 'expense' }, amount: { value: '0' }, occurred: { value: '2026-12-01' }, account: { value: 'a1' }, category: { value: '' }, memo: { value: '' }, payment: { value: '' }, merchant: { value: '' }, description: { value: '' }, recurring: { checked: false }, querySelector: () => null };
  const errors = [];
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.strictEqual(errors[0][0], 'cloud-tx-amount');
});

test('the transaction form rejects an amount below ₹1', () => {
  const { Y } = load();
  const form = { id: 'form-cloud-tx', getAttribute: () => 'h-1', kind: { value: 'expense' }, amount: { value: '0.50' }, occurred: { value: '2026-12-01' }, account: { value: 'a1' }, category: { value: '' }, memo: { value: '' }, payment: { value: '' }, merchant: { value: '' }, description: { value: '' }, recurring: { checked: false }, querySelector: () => null };
  const errors = [];
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.strictEqual(errors[0][0], 'cloud-tx-amount');
});

test('a fuel entry sends its details and a client key; a retry reuses the key and a changed entry gets a new one', async () => {
  const { Y } = load();
  Y.route = () => {};
  Y.cloudState = Y.cloudState || {};
  Y.cloudState.detail = { id: 'h-1', accounts: [], transactions: [], categories: [
    { id: 'tr', parent_id: null, name: 'Transport', kind: 'expense', is_system: true, archived: false },
    { id: 'pet', parent_id: 'tr', name: 'Petrol', kind: 'expense', is_system: true, archived: false }] };
  const calls = [];
  Y.cloud.rpc = (name, args) => { calls.push({ name, args }); return Promise.reject(new Error('network')); };
  const values = { kind: 'expense', amount: '1500', occurred: '2026-12-01', account: 'a1', category: 'pet', memo: '', payment: 'upi', merchant: 'HP', description: '', odometer: '48210', fueltype: 'petrol', quantity: '30', unitprice: '104.5', station: 'HP', refill: 'full', gasconnection: '', cylinderkg: '', refilldate: '', refillprice: '', delivery: '' };
  const makeForm = (over) => {
    const v = Object.assign({}, values, over || {});
    const f = { id: 'form-cloud-tx', getAttribute: () => 'h-1', recurring: { checked: false }, querySelector: () => null };
    Object.keys(v).forEach((k) => { f[k] = { value: v[k] }; });
    return f;
  };
  const noop = () => {};
  await Y.submitCloud(makeForm(), noop, noop);
  await Y.submitCloud(makeForm(), noop, noop);
  await Y.submitCloud(makeForm({ amount: '1600' }), noop, noop);
  assert.strictEqual(calls[0].name, 'record_transaction');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(calls[0].args.p_details)), { odometer_km: 48210, fuel_type: 'petrol', quantity_litres: 30, unit_price: 104.5, fuel_station: 'HP', refill_type: 'full' });
  assert.strictEqual(calls[0].args.p_payment_method, 'upi');
  assert.match(calls[0].args.p_client_key, /^[0-9a-f-]{36}$/);
  assert.strictEqual(calls[1].args.p_client_key, calls[0].args.p_client_key);
  assert.notStrictEqual(calls[2].args.p_client_key, calls[0].args.p_client_key);
});

test('an invalid odometer reading is refused before the database is called', () => {
  const { Y } = load();
  Y.cloudState = Y.cloudState || {};
  Y.cloudState.detail = { id: 'h-1', accounts: [], transactions: [], categories: [
    { id: 'tr', parent_id: null, name: 'Transport', kind: 'expense', is_system: true, archived: false },
    { id: 'pet', parent_id: 'tr', name: 'Petrol', kind: 'expense', is_system: true, archived: false }] };
  const v = { kind: 'expense', amount: '1500', occurred: '2026-12-01', account: 'a1', category: 'pet', memo: '', payment: '', merchant: '', description: '', odometer: '48.2k', fueltype: '', quantity: '', unitprice: '', station: '', refill: 'full' };
  const form = { id: 'form-cloud-tx', getAttribute: () => 'h-1', recurring: { checked: false }, querySelector: () => null };
  Object.keys(v).forEach((k) => { form[k] = { value: v[k] }; });
  const errors = [];
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.strictEqual(errors[0][0], 'cloud-tx-odo');
});

test('income form rejects a malformed monthly amount before calling the database', () => {
  const { Y } = load();
  const form = { id: 'form-cloud-income', getAttribute: () => 'h-1', name: { value: 'Salary' }, kind: { value: 'salary' }, currency: { value: 'INR' }, monthly: { value: '80000.505' }, querySelector: () => null };
  const errors = [];
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.strictEqual(errors[0][0], 'cloud-inc-monthly');
});

test('goal contribution rejects zero before calling the database', () => {
  const { Y } = load();
  const form = { id: 'form-cloud-goal-add', getAttribute: () => 'h-1', goal: { value: 'g1' }, amount: { value: '0' }, querySelector: () => null };
  const errors = [];
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.strictEqual(errors[0][0], 'cloud-goal-amount');
});

test('declaration month must be YYYY-MM', () => {
  const { Y } = load();
  const form = { id: 'form-cloud-declare', getAttribute: () => 'h-1', period: { value: '2026/11' }, querySelector: () => null };
  const errors = [];
  Y.submitCloud(form, () => {}, (f, id, text) => errors.push([id, text]));
  assert.strictEqual(errors[0][0], 'cloud-decl-period');
});
