/* YUMNAN transaction history, reversals, corrections and the Master Currency review (Phase 12).
   Loaded after the older screen files, so these definitions replace the earlier ones.
   Numbers come from ledger.js. Frontend demonstration only: browser-local history is not tamper-proof audit evidence. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;
  var fmtDate = function (iso) { return Y.dateLabel(iso); };

  Y.kindLabel = Object.assign({}, Y.kindLabel, { reversal: 'Reversal' });

  // Plain-language label for what an entry is, so people never need to read technical fields.
  Y.entryRole = function (t) {
    if (Y.isReversal(t)) return 'Reversal';
    if (Y.isReversed(t)) return 'Original (reversed)';
    if (t.history && t.history.some(function (h) { return h.type === 'corrected'; })) return 'Corrected';
    return 'Original';
  };

  function link(id, label) {
    var t = Y.find(Y.state.data.transactions, id);
    return '<a href="#/transaction/' + E(id) + '">' + E(label || (t ? (t.description || t.note || Y.kindLabel[t.kind]) : 'Entry')) + '</a>';
  }

  // The activity list for one entry: what was recorded, what changed, and how it was reversed.
  Y.txHistoryHtml = function (t) {
    var items = [];
    items.push('<li><strong>Recorded</strong><span class="small muted"> · ' + E(fmtDate(t.date)) + ' · ' + E(Y.moneyIn(t.amount, t.currency)) + (t.memberId ? ' · ' + E(Y.memberName(t.memberId)) : '') + '</span></li>');
    (t.history || []).forEach(function (h) {
      if (h.type === 'corrected') {
        items.push('<li><strong>Corrected</strong><span class="small muted"> · ' + E(fmtDate(h.at)) + '</span>' +
          '<ul class="small">' + Y.historyLines(h).map(function (l) { return '<li>' + E(l) + '</li>'; }).join('') + '</ul>' +
          (h.reason ? '<p class="small muted">Reason: ' + E(h.reason) + '</p>' : '') + '</li>');
      } else if (h.type === 'reversed') {
        items.push('<li><strong>Reversed</strong><span class="small muted"> · effective ' + E(fmtDate(h.effectiveDate || h.at)) + '</span> · ' + link(h.relatedId, 'See the reversal') +
          (h.reason ? '<p class="small muted">Reason: ' + E(h.reason) + '</p>' : '') + '</li>');
      }
    });
    if (Y.isReversal(t)) {
      var o = Y.find(Y.state.data.transactions, t.reverses);
      items.push('<li><strong>Reverses</strong> ' + (o ? link(o.id) : 'an earlier entry') + '<span class="small muted"> · effective ' + E(fmtDate(t.date)) + '</span>' +
        (t.reason ? '<p class="small muted">Reason: ' + E(t.reason) + '</p>' : '') + '</li>');
    }
    return '<ol class="tx-history" aria-label="Activity for this entry">' + items.join('') + '</ol>';
  };

  // Shows how the amount was converted, using the rate recorded when the entry was made.
  function currencyDetail(t) {
    if (t.currency === Y.cur() && (!t.fx || t.fx.master === Y.cur())) return '<p class="small muted">Recorded in the Master Currency, so no conversion applies.</p>';
    var info = Y.txMasterInfo(t), fx = t.fx || {};
    var rateText = fx.rate ? fx.rate.toFixed(6) : '—';
    var note = info.source === 'snapshot' ? 'Kept as recorded. Later rate changes don’t alter this entry.' :
      info.source === 'unresolved' ? 'No reference rate exists for this pair, so this entry is not included in totals.' :
      'Shown at the reference rate for this entry’s date, because the household currency has changed since it was recorded.';
    return '<dl class="facts"><dt>Original amount</dt><dd>' + E(Y.moneyIn(t.amount, t.currency)) + '</dd>' +
      '<dt>In ' + E(Y.cur()) + '</dt><dd>' + (info.source === 'unresolved' ? 'Not converted' : E(Y.money(info.value))) + '</dd>' +
      '<dt>Rate used</dt><dd>1 ' + E(t.currency) + ' = ' + E(rateText) + ' ' + E(fx.master || Y.cur()) + '</dd>' +
      '<dt>Rate date</dt><dd>' + E(fmtDate(fx.date || t.date)) + '</dd><dt>Rate source</dt><dd>' + E(fx.source || Y.RATE_PROVIDER) + '</dd></dl>' +
      '<p class="small muted mt10">' + E(note) + '</p>';
  }

  S.transaction = function (id) {
    var t = Y.find(Y.state.data.transactions, id);
    if (!t || Y.visibleTx().indexOf(t) < 0) return Y.unavailable('Not available', 'This entry isn’t in your view.');
    var showAmt = Y.can('fin_household') || t.memberId === Y.me().id;
    var locked = Y.isReversal(t) || Y.isReversed(t);
    var canEdit = Y.canEditTx(t) && !locked;
    var cats = Y.categoryOptgroups(t.direction === 'in' ? 'in' : 'out', t.categoryId, true);
    var edit = '';
    if (canEdit) {
      edit = '<section class="card"><h2 class="h-card-title">Correct details</h2>' +
        '<p class="small muted">The amount, currency and account never change. Their history is kept. To change them, reverse this entry and record the right one.</p>' +
        '<form id="form-tx-edit" data-id="' + E(t.id) + '" novalidate>' +
        '<div class="field"><label for="tx-desc">Description</label><input class="input" id="tx-desc" name="description" type="text" maxlength="120" value="' + E(t.description || t.note || '') + '"></div>' +
        '<div class="field"><label for="tx-cat">Category</label><select class="input" id="tx-cat" name="category">' + cats + '</select></div>' +
        '<div class="field"><label for="tx-merchant">Merchant or payee (optional)</label><input class="input" id="tx-merchant" name="merchant" type="text" maxlength="80" value="' + E(t.merchant || '') + '"></div>' +
        '<div class="checkbox"><input id="tx-recurring" name="recurring" type="checkbox"' + (t.recurring ? ' checked' : '') + '><div><label for="tx-recurring">Repeats regularly</label></div></div>' +
        '<div class="field"><label for="tx-pay">Payment method</label><select class="input" id="tx-pay" name="payment">' + Y.paymentOptions(t.payment) + '</select></div>' +
        '<div class="filter-grid"><div class="field"><label for="tx-date">Date</label><input class="input" id="tx-date" name="date" type="date" value="' + E(t.date) + '" max="' + E(Y.isoToday()) + '"></div>' +
        '<div class="field"><label for="tx-time">Time</label><input class="input" id="tx-time" name="time" type="time" value="' + E(t.time || '') + '"></div></div>' +
        '<div class="field"><label for="tx-notes">Notes</label><textarea class="input textarea" id="tx-notes" name="notes" rows="2" maxlength="300">' + E(t.notes || '') + '</textarea></div>' +
        '<div class="field"><label for="tx-reason">Why is it changing? (optional)</label><input class="input" id="tx-reason" name="reason" type="text" maxlength="160" placeholder="For example: wrong category"><span class="hint">Saved with the change, so the history explains it.</span></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Save corrections</button></form></section>';
    } else {
      var why = Y.isReversal(t) ? 'A reversal records what happened, so it can’t be edited.' :
        Y.isReversed(t) ? 'This entry has been reversed. Its record stays exactly as it was.' :
        'You can’t edit this entry with your role.';
      edit = '<p class="small muted mt14">' + E(why) + '</p>';
    }
    var reverse = '';
    if (Y.canReverse(t)) {
      reverse = '<section class="card mt14" aria-labelledby="rev-title"><h2 class="h-card-title" id="rev-title">Reverse this entry</h2>' +
        '<p class="small muted">Posted entries are never deleted. A reversal adds an opposite entry, linked here. Together they cancel out, and the history shows both.</p>' +
        '<div class="row-wrap"><button class="btn btn-secondary btn-small" type="button" data-action="reverse-open" data-id="' + E(t.id) + '">Reverse entry</button></div></section>';
    } else if (Y.isReversed(t) || Y.isReversal(t)) {
      reverse = '';
    }
    var linkRow = '';
    if (t.reversedBy) linkRow += '<p class="small mt10">Reversed by ' + link(t.reversedBy, 'the reversal entry') + '.</p>';
    if (t.reverses) linkRow += '<p class="small mt10">This reverses ' + link(t.reverses, 'the original entry') + '.</p>';
    var sign = t.direction === 'in' ? '+' : '−';
    var role = Y.entryRole(t);
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / ' + E(Y.kindLabel[t.kind] || 'Entry') + ' · ' + E(role) + '</p>' +
      '<h1 class="display">' + E(t.description || t.note || Y.categoryName(t.categoryId)) + '</h1></div>' +
      '<section class="card"><div class="grid-2"><div><div class="eyebrow">Amount</div>' + (showAmt ? Y.amountBlock(t.amount, t.currency, t.date, { prefix: sign, cls: t.direction === 'in' ? 'is-in' : 'is-out' }) : '<span class="muted">Private</span>') + '</div>' +
      '<div><div class="eyebrow">When</div><div>' + E(fmtDate(t.date)) + ' · ' + E(t.time || '') + '</div></div>' +
      '<div><div class="eyebrow">Category</div><div>' + E(Y.categoryName(t.categoryId)) + '</div></div>' +
      '<div><div class="eyebrow">Account</div><div><a href="#/account/' + E(t.accountId) + '">' + E(Y.accountName(t.accountId)) + '</a> · ' + E(t.currency) + '</div></div>' +
      '<div><div class="eyebrow">Payment</div><div>' + E(t.payment || '—') + '</div></div>' +
      '<div><div class="eyebrow">Recorded by</div><div>' + E(Y.memberName(t.memberId)) + '</div></div></div>' + linkRow + '</section>' +
      (showAmt ? '<section class="card mt14"><h2 class="h-card-title">Currency detail</h2>' + currencyDetail(t) + '</section>' : '') +
      '<section class="card mt14"><h2 class="h-card-title">History</h2>' + Y.txHistoryHtml(t) + '</section>' +
      '<section class="mt14">' + edit + '</section>' + reverse;
  };

  /* ---------- budgets: the carried amount is shown plainly on the plan's page ---------- */
  var budgetPage = S.budget;
  S.budget = function (id) {
    var html = budgetPage(id), b = Y.find(Y.state.data.budgets, id);
    if (!b) return html;
    var L = Y.budgetLedger(b);
    var note = !b.rollover ? '<p class="small muted">Unused money expires at the end of each month.</p>' :
      '<p class="small">' + (L.carryIn > 0 ? 'Includes <strong>' + E(Y.moneyIn(L.carryIn, Y.cur())) + '</strong> carried in from last month.' : 'Nothing is carried in yet. Unused money from a finished month carries forward.') + ' Overspending is never carried.</p>';
    return html + '<section class="card mt14" aria-labelledby="bd-carry"><h2 class="h-card-title" id="bd-carry">This month’s allowance</h2><dl class="facts"><dt>Planned</dt><dd>' + E(Y.moneyIn(b.amount, Y.cur())) + '</dd><dt>Carried in</dt><dd>' + E(Y.moneyIn(L.carryIn, Y.cur())) + '</dd><dt>Allowance</dt><dd>' + E(Y.moneyIn(L.allowance, Y.cur())) + '</dd><dt>Spent</dt><dd>' + E(Y.moneyIn(L.spent, Y.cur())) + '</dd></dl>' + note + '</section>';
  };

  /* ---------- correction and reversal actions ---------- */
  Y.submitTxEdit = function (form, message) {
    var id = form.getAttribute('data-id');
    var date = form.querySelector('#tx-date').value;
    if (!date || date > Y.isoToday()) return message(form, 'error', 'Choose today or an earlier date.');
    var res = Y.correctTransaction(id, {
      description: form.querySelector('#tx-desc').value.trim().slice(0, 120),
      categoryId: form.querySelector('#tx-cat').value,
      merchant: form.querySelector('#tx-merchant').value.trim().slice(0, 80),
      recurring: form.querySelector('#tx-recurring').checked,
      payment: form.querySelector('#tx-pay').value,
      date: date,
      time: form.querySelector('#tx-time').value || undefined,
      notes: (form.querySelector('#tx-notes').value || '').trim().slice(0, 300)
    }, form.querySelector('#tx-reason').value);
    if (res.error) return message(form, 'error', res.error);
    Y.flash(res.changed ? 'Corrections saved. The earlier details are kept in the history.' : 'Nothing has changed yet.');
    return Y.go('#/transaction/' + id);
  };

  Y.reverseSheet = function (id) {
    var t = Y.find(Y.state.data.transactions, id);
    if (!t) return '';
    return '<h2 class="sheet-title" id="sheet-title">Reverse this entry?</h2>' +
      '<p class="small muted">This adds an opposite entry of ' + E(Y.moneyIn(t.amount, t.currency)) + ' to ' + E(Y.accountName(t.accountId)) + '. The original stays. The two cancel out in totals and balances, and you can reverse an entry only once.</p>' +
      '<div class="field mt10"><label for="rev-date">Reversal date</label><input class="input" id="rev-date" type="date" min="' + E(t.date) + '" max="' + E(Y.isoToday()) + '" value="' + E(Y.isoToday()) + '"></div>' +
      '<div class="field"><label for="rev-reason">Reason (optional)</label><input class="input" id="rev-reason" type="text" maxlength="160" placeholder="For example: duplicate entry"></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="reverse-do" data-id="' + E(id) + '">Reverse entry</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep it</button></div>';
  };

  /* ---------- Master Currency change: the full review, before anything changes ---------- */
  S.masterConfirm = function (code) {
    var r = Y.masterChangeReview(code);
    var meta = Y.currencyMeta(code);
    var rows = r.rows.map(function (x) {
      var kind = x.kind === 'budget' ? 'Budget' : x.kind === 'goal' ? 'Savings target' : 'Spending plan';
      var to = x.to === null ? '<span class="error-text">Can’t convert safely</span>' : E(Y.moneyIn(x.to, code));
      return '<li><span class="small muted">' + E(kind) + ' · ' + E(x.name) + '</span><div class="plan-line"><span class="small muted">' + E(Y.moneyIn(x.from, r.from)) + '</span><span>' + to + '</span></div></li>';
    }).join('');
    var block = r.blockers.length ? '<div class="notice is-warning mt10"><p class="small">These can’t be converted safely yet, so the change is paused. Nothing has changed: ' + E(r.blockers.join(', ')) + '.</p></div>' : '';
    return '<h2 class="sheet-title" id="sheet-title">Change to ' + E(meta.code) + '?</h2>' +
      '<p class="small muted">From <strong>' + E(r.from) + '</strong> to <strong>' + E(r.to) + '</strong> (' + E(meta.name) + ').</p>' +
      '<div class="notice mt10"><p class="small"><strong>What stays exactly as it is:</strong> every entry keeps its original amount, currency, date and the exchange rate recorded then (' + E(r.entries) + ' entries across ' + E(r.accounts) + ' accounts).' +
      (r.unresolvedEntries ? ' ' + E(r.unresolvedEntries) + ' entries have no rate to ' + E(r.to) + ' and will not be included in totals until one exists.' : '') + '</p></div>' +
      '<p class="small muted mt10"><strong>What is shown in ' + E(r.to) + ':</strong> account balances and goal progress use today’s reference rate. Past totals use the rate for each entry’s date. Plans and targets are converted at today’s reference rate, and the earlier amount is kept in their history.</p>' +
      (rows ? '<h3 class="h-card-title mt14">Plans and targets</h3><ul class="stack">' + rows + '</ul>' : '') + block +
      '<div class="checkbox mt14"><input id="master-ack" type="checkbox"' + (r.blockers.length ? ' disabled' : '') + '><div><label for="master-ack">I understand the household will be reported in ' + E(r.to) + ' and original entries stay unchanged.</label></div></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="master-confirm" data-id="' + E(code) + '"' + (r.blockers.length ? ' disabled' : '') + '>Change Master Currency</button>' +
      '<button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep ' + E(Y.cur()) + '</button></div>';
  };
})();
