'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const { Y } = load();
// Runs fn as if the active household were in `cc`, then restores the previous state.
const withCountry = (cc, fn) => {
  const prev = Y.state.data;
  Y.state.data = { household: { country: cc, currency: 'USD' }, members: [], accounts: [] };
  try { return fn(); } finally { Y.state.data = prev; }
};

test('locale follows the household country and falls back to English', () => {
  assert.equal(withCountry('IN', () => Y.locale()), 'en-IN');
  assert.equal(withCountry('GB', () => Y.locale()), 'en-GB');
  assert.equal(withCountry('ZZ', () => Y.locale()), 'en');
});

test('Indian households group thousands the Indian way; other locales use standard grouping', () => {
  // 123456789 minor units of INR is 1,234,567.89 rupees.
  assert.equal(withCountry('IN', () => Y.moneyIn(123456789, 'INR')), '₹12,34,567.89');
  assert.equal(withCountry('GB', () => Y.moneyIn(123456789, 'GBP')), '£1,234,567.89');
});

test('each currency keeps its own decimal places', () => {
  assert.match(withCountry('JP', () => Y.moneyIn(1234, 'JPY')), /^¥1,234$/);       // zero decimals
  assert.match(withCountry('KW', () => Y.moneyIn(123456, 'KWD')), /123\.456$/);    // three decimals
  assert.match(withCountry('GB', () => Y.moneyIn(1050, 'GBP')), /10\.50$/);        // two decimals
});

test('a symbol shared by several currencies is shown with its code, so amounts are never ambiguous', () => {
  assert.equal(Y.currencyDisplay('USD'), 'narrowSymbol', 'the common dollar keeps its symbol');
  assert.equal(Y.currencyDisplay('CAD'), 'code');
  assert.equal(Y.currencyDisplay('AUD'), 'code');
  assert.equal(Y.currencyDisplay('FKP'), 'code', 'other pounds show their code');
  assert.equal(Y.currencyDisplay('GBP'), 'narrowSymbol');
  assert.match(withCountry('US', () => Y.moneyIn(1000, 'USD')), /^\$10\.00$/);
  assert.match(withCountry('CA', () => Y.moneyIn(1000, 'CAD')), /^CAD\s10\.00$/);
  assert.match(withCountry('GB', () => Y.moneyIn(1000, 'GBP')), /^£10\.00$/);
});

test('amount parsing respects the currency’s decimal places', () => {
  assert.equal(Y.parseAmountIn('1,234.5', 'GBP'), 123450);
  assert.equal(Y.parseAmountIn('1,234', 'JPY'), 1234);
  assert.equal(Y.parseAmountIn('1.5', 'JPY'), null);
});

test('dates and plain numbers follow the household locale', () => {
  assert.equal(withCountry('US', () => Y.dateLabel('2026-11-29')), 'Nov 29, 2026');
  assert.equal(withCountry('GB', () => Y.dateLabel('2026-11-29')), '29 Nov 2026');
  assert.equal(withCountry('IN', () => Y.formatNumber(1234567.5, 1)), '12,34,567.5');
});
