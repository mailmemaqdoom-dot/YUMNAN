/* YUMNAN household switcher and creation screens (Phase 10). Frontend demonstration only. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  /* The switcher sheet: every household the user belongs to, the active one marked, and a way to create another. */
  Y.householdSheet = function () {
    var list = Y.householdList().map(function (h) {
      var flag = Y.flagOf(h.country);
      return '<li><button class="hsw-option" type="button" data-action="household-switch" data-id="' + E(h.id) + '"' + (h.active ? ' aria-current="true"' : '') + '>' +
        '<span class="hsw-flag" aria-hidden="true">' + E(flag) + '</span>' +
        '<span class="hsw-text"><span class="hsw-name">' + E(h.name) + '</span><span class="hsw-meta">' + E(h.role) + ' · ' + E(h.currency) + ' · ' + E(Y.countryName(h.country)) + '</span></span>' +
        (h.active ? '<span class="chip">Managing now</span>' : '<span class="hsw-go">Switch</span>') + '</button></li>';
    }).join('');
    return '<h2 class="sheet-title" id="sheet-title">Your households</h2>' +
      '<p class="small muted">Each household keeps its own accounts, plans, members, Circle and Master Currency. Switching never mixes them.</p>' +
      '<ul class="hsw-list" aria-label="Households you belong to">' + list + '</ul>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="household-new">Create a household</button>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Close</button></div>';
  };

  /* Creating a household: name, country, Master Currency, a live review, then create. */
  S.householdNew = function () {
    var empty = { name: '', country: '', currency: '' };
    return '<div class="screen-head"><p class="eyebrow"><a href="#/home">Home</a> / New household</p><h1 class="display">Create a household</h1>' +
      '<p>A household is a separate space for one group of money: its own accounts, plans, people and Master Currency.</p></div>' +
      '<div class="composer-grid"><div class="sheet"><form id="form-household-new" novalidate>' +
      '<div class="field"><label for="nh-name">Household name</label><input class="input" id="nh-name" name="householdName" type="text" maxlength="40" autocomplete="off" placeholder="For example: Personal, Parents’ household, Shared flat" aria-describedby="nh-name-hint"><span class="hint" id="nh-name-hint">Shown in the switcher and on Home.</span></div>' +
      Y.comboHtml('nh-country', 'Country or territory', 'country', empty.country, 'Where the household is based. This does not decide the currency.') +
      Y.comboHtml('nh-currency', 'Master Currency', 'currency', empty.currency, 'How the household’s totals are reported. Choose it yourself: we only suggest one from the country.') +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt12"><button class="btn btn-primary" type="submit">Create household</button><a class="btn btn-secondary" href="#/home">Cancel</a></div></form></div>' +
      '<aside class="preview-pane" aria-label="Review"><p class="eyebrow">Review</p><div class="card" id="hsw-review">' + Y.householdReviewHtml(empty) + '</div></aside></div>';
  };

  Y.submitHouseholdNew = function (form, message, setError) {
    var v = { name: form.querySelector('#nh-name').value.trim(), country: form.querySelector('#nh-country-value').value, currency: form.querySelector('#nh-currency-value').value };
    var errors = Y.householdDraftValid(v);
    var keys = Object.keys(errors);
    if (keys.length) {
      keys.forEach(function (k) { setError(form, k === 'name' ? 'nh-name' : k === 'country' ? 'nh-country' : 'nh-currency', errors[k]); });
      return message(form, 'error', Object.values(errors)[0]);
    }
    if (!Y.isCountryCode(v.country) || !Y.currencyMeta(v.currency)) return message(form, 'error', 'Choose a country and a currency from the lists.');
    var r = Y.createHousehold(v);
    Y.flash('Household created. You are now managing ' + r.data.household.name + '.');
    return Y.go('#/home');
  };
})();
