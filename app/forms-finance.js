/* YUMNAN Phase 4 forms: entries, transfers, accounts, budgets, goals, contributions and filters.
   Validation only. Changes are kept on this device for the demonstration and never sent anywhere. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  var KIND = { in: 'income', out: 'expense', refund: 'refund', adjust: 'adjustment' };

  // Income, expenses, refunds and adjustments. Amounts are entered in the account's currency.
  Y.submitEntry = function (form, type, message, setError) {
    if (!Y.householdOpen()) return message(form, 'error', 'This household is closed. Its records can be viewed, but nothing new can be added.');
    var d = Y.state.data, date = form.date.value, bad = false;
    var time = form.time && form.time.value ? form.time.value : '12:00';
    var desc = form.description.value.trim().slice(0, 120), notes = (form.notes.value || '').trim().slice(0, 300);
    if (!date || date > Y.isoToday()) { setError(form, 'new-date', 'Choose today or an earlier date.'); bad = true; }

    if (type === 'transfer') {
      var from = Y.find(d.accounts, form.from.value);
      var toGoal = form.to.value.indexOf('goal:') === 0;
      var toId = toGoal ? form.to.value.slice(5) : form.to.value;
      var to = toGoal ? Y.find(d.goals, toId) : Y.find(d.accounts, toId);
      if (!from || from.status === 'archived') { setError(form, 'new-from', 'Choose an active account to send from.'); bad = true; }
      if (!to || (!toGoal && to.status === 'archived') || (toGoal && to.status !== 'active' && to.status !== 'completed')) { setError(form, 'new-to', 'Choose an account, or a goal that is active.'); bad = true; }
      if (!toGoal && from && toId === from.id) { setError(form, 'new-to', 'Choose a different place to move money to.'); bad = true; }
      var sent = from ? Y.parseAmountIn(form.amount.value, from.currency) : null;
      if (sent === null) { setError(form, 'new-amount', 'Enter an amount greater than zero, in ' + (from ? from.currency : 'the sending currency') + '.'); bad = true; }
      var fee = 0;
      if (form.fee.value.trim()) { fee = from ? Y.parseAmountIn(form.fee.value, from.currency) : null; if (fee === null) { setError(form, 'new-fee', 'Enter the fee as an amount, or leave it empty.'); bad = true; } }
      var mode = (form.querySelector('input[name="ratemode"]:checked') || { value: 'reference' }).value;
      var agentRate = mode === 'agent' ? parseFloat(form.agentrate.value) : null;
      if (mode === 'agent' && !(agentRate > 0)) { setError(form, 'new-agentrate', 'Enter the rate your bank or agent gave you, for example 0.6300.'); bad = true; }
      if (bad || !from || !to || sent === null) return message(form, 'error', Y.COPY.invalid);
      var recvCur = toGoal ? to.currency : to.currency;
      var c = Y.transferCalc({ sentCur: from.currency, recvCur: recvCur, amountMinor: sent + (fee || 0), feeMinor: fee || 0, mode: mode, agentRate: agentRate, date: date });
      if (c.recvAmount === null) return message(form, 'error', 'There is no demonstration rate for this pair, so this transfer can’t be converted yet.');
      var t = { id: Y.uid('x'), date: date, time: time, from: { type: 'account', id: from.id }, to: { type: toGoal ? 'goal' : 'account', id: toId },
        sentCur: from.currency, sentAmount: c.sentAmount, recvCur: recvCur, recvAmount: c.recvAmount, fee: fee || 0, rate: c.rate, src: c.mode, note: desc || (toGoal ? 'Set aside' : 'Transfer') };
      if (form.agent && form.agent.value.trim()) t.agent = form.agent.value.trim().slice(0, 60);
      d.transfers.push(t);
      Y.flash('Transfer saved on this device. Nothing was sent to a real account.');
      return Y.go('#/money');
    }

    var acc = Y.find(d.accounts, form.account.value);
    if (!acc || acc.status === 'archived') { setError(form, 'new-account', 'Choose an active account.'); bad = true; }
    var amount = acc ? Y.parseAmountIn(form.amount.value, acc.currency) : null;
    if (amount === null) { setError(form, 'new-amount', 'Enter an amount greater than zero, in ' + (acc ? acc.currency : 'the account’s currency') + '.'); bad = true; }
    // The category must be an active category of the right kind: expenses and refunds take expense categories, income takes income.
    var chosen = type === 'adjust' || !form.category ? null : Y.find(d.categories, form.category.value);
    if (type !== 'adjust' && (!chosen || !Y.categorySelectable(chosen) || chosen.kind !== (type === 'in' ? 'in' : 'out'))) { setError(form, 'cat-search', 'Choose a category from the list.'); bad = true; }
    var merchant = form.merchant ? form.merchant.value.trim().slice(0, 80) : '';
    var recurring = !!(form.recurring && form.recurring.checked);
    var memberId = Y.me().id;
    if (form.member && Y.can('fin_household') && Y.find(d.members, form.member.value)) memberId = form.member.value;
    if (bad) return message(form, 'error', Y.COPY.invalid);
    // A repeat of an entry already recorded is stopped until the person confirms it is a separate entry.
    var dupe = Y.findPossibleDuplicate({ accountId: acc.id, date: date, amount: amount, kind: KIND[type], description: desc });
    if (dupe && !(form.allowDuplicate && form.allowDuplicate.checked)) {
      setError(form, 'new-dup-ok', 'This looks like an entry already recorded on ' + Y.dateLabel(dupe.date) + ' for the same amount, account and description. Change it, or tick “This is a separate entry” to record it anyway.');
      return message(form, 'error', Y.COPY.invalid);
    }
    var dir = type === 'out' ? 'out' : type === 'adjust' ? form.direction.value : 'in';
    var categoryId = type === 'adjust' ? 'cat-other' : form.category.value;
    // Spending plans: one decision. Record it, send it for the Owner's approval, or stop it. Nothing is written until then.
    var plan = type === 'out' ? Y.planPlanFor(Y.me().id) : null;
    var gate = plan ? Y.planGate(plan, { amountMinor: amount, currency: acc.currency, categoryId: form.category.value, date: date }) : { action: 'record', planId: null, reasons: [] };
    if (gate.action === 'block') return message(form, 'error', gate.reasons.map(Y.planReasonText).join(' '));
    if (gate.action === 'request') {
      Y.planRequestNew(plan, { amountMinor: amount, currency: acc.currency, accountId: acc.id, categoryId: form.category.value, date: date, reason: desc }, gate);
      Y.flash('Sent to the Owner for approval. Nothing is recorded until they approve it.');
      return Y.go('#/my-plan');
    }
    d.transactions.push({
      id: Y.uid('t'), date: date, time: time, accountId: acc.id, currency: acc.currency, direction: dir, amount: amount,
      categoryId: categoryId, note: desc, description: desc, notes: notes, merchant: merchant || null, recurring: recurring, memberId: memberId, kind: KIND[type], planId: gate.planId || null,
      payment: form.payment ? form.payment.value : 'Bank transfer', attachment: !!(form.attach && form.attach.checked),
      fx: Y.fxSnapshot(amount, acc.currency, Y.cur(), date), status: 'posted', history: [], reversedBy: null, reverses: null,
      rec: { source: acc.currency === Y.cur() ? 'Master currency, no conversion' : Y.RATE_PROVIDER, manual: false }
    });
    Y.flash(type === 'refund' ? 'Refund recorded on this device. It reduces spending for its period.' : 'Saved on this device for the demonstration.');
    return Y.go('#/money');
  };


  // Accounts: create or edit. Archiving is a separate, confirmed action.
  Y.submitAccount = function (form, id, message, setError) {
    var d = Y.state.data, a = id ? Y.find(d.accounts, id) : null, bad = false;
    var name = form.querySelector('#ac-name').value.trim().slice(0, 60);
    if (!name) { setError(form, 'ac-name', 'Give the account a name.'); bad = true; }
    var cEl = form.querySelector('#ac-currency-value');
    var code = cEl ? cEl.value : (a ? a.currency : '');
    if (!code) { setError(form, 'ac-currency', 'Choose a currency from the list.'); bad = true; }
    var opening = 0;
    if (form.opening.value.trim()) { opening = code ? Y.parseAmountIn(form.opening.value, code) : null; if (opening === null) { setError(form, 'ac-opening', 'Enter the opening balance as an amount, or leave it empty.'); bad = true; } }
    if (bad) return message(form, 'error', Y.COPY.invalid);
    var fields = { name: name, type: form.querySelector('#ac-type').value, owner: form.querySelector('#ac-owner').value, notes: form.notes.value.trim().slice(0, 300), currency: code, opening: opening || 0 };
    if (a) { Object.assign(a, fields); Y.flash('Account updated on this device.'); return Y.go('#/account/' + a.id); }
    var nid = Y.uid('acc-');
    d.accounts.push(Object.assign({ id: nid, status: 'active' }, fields));
    Y.flash('Account created on this device.');
    return Y.go('#/account/' + nid);
  };

  Y.submitBudget = function (form, id, message, setError) {
    var d = Y.state.data, b = id ? Y.find(d.budgets, id) : null;
    var amount = Y.parseAmount(form.amount.value);
    if (amount === null) { setError(form, 'bd-amount', 'Enter an amount greater than zero.'); return message(form, 'error', Y.COPY.invalid); }
    var member = form.member.value || null, recurring = !!form.recurring.checked;
    if (b) {
      var rb = form.querySelector('#bd-rollover');
      var nowRoll = !!(rb && rb.checked && recurring);
      if (nowRoll && !b.rollover) b.rolloverFrom = Y.monthPrefix();
      Object.assign(b, { amount: amount, memberId: member, recurring: recurring, rollover: nowRoll });
      Y.flash('Plan updated on this device.');
      return Y.go('#/budgets/' + b.id);
    }
    var cat = form.category.value;
    var clash = d.budgets.some(function (x) { return x.status === 'active' && x.categoryId === cat && (x.memberId || null) === member; });
    if (clash) return message(form, 'error', 'You already have an active plan for this category and person. Edit that one instead.');
    var nid = Y.uid('bud-');
    var rbn = form.querySelector('#bd-rollover');
    d.budgets.push({ id: nid, categoryId: cat, amount: amount, memberId: member, recurring: recurring, rollover: !!(rbn && rbn.checked && recurring), rolloverFrom: Y.monthPrefix(), masterHistory: [], status: 'active', createdAt: Y.isoToday() });
    Y.flash('Plan created on this device.');
    return Y.go('#/budgets/' + nid);
  };

  Y.submitGoal = function (form, id, message, setError) {
    var d = Y.state.data, g = id ? Y.find(d.goals, id) : null, bad = false;
    var name = form.querySelector('#gf-name').value.trim().slice(0, 60);
    if (!name) { setError(form, 'gf-name', 'Give the goal a name.'); bad = true; }
    var cEl = form.querySelector('#gf-currency-value');
    var code = cEl ? cEl.value : (g ? g.currency : '');
    if (!code) { setError(form, 'gf-currency', 'Choose a currency from the list.'); bad = true; }
    var target = null, raw = form.querySelector('#gf-target').value.trim();
    if (raw) { target = code ? Y.parseAmountIn(raw, code) : null; if (target === null) { setError(form, 'gf-target', 'Enter a target greater than zero, or leave it empty.'); bad = true; } }
    var date = form.querySelector('#gf-date').value || null;
    if (date && date < Y.isoToday()) { setError(form, 'gf-date', 'Choose today or a later date.'); bad = true; }
    if (bad) return message(form, 'error', Y.COPY.invalid);
    var fields = { name: name, description: form.querySelector('#gf-desc').value.trim().slice(0, 200), icon: form.querySelector('#gf-icon').value, currency: code, target: target, targetDate: date };
    if (g) { Object.assign(g, fields); Y.flash('Goal updated on this device.'); return Y.go('#/savings/' + g.id); }
    var nid = Y.uid('goal-');
    d.goals.push(Object.assign({ id: nid, status: 'active', completedAt: null, createdAt: Y.isoToday() }, fields));
    Y.flash('Goal created on this device.');
    return Y.go('#/savings/' + nid);
  };

  // Contributions and withdrawals, in the goal's own currency.
  Y.submitGoalMove = function (form, message, setError) {
    var d = Y.state.data, gid = form.getAttribute('data-id'), g = Y.find(d.goals, gid), bad = false;
    var acc = Y.find(d.accounts, form.account.value), date = form.date.value;
    if (!g) return message(form, 'error', 'That goal isn’t in the demo.');
    if (g.status === 'paused') return message(form, 'error', 'Resume this goal to add or take out money.');
    var amt = Y.parseAmountIn(form.amount.value, g.currency);
    if (amt === null) { setError(form, 'gm-amount', 'Enter an amount greater than zero, in ' + g.currency + '.'); bad = true; }
    if (!date || date > Y.isoToday()) { setError(form, 'gm-date', 'Choose today or an earlier date.'); bad = true; }
    if (!acc || acc.status === 'archived') { setError(form, 'gm-acc', 'Choose an active account.'); bad = true; }
    if (!bad && form.direction.value === 'withdraw' && amt > Y.goalProgressIn(gid)) { setError(form, 'gm-amount', 'That is more than is saved in this goal.'); bad = true; }
    if (bad) return message(form, 'error', Y.COPY.invalid);
    var other = Y.convert(amt, g.currency, acc.currency, date);
    if (other === null) return message(form, 'error', 'No demonstration rate is available between these currencies.');
    var acct = { type: 'account', id: acc.id }, goal = { type: 'goal', id: gid };
    if (form.direction.value === 'add') {
      d.transfers.push({ id: Y.uid('x'), date: date, from: acct, to: goal, sentCur: acc.currency, sentAmount: other, recvCur: g.currency, recvAmount: amt, fee: 0, rate: null, src: 'reference', note: 'Added to ' + g.name });
      Y.flash('Contribution saved on this device.');
    } else {
      d.transfers.push({ id: Y.uid('x'), date: date, from: goal, to: acct, sentCur: g.currency, sentAmount: amt, recvCur: acc.currency, recvAmount: other, fee: 0, rate: null, src: 'reference', note: 'Taken out of ' + g.name });
      Y.flash('Withdrawal saved on this device.');
    }
    if (g.status === 'active' && g.target && Y.goalProgressIn(gid) >= g.target) { g.status = 'completed'; g.completedAt = Y.isoToday(); Y.flash('' + Y.COPY.goalReached + ''); }
    return Y.route();
  };

  // Transaction filters: build the same query the list reads, keeping the current type.
  Y.submitFilter = function (form) {
    var cur = new URLSearchParams((location.hash.split('?')[1] || ''));
    var o = { type: cur.get('type') || 'all', q: form.q.value.trim(), acc: form.acc.value, cat: form.cat.value, from: form.from.value, to: form.to.value, sort: form.sort.value };
    var parts = Object.keys(o).filter(function (k) { return o[k] && o[k] !== 'all' && o[k] !== 'date-desc'; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); });
    return Y.go('#/money' + (parts.length ? '?' + parts.join('&') : ''));
  };

  Y.submitDashRange = function (form) {
    var from = form.from.value, to = form.to.value;
    if (!from || !to) return;
    var p = Y.dash(); p.mode = 'custom'; p.from = from; p.to = to;
    return Y.route();
  };

  // Generic confirmation sheet (archive, restore and similar reversible actions).
  Y.confirmSheet = function (s) {
    return '<h2 class="sheet-title" id="sheet-title">' + Y.esc(s.title) + '</h2><p class="small muted">' + Y.esc(s.text) + '</p>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="' + Y.esc(s.action) + '" data-id="' + Y.esc(s.id) + '">' + Y.esc(s.label) + '</button>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep it</button></div>';
  };
})();
