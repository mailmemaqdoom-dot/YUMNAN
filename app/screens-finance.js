/* YUMNAN Money, Budgets and Savings (Phase 4). Shared model in finance.js. Demonstration data only. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function fmtDate(iso) { return Y.dateLabel(iso); }
  function ownerName(a) { return a.owner === 'household' || !a.owner ? 'Household' : Y.memberName(a.owner); }
  function statusChip(s) { return s === 'archived' ? Y.chip('Archived', 'neutral') : s === 'paused' ? Y.chip('Paused', 'neutral') : s === 'completed' ? Y.chip('Reached', 'ok') : ''; }
  function accountTypeOptions(sel) { return Y.ACCOUNT_TYPES.map(function (t) { return '<option' + (t === sel ? ' selected' : '') + '>' + E(t) + '</option>'; }).join(''); }
  function optionsList(list, sel, label) {
    return list.map(function (x) { return '<option value="' + E(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + E(label(x)) + '</option>'; }).join('');
  }

  /* ---------- transaction list with search, filters and sorting ---------- */
  function listFilters(p) {
    return { q: (p.q || '').trim().toLowerCase(), type: p.type || 'all', acc: p.acc || '', cat: p.cat || '', from: p.from || '', to: p.to || '', sort: p.sort || 'date-desc', archived: p.archived === '1' };
  }
  function filteredRows(f) {
    var rows = Y.visibleTx().filter(function (t) {
      if (f.type !== 'all' && f.type !== 'transfer' && t.kind !== f.type) return false;
      if (f.type === 'transfer') return false;
      if (f.acc && t.accountId !== f.acc) return false;
      if (f.cat && !Y.categoryCovers(t.categoryId, [f.cat])) return false;
      if (f.from && t.date < f.from) return false;
      if (f.to && t.date > f.to) return false;
      if (f.q) {
        var hay = [t.description, t.note, Y.categoryName(t.categoryId), Y.accountName(t.accountId), t.payment].join(' ').toLowerCase();
        if (hay.indexOf(f.q) < 0) return false;
      }
      return true;
    }).map(function (t) { return { kind: 'tx', t: t, date: t.date + ' ' + (t.time || '00:00'), v: Y.txMaster(t) }; });
    if (Y.can('fin_household') && (f.type === 'all' || f.type === 'transfer') && !f.cat && !f.acc) {
      Y.state.data.transfers.forEach(function (x) {
        if (f.from && x.date < f.from) return;
        if (f.to && x.date > f.to) return;
        if (f.q && (x.note || '').toLowerCase().indexOf(f.q) < 0) return;
        rows.push({ kind: 'transfer', x: x, date: x.date + ' 12:00', v: x.sentCur === Y.cur() ? x.sentAmount : Y.convert(x.sentAmount, x.sentCur, Y.cur(), x.date) || 0 });
      });
    }
    var sort = f.sort;
    rows.sort(function (a, b) {
      if (sort === 'date-asc') return a.date < b.date ? -1 : 1;
      if (sort === 'amount-desc') return b.v - a.v;
      if (sort === 'amount-asc') return a.v - b.v;
      return a.date < b.date ? 1 : -1;
    });
    return rows;
  }
  function transferRow(x) {
    return '<div class="list-item static"><span class="event-ico" aria-hidden="true">⇄</span><div class="list-main"><div class="list-title">' + E(x.note || 'Transfer') + ' ' + Y.chip('Not income or spending', 'neutral') + '</div>' +
      '<div class="list-sub">' + E(fmtDate(x.date)) + ' · ' + E(Y.targetName(x.from)) + ' → ' + E(Y.targetName(x.to)) + '</div>' +
      '<div class="list-sub">Sent ' + E(Y.moneyIn(x.sentAmount, x.sentCur)) + (x.recvCur !== x.sentCur ? ' · received ' + E(Y.moneyIn(x.recvAmount, x.recvCur)) : '') + '</div></div></div>';
  }
  S.money = function (params) {
    var f = listFilters(params || {}), fin = Y.can('fin_household');
    var rows = filteredRows(f);
    var r = Y.periodRange();
    var flows = Y.flows(Y.visibleTx(), r);
    var accOpts = optionsList(Y.state.data.accounts.filter(function (a) { return a.status !== 'archived' || f.archived || f.acc === a.id; }), f.acc, function (a) { return a.name + ' · ' + a.currency; });
    var catOpts = Y.categoryOptgroups(null, f.cat, true);
    var types = [['all', 'All'], ['income', 'Income'], ['expense', 'Expenses'], ['refund', 'Refunds'], ['adjustment', 'Adjustments'], ['transfer', 'Transfers']].map(function (t) {
      return '<a class="btn btn-small ' + (f.type === t[0] ? 'btn-primary' : 'btn-secondary') + '" href="#/money?' + qs(f, { type: t[0] }) + '"' + (f.type === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + '</a>';
    }).join('');
    var accounts = fin ? '<section class="account-strip" aria-label="Accounts">' + Y.state.data.accounts.filter(function (a) { return a.status !== 'archived'; }).map(function (a) {
      return '<a class="acct-chip" href="#/account/' + E(a.id) + '"><span class="acct-name">' + E(a.name) + '</span><span class="acct-bal">' + E(Y.moneyIn(Y.accountBalance(a.id), a.currency)) + '</span><span class="small muted">' + E(a.currency) + '</span></a>';
    }).join('') + '</section>' : '';
    var form = '<form id="form-filter" class="filter-form" novalidate><div class="field"><label for="fl-q">Search</label><input class="input" id="fl-q" name="q" type="search" value="' + E(params.q || '') + '" placeholder="Description, category, account"></div>' +
      '<div class="filter-grid"><div class="field"><label for="fl-acc">Account</label><select class="input" id="fl-acc" name="acc"><option value="">All accounts</option>' + accOpts + '</select></div>' +
      '<div class="field"><label for="fl-cat">Category</label><select class="input" id="fl-cat" name="cat"><option value="">All categories</option>' + catOpts + '</select></div>' +
      '<div class="field"><label for="fl-from">From</label><input class="input" id="fl-from" name="from" type="date" value="' + E(f.from) + '"></div>' +
      '<div class="field"><label for="fl-to">To</label><input class="input" id="fl-to" name="to" type="date" value="' + E(f.to) + '"></div>' +
      '<div class="field"><label for="fl-sort">Sort</label><select class="input" id="fl-sort" name="sort">' + [['date-desc', 'Newest first'], ['date-asc', 'Oldest first'], ['amount-desc', 'Largest first'], ['amount-asc', 'Smallest first']].map(function (s) { return '<option value="' + s[0] + '"' + (f.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="row-wrap"><button class="btn btn-primary btn-small" type="submit">Apply</button><a class="btn btn-secondary btn-small" href="#/money">Clear</a></div></form>';
    var list = rows.map(function (row) { return row.kind === 'tx' ? Y.txRow(row.t) : transferRow(row.x); }).join('');
    var summary = fin || Y.can('view_tx') ? '<p class="small muted">' + rows.length + ' result' + (rows.length === 1 ? '' : 's') + ' · in ' + E(Y.cur()) + ' for ' + E(r.label) + ': income ' + E(Y.money(flows.income)) + ', spending ' + E(Y.money(flows.expense)) + '</p>' : '';
    return '<div class="screen-head row"><div><h1 class="display">Money</h1><p>Accounts, entries and what moved between them.</p></div></div>' +
      '<div class="row-wrap">' + Y.masterChip() + (Y.can('add_income') || Y.can('add_expense') ? '<a class="btn btn-primary btn-small" href="#/money/new?type=out">Add entry</a>' : '') + '<a class="btn btn-secondary btn-small" href="#/categories">Categories</a>' +
      (Y.can('manage_accounts') ? '<a class="btn btn-secondary btn-small" href="#/accounts/new">New account</a>' : '') + '</div>' +
      accounts +
      '<details class="filters"' + (rows.length !== Y.visibleTx().length || f.q || f.acc || f.cat || f.from || f.to ? ' open' : '') + '><summary>Search and filters</summary>' + form + '</details>' +
      '<div class="chip-scroll mt14" role="navigation" aria-label="Transaction type">' + types + '</div>' + summary +
      '<div class="list mt10">' + (list || Y.empty(f.q || f.acc || f.cat || f.from || f.to || f.type !== 'all' ? 'No matches' : 'No transactions yet', f.q || f.acc || f.cat || f.from || f.to || f.type !== 'all' ? 'Try clearing a filter.' : Y.COPY.firstEntry)) + '</div>' +
      (fin ? '<p class="small muted mt10">Transfers between accounts and into savings are shown for reference. They are never counted as income or spending.</p>' : '');
  };
  function qs(f, over) {
    var o = Object.assign({ q: f.q, acc: f.acc, cat: f.cat, from: f.from, to: f.to, sort: f.sort, type: f.type }, over || {});
    return Object.keys(o).filter(function (k) { return o[k] && o[k] !== 'all' && o[k] !== 'date-desc'; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&');
  }

  /* ---------- entry form (income, expense, refund, adjustment, transfer) ---------- */
  S.moneyNew = function (params) {
    var type = ['in', 'out', 'refund', 'adjust', 'transfer'].indexOf(params.type) >= 0 ? params.type : 'out';
    if (type === 'in' && !Y.can('add_income')) return Y.unavailable('Not available for your role', 'Your role can’t record income. The Owner can change this under Household permissions.');
    if (type !== 'in' && !Y.can('add_expense')) return Y.unavailable('Not available for your role', 'Your role can’t record this kind of entry. The Owner can change this under Household permissions.');
    var tabs = [['in', 'Income'], ['out', 'Expense'], ['refund', 'Refund'], ['adjust', 'Adjustment'], ['transfer', 'Move money']].map(function (s) {
      var on = s[0] === type;
      return '<a class="btn btn-small ' + (on ? 'btn-primary' : 'btn-secondary') + '" href="#/money/new?type=' + s[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + s[1] + '</a>';
    }).join('');
    var accs = Y.activeAccounts();
    var date = '<div class="filter-grid"><div class="field"><label for="new-date">Date</label><input class="input" id="new-date" name="date" type="date" value="' + E(Y.isoToday()) + '" required></div>' +
      '<div class="field"><label for="new-time">Time</label><input class="input" id="new-time" name="time" type="time" value="' + E(new Date().toTimeString().slice(0, 5)) + '"></div></div>';
    var common = '<div class="field"><label for="new-desc">Description</label><input class="input" id="new-desc" name="description" type="text" maxlength="120" autocomplete="off" placeholder="For example: Weekly groceries"></div>' +
      '<div class="field"><label for="new-notes">Notes (optional)</label><textarea class="input textarea" id="new-notes" name="notes" rows="2" maxlength="300"></textarea></div>' +
      '<div class="checkbox"><input id="new-dup-ok" name="allowDuplicate" type="checkbox"><div><label for="new-dup-ok">This is a separate entry, not a duplicate</label><div class="small muted">Tick only if you really did spend the same amount again on the same day. YUMNAN asks when it notices a similar entry.</div></div></div>' +
      '<div class="checkbox"><input id="new-attach" name="attach" type="checkbox"><div><label for="new-attach">Attach a receipt</label><div class="small muted">Placeholder only. Nothing is uploaded in this demonstration.</div></div></div>';
    var body = '';
    if (type === 'transfer') {
      var goalOpts = Y.state.data.goals.filter(function (g) { return g.status !== 'archived'; }).map(function (g) { return '<option value="goal:' + E(g.id) + '">' + E(g.name) + ' · ' + E(g.currency) + '</option>'; }).join('');
      body = '<div class="field"><label for="new-from">From</label><select class="input" id="new-from" name="from" required>' + optionsList(accs, accs[0] && accs[0].id, function (a) { return a.name + ' · ' + a.currency; }) + '</select></div>' +
        '<div class="field"><label for="new-to">To</label><select class="input" id="new-to" name="to" required><optgroup label="Accounts">' + optionsList(accs, null, function (a) { return a.name + ' · ' + a.currency; }) + '</optgroup><optgroup label="Savings goals">' + goalOpts + '</optgroup></select><span class="hint">Money moved into a goal is set aside. It isn’t spending.</span></div>' +
        '<div class="field"><label for="new-amount">Amount sent</label><input class="input" id="new-amount" name="amount" type="text" inputmode="decimal" required placeholder="0.00"><span class="hint">In the sending account’s currency.</span></div>' +
        '<div class="field"><label for="new-fee">Fee (optional)</label><input class="input" id="new-fee" name="fee" type="text" inputmode="decimal" placeholder="0.00"></div>' +
        '<fieldset class="field fieldset"><legend>Exchange rate</legend><label class="radio"><input type="radio" name="ratemode" value="reference" checked> Use the reference rate for the date</label>' +
        '<label class="radio"><input type="radio" name="ratemode" value="agent"> Use the rate from my bank or agent</label>' +
        '<div class="field mt8"><label for="new-agentrate">Agent rate</label><input class="input" id="new-agentrate" name="agentrate" type="text" inputmode="decimal" placeholder="0.0000" disabled></div>' +
        '<div class="field"><label for="new-agent">Bank or agent (optional)</label><input class="input" id="new-agent" name="agent" type="text" maxlength="60"></div></fieldset>';
    } else {
      body ='<div class="field"><label for="new-account">Account</label><select class="input" id="new-account" name="account" required>' + optionsList(accs, accs[0] && accs[0].id, function (a) { return a.name + ' · ' + a.currency; }) + '</select><span class="hint">Recorded in this account’s currency.</span></div>' +
        (type === 'adjust' ? '<div class="field"><label for="new-direction">Adjustment</label><select class="input" id="new-direction" name="direction"><option value="in">Increase the balance</option><option value="out">Decrease the balance</option></select><span class="hint">For corrections, such as a cash count. Not income or spending.</span></div>' :
          Y.categoryPickerHtml(type === 'in' ? 'in' : 'out')) +
        '<div class="field"><label for="new-amount">Amount</label><input class="input" id="new-amount" name="amount" type="text" inputmode="decimal" required placeholder="0.00"><span class="hint">In the account’s currency.</span></div>' +
        (type === 'refund' ? '<div class="field"><label for="new-payment">Refund to</label><select class="input" id="new-payment" name="payment">' + Y.PAYMENT_METHODS.map(function (p) { return '<option>' + E(p) + '</option>'; }).join('') + '</select><span class="hint">Refunds reduce spending in the period they arrive. They are not income.</span></div>' :
          '<div class="field"><label for="new-payment">Payment method</label><select class="input" id="new-payment" name="payment">' + Y.PAYMENT_METHODS.map(function (p) { return '<option>' + E(p) + '</option>'; }).join('') + '</select></div>');
    }
    // Small payments should be as quick as large ones: merchant, member and recurring are optional and come after the amount.
    var extra = '';
    if (type === 'out' || type === 'in' || type === 'refund') {
      extra = '<div class="field"><label for="new-merchant">Merchant or shop (optional)</label><input class="input" id="new-merchant" name="merchant" type="text" maxlength="80" autocomplete="off" placeholder="For example: Ration shop, Salon"></div>' +
        (Y.can('fin_household') ? '<div class="field"><label for="new-member">Recorded for</label><select class="input" id="new-member" name="member">' +
          Y.activeMembers().map(function (m) { return '<option value="' + E(m.id) + '"' + (m.id === Y.me().id ? ' selected' : '') + '>' + E(m.name) + '</option>'; }).join('') + '</select></div>' : '') +
        '<div class="checkbox"><input id="new-recurring" name="recurring" type="checkbox"><div><label for="new-recurring">Recurring</label><div class="small muted">Repeats each month, such as a subscription or a regular bill.</div></div></div>';
    }
    var titles = { in: 'Add income', out: 'Add expense', refund: 'Record a refund', adjust: 'Make an adjustment', transfer: 'Move money' };
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / New entry</p><h1 class="display">' + titles[type] + '</h1></div>' +
      '<div class="chip-scroll" role="group" aria-label="Entry type">' + tabs + '</div>' +
      '<div class="sheet mt14"><form id="form-entry" data-type="' + type + '" novalidate>' + body + extra + date + common +
      '<div class="live-panel" id="live-panel" aria-live="polite"></div><div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt12"><button class="btn btn-primary" type="submit">Save in demo</button><a class="btn btn-secondary" href="#/money">Cancel</a></div></form></div>' +
      '<p class="small muted note-center mt14">Saved on this device for the demonstration. Nothing is saved to a real account.</p>';
  };

  /* ---------- transaction detail ---------- */
  S.transaction = function (id) {
    var t = Y.find(Y.state.data.transactions, id);
    if (!t || Y.visibleTx().indexOf(t) < 0) return Y.unavailable('Not available', 'This entry isn’t in your view.');
    var canEdit = Y.canEditTx(t), showAmt = Y.can('fin_household') || t.memberId === Y.me().id;
    var master = Y.convert(t.amount, t.currency, Y.cur(), t.date), rate = Y.rate(t.currency, Y.cur(), t.date);
    var cats = Y.state.data.categories.map(function (c) { return '<option value="' + E(c.id) + '"' + (c.id === t.categoryId ? ' selected' : '') + '>' + E(c.name) + '</option>'; }).join('');
    var edit = canEdit ? '<section class="card"><h2 class="h-card-title">Edit details</h2><p class="small muted">The amount and account stay as recorded. Use an adjustment to correct a balance.</p><form id="form-tx-edit" data-id="' + E(id) + '" novalidate>' +
      '<div class="field"><label for="tx-desc">Description</label><input class="input" id="tx-desc" name="description" type="text" maxlength="120" value="' + E(t.description || t.note || '') + '"></div>' +
      '<div class="field"><label for="tx-cat">Category</label><select class="input" id="tx-cat" name="category">' + cats + '</select></div>' +
      '<div class="field"><label for="tx-pay">Payment method</label><select class="input" id="tx-pay" name="payment">' + Y.PAYMENT_METHODS.map(function (p) { return '<option' + (p === t.payment ? ' selected' : '') + '>' + E(p) + '</option>'; }).join('') + '</select></div>' +
      '<div class="filter-grid"><div class="field"><label for="tx-date">Date</label><input class="input" id="tx-date" name="date" type="date" value="' + E(t.date) + '" max="' + E(Y.isoToday()) + '"></div><div class="field"><label for="tx-time">Time</label><input class="input" id="tx-time" name="time" type="time" value="' + E(t.time || '12:00') + '"></div></div>' +
      '<div class="field"><label for="tx-notes">Notes</label><textarea class="input textarea" id="tx-notes" name="notes" rows="2" maxlength="300">' + E(t.notes || '') + '</textarea></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Save changes</button></form></section>' : '<p class="small muted mt14">You can’t edit this entry with your role.</p>';
    var del = canEdit ? (Y.state.confirm === 'tx:' + id
      ? '<div class="row-wrap"><button class="btn btn-primary btn-small" type="button" data-action="confirm-delete" data-id="' + E(id) + '">Yes, delete</button><button class="btn btn-secondary btn-small" type="button" data-action="cancel">Keep it</button></div>'
      : '<button class="btn btn-secondary btn-small" type="button" data-action="ask-delete" data-id="' + E(id) + '">Delete entry</button>') : '';
    var conv = t.currency === Y.cur() ? '<p class="small muted">Recorded in the Master Currency, so no conversion applies.</p>' :
      '<dl class="facts"><dt>Original amount</dt><dd>' + E(Y.moneyIn(t.amount, t.currency)) + '</dd><dt>Converted to ' + E(Y.cur()) + '</dt><dd>' + (master === null ? 'No rate available' : E(Y.money(master))) + '</dd>' +
      '<dt>Rate applied</dt><dd>1 ' + E(t.currency) + ' = ' + (rate === null ? '—' : rate.toFixed(6)) + ' ' + E(Y.cur()) + '</dd><dt>Rate date</dt><dd>' + E(fmtDate(t.date)) + '</dd>' +
      '<dt>Rate source</dt><dd>' + E(Y.RATE_PROVIDER) + '</dd></dl><p class="small muted mt10">Fixed to the transaction date. Today’s rate never rewrites this.</p>';
    var sign = t.direction === 'in' ? '+' : '−';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / ' + E(Y.kindLabel[t.kind] || 'Entry') + '</p><h1 class="display">' + E(t.description || t.note || Y.categoryName(t.categoryId)) + '</h1></div>' +
      '<section class="card"><div class="grid-2"><div><div class="eyebrow">Amount</div>' + (showAmt ? Y.amountBlock(t.amount, t.currency, t.date, { prefix: sign, cls: t.direction === 'in' ? 'is-in' : 'is-out' }) : '<span class="amount">Hidden</span>') + '</div>' +
      '<div><div class="eyebrow">When</div><div>' + E(fmtDate(t.date)) + ' · ' + E(t.time || '') + '</div></div>' +
      '<div><div class="eyebrow">Category</div><div>' + E(Y.categoryName(t.categoryId)) + '</div></div>' +
      '<div><div class="eyebrow">Account</div><div><a href="#/account/' + E(t.accountId) + '">' + E(Y.accountName(t.accountId)) + '</a> · ' + E(t.currency) + '</div></div>' +
      '<div><div class="eyebrow">Payment</div><div>' + E(t.payment || '—') + '</div></div>' +
      '<div><div class="eyebrow">Recorded by</div><div>' + E(Y.memberName(t.memberId)) + '</div></div></div>' +
      (t.kind === 'refund' || t.kind === 'adjustment' ? '<p class="small muted mt10">' + (t.kind === 'refund' ? 'A refund reduces spending for the period it arrives in. It isn’t income.' : 'An adjustment corrects a balance. It isn’t income or spending.') + '</p>' : '') + '</section>' +
      (showAmt ? '<section class="card mt14"><h2 class="h-card-title">Currency detail</h2>' + conv + '</section>' : '') +
      '<section class="mt14">' + edit + '</section>' + (del ? '<section class="card mt14"><h2 class="h-card-title">Delete</h2><p class="small muted">Removes this entry from the demonstration totals.</p>' + del + '</section>' : '');
  };

  /* ---------- accounts ---------- */
  S.account = function (id) {
    var a = Y.find(Y.state.data.accounts, id);
    if (!a) return Y.unavailable('Not found', 'That account isn’t in the demo.');
    var fin = Y.can('fin_household') || Y.can('bal_own') && (a.owner === Y.me().id);
    var meta = Y.currencyMeta(a.currency);
    var rows = Y.sortedTx(Y.visibleTx().filter(function (t) { return t.accountId === id; })).slice(0, 12).map(Y.txRow).join('');
    var actions = Y.can('manage_accounts') ? '<div class="row-wrap mt14"><a class="btn btn-secondary btn-small" href="#/account/' + E(id) + '/edit">Edit account</a>' +
      (a.status === 'archived' ? '<button class="btn btn-secondary btn-small" type="button" data-action="account-restore" data-id="' + E(id) + '">Restore</button>' : '<button class="btn btn-secondary btn-small" type="button" data-action="account-archive" data-id="' + E(id) + '">Archive</button>') + '</div>' : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / Account</p><h1 class="display">' + E(a.name) + '</h1><p>' + E(a.type) + ' · ' + E(meta.name) + ' · ' + E(ownerName(a)) + ' ' + statusChip(a.status) + '</p></div>' +
      (fin ? '<section class="card"><div class="grid-2"><div><div class="eyebrow">Current balance · ' + E(a.currency) + '</div><div class="amount amt-lg">' + E(Y.moneyIn(Y.accountBalance(id), a.currency)) + '</div></div>' +
        (a.currency === Y.cur() ? '' : '<div><div class="eyebrow">In ' + E(Y.cur()) + ' today</div><div class="amount amt-lg">' + E(Y.money(Y.accountMaster(a))) + '</div><p class="small muted">Rate ' + E((Y.rate(a.currency, Y.cur()) || 0).toFixed(4)) + ', dated ' + E(fmtDate(Y.isoToday())) + '</p></div>') +
        '</div><dl class="facts mt14"><dt>Opening balance</dt><dd>' + E(Y.moneyIn(a.opening, a.currency)) + '</dd><dt>Owner</dt><dd>' + E(ownerName(a)) + '</dd><dt>Status</dt><dd>' + E(a.status) + '</dd></dl>' +
        (a.notes ? '<p class="small mt10">' + E(a.notes) + '</p>' : '') + '</section>' : Y.notice('Balances for this account aren’t part of your view.')) +
      actions + '<section class="mt18"><h2 class="h-card-title">Recent entries</h2><div class="list">' + (rows || Y.empty('No entries yet', 'Entries in this account show here.')) + '</div></section>';
  };
  S.accountForm = function (id) {
    if (!Y.can('manage_accounts')) return Y.unavailable('Not available for your role', 'Only people who manage accounts can change them.');
    var a = id ? Y.find(Y.state.data.accounts, id) : null;
    if (id && !a) return Y.unavailable('Not found', 'That account isn’t in the demo.');
    var hasEntries = a && Y.state.data.transactions.some(function (t) { return t.accountId === a.id; });
    var owners = '<option value="household"' + (!a || a.owner === 'household' ? ' selected' : '') + '>Household</option>' + Y.state.data.members.filter(function (m) { return m.role !== 'Viewer'; }).map(function (m) { return '<option value="' + E(m.id) + '"' + (a && a.owner === m.id ? ' selected' : '') + '>' + E(m.name) + '</option>'; }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / ' + (a ? 'Edit account' : 'New account') + '</p><h1 class="display">' + (a ? E(a.name) : 'New account') + '</h1><p>Each account keeps its own currency. Balances are only converted for household totals.</p></div>' +
      '<div class="sheet"><form id="form-account" data-id="' + E(id || '') + '" novalidate>' +
      '<div class="field"><label for="ac-name">Account name</label><input class="input" id="ac-name" name="name" type="text" maxlength="60" value="' + E(a ? a.name : '') + '" required></div>' +
      '<div class="field"><label for="ac-type">Account type</label><select class="input" id="ac-type" name="type">' + accountTypeOptions(a ? a.type : 'Bank') + '</select></div>' +
      (hasEntries ? '<p class="small muted">Currency is fixed once an account has entries, so earlier conversions stay accurate.</p>' : Y.comboHtml('ac-currency', 'Currency', 'currency', a ? a.currency : Y.cur(), 'Search by code, name or symbol.')) +
      '<div class="field"><label for="ac-opening">Opening balance (' + E(a ? a.currency : 'in this currency') + ')</label><input class="input" id="ac-opening" name="opening" type="text" inputmode="decimal" value="' + E(a ? (a.opening / Math.pow(10, Y.digitsOf(a.currency))).toFixed(Y.digitsOf(a.currency)) : '') + '" placeholder="0.00"></div>' +
      '<div class="field"><label for="ac-owner">Owner</label><select class="input" id="ac-owner" name="owner">' + owners + '</select><span class="hint">Who this account belongs to. Balances follow the owner’s permissions.</span></div>' +
      '<div class="field"><label for="ac-notes">Notes (optional)</label><textarea class="input textarea" id="ac-notes" name="notes" rows="2" maxlength="300">' + E(a ? a.notes : '') + '</textarea></div>' +
      '<div class="live-panel" id="live-panel" aria-live="polite"></div><div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap"><button class="btn btn-primary" type="submit">' + (a ? 'Save changes' : 'Create account in demo') + '</button><a class="btn btn-secondary" href="' + (a ? '#/account/' + E(a.id) : '#/money') + '">Cancel</a></div></form></div>';
  };

  /* ---------- budgets ---------- */
  S.budgets = function (params) {
    var tab = params.status || 'active', fin = Y.can('fin_household') || Y.can('manage_budgets');
    var list = Y.state.data.budgets.filter(function (b) { return b.status === tab; });
    var tabs = [['active', 'Active'], ['paused', 'Paused'], ['archived', 'Archived']].map(function (t) {
      return '<a class="btn btn-small ' + (tab === t[0] ? 'btn-primary' : 'btn-secondary') + '" href="#/budgets?status=' + t[0] + '">' + t[1] + '</a>';
    }).join('');
    var sum = Y.budgetSummary();
    var rows = list.map(function (b) {
      var s = Y.categorySpent(b.categoryId, null, b.memberId), pct = Y.budgetAllowance(b) ? s * 100 / Y.budgetAllowance(b) : 0, h = Y.budgetHealth(pct);
      return '<a class="list-item" href="#/budgets/' + E(b.id) + '"><div class="list-main"><div class="list-title">' + E(Y.categoryName(b.categoryId)) + (b.memberId ? ' · ' + E(Y.memberName(b.memberId)) : '') + '</div>' +
        Y.progress(pct, h.key === 'over' ? 'over' : '') + '<div class="list-sub">' + E(h.label) + ' · ' + (fin ? E(Y.money(Math.max(0, b.amount - s))) + ' left' : Math.round(pct) + '% used') + (b.recurring ? ' · repeats monthly' : ' · this month only') + '</div></div></a>';
    }).join('');
    var compare = fin && tab === 'active' && list.length ? Y.card('Plan against spending', list.map(function (b) {
      var s = Y.categorySpent(b.categoryId, null, b.memberId), pct = Y.budgetAllowance(b) ? s * 100 / Y.budgetAllowance(b) : 0;
      return '<div class="compare-row"><span class="compare-name">' + E(Y.categoryName(b.categoryId)) + '</span><span class="compare-bars"><span class="bar-plan" aria-hidden="true"></span><span class="bar-spent" data-pct="' + Math.min(100, Math.round(pct)) + '" aria-hidden="true"></span></span><span class="small muted">' + Math.round(pct) + '%</span></div>';
    }).join('') + '<p class="small muted mt10">Grey is the plan. Coloured is what has been used so far this month.</p>') : '';
    return '<div class="screen-head row"><div><h1 class="display">Budgets</h1><p>Plans in ' + E(Y.cur()) + '. Going over a plan is information, not a failure.</p></div>' + (Y.can('manage_budgets') ? '<a class="btn btn-primary btn-small" href="#/budgets/new">New budget</a>' : '') + '</div>' +
      '<section class="card"><div class="grid-2">' + Y.ring(sum.pct, 'Plans used', sum.pct > 100 ? 'out' : 'olive') + '<div class="budget-totals">' +
      (fin ? '<div><span class="eyebrow">Planned</span><div class="amount h-card">' + E(Y.money(sum.budgeted)) + '</div></div><div><span class="eyebrow">Still available</span><div class="amount h-card">' + E(Y.money(sum.available)) + '</div></div>' : '<p class="small muted">Amounts aren’t part of your view.</p>') +
      '</div></div></section><div class="chip-scroll mt14">' + tabs + '</div>' +
      '<div class="list mt10">' + (rows || Y.empty(tab === 'active' ? 'No active plans' : 'Nothing here', tab === 'active' ? Y.COPY.noBudgets : 'Plans you pause or archive appear here.')) + '</div>' + (compare ? '<div class="mt14">' + compare + '</div>' : '');
  };
  S.budget = function (id) {
    var b = Y.find(Y.state.data.budgets, id);
    if (!b) return Y.unavailable('Not found', 'That budget isn’t in the demo.');
    var fin = Y.can('fin_household') || Y.can('manage_budgets');
    var s = Y.categorySpent(b.categoryId, null, b.memberId), pct = Y.budgetAllowance(b) ? s * 100 / Y.budgetAllowance(b) : 0, h = Y.budgetHealth(pct);
    var rows = Y.sortedTx(Y.visibleTx().filter(function (t) { return t.categoryId === b.categoryId && t.kind === 'expense' && (!b.memberId || t.memberId === b.memberId); })).slice(0, 10).map(Y.txRow).join('');
    var acts = Y.can('manage_budgets') ? '<div class="row-wrap mt14">' + (b.status === 'active' ? '<button class="btn btn-secondary btn-small" type="button" data-action="budget-pause" data-id="' + E(id) + '">Pause</button>' : b.status === 'paused' ? '<button class="btn btn-secondary btn-small" type="button" data-action="budget-resume" data-id="' + E(id) + '">Resume</button>' : '') +
      (b.status !== 'archived' ? '<button class="btn btn-secondary btn-small" type="button" data-action="budget-archive" data-id="' + E(id) + '">Archive</button>' : '<button class="btn btn-secondary btn-small" type="button" data-action="budget-restore" data-id="' + E(id) + '">Restore</button>') + '<a class="btn btn-secondary btn-small" href="#/budgets/' + E(id) + '/edit">Edit</a></div>' : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/budgets">Budgets</a> / ' + (b.status === 'active' ? 'Active' : b.status) + '</p><h1 class="display">' + E(Y.categoryName(b.categoryId)) + '</h1><p>' + E(h.note) + '</p></div>' +
      '<section class="card"><div class="grid-2">' + Y.ring(pct, 'Plan used', pct > 100 ? 'out' : 'olive') + '<div>' +
      (fin ? '<div class="eyebrow">Left this month</div><div class="amount h-card">' + E(Y.money(Math.max(0, b.amount - s))) + '</div><p class="small muted">of ' + E(Y.money(b.amount)) + ' planned</p>' : '<p class="small muted">' + Math.round(pct) + '% used this month</p>') +
      (b.memberId ? '<p class="small mt8">Assigned to ' + E(Y.memberName(b.memberId)) + '</p>' : '') + '<p class="small mt8">' + (b.recurring ? 'Repeats every month.' : 'Applies to this month only.') + '</p></div></div>' + acts + '</section>' +
      '<section class="mt14"><h2 class="h-card-title">Spending in this plan</h2><div class="list">' + (rows || Y.empty('Nothing spent yet', 'Entries in this category show here.')) + '</div></section>';
  };
  S.budgetForm = function (id) {
    if (!Y.can('manage_budgets')) return Y.unavailable('Not available for your role', 'Only people who manage budgets can create or change them.');
    var b = id ? Y.find(Y.state.data.budgets, id) : null;
    if (id && !b) return Y.unavailable('Not found', 'That budget isn’t in the demo.');
    var used = Y.state.data.budgets.map(function (x) { return x.categoryId; });
    var cats = Y.categoryOptgroups('out', b ? b.categoryId : null, false);
    var members = '<option value="">Whole household</option>' + Y.state.data.members.map(function (m) { return '<option value="' + E(m.id) + '"' + (b && b.memberId === m.id ? ' selected' : '') + '>' + E(m.name) + '</option>'; }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/budgets">Budgets</a> / ' + (b ? 'Edit' : 'New') + '</p><h1 class="display">' + (b ? E(Y.categoryName(b.categoryId)) : 'New monthly plan') + '</h1><p>Amounts are in ' + E(Y.cur()) + '.</p></div>' +
      '<div class="sheet"><form id="form-budget" data-id="' + E(id || '') + '" novalidate>' +
      '<div class="field"><label for="bd-cat">Category</label><select class="input" id="bd-cat" name="category"' + (b ? ' disabled' : '') + '>' + cats + '</select></div>' +
      '<div class="field"><label for="bd-amount">Monthly amount (' + E(Y.cur()) + ')</label><input class="input" id="bd-amount" name="amount" type="text" inputmode="decimal" required value="' + E(b ? (b.amount / Math.pow(10, Y.digits())).toFixed(Y.digits()) : '') + '" placeholder="0.00"></div>' +
      '<div class="checkbox"><input id="bd-rollover" name="rollover" type="checkbox"' + (b && b.rollover ? ' checked' : '') + '><div><label for="bd-rollover">Carry unused money into next month</label><div class="small muted">Off by default. Unused money from a finished month adds to the next. Overspending is never carried, and it is not income.</div></div></div>' +
      '<div class="field"><label for="bd-member">Assign to</label><select class="input" id="bd-member" name="member">' + members + '</select><span class="hint">Track one person’s spending in this plan, or the whole household.</span></div>' +
      '<div class="checkbox"><input id="bd-recur" name="recurring" type="checkbox"' + (!b || b.recurring ? ' checked' : '') + '><div><label for="bd-recur">Repeat every month</label><div class="small muted">Turn off for a one-off plan for this month.</div></div></div>' +
      '<div id="form-message" aria-live="polite"></div><div class="row-wrap mt12"><button class="btn btn-primary" type="submit">' + (b ? 'Save changes' : 'Create plan') + '</button><a class="btn btn-secondary" href="#/budgets">Cancel</a></div></form></div>';
  };

  /* ---------- savings ---------- */
  function goalEstimate(g, remainingMaster) {
    var pace = Y.goalPace(g);
    if (!pace || remainingMaster <= 0) return null;
    var months = Math.ceil(remainingMaster / pace);
    if (months > 240) return 'More than 20 years at your recent pace';
    var d = new Date(Date.UTC(+Y.monthPrefix().slice(0, 4), +Y.monthPrefix().slice(5, 7) - 1 + months, 1));
    return 'About ' + months + ' month' + (months === 1 ? '' : 's') + ' at your recent pace (around ' + d.toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }) + ')';
  }
  function goalCard(g) {
    var master = Y.goalTargetMaster(g), saved = Y.goalProgress(g.id), pct = master ? saved * 100 / master : 0;
    var rem = Math.max(0, master - saved);
    return '<a class="goal-card' + (g.status === 'completed' ? ' is-done' : '') + '" href="#/savings/' + E(g.id) + '"><span class="goal-icon" aria-hidden="true">' + Y.goalIcon(g.icon) + '</span>' +
      '<span class="goal-main"><span class="goal-name">' + E(g.name) + ' ' + statusChip(g.status) + '</span>' +
      Y.progress(pct) + '<span class="small muted">' + Math.round(pct) + '% · ' + E(Y.money(rem)) + ' to go</span></span></a>';
  }
  S.savings = function () {
    var sum = Y.savingsSummary();
    var fin = Y.can('fin_household');
    var groups = [['Active', 'active'], ['Paused', 'paused'], ['Reached', 'completed']].map(function (g) {
      var items = Y.state.data.goals.filter(function (x) { return x.status === g[1]; });
      if (!items.length) return '';
      return '<section class="mt18"><h2 class="h-card-title">' + g[0] + '</h2><div class="goal-grid">' + items.map(goalCard).join('') + '</div></section>';
    }).join('');
    return '<div class="screen-head row"><div><h1 class="display">Savings</h1><p>Goals in their own currencies, shown in ' + E(Y.cur()) + ' for the household.</p></div>' +
      (Y.can('manage_goals') ? '<a class="btn btn-primary btn-small" href="#/savings/new">New goal</a>' : '') + '</div>' +
      '<section class="card savings-hero"><div class="grid-2">' + Y.ring(sum.pct, 'Savings progress', 'clay') +
      '<div class="savings-facts">' + (fin ? '<div><span class="eyebrow">Total saved</span><div class="amount h-card">' + E(Y.money(sum.saved)) + '</div></div>' : '<p class="small muted">Totals aren’t part of your view.</p>') +
      '<div class="row-wrap"><span class="chip chip-neutral">' + sum.active + ' active</span><span class="chip chip-ok">' + sum.completed + ' reached</span></div></div></div></section>' +
      (groups || Y.empty('No goals yet', 'Name something you are saving for. Emergency funds, holidays and homes all start here.')) +
      '<p class="small muted mt18">Savings are allocations within household money. They aren’t separate accounts, and progress is never compared with anyone else.</p>';
  };
  S.goal = function (id) {
    var g = Y.find(Y.state.data.goals, id);
    if (!g) return Y.unavailable('Not found', 'That goal isn’t in the demo.');
    var fin = Y.can('fin_household');
    var inGoal = Y.goalProgressIn(id), target = g.target || 0, pct = target ? inGoal * 100 / target : 0;
    var remMaster = Math.max(0, Y.goalTargetMaster(g) - Y.goalProgress(id));
    var hist = Y.state.data.transfers.filter(function (x) { return (x.to.type === 'goal' && x.to.id === id) || (x.from.type === 'goal' && x.from.id === id); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) {
      var into = x.to.type === 'goal' && x.to.id === id;
      var amt = into ? x.recvAmount : x.sentAmount, cur = into ? x.recvCur : x.sentCur;
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + (into ? 'Contribution' : 'Withdrawal') + '</div><div class="list-sub">' + E(fmtDate(x.date)) + ' · ' + E(into ? Y.targetName(x.from) : Y.targetName(x.to)) + '</div></div><span class="amount ' + (into ? 'is-in' : 'is-out') + '">' + (fin ? (into ? '+' : '−') + E(Y.moneyIn(amt, cur)) : 'Hidden') + '</span></div>';
    }).join('');
    var life = Y.can('manage_goals') ? '<div class="row-wrap mt14">' +
      (g.status === 'active' ? '<button class="btn btn-secondary btn-small" type="button" data-action="goal-pause" data-id="' + E(id) + '">Pause</button>' : g.status === 'paused' ? '<button class="btn btn-secondary btn-small" type="button" data-action="goal-resume" data-id="' + E(id) + '">Resume</button>' : '') +
      (g.status !== 'completed' && g.status !== 'archived' && pct >= 100 ? '<button class="btn btn-primary btn-small" type="button" data-action="goal-complete" data-id="' + E(id) + '">Mark as reached</button>' : '') +
      (g.status === 'completed' ? '<button class="btn btn-secondary btn-small" type="button" data-action="goal-reopen" data-id="' + E(id) + '">Keep saving</button>' : '') +
      (g.status !== 'archived' ? '<button class="btn btn-secondary btn-small" type="button" data-action="goal-archive" data-id="' + E(id) + '">Archive</button>' : '<button class="btn btn-secondary btn-small" type="button" data-action="goal-restore" data-id="' + E(id) + '">Restore</button>') +
      '<a class="btn btn-secondary btn-small" href="#/savings/' + E(id) + '/edit">Edit</a></div>' : '';
    var est = g.status === 'active' && remMaster > 0 ? goalEstimate(g, remMaster) : null;
    var move = Y.can('manage_goals') && g.status !== 'archived' ? '<section class="card mt14"><h2 class="h-card-title">Add or take out</h2><form id="form-goal-move" data-id="' + E(id) + '" novalidate>' +
      '<div class="field"><label for="gm-dir">Direction</label><select class="input" id="gm-dir" name="direction"><option value="add">Add to this goal</option><option value="withdraw">Take out of this goal</option></select></div>' +
      '<div class="field"><label for="gm-acc">Account</label><select class="input" id="gm-acc" name="account">' + Y.activeAccounts().map(function (a) { return '<option value="' + E(a.id) + '">' + E(a.name) + ' · ' + E(a.currency) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="gm-amount">Amount (' + E(g.currency) + ')</label><input class="input" id="gm-amount" name="amount" type="text" inputmode="decimal" placeholder="0.00"><span class="hint">In the goal’s currency. Money from another currency is converted at its date’s reference rate.</span></div>' +
      '<div class="field"><label for="gm-date">Date</label><input class="input" id="gm-date" name="date" type="date" value="' + E(Y.isoToday()) + '" max="' + E(Y.isoToday()) + '"></div>' +
      '<div class="live-panel" id="live-panel" aria-live="polite"></div><div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Save in demo</button></form></section>' : '';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / Goal</p><h1 class="display"><span aria-hidden="true">' + Y.goalIcon(g.icon) + '</span> ' + E(g.name) + '</h1>' + (g.description ? '<p>' + E(g.description) + '</p>' : '') + '<p>' + statusChip(g.status) + '</p></div>' +
      '<section class="card goal-detail"><div class="grid-2">' + Y.ring(pct, 'Goal progress', 'clay') + '<div>' +
      (fin ? '<div class="eyebrow">Saved · ' + E(g.currency) + '</div><div class="amount h-card">' + E(Y.moneyIn(inGoal, g.currency)) + '</div>' + (target ? '<p class="small muted">of ' + E(Y.moneyIn(target, g.currency)) + '</p>' : '') : '<p class="small muted">' + Math.round(pct) + '% reached</p>') +
      (g.targetDate ? '<p class="small mt8">Target date: ' + E(fmtDate(g.targetDate)) + '</p>' : '') + (est ? '<p class="small mt8">' + E(est) + '</p>' : '') + '</div></div>' + life + '</section>' +
      move + '<section class="mt14"><h2 class="h-card-title">Progress history</h2><div class="list">' + (hist || Y.empty('No moves yet', 'Contributions and withdrawals appear here.')) + '</div></section>';
  };
  S.goalForm = function (id) {
    if (!Y.can('manage_goals')) return Y.unavailable('Not available for your role', 'Only people who manage savings goals can create or change them.');
    var g = id ? Y.find(Y.state.data.goals, id) : null;
    if (id && !g) return Y.unavailable('Not found', 'That goal isn’t in the demo.');
    var icons = Y.GOAL_ICONS.map(function (i) { return '<option value="' + i[0] + '"' + (g && g.icon === i[0] ? ' selected' : '') + '>' + i[1] + ' ' + E(i[2]) + '</option>'; }).join('');
    var cur = g ? g.currency : Y.cur();
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / ' + (g ? 'Edit' : 'New goal') + '</p><h1 class="display">' + (g ? E(g.name) : 'New savings goal') + '</h1></div>' +
      '<div class="sheet"><form id="form-goal" data-id="' + E(id || '') + '" novalidate>' +
      '<div class="field"><label for="gf-name">Name</label><input class="input" id="gf-name" name="name" type="text" maxlength="60" required value="' + E(g ? g.name : '') + '" placeholder="For example: Family Holiday"></div>' +
      '<div class="field"><label for="gf-desc">Description (optional)</label><textarea class="input textarea" id="gf-desc" name="description" rows="2" maxlength="200">' + E(g ? g.description : '') + '</textarea></div>' +
      '<div class="field"><label for="gf-icon">Icon</label><select class="input" id="gf-icon" name="icon">' + icons + '</select></div>' +
      (g && Y.state.data.transfers.some(function (x) { return x.to.id === id || x.from.id === id; }) ? '<p class="small muted">The currency is fixed once money has moved into this goal.</p>' : Y.comboHtml('gf-currency', 'Currency', 'currency', cur, 'The currency this goal is kept in.')) +
      '<div class="field"><label for="gf-target">Target (' + E(cur) + ', optional)</label><input class="input" id="gf-target" name="target" type="text" inputmode="decimal" value="' + E(g && g.target ? (g.target / Math.pow(10, Y.digitsOf(g.currency))).toFixed(Y.digitsOf(g.currency)) : '') + '" placeholder="0.00"></div>' +
      '<div class="field"><label for="gf-date">Target date (optional)</label><input class="input" id="gf-date" name="targetDate" type="date" value="' + E(g && g.targetDate ? g.targetDate : '') + '"></div>' +
      '<div id="form-message" aria-live="polite"></div><div class="row-wrap mt12"><button class="btn btn-primary" type="submit">' + (g ? 'Save changes' : 'Create goal') + '</button><a class="btn btn-secondary" href="' + (g ? '#/savings/' + E(id) : '#/savings') + '">Cancel</a></div></form></div>';
  };
})();
