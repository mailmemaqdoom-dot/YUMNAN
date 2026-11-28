/* YUMNAN Exchange: reference rates (demonstration), converter, actual agent rates, remittance comparison,
   remittance history, and Household financial settings (Master Currency). Demonstration data only. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  // Rate rows follow this household: each foreign currency it holds, against its own Master Currency.
  function pairs() {
    var m = Y.cur(), cs = [];
    Y.state.data.accounts.forEach(function (a) { if (a.currency !== m && cs.indexOf(a.currency) < 0) cs.push(a.currency); });
    if (!cs.length) cs.push(m === 'USD' ? 'EUR' : 'USD');
    return cs.map(function (c) { return [c, m]; });
  }

  function fixed(n, d) { return n === null || n === undefined || isNaN(n) ? '—' : Number(n).toFixed(d); }
  function major(minor, code) { return minor / Math.pow(10, Y.digitsOf(code)); }

  /* ---------- transfer maths (shared by forms and the comparison) ---------- */
  // amountMinor = total debited from the sending account (principal + fee), in sentCur minor units.
  Y.transferCalc = function (o) {
    var sentCur = o.sentCur, recvCur = o.recvCur, date = o.date || Y.isoToday();
    var fee = o.feeMinor || 0, principal = o.amountMinor - fee;
    var ref = Y.rate(sentCur, recvCur, date);
    var rate = o.mode === 'agent' && o.agentRate ? o.agentRate : ref;
    var recv = null;
    if (rate !== null && principal > 0) {
      recv = Math.round(major(principal, sentCur) * rate * Math.pow(10, Y.digitsOf(recvCur)));
    }
    return { sentAmount: o.amountMinor, fee: fee, principal: principal, rate: rate, ref: ref, recvAmount: recv, mode: o.mode === 'agent' && o.agentRate ? 'agent' : 'reference' };
  };

  /* ---------- live panels: update as the user types or chooses (no submission needed) ---------- */
  Y.liveUpdate = function (form) {
    var panel = document.getElementById('live-panel');
    if (!panel || !form) return;
    var html = '';
    if (form.id === 'form-entry') {
      if (form.getAttribute('data-type') === 'transfer') {
        var from = Y.find(Y.state.data.accounts, form.from.value);
        if (from) {
          var agentInput = form.querySelector('#new-agentrate');
          var mode = (form.querySelector('input[name="ratemode"]:checked') || {}).value || 'reference';
          if (agentInput) agentInput.disabled = mode !== 'agent';
          var amt = Y.parseAmountIn(form.amount.value, from.currency), fee = form.fee.value.trim() ? Y.parseAmountIn(form.fee.value, from.currency) : 0;
          var toIsGoal = form.to.value.indexOf('goal:') === 0;
          var goalTo = toIsGoal ? Y.find(Y.state.data.goals, form.to.value.replace('goal:', '')) : null;
          var recvCur = toIsGoal ? (goalTo ? goalTo.currency : Y.cur()) : (Y.find(Y.state.data.accounts, form.to.value) || { currency: from.currency }).currency;
          var agentRate = mode === 'agent' ? parseFloat(form.agentrate.value) : null;
          if (amt === null) html = Y.liveNote('Enter the amount you send, in ' + from.currency + '.');
          else {
            var c = Y.transferCalc({ sentCur: from.currency, recvCur: recvCur, amountMinor: amt + (fee || 0), feeMinor: fee || 0, mode: mode, agentRate: agentRate && agentRate > 0 ? agentRate : null, date: form.date.value || Y.isoToday() });
            html = Y.liveTransfer(from.currency, recvCur, c, toIsGoal, mode);
          }
        } else html = Y.liveNote('Choose the account you send from.');
      } else {
        var acc = Y.find(Y.state.data.accounts, form.account.value);
        var a = acc ? Y.parseAmountIn(form.amount.value, acc.currency) : null;
        if (!acc) html = '';
        else if (a === null) html = Y.liveNote('This entry is recorded in ' + acc.currency + ' (' + Y.currencyMeta(acc.currency).name + '). Enter the amount above.');
        else {
          var eq = Y.convert(a, acc.currency, Y.cur(), form.date.value || Y.isoToday());
          html = '<div class="live-row"><span class="small muted">Recorded as</span><span class="amount-lg">' + E(Y.moneyIn(a, acc.currency)) + '</span></div>' +
            (acc.currency === Y.cur() ? Y.liveNote('Already in the Master Currency.') :
              '<div class="live-row"><span class="small muted">Household equivalent (' + E(Y.cur()) + ')</span><span class="amount">' + (eq === null ? '—' : E(Y.money(eq))) + '</span></div>' +
              Y.liveNote('Rate: 1 ' + acc.currency + ' = ' + fixed(Y.rate(acc.currency, Y.cur(), form.date.value || Y.isoToday()), 4) + ' ' + Y.cur() + ' on ' + Y.dateLabel(form.date.value || Y.isoToday()) + '. Reference rate, not a bank offer.'));
        }
      }
    } else if (form.id === 'form-account-new') {
      var code = form.querySelector('#ac-currency-value').value;
      var op = Y.parseAmountIn(form.querySelector('#ac-opening').value, code || Y.cur());
      if (!code) html = Y.liveNote('Choose the currency this account holds.');
      else if (op === null) html = Y.liveNote('Enter the opening balance in ' + code + ', or leave it empty.');
      else {
        var e2 = Y.convert(op, code, Y.cur(), Y.isoToday());
        html = '<div class="live-row"><span class="small muted">Opening balance</span><span class="amount-lg">' + E(Y.moneyIn(op, code)) + '</span></div>' +
          (code === Y.cur() ? '' : '<div class="live-row"><span class="small muted">In ' + E(Y.cur()) + ' today</span><span class="amount">' + (e2 === null ? '—' : E(Y.money(e2))) + '</span></div>' + Y.liveNote('Reference rate used: ' + fixed(Y.rate(code, Y.cur()), 4) + '.'));
      }
    } else if (form.id === 'form-convert') {
      html = Y.convertResult(form);
    } else if (form.id === 'form-actual') {
      html = Y.actualResult(form);
    } else if (form.id === 'form-master') {
      var nc = form.querySelector('#fin-master-value').value;
      html = nc && nc !== Y.cur() ? Y.masterPreview(nc) : Y.liveNote('Choose a different currency to see its effect.');
    }
    panel.innerHTML = html;
  };
  Y.liveNote = function (t) { return '<p class="small muted live-note">' + E(t) + '</p>'; };
  Y.liveTransfer = function (sentCur, recvCur, c, toGoal, mode) {
    var rows = '<div class="live-row"><span class="small muted">Total debited (' + E(sentCur) + ')</span><span class="amount">' + E(Y.moneyIn(c.sentAmount, sentCur)) + '</span></div>' +
      '<div class="live-row"><span class="small muted">Of which fee</span><span class="amount">' + E(Y.moneyIn(c.fee, sentCur)) + '</span></div>' +
      '<div class="live-row"><span class="small muted">Converted</span><span class="amount">' + E(Y.moneyIn(c.principal, sentCur)) + '</span></div>' +
      '<div class="live-row"><span class="small muted">Rate used (' + (mode === 'agent' ? 'agent’s' : 'reference') + ')</span><span class="amount">' + fixed(c.rate, 4) + ' ' + E(recvCur) + ' per ' + E(sentCur) + '</span></div>' +
      '<div class="live-row hero"><span class="small">Receiving ' + (toGoal ? '(goal)' : '') + '</span><span class="amount-lg">' + (c.recvAmount === null ? '—' : E(Y.moneyIn(c.recvAmount, recvCur))) + '</span></div>';
    var cmp = '';
    if (mode === 'agent' && c.ref && c.rate) {
      var pct = (c.rate - c.ref) / c.ref * 100;
      cmp = Y.liveNote('Against the reference rate (' + fixed(c.ref, 4) + '), this agent rate is ' + Math.abs(pct).toFixed(2) + '% ' + (pct < 0 ? 'lower' : 'higher') + '. The reference is a comparison benchmark, not an offer you could execute.');
    }
    return rows + cmp + Y.liveNote(toGoal ? 'Goals are held in ' + Y.cur() + '. The amount received is converted at the reference rate for today.' : 'The fee is shown separately so you can see it on its own.');
  };

  /* ---------- converter ---------- */
  Y.convertResult = function (form) {
    var from = form.querySelector('#conv-from-value').value, to = form.querySelector('#conv-to-value').value;
    var amt = Y.parseAmountIn(form.querySelector('#conv-amount').value, from || Y.cur());
    if (!from || !to) return Y.liveNote('Choose both currencies.');
    if (amt === null) return Y.liveNote('Enter an amount in ' + from + '.');
    var r = Y.rate(from, to, Y.isoToday());
    if (r === null) return Y.liveNote('There is no demonstration rate for this pair yet. Live rates arrive with a rate provider.');
    var out = Y.convert(amt, from, to, Y.isoToday());
    return '<div class="live-row hero"><span class="small">' + E(Y.moneyIn(amt, from)) + ' is about</span><span class="amount-lg">' + E(Y.moneyIn(out, to)) + '</span></div>' +
      '<div class="live-row"><span class="small muted">Rate</span><span class="amount">1 ' + E(from) + ' = ' + fixed(r, 4) + ' ' + E(to) + '</span></div>' +
      Y.liveNote('Reference rate (demonstration, not live), dated ' + Y.dateLabel(Y.isoToday()) + '. Banks and agents usually offer a different rate. Use the agent rate form to compare.');
  };
  S.convert = function () {
    var c = Y.state.convert;
    var form = '<form id="form-convert" novalidate>' +
      Y.comboHtml('conv-from', 'From', 'currency', c.from, 'The currency you have.') +
      '<div class="swap-row"><button class="btn btn-secondary btn-icon" type="button" data-action="swap-convert" aria-label="Swap currencies">⇅</button></div>' +
      Y.comboHtml('conv-to', 'To', 'currency', c.to, 'The currency you want.') +
      '<div class="field"><label for="conv-amount">Amount</label><input class="input input-xl" id="conv-amount" name="amount" type="text" inputmode="decimal" value="' + E(c.amount) + '" autocomplete="off"></div>' +
      '<div class="live-panel" id="live-panel" aria-live="polite"></div></form>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/exchange">Exchange</a> / Converter</p><h1 class="display">Currency converter</h1><p>Search any currency. Results use the demonstration reference rate.</p></div>' +
      '<div class="sheet">' + form + '</div>';
  };

  /* ---------- actual agent rates ---------- */
  Y.actualResult = function (form) {
    var from = form.querySelector('#ac-from-value').value, to = form.querySelector('#ac-to-value').value;
    if (!from || !to) return Y.liveNote('Choose the sending and receiving currencies.');
    var sent = Y.parseAmountIn(form.querySelector('#ac-sent').value, from);
    var fee = form.querySelector('#ac-fee').value.trim() ? Y.parseAmountIn(form.querySelector('#ac-fee').value, from) : 0;
    var got = form.querySelector('#ac-received').value.trim() ? Y.parseAmountIn(form.querySelector('#ac-received').value, to) : null;
    var date = form.querySelector('#ac-date').value || Y.isoToday();
    if (sent === null) return Y.liveNote('Enter the amount you sent in ' + from + '.');
    var principal = sent - (fee || 0);
    var ref = Y.rate(from, to, date);
    if (principal <= 0) return Y.liveNote('The fee is more than the amount sent.');
    var expected = ref === null ? null : Math.round(major(principal, from) * ref * Math.pow(10, Y.digitsOf(to)));
    var effectiveRate = got === null ? null : major(got, to) / major(principal, from);
    var allIn = got === null ? null : major(got, to) / major(sent, from);
    if (got === null) return Y.liveNote('Enter the amount received to calculate the rate you actually got.') +
      '<div class="live-row"><span class="small muted">Reference expectation</span><span class="amount">' + (expected === null ? '—' : E(Y.moneyIn(expected, to))) + '</span></div>';
    var diffPct = ref ? (effectiveRate - ref) / ref * 100 : null;
    return '<div class="live-row"><span class="small muted">Actual rate (converted part)</span><span class="amount-lg">' + fixed(effectiveRate, 4) + '</span></div>' +
      '<div class="live-row"><span class="small muted">Reference rate on ' + E(Y.dateLabel(date)) + '</span><span class="amount">' + fixed(ref, 4) + '</span></div>' +
      '<div class="live-row"><span class="small muted">Expected at reference</span><span class="amount">' + (expected === null ? '—' : E(Y.moneyIn(expected, to))) + '</span></div>' +
      '<div class="live-row"><span class="small muted">Actually received</span><span class="amount">' + E(Y.moneyIn(got, to)) + '</span></div>' +
      '<div class="live-row"><span class="small muted">All-in rate, including the fee</span><span class="amount">' + fixed(allIn, 4) + '</span></div>' +
      (diffPct === null ? '' : '<div class="live-row"><span class="small muted">Difference from reference</span><span class="amount ' + (diffPct < 0 ? 'is-out' : 'is-in') + '">' + (diffPct >= 0 ? '+' : '−') + Math.abs(diffPct).toFixed(2) + '%</span></div>') +
      Y.liveNote('The reference rate is a comparison benchmark, not necessarily an offer you could have executed. Fees are shown separately above.');
  };
  S.actual = function () {
    return '<div class="screen-head"><p class="eyebrow"><a href="#/exchange">Exchange</a> / Agent rate</p><h1 class="display">Compare an actual transfer</h1><p>Enter what your bank or agent gave you. Nothing is sent or saved.</p></div>' +
      '<div class="sheet"><form id="form-actual" novalidate>' +
      Y.comboHtml('ac-from', 'Sending currency', 'currency', Y.cur() === 'USD' ? 'EUR' : 'USD', 'The currency you send.') +
      Y.comboHtml('ac-to', 'Receiving currency', 'currency', Y.cur(), 'The currency the recipient gets.') +
      '<div class="field"><label for="ac-sent">Amount sent</label><input class="input" id="ac-sent" name="sent" type="text" inputmode="decimal" value="100000" autocomplete="off"></div>' +
      '<div class="field"><label for="ac-fee">Transfer fee (optional)</label><input class="input" id="ac-fee" name="fee" type="text" inputmode="decimal" value="500" autocomplete="off"><span class="hint">In the sending currency. Shown separately from the rate.</span></div>' +
      '<div class="field"><label for="ac-received">Amount received</label><input class="input" id="ac-received" name="received" type="text" inputmode="decimal" value="63000" autocomplete="off"></div>' +
      '<div class="field"><label for="ac-agent">Agent or bank (optional)</label><input class="input" id="ac-agent" name="agent" type="text" maxlength="60" value="Demo Remit Agent A"></div>' +
      '<div class="field"><label for="ac-ref">Transaction reference (optional)</label><input class="input" id="ac-ref" name="reference" type="text" maxlength="30" value="DRA-0901"></div>' +
      '<div class="field"><label for="ac-date">Transaction date</label><input class="input" id="ac-date" name="date" type="date" value="' + E(Y.isoToday()) + '"></div>' +
      '<div class="live-panel" id="live-panel" aria-live="polite"></div></form></div>';
  };

  /* ---------- Exchange hub ---------- */
  S.exchange = function () {
    var when = Y.refreshedLabel();
    var rows = pairs().filter(function (p) { return Y.rate(p[0], p[1]) !== null; }).map(function (p) {
      var r = Y.rate(p[0], p[1], Y.isoToday());
      return '<div class="list-item static"><div class="list-main"><div class="list-title">' + E(p[0]) + ' → ' + E(p[1]) + '</div><div class="list-sub">' + E(Y.RATE_PROVIDER) + ' · updated ' + E(when) + '</div></div>' +
        '<span class="amount">' + fixed(r, 4) + '</span></div>';
    }).join('');
    var hp = pairs()[0];
    var hist = hp;
    var months = Y.state.data.history.map(function (h) { return h.month; }).concat([Y.monthPrefix()]);
    var histRows = months.map(function (m) {
      var r = Y.rate(hp[0], hp[1], m + '-15');
      return '<tr><td>' + E(Y.monthName(m)) + '</td><td class="num">' + fixed(r, 4) + '</td></tr>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow">More</p><h1 class="display">Exchange</h1><p>Rates, conversions and what actually arrives when money crosses borders.</p></div>' +
      '<section class="card demo-note"><p class="small"><strong>Demonstration rates.</strong> These are illustrative reference values, not live market prices. No rate provider is connected in this preview.</p></section>' +
      '<section class="card mt14"><div class="card-head"><h2 class="h-card-title">Reference rates</h2><button class="btn btn-secondary btn-small" type="button" data-action="refresh-rates">Refresh</button></div>' +
        '<p class="small muted mb10">Provider: ' + E(Y.RATE_PROVIDER) + '. Last updated ' + E(when) + '.</p><div class="list">' + rows + '</div></section>' +
      '<section class="mt14 action-grid">' +
        '<a class="action-tile" href="#/exchange/convert"><span class="action-title">Converter</span><span class="small muted">Any two currencies, with the rate shown</span></a>' +
        '<a class="action-tile" href="#/exchange/actual"><span class="action-title">Check an agent rate</span><span class="small muted">Compare what you actually received</span></a>' +
        '<a class="action-tile" href="#/exchange/compare"><span class="action-title">Remittance comparison</span><span class="small muted">Reference against actual, fees separate</span></a>' +
        '<a class="action-tile" href="#/exchange/history"><span class="action-title">Remittance history</span><span class="small muted">Past transfers and their rates</span></a>' +
      '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Historical reference rate</h2><p class="small muted mb10">KES to INR, mid-month, for the last six months. Converted history keeps the rate of its own date.</p>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">Month</th><th scope="col" class="num">1 KES in INR</th></tr></thead><tbody>' + histRows + '</tbody></table></div></section>';
  };

  /* ---------- remittance comparison (illustrative example, grounded in the household's transfer data) ---------- */
  function compareCard(label, value, tone, note) {
    return '<div class="cmp-card ' + (tone || '') + '"><span class="eyebrow">' + E(label) + '</span><span class="cmp-value">' + value + '</span>' + (note ? '<span class="small muted">' + E(note) + '</span>' : '') + '</div>';
  }
  S.compare = function () {
    var list = Y.remittances(), r = list[0];
    if (!r) return Y.unavailable('No remittances yet', 'Cross-currency transfers appear here for comparison.');
    var x = r.x, sentCur = x.sentCur, recvCur = x.recvCur;
    var sentPrincipal = x.sentAmount - x.fee;
    var pct = r.pct;
    return '<div class="screen-head"><p class="eyebrow"><a href="#/exchange">Exchange</a> / Comparison</p><h1 class="display">Remittance comparison</h1>' +
      '<p>From a transfer in this demonstration household. Sent ' + E(Y.moneyIn(sentPrincipal, sentCur)) + ' from ' + E(Y.accountName(x.from.id)) + ' via ' + E(x.agent || 'an agent') + '.</p></div>' +
      '<section class="cmp-grid">' +
        compareCard('Amount sent', E(Y.moneyIn(sentPrincipal, sentCur)), '', 'Before the fee') +
        compareCard('Reference rate', fixed(r.refRate, 4), '', 'Benchmark for ' + E(Y.dateLabel(x.date))) +
        compareCard('Agent rate', fixed(r.agentRate, 4), '', E(x.agent || 'Agent')) +
        compareCard('Expected at reference', E(Y.moneyIn(Math.round(r.expected * Math.pow(10, Y.digitsOf(recvCur))), recvCur)), '', 'Sent amount × reference rate') +
        compareCard('Actually received', E(Y.moneyIn(x.recvAmount, recvCur)), '', 'Credited to ' + Y.accountName(x.to.id)) +
      '</section>' +
      '<section class="card mt14 split-cards"><h2 class="h-card-title">Two different things</h2>' +
        '<div class="split-col"><span class="eyebrow">Exchange-rate difference</span><span class="cmp-value ' + (r.rateDiff < 0 ? 'is-out' : 'is-in') + '">' + (r.rateDiff >= 0 ? '+' : '−') + E(Y.moneyIn(Math.abs(Math.round(r.rateDiff * Math.pow(10, Y.digitsOf(recvCur)))), recvCur)) + '</span><span class="small muted">Received compared with the reference value, before fees.</span></div>' +
        '<div class="split-col"><span class="eyebrow">Transfer fee (separate)</span><span class="cmp-value">−' + E(Y.moneyIn(x.fee, sentCur)) + '</span><span class="small muted">About ' + E(Y.moneyIn(Math.round(r.feeMajor * r.refRate * Math.pow(10, Y.digitsOf(recvCur))), recvCur)) + ' at the reference rate. Charged in ' + E(sentCur) + '.</span></div>' +
      '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Effective rate</h2>' +
        '<div class="grid-2"><div><span class="eyebrow">All-in, including the fee</span><div class="cmp-value">' + fixed(r.effective, 4) + '</div><span class="small muted">' + E(recvCur) + ' received per ' + E(sentCur) + ' debited</span></div>' +
        '<div><span class="eyebrow">Percentage against reference</span><div class="cmp-value ' + (pct < 0 ? 'is-out' : 'is-in') + '">' + (pct >= 0 ? '+' : '−') + Math.abs(pct).toFixed(2) + '%</div><span class="small muted">All-in rate compared with the reference rate</span></div></div></section>' +
      '<section class="card mt14 net-card"><h2 class="h-card-title">Final net comparison</h2>' +
        '<p class="small">Received ' + E(Y.moneyIn(x.recvAmount, recvCur)) + ' against an expected ' + E(Y.moneyIn(Math.round(r.expected * Math.pow(10, Y.digitsOf(recvCur))), recvCur)) + ' at the reference rate. The gap is ' + E(Y.moneyIn(Math.abs(Math.round(r.rateDiff * Math.pow(10, Y.digitsOf(recvCur)))), recvCur)) + ' below that benchmark, before the fee of ' + E(Y.moneyIn(x.fee, sentCur)) + ' (' + E(sentCur) + ') is counted separately.</p>' +
        '<p class="small muted mt10">Be careful reading this. The reference rate is a comparison benchmark from a rate source, not necessarily a price an agent or bank would have offered you. Some of the gap may be the provider’s margin. Compare offers from more than one provider before deciding.</p></section>' +
      '<p class="mt14 row-wrap"><a class="btn btn-secondary btn-small" href="#/exchange/actual">Check another agent rate</a><a class="btn btn-secondary btn-small" href="#/exchange/transfer/' + E(x.id) + '">Open this transfer</a></p>';
  };

  /* ---------- remittance history ---------- */
  S.remitHistory = function () {
    var list = Y.remittances();
    if (!list.length) return Y.empty('No remittances yet', 'Cross-currency transfers appear here.');
    var rows = list.map(function (r) {
      var x = r.x;
      return '<a class="list-item" href="#/exchange/transfer/' + E(x.id) + '"><div class="list-main"><div class="list-title">' + E(x.agent || 'Agent') + ' · ' + E(x.sentCur) + ' → ' + E(x.recvCur) + '</div>' +
        '<div class="list-sub">' + E(Y.dateLabel(x.date)) + ' · rate ' + fixed(r.agentRate, 4) + ' · fee ' + E(Y.moneyIn(x.fee, x.sentCur)) + '</div></div>' +
        '<span class="amount-stack right"><span class="amount">' + E(Y.moneyIn(x.recvAmount, x.recvCur)) + '</span><span class="small ' + (r.pct < 0 ? 'neg' : 'pos') + '">' + (r.pct >= 0 ? '+' : '−') + Math.abs(r.pct).toFixed(1) + '% vs ref</span></span></a>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/exchange">Exchange</a> / History</p><h1 class="display">Remittance history</h1><p>Demonstration transfers. Percentages compare with the reference rate on each transfer’s date.</p></div>' +
      '<div class="list">' + rows + '</div>';
  };
  S.remitDetail = function (id) {
    var r = Y.remittances().filter(function (q) { return q.x.id === id; })[0];
    if (!r) return Y.unavailable('Not found', 'That transfer isn’t in the demo.');
    var x = r.x;
    return '<div class="screen-head"><p class="eyebrow"><a href="#/exchange/history">History</a> / Transfer</p><h1 class="display">' + E(x.agent || 'Transfer') + '</h1><p>' + E(Y.dateLabel(x.date)) + (x.reference ? ' · reference ' + E(x.reference) : '') + '</p></div>' +
      '<section class="card"><dl class="facts">' +
        '<dt>Sent from</dt><dd>' + E(Y.accountName(x.from.id)) + ' · ' + E(x.sentCur) + '</dd>' +
        '<dt>Total debited</dt><dd>' + E(Y.moneyIn(x.sentAmount, x.sentCur)) + '</dd>' +
        '<dt>Fee</dt><dd>' + E(Y.moneyIn(x.fee, x.sentCur)) + ' (charged separately)</dd>' +
        '<dt>Received in</dt><dd>' + E(Y.accountName(x.to.id)) + ' · ' + E(x.recvCur) + '</dd>' +
        '<dt>Amount received</dt><dd>' + E(Y.moneyIn(x.recvAmount, x.recvCur)) + '</dd>' +
        '<dt>Agent rate</dt><dd>' + fixed(r.agentRate, 4) + ' ' + E(x.recvCur) + ' per ' + E(x.sentCur) + ' (entered from the agent)</dd>' +
        '<dt>Reference rate on the date</dt><dd>' + fixed(r.refRate, 4) + ' (' + E(Y.RATE_PROVIDER) + ')</dd>' +
        '<dt>Difference from reference</dt><dd>' + (r.pct >= 0 ? '+' : '−') + Math.abs(r.pct).toFixed(2) + '% all-in</dd>' +
        '<dt>Rate type</dt><dd>Entered manually from the agent’s quote</dd></dl></section>' +
      '<p class="mt14 row-wrap"><a class="btn btn-secondary btn-small" href="#/exchange/compare">Full comparison</a></p>';
  };

  /* ---------- Household financial settings (Master Currency) ---------- */
  Y.masterPreview = function (code) {
    var ref = Y.rate(Y.cur(), code, Y.isoToday());
    return Y.liveNote('Reporting moves to ' + code + '. Nothing recorded changes. Conversions use the reference rate for each transaction’s own date (' + (ref === null ? 'not available for this pair' : '1 ' + Y.cur() + ' = ' + fixed(ref, 4) + ' ' + code + ' today') + ').');
  };
  Y.applyMaster = function (code) {
    var d = Y.state.data, old = d.household.currency;
    if (code === old || !Y.currencyMeta(code)) return false;
    // Plans (budgets, goal targets) are held in the Master Currency, so they are re-expressed at today's rate.
    d.budgets.forEach(function (b) { var v = Y.convert(b.amount, old, code, Y.isoToday()); if (v !== null) b.amount = v; });
    d.goals.forEach(function (g) { if (g.target && g.currency === old) { var v = Y.convert(g.target, old, code, Y.isoToday()); if (v !== null) { g.target = v; g.currency = code; } } });
    d.household.currency = code;
    d.activity.unshift({ when: 'Just now', text: 'Owner changed the Master Currency to ' + code });
    return true;
  };
  S.householdFinance = function () {
    var owner = Y.isOwner(), cur = Y.cur(), meta = Y.currencyMeta(cur);
    var control = owner
      ? '<form id="form-master" novalidate>' + Y.comboHtml('fin-master', 'Master Currency', 'currency', cur, 'Only the Owner can change this. It controls how the household is reported.') +
        '<div class="live-panel" id="live-panel" aria-live="polite"></div>' +
        '<div id="form-message" aria-live="polite"></div>' +
        '<button class="btn btn-primary" type="submit">Review change</button></form>'
      : '<p class="small muted">Only the Owner can change the Master Currency. You can see it here and in the dashboard.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Financial settings</p><h1 class="display">Financial settings</h1><p>Set the currency your household is reported in.</p></div>' +
      '<section class="card master-card"><div class="card-head"><span>' + Y.masterChip() + '</span></div>' +
        '<div class="grid-2"><div><span class="eyebrow">Currency</span><div class="amount h-card">' + E(meta.flag + ' ' + meta.code) + '</div><span class="small muted">' + E(meta.name) + ' (' + E(meta.symbol) + ')</span></div>' +
        '<div><span class="eyebrow">Decimal places</span><div class="h-card">' + meta.digits + '</div><span class="small muted">' + (meta.countries.length ? 'Used in ' + E(meta.countries.map(function (c) { return c.name; }).join(', ')) : 'Not assigned to a country') + '</span></div></div></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Change the Master Currency</h2>' + control + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">What changes, and what doesn’t</h2><ul class="stack small">' +
        '<li><strong>Changes:</strong> dashboard totals, charts, the household summary and budget and goal figures are re-expressed in the new currency at today’s reference rate.</li>' +
        '<li><strong>Doesn’t change:</strong> every original amount, its currency and the rate it was recorded with. Historical entries keep the rate of their own date.</li>' +
        '<li><strong>Shown:</strong> each converted figure says which rate and date were used.</li></ul></section>';
  };
  S.masterConfirm = function (code) {
    var meta = Y.currencyMeta(code);
    return '<h2 class="sheet-title" id="sheet-title">Change to ' + E(meta.code) + '?</h2>' +
      '<p class="small muted">Household totals will be reported in ' + E(meta.name) + '. Your transactions, account balances and the rates they were recorded with stay exactly as they are.</p>' +
      '<p class="small muted">Only plans change: budgets and savings targets are shown in ' + E(meta.code) + ' at today’s demonstration rate. This does not rewrite history.</p>' +
      '<div class="checkbox mt14"><input id="master-ack" type="checkbox"><div><label for="master-ack">I understand the household will be reported in ' + E(meta.code) + ' and originals stay unchanged.</label></div></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="master-confirm" data-id="' + E(code) + '">Change Master Currency</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep ' + E(Y.cur()) + '</button></div>';
  };
})();
