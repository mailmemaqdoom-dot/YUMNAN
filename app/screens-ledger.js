/* YUMNAN screens: money ledger (accounts, transactions, transfers), account management, budgets and savings. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function rateLine(code, dateISO) {
    var r = Y.rate(code, Y.cur(), dateISO);
    return r === null ? 'No demonstration rate for ' + code + '.' : '1 ' + E(code) + ' = ' + r.toFixed(Math.min(6, Math.max(4, Y.digitsOf(Y.cur()) + 2))) + ' ' + E(Y.cur());
  }

  /* ---------- money ---------- */
  S.money = function () {
    var fin = Y.can('fin_household');
    var accounts = Y.state.data.accounts.map(function (a) {
      var bal = fin ? Y.amountBlock(Y.accountBalance(a.id), a.currency, Y.isoToday()) : '<span class="amount">Hidden</span>';
      return '<a class="list-item" href="#/account/' + E(a.id) + '"><div class="list-main"><div class="list-title">' + E(a.name) + '</div>' +
        '<div class="list-sub">' + E(a.type) + ' · ' + E(a.currency) + ' · ' + E(Y.currencyMeta(a.currency).name) + '</div></div><span class="amount-stack right">' + bal + '</span></a>';
    }).join('');
    var transfers = fin ? Y.state.data.transfers.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) {
      var cross = Y.isCrossCurrency(x);
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(x.note || 'Transfer') + (cross ? ' ' + Y.chip('Cross-currency', 'neutral') : '') + '</div>' +
        '<div class="list-sub">' + E(Y.dateLabel(x.date)) + ' · ' + E(Y.targetName(x.from)) + ' → ' + E(Y.targetName(x.to)) + '</div>' +
        '<div class="list-sub">Sent ' + E(Y.moneyIn(x.sentAmount, x.sentCur)) + ' · received ' + E(Y.moneyIn(x.recvAmount, x.recvCur)) + '</div></div></div>';
    }).join('') : '';
    var add = (Y.can('add_income') || Y.can('add_expense')) ? '<a class="btn btn-primary btn-small" href="#/money/new?type=' + (Y.can('add_expense') ? 'out' : 'in') + '">Add entry</a>' : '';
    var addAcc = Y.can('manage_accounts') ? '<a class="btn btn-secondary btn-small" href="#/accounts/new">New account</a>' : '';
    var note = Y.can('view_tx') ? '' : '<p class="small muted mt14">You see your own entries. The Owner decides whether you can see everyone’s.</p>';
    return '<div class="screen-head"><div class="row"><div><h1 class="display">Money</h1><p>Accounts in their own currencies, and what moved through them.</p></div></div>' +
      '<div class="row-wrap mt12">' + Y.masterChip() + add + addAcc + '</div></div>' +
      (fin ? '<section><h2 class="h-card-title">Accounts</h2><div class="list">' + accounts + '</div><p class="small muted mt8">Each balance is shown in its own currency. The figure on the right is the Master Currency equivalent.</p></section>'
           : '<p class="small muted">Account balances aren’t part of your view.</p>') +
      '<section class="mt18"><h2 class="h-card-title">Transactions</h2><div class="list">' + (Y.sortedTx(Y.visibleTx()).map(Y.txRow).join('') || Y.empty('No transactions yet', 'Add income or an expense to get started.')) + '</div>' + note + '</section>' +
      (transfers ? '<section class="mt18"><h2 class="h-card-title">Transfers</h2><div class="list">' + transfers + '</div><p class="small muted mt8">Transfers move money between accounts or into savings. They are not income or spending.</p></section>' : '');
  };

  S.moneyNew = function (params) {
    var type = params.type === 'in' || params.type === 'transfer' ? params.type : 'out';
    if ((type === 'in' && !Y.can('add_income')) || (type !== 'in' && !Y.can('add_expense'))) {
      return Y.unavailable('Not available for your role', 'Your role can’t record this kind of entry. The Owner can change this under Household permissions.');
    }
    var seg = [['in', 'Income'], ['out', 'Expense'], ['transfer', 'Move money']].map(function (s) {
      var on = s[0] === type;
      return '<a class="btn btn-small ' + (on ? 'btn-primary' : 'btn-secondary') + '" href="#/money/new?type=' + s[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + s[1] + '</a>';
    }).join('');
    var date = '<div class="field"><label for="new-date">Date</label><input class="input" id="new-date" name="date" type="date" value="' + E(Y.isoToday()) + '" required></div>';
    var note = '<div class="field"><label for="new-note">Note (optional)</label><input class="input" id="new-note" name="note" type="text" maxlength="120" autocomplete="off"></div>';
    var body, title;
    if (type === 'transfer') {
      title = 'Move money';
      var targets = '<optgroup label="Accounts">' + Y.accountOptions(Y.state.data.accounts[0].id) + '</optgroup><optgroup label="Savings goals (Master Currency)">' +
        Y.state.data.goals.map(function (g) { return '<option value="goal:' + E(g.id) + '">' + E(g.name) + ' · ' + E(Y.cur()) + '</option>'; }).join('') + '</optgroup>';
      body = '<div class="field"><label for="new-from">From</label><select class="input" id="new-from" name="from" required>' + Y.accountOptions(Y.state.data.accounts[0].id) + '</select></div>' +
        '<div class="field"><label for="new-to">To</label><select class="input" id="new-to" name="to" required>' + targets + '</select><span class="hint">Moving money into a goal sets it aside. It isn’t spending.</span></div>' +
        '<div class="field"><label for="new-amount">Amount sent</label><input class="input" id="new-amount" name="amount" type="text" inputmode="decimal" autocomplete="off" required placeholder="0.00"><span class="hint">In the currency of the account you send from.</span></div>' +
        '<div class="field"><label for="new-fee">Transfer fee (optional)</label><input class="input" id="new-fee" name="fee" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00"><span class="hint">Charged in the sending currency.</span></div>' +
        '<fieldset class="field fieldset"><legend>Exchange rate</legend>' +
          '<label class="radio"><input type="radio" name="ratemode" value="reference" checked> Use the reference rate for today</label>' +
          '<label class="radio"><input type="radio" name="ratemode" value="agent"> Enter the rate my bank or agent gave me</label>' +
          '<div class="field mt8"><label for="new-agentrate">Agent rate (received per unit sent)</label><input class="input" id="new-agentrate" name="agentrate" type="text" inputmode="decimal" autocomplete="off" placeholder="0.0000" disabled><span class="hint">Only used when you choose your agent’s rate.</span></div>' +
          '<div class="field"><label for="new-agent">Agent or bank name (optional)</label><input class="input" id="new-agent" name="agent" type="text" maxlength="60" autocomplete="off"></div>' +
        '</fieldset>' + date + note;
    } else {
      title = type === 'in' ? 'Add income' : 'Add expense';
      var cats = Y.state.data.categories.filter(function (c) { return c.kind === type; }).map(function (c) { return '<option value="' + E(c.id) + '">' + E(c.name) + '</option>'; }).join('');
      body = '<div class="field"><label for="new-account">Account</label><select class="input" id="new-account" name="account" required>' + Y.accountOptions(Y.state.data.accounts[0].id) + '</select><span class="hint">The entry is recorded in this account’s currency.</span></div>' +
        '<div class="field"><label for="new-category">Category</label><select class="input" id="new-category" name="category" required>' + cats + '</select></div>' +
        '<div class="field"><label for="new-amount">Amount</label><input class="input" id="new-amount" name="amount" type="text" inputmode="decimal" autocomplete="off" required placeholder="0.00"><span class="hint" id="new-amount-hint">Enter the amount in the account’s currency.</span></div>' + date + note;
    }
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / New entry</p><h1 class="display">' + title + '</h1></div>' +
      '<div class="sheet"><div class="segmented" role="group" aria-label="Entry type">' + seg + '</div>' +
      '<form id="form-entry" data-type="' + type + '" novalidate>' + body +
      '<div class="live-panel" id="live-panel" aria-live="polite"></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt12"><button class="btn btn-primary" type="submit">Save in demo</button><a class="btn btn-secondary" href="#/money">Cancel</a></div></form></div>' +
      '<p class="small muted note-center mt14">Demo entries show how recording works. Nothing is saved to a real account.</p>';
  };

  S.transaction = function (id) {
    var t = Y.find(Y.state.data.transactions, id);
    if (!t || Y.visibleTx().indexOf(t) < 0) return Y.unavailable('Not available', 'This entry isn’t in your view.');
    var canEdit = Y.canEditTx(t), showAmt = Y.can('fin_household') || t.memberId === Y.me().id;
    var master = Y.convert(t.amount, t.currency, Y.cur(), t.date);
    var rate = Y.rate(t.currency, Y.cur(), t.date);
    var cats = Y.state.data.categories.filter(function (c) { return c.kind === t.direction; }).map(function (c) {
      return '<option value="' + E(c.id) + '"' + (c.id === t.categoryId ? ' selected' : '') + '>' + E(c.name) + '</option>';
    }).join('');
    var edit = canEdit
      ? '<section class="card"><h2 class="h-card-title">Edit this entry</h2><form id="form-tx-edit" data-id="' + E(id) + '" novalidate>' +
        '<div class="field"><label for="tx-note">Note</label><input class="input" id="tx-note" name="note" type="text" maxlength="120" value="' + E(t.note || '') + '"></div>' +
        '<div class="field"><label for="tx-cat">Category</label><select class="input" id="tx-cat" name="category">' + cats + '</select><span class="hint">The amount and currency stay as originally recorded.</span></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Save changes in demo</button></form></section>'
      : '<p class="small muted mt14">You can’t edit this entry with your role.</p>';
    var confirm = Y.state.confirm === 'tx:' + id;
    var del = canEdit ? (confirm
      ? '<div class="row-wrap"><button class="btn btn-primary btn-small" type="button" data-action="confirm-delete" data-id="' + E(id) + '">Yes, delete in demo</button><button class="btn btn-secondary btn-small" type="button" data-action="cancel">Keep it</button></div>'
      : '<button class="btn btn-secondary btn-small" type="button" data-action="ask-delete" data-id="' + E(id) + '">Delete entry</button>') : '';
    var conv = t.currency === Y.cur()
      ? '<p class="small muted">Recorded in the Master Currency, so no conversion applies.</p>'
      : '<dl class="facts">' +
        '<dt>Original amount</dt><dd>' + E(Y.moneyIn(t.amount, t.currency)) + '</dd>' +
        '<dt>Converted to ' + E(Y.cur()) + '</dt><dd>' + (master === null ? 'No rate available' : E(Y.money(master))) + '</dd>' +
        '<dt>Rate applied</dt><dd>1 ' + E(t.currency) + ' = ' + (rate === null ? '—' : rate.toFixed(6)) + ' ' + E(Y.cur()) + '</dd>' +
        '<dt>Rate date</dt><dd>' + E(Y.dateLabel(t.date)) + ' (the transaction date)</dd>' +
        '<dt>Rate source</dt><dd>' + E(Y.RATE_PROVIDER) + '</dd>' +
        '<dt>Entry type</dt><dd>' + (t.rec && t.rec.manual ? 'Rate entered manually' : 'Automatic reference rate') + '</dd></dl>' +
        '<p class="small muted mt10">This conversion is fixed to the transaction date. Changing today’s rate or the Master Currency doesn’t rewrite it.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / Entry</p><h1 class="display">' + E(t.note || Y.categoryName(t.categoryId)) + '</h1></div>' +
      '<section class="card"><div class="grid-2"><div><div class="eyebrow">Amount</div>' + (showAmt ? Y.amountBlock(t.amount, t.currency, t.date, { prefix: t.direction === 'in' ? '+' : '−', cls: t.direction === 'in' ? 'is-in' : 'is-out' }) : '<span class="amount">Hidden</span>') + '</div>' +
      '<div><div class="eyebrow">Date</div><div>' + E(Y.dateLabel(t.date)) + '</div></div>' +
      '<div><div class="eyebrow">Category</div><div>' + E(Y.categoryName(t.categoryId)) + '</div></div>' +
      '<div><div class="eyebrow">Account</div><div>' + E(Y.accountName(t.accountId)) + ' · ' + E(t.currency) + '</div></div>' +
      '<div><div class="eyebrow">Recorded by</div><div>' + E(Y.memberName(t.memberId)) + '</div></div></div></section>' +
      (showAmt ? '<section class="card mt14"><h2 class="h-card-title">Currency detail</h2>' + conv + '</section>' : '') +
      '<section class="mt14">' + edit + '</section>' +
      (del ? '<section class="card mt14"><h2 class="h-card-title">Delete</h2><p class="small muted">Deleting removes it from the demo totals only.</p>' + del + '</section>' : '');
  };

  /* ---------- accounts ---------- */
  S.account = function (id) {
    var a = Y.find(Y.state.data.accounts, id);
    if (!a) return Y.unavailable('Not found', 'That account isn’t in the demo.');
    var meta = Y.currencyMeta(a.currency), fin = Y.can('fin_household');
    var rows = Y.sortedTx(Y.visibleTx().filter(function (t) { return t.accountId === id; })).map(Y.txRow).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / Account</p><h1 class="display">' + E(a.name) + '</h1><p>' + E(a.type) + ' · ' + E(meta.name) + '</p></div>' +
      (fin ? '<section class="card"><div class="grid-2"><div><div class="eyebrow">Original balance</div><div class="amount amt-lg">' + E(Y.moneyIn(Y.accountBalance(id), a.currency)) + '</div><p class="small muted">Held in ' + E(a.currency) + '</p></div>' +
        '<div><div class="eyebrow">Master Currency equivalent</div><div class="amount amt-lg">' + (a.currency === Y.cur() ? E(Y.money(Y.accountMaster(a))) : E(Y.money(Y.accountMaster(a)))) + '</div><p class="small muted">' + E(Y.cur()) + ', at today’s reference rate</p></div></div>' +
        (a.currency === Y.cur() ? '' : '<p class="small mt10">' + Y.chip('Rate used') + ' 1 ' + E(a.currency) + ' = ' + E((Y.rate(a.currency, Y.cur(), Y.isoToday()) || 0).toFixed(6)) + ' ' + E(Y.cur()) + ' · dated ' + E(Y.dateLabel(Y.isoToday())) + ' · ' + E(Y.RATE_PROVIDER) + '</p>') +
        '</section>' : '<p class="small muted">Balances aren’t part of your view.</p>') +
      '<section class="card mt14"><h2 class="h-card-title">Currency</h2><dl class="facts"><dt>Code</dt><dd>' + E(meta.code) + '</dd><dt>Name</dt><dd>' + E(meta.name) + '</dd><dt>Symbol</dt><dd>' + E(meta.symbol) + '</dd><dt>Decimal places</dt><dd>' + meta.digits + '</dd>' +
        '<dt>Used in</dt><dd>' + E(meta.countries.map(function (c) { return c.name; }).join(', ') || 'Not assigned to a country') + '</dd></dl></section>' +
      '<section class="mt14"><h2 class="h-card-title">Entries in this account</h2><div class="list">' + (rows || Y.empty('No entries yet', 'Entries for this account show here.')) + '</div></section>';
  };

  S.accountNew = function () {
    if (!Y.can('manage_accounts')) return Y.unavailable('Not available for your role', 'Only people who manage accounts can add one. The Owner can change this under Household permissions.');
    var types = ['Bank', 'Savings', 'Cash', 'Wallet', 'Other'].map(function (t) { return '<option>' + t + '</option>'; }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / New account</p><h1 class="display">New account</h1><p>Each account keeps its own currency. Balances are never added together without conversion.</p></div>' +
      '<div class="sheet"><form id="form-account-new" novalidate>' +
      '<div class="field"><label for="ac-name">Account name</label><input class="input" id="ac-name" name="name" type="text" maxlength="60" required placeholder="For example: USD savings"></div>' +
      '<div class="field"><label for="ac-type">Account type</label><select class="input" id="ac-type" name="type">' + types + '</select></div>' +
      Y.comboHtml('ac-currency', 'Currency', 'currency', 'KES', 'Search by code, name or symbol. Choose the currency the account holds.') +
      '<div class="field"><label for="ac-opening">Opening balance (in this currency)</label><input class="input" id="ac-opening" name="opening" type="text" inputmode="decimal" placeholder="0.00"></div>' +
      '<div class="live-panel" id="live-panel" aria-live="polite"></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap"><button class="btn btn-primary" type="submit">Create account in demo</button><a class="btn btn-secondary" href="#/money">Cancel</a></div></form></div>';
  };

  /* ---------- budgets (Master Currency) ---------- */
  function budgetStatus(pct) { return pct > 100 ? 'Over this month’s plan' : pct >= 80 ? 'Close to the limit' : 'On track'; }
  S.budgets = function () {
    var showAmt = Y.can('fin_household') || Y.can('manage_budgets');
    var sum = Y.budgetSummary();
    var rows = Y.state.data.budgets.map(function (b) {
      var s = Y.categorySpent(b.categoryId), pct = b.amount ? s * 100 / b.amount : 0;
      var detail = showAmt ? Y.money(Math.abs(b.amount - s)) + (s <= b.amount ? ' left' : ' over') : Math.round(pct) + '% used';
      return '<a class="list-item" href="#/budgets/' + E(b.id) + '"><div class="list-main"><div class="list-title">' + E(Y.categoryName(b.categoryId)) + '</div>' +
        Y.progress(pct, pct > 100 ? 'over' : '') + '<div class="list-sub">' + E(budgetStatus(pct)) + ' · ' + E(detail) + '</div></div></a>';
    }).join('');
    var top = showAmt ? '<div class="grid-2"><div><div class="eyebrow">Planned · ' + E(Y.cur()) + '</div><div class="amount h-card">' + E(Y.money(sum.budgeted)) + '</div></div><div><div class="eyebrow">Used so far · ' + E(Y.cur()) + '</div><div class="amount h-card">' + E(Y.money(sum.spent)) + '</div></div></div>' : '';
    return '<div class="screen-head"><p class="eyebrow">' + E(Y.monthName(Y.monthPrefix())) + '</p><h1 class="display">Budgets</h1><p>Plans are set in ' + E(Y.cur()) + '. Spending in other currencies is converted at its own date’s reference rate.</p></div>' +
      '<section class="card"><div class="rings">' + Y.ring(sum.pct, 'Budget used', sum.pct > 100 ? 'out' : 'olive') + '</div>' + top + '</section>' +
      '<div class="list mt14">' + rows + '</div>' +
      '<p class="small muted mt14">Budgets are for planning. Going over a plan is information, not a failure.</p>';
  };

  S.budget = function (id) {
    var b = Y.find(Y.state.data.budgets, id);
    if (!b) return Y.unavailable('Not found', 'That budget isn’t in the demo.');
    var s = Y.categorySpent(b.categoryId), pct = b.amount ? s * 100 / b.amount : 0;
    var rows = Y.sortedTx(Y.visibleTx().filter(function (t) { return t.categoryId === b.categoryId && t.direction === 'out'; })).map(Y.txRow).join('');
    var edit = Y.can('manage_budgets')
      ? '<section class="card"><h2 class="h-card-title">Change this plan</h2><form id="form-budget" data-id="' + E(id) + '" novalidate>' +
        '<div class="field"><label for="bud-amount">Monthly amount (' + E(Y.cur()) + ')</label><input class="input" id="bud-amount" name="amount" type="text" inputmode="decimal" value="' + E((b.amount / Math.pow(10, Y.digits())).toFixed(Y.digits())) + '" required></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Save in demo</button></form></section>'
      : '<p class="small muted mt14">Only people who manage budgets can change this plan.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/budgets">Budgets</a> / ' + E(Y.categoryName(b.categoryId)) + '</p><h1 class="display">' + E(Y.categoryName(b.categoryId)) + '</h1></div>' +
      '<section class="card">' + Y.progress(pct, pct > 100 ? 'over' : '') + '<p class="small muted mt10">' + E(budgetStatus(pct)) + '</p>' +
      (Y.can('fin_household') || Y.can('manage_budgets') ? '<p class="mt10">Spent ' + E(Y.money(s)) + ' of ' + E(Y.money(b.amount)) + ' (' + E(Y.cur()) + ')</p>' : '') + '</section>' +
      '<section class="mt14">' + edit + '</section>' +
      '<section class="mt14"><h2 class="h-card-title">Entries</h2><div class="list">' + (rows || Y.empty('Nothing here yet', 'Entries in this category show here.')) + '</div></section>';
  };

  /* ---------- savings (goals are held in the Master Currency) ---------- */
  S.savings = function () {
    var showAmt = Y.can('fin_household');
    var rows = Y.state.data.goals.map(function (g) {
      var p = Y.goalProgress(g.id), pct = g.target ? p * 100 / g.target : 0;
      var sub = showAmt ? Y.money(p) + (g.target ? ' of ' + Y.money(g.target) : '') : Math.round(pct) + '% reached';
      return '<a class="list-item" href="#/savings/' + E(g.id) + '"><div class="list-main"><div class="list-title">' + E(g.name) + '</div>' + Y.progress(pct) +
        '<div class="list-sub">' + E(sub) + (g.status === 'completed' ? ' · Reached' : '') + '</div></div></a>';
    }).join('');
    return '<div class="screen-head row"><div><h1 class="display">Savings</h1><p>Goals are held in ' + E(Y.cur()) + '. Money moved in from another currency is converted when it arrives.</p></div>' +
      (Y.can('manage_goals') ? '<a class="btn btn-primary btn-small" href="#/savings/new">New goal</a>' : '') + '</div>' +
      '<div class="list">' + (rows || Y.empty('No goals yet', 'Name something you are saving for.')) + '</div>' +
      '<p class="small muted mt14">Savings goals are allocations within household money. They aren’t separate bank accounts.</p>';
  };

  S.goal = function (id) {
    var g = Y.find(Y.state.data.goals, id);
    if (!g) return Y.unavailable('Not found', 'That goal isn’t in the demo.');
    var p = Y.goalProgress(g.id), pct = g.target ? p * 100 / g.target : 0;
    var history = Y.state.data.transfers.filter(function (x) { return (x.to.type === 'goal' && x.to.id === id) || (x.from.type === 'goal' && x.from.id === id); })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) {
        var into = x.to.type === 'goal' && x.to.id === id;
        var amt = into ? x.recvAmount : x.sentAmount;
        var sub = into ? 'From ' + Y.targetName(x.from) + (Y.isCrossCurrency(x) ? ' (' + x.sentCur + ' converted)' : '') : 'To ' + Y.targetName(x.to);
        return '<div class="list-item static"><div class="list-main"><div class="list-title">' + (into ? 'Added' : 'Withdrawn') + '</div><div class="list-sub">' + E(Y.dateLabel(x.date)) + ' · ' + E(sub) + '</div></div><span class="amount ' + (into ? 'is-in' : 'is-out') + '">' + (Y.can('fin_household') ? (into ? '+' : '−') + E(Y.money(amt)) : 'Hidden') + '</span></div>';
      }).join('');
    var life = '';
    if (Y.can('manage_goals')) {
      if (g.status === 'active' && g.target && p >= g.target) life += '<button class="btn btn-secondary btn-small" type="button" data-action="goal-complete" data-id="' + E(id) + '">Mark as reached</button> ';
      if (g.status === 'completed') life += '<button class="btn btn-secondary btn-small" type="button" data-action="goal-reopen" data-id="' + E(id) + '">Keep saving</button> ';
      if (g.status !== 'archived' && p === 0) life += '<button class="btn btn-secondary btn-small" type="button" data-action="goal-archive" data-id="' + E(id) + '">Archive goal</button>';
    }
    var move = Y.can('manage_goals')
      ? '<section class="card"><h2 class="h-card-title">Move money</h2><form id="form-goal-move" data-id="' + E(id) + '" novalidate>' +
        '<div class="field"><label for="gm-type">Direction</label><select class="input" id="gm-type" name="direction"><option value="add">Add to this goal</option><option value="withdraw">Take out of this goal</option></select></div>' +
        '<div class="field"><label for="gm-account">Account</label><select class="input" id="gm-account" name="account">' + Y.accountOptions(Y.state.data.accounts[0].id) + '</select><span class="hint">The goal is in ' + E(Y.cur()) + '. Amounts from other currencies are converted at the reference rate.</span></div>' +
        '<div class="field"><label for="gm-amount">Amount (' + E(Y.cur()) + ')</label><input class="input" id="gm-amount" name="amount" type="text" inputmode="decimal" placeholder="0.00"><span class="hint">Withdrawals can’t be more than what is saved.</span></div>' +
        '<div class="field"><label for="gm-date">Date</label><input class="input" id="gm-date" name="date" type="date" value="' + E(Y.isoToday()) + '" required></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit"' + (g.status === 'archived' ? ' disabled' : '') + '>Save in demo</button></form></section>'
      : '<p class="small muted mt14">Only people who manage savings goals can move money in and out.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / Goal</p><h1 class="display">' + E(g.name) + '</h1>' + (g.status === 'completed' ? '<p>' + Y.chip('Reached') + '</p>' : '') + '</div>' +
      '<section class="card">' + (Y.can('fin_household') ? '<div class="grid-2"><div><div class="eyebrow">Saved so far · ' + E(Y.cur()) + '</div><div class="amount h-card">' + E(Y.money(p)) + '</div></div><div><div class="eyebrow">Target</div><div class="amount h-card">' + (g.target ? E(Y.money(g.target)) : 'Open-ended') + '</div></div></div>' : '') +
        (g.target ? '<div class="mt14">' + Y.progress(pct) + '</div><p class="small muted mt10">' + Math.round(pct) + '% of the way there</p>' : '') + (life ? '<div class="row-wrap mt14">' + life + '</div>' : '') + '</section>' +
      '<section class="mt14">' + move + '</section>' +
      '<section class="mt14"><h2 class="h-card-title">History</h2><div class="list">' + (history || Y.empty('No moves yet', 'Money moved into this goal appears here.')) + '</div></section>';
  };

  S.goalNew = function () {
    return '<div class="screen-head"><p class="eyebrow"><a href="#/savings">Savings</a> / New goal</p><h1 class="display">New savings goal</h1><p>Give it a name. A target is optional. The goal is held in ' + E(Y.cur()) + '.</p></div>' +
      '<div class="sheet"><form id="form-goal-new" novalidate>' +
      '<div class="field"><label for="ng-name">Name</label><input class="input" id="ng-name" name="name" type="text" maxlength="80" required><span class="hint">For example: School supplies, Holiday, Emergency fund.</span></div>' +
      '<div class="field"><label for="ng-target">Target (' + E(Y.cur()) + ', optional)</label><input class="input" id="ng-target" name="target" type="text" inputmode="decimal" placeholder="0.00"></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap"><button class="btn btn-primary" type="submit">Create goal in demo</button><a class="btn btn-secondary" href="#/savings">Cancel</a></div></form></div>';
  };
})();
