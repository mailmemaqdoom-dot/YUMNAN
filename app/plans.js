/* YUMNAN Household Spending Plans (Phase 11). Calculation and rules only; screens are in screens-plans.js.

   Three separate ideas, kept separate on purpose:
   - Household Budget: the household’s overall plan (budgets.js, unchanged).
   - Spending Plan: an allocation for one member, for a period, with rules about where it can be used.
   - Actual expenses: transactions on household accounts. The only thing that counts as spending.

   Rules that protect the books:
   - A plan is a policy record. Creating, changing, approving or carrying forward a plan never creates a
     transaction and never changes an account balance.
   - Usage is calculated from existing transactions every time. Nothing is stored twice, so an expense
     can only be counted once, and an edit or reversal is reflected automatically.
   - An expense that needs approval is not a transaction until the Owner approves it. Approval records
     exactly one expense, linked to the request. A rejected or cancelled request records nothing.
   - Carry-forward changes the next period’s allowance only. It never touches balances or transactions.
   - Frontend demonstration only. Real authorisation requires the future backend. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.PLAN_PERIODS = { weekly: 'Every week', monthly: 'Every month', custom: 'Custom dates' };
  Y.PLAN_STATUS = { draft: 'Draft', active: 'Active', paused: 'Paused', completed: 'Completed' };
  Y.REQUEST_STATUS = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Not approved', cancelled: 'Cancelled' };
  Y.CATEGORY_MODES = { all: 'Any expense category', permitted: 'Only these categories', restricted: 'Any category except these' };
  Y.APPROVAL_POLICY = { none: 'No approval needed', all: 'Approval for every expense', above: 'Approval above an amount' };

  /* ---------- dates: calendar days only, no time zones ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function addMonths(iso, k) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + k, d = +iso.slice(8, 10);
    var yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
    return yy + '-' + pad2(mm + 1) + '-' + pad2(Math.min(d, last));
  }
  function periodStart(plan, k) {
    if (plan.periodType === 'weekly') return Y.addDays(plan.start, 7 * k);
    if (plan.periodType === 'monthly') return addMonths(plan.start, k);
    return plan.start;
  }
  function periodEnd(plan, k) {
    if (plan.periodType === 'custom') return plan.end;
    return Y.addDays(periodStart(plan, k + 1), -1);
  }
  // Which period a calendar day falls in. -1 before the plan starts.
  Y.planIndexOf = function (plan, day) {
    if (day < plan.start) return -1;
    if (plan.periodType === 'custom') return 0;
    if (plan.periodType === 'weekly') return Math.floor((Y.dayNumber(day) - Y.dayNumber(plan.start)) / 7);
    var k = Y.monthsBetween(plan.start, day);
    while (k > 0 && periodStart(plan, k) > day) k--;
    while (periodStart(plan, k + 1) <= day) k++;
    return k;
  };

  /* ---------- terms: changes are logged with the day they take effect, so history keeps its own terms ---------- */
  Y.planTermsAt = function (plan, day) {
    var log = plan.termsLog || [], chosen = log[0];
    log.forEach(function (e) { if (e.from <= day && (!chosen || e.from >= chosen.from)) chosen = e; });
    return chosen.terms;
  };

  /* ---------- usage: calculated from transactions, once, every time ---------- */
  function covered(categoryId, terms) {
    if (terms.categoryMode === 'permitted') return terms.categories.indexOf(categoryId) >= 0;
    if (terms.categoryMode === 'restricted') return terms.categories.indexOf(categoryId) < 0;
    return true;
  }
  Y.planCovers = covered;
  // Spending in the period. Covered categories count against the allocation; other categories are shown separately.
  Y.planUsageIn = function (plan, from, to) {
    var terms = Y.planTermsAt(plan, from), out = { spent: 0, byCategory: {}, outside: 0, count: 0 };
    Y.state.data.transactions.forEach(function (t) {
      if (t.memberId !== plan.memberId || t.date < from || t.date > to) return;
      if (t.kind !== 'expense' && t.kind !== 'refund') return;
      var v = Y.txMaster(t) * (t.kind === 'refund' ? -1 : 1);
      if (!covered(t.categoryId, terms)) { out.outside += v; return; }
      out.spent += v;
      out.byCategory[t.categoryId] = (out.byCategory[t.categoryId] || 0) + v;
      out.count++;
    });
    return out;
  };

  /* ---------- the ledger: periods, carry-forward and what remains, computed in one pass ---------- */
  Y.planLedger = function (plan, today) {
    today = today || Y.isoToday();
    var ref = plan.status === 'completed' && plan.completedAt ? plan.completedAt : today;
    var lastK = Y.planIndexOf(plan, ref), periods = [], carry = 0;
    for (var k = 0; k <= lastK; k++) {
      var s = periodStart(plan, k), e = periodEnd(plan, k);
      var terms = Y.planTermsAt(plan, s), u = Y.planUsageIn(plan, s, e);
      var closed = e < today || plan.status === 'completed';
      var allowance = terms.amount + carry, remaining = allowance - u.spent, unused = Math.max(0, remaining);
      var p = {
        k: k, start: s, end: e, terms: terms, carryIn: carry, allowance: allowance,
        overallCap: terms.overallLimit + carry, spent: u.spent, remaining: remaining, unused: unused,
        carryOut: closed && plan.carry ? unused : 0,
        expired: closed && !plan.carry ? unused : 0,
        byCategory: u.byCategory, outside: u.outside, count: u.count,
        isCurrent: plan.status !== 'completed' && s <= today && today <= e,
        closed: closed
      };
      periods.push(p);
      carry = p.carryOut;
    }
    var current = periods.filter(function (p) { return p.isCurrent; })[0] || null;
    var next = null;
    if (plan.periodType !== 'custom' && (plan.status === 'active' || plan.status === 'paused') && lastK + 1 >= 0) {
      next = { start: periodStart(plan, lastK + 1), end: periodEnd(plan, lastK + 1) };
    }
    return { periods: periods, current: current, next: next, ended: plan.periodType === 'custom' && plan.end < today };
  };

  /* ---------- the rule check for one expense: a single decision that every entry point uses ---------- */
  Y.planPlanFor = function (memberId) {
    return Y.state.data.plans.filter(function (p) { return p.memberId === memberId && (p.status === 'active' || p.status === 'paused'); })[0] || null;
  };
  // Decides what happens to an expense: record it, send it for approval, or block it. Read-only.
  Y.planGate = function (plan, input) {
    var today = Y.isoToday();
    var master = Y.convert(input.amountMinor, input.currency, Y.cur(), input.date);
    if (!plan || plan.status === 'draft' || plan.status === 'completed') return { action: 'record', planId: null, reasons: [] };
    if (master === null) return { action: 'block', reasons: ['rate'] };
    if (plan.status === 'paused') return { action: 'block', reasons: ['paused'] };
    var L = Y.planLedger(plan, today);
    var p = L.periods.filter(function (x) { return x.start <= input.date && input.date <= x.end; })[0];
    if (!p || !p.isCurrent) return { action: 'record', planId: plan.id, reasons: [], note: 'outside-current-period' };
    var terms = p.terms, cat = input.categoryId;
    if (!covered(cat, terms)) return { action: 'block', reasons: [terms.categoryMode === 'permitted' ? 'not-permitted' : 'excluded'] };
    var exceeds = [];
    var limit = terms.categoryLimits && terms.categoryLimits[cat];
    if (limit !== undefined && (p.byCategory[cat] || 0) + master > limit) exceeds.push('category-limit');
    if (p.spent + master > p.overallCap) exceeds.push('overall-limit');
    if (exceeds.length && !terms.mayExceed) return { action: 'block', reasons: exceeds };
    if (exceeds.length && terms.exceedNeedsApproval) return { action: 'request', planId: plan.id, reasons: exceeds.concat(['exceeds']), master: master };
    if (terms.approvalPolicy === 'all' || (terms.approvalPolicy === 'above' && master > terms.approvalAbove)) {
      return { action: 'request', planId: plan.id, reasons: ['approval'], master: master };
    }
    return { action: 'record', planId: plan.id, reasons: [], over: exceeds.length > 0, master: master };
  };

  // Plain-language reasons. Friendly and factual; never judgemental.
  Y.planReasonText = function (code) {
    return ({
      paused: 'Spending under this plan is paused. Ask the Owner to resume it.',
      'not-permitted': 'This category isn’t part of your plan. Ask the Owner if you need it added.',
      excluded: 'This category is set aside from your plan.',
      'category-limit': 'This would go over the limit for this category this period.',
      'overall-limit': 'This would go over your plan for this period.',
      approval: 'Your plan asks for the Owner’s approval before this is recorded.',
      exceeds: 'This goes beyond your plan, so the Owner has to approve it.',
      rate: 'There is no demonstration rate for this currency, so the amount can’t be checked against your plan.'
    })[code] || 'This needs a look from the Owner.';
  };

  /* ---------- requests: waiting for approval until decided. An approved request records exactly one expense. ---------- */
  Y.planRequestNew = function (plan, input, gate) {
    var r = {
      id: Y.uid('rq-'), planId: plan.id, memberId: plan.memberId, status: 'pending', createdAt: Y.isoToday(),
      amountMinor: input.amountMinor, currency: input.currency, accountId: input.accountId, categoryId: input.categoryId,
      date: input.date, reason: (input.reason || '').slice(0, 160), reasons: gate.reasons || [], masterMinor: gate.master || null,
      transactionId: null, decidedAt: null, decidedBy: null, decisionNote: ''
    };
    Y.state.data.planRequests.unshift(r);
    return r;
  };
  Y.planRequestsFor = function (memberId) {
    return Y.state.data.planRequests.filter(function (r) { return !memberId || r.memberId === memberId; });
  };
  // Records the expense for an approved request. Refuses if a transaction already exists, so it can only happen once.
  Y.planRecordApproved = function (req) {
    var acc = Y.find(Y.state.data.accounts, req.accountId);
    var t = {
      id: Y.uid('t'), date: req.date, time: '12:00', accountId: req.accountId, currency: req.currency, direction: 'out',
      amount: req.amountMinor, categoryId: req.categoryId, note: req.reason || 'Approved spending', description: req.reason || 'Approved spending',
      notes: '', memberId: req.memberId, kind: 'expense', payment: 'Bank transfer', attachment: false, planId: req.planId, requestId: req.id,
      fx: Y.fxSnapshot(req.amountMinor, req.currency, Y.cur(), req.date), status: 'posted', history: [], reversedBy: null, reverses: null,
      rec: { source: 'Approved spending request', manual: true }
    };
    if (acc && acc.currency !== req.currency) return null;
    Y.state.data.transactions.push(t);
    req.transactionId = t.id;
    return t;
  };
  // Owner decision. Only pending requests can be decided. Returns { ok } or { error }.
  Y.planDecide = function (requestId, decision, note) {
    var r = Y.find(Y.state.data.planRequests, requestId);
    if (!r) return { error: 'That request isn’t in this household.' };
    if (r.status !== 'pending') return { error: 'This request has already been decided.' };
    if (!Y.canReviewRequests()) return { error: 'Your role can’t decide spending requests.' };
    if (decision === 'approve') {
      var acc = Y.find(Y.state.data.accounts, r.accountId);
      if (!acc || acc.status === 'archived') return { error: 'The account for this request is no longer active. Reject it or ask the member to resend.' };
      if (r.transactionId) return { error: 'An expense is already recorded for this request.' };
      if (!Y.planRecordApproved(r)) return { error: 'The expense couldn’t be recorded in the account’s currency.' };
      r.status = 'approved';
    } else if (decision === 'reject') {
      r.status = 'rejected';
    } else {
      return { error: 'Unknown decision.' };
    }
    r.decidedAt = Y.isoToday(); r.decidedBy = Y.me().id; r.decisionNote = (note || '').trim().slice(0, 160);
    return { ok: true, request: r };
  };
  Y.planCancelRequest = function (requestId) {
    var r = Y.find(Y.state.data.planRequests, requestId);
    if (!r || r.status !== 'pending') return { error: 'Only a request that is still waiting can be cancelled.' };
    if (!Y.isOwner() && r.memberId !== Y.me().id) return { error: 'You can only cancel your own requests.' };
    r.status = 'cancelled'; r.decidedAt = Y.isoToday(); r.decidedBy = Y.me().id;
    return { ok: true, request: r };
  };

  /* ---------- validation: conflicting configurations are explained, not silently fixed ---------- */
  Y.planValidate = function (v) {
    var e = {}, cur = Y.cur(), d = Y.state.data;
    if (!Y.find(d.members, v.memberId)) e.member = 'Choose a member of this household.';
    if (!(v.amountMinor > 0)) e.amount = 'Enter the total allocation, greater than zero, in ' + cur + '.';
    var overall = v.overallMinor > 0 ? v.overallMinor : v.amountMinor;
    if (v.overallMinor !== null && v.overallMinor !== undefined && v.overallMinor !== '' && !(v.overallMinor > 0)) e.overall = 'The overall limit must be greater than zero.';
    else if (overall > v.amountMinor) e.overall = 'The overall limit can’t be more than the total allocation.';
    if (['weekly', 'monthly', 'custom'].indexOf(v.periodType) < 0) e.period = 'Choose how often the allocation renews.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.start || '')) e.start = 'Choose the first day of the allocation.';
    if (v.periodType === 'custom') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.end || '')) e.end = 'Choose the last day of the allocation.';
      else if (v.end < v.start) e.end = 'The end date must be on or after the start date.';
    }
    var terms = { amount: v.amountMinor, overallLimit: overall, categoryMode: v.categoryMode || 'all', categories: [], categoryLimits: {},
      mayExceed: !!v.mayExceed, exceedNeedsApproval: !!v.exceedNeedsApproval, approvalPolicy: v.approvalPolicy || 'none', approvalAbove: v.approvalAbove || 0 };
    if (['all', 'permitted', 'restricted'].indexOf(terms.categoryMode) < 0) e.categoryMode = 'Choose which categories the allocation covers.';
    if (terms.categoryMode !== 'all') {
      terms.categories = (v.categories || []).filter(function (c) { var k = Y.find(d.categories, c); return k && k.kind === 'out'; });
      if (!terms.categories.length) e.categories = 'Choose at least one expense category.';
    }
    if (terms.categoryMode === 'permitted') {
      var sum = 0;
      terms.categories.forEach(function (c) {
        var lim = v.limits && v.limits[c];
        if (lim === undefined || lim === null || lim === '') return;
        if (!(lim > 0)) { e.limits = 'Each category limit must be greater than zero.'; return; }
        if (lim > overall) e.limits = 'A category limit can’t be more than the overall limit.';
        terms.categoryLimits[c] = lim; sum += lim;
      });
      if (!e.limits && sum > overall) {
        e.limits = 'The category limits add up to ' + Y.moneyIn(sum, cur) + ', which is more than the ' + Y.moneyIn(overall, cur) + ' overall limit. Lower a limit or raise the overall limit.';
      }
    }
    if (terms.approvalPolicy === 'above' && !(terms.approvalAbove > 0)) e.approval = 'Enter the amount above which approval is needed.';
    if (['none', 'all', 'above'].indexOf(terms.approvalPolicy) < 0) e.approval = 'Choose when approval is needed.';
    return { errors: e, terms: terms };
  };
  // Only one active or paused plan per member per household.
  Y.planConflict = function (memberId, exceptId) {
    return Y.state.data.plans.some(function (p) { return p.id !== exceptId && p.memberId === memberId && (p.status === 'active' || p.status === 'paused'); });
  };

  Y.planSave = function (v, id) {
    var check = Y.planValidate(v);
    var d = Y.state.data, today = Y.isoToday();
    if (Object.keys(check.errors).length) return { errors: check.errors };
    var plan = id ? Y.find(d.plans, id) : null;
    if (plan && plan.status === 'completed') return { errors: { member: 'A completed plan can’t be changed. Start a new one instead.' } };
    if (!plan) {
      plan = { id: Y.uid('pl-'), memberId: v.memberId, status: 'draft', periodType: v.periodType, start: v.start, end: v.periodType === 'custom' ? v.end : null,
        carry: !!v.carry, completedAt: null, createdAt: today, note: (v.note || '').trim().slice(0, 160), termsLog: [{ from: v.start, terms: check.terms }] };
      d.plans.push(plan);
    } else {
      plan.memberId = v.memberId; plan.carry = !!v.carry; plan.note = (v.note || '').trim().slice(0, 160);
      if (plan.status === 'draft') {
        plan.periodType = v.periodType; plan.start = v.start; plan.end = v.periodType === 'custom' ? v.end : null;
        plan.termsLog = [{ from: v.start, terms: check.terms }];
      } else {
        // Running plan: the period stays, and the new terms apply from today (or the start, if later).
        var from = v.start > today ? v.start : today;
        plan.termsLog = plan.termsLog.filter(function (e) { return e.from !== from; });
        plan.termsLog.push({ from: from, terms: check.terms });
        plan.termsLog.sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
      }
      plan.updatedAt = today;
    }
    return { plan: plan };
  };

  // Status changes. Each returns { ok } or { error } and never touches a transaction.
  Y.planSetStatus = function (id, to) {
    var p = Y.find(Y.state.data.plans, id);
    if (!p) return { error: 'That plan isn’t in this household.' };
    var from = p.status, allowed = {
      draft: ['active'], active: ['paused', 'completed'], paused: ['active', 'completed'], completed: []
    };
    if ((allowed[from] || []).indexOf(to) < 0) return { error: 'This plan can’t move from ' + Y.PLAN_STATUS[from].toLowerCase() + ' to ' + Y.PLAN_STATUS[to].toLowerCase() + '.' };
    if (to === 'active' && Y.planConflict(p.memberId, p.id)) return { error: 'This member already has an active plan. Pause or complete it first.' };
    p.status = to;
    if (to === 'completed') p.completedAt = Y.isoToday();
    return { ok: true, plan: p };
  };
  Y.planDiscard = function (id) {
    var d = Y.state.data, p = Y.find(d.plans, id);
    if (!p || p.status !== 'draft') return { error: 'Only a draft can be discarded. Running plans are completed, so their history stays.' };
    d.plans = d.plans.filter(function (x) { return x.id !== id; });
    return { ok: true };
  };

  /* ---------- summaries used by several screens ---------- */
  Y.planState = function (plan, L) {
    if (plan.status === 'draft') return 'draft';
    if (plan.status === 'paused') return 'paused';
    if (plan.status === 'completed') return 'completed';
    if (L.ended) return 'ended';
    var c = L.current;
    if (!c) return 'active';
    if (c.spent > c.overallCap || Object.keys(c.terms.categoryLimits || {}).some(function (k) { return (c.byCategory[k] || 0) > c.terms.categoryLimits[k]; })) return 'exceeded';
    if (c.allowance > 0 && c.spent / c.allowance >= 0.8) return 'near';
    return 'active';
  };
  Y.planPending = function (planId) {
    return Y.state.data.planRequests.filter(function (r) { return r.planId === planId && r.status === 'pending'; });
  };

  /* ---------- the Maple Court demonstration: consistent with its existing transactions ---------- */
  function mapleSeed(d) {
    if (!Y.find(d.members, 'm3') || !Y.find(d.transactions, 't4') || !Y.find(d.members, 'm2')) return { plans: [], requests: [] };
    var cp = Y.monthPrefix(), day = function (n) { return cp + '-' + pad2(n); };
    var riya = {
      id: 'pl-riya', memberId: 'm3', status: 'active', periodType: 'monthly', start: day(1), end: null, carry: false, completedAt: null,
      createdAt: day(1), note: 'Everyday spending, kept calm and simple.',
      termsLog: [{ from: day(1), terms: {
        amount: 1500000, overallLimit: 1500000, categoryMode: 'permitted',
        categories: ['cat-eating', 'cat-transport', 'cat-groceries', 'cat-other'],
        categoryLimits: { 'cat-eating': 300000, 'cat-transport': 150000, 'cat-groceries': 600000, 'cat-other': 100000 },
        mayExceed: false, exceedNeedsApproval: false, approvalPolicy: 'above', approvalAbove: 100000
      } }]
    };
    var sam = {
      id: 'pl-sam', memberId: 'm2', status: 'active', periodType: 'weekly', start: '2026-11-02', end: null, carry: true, completedAt: null,
      createdAt: '2026-11-02', note: 'A weekly allowance for day-to-day household costs.',
      termsLog: [{ from: '2026-11-02', terms: {
        amount: 1000000, overallLimit: 1000000, categoryMode: 'restricted', categories: ['cat-school', 'cat-medical'],
        categoryLimits: {}, mayExceed: true, exceedNeedsApproval: false, approvalPolicy: 'none', approvalAbove: 0
      } }]
    };
    var requests = [
      { id: 'rq-riya-1', planId: 'pl-riya', memberId: 'm3', status: 'approved', createdAt: day(7), amountMinor: 45000, currency: 'INR', accountId: 'acc-cash',
        categoryId: 'cat-eating', date: day(8), reason: 'Lunch out with a friend', reasons: ['approval'], masterMinor: 45000, transactionId: 't4',
        decidedAt: day(8), decidedBy: 'm1', decisionNote: '' },
      { id: 'rq-riya-2', planId: 'pl-riya', memberId: 'm3', status: 'rejected', createdAt: day(19), amountMinor: 500000, currency: 'INR', accountId: 'acc-cash',
        categoryId: 'cat-other', date: day(20), reason: 'Concert tickets', reasons: ['approval'], masterMinor: 500000, transactionId: null,
        decidedAt: day(21), decidedBy: 'm1', decisionNote: 'A lovely idea for next month. Let’s plan it in then.' },
      { id: 'rq-riya-3', planId: 'pl-riya', memberId: 'm3', status: 'pending', createdAt: day(27), amountMinor: 90000, currency: 'INR', accountId: 'acc-cash',
        categoryId: 'cat-other', date: day(27), reason: 'Secondhand books for school', reasons: ['approval'], masterMinor: 90000, transactionId: null,
        decidedAt: null, decidedBy: null, decisionNote: '' },
      { id: 'rq-riya-4', planId: 'pl-riya', memberId: 'm3', status: 'cancelled', createdAt: day(11), amountMinor: 350000, currency: 'INR', accountId: 'acc-cash',
        categoryId: 'cat-other', date: day(12), reason: 'New shoes', reasons: ['approval'], masterMinor: 350000, transactionId: null,
        decidedAt: day(12), decidedBy: 'm3', decisionNote: '' }
    ];
    // Link the existing transactions that this plan covers, without copying them.
    var link = function (id, planId) { var t = Y.find(d.transactions, id); if (t) t.planId = planId; };
    link('t4', 'pl-riya'); link('t5', 'pl-riya'); link('t8', 'pl-riya'); link('t11', 'pl-riya');
    link('t2', 'pl-sam'); link('t12', 'pl-sam');
    var t4 = Y.find(d.transactions, 't4'); if (t4) t4.requestId = 'rq-riya-1';
    return { plans: [riya, sam], requests: requests };
  }
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    if (!d.plans || !d.planRequests) {
      var seeded = mapleSeed(d);
      d.plans = d.plans || seeded.plans;
      d.planRequests = d.planRequests || seeded.requests;
    }
    return d;
  };
})();
