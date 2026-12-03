/* YUMNAN Phase 2: household financial declaration and opening net worth.
   A declaration is a snapshot of the household's financial position on a date. Confirmed declarations are never edited:
   an update starts a new draft, and the earlier declaration stays as it was. Declarations never create income, expenses
   or transactions. Totals are worked out from the items only, so nothing is counted twice: each item is counted once,
   and joint items are split between members by their declared percentages.
   Frontend demonstration, saved on this device. Not server-side and not a security boundary. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  var STEPS = [
    { key: 'welcome', title: 'Welcome', kinds: [] },
    { key: 'cash', title: 'Cash', kinds: ['cash'] },
    { key: 'bank', title: 'Bank accounts', kinds: ['bank'] },
    { key: 'deposits', title: 'Fixed and recurring deposits', kinds: ['fd', 'rd'] },
    { key: 'gold', title: 'Gold and jewellery', kinds: ['gold'] },
    { key: 'investments', title: 'Investments', kinds: ['inv'] },
    { key: 'property', title: 'Property and other assets', kinds: ['other'] },
    { key: 'debts', title: 'Loans and borrowings', kinds: ['loan', 'borrow', 'liab'] },
    { key: 'cards', title: 'Credit cards', kinds: ['card'] },
    { key: 'review', title: 'Review your position', kinds: [] },
    { key: 'confirm', title: 'Confirm', kinds: [] }
  ];
  var STEP_BY_KEY = {};
  STEPS.forEach(function (s, i) { s.index = i; STEP_BY_KEY[s.key] = s; });

  var STEP_COPY = {
    cash: 'Cash you have on hand today. Add what you can see. Leave this step if you don’t hold any cash.',
    bank: 'One line for each bank account. Use the balance you can see today. Add as many accounts as you have.',
    deposits: 'Fixed deposits and recurring deposits. Their current value is what counts. An FD is a savings asset, not an expense.',
    gold: 'Gold and other precious metals. Enter the estimated market value today, not what you paid. Gold counts toward net worth but is not spending money.',
    investments: 'Mutual funds, shares, bonds, government schemes, PPF, EPF, NPS and other investments. Include EPF here only, not in another step.',
    property: 'Property, vehicles and anything else of value. Your own valuation is fine, and it can be marked as an estimate.',
    debts: 'What you owe to lenders and people you know. Enter what is still outstanding, not the original amount.',
    cards: 'Credit cards: the balance you owe today. The credit limit is recorded for information only. It is not money you have.',
    review: 'Here is your position from what you declared. Items in another currency need an exchange rate before they can be counted.',
    confirm: 'Confirming freezes this declaration. Later changes go into a new declaration, and this one stays as it was.'
  };

  var ADD_LABEL = { cash: 'Add cash', bank: 'Add a bank account', fd: 'Add a fixed deposit', rd: 'Add a recurring deposit', gold: 'Add gold or a precious metal', inv: 'Add an investment', other: 'Add a property or other asset', loan: 'Add a loan', card: 'Add a credit card', borrow: 'Add a borrowing', liab: 'Add another liability' };
  var OWN_TYPES = [['personal', 'Personally owned by me'], ['member', 'Owned by another member'], ['joint', 'Jointly owned'], ['household', 'Household-owned']];
  var PURITY = ['24K', '22K', '18K', 'Custom'];
  var GROUP_LABEL = { cash: 'Cash', bank: 'Bank accounts', deposits: 'Fixed and recurring deposits', gold: 'Gold and jewellery', investments: 'Investments', property: 'Property and other assets', loans: 'Loans', borrowings: 'Borrowings', otherLiab: 'Other liabilities', cards: 'Credit cards' };

  // Each kind: which side of the position it sits on, which group it totals into, the amount that counts, and its fields.
  var KIND = {
    cash: { label: 'Cash', side: 'asset', group: 'cash', value: 'amount', head: ['place'], step: 'cash', fields: [
      { key: 'place', label: 'Where is it kept?', type: 'select', options: ['Cash in hand', 'Cash kept at home', 'Other cash'], required: true },
      { key: 'amount', label: 'Amount', type: 'money', required: true }
    ] },
    bank: { label: 'Bank account', side: 'asset', group: 'bank', value: 'balance', head: ['bank', 'nickname'], step: 'bank', fields: [
      { key: 'bank', label: 'Bank name', type: 'text', required: true },
      { key: 'nickname', label: 'Account nickname', type: 'text' },
      { key: 'accountType', label: 'Account type', type: 'select', options: ['Savings', 'Current', 'Salary', 'Other'] },
      { key: 'balance', label: 'Current available balance', type: 'money', required: true }
    ] },
    fd: { label: 'Fixed deposit', side: 'asset', group: 'deposits', value: 'value', head: ['institution'], step: 'deposits', fields: [
      { key: 'institution', label: 'Bank or institution', type: 'text', required: true },
      { key: 'principal', label: 'Deposit amount', type: 'money' },
      { key: 'value', label: 'Current value', type: 'money', required: true },
      { key: 'rate', label: 'Interest rate (% a year)', type: 'percent' },
      { key: 'startDate', label: 'Start date', type: 'date' },
      { key: 'maturityDate', label: 'Maturity date', type: 'date' },
      { key: 'maturityAmount', label: 'Maturity amount, if known', type: 'money' }
    ] },
    rd: { label: 'Recurring deposit', side: 'asset', group: 'deposits', value: 'value', head: ['institution'], step: 'deposits', fields: [
      { key: 'institution', label: 'Bank or institution', type: 'text', required: true },
      { key: 'monthly', label: 'Monthly contribution', type: 'money' },
      { key: 'value', label: 'Current accumulated balance', type: 'money', required: true },
      { key: 'rate', label: 'Interest rate (% a year), if known', type: 'percent' },
      { key: 'maturityDate', label: 'Maturity date', type: 'date' }
    ] },
    gold: { label: 'Gold or precious metal', side: 'asset', group: 'gold', value: 'value', head: ['description'], step: 'gold', fields: [
      { key: 'description', label: 'Description', type: 'text', required: true },
      { key: 'metal', label: 'Metal', type: 'select', options: ['Gold', 'Silver', 'Platinum', 'Other precious metal'] },
      { key: 'form', label: 'Form', type: 'select', options: ['Jewellery', 'Coins', 'Bars', 'Other'] },
      { key: 'weight', label: 'Weight in grams', type: 'number' },
      { key: 'purity', label: 'Purity', type: 'select', options: PURITY },
      { key: 'customPurity', label: 'Custom purity (if chosen above)', type: 'text' },
      { key: 'value', label: 'Estimated current market value', type: 'money', required: true, hint: 'What it would sell for today. Not necessarily what you paid.' },
      { key: 'valuationDate', label: 'Valuation date', type: 'date' }
    ] },
    inv: { label: 'Investment', side: 'asset', group: 'investments', value: 'value', head: ['investmentType', 'institution'], step: 'investments', fields: [
      { key: 'investmentType', label: 'Type', type: 'select', options: ['Mutual fund', 'Shares', 'Bonds', 'Government savings scheme', 'PPF', 'EPF', 'NPS', 'Other investment'], required: true },
      { key: 'institution', label: 'Institution or platform', type: 'text' },
      { key: 'value', label: 'Current value', type: 'money', required: true },
      { key: 'contributed', label: 'Amount contributed or paid so far', type: 'money' }
    ] },
    other: { label: 'Property or other asset', side: 'asset', group: 'property', value: 'value', head: ['description'], step: 'property', fields: [
      { key: 'category', label: 'Type', type: 'select', options: ['Property', 'Vehicle', 'Other valuable'], required: true },
      { key: 'description', label: 'Description', type: 'text', required: true },
      { key: 'value', label: 'Your valuation', type: 'money', required: true },
      { key: 'valuationDate', label: 'Valuation date', type: 'date' }
    ] },
    loan: { label: 'Loan', side: 'liability', group: 'loans', value: 'outstanding', head: ['loanType', 'lender'], step: 'debts', fields: [
      { key: 'loanType', label: 'Loan type', type: 'select', options: ['Personal loan', 'Home loan', 'Vehicle loan'], required: true },
      { key: 'lender', label: 'Lender', type: 'text', required: true },
      { key: 'original', label: 'Original loan amount', type: 'money' },
      { key: 'outstanding', label: 'Outstanding principal', type: 'money', required: true, hint: 'What you still owe today. The original amount is recorded above for reference.' },
      { key: 'emi', label: 'EMI', type: 'money' },
      { key: 'rate', label: 'Interest rate (% a year)', type: 'percent' },
      { key: 'remainingMonths', label: 'Remaining tenure (months)', type: 'number' },
      { key: 'nextDate', label: 'Next payment date', type: 'date' },
      { key: 'assetRef', label: 'Property or vehicle it is for', type: 'assetRef' }
    ] },
    card: { label: 'Credit card', side: 'liability', group: 'cards', value: 'outstanding', head: ['bank', 'nickname'], step: 'cards', fields: [
      { key: 'bank', label: 'Bank', type: 'text', required: true },
      { key: 'nickname', label: 'Card nickname', type: 'text' },
      { key: 'outstanding', label: 'Total outstanding balance', type: 'money', required: true },
      { key: 'limit', label: 'Available credit limit (information only)', type: 'money' },
      { key: 'minDue', label: 'Minimum amount due', type: 'money' },
      { key: 'dueDate', label: 'Payment due date', type: 'date' }
    ] },
    borrow: { label: 'Borrowing', side: 'liability', group: 'borrowings', value: 'outstanding', head: ['borrowType', 'lender'], step: 'debts', fields: [
      { key: 'borrowType', label: 'Borrowed from', type: 'select', options: ['A friend', 'A family member', 'Someone else'], required: true },
      { key: 'lender', label: 'Their name or nickname', type: 'text', required: true },
      { key: 'outstanding', label: 'Amount still to repay', type: 'money', required: true },
      { key: 'repayment', label: 'Repayment details (optional)', type: 'text' },
      { key: 'nextDate', label: 'Next repayment date', type: 'date' }
    ] },
    liab: { label: 'Other liability', side: 'liability', group: 'otherLiab', value: 'outstanding', head: ['name'], step: 'debts', fields: [
      { key: 'name', label: 'What is it?', type: 'text', required: true },
      { key: 'outstanding', label: 'Amount outstanding', type: 'money', required: true }
    ] }
  };
  Y.DECL_KINDS = KIND;

  /* ---------- storage and migration ---------- */
  Y.DECL_STEPS = STEPS;
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    if (!d.declarations) d.declarations = [];
    return d;
  };
  function nowIso() { return new Date().toISOString(); }
  function decls() { return Y.state.data.declarations || (Y.state.data.declarations = []); }
  function confirmedList() { return decls().filter(function (d) { return d.status === 'confirmed'; }); }
  Y.declCurrent = function () {
    return confirmedList().sort(function (a, b) { return a.confirmedAt < b.confirmedAt ? 1 : a.confirmedAt > b.confirmedAt ? -1 : 0; })[0] || null;
  };
  Y.declOpening = function () {
    return confirmedList().sort(function (a, b) { return a.confirmedAt < b.confirmedAt ? -1 : a.confirmedAt > b.confirmedAt ? 1 : 0; })[0] || null;
  };
  Y.declDraft = function () { return decls().filter(function (d) { return d.status === 'draft'; })[0] || null; };
  Y.declHistory = function () { return confirmedList().sort(function (a, b) { return a.confirmedAt < b.confirmedAt ? 1 : -1; }); };

  // Starts a draft. An update copies the current confirmed declaration, so the earlier one is never edited.
  Y.declStart = function (mode) {
    var existing = Y.declDraft();
    if (existing) return { ok: true, draft: existing };
    if (!Y.householdOpen()) return { error: 'This household is closed, so a declaration can’t be started.' };
    var prev = Y.declCurrent(), today = Y.isoToday(), copy = mode !== 'fresh' && prev;
    var draft = { id: Y.uid('decl-'), status: 'draft', kind: copy ? 'update' : 'opening', supersedes: copy ? prev.id : null,
      declaredOn: today, effectiveOn: today, currency: Y.cur(), createdAt: nowIso(), updatedAt: nowIso(), confirmedAt: null, skipped: {}, items: {} };
    Object.keys(KIND).forEach(function (k) { draft.items[k] = copy ? (prev.items[k] || []).map(function (it) { return JSON.parse(JSON.stringify(it)); }) : []; });
    decls().push(draft);
    Y.persist();
    return { ok: true, draft: draft };
  };
  Y.declDiscard = function () {
    var d = Y.declDraft();
    if (!d) return { error: 'There is no draft to discard.' };
    Y.state.data.declarations = decls().filter(function (x) { return x !== d; });
    Y.persist();
    return { ok: true };
  };

  /* ---------- money and conversion ---------- */
  // Parses a money field. null = left empty, -1 = not a valid amount, otherwise minor units (zero is allowed).
  function parseMoney(text, code) {
    var t = String(text || '').trim();
    if (!t) return null;
    var v = Y.parseAmountIn(t, code);
    if (v !== null) return v;
    if (/^[0.,\s]+$/.test(t) && /\d/.test(t)) return 0;
    return -1;
  }
  function parsePercent(text) {
    var t = String(text || '').trim();
    if (!t) return null;
    var n = Number(t);
    return isFinite(n) && n >= 0 && n <= 100 ? n : -1;
  }
  function parseNumber(text) {
    var t = String(text || '').trim();
    if (!t) return null;
    var n = Number(t);
    return isFinite(n) && n >= 0 ? n : -1;
  }
  function toInput(minor, code) {
    if (minor === null || minor === undefined || minor === '') return '';
    var d = Y.digitsOf(code);
    return (minor / Math.pow(10, d)).toFixed(d);
  }

  // Converts a minor-unit amount into the declaration currency. Uses the rate entered for the item, else the app's
  // reference rate. Returns null when neither exists, so the item is reported rather than guessed.
  Y.declConvert = function (minor, currency, master, rate, dateISO) {
    if (currency === master) return { minor: minor, source: 'same currency' };
    var factor = null;
    if (rate) factor = { r: rate, source: 'entered rate' };
    else {
      var ref = Y.rate(currency, master, dateISO);
      if (ref === null || ref === undefined || !isFinite(ref)) return null;
      factor = { r: ref, source: 'reference rate' };
    }
    var scale = Math.pow(10, Y.digitsOf(master) - Y.digitsOf(currency));
    return { minor: Math.round(minor * factor.r * scale), source: factor.source };
  };
  // Splits an amount by ownership. Joint shares use largest-remainder rounding, so the parts always add back exactly.
  Y.declShares = function (own, minor) {
    if (!own || own.type === 'household') return [{ owner: 'household', minor: minor }];
    if (own.type === 'joint') {
      var parts = own.shares.map(function (s) { return Math.floor(minor * s.pct / 100); });
      var rem = minor - parts.reduce(function (a, b) { return a + b; }, 0);
      for (var i = 0; rem > 0; i = (i + 1) % parts.length, rem -= 1) parts[i] += 1;
      return own.shares.map(function (s, j) { return { owner: s.memberId, minor: parts[j] }; });
    }
    return [{ owner: own.memberId, minor: minor }];
  };
  function itemTitle(kind, it) {
    var spec = KIND[kind], bits = spec.head.map(function (k) { return it[k]; }).filter(Boolean);
    return bits.length ? bits.join(' · ') : spec.label;
  }

  /* ---------- calculations ---------- */
  // Totals for one declaration, in its own currency. Pure: depends only on the declaration.
  Y.declCompute = function (decl) {
    var master = decl.currency, date = decl.effectiveOn || decl.declaredOn;
    var res = { currency: master, assets: 0, liabilities: 0, netWorth: 0, availableCash: 0, bankBalances: 0, investments: 0,
      goldValue: 0, outstandingDebt: 0, groups: {}, owners: {}, items: {}, unresolved: [] };
    Object.keys(KIND).forEach(function (kind) {
      var spec = KIND[kind];
      (decl.items[kind] || []).forEach(function (it) {
        var conv = Y.declConvert(it[spec.value], it.currency, master, it.fx, date);
        if (!conv) { res.unresolved.push({ kind: kind, id: it.id, title: itemTitle(kind, it), step: spec.step }); return; }
        res.items[it.id] = conv.minor;
        var g = res.groups[spec.group] || (res.groups[spec.group] = { minor: 0, count: 0, side: spec.side });
        g.minor += conv.minor;
        g.count += 1;
        if (spec.side === 'asset') res.assets += conv.minor; else res.liabilities += conv.minor;
        Y.declShares(it.own, conv.minor).forEach(function (s) {
          var o = res.owners[s.owner] || (res.owners[s.owner] = { assets: 0, liabilities: 0, netWorth: 0 });
          if (spec.side === 'asset') o.assets += s.minor; else o.liabilities += s.minor;
          o.netWorth = o.assets - o.liabilities;
        });
      });
    });
    var grp = function (k) { return res.groups[k] ? res.groups[k].minor : 0; };
    res.netWorth = res.assets - res.liabilities;
    res.bankBalances = grp('bank');
    res.availableCash = grp('cash') + grp('bank');
    res.investments = grp('deposits') + grp('investments');
    res.goldValue = grp('gold');
    res.outstandingDebt = res.liabilities;
    return res;
  };

  /* ---------- validation and saving ---------- */
  Y.declSaveItem = function (decl, kind, values, id) {
    var spec = KIND[kind];
    if (!spec) return { error: 'That kind of item isn’t recognised.' };
    if (decl.status !== 'draft') return { error: 'This declaration is confirmed and can’t be changed. Start an update to change it.' };
    if (!Y.householdOpen()) return { error: 'This household is closed, so nothing can be changed.' };
    var missing = spec.fields.filter(function (f) {
      return f.required && (values[f.key] === null || values[f.key] === undefined || values[f.key] === '');
    })[0];
    if (missing) return { error: 'Add ' + missing.label.charAt(0).toLowerCase() + missing.label.slice(1) + '.', field: 'dc-' + missing.key };
    if (values.own.type === 'joint') {
      var shares = values.own.shares;
      if (shares.length < 2) return { error: 'A joint item needs at least two members.', field: 'dc-own-type' };
      var total = shares.reduce(function (a, s) { return a + Math.round(s.pct * 100); }, 0);
      if (total !== 10000) return { error: 'The members’ percentages must add up to 100%. They add up to ' + (total / 100) + '% now.', field: 'dc-own-type' };
    }
    if (values.own.type !== 'household' && !values.own.memberId && values.own.type !== 'joint') return { error: 'Choose who owns this.', field: 'dc-own-type' };
    if (values.startDate && values.maturityDate && values.maturityDate < values.startDate) return { error: 'The maturity date is before the start date.', field: 'dc-maturityDate' };
    var at = nowIso(), list = decl.items[kind];
    var row = Object.assign({}, values, { id: id || Y.uid(kind + '-'), updatedAt: at });
    if (id) {
      var idx = list.map(function (x) { return x.id; }).indexOf(id);
      if (idx < 0) return { error: 'That item isn’t in this declaration.' };
      row.createdAt = list[idx].createdAt || at;
      list[idx] = row;
    } else {
      row.createdAt = at;
      list.push(row);
    }
    decl.updatedAt = at;
    Y.persist();
    return { ok: true, id: row.id };
  };
  Y.declRemoveItem = function (decl, id) {
    if (decl.status !== 'draft') return { error: 'Confirmed declarations can’t be changed.' };
    Object.keys(KIND).forEach(function (k) { decl.items[k] = decl.items[k].filter(function (x) { return x.id !== id; }); });
    decl.updatedAt = nowIso();
    Y.persist();
    return { ok: true };
  };
  Y.declFindItem = function (decl, id) {
    var found = null;
    Object.keys(KIND).forEach(function (k) { (decl.items[k] || []).forEach(function (x) { if (x.id === id) found = { kind: k, item: x }; }); });
    return found;
  };
  Y.declConfirm = function (decl, effectiveOn) {
    if (decl.status !== 'draft') return { error: 'This declaration is already confirmed.' };
    if (!effectiveOn || effectiveOn > Y.isoToday()) return { error: 'Choose an effective date that is today or earlier.', field: 'dc-effective' };
    var calc = Y.declCompute(Object.assign({}, decl, { effectiveOn: effectiveOn }));
    if (calc.unresolved.length) return { error: calc.unresolved.length + ' item' + (calc.unresolved.length === 1 ? ' is' : 's are') + ' in another currency without a rate. Add an exchange rate to ' + (calc.unresolved.length === 1 ? 'it' : 'them') + ' before confirming.' };
    var at = nowIso();
    decl.effectiveOn = effectiveOn;
    decl.status = 'confirmed';
    decl.confirmedAt = at;
    decl.updatedAt = at;
    decl.summary = calc;
    Y.persist();
    return { ok: true, id: decl.id };
  };

  /* ---------- form reading ---------- */
  // Reads a submitted item form into plain values. Returns { values } or { error, field }.
  Y.declReadForm = function (form, kind, decl) {
    var spec = KIND[kind], values = {}, err = null;
    var curEl = form.querySelector('#dc-currency-value');
    var code = curEl ? curEl.value : '';
    if (!code) return { error: 'Choose a currency from the list.', field: 'dc-currency' };
    values.currency = code;
    // The exchange rate (dc-fx) is separate from any interest rate field (dc-rate).
    var fxText = form.querySelector('#dc-fx') ? form.querySelector('#dc-fx').value.trim() : '';
    values.fx = null;
    if (code !== decl.currency && fxText) {
      var r = Number(fxText);
      if (!isFinite(r) || r <= 0) return { error: 'Enter the exchange rate as a positive number, or leave it empty to use the reference rate.', field: 'dc-fx' };
      values.fx = r;
    }
    for (var i = 0; i < spec.fields.length && !err; i++) {
      var f = spec.fields[i], el = form.querySelector('#dc-' + f.key);
      var raw = el ? el.value : '';
      if (f.type === 'money') {
        var m = parseMoney(raw, code);
        if (m === -1) err = { error: 'Enter ' + f.label.charAt(0).toLowerCase() + f.label.slice(1) + ' as an amount in ' + code + ', for example 1500 or 1,500.50.', field: 'dc-' + f.key };
        else values[f.key] = m;
      } else if (f.type === 'percent') {
        var p = parsePercent(raw);
        if (p === -1) err = { error: 'Enter a percentage between 0 and 100.', field: 'dc-' + f.key };
        else values[f.key] = p;
      } else if (f.type === 'number') {
        var n = parseNumber(raw);
        if (n === -1) err = { error: 'Enter a number, or leave it empty.', field: 'dc-' + f.key };
        else values[f.key] = n;
      } else if (f.type === 'date') {
        if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) err = { error: 'Choose a date from the calendar.', field: 'dc-' + f.key };
        else values[f.key] = raw || null;
      } else {
        values[f.key] = String(raw || '').trim().slice(0, 120) || null;
      }
    }
    if (err) return err;
    if (values.purity === 'Custom' && !values.customPurity) return { error: 'Describe the custom purity.', field: 'dc-customPurity' };
    var assetRef = form.querySelector('#dc-assetRef');
    if (assetRef) values.assetRef = assetRef.value || null;
    var notes = form.querySelector('#dc-notes');
    values.notes = notes ? String(notes.value || '').trim().slice(0, 300) || null : null;
    values.estimated = !!(form.querySelector('#dc-estimated') && form.querySelector('#dc-estimated').checked);
    // Ownership
    var ownType = form.querySelector('#dc-own-type').value;
    if (ownType === 'personal') values.own = { type: 'personal', memberId: Y.me().id, shares: null };
    else if (ownType === 'member') values.own = { type: 'member', memberId: form.querySelector('#dc-own-member').value || null, shares: null };
    else if (ownType === 'household') values.own = { type: 'household', memberId: null, shares: null };
    else {
      var shares = [], boxes = form.querySelectorAll('input[data-own-in]');
      for (var j = 0; j < boxes.length; j++) {
        if (!boxes[j].checked) continue;
        var id = boxes[j].getAttribute('data-own-in');
        var pctEl = form.querySelector('input[data-own-pct="' + id + '"]');
        var pct = Number(pctEl ? pctEl.value : '');
        if (!isFinite(pct) || pct <= 0 || Math.round(pct * 100) !== pct * 100) return { error: 'Enter each joint owner’s percentage, up to two decimal places.', field: 'dc-own-type' };
        shares.push({ memberId: id, pct: pct });
      }
      values.own = { type: 'joint', memberId: null, shares: shares };
    }
    return { values: values };
  };

  /* ---------- rendering helpers ---------- */
  function ownLabel(own) {
    if (!own) return '';
    if (own.type === 'household') return 'Household-owned';
    if (own.type === 'joint') return 'Joint: ' + own.shares.map(function (s) { return Y.memberName(s.memberId) + ' ' + s.pct + '%'; }).join(', ');
    if (own.type === 'personal') return 'Personally owned by ' + Y.memberName(own.memberId);
    return 'Owned by ' + Y.memberName(own.memberId);
  }
  function ownerName(key) { return key === 'household' ? 'Household' : Y.memberName(key); }
  function tile(label, minor, code, sub, href) {
    var inner = '<span class="eyebrow">' + E(label) + '</span><span class="kpi-value">' + E(Y.moneyIn(minor, code)) + '</span>' + (sub ? '<span class="small muted">' + E(sub) + '</span>' : '');
    return href ? '<a class="kpi kpi-link" href="' + E(href) + '">' + inner + '</a>' : '<div class="kpi">' + inner + '</div>';
  }
  function stepDone(def, draft) {
    if (!def.kinds.length) return false;
    return !!draft.skipped[def.key] || def.kinds.some(function (k) { return (draft.items[k] || []).length > 0; });
  }
  function progressHtml(current, draft) {
    var items = STEPS.map(function (s) {
      var cls = s.key === current ? ' is-current' : draft && stepDone(s, draft) ? ' is-done' : '';
      var href = draft || s.key === 'welcome' ? '#/declare/' + s.key : '#/declare/welcome';
      return '<li class="decl-step' + cls + '"><a href="' + href + '"' + (s.key === current ? ' aria-current="step"' : '') + '><span class="decl-dot" aria-hidden="true"></span><span class="sr">' + E(s.title) + (cls.indexOf('done') >= 0 ? ', done' : '') + '</span></a></li>';
    }).join('');
    var step = STEP_BY_KEY[current];
    return '<nav class="decl-progress" aria-label="Declaration progress"><ol>' + items + '</ol>' +
      '<p class="small muted">Step ' + (step.index + 1) + ' of ' + STEPS.length + ' · ' + E(step.title) + '. Your progress is saved on this device.</p></nav>';
  }
  function moneyInputValue(item, decl, key) { return item ? toInput(item[key], item.currency) : ''; }

  function fieldHtml(f, item, decl) {
    var id = 'dc-' + f.key, v = item ? item[f.key] : null, hint = f.hint ? '<span class="hint">' + E(f.hint) + '</span>' : '';
    var lab = '<label for="' + id + '">' + E(f.label) + (f.required ? ' <span class="muted">(required)</span>' : '') + '</label>';
    var req = f.required ? ' required' : '';
    if (f.type === 'select') {
      return '<div class="field">' + lab + '<select class="input" id="' + id + '" name="' + f.key + '">' +
        '<option value="">Choose</option>' + f.options.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + E(o) + '</option>'; }).join('') + '</select>' + hint + '</div>';
    }
    if (f.type === 'assetRef') {
      var opts = '<option value="">None</option>' + Y.declAssetOptions(decl, v);
      return '<div class="field">' + lab + '<select class="input" id="' + id + '" name="' + f.key + '">' + opts + '</select>' + hint + '</div>';
    }
    if (f.type === 'money') {
      return '<div class="field">' + lab + '<input class="input" id="' + id + '" type="text" inputmode="decimal" autocomplete="off" value="' + E(item ? moneyInputValue(item, decl, f.key) : '') + '" placeholder="0.00"' + req + '>' + hint + '</div>';
    }
    if (f.type === 'percent') return '<div class="field">' + lab + '<input class="input" id="' + id + '" type="text" inputmode="decimal" value="' + E(v === null || v === undefined ? '' : v) + '" placeholder="e.g. 7.1">' + hint + '</div>';
    if (f.type === 'number') return '<div class="field">' + lab + '<input class="input" id="' + id + '" type="text" inputmode="decimal" value="' + E(v === null || v === undefined ? '' : v) + '">' + hint + '</div>';
    if (f.type === 'date') return '<div class="field">' + lab + '<input class="input" id="' + id + '" type="date" value="' + E(v || '') + '" max="' + E(Y.isoToday()) + '">' + hint + '</div>';
    return '<div class="field">' + lab + '<input class="input" id="' + id + '" type="text" maxlength="120" autocomplete="off" value="' + E(v || '') + '"' + req + '>' + hint + '</div>';
  }
  Y.declAssetOptions = function (decl, selected) {
    return decl.items.other.map(function (it) {
      return '<option value="' + E(it.id) + '"' + (it.id === selected ? ' selected' : '') + '>' + E(itemTitle('other', it)) + '</option>';
    }).join('');
  };
  function ownHtml(item) {
    var own = item ? item.own : null, type = own ? own.type : 'personal';
    var memberSel = (own && own.memberId) || Y.me().id;
    var mopts = Y.state.data.members.map(function (m) { return '<option value="' + E(m.id) + '"' + (m.id === memberSel ? ' selected' : '') + '>' + E(m.name) + '</option>'; }).join('');
    var typeOpts = OWN_TYPES.map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === type ? ' selected' : '') + '>' + E(t[1]) + '</option>'; }).join('');
    var joint = Y.state.data.members.map(function (m) {
      var s = own && own.type === 'joint' ? own.shares.filter(function (x) { return x.memberId === m.id; })[0] : null;
      return '<div class="decl-joint-row"><label class="decl-check"><input type="checkbox" data-own-in="' + E(m.id) + '"' + (s ? ' checked' : '') + '> ' + E(m.name) + '</label>' +
        '<input class="input input-small" type="text" inputmode="decimal" data-own-pct="' + E(m.id) + '" aria-label="Percentage owned by ' + E(m.name) + '" value="' + (s ? E(s.pct) : '') + '" placeholder="%"></div>';
    }).join('');
    return '<fieldset class="field fieldset decl-own" data-own="' + type + '"><legend>Who owns this?</legend>' +
      '<label class="sr" for="dc-own-type">Ownership</label><select class="input" id="dc-own-type" name="ownType" data-own-type>' + typeOpts + '</select>' +
      '<div class="field decl-own-member"><label for="dc-own-member">Member</label><select class="input" id="dc-own-member">' + mopts + '</select></div>' +
      '<div class="decl-own-joint"><p class="small muted">Tick the people who share this, and enter each share. Together they must make 100%. The total is counted once; each person’s share is shown separately.</p>' + joint + '</div>' +
      '<span class="hint">Household-owned items count once toward the household, without belonging to one person.</span></fieldset>';
  }
  // `lead` is markup placed at the top of the form (the kind switch and the kind it submits as).
  function itemFormHtml(kind, item, decl, step, lead) {
    var spec = KIND[kind];
    var fields = spec.fields.map(function (f) { return fieldHtml(f, item, decl); }).join('');
    var curVal = item ? item.currency : decl.currency;
    var fxVal = item && item.fx ? item.fx : '';
    return '<form id="form-decl-item" data-step="' + E(step) + '" data-id="' + E(item ? item.id : '') + '" novalidate>' +
      (lead || '') + '<input type="hidden" id="dc-kind" value="' + E(kind) + '">' +
      fields +
      Y.comboHtml('dc-currency', 'Currency', 'currency', curVal, 'Amounts are kept in this currency and converted only for totals.') +
      '<div class="field"><label for="dc-fx">Exchange rate to ' + E(decl.currency) + ' (only if this is another currency)</label><input class="input" id="dc-fx" type="text" inputmode="decimal" value="' + E(fxVal) + '" placeholder="Leave empty to use the reference rate"><span class="hint">How many ' + E(decl.currency) + ' one unit of this currency is worth on the valuation date.</span></div>' +
      '<div class="checkbox"><input id="dc-estimated" type="checkbox"' + (item && item.estimated ? ' checked' : '') + '><div><label for="dc-estimated">This value is an estimate</label></div></div>' +
      ownHtml(item) +
      '<div class="field"><label for="dc-notes">Notes (optional)</label><textarea class="input textarea" id="dc-notes" rows="2" maxlength="300">' + E(item && item.notes ? item.notes : '') + '</textarea></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap"><button class="btn btn-primary" type="submit">' + (item ? 'Save changes' : 'Add to my declaration') + '</button>' +
      (item ? '<a class="btn btn-secondary" href="#/declare/' + E(step) + '">Cancel</a>' : '') + '</div></form>';
  }

  /* ---------- screens ---------- */
  function welcomeHtml(draft, cur) {
    var copy = '<p>This is a guided picture of where you stand today: what you have, where it is held, what you owe, and your overall position.</p>' +
      '<ul class="stack small muted"><li>Declare only what you’re comfortable sharing. Skip anything you don’t have.</li><li>Estimates are fine. Mark them as estimates.</li><li>Nothing here creates income, expenses or transactions.</li></ul>';
    var actions;
    if (draft) {
      actions = '<a class="btn btn-primary" href="#/declare/cash">Continue my declaration</a> <button class="btn btn-secondary" type="button" data-action="decl-discard">Discard this draft</button>';
    } else if (cur) {
      actions = '<button class="btn btn-primary" type="button" data-action="decl-start" data-value="update">Update my declaration</button>' +
        '<p class="small muted mt10">Your earlier declaration is kept as it was. The update starts from it, so you only change what has moved.</p>';
    } else {
      actions = '<button class="btn btn-primary" type="button" data-action="decl-start" data-value="fresh">Start my declaration</button>';
    }
    return '<section class="card decl-welcome"><p class="eyebrow">Your financial declaration</p><h1 class="display">Let’s see where you stand</h1>' + copy + '<div class="row-wrap mt14">' + actions + '</div></section>';
  }
  function itemRowHtml(kind, it, decl, calc, step) {
    var spec = KIND[kind], master = calc.items[it.id];
    var own = ownLabel(it.own);
    var amount = Y.moneyIn(it[spec.value], it.currency);
    var sub = it.currency !== decl.currency && master !== undefined ? ' · about ' + Y.moneyIn(master, decl.currency) + ' in ' + decl.currency : '';
    var chips = (it.estimated ? Y.chip('Estimate', 'neutral') : '') + (master === undefined ? Y.chip('Needs a rate', 'warn') : '');
    var actions = decl.status === 'draft' ? '<a class="small" href="#/declare/' + E(step) + '?edit=' + E(it.id) + '">Edit</a> <button class="btn btn-secondary btn-small" type="button" data-action="decl-remove" data-id="' + E(it.id) + '">Remove</button>' : '';
    return '<li class="list-item static decl-row"><div class="list-main"><div class="list-title">' + E(itemTitle(kind, it)) + ' ' + chips + '</div>' +
      '<div class="list-sub">' + E(spec.label) + ' · ' + E(amount) + ' · ' + E(own) + E(sub) + '</div>' +
      (it.notes ? '<div class="list-sub">' + E(it.notes) + '</div>' : '') + '</div><div class="row-actions">' + actions + '</div></li>';
  }
  function stepHtml(def, draft, params) {
    var calc = Y.declCompute(draft), editId = params && params.edit ? params.edit : null, editing = editId ? Y.declFindItem(draft, editId) : null;
    var kinds = def.kinds, n = STEP_BY_KEY[def.key].index + 1;
    var lists = kinds.map(function (k) {
      return (draft.items[k] || []).map(function (it) { return itemRowHtml(k, it, draft, calc, def.key); }).join('');
    }).join('');
    var intro = '<div class="screen-head"><p class="eyebrow">Declaration · Step ' + n + ' of ' + STEPS.length + '</p><h1 class="display">' + E(def.title) + '</h1><p>' + E(STEP_COPY[def.key]) + '</p></div>';
    var formCard = '';
    if (draft.status === 'draft') {
      // Which kind the form adds: chosen by the ?kind= switch when a step holds several kinds; editing keeps the item's kind.
      var pick = editing ? editing.kind : params && kinds.indexOf(params.kind) >= 0 ? params.kind : kinds[0];
      var item = editing ? editing.item : null;
      var lead = '';
      if (kinds.length > 1 && !editing) {
        lead = '<div class="row-wrap decl-kinds" role="group" aria-label="What you are adding">' + kinds.map(function (k) {
          return '<a class="chip-btn' + (k === pick ? ' is-on' : '') + '" href="#/declare/' + E(def.key) + '?kind=' + E(k) + '"' + (k === pick ? ' aria-current="true"' : '') + '>' + E(KIND[k].label) + '</a>';
        }).join('') + '</div>';
      }
      var head = editing ? 'Edit this ' + KIND[pick].label.toLowerCase() : ADD_LABEL[pick];
      formCard = '<section class="card mt14" aria-labelledby="decl-form-title"><h2 class="h-card-title" id="decl-form-title">' + E(head) + '</h2>' +
        itemFormHtml(pick, item, draft, def.key, lead) + '</section>';
    }
    var list = lists ? '<ul class="list">' + lists + '</ul>' : Y.empty('Nothing declared here yet', 'Add anything you have, or skip this step.');
    var next = STEPS[def.index + 1] || STEP_BY_KEY.review;
    var footer = '<div class="row-wrap mt14"><a class="btn btn-primary" href="#/declare/' + E(next.key) + '">' + (lists ? 'Continue' : 'Continue') + '</a>' +
      (draft.status === 'draft' && !lists ? '<button class="btn btn-secondary" type="button" data-action="decl-skip" data-id="' + E(def.key) + '">Skip this for now</button>' : '') + '</div>' +
      '<p class="small muted mt10">Your progress is saved on this device. You can come back at any time and edit any step.</p>';
    return intro + '<section class="card">' + list + '</section>' + formCard + footer;
  }
  function reviewHtml(draft) {
    var c = Y.declCompute(draft), cur = draft.currency;
    var groups = Object.keys(GROUP_LABEL).filter(function (k) { return c.groups[k]; }).map(function (k) {
      var g = c.groups[k];
      return '<li class="split-row"><div class="split-label"><span>' + E(GROUP_LABEL[k]) + ' <span class="muted small">' + g.count + ' item' + (g.count === 1 ? '' : 's') + '</span></span><span>' + E(Y.moneyIn(g.minor, cur)) + '</span></div></li>';
    }).join('');
    var owners = Object.keys(c.owners).map(function (k) {
      var o = c.owners[k];
      return '<tr><th scope="row">' + E(ownerName(k)) + '</th><td>' + E(Y.moneyIn(o.assets, cur)) + '</td><td>' + E(Y.moneyIn(o.liabilities, cur)) + '</td><td>' + E(Y.moneyIn(o.netWorth, cur)) + '</td></tr>';
    }).join('');
    var unresolved = c.unresolved.length ? '<div class="notice is-warning mt10"><p class="small">' + c.unresolved.length + ' item' + (c.unresolved.length === 1 ? ' is' : 's are') + ' in another currency without an exchange rate, so ' + (c.unresolved.length === 1 ? 'it isn’t' : 'they aren’t') + ' counted yet: ' +
      c.unresolved.map(function (u) { return '<a href="#/declare/' + E(u.step) + '?edit=' + E(u.id) + '">' + E(u.title) + '</a>'; }).join(', ') + '.</p></div>' : '';
    return '<div class="screen-head"><p class="eyebrow">Declaration · Step ' + (STEP_BY_KEY.review.index + 1) + ' of ' + STEPS.length + '</p><h1 class="display">Review your position</h1><p>' + E(STEP_COPY.review) + '</p></div>' +
      '<section class="kpis">' + tile('Net worth', c.netWorth, cur, 'Assets minus what you owe') + tile('Total assets', c.assets, cur, '') + tile('Total liabilities', c.liabilities, cur, '') + tile('Available cash', c.availableCash, cur, 'Cash and bank balances') + '</section>' +
      unresolved +
      '<section class="card mt14"><h2 class="h-card-title">By category</h2><ul class="stack">' + (groups || '<li class="small muted">Nothing declared yet.</li>') + '</ul></section>' +
      '<section class="card mt14"><h2 class="h-card-title">By owner</h2><div class="table-wrap"><table class="table"><thead><tr><th scope="col">Owner</th><th scope="col">Assets</th><th scope="col">Liabilities</th><th scope="col">Net worth</th></tr></thead><tbody>' + (owners || '<tr><td colspan="4" class="muted">Nothing declared yet.</td></tr>') + '</tbody></table></div><p class="small muted mt10">Joint items appear once in the household total and are split here by each person’s share.</p></section>' +
      '<div class="row-wrap mt14">' + (c.unresolved.length ? '' : '<a class="btn btn-primary" href="#/declare/confirm">Continue to confirm</a>') + '<a class="btn btn-secondary" href="#/declare/cash">Edit earlier steps</a></div>';
  }
  function confirmHtml(draft) {
    return '<div class="screen-head"><p class="eyebrow">Declaration · Step ' + (STEP_BY_KEY.confirm.index + 1) + ' of ' + STEPS.length + '</p><h1 class="display">Confirm your declaration</h1><p>' + E(STEP_COPY.confirm) + '</p></div>' +
      '<section class="card"><form id="form-decl-confirm" novalidate>' +
      '<div class="field"><label for="dc-effective">Effective date</label><input class="input" id="dc-effective" type="date" value="' + E(draft.effectiveOn) + '" max="' + E(Y.isoToday()) + '"><span class="hint">The date these balances were true. Usually today.</span></div>' +
      '<p class="small muted">Declared on ' + E(Y.dateLabel(draft.declaredOn)) + ' in ' + E(draft.currency) + '.</p>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Confirm declaration</button><a class="btn btn-secondary" href="#/declare/review">Back to review</a></div></form></section>';
  }

  S.declare = function (step, params) {
    if (!Y.can('fin_household')) return Y.unavailable('Not available for your role', 'Only people who manage household finances can make a financial declaration.');
    var def = STEP_BY_KEY[step];
    if (!def) return Y.unavailable('Not found', 'That step doesn’t exist.');
    var draft = Y.declDraft(), cur = Y.declCurrent();
    if (def.key === 'welcome') return progressHtml('welcome', draft) + welcomeHtml(draft, cur);
    if (!draft) {
      return progressHtml(def.key, null) + Y.empty('No draft open', 'Start on the welcome step to declare your position.') +
        '<div class="row-wrap mt14"><a class="btn btn-primary" href="#/declare/welcome">Go to welcome</a></div>';
    }
    if (def.key === 'review') return progressHtml('review', draft) + reviewHtml(draft);
    if (def.key === 'confirm') return progressHtml('confirm', draft) + confirmHtml(draft);
    return progressHtml(def.key, draft) + stepHtml(def, draft, params || {});
  };

  /* ---------- net worth: the opening position, its history and drill-downs ---------- */
  S.netWorth = function (params) {
    if (!Y.can('fin_household')) return Y.unavailable('Not available for your role', 'Only people who manage household finances can see the financial position.');
    var cur = Y.declCurrent(), draft = Y.declDraft(), show = params && params.show ? params.show : null;
    var head = '<div class="screen-head"><p class="eyebrow"><a href="#/home">Home</a> / Financial position</p><h1 class="display">Your financial position</h1></div>';
    var action = draft ? '<a class="btn btn-primary" href="#/declare/welcome">Continue my declaration</a>' :
      (cur ? '<button class="btn btn-secondary" type="button" data-action="decl-start" data-value="update">Update my declaration</button>' : '<a class="btn btn-primary" href="#/declare">Start my declaration</a>');
    if (!cur) return head + Y.empty('No declaration yet', 'Declare your cash, accounts, investments, property and debts. Your net worth appears here once you confirm.') + '<div class="row-wrap mt14">' + action + '</div>';
    var s = cur.summary, c = cur.currency;
    var groups = Object.keys(GROUP_LABEL).filter(function (k) { return s.groups[k]; }).map(function (k) {
      var g = s.groups[k], items = [];
      Object.keys(KIND).forEach(function (kind) {
        if (KIND[kind].group !== k) return;
        (cur.items[kind] || []).forEach(function (it) {
          var mv = s.items[it.id];
          items.push('<li class="list-item static"><div class="list-main"><div class="list-title">' + E(itemTitle(kind, it)) + (it.estimated ? ' ' + Y.chip('Estimate', 'neutral') : '') + '</div><div class="list-sub">' + E(ownLabel(it.own)) +
            (it.currency !== c && mv !== undefined ? ' · ' + E(Y.moneyIn(it[KIND[kind].value], it.currency)) + ' in ' + E(it.currency) : '') + '</div></div><div class="list-value">' + E(Y.moneyIn(mv === undefined ? 0 : mv, c)) + '</div></li>');
        });
      });
      return '<section class="card mt14' + (show === k ? ' is-focus' : '') + '" id="grp-' + E(k) + '" aria-labelledby="grp-t-' + E(k) + '"><div class="row-wrap jc-between"><h2 class="h-card-title" id="grp-t-' + E(k) + '">' + E(GROUP_LABEL[k]) + '</h2>' +
        '<span class="small muted">' + E(Y.moneyIn(g.minor, c)) + '</span></div><ul class="list">' + items.join('') + '</ul></section>';
    }).join('');
    var owners = Object.keys(s.owners).map(function (k) {
      var o = s.owners[k];
      return '<tr><th scope="row">' + E(ownerName(k)) + '</th><td>' + E(Y.moneyIn(o.assets, c)) + '</td><td>' + E(Y.moneyIn(o.liabilities, c)) + '</td><td>' + E(Y.moneyIn(o.netWorth, c)) + '</td></tr>';
    }).join('');
    var history = Y.declHistory().map(function (d, i, all) {
      var label = d.id === Y.declOpening().id ? 'Opening position' : 'Update';
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(label) + ' · effective ' + E(Y.dateLabel(d.effectiveOn)) + '</div><div class="list-sub">Declared ' + E(Y.dateLabel(d.declaredOn)) + ' · ' + E(d.currency) + ' · net worth ' + E(Y.moneyIn(d.summary.netWorth, d.currency)) + '</div></div></li>';
    }).join('');
    return head +
      '<section class="card hero-balance"><p class="eyebrow">Net worth · effective ' + E(Y.dateLabel(cur.effectiveOn)) + '</p><div class="kpi-value">' + E(Y.moneyIn(s.netWorth, c)) + '</div>' +
      '<p class="small muted">Total assets minus total liabilities, in ' + E(c) + '. Gold and property count here, but they are not spending money.</p></section>' +
      '<section class="kpis mt14">' + tile('Total assets', s.assets, c, '', '#/net-worth') + tile('Total liabilities', s.liabilities, c, 'Outstanding debt', '#/net-worth?show=loans') +
      tile('Available cash', s.availableCash, c, 'Cash and bank balances', '#/net-worth?show=cash') + tile('Investments', s.investments, c, 'Deposits and investments', '#/net-worth?show=deposits') +
      tile('Gold value', s.goldValue, c, 'Estimated market value', '#/net-worth?show=gold') + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">By owner</h2><div class="table-wrap"><table class="table"><thead><tr><th scope="col">Owner</th><th scope="col">Assets</th><th scope="col">Liabilities</th><th scope="col">Net worth</th></tr></thead><tbody>' + owners + '</tbody></table></div>' +
      '<p class="small muted mt10">Joint items are counted once in the household total. Each person’s share is shown here.</p></section>' +
      groups +
      '<section class="card mt14"><h2 class="h-card-title">Declarations</h2><ul class="list">' + history + '</ul><p class="small muted mt10">Confirmed declarations never change. An update is a new declaration, and the earlier one stays as it was.</p></section>' +
      '<div class="row-wrap mt14">' + action + '</div>';
  };

  // The dashboard card: a prompt when there is no confirmed declaration, otherwise the summary with drill-downs.
  Y.declDashboardHtml = function () {
    if (!Y.can('fin_household')) return '';
    var cur = Y.declCurrent(), draft = Y.declDraft();
    if (!cur) {
      return '<section class="card decl-prompt"><div><p class="eyebrow">Your financial declaration</p><h2 class="h-card-title">Start with where you stand today</h2>' +
        '<p class="small muted">Declare your cash, accounts, investments, property and what you owe. Skip anything you don’t have. Your net worth is worked out from it.</p></div>' +
        '<a class="btn btn-primary" href="#/declare/' + (draft ? 'cash' : 'welcome') + '">' + (draft ? 'Continue declaration' : 'Start declaration') + '</a></section>';
    }
    var s = cur.summary, c = cur.currency;
    return '<section class="card decl-dash" aria-labelledby="decl-dash-title"><div class="row-wrap jc-between"><div><p class="eyebrow">Financial position · ' + E(Y.dateLabel(cur.effectiveOn)) + '</p><h2 class="h-card-title" id="decl-dash-title">Net worth ' + E(Y.moneyIn(s.netWorth, c)) + '</h2></div><a class="small" href="#/net-worth">Details</a></div>' +
      '<div class="kpis mt10">' + tile('Total assets', s.assets, c, '', '#/net-worth') + tile('Total liabilities', s.liabilities, c, '', '#/net-worth?show=loans') +
      tile('Available liquid funds', s.availableCash, c, 'Cash and bank', '#/net-worth?show=bank') + tile('Investments', s.investments, c, '', '#/net-worth?show=deposits') +
      tile('Debt', s.outstandingDebt, c, 'All you owe', '#/net-worth?show=loans') + '</div>' +
      (draft ? '<p class="small mt10"><a href="#/declare/welcome">You have an update in progress.</a></p>' : '') + '</section>';
  };

  /* ---------- form and action handlers (wired from app.js) ---------- */
  function goStep(step) {
    var target = '#/declare/' + step;
    if (location.hash === target) Y.route(); else Y.go(target);
  }
  Y.submitDeclItem = function (form, message, setError) {
    var draft = Y.declDraft();
    if (!draft) return message(form, 'error', 'There is no draft open. Start your declaration first.');
    var kindEl = form.querySelector('#dc-kind'), kind = kindEl ? kindEl.value : form.getAttribute('data-kind');
    var step = form.getAttribute('data-step'), id = form.getAttribute('data-id') || null;
    var read = Y.declReadForm(form, kind, draft);
    if (read.error) { if (read.field) setError(form, read.field, read.error); return message(form, 'error', read.error); }
    var res = Y.declSaveItem(draft, kind, read.values, id);
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash(id ? 'Changes saved on this device.' : 'Added to your declaration. It is saved on this device.');
    return goStep(step);
  };
  Y.submitDeclConfirm = function (form, message, setError) {
    var draft = Y.declDraft();
    if (!draft) return message(form, 'error', 'There is no draft to confirm.');
    var eff = form.querySelector('#dc-effective').value;
    var res = Y.declConfirm(draft, eff);
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Your declaration is confirmed. Your net worth is updated.');
    return Y.go('#/net-worth');
  };
  Y.declOwnChange = function (el) {
    var box = el.closest ? el.closest('.decl-own') : null;
    if (box) box.setAttribute('data-own', el.value);
  };
  Y.declAction = function (name, el) {
    if (name === 'decl-start') {
      var res = Y.declStart(el.getAttribute('data-value') === 'update' ? 'update' : 'fresh');
      if (res.error) { Y.flash(res.error); return Y.route(); }
      Y.flash(res.draft.kind === 'update' ? 'Update started from your confirmed declaration. The earlier one is unchanged.' : 'Your declaration is started. Nothing is saved until you add something.');
      return Y.go('#/declare/cash');
    }
    if (name === 'decl-discard') {
      if (!window.confirm('Discard this draft? Its entries will be removed. A confirmed declaration is not affected.')) return;
      Y.declDiscard();
      Y.flash('Draft discarded. Your confirmed declaration is unchanged.');
      return Y.go('#/declare/welcome');
    }
    if (name === 'decl-remove') {
      var draft = Y.declDraft();
      if (!draft) return Y.route();
      if (!window.confirm('Remove this item from your declaration?')) return;
      Y.declRemoveItem(draft, el.getAttribute('data-id'));
      Y.flash('Item removed from this draft.');
      return Y.route();
    }
    if (name === 'decl-skip') {
      var d = Y.declDraft();
      if (d) { d.skipped[el.getAttribute('data-id')] = true; d.updatedAt = nowIso(); Y.persist(); }
      var step = STEPS[STEP_BY_KEY[el.getAttribute('data-id')].index + 1] || STEP_BY_KEY.review;
      return Y.go('#/declare/' + step.key);
    }
    return null;
  };
})();
