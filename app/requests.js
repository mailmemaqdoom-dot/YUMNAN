/* YUMNAN Phase 5: money requests, temporary floats and settlements. Domain rules only; screens live in screens-requests.js.
   Lifecycle: Submitted → Under review → Approved / Partially approved / Rejected (clarification may pause it).
   Money movement, kept apart on purpose:
   - Approval is a decision. It moves no money.
   - Disbursement moves money from a household account into a temporary float account (a transfer, not an expense).
   - Accepted settlement entries become expenses (household requests) or personal spending (personal allocations),
     recorded once, from the float account.
   - Returned money moves from the float account back to an account (a transfer).
   Outstanding float = disbursed − accepted settlements − confirmed returns. It always equals the float account balance.
   Frontend demonstration, saved on this device. Real enforcement needs the backend. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.REQ_TYPES = [
    ['household', 'Household expense'], ['personal', 'Personal allocation'], ['float', 'Temporary float'],
    ['emergency', 'Emergency requirement'], ['other', 'Other']
  ];
  Y.REQ_PAY_METHODS = ['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Other'];
  // Stage keys, in the order a reviewer works through them.
  Y.REQ_STAGE = {
    new: 'New', review: 'Under review', clarify: 'Information requested', awaiting: 'Approved, awaiting disbursement',
    partdisb: 'Part disbursed', settle: 'Awaiting settlement', settled: 'Settled', rejected: 'Not approved', cancelled: 'Cancelled'
  };

  function todayISO() { return Y.isoToday(); }
  // Calendar arithmetic on ISO dates, in UTC so no local time zone can shift a day.
  Y.shiftDays = function (iso, n) {
    var t = Date.parse(iso + 'T00:00:00Z') + n * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  };
  function amountOf(r) { return r.amountMinor; }
  function sum(list, f) { return list.reduce(function (s, x) { return s + f(x); }, 0); }
  function clip(s, n) { return String(s || '').trim().slice(0, n); }

  /* ---------- state, migration and seeding ---------- */
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    if (!d.requestRules) d.requestRules = { limitMinor: null, categories: null, thresholdMinor: null, advanceDays: null, settlementDays: null };
    if (!d.moneyRequests) d.moneyRequests = seedRequests(d);
    if (!d.requestNotices) d.requestNotices = [];
    return d;
  };
  // Demonstration household only: a few requests in every stage, built from the demo records.
  function seedRequests(d) {
    if (!(Y.find(d.accounts, 'acc-current') && Y.find(d.members, 'm2') && Y.find(d.members, 'm3'))) return [];
    var today = todayISO(), ago = function (n) { return Y.shiftDays(today, -n); };
    var list = [
      req({ id: 'rq-demo-new', memberId: 'm3', type: 'household', title: 'Vegetables for the week', purpose: 'Weekly vegetables and fruit', categoryId: 'grp-food', amountMinor: 120000, currency: 'INR', requestedOn: ago(1), requiredBy: ago(-2), payMethod: 'Cash', status: 'submitted' }),
      req({ id: 'rq-demo-clarify', memberId: 'm3', type: 'emergency', title: 'Medical requirement', purpose: 'Doctor visit and tests', categoryId: 'cat-medical', amountMinor: 350000, currency: 'INR', requestedOn: ago(3), requiredBy: ago(-1), payMethod: 'Bank transfer', status: 'clarify',
        clarifications: [{ id: 'cl1', at: ago(2), by: 'm1', text: 'Please share the doctor’s estimate.', response: null }] }),
      req({ id: 'rq-demo-rejected', memberId: 'm3', type: 'personal', title: 'Cash for a personal purchase', purpose: 'Small personal item', categoryId: 'grp-personal', amountMinor: 100000, currency: 'INR', requestedOn: ago(9), requiredBy: null, payMethod: 'Cash', status: 'rejected',
        decision: { by: 'm1', at: ago(8), note: 'Please use the household cash for this.', conditions: '', override: null } })
    ];
    // The history is what the app itself would have written, so the demonstration reads the same as a live household.
    list.forEach(function (r) { r.history.push({ at: r.requestedOn, by: r.memberId, byName: '', action: 'submitted', note: 'Request submitted.' }); });
    list[1].history.push({ at: ago(2), by: 'm1', byName: '', action: 'clarify', note: 'Please share the doctor’s estimate.' });
    list[2].history.push({ at: ago(8), by: 'm1', byName: '', action: 'rejected', note: 'Please use the household cash for this.' });
    return list;
  }
  function req(o) {
    return Object.assign({ parentId: null, approvedMinor: 0, decision: null, disbursements: [], floatAccountId: null, entries: [], returns: [],
      settlement: { status: 'open', closedAt: null, closedBy: null, override: null, unresolvedMinor: 0 }, clarifications: [], history: [], createdAt: o.requestedOn || todayISO(), purpose: '', requiredBy: null }, o);
  }

  Y.reqById = function (id) { return Y.find(Y.state.data.moneyRequests, id); };
  Y.reqsAll = function () { return Y.state.data.moneyRequests; };
  Y.reqRules = function () { return Y.state.data.requestRules; };

  /* ---------- permissions: every check asks here ---------- */
  Y.canRaiseRequest = function (m) { var x = m || Y.me(); return Y.activeMember(x) && x.role !== 'Viewer'; };
  Y.canDisburseRequests = function (m) { return Y.hasCap('disburseRequests', m || Y.me()); };
  Y.canOverrideRequests = function (m) { var x = m || Y.me(); return Y.activeMember(x) && x.role === 'Owner'; };
  Y.canSeeRequests = function (m) { return Y.canReviewRequests(m) || Y.canRaiseRequest(m); };
  Y.canSeeRequest = function (r, m) { var x = m || Y.me(); return Y.canReviewRequests(x) || (r.memberId === x.id && Y.canRaiseRequest(x)); };
  Y.canEditRequestRules = function (m) { return Y.canOverrideRequests(m); };

  /* ---------- calculations: pure functions of the stored records ---------- */
  Y.reqDisbursed = function (r) { return sum(r.disbursements, amountOf); };
  Y.reqAccepted = function (r) { return sum(r.entries.filter(function (e) { return e.status === 'accepted'; }), amountOf); };
  Y.reqReturned = function (r) { return sum(r.returns.filter(function (x) { return x.status === 'confirmed'; }), amountOf); };
  Y.reqPendingEntries = function (r) { return sum(r.entries.filter(function (e) { return e.status === 'submitted'; }), amountOf); };
  Y.reqPendingReturns = function (r) { return sum(r.returns.filter(function (x) { return x.status === 'submitted'; }), amountOf); };
  // Money the member still holds according to the records. Negative would mean more was accepted than received.
  Y.reqOutstanding = function (r) { return Y.reqDisbursed(r) - Y.reqAccepted(r) - Y.reqReturned(r); };
  Y.reqUnreturned = function (r) { return Math.max(0, Y.reqOutstanding(r) - Y.reqPendingReturns(r)); };
  Y.reqLeftToDisburse = function (r) { return Math.max(0, r.approvedMinor - Y.reqDisbursed(r)); };
  Y.reqLastDisbursedOn = function (r) { return r.disbursements.length ? r.disbursements.map(function (x) { return x.date; }).sort().slice(-1)[0] : null; };
  Y.reqSettleBy = function (r) {
    var days = Y.reqRules().settlementDays, last = Y.reqLastDisbursedOn(r);
    if (!days || !last) return null;
    return Y.shiftDays ? Y.shiftDays(last, days) : null;
  };
  Y.reqIsOverdue = function (r) {
    if (!(r.settlement.status === 'open' && Y.reqDisbursed(r) > 0)) return false;
    var by = Y.reqSettleBy(r);
    if (!by || by >= todayISO()) return false;
    return Y.reqOutstanding(r) > 0 || Y.reqPendingEntries(r) > 0 || Y.reqPendingReturns(r) > 0;
  };
  // One stage per request, for the screens and the filters.
  Y.reqStage = function (r) {
    if (r.status === 'cancelled') return 'cancelled';
    if (r.status === 'rejected') return 'rejected';
    if (r.status === 'submitted') return 'new';
    if (r.status === 'review') return 'review';
    if (r.status === 'clarify') return 'clarify';
    if (r.settlement.status === 'closed') return 'settled';
    var d = Y.reqDisbursed(r);
    if (d === 0) return 'awaiting';
    if (d < r.approvedMinor) return 'partdisb';
    return 'settle';
  };
  Y.reqStageLabel = function (r) {
    var s = Y.reqStage(r);
    if (s === 'settle' && Y.reqIsOverdue(r)) return 'Settlement overdue';
    if (s === 'awaiting' && r.status === 'partial') return 'Partly approved, awaiting disbursement';
    return Y.REQ_STAGE[s];
  };

  /* ---------- money in the household currency, at each request’s own date ---------- */
  Y.reqMaster = function (minor, currency, date) { return Y.convert(minor, currency, Y.cur(), date); };
  Y.reqTotals = function (list) {
    var t = { requested: 0, approved: 0, disbursed: 0, outstanding: 0, awaitingSettlement: 0, unreturned: 0, overdue: 0, overdueCount: 0, decisions: 0, unresolved: 0 };
    list.forEach(function (r) {
      var add = function (key, minor) {
        if (!minor) return;
        var v = Y.reqMaster(minor, r.currency, r.requestedOn);
        if (v === null) { t.unresolved += 1; return; }
        t[key] += v;
      };
      if (r.status !== 'cancelled') add('requested', r.amountMinor);
      if (r.status === 'approved' || r.status === 'partial') add('approved', r.approvedMinor);
      add('disbursed', Y.reqDisbursed(r));
      if (r.settlement.status === 'open' || Y.reqOutstanding(r) > 0) {
        if (Y.reqOutstanding(r) > 0) add('outstanding', Y.reqOutstanding(r));
        add('awaitingSettlement', Y.reqPendingEntries(r));
        add('unreturned', Y.reqUnreturned(r));
      }
      if (['submitted', 'review', 'clarify'].indexOf(r.status) >= 0) t.decisions += 1;
      if (Y.reqIsOverdue(r)) { t.overdueCount += 1; add('overdue', Y.reqOutstanding(r)); }
    });
    return t;
  };

  /* ---------- rules: disabled unless the Owner sets them ---------- */
  function ruleViolations(v, cat) {
    var rules = Y.reqRules(), out = [];
    var master = Y.reqMaster(v.amountMinor, v.currency, v.requestedOn);
    if (rules.limitMinor && master !== null && master > rules.limitMinor) out.push('limit');
    if (rules.categories && rules.categories.length && rules.categories.indexOf(Y.categoryRoot(cat)) < 0) out.push('category');
    return out;
  }
  Y.reqRuleText = {
    limit: 'It is over the household’s request limit. Ask for a smaller amount or split it.',
    category: 'This category isn’t open to requests under the household’s rules.',
    threshold: 'This is above the approval threshold, so only the Owner can decide it.'
  };

  /* ---------- raising requests ---------- */
  Y.reqValidate = function (v) {
    var e = {}, rules = Y.reqRules(), today = todayISO();
    if (!v.title) e.title = 'Give the request a short title.';
    if (!(v.amountMinor > 0)) e.amount = 'Enter an amount greater than zero, for example 1 or 3000.';
    if (Y.REQ_TYPES.every(function (t) { return t[0] !== v.type; })) e.type = 'Choose what kind of request this is.';
    if (!v.categoryId || !Y.find(Y.state.data.categories, v.categoryId)) e.category = 'Choose a category.';
    if (v.payMethod && Y.REQ_PAY_METHODS.indexOf(v.payMethod) < 0) e.payMethod = 'Choose a payment method.';
    if (!v.requestedOn) e.requestedOn = 'Choose the date you are asking.';
    if (v.requiredBy && v.requiredBy < v.requestedOn) e.requiredBy = 'The required-by date can’t be before the request date.';
    if (v.requiredBy && rules.advanceDays !== null && rules.advanceDays !== undefined && v.requiredBy > Y.shiftDays(today, rules.advanceDays)) e.requiredBy = 'Requests can be raised up to ' + rules.advanceDays + ' days before the required date.';
    if (!e.amount && Y.CURRENCY_CODES.indexOf(v.currency) < 0) e.currency = 'Choose a currency.';
    if (!e.amount && !e.category) {
      var viol = ruleViolations(v, v.categoryId);
      if (viol.indexOf('limit') >= 0) e.amount = Y.reqRuleText.limit;
      if (viol.indexOf('category') >= 0) e.category = Y.reqRuleText.category;
    }
    if (v.parentId) {
      var p = Y.reqById(v.parentId);
      if (!p || p.memberId !== v.memberId) e.parent = 'The original request isn’t yours to add to.';
      else if (['approved', 'partial'].indexOf(p.status) < 0 || p.settlement.status !== 'open') e.parent = 'Only an open, approved request can be added to.';
    }
    return e;
  }
  Y.reqRaise = function (v) {
    var m = Y.me();
    if (!Y.canRaiseRequest(m)) return { error: 'Your role can’t raise money requests.' };
    if (!Y.householdOpen()) return { error: 'This household is closed, so nothing can be requested.' };
    v.memberId = m.id; // the requester is always the person acting, never a value from the form
    var errors = Y.reqValidate(v);
    if (Object.keys(errors).length) return { error: Object.keys(errors).map(function (k) { return errors[k]; })[0], errors: errors };
    var r = req({ id: Y.uid('rq-'), parentId: v.parentId || null, memberId: m.id, type: v.type, title: clip(v.title, 80), purpose: clip(v.purpose, 300),
      categoryId: v.categoryId, amountMinor: v.amountMinor, currency: v.currency, requestedOn: v.requestedOn, requiredBy: v.requiredBy || null,
      payMethod: v.payMethod || 'Bank transfer', status: 'submitted', createdAt: todayISO() });
    Y.state.data.moneyRequests.unshift(r);
    event(r, 'submitted', v.parentId ? 'Additional request raised, linked to an earlier request.' : 'Request submitted.');
    notify(r, 'submitted', 'New request: ' + r.title + ', ' + Y.moneyIn(r.amountMinor, r.currency) + ' from ' + m.name + '.', 'reviewers');
    Y.persist();
    return { ok: true, request: r };
  };

  /* ---------- history and notices ---------- */
  function event(r, action, note) {
    r.history.push({ at: todayISO(), by: Y.me().id, byName: Y.me().name, action: action, note: clip(note, 300) });
  }
  function notify(r, kind, text, audience) {
    Y.state.data.requestNotices.unshift({ id: Y.uid('nt-'), requestId: r.id, memberId: audience === 'reviewers' ? null : r.memberId, audience: audience, kind: kind, text: text, at: todayISO(), readBy: [] });
  }
  // In-app notices only. Nothing is emailed, texted or pushed.
  Y.reqNoticesFor = function (m) {
    var who = m || Y.me();
    return Y.state.data.requestNotices.filter(function (n) {
      return n.audience === 'reviewers' ? Y.canReviewRequests(who) : n.memberId === who.id;
    });
  };
  Y.reqMarkRead = function (id) {
    var n = Y.find(Y.state.data.requestNotices, id);
    if (n && n.readBy.indexOf(Y.me().id) < 0) n.readBy.push(Y.me().id);
  };
  // Overdue notices are written once per request, when a reviewer or the member next looks at the requests.
  Y.reqSyncOverdue = function () {
    var d = Y.state.data;
    d.moneyRequests.forEach(function (r) {
      if (!Y.reqIsOverdue(r)) return;
      var seen = d.requestNotices.some(function (n) { return n.requestId === r.id && n.kind === 'overdue'; });
      if (!seen) notify(r, 'overdue', 'Settlement overdue for “' + r.title + '”. ' + Y.moneyIn(Y.reqOutstanding(r), r.currency) + ' is still with the member.', 'both');
    });
  };

  /* ---------- decisions ---------- */
  Y.reqDecide = function (id, v) {
    var r = Y.reqById(id), me = Y.me();
    if (!r) return { error: 'That request isn’t in this household.' };
    if (!Y.canReviewRequests(me)) return { error: 'Your role can’t decide money requests.' };
    if (['submitted', 'review', 'clarify'].indexOf(r.status) < 0) return { error: 'This request has already been decided.' };
    var note = clip(v.note, 300);
    if (v.decision === 'review') { r.status = 'review'; event(r, 'review', 'Review started.'); Y.persist(); return { ok: true }; }
    if (v.decision === 'clarify') {
      if (note.length < 3) return { error: 'Say what you need, so the member can answer it.' };
      r.status = 'clarify';
      r.clarifications.push({ id: Y.uid('cl-'), at: todayISO(), by: me.id, text: note, response: null });
      event(r, 'clarify', note); notify(r, 'clarify', 'More information is needed for “' + r.title + '”: ' + note, 'member');
      Y.persist(); return { ok: true };
    }
    if (v.decision === 'reject') {
      if (note.length < 3) return { error: 'Give a reason, so the member knows what to change.' };
      r.status = 'rejected';
      r.decision = { by: me.id, at: todayISO(), note: note, conditions: '', override: null };
      event(r, 'rejected', note); notify(r, 'rejected', '“' + r.title + '” was not approved. ' + note, 'member');
      Y.persist(); return { ok: true };
    }
    if (v.decision === 'approve' || v.decision === 'partial') {
      var amt = v.amountMinor === undefined || v.amountMinor === null ? r.amountMinor : v.amountMinor;
      if (!(amt > 0) || amt > r.amountMinor) return { error: 'The approved amount must be more than zero and no more than the amount requested.', field: 'amount' };
      if (amt < r.amountMinor && v.decision !== 'partial') return { error: 'Choose “Partial approval” to approve less than the amount requested.', field: 'amount' };
      var master = Y.reqMaster(amt, r.currency, r.requestedOn);
      var rules = Y.reqRules(), problems = ruleViolations({ amountMinor: amt, currency: r.currency, requestedOn: r.requestedOn }, r.categoryId);
      if (rules.thresholdMinor && master !== null && master > rules.thresholdMinor && !Y.isOwner()) return { error: Y.reqRuleText.threshold };
      var override = null;
      if (problems.length) {
        if (!Y.canOverrideRequests(me)) return { error: problems.map(function (p) { return Y.reqRuleText[p]; })[0] };
        var reason = clip(v.overrideReason, 200);
        if (reason.length < 3) return { error: 'The Owner must give a reason to approve past a household rule.', field: 'overrideReason' };
        override = { reason: reason, by: me.id, at: todayISO(), rules: problems };
      }
      r.approvedMinor = amt;
      r.status = amt === r.amountMinor ? 'approved' : 'partial';
      r.decision = { by: me.id, at: todayISO(), note: note, conditions: clip(v.conditions, 240), override: override };
      event(r, r.status, (amt === r.amountMinor ? 'Approved in full.' : 'Partly approved: ' + Y.moneyIn(amt, r.currency) + ' of ' + Y.moneyIn(r.amountMinor, r.currency) + '.') + (override ? ' Owner override: ' + override.reason : ''));
      notify(r, r.status, (r.status === 'approved' ? '“' + r.title + '” was approved for ' : '“' + r.title + '” was partly approved: ') + Y.moneyIn(amt, r.currency) + '.', 'member');
      Y.persist(); return { ok: true };
    }
    return { error: 'Unknown decision.' };
  };
  Y.reqRespond = function (id, text) {
    var r = Y.reqById(id), me = Y.me();
    if (!r || r.memberId !== me.id) return { error: 'You can only answer your own requests.' };
    if (r.status !== 'clarify') return { error: 'Nothing is waiting for an answer on this request.' };
    var t = clip(text, 300);
    if (t.length < 2) return { error: 'Write a short answer for the reviewer.' };
    var open = r.clarifications.filter(function (c) { return c.response === null; }).slice(-1)[0];
    if (open) open.response = t;
    r.status = 'submitted';
    event(r, 'responded', t);
    notify(r, 'responded', 'Answer added to “' + r.title + '”: ' + t, 'reviewers');
    Y.persist(); return { ok: true };
  };
  Y.reqCancel = function (id) {
    var r = Y.reqById(id), me = Y.me();
    if (!r) return { error: 'That request isn’t in this household.' };
    if (r.memberId !== me.id && !Y.isOwner()) return { error: 'You can only cancel your own requests.' };
    if (['submitted', 'review', 'clarify'].indexOf(r.status) < 0) return { error: 'Only a request that is still waiting can be cancelled.' };
    r.status = 'cancelled'; event(r, 'cancelled', 'Cancelled by ' + me.name + '. Nothing was recorded.');
    Y.persist(); return { ok: true };
  };

  /* ---------- disbursement: a transfer into the float account, never an expense ---------- */
  Y.reqFloatAccount = function (r) { return r.floatAccountId ? Y.find(Y.state.data.accounts, r.floatAccountId) : null; };
  function ensureFloat(r) {
    var acc = Y.reqFloatAccount(r);
    if (acc) return acc;
    var member = Y.find(Y.state.data.members, r.memberId);
    acc = { id: Y.uid('acc-'), name: 'Float · ' + (member ? member.name : 'Member') + ' · ' + r.title.slice(0, 30), type: 'Cash', currency: r.currency,
      opening: 0, status: 'active', notes: 'Temporary float for a money request. Closed when settled.', owner: r.memberId, floatFor: r.id };
    Y.state.data.accounts.push(acc);
    r.floatAccountId = acc.id;
    return acc;
  }
  Y.reqDisburse = function (id, v) {
    var r = Y.reqById(id);
    if (!r) return { error: 'That request isn’t in this household.' };
    if (!Y.canDisburseRequests()) return { error: 'Your role can’t record money handed out.' };
    if (['approved', 'partial'].indexOf(r.status) < 0) return { error: 'Only an approved request can be disbursed.' };
    if (r.settlement.status !== 'open') return { error: 'This request is already settled.' };
    var amt = v.amountMinor;
    if (!(amt > 0)) return { error: 'Enter the amount handed over, greater than zero.', field: 'amount' };
    var left = Y.reqLeftToDisburse(r);
    if (amt > left) return { error: 'Only ' + Y.moneyIn(left, r.currency) + ' is left to disburse on this request. More needs an additional request approved first.', field: 'amount' };
    if (!v.date || v.date > todayISO()) return { error: 'The disbursement date can’t be in the future.', field: 'date' };
    var src = Y.find(Y.state.data.accounts, v.accountId);
    if (!src || src.status === 'archived') return { error: 'Choose an active account to pay from.', field: 'account' };
    if (src.currency !== r.currency) return { error: 'Pay from an account in ' + r.currency + ', the currency of this request.', field: 'account' };
    if (Y.accountBalance(src.id) < amt) return { error: 'That account has ' + Y.moneyIn(Y.accountBalance(src.id), src.currency) + '. Choose another account or a smaller amount.', field: 'amount' };
    var fl = ensureFloat(r);
    var tr = { id: Y.uid('x'), date: v.date, from: { type: 'account', id: src.id }, to: { type: 'account', id: fl.id }, sentCur: r.currency, sentAmount: amt,
      recvCur: r.currency, recvAmount: amt, fee: 0, rate: 1, src: 'same', note: 'Float for: ' + r.title, requestId: r.id };
    Y.state.data.transfers.push(tr);
    var disb = { id: Y.uid('dsb-'), amountMinor: amt, date: v.date, accountId: src.id, floatAccountId: fl.id, transferId: tr.id, method: clip(v.method, 40) || 'Bank transfer',
      recipient: clip(v.recipient, 60), reference: clip(v.reference, 60), notes: clip(v.notes, 240), at: todayISO(), by: Y.me().id };
    r.disbursements.push(disb);
    event(r, 'disbursed', 'Disbursed ' + Y.moneyIn(amt, r.currency) + ' from ' + src.name + '.');
    notify(r, 'disbursed', Y.moneyIn(amt, r.currency) + ' was handed over for “' + r.title + '”. Record what you spend and return the rest.', 'member');
    Y.persist(); return { ok: true, disbursement: disb };
  };

  /* ---------- settlement: members report what they spent; reviewers accept or reject each entry ---------- */
  Y.reqSubmitEntry = function (id, v) {
    var r = Y.reqById(id), me = Y.me();
    if (!r || r.memberId !== me.id) return { error: 'You can only settle your own requests.' };
    if (r.settlement.status !== 'open' || Y.reqDisbursed(r) === 0) return { error: 'Nothing has been received on this request yet.' };
    if (!(v.amountMinor > 0)) return { error: 'Enter the amount you spent, greater than zero.', field: 'amount' };
    if (!v.date || v.date > todayISO()) return { error: 'The date can’t be in the future.', field: 'date' };
    if (!v.categoryId || !Y.find(Y.state.data.categories, v.categoryId)) return { error: 'Choose a category for this expense.', field: 'category' };
    var open = Y.reqOutstanding(r) - Y.reqPendingEntries(r) - Y.reqPendingReturns(r);
    if (v.amountMinor > open) return { error: 'This is more than the ' + Y.moneyIn(open, r.currency) + ' you still have to account for.', field: 'amount' };
    var e = { id: Y.uid('se-'), amountMinor: v.amountMinor, date: v.date, categoryId: v.categoryId, method: clip(v.method, 40) || 'Cash',
      description: clip(v.description, 120), status: 'submitted', note: '', txId: null, at: todayISO() };
    r.entries.push(e);
    event(r, 'entry', 'Spent ' + Y.moneyIn(e.amountMinor, r.currency) + ': ' + (e.description || Y.categoryName(e.categoryId)) + '.');
    notify(r, 'settlement', me.name + ' submitted ' + Y.moneyIn(e.amountMinor, r.currency) + ' of spending for “' + r.title + '”.', 'reviewers');
    Y.persist(); return { ok: true, entry: e };
  };
  // Accepting records exactly one transaction, from the float account. A second accept is refused.
  Y.reqAcceptEntry = function (id, entryId) {
    var r = Y.reqById(id), e = r && Y.find(r.entries, entryId);
    if (!r || !e) return { error: 'That entry isn’t on this request.' };
    if (!Y.canReviewRequests()) return { error: 'Your role can’t review settlements.' };
    if (e.status !== 'submitted') return { error: 'This entry has already been decided.' };
    if (e.txId) return { error: 'This entry is already recorded.' };
    var fl = Y.reqFloatAccount(r);
    if (!fl) return { error: 'The float account for this request is missing.' };
    if (e.amountMinor > Y.reqOutstanding(r)) return { error: 'Accepting this would be more than was received. The extra needs an additional request.' };
    var personal = r.type === 'personal';
    var t = { id: Y.uid('t'), date: e.date, time: '12:00', accountId: fl.id, currency: r.currency, direction: 'out', amount: e.amountMinor,
      categoryId: e.categoryId, note: e.description || r.title, description: e.description || r.title, notes: '', memberId: r.memberId,
      kind: personal ? 'adjustment' : 'expense', payment: e.method || 'Cash', attachment: false, requestId: r.id, entryId: e.id,
      fx: Y.fxSnapshot(e.amountMinor, r.currency, Y.cur(), e.date), status: 'posted', history: [], reversedBy: null, reverses: null,
      rec: { source: personal ? 'Accepted personal allocation spending' : 'Accepted float settlement', manual: true } };
    Y.state.data.transactions.push(t);
    e.status = 'accepted'; e.txId = t.id; e.decidedBy = Y.me().id; e.decidedAt = todayISO();
    event(r, 'accepted', 'Accepted: ' + Y.moneyIn(e.amountMinor, r.currency) + (personal ? ' as personal spending, not a household expense.' : ' as a household expense.'));
    notify(r, 'settlement-accepted', 'Accepted: ' + Y.moneyIn(e.amountMinor, r.currency) + ' for “' + r.title + '”.', 'member');
    Y.persist(); return { ok: true, transaction: t };
  };
  Y.reqDecideEntry = function (id, entryId, v) {
    var r = Y.reqById(id), e = r && Y.find(r.entries, entryId);
    if (!r || !e) return { error: 'That entry isn’t on this request.' };
    if (!Y.canReviewRequests()) return { error: 'Your role can’t review settlements.' };
    if (e.status !== 'submitted') return { error: 'This entry has already been decided.' };
    var note = clip(v.note, 240);
    if (note.length < 3) return { error: 'Explain what needs to change, so the member can fix it.' };
    e.status = v.decision === 'reject' ? 'rejected' : 'clarify';
    e.note = note; e.decidedBy = Y.me().id; e.decidedAt = todayISO();
    event(r, e.status, note);
    notify(r, 'settlement-rejected', (e.status === 'rejected' ? 'Not accepted: ' : 'More detail needed: ') + note, 'member');
    Y.persist(); return { ok: true };
  };
  // A member can answer a clarification on an entry by sending it again.
  Y.reqResubmitEntry = function (id, entryId, v) {
    var r = Y.reqById(id), e = r && Y.find(r.entries, entryId);
    if (!r || !e || r.memberId !== Y.me().id) return { error: 'You can only change your own entries.' };
    if (['rejected', 'clarify'].indexOf(e.status) < 0) return { error: 'This entry doesn’t need changing.' };
    e.amountMinor = v.amountMinor; e.date = v.date; e.categoryId = v.categoryId; e.description = clip(v.description, 120); e.status = 'submitted'; e.note = '';
    event(r, 'entry', 'Entry sent again: ' + Y.moneyIn(e.amountMinor, r.currency) + '.');
    Y.persist(); return { ok: true };
  };

  /* ---------- returned money: a transfer back from the float account, confirmed by a reviewer ---------- */
  Y.reqSubmitReturn = function (id, v) {
    var r = Y.reqById(id), me = Y.me();
    if (!r || r.memberId !== me.id) return { error: 'You can only return money on your own requests.' };
    if (r.settlement.status !== 'open' || Y.reqDisbursed(r) === 0) return { error: 'Nothing has been received on this request.' };
    if (!(v.amountMinor > 0)) return { error: 'Enter the amount you are returning, greater than zero.', field: 'amount' };
    var avail = Y.reqOutstanding(r) - Y.reqPendingReturns(r);
    if (v.amountMinor > avail) return { error: 'You only have ' + Y.moneyIn(avail, r.currency) + ' left to return.', field: 'amount' };
    if (!v.date || v.date > todayISO()) return { error: 'The date can’t be in the future.', field: 'date' };
    if (!Y.find(Y.state.data.accounts, v.accountId)) return { error: 'Choose where the money goes back to.', field: 'account' };
    var ret = { id: Y.uid('rt-'), amountMinor: v.amountMinor, date: v.date, accountId: v.accountId, method: clip(v.method, 40) || 'Cash', note: clip(v.note, 240), status: 'submitted', txId: null, at: todayISO() };
    r.returns.push(ret);
    event(r, 'return', 'Returning ' + Y.moneyIn(ret.amountMinor, r.currency) + ' for confirmation.');
    notify(r, 'return', me.name + ' is returning ' + Y.moneyIn(ret.amountMinor, r.currency) + ' for “' + r.title + '”.', 'reviewers');
    Y.persist(); return { ok: true, ret: ret };
  };
  Y.reqConfirmReturn = function (id, retId) {
    var r = Y.reqById(id), ret = r && Y.find(r.returns, retId);
    if (!r || !ret) return { error: 'That return isn’t on this request.' };
    if (!Y.canReviewRequests()) return { error: 'Your role can’t confirm returned money.' };
    if (ret.status !== 'submitted') return { error: 'This return has already been decided.' };
    if (ret.amountMinor > Y.reqOutstanding(r)) return { error: 'More is being returned than the records show. Check the entries first.' };
    var fl = Y.reqFloatAccount(r), dest = Y.find(Y.state.data.accounts, ret.accountId);
    if (!fl || !dest || dest.currency !== r.currency) return { error: 'The return account must use the currency of this request.' };
    var tr = { id: Y.uid('x'), date: ret.date, from: { type: 'account', id: fl.id }, to: { type: 'account', id: dest.id }, sentCur: r.currency, sentAmount: ret.amountMinor,
      recvCur: r.currency, recvAmount: ret.amountMinor, fee: 0, rate: 1, src: 'same', note: 'Returned from float: ' + r.title, requestId: r.id };
    Y.state.data.transfers.push(tr);
    ret.status = 'confirmed'; ret.txId = tr.id; ret.decidedBy = Y.me().id; ret.decidedAt = todayISO();
    event(r, 'returned', 'Confirmed return of ' + Y.moneyIn(ret.amountMinor, r.currency) + '.');
    notify(r, 'returned', 'Your return of ' + Y.moneyIn(ret.amountMinor, r.currency) + ' was confirmed for “' + r.title + '”.', 'member');
    Y.persist(); return { ok: true };
  };
  Y.reqRejectReturn = function (id, retId, note) {
    var r = Y.reqById(id), ret = r && Y.find(r.returns, retId);
    if (!r || !ret || !Y.canReviewRequests()) return { error: 'That return can’t be changed.' };
    if (ret.status !== 'submitted') return { error: 'This return has already been decided.' };
    var n = clip(note, 240);
    if (n.length < 3) return { error: 'Say why the return doesn’t match, so the member can check it.' };
    ret.status = 'rejected'; ret.note = n; ret.decidedBy = Y.me().id; ret.decidedAt = todayISO();
    event(r, 'return-rejected', n);
    notify(r, 'return-rejected', 'A return on “' + r.title + '” wasn’t confirmed: ' + n, 'member');
    Y.persist(); return { ok: true };
  };

  /* ---------- closing a settlement ---------- */
  Y.reqCloseSettlement = function (id, override) {
    var r = Y.reqById(id);
    if (!r || !Y.canReviewRequests()) return { error: 'Your role can’t close settlements.' };
    if (r.settlement.status !== 'open') return { error: 'This settlement is already closed.' };
    if (Y.reqPendingEntries(r) || Y.reqPendingReturns(r)) return { error: 'Decide the pending entries and returns first.' };
    var left = Y.reqOutstanding(r), reason = clip(override && override.reason, 200);
    if (left !== 0 && !(Y.canOverrideRequests() && reason.length >= 3)) {
      return { error: left > 0 ? 'Money is still with the member. Confirm the return before closing, or the Owner can close with a reason.' : 'More was accepted than received. Check the entries before closing.' };
    }
    r.settlement = { status: 'closed', closedAt: todayISO(), closedBy: Y.me().id, override: left !== 0 ? { reason: reason, by: Y.me().id, at: todayISO() } : null, unresolvedMinor: left };
    var fl = Y.reqFloatAccount(r);
    if (fl && Y.accountBalance(fl.id) === 0) fl.status = 'archived';
    event(r, 'closed', left === 0 ? 'Settlement closed. Everything is accounted for.' : 'Closed by the Owner with ' + Y.moneyIn(left, r.currency) + ' unreturned. Reason: ' + reason);
    notify(r, 'closed', 'The settlement for “' + r.title + '” is closed.', 'member');
    Y.persist(); return { ok: true };
  };

  /* ---------- filtering for the reviewer list ---------- */
  Y.reqFilter = function (list, f) {
    return list.filter(function (r) {
      if (f.member && r.memberId !== f.member) return false;
      if (f.stage && Y.reqStage(r) !== f.stage && !(f.stage === 'overdue' && Y.reqIsOverdue(r))) return false;
      if (f.category && Y.categoryRoot(r.categoryId) !== f.category) return false;
      if (f.from && r.requestedOn < f.from) return false;
      if (f.to && r.requestedOn > f.to) return false;
      var m = Y.reqMaster(r.amountMinor, r.currency, r.requestedOn);
      if (f.min && m !== null && m < f.min) return false;
      if (f.max && m !== null && m > f.max) return false;
      return true;
    });
  };
  Y.reqsForMember = function (memberId) { return Y.reqsAll().filter(function (r) { return r.memberId === memberId; }); };
  Y.reqsVisible = function () { return Y.reqsAll().filter(function (r) { return Y.canSeeRequest(r); }); };
})();
