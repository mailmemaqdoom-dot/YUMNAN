/* YUMNAN central financial calculation (Phase 12). The one place that decides what counts, how much, and when.
   Screens read these functions; they never add up transactions themselves.

   Principles:
   - One financial event is recorded once. A reversal is a separate, linked entry that cancels the original.
     Original + reversal = nothing, so an event is never counted twice and is never erased.
   - Only posted entries count. Requests waiting for approval are not entries at all.
   - Historical values use the exchange-rate snapshot stored on each entry when it was recorded. Reference
     rates change over time; a snapshot does not. Balances and goal progress are point-in-time values and use
     today’s reference rate, and the screens label them that way.
   - Amounts are integer minor units. Each currency’s own decimal places are respected.
   - Frontend demonstration only. Browser-local records are not tamper-proof and are not audit evidence. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  /* ---------- eligibility and effects ---------- */
  Y.isPosted = function (t) { return (t.status || 'posted') === 'posted'; };
  Y.isReversal = function (t) { return t.kind === 'reversal'; };
  Y.isReversed = function (t) { return !!t.reversedBy; };

  // The value of an entry in the household Master Currency, from its snapshot when one matches the current master.
  Y.txMasterInfo = function (t) {
    var cur = Y.cur();
    if (t.fx && t.fx.master === cur && t.fx.amountMaster !== null && t.fx.amountMaster !== undefined) return { value: t.fx.amountMaster, source: 'snapshot' };
    var v = Y.convert(t.amount, t.currency, cur, t.date);
    if (v === null) return { value: 0, source: 'unresolved' };
    return { value: v, source: t.fx && t.fx.master === cur ? 'snapshot' : 'derived' };
  };
  Y.txMaster = function (t) { return Y.txMasterInfo(t).value; };

  // What an entry does to the household totals. Returns { group, value } or null. Reversals negate their original.
  Y.txEffect = function (t) {
    if (!t) return null;
    if (t.kind === 'reversal') {
      var o = Y.find(Y.state.data.transactions, t.reverses);
      var oe = o ? Y.txEffect(o) : null;
      return oe ? { group: oe.group, value: -oe.value } : null;
    }
    var v = Y.txMaster(t);
    if (t.kind === 'income') return { group: 'income', value: v };
    if (t.kind === 'expense') return { group: 'expense', value: v };
    if (t.kind === 'refund') return { group: 'expense', value: -v };
    if (t.kind === 'adjustment') return { group: 'adjust', value: t.direction === 'in' ? v : -v };
    return null;
  };

  // Exchange-rate snapshot taken when an entry is recorded. Unresolved when no reference rate exists.
  Y.fxSnapshot = function (amount, currency, master, date) {
    if (currency === master) return { master: master, rate: 1, amountMaster: amount, date: date, source: 'Same currency' };
    var r = Y.rate(currency, master, date);
    if (r === null) return { master: master, rate: null, amountMaster: null, date: date, source: 'unresolved' };
    return { master: master, rate: r, amountMaster: Y.convert(amount, currency, master, date), date: date, source: Y.RATE_PROVIDER };
  };

  /* ---------- totals ---------- */
  Y.flows = function (list, r) {
    var inc = 0, gross = 0, refunds = 0, adj = 0, count = 0;
    list.forEach(function (t) {
      if (!Y.isPosted(t) || !Y.inRange(t, r)) return;
      var e = Y.txEffect(t);
      if (!e) return;
      count++;
      if (e.group === 'income') inc += e.value;
      else if (e.group === 'expense') { if (e.value >= 0) gross += e.value; else refunds -= e.value; }
      else if (e.group === 'adjust') adj += e.value;
    });
    var expense = gross - refunds;
    return { income: inc, expense: expense, gross: gross, refunds: refunds, adjustments: adj, net: inc - expense, count: count };
  };
  Y.monthTotals = function (list) {
    var f = Y.flows(list, Y.monthRange(Y.monthPrefix()));
    return { income: f.income, expense: f.expense };
  };
  // Spending in a category, optionally for one member and one period. Reversals reduce it.
  Y.categorySpent = function (categoryId, r, memberId) {
    r = r || Y.monthRange(Y.monthPrefix());
    var s = 0;
    Y.state.data.transactions.forEach(function (t) {
      // A group's budget counts every subcategory beneath it.
      if (!t.categoryId || !Y.categoryCovers(t.categoryId, [categoryId]) || !Y.isPosted(t) || !Y.inRange(t, r)) return;
      if (memberId && t.memberId !== memberId) return;
      var e = Y.txEffect(t);
      if (e && e.group === 'expense') s += e.value;
    });
    return Math.max(0, s);
  };

  /* ---------- accounts: opening + every movement, in the account’s own currency ---------- */
  Y.accountLedger = function (id) {
    var d = Y.state.data, acc = Y.find(d.accounts, id);
    var out = { opening: acc ? acc.opening : 0, income: 0, expenses: 0, refunds: 0, reversals: 0, adjustments: 0, transfersIn: 0, transfersOut: 0, balance: 0 };
    d.transactions.forEach(function (t) {
      if (t.accountId !== id || !Y.isPosted(t)) return;
      var signed = t.direction === 'in' ? t.amount : -t.amount;
      if (t.kind === 'reversal') out.reversals += signed;
      else if (t.kind === 'income') out.income += signed;
      else if (t.kind === 'expense') out.expenses += signed;
      else if (t.kind === 'refund') out.refunds += signed;
      else if (t.kind === 'adjustment') out.adjustments += signed;
    });
    d.transfers.forEach(function (x) {
      if (x.to.type === 'account' && x.to.id === id) out.transfersIn += x.recvAmount;
      if (x.from.type === 'account' && x.from.id === id) out.transfersOut += x.sentAmount;
    });
    out.balance = out.opening + out.income + out.expenses + out.refunds + out.reversals + out.adjustments + out.transfersIn - out.transfersOut;
    return out;
  };
  Y.accountBalance = function (id) { return Y.accountLedger(id).balance; };

  /* ---------- budgets: calendar months, with optional rollover ---------- */
  Y.budgetLedger = function (b) {
    var today = Y.isoToday(), cur = today.slice(0, 7), start = (b.createdAt || today).slice(0, 7);
    var first = b.recurring ? start : cur;
    var periods = [], carry = 0, months = [];
    var span = Math.max(0, Y.monthsBetween(first, cur));
    for (var i = 0; i <= span; i++) months.push(Y.shiftMonth(cur, span - i));
    if (!b.recurring) months = [cur];
    months.forEach(function (mon) {
      var range = Y.monthRange(mon), closed = mon < cur;
      var spent = Y.categorySpent(b.categoryId, range, b.memberId || null);
      var allowance = b.amount + carry, unused = Math.max(0, allowance - spent);
      // Rollover starts in the month it was switched on, so old unrecorded months never carry money in.
      var rolls = closed && !!b.rollover && !!b.recurring && mon >= (b.rolloverFrom || start);
      periods.push({ month: mon, label: Y.monthName(mon), allowance: allowance, carryIn: carry, spent: spent, remaining: allowance - spent,
        unused: unused, carryOut: rolls ? unused : 0, expired: closed && !rolls ? unused : 0, closed: closed, isCurrent: mon === cur });
      carry = rolls ? unused : 0;
    });
    var current = periods[periods.length - 1];
    return { periods: periods, current: current, allowance: current.allowance, carryIn: current.carryIn, spent: current.spent, remaining: current.remaining };
  };
  Y.budgetAllowance = function (b) { return Y.budgetLedger(b).allowance; };
  Y.budgetSummary = function () {
    var planned = 0, allowance = 0, spent = 0, available = 0, carried = 0;
    Y.activeBudgets().forEach(function (b) {
      var L = Y.budgetLedger(b);
      planned += b.amount; allowance += L.allowance; spent += L.spent; carried += L.carryIn;
      available += Math.max(0, L.remaining);
    });
    return { budgeted: planned, allowance: allowance, carried: carried, spent: spent, available: available, pct: allowance ? Math.round(spent * 100 / allowance) : 0 };
  };

  /* ---------- spending plans use the same eligibility and effects ---------- */
  Y.planUsageIn = function (plan, from, to) {
    var terms = Y.planTermsAt(plan, from), out = { spent: 0, byCategory: {}, outside: 0, count: 0 };
    Y.state.data.transactions.forEach(function (t) {
      if (t.memberId !== plan.memberId || t.date < from || t.date > to || !Y.isPosted(t)) return;
      var e = Y.txEffect(t);
      if (!e || e.group !== 'expense') return;
      if (!Y.planCovers(t.categoryId, terms)) { out.outside += e.value; return; }
      out.spent += e.value;
      out.byCategory[t.categoryId] = (out.byCategory[t.categoryId] || 0) + e.value;
      out.count++;
    });
    return out;
  };

  /* ---------- reversals: linked, once only, reason and date recorded ---------- */
  Y.canReverse = function (t) {
    return !!t && Y.isPosted(t) && !Y.isReversal(t) && !Y.isReversed(t) && Y.canEditTx(t);
  };
  // Cancels a posted entry with a linked opposite entry. The original stays. Full reversal only.
  Y.reverseTransaction = function (id, opts) {
    var d = Y.state.data, t = Y.find(d.transactions, id);
    if (!t) return { error: 'That entry isn’t in this household.' };
    if (!Y.householdOpen()) return { error: 'This household is closed, so entries can’t be reversed.' };
    if (!Y.canEditTx(t)) return { error: 'Your role can’t reverse this entry.' };
    if (Y.isReversal(t)) return { error: 'A reversal can’t be reversed. Record a new entry instead.' };
    if (Y.isReversed(t)) return { error: 'This entry has already been reversed, so it can’t be reversed twice.' };
    if (!Y.isPosted(t)) return { error: 'Only posted entries are reversed.' };
    var date = (opts && opts.date) || Y.isoToday();
    if (date > Y.isoToday() || date < t.date) return { error: 'The reversal date must be today or later, and not before the original entry.' };
    var reason = ((opts && opts.reason) || '').trim().slice(0, 160);
    var r = {
      id: Y.uid('t'), date: date, time: '12:00', accountId: t.accountId, currency: t.currency,
      direction: t.direction === 'in' ? 'out' : 'in', amount: t.amount, categoryId: t.categoryId,
      note: 'Reversal of ' + (t.description || t.note || 'an entry'), description: 'Reversal', notes: reason,
      memberId: t.memberId, kind: 'reversal', reverses: t.id, reason: reason, status: 'posted', reversedBy: null,
      payment: t.payment, attachment: false, history: [], fx: t.fx ? JSON.parse(JSON.stringify(t.fx)) : null,
      rec: { source: 'Reversal of an earlier entry', manual: true }, planId: t.planId || null
    };
    d.transactions.push(r);
    t.reversedBy = r.id;
    t.history = (t.history || []).concat([{ type: 'reversed', at: Y.isoToday(), effectiveDate: date, relatedId: r.id, reason: reason, by: Y.me().id, byName: Y.me().name }]);
    return { ok: true, original: t, reversal: r };
  };

  /* ---------- corrections: changed details are kept in the history, never silently lost ---------- */
  Y.CORRECTABLE = { description: 'Description', categoryId: 'Category', payment: 'Payment method', date: 'Date', time: 'Time', notes: 'Notes', merchant: 'Merchant or shop', recurring: 'Recurring' };
  Y.correctTransaction = function (id, next, reason) {
    var t = Y.find(Y.state.data.transactions, id);
    if (!t) return { error: 'That entry isn’t in this household.' };
    if (!Y.householdOpen()) return { error: 'This household is closed, so entries can’t be changed.' };
    if (!Y.canEditTx(t)) return { error: 'Your role can’t change this entry.' };
    if (Y.isReversal(t) || Y.isReversed(t)) {
      // Money-relevant details of an entry that has been reversed must not move, or the two entries would disagree.
      var locked = ['categoryId', 'date'].filter(function (k) { return next[k] !== undefined && next[k] !== t[k]; });
      if (locked.length) return { error: 'This entry has been reversed, so its category and date can’t change. Reverse it again only if it was recorded in error.' };
    }
    var changes = {};
    var norm = function (v) { return v === null || v === undefined ? '' : v; };
    Object.keys(Y.CORRECTABLE).forEach(function (k) {
      if (k === 'recurring') { if (next[k] === undefined || !!next[k] === !!t[k]) return; }
      else if (next[k] === undefined || norm(next[k]) === norm(t[k])) return;
      changes[k] = { from: t[k] === undefined ? null : t[k], to: next[k] };
    });
    if (!Object.keys(changes).length) return { ok: true, changed: false, original: t };
    Object.keys(changes).forEach(function (k) { t[k] = next[k]; });
    if (changes.description) t.note = t.description;
    t.history = (t.history || []).concat([{ type: 'corrected', at: Y.isoToday(), changes: changes, reason: (reason || '').trim().slice(0, 160), by: Y.me().id, byName: Y.me().name }]);
    return { ok: true, changed: true, original: t };
  };
  // A readable summary of one history entry, for the activity list.
  Y.historyLines = function (h) {
    var who = h.byName ? 'Changed by ' + h.byName + ' on ' + Y.dateLabel(h.at) : 'Changed on ' + Y.dateLabel(h.at) + ' (the member is not recorded for this older change)';
    if (h.type === 'corrected') {
      return Object.keys(h.changes).map(function (k) {
        var from = Y.historyValue(k, h.changes[k].from), to = Y.historyValue(k, h.changes[k].to);
        return Y.CORRECTABLE[k] + ': ' + from + ' → ' + to;
      }).concat([who]);
    }
    if (h.type === 'reversed') return [(h.byName ? 'Reversed by ' + h.byName : 'Reversed') + ' on ' + Y.dateLabel(h.at)];
    return [];
  };
  Y.historyValue = function (field, v) {
    if (v === null || v === undefined || v === '') return '—';
    if (field === 'categoryId') return Y.categoryPath(v);
    if (field === 'recurring') return v ? 'Yes' : 'No';
    if (field === 'date') return Y.dateLabel(v);
    return String(v);
  };

  /* ---------- Master Currency change: review first, then convert with a recorded snapshot ---------- */
  // Everything that would change, and anything that cannot be converted safely. Read-only.
  Y.masterChangeReview = function (code) {
    var d = Y.state.data, old = d.household.currency, today = Y.isoToday();
    var rows = [], blockers = [];
    var conv = function (minor, what) {
      var v = Y.convert(minor, old, code, today);
      if (v === null) blockers.push(what);
      return v;
    };
    d.budgets.filter(function (b) { return b.status !== 'archived'; }).forEach(function (b) {
      var v = conv(b.amount, 'the budget for ' + Y.categoryName(b.categoryId));
      rows.push({ kind: 'budget', name: Y.categoryName(b.categoryId), from: b.amount, to: v });
    });
    d.goals.filter(function (g) { return g.target && g.status !== 'archived'; }).forEach(function (g) {
      var v = conv(g.target, 'the savings target “' + g.name + '”');
      rows.push({ kind: 'goal', name: g.name, from: g.target, to: v });
    });
    d.plans.filter(function (p) { return p.status !== 'completed'; }).forEach(function (p) {
      var terms = p.termsLog[p.termsLog.length - 1].terms, m = Y.find(d.members, p.memberId);
      var v = conv(terms.amount, 'the spending plan for ' + (m ? m.name : 'a member'));
      rows.push({ kind: 'plan', name: m ? m.name : 'Member', from: terms.amount, to: v });
    });
    var unresolvedEntries = d.transactions.filter(function (t) { return Y.convert(t.amount, t.currency, code, t.date) === null; }).length;
    return { from: old, to: code, rows: rows, blockers: blockers, unresolvedEntries: unresolvedEntries, entries: d.transactions.length, accounts: d.accounts.length };
  };
  // Applies the change only when every plan can be converted. Originals and entry snapshots are never overwritten.
  Y.applyMaster = function (code) {
    var d = Y.state.data, old = d.household.currency, today = Y.isoToday();
    if (code === old || !Y.currencyMeta(code)) return false;
    var review = Y.masterChangeReview(code);
    if (review.blockers.length) return { error: 'Some amounts can’t be converted safely yet: ' + review.blockers.join(', ') + '. Nothing was changed.' };
    var snap = function (value, amount) {
      return { at: today, from: old, to: code, original: amount, converted: value, rate: Y.rate(old, code, today), method: 'Reference rate on the day of the change' };
    };
    d.budgets.filter(function (b) { return b.status !== 'archived'; }).forEach(function (b) {
      var v = Y.convert(b.amount, old, code, today);
      b.masterHistory = (b.masterHistory || []).concat([snap(v, b.amount)]);
      b.amount = v;
    });
    d.goals.filter(function (g) { return g.target && g.status !== 'archived'; }).forEach(function (g) {
      var v = Y.convert(g.target, old, code, today);
      g.masterHistory = (g.masterHistory || []).concat([snap(v, g.target)]);
      g.target = v; g.currency = code;
    });
    d.plans.filter(function (p) { return p.status !== 'completed'; }).forEach(function (p) {
      var conv = function (m) { return m === null || m === undefined ? m : Y.convert(m, old, code, today); };
      var last = p.termsLog[p.termsLog.length - 1].terms;
      var t = Object.assign({}, last, { amount: conv(last.amount), overallLimit: conv(last.overallLimit), approvalAbove: conv(last.approvalAbove), categoryLimits: {} });
      Object.keys(last.categoryLimits || {}).forEach(function (c) { t.categoryLimits[c] = conv(last.categoryLimits[c]); });
      p.masterHistory = (p.masterHistory || []).concat([{ at: today, from: old, to: code, original: last.amount }]);
      p.termsLog.push({ from: today > p.start ? today : p.start, terms: t });
    });
    d.household.currency = code;
    d.activity.unshift({ when: 'Just now', text: 'Master Currency changed from ' + old + ' to ' + code + '. Entries keep their original amounts.' });
    return true;
  };

  /* ---------- migration: keep every existing value, add the new fields safely ---------- */
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    var master = d.household.currency;
    d.transactions.forEach(function (t) {
      if (!t.status) t.status = 'posted';
      if (t.history === undefined) t.history = [];
      if (t.reversedBy === undefined) t.reversedBy = null;
      if (t.reverses === undefined) t.reverses = null;
      if (!t.fx) t.fx = Y.fxSnapshot(t.amount, t.currency, master, t.date);
    });
    d.budgets.forEach(function (b) {
      if (b.rollover === undefined) b.rollover = false;
      // A budget with rollover already on but no start month begins carrying from now, never from its past.
      if (b.rollover && !b.rolloverFrom) b.rolloverFrom = Y.monthPrefix();
      if (b.masterHistory === undefined) b.masterHistory = [];
    });
    d.goals.forEach(function (g) { if (g.masterHistory === undefined) g.masterHistory = []; });
    d.plans.forEach(function (p) { if (p.masterHistory === undefined) p.masterHistory = []; });
    return d;
  };

  /* ---------- duplicate check for manual entries: same account, day, amount, kind and description ---------- */
  // Returns the entry this one would repeat, or null. Reversed or reversing entries never count as recorded.
  Y.findPossibleDuplicate = function (v) {
    var want = String(v.description || '').trim().toLowerCase();
    var hit = Y.state.data.transactions.filter(function (t) {
      return Y.isPosted(t) && !t.reversedBy && !t.reverses && t.kind !== 'reversal' &&
        t.accountId === v.accountId && t.date === v.date && t.amount === v.amount && t.kind === v.kind &&
        String(t.description || t.note || '').trim().toLowerCase() === want;
    });
    return hit[0] || null;
  };
})();
