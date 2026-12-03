/* Loads YUMNAN’s browser modules into a Node sandbox, in the same order index.html loads them.
   Only the browser pieces the logic touches are stubbed (storage, location). */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP = path.join(__dirname, '..', 'app');
const FILES = ['core.js', 'finance.js', 'moments.js', 'brand.js', 'daily.js', 'reference.js', 'format.js', 'households.js', 'plans.js', 'screens-money.js', 'screens-exchange.js', 'ledger.js', 'screens-ledger.js', 'governance.js', 'data-control.js', 'screens-circle.js', 'engagement.js', 'categories.js', 'declaration.js', 'statutory.js', 'income.js', 'income-screens.js', 'guidance-engine.js', 'savings-screens.js', 'requests.js', 'screens-requests.js', 'screens-engage.js', 'cloud.js', 'screens-cloud.js', 'vehicles.js', 'fuel.js', 'screens-vehicles.js', 'screens-fuel.js', 'gas.js', 'screens-gas.js', 'dashboard-cloud.js', 'screens-dashboard-cloud.js'];

function load() {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const sandbox = { console, localStorage, crypto: require('crypto').webcrypto, TextEncoder, location: { href: 'http://localhost/app/', hash: '' }, navigator: {} };
  sandbox.window = sandbox;
  sandbox.YUMNAN = undefined;
  vm.createContext(sandbox);
  sandbox.window.YUMNAN = undefined;
  // screens-* files attach to Y.screens, so the namespace must exist first.
  vm.runInContext('window.YUMNAN = window.YUMNAN || {}; window.YUMNAN.screens = {};', sandbox);
  for (const f of FILES) {
    vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
  }
  return { Y: sandbox.YUMNAN, store };
}

module.exports = { load };
