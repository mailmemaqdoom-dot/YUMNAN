/* YUMNAN money forms: entries, transfers (with fee and rate), goal moves and new accounts.
   Demonstration only: nothing is saved to a real account. Each amount keeps the currency it was entered in. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc;

  // Income and expenses. The amount is entered in the account's own currency.
  Y.submitEntry = function (form, type, message, setError) {
    var d = Y.state.data, date = form.date.value, bad = false;
    var note = (form.note.value || '').trim().slice(0, 120);
    if (!date || date > Y.isoToday()) { setError(form, 'new-date', 'Choose today or an earlier date.'); bad = true; }

    if (type === 'transfer') {
      var from = Y.find(d.accounts, form.from.value);
      var toGoal = form.to.value.indexOf('goal:') === 0;
      var toId = toGoal ? form.to.value.slice(5) : form.to.value;
      if (!from) { setError(form, 'new-from', 'Choose the account you send from.'); bad = true; }
      if (!toGoal && toId === form.from.value) { setError(form, 'new-to', 'Choose a different place to move money to.'); bad = true; }
      var sent = from ? Y.parseAmountIn(form.amount.value, from.currency) : null;
      if (sent === null) { setError(form, 'new-amount', 'Enter an amount greater than zero, in ' + (from ? from.currency : 'the sending currency') + '.'); bad = true; }
      var fee = 0;
      if (form.fee.value.trim()) {
        fee = from ? Y.parseAmountIn(form.fee.value, from.currency) : null;
        if (fee === null) { setError(form, 'new-fee', 'Enter the fee as an amount, or leave it empty.'); bad = true; }
      }
      var mode = (form.querySelector('input[name="ratemode"]:checked') || { value: 'reference' }).value;
      var agentRate = mode === 'agent' ? parseFloat(form.agentrate.value) : null;
      if (mode === 'agent' && !(agentRate > 0)) { setError(form, 'new-agentrate', 'Enter the rate your agent gave you, for example 0.63.'); bad = true; }
      if (bad) return message(form, 'error', 'Please check the highlighted fields.');

      var recvCur = toGoal ? Y.cur() : Y.find(d.accounts, toId).currency;
      var c = Y.transferCalc({ sentCur: from.currency, recvCur: recvCur, amountMinor: sent + (fee || 0), feeMinor: fee || 0, mode: mode, agentRate: agentRate, date: date });
      if (c.recvAmount === null) return message(form, 'error', 'There is no demonstration rate for this pair, so the transfer can’t be converted yet.');
      var t = {
        id: Y.uid('x'), date: date,
        from: { type: 'account', id: from.id },
        to: toGoal ? { type: 'goal', id: toId } : { type: 'account', id: toId },
        sentCur: from.currency, sentAmount: c.sentAmount,
        recvCur: recvCur, recvAmount: c.recvAmount,
        fee: fee || 0, rate: c.rate, src: c.mode,
        note: note || (toGoal ? 'Set aside' : 'Transfer')
      };
      if (form.agent && form.agent.value.trim()) t.agent = form.agent.value.trim().slice(0, 60);
      d.transfers.push(t);
      Y.flash('Transfer saved in the demo only. Nothing was sent or saved to a real account.');
      return Y.go('#/money');
    }

    var acc = Y.find(d.accounts, form.account.value);
    var amount = acc ? Y.parseAmountIn(form.amount.value, acc.currency) : null;
    if (amount === null) { setError(form, 'new-amount', 'Enter an amount greater than zero, in ' + (acc ? acc.currency : 'the account’s currency') + '.'); bad = true; }
    if (bad) return message(form, 'error', 'Please check the highlighted fields.');
    d.transactions.push({
      id: Y.uid('t'), date: date, accountId: acc.id, currency: acc.currency, direction: type, amount: amount,
      categoryId: form.category.value, note: note, memberId: Y.me().id,
      rec: { source: acc.currency === Y.cur() ? 'Master currency, no conversion' : Y.RATE_PROVIDER, manual: false }
    });
    Y.flash('Saved in the demo only. Nothing was saved to a real account.');
    return Y.go('#/money');
  };

  // Savings goals are held in the Master Currency. Money from an account is converted at its own date's rate.
  Y.submitGoalMove = function (form, message, setError) {
    var d = Y.state.data, gid = form.getAttribute('data-id'), g = Y.find(d.goals, gid), bad = false;
    var amt = Y.parseAmountIn(form.amount.value, Y.cur());
    var acc = Y.find(d.accounts, form.account.value), date = form.date.value;
    if (amt === null) { setError(form, 'gm-amount', 'Enter an amount greater than zero.'); bad = true; }
    if (!date || date > Y.isoToday()) { setError(form, 'gm-date', 'Choose today or an earlier date.'); bad = true; }
    if (!bad && form.direction.value === 'withdraw' && amt > Y.goalProgress(gid)) { setError(form, 'gm-amount', 'That is more than is saved in this goal.'); bad = true; }
    if (bad || !g || !acc) return message(form, 'error', 'Please check the highlighted fields.');
    var master = Y.cur();
    if (form.direction.value === 'add') {
      var debit = Y.convert(amt, master, acc.currency, date);
      if (debit === null) return message(form, 'error', 'No demonstration rate is available between these currencies.');
      d.transfers.push({ id: Y.uid('x'), date: date, from: { type: 'account', id: acc.id }, to: { type: 'goal', id: gid }, sentCur: acc.currency, sentAmount: debit, recvCur: master, recvAmount: amt, fee: 0, rate: null, src: 'reference', note: 'Added to ' + g.name });
    } else {
      var credit = Y.convert(amt, master, acc.currency, date);
      if (credit === null) return message(form, 'error', 'No demonstration rate is available between these currencies.');
      d.transfers.push({ id: Y.uid('x'), date: date, from: { type: 'goal', id: gid }, to: { type: 'account', id: acc.id }, sentCur: master, sentAmount: amt, recvCur: acc.currency, recvAmount: credit, fee: 0, rate: null, src: 'reference', note: 'Taken out of ' + g.name });
    }
    Y.flash('Saved in the demo only.');
    return Y.route();
  };

  // New account in any ISO currency. Its balance is never added to others without conversion.
  Y.submitAccount = function (form, message, setError) {
    var code = form.querySelector('#ac-currency-value').value, bad = false;
    var name = form.querySelector('#ac-name').value.trim().slice(0, 60);
    if (!name) { setError(form, 'ac-name', 'Give the account a name.'); bad = true; }
    if (!code) { setError(form, 'ac-currency', 'Choose a currency from the list.'); bad = true; }
    var opening = 0;
    if (form.opening.value.trim()) {
      opening = code ? Y.parseAmountIn(form.opening.value, code) : null;
      if (opening === null) { setError(form, 'ac-opening', 'Enter the opening balance as an amount, or leave it empty.'); bad = true; }
    }
    if (bad) return message(form, 'error', 'Please check the highlighted fields.');
    var id = Y.uid('acc-');
    Y.state.data.accounts.push({ id: id, name: name, type: form.querySelector('#ac-type').value, currency: code, opening: opening || 0 });
    Y.flash('Account created in the demo only.');
    return Y.go('#/account/' + id);
  };
})();
