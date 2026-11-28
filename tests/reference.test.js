'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const { Y } = load();

test('country reference covers every ISO 3166-1 country and territory', () => {
  assert.ok(Y.COUNTRIES.length >= 249, `expected at least 249, got ${Y.COUNTRIES.length}`);
  const codes = Y.COUNTRIES.map((c) => c.code);
  assert.equal(new Set(codes).size, codes.length, 'codes must be unique');
  for (const c of codes) assert.match(c, /^[A-Z]{2}$/);
});

test('every country has a region and a currency that the platform knows', () => {
  const known = new Set(Y.CURRENCY_CODES);
  for (const c of Y.COUNTRIES) {
    assert.ok(c.region, `${c.code} has no region`);
    assert.ok(known.has(c.currency), `${c.code} uses unknown currency ${c.currency}`);
  }
});

test('country names come from the platform and can be searched by name, code and region', () => {
  assert.equal(Y.countryName('KE'), 'Kenya');
  const kenya = Y.countryList.find((x) => x.value === 'KE');
  assert.match(kenya.search, /kenya/);
  assert.match(kenya.search, /africa/);
  assert.match(kenya.search, /\bke\b/);
});

test('a country suggests a currency but never determines it', () => {
  assert.equal(Y.DEFAULT_CUR.IN, 'INR');
  assert.equal(Y.DEFAULT_CUR.GB, 'GBP');
  // Several countries share one currency, so the currency cannot be inferred from one country alone.
  assert.ok(Y.countriesFor('EUR').length > 10);
});

test('currency list is searchable by code, name and symbol, and uses platform decimal places', () => {
  const kes = Y.currencyList.find((x) => x.value === 'KES');
  assert.match(kes.search, /kenyan shilling/i);
  assert.equal(Y.digitsOf('JPY'), 0);
  assert.equal(Y.digitsOf('USD'), 2);
  assert.equal(Y.digitsOf('KWD'), 3);
});

test('no single-country currency is hardcoded as a default for every household', () => {
  assert.notEqual(Y.DEFAULT_CUR.GB, Y.DEFAULT_CUR.IN);
  assert.equal(typeof Y.DEFAULT_CUR.ZZ, 'undefined');
});
