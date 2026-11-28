/* YUMNAN Spending Plan screens (Phase 11). Owner management and each member’s own plan.
   Numbers come from plans.js; screens never calculate usage themselves. Frontend demonstration only. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function money(minor) { return Y.moneyIn(minor, Y.cur()); }
  function member(id) { return Y.find(Y.state.data.members, id); }
  function catName(id) { var c = Y.find(Y.state.data.categories, id); return c ? c.name : 'Other'; }
  function expenseCats() { return Y.state.data.categories.filter(function (c) { return c.kind === 'out'; }); }
  function periodText(plan) {
    var L = Y.planLedger(plan);
    if (!L.current) return plan.periodType === 'custom' ? Y.dateLabel(plan.start) + ' to ' + Y.dateLabel(plan.end) : '';
    return Y.dateLabel(L.current.start) + ' to ' + Y.dateLabel(L.current.end);
  }
  function periodKind(plan) { return Y.PLAN_PERIODS[plan.periodType]; }
  var STATE_LABEL = { draft: 'Draft', active: 'On track', near: 'Nearly used', exceeded: 'Over a limit', paused: 'Paused', completed: 'Completed', ended: 'Period completed' };
  var STATE_TONE = { draft: 'neutral', active: 'ok', near: 'warn', exceeded: 'over', paused: 'neutral', completed: 'neutral', ended: 'neutral' };
  function stateChip(state) {
    return '<span class="plan-chip plan-chip-' + (STATE_TONE[state] || 'neutral') + '">' + E(STATE_LABEL[state] || state) + '</span>';
  }
  var REQ_TONE = { pending: 'pending', approved: 'ok', rejected: 'neutral', cancelled: 'neutral' };
  function reqChip(status) { return '<span class="plan-chip plan-chip-' + REQ_TONE[status] + '">' + E(Y.REQUEST_STATUS[status]) + '</span>'; }
  function meter(spent, cap, label) {
    var pct = cap > 0 ? Math.max(0, Math.min(100, Math.round(spent * 100 / cap))) : 0;
    var over = cap > 0 && spent > cap;
    return '<div class="plan-meter' + (over ? ' is-over' : '') + '" role="img" aria-label="' + E(label) + '">' +
      '<span class="plan-meter-fill" data-pct="' + pct + '"></span></div>';
  }
  function bar(spent, cap) {
    var pct = cap > 0 ? Math.max(0, Math.min(100, Math.round(spent * 100 / cap))) : 0;
    return '<div class="plan-bar' + (cap > 0 && spent > cap ? ' is-over' : '') + '"><span data-pct="' + pct + '"></span></div>';
  }

  /* ---------- Owner: the plans area ---------- */
  Y.plansHouseholdCard = function () {
    if (Y.isOwner()) {
      var plans = Y.state.data.plans.filter(function (p) { return p.status === 'active' || p.status === 'paused'; });
      var pending = Y.state.data.planRequests.filter(function (r) { return r.status === 'pending'; }).length;
      return '<section class="card mt22" aria-labelledby="pl-home-title"><div class="card-head"><h2 class="h-card-title" id="pl-home-title">Spending plans</h2>' +
        '<a href="#/household/plans">Open</a></div><p class="small muted">' + plans.length + ' active · ' + pending + ' waiting for approval</p></section>';
    }
    var mine = Y.planPlanFor(Y.me().id) || Y.state.data.plans.filter(function (p) { return p.memberId === Y.me().id && p.status !== 'draft'; })[0];
    if (!mine) return '';
    return '<section class="card mt22" aria-labelledby="pl-home-title"><div class="card-head"><h2 class="h-card-title" id="pl-home-title">My spending plan</h2>' +
      '<a href="#/my-plan">Open</a></div><p class="small muted">See what is available and what is waiting for approval.</p></section>';
  };

  S.householdPlans = function () {
    if (!Y.canManagePlans()) return Y.unavailable('Spending plans are managed by the Owner', 'You can see your own plan under My spending plan.');
    var d = Y.state.data, plans = d.plans;
    var pending = d.planRequests.filter(function (r) { return r.status === 'pending'; });
    var decided = d.planRequests.filter(function (r) { return r.status !== 'pending'; }).slice(0, 5);
    var cards = plans.map(function (p) {
      var m = member(p.memberId), L = Y.planLedger(p), c = L.current, st = Y.planState(p, L);
      var cap = c ? c.allowance : p.termsLog[p.termsLog.length - 1].terms.amount;
      var spent = c ? c.spent : 0;
      var pend = Y.planPending(p.id).length;
      var line = c ? money(Math.max(0, cap - spent)) + ' left of ' + money(cap) : (p.status === 'draft' ? 'Not started yet' : 'No current period');
      return '<a class="card plan-card" href="#/household/plans/' + E(p.id) + '"><div class="plan-card-head">' + Y.memberAvatar(m, 'md') +
        '<div class="list-main"><div class="list-title">' + E(m ? m.name : 'Member') + '</div><div class="small muted">' + E(m ? m.role : '') + ' · ' + E(periodKind(p)) + '</div></div>' + stateChip(st) + '</div>' +
        (p.status === 'draft' ? '' : meter(spent, cap, 'Used so far')) +
        '<div class="plan-line"><span>' + E(line) + '</span>' + (pend ? '<span class="plan-chip plan-chip-pending">' + pend + ' waiting</span>' : '') + '</div>' +
        '<div class="small muted">' + E(periodText(p) || 'Starts ' + Y.dateLabel(p.start)) + '</div></a>';
    }).join('');
    var reqRow = function (r) {
      var m = member(r.memberId);
      return '<div class="plan-req"><div class="list-main"><div class="list-title">' + E(money(r.amountMinor)) + ' · ' + E(catName(r.categoryId)) + '</div>' +
        '<div class="small muted">' + E(m ? m.name : 'Member') + ' · ' + E(Y.dateLabel(r.date)) + (r.reason ? ' · ' + E(r.reason) : '') + '</div>' +
        '<div class="small muted">' + E(r.reasons.map(Y.planReasonText).join(' ')) + '</div></div>' +
        '<div class="plan-req-actions"><button class="btn btn-primary btn-small" type="button" data-action="request-approve" data-id="' + E(r.id) + '">Approve</button>' +
        '<button class="btn btn-secondary btn-small" type="button" data-action="request-reject" data-id="' + E(r.id) + '">Not now</button></div></div>';
    };
    var decidedRow = function (r) {
      var m = member(r.memberId);
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(money(r.amountMinor)) + ' · ' + E(catName(r.categoryId)) + '</div>' +
        '<div class="small muted">' + E(m ? m.name : 'Member') + ' · ' + E(Y.dateLabel(r.date)) + (r.decisionNote ? ' · ' + E(r.decisionNote) : '') + '</div></div>' + reqChip(r.status) + '</li>';
    };
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household">Household</a> / Spending plans</p><h1 class="display">Spending plans</h1>' +
      '<p>Give each person an allocation for a set period, and say where it can be used. Plans never change account balances.</p></div>' +
      '<div class="row-wrap mt10"><a class="btn btn-primary btn-small" href="#/household/plans/new">Create a plan</a></div>' +
      '<section class="mt18" aria-labelledby="pl-wait"><h2 class="h-card-title" id="pl-wait">Waiting for approval</h2>' +
      (pending.length ? '<div class="stack mt10">' + pending.map(reqRow).join('') + '</div>' : '<p class="small muted mt10">Nothing is waiting. Approval requests appear here.</p>') + '</section>' +
      '<section class="mt22" aria-labelledby="pl-all"><h2 class="h-card-title" id="pl-all">Plans</h2>' +
      (cards ? '<div class="plan-grid mt10">' + cards + '</div>' : Y.empty('No spending plans yet', 'A plan gives someone a clear allocation for a period. Start with one person, or keep things as they are for now.')) + '</section>' +
      '<section class="mt22" aria-labelledby="pl-hist"><h2 class="h-card-title" id="pl-hist">Recent decisions</h2>' +
      (decided.length ? '<ul class="list mt10">' + decided.map(decidedRow).join('') + '</ul>' : '<p class="small muted mt10">Decisions you make appear here.</p>') + '</section>';
  };

  // Keeps the live summary and the conditional fields in step while the Owner edits.
  Y.planLiveUpdate = function (form) {
    var v = Y.planFormInput(form), panel = document.getElementById('plan-live');
    if (panel) panel.innerHTML = Y.planLiveHtml(form);
    var show = function (id, on) { var el = document.getElementById(id); if (el) el.hidden = !on; };
    show('pl-end-wrap', v.periodType === 'custom');
    show('pl-above-wrap', v.approvalPolicy === 'above');
    form.querySelectorAll('[data-limit-for]').forEach(function (lab) {
      var c = lab.getAttribute('data-limit-for');
      lab.hidden = !(v.categoryMode === 'permitted' && v.categories.indexOf(c) >= 0);
    });
  };

  /* ---------- Owner: one plan ---------- */
  S.householdPlanDetail = function (id) {
    if (!Y.canManagePlans()) return Y.unavailable('Spending plans are managed by the Owner', 'You can see your own plan under My spending plan.');
    var p = Y.find(Y.state.data.plans, id);
    if (!p) return Y.unavailable('Not found', 'This plan isn’t in this household.');
    var m = member(p.memberId), L = Y.planLedger(p), c = L.current, terms = p.termsLog[p.termsLog.length - 1].terms, st = Y.planState(p, L);
    var cap = c ? c.allowance : terms.amount;
    var spent = c ? c.spent : 0;
    var cats = Object.keys(terms.categoryLimits || {});
    var catRows = terms.categoryMode === 'permitted' ? terms.categories.map(function (cid) {
      var sp = c ? (c.byCategory[cid] || 0) : 0, lim = terms.categoryLimits[cid];
      return '<div class="plan-cat"><div class="plan-line"><span>' + E(catName(cid)) + '</span><span class="small">' + E(money(sp)) + (lim ? ' of ' + money(lim) : '') + '</span></div>' + (lim ? bar(sp, lim) : '') + '</div>';
    }).join('') : '<p class="small muted">' + (terms.categoryMode === 'all' ? 'Any expense category counts against this plan.' : 'Every expense category except the ones listed counts.') + '</p>';
    var hist = L.periods.slice().reverse().map(function (x) {
      var outcome = x.isCurrent ? 'Current' : (x.closed ? (p.carry ? 'Carried ' + money(x.carryOut) : (x.expired ? 'Expired ' + money(x.expired) : 'Closed')) : 'Upcoming');
      return '<tr><td>' + E(Y.dateLabel(x.start)) + ' to ' + E(Y.dateLabel(x.end)) + '</td><td class="num">' + E(money(x.allowance)) + '</td><td class="num">' + E(money(x.spent)) + '</td><td>' + E(outcome) + '</td></tr>';
    }).join('');
    var reqs = Y.planRequestsFor(p.memberId).filter(function (r) { return r.planId === p.id; });
    var reqList = reqs.map(function (r) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(money(r.amountMinor)) + ' · ' + E(catName(r.categoryId)) + '</div><div class="small muted">' + E(Y.dateLabel(r.date)) + (r.reason ? ' · ' + E(r.reason) : '') + (r.decisionNote ? ' · ' + E(r.decisionNote) : '') + '</div></div>' + reqChip(r.status) + '</li>';
    }).join('');
    var actions = [];
    if (p.status === 'draft') actions.push('<button class="btn btn-primary btn-small" type="button" data-action="plan-activate" data-id="' + E(p.id) + '">Start this plan</button>', '<button class="btn btn-secondary btn-small" type="button" data-action="plan-discard" data-id="' + E(p.id) + '">Discard draft</button>');
    if (p.status === 'active') actions.push('<button class="btn btn-secondary btn-small" type="button" data-action="plan-pause" data-id="' + E(p.id) + '">Pause</button>');
    if (p.status === 'paused') actions.push('<button class="btn btn-primary btn-small" type="button" data-action="plan-resume" data-id="' + E(p.id) + '">Resume</button>');
    if (p.status === 'active' || p.status === 'paused') actions.push('<button class="btn btn-secondary btn-small" type="button" data-action="plan-complete" data-id="' + E(p.id) + '">Complete plan</button>');
    if (p.status !== 'completed') actions.push('<a class="btn btn-secondary btn-small" href="#/household/plans/' + E(p.id) + '/edit">Edit plan</a>');
    var pend = Y.planPending(p.id);
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/plans">Spending plans</a> / ' + E(m ? m.name : 'Member') + '</p>' +
      '<div class="plan-title"><h1 class="display">' + E(m ? m.name : 'Member') + '</h1>' + stateChip(st) + '</div>' +
      '<p>' + E(periodKind(p)) + (periodText(p) ? ' · ' + E(periodText(p)) : '') + '</p>' +
      (p.note ? '<p class="small muted">' + E(p.note) + '</p>' : '') + '</div>' +
      '<div class="row-wrap mt10">' + actions.join('') + '</div>' +
      (p.status === 'draft' ? '<div class="notice mt14"><p class="small">This is a draft. Nothing applies to ' + E(m ? m.name : 'this member') + ' until you start it.</p></div>' : '') +
      '<section class="card mt18" aria-labelledby="pl-now"><h2 class="h-card-title" id="pl-now">This period</h2>' +
      (c ? '<div class="plan-tiles"><div><span class="small muted">Allocation</span><strong>' + E(money(cap)) + '</strong></div>' +
        '<div><span class="small muted">Spent</span><strong>' + E(money(spent)) + '</strong></div>' +
        '<div><span class="small muted">' + (spent > cap ? 'Over by' : 'Left') + '</span><strong>' + E(money(Math.abs(cap - spent))) + '</strong></div></div>' + meter(spent, cap, 'Used this period') +
        (c.carryIn ? '<p class="small mt10">Includes ' + E(money(c.carryIn)) + ' carried in from the last period.</p>' : '') +
        (c.outside ? '<p class="small muted mt10">' + E(money(c.outside)) + ' was spent in categories outside this plan. It doesn’t reduce the allocation.</p>' : '') +
        (L.next ? '<p class="small muted mt10">Next period: ' + E(Y.dateLabel(L.next.start)) + ' to ' + E(Y.dateLabel(L.next.end)) + (p.carry ? ' · unused amount carries forward.' : ' · unused amount expires.') + '</p>' : '')
        : '<p class="small muted">' + (p.status === 'draft' ? 'Not started.' : 'No current period.') + '</p>') + '</section>' +
      '<section class="card mt14" aria-labelledby="pl-cats"><h2 class="h-card-title" id="pl-cats">Categories</h2>' + catRows + '</section>' +
      '<section class="card mt14" aria-labelledby="pl-rules"><h2 class="h-card-title" id="pl-rules">Rules</h2><ul class="stack small">' +
        '<li>' + E(Y.CATEGORY_MODES[terms.categoryMode]) + (terms.categoryMode !== 'all' ? ': ' + E(terms.categories.map(catName).join(', ')) : '') + '</li>' +
        '<li>Overall limit: ' + E(money(terms.overallLimit)) + '</li>' +
        '<li>' + (terms.mayExceed ? 'May go over the plan' + (terms.exceedNeedsApproval ? ', with the Owner’s approval' : '') : 'Cannot go over the plan') + '</li>' +
        '<li>' + E(terms.approvalPolicy === 'above' ? 'Approval needed above ' + money(terms.approvalAbove) : Y.APPROVAL_POLICY[terms.approvalPolicy]) + '</li>' +
        '<li>' + (p.carry ? 'Unused amount carries into the next period' : 'Unused amount expires at the end of each period') + '</li>' +
        '</ul></section>' +
      '<section class="card mt14" aria-labelledby="pl-per"><h2 class="h-card-title" id="pl-per">Period history</h2>' +
        (hist ? '<div class="table-wrap"><table class="table"><thead><tr><th>Period</th><th class="num">Allocation</th><th class="num">Spent</th><th>Outcome</th></tr></thead><tbody>' + hist + '</tbody></table></div>' : '<p class="small muted">The first period starts ' + E(Y.dateLabel(p.start)) + '.</p>') + '</section>' +
      '<section class="mt14" aria-labelledby="pl-reqs"><h2 class="h-card-title" id="pl-reqs">Requests (' + pend.length + ' waiting)</h2>' + (reqList ? '<ul class="list mt10">' + reqList + '</ul>' : '<p class="small muted mt10">No requests yet.</p>') + '</section>' +
      '<p class="small muted mt18">Changes to a running plan apply from today. Earlier periods keep the terms that applied at the time.</p>';
  };

  /* ---------- Owner: create and edit ---------- */
  function minorText(minor) { return minor === null || minor === undefined ? '' : (minor / Math.pow(10, Y.digits())).toFixed(Y.digits()); }
  function planFormValues(p) {
    var t = p ? p.termsLog[p.termsLog.length - 1].terms : null;
    return {
      memberId: p ? p.memberId : '', periodType: p ? p.periodType : 'monthly', start: p ? p.start : Y.isoToday().slice(0, 8) + '01',
      end: p && p.end ? p.end : '', carry: p ? p.carry : false, note: p ? p.note : '',
      amount: t ? minorText(t.amount) : '', overall: t ? minorText(t.overallLimit) : '',
      categoryMode: t ? t.categoryMode : 'all', categories: t ? t.categories : [], limits: t ? t.categoryLimits : {},
      mayExceed: t ? t.mayExceed : false, exceedNeedsApproval: t ? t.exceedNeedsApproval : false,
      approvalPolicy: t ? t.approvalPolicy : 'none', approvalAbove: t ? minorText(t.approvalAbove) : ''
    };
  }
  function radio(name, value, label, checked) {
    return '<label class="radio"><input type="radio" name="' + name + '" value="' + value + '"' + (checked ? ' checked' : '') + '> ' + E(label) + '</label>';
  }
  S.householdPlanNew = function () { return planForm(null); };
  S.householdPlanEdit = function (id) {
    var p = Y.find(Y.state.data.plans, id);
    if (!p || p.status === 'completed') return Y.unavailable('This plan can’t be changed', 'Completed plans keep their history. Start a new plan instead.');
    return planForm(p);
  };
  function planForm(p) {
    if (!Y.canManagePlans()) return Y.unavailable('Only the Owner sets up spending plans', 'Ask the Owner if you need a change.');
    var v = planFormValues(p), cur = Y.cur();
    var members = Y.state.data.members.map(function (m) {
      return '<option value="' + E(m.id) + '"' + (m.id === v.memberId ? ' selected' : '') + '>' + E(m.name) + ' · ' + E(m.role) + '</option>';
    }).join('');
    var cats = expenseCats().map(function (c) {
      var on = v.categories.indexOf(c.id) >= 0, lim = v.limits[c.id];
      return '<div class="plan-cat-pick"><label class="checkbox-inline"><input type="checkbox" name="cat" value="' + E(c.id) + '" id="pl-cat-' + E(c.id) + '"' + (on ? ' checked' : '') + '> ' + E(c.name) + '</label>' +
        '<label class="plan-limit" data-limit-for="' + E(c.id) + '"><span class="sr">Limit for ' + E(c.name) + ' in ' + E(cur) + '</span><input class="input input-small" id="pl-limit-' + E(c.id) + '" name="limit-' + E(c.id) + '" type="text" inputmode="decimal" placeholder="No limit" value="' + E(lim !== undefined ? minorText(lim) : '') + '" aria-label="Limit for ' + E(c.name) + '"></label></div>';
    }).join('');
    return '<div class="screen-head"><p class="eyebrow"><a href="#/household/plans">Spending plans</a> / ' + (p ? 'Edit' : 'New plan') + '</p><h1 class="display">' + (p ? 'Edit the plan' : 'Create a plan') + '</h1>' +
      '<p>Choose who it is for, how much, how often, and where it can be used. Amounts are in your Master Currency, ' + E(cur) + '.</p></div>' +
      '<div class="composer-grid"><div class="sheet"><form id="form-plan"' + (p ? ' data-id="' + E(p.id) + '"' : '') + ' novalidate>' +
      '<div class="field"><label for="pl-member">Member</label><select class="input" id="pl-member" name="member">' + members + '</select><span class="hint">Only people in this household can have a plan.</span></div>' +
      '<div class="field"><label for="pl-amount">Total allocation (' + E(cur) + ')</label><input class="input" id="pl-amount" name="amount" type="text" inputmode="decimal" value="' + E(v.amount) + '" placeholder="For example, 15000"></div>' +
      '<div class="field"><label for="pl-overall">Overall limit (optional)</label><input class="input" id="pl-overall" name="overall" type="text" inputmode="decimal" value="' + E(v.overall) + '" placeholder="Same as the allocation"><span class="hint">Set lower than the allocation to keep a reserve. It can’t be higher.</span></div>' +
      '<fieldset class="field fieldset" id="pl-period"><legend>How often it renews</legend><div class="stack">' +
        radio('periodType', 'weekly', 'Every week', v.periodType === 'weekly') + radio('periodType', 'monthly', 'Every month', v.periodType === 'monthly') + radio('periodType', 'custom', 'Custom dates', v.periodType === 'custom') +
      '</div></fieldset>' +
      '<div class="grid-2"><div class="field"><label for="pl-start">First day</label><input class="input" id="pl-start" name="start" type="date" value="' + E(v.start) + '"></div>' +
      '<div class="field" id="pl-end-wrap"' + (v.periodType === 'custom' ? '' : ' hidden') + '><label for="pl-end">Last day</label><input class="input" id="pl-end" name="end" type="date" value="' + E(v.end) + '"></div></div>' +
      '<div class="checkbox"><input id="pl-carry" name="carry" type="checkbox"' + (v.carry ? ' checked' : '') + '><div><label for="pl-carry">Carry unused amount into the next period</label><div class="small muted">When off, unused allocation expires at the end of each period. Overspending is never carried.</div></div></div>' +
      '<fieldset class="field fieldset mt14" id="pl-mode"><legend>Which categories it covers</legend><div class="stack">' +
        radio('categoryMode', 'all', 'Any expense category', v.categoryMode === 'all') + radio('categoryMode', 'permitted', 'Only these categories', v.categoryMode === 'permitted') + radio('categoryMode', 'restricted', 'Any category except these', v.categoryMode === 'restricted') +
      '</div></fieldset>' +
      '<div class="field" id="pl-cats"><span class="label-like">Categories, and an optional limit for each</span><div class="plan-cats">' + cats + '</div><span class="hint">Limits apply to “Only these categories”. Together they must fit within the overall limit.</span></div>' +
      '<fieldset class="field fieldset mt14"><legend>Going over</legend>' +
        '<div class="checkbox"><input id="pl-exceed" name="mayExceed" type="checkbox"' + (v.mayExceed ? ' checked' : '') + '><div><label for="pl-exceed">May go over the plan</label><div class="small muted">When off, anything beyond the plan is stopped before it is recorded.</div></div></div>' +
        '<div class="checkbox"><input id="pl-exceed-approve" name="exceedNeedsApproval" type="checkbox"' + (v.exceedNeedsApproval ? ' checked' : '') + '><div><label for="pl-exceed-approve">Going over needs the Owner’s approval</label><div class="small muted">Only applies when going over is allowed.</div></div></div>' +
      '</fieldset>' +
      '<div class="field" id="pl-approval-wrap"><label for="pl-approval">When approval is needed</label><select class="input" id="pl-approval" name="approvalPolicy">' +
        ['none', 'all', 'above'].map(function (k) { return '<option value="' + k + '"' + (v.approvalPolicy === k ? ' selected' : '') + '>' + E(Y.APPROVAL_POLICY[k]) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="field" id="pl-above-wrap"' + (v.approvalPolicy === 'above' ? '' : ' hidden') + '><label for="pl-above">Approval above (' + E(cur) + ')</label><input class="input" id="pl-above" name="approvalAbove" type="text" inputmode="decimal" value="' + E(v.approvalAbove) + '"></div>' +
      '<div class="field"><label for="pl-note">Note (optional)</label><input class="input" id="pl-note" name="note" type="text" maxlength="160" value="' + E(v.note) + '" placeholder="For example: School lunches and daily bits"></div>' +
      '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt12">' + (p ? '<button class="btn btn-primary" type="submit" data-intent="save">Save changes</button>' :
        '<button class="btn btn-primary" type="submit" data-intent="activate">Start this plan</button><button class="btn btn-secondary" type="submit" data-intent="draft">Save as draft</button>') +
        '<a class="btn btn-secondary" href="#/household/plans">Cancel</a></div></form></div>' +
      '<aside class="preview-pane" aria-label="How this plan works"><p class="eyebrow">How it works</p><div class="card" id="plan-live">' + Y.planLiveHtml(null) + '</div></aside></div>';
  }

  // Reads the plan form by element id (never through form properties, which collide with built-ins).
  Y.planFormInput = function (form) {
    var val = function (id) { var el = form.querySelector('#' + id); return el ? el.value : ''; };
    var checked = Array.prototype.slice.call(form.querySelectorAll('input[name="cat"]:checked')).map(function (i) { return i.value; });
    var limits = {};
    checked.forEach(function (c) {
      var raw = val('pl-limit-' + c).trim();
      if (raw) limits[c] = Y.parseAmount(raw);
    });
    var radioVal = function (name) { var r = form.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ''; };
    var parseOpt = function (raw) { return raw.trim() ? Y.parseAmount(raw) : null; };
    return {
      memberId: val('pl-member'), amountMinor: Y.parseAmount(val('pl-amount')), overallMinor: parseOpt(val('pl-overall')),
      periodType: radioVal('periodType'), start: val('pl-start'), end: val('pl-end'), carry: !!form.querySelector('#pl-carry').checked,
      categoryMode: radioVal('categoryMode'), categories: checked, limits: limits,
      mayExceed: !!form.querySelector('#pl-exceed').checked, exceedNeedsApproval: !!form.querySelector('#pl-exceed-approve').checked,
      approvalPolicy: val('pl-approval'), approvalAbove: parseOpt(val('pl-above')), note: val('pl-note')
    };
  };

  // Live explanation while the Owner edits: what the plan does, and any conflict in plain words.
  Y.planLiveHtml = function (form) {
    if (!form) return '<p class="small muted">As you fill this in, a plain summary appears here.</p>';
    var v = Y.planFormInput(form), check = Y.planValidate(v), e = check.errors;
    var who = v.memberId && member(v.memberId) ? member(v.memberId).name : 'This member';
    var lines = [];
    if (v.amountMinor > 0) lines.push(who + ' can plan on ' + money(v.amountMinor) + ' ' + ({ weekly: 'each week', monthly: 'each month', custom: 'for these dates' })[v.periodType || 'monthly'] + '.');
    if (v.categoryMode === 'permitted' && v.categories.length) lines.push('Spending counts only in ' + v.categories.map(catName).join(', ') + '.');
    if (v.categoryMode === 'restricted' && v.categories.length) lines.push('Spending in ' + v.categories.map(catName).join(', ') + ' sits outside the plan.');
    if (v.carry) lines.push('Unused money carries into the next period.'); else if (v.periodType) lines.push('Unused money expires at the end of each period.');
    if (v.approvalPolicy === 'all') lines.push('Every expense waits for the Owner’s approval.');
    if (v.approvalPolicy === 'above' && v.approvalAbove > 0) lines.push('Expenses above ' + money(v.approvalAbove) + ' wait for approval.');
    var msgs = Object.keys(e).map(function (k) { return '<li>' + E(e[k]) + '</li>'; }).join('');
    return (lines.length ? '<ul class="stack small">' + lines.map(function (l) { return '<li>' + E(l) + '</li>'; }).join('') + '</ul>' : '<p class="small muted">As you fill this in, a plain summary appears here.</p>') +
      (msgs ? '<div class="notice is-warning mt10"><ul class="small">' + msgs + '</ul></div>' : '');
  };

  Y.submitPlan = function (form, message, setError, intent) {
    var v = Y.planFormInput(form);
    var id = form.getAttribute('data-id');
    var res = Y.planSave(v, id);
    if (res.errors) {
      var map = { member: 'pl-member', amount: 'pl-amount', overall: 'pl-overall', start: 'pl-start', end: 'pl-end', period: 'pl-start', categoryMode: 'pl-mode', categories: 'pl-cats', limits: 'pl-cats', approval: 'pl-approval' };
      Object.keys(res.errors).forEach(function (k) { if (map[k]) setError(form, map[k], res.errors[k]); });
      return message(form, 'error', Object.keys(res.errors).map(function (k) { return res.errors[k]; }).join(' '));
    }
    var plan = res.plan;
    if (!id && intent === 'activate') {
      var act = Y.planSetStatus(plan.id, 'active');
      if (act.error) { Y.flash(act.error); return Y.go('#/household/plans/' + plan.id); }
      Y.flash('Plan started. ' + (member(plan.memberId) || { name: 'The member' }).name + ' can see it now.');
    } else {
      Y.flash(id ? 'Plan updated. The new terms apply from today.' : 'Draft saved. Nothing applies until you start it.');
    }
    return Y.go('#/household/plans/' + plan.id);
  };

  /* ---------- the member’s own plan ---------- */
  S.myPlan = function () {
    var me = Y.me(), mine = Y.state.data.plans.filter(function (p) { return p.memberId === me.id && p.status !== 'draft'; });
    var p = Y.planPlanFor(me.id) || mine[mine.length - 1];
    var head = '<div class="screen-head"><p class="eyebrow"><a href="#/more">More</a> / My spending plan</p><h1 class="display">My spending plan</h1>';
    if (!p) return head + '<p>What you can spend, and where, with your Owner’s agreement.</p></div>' +
      Y.empty('No spending plan yet', 'Your Owner can set one up for you. You can still record expenses from Money as usual.');
    var L = Y.planLedger(p), c = L.current, st = Y.planState(p, L), terms = p.termsLog[p.termsLog.length - 1].terms;
    var cap = c ? c.allowance : terms.amount, spent = c ? c.spent : 0;
    var catRows = terms.categoryMode === 'permitted' ? terms.categories.map(function (cid) {
      var sp = c ? (c.byCategory[cid] || 0) : 0, lim = terms.categoryLimits[cid];
      return '<div class="plan-cat"><div class="plan-line"><span>' + E(catName(cid)) + '</span><span class="small">' + E(money(sp)) + (lim ? ' of ' + money(lim) : '') + '</span></div>' + (lim ? bar(sp, lim) : '') + '</div>';
    }).join('') : '';
    var restricted = terms.categoryMode === 'restricted' ? '<p class="small muted">Not covered by this plan: ' + E(terms.categories.map(catName).join(', ')) + '.</p>' : '';
    var reqs = Y.planRequestsFor(me.id).filter(function (r) { return r.planId === p.id; });
    var reqRows = reqs.map(function (r) {
      var outcome = r.status === 'approved' ? 'Approved and recorded once.' : r.status === 'rejected' ? (r.decisionNote || 'Not approved this time.') : r.status === 'cancelled' ? 'You cancelled this request.' : 'Waiting for the Owner.';
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(money(r.amountMinor)) + ' · ' + E(catName(r.categoryId)) + '</div><div class="small muted">' + E(Y.dateLabel(r.date)) + (r.reason ? ' · ' + E(r.reason) : '') + '</div><div class="small muted">' + E(outcome) + '</div></div>' +
        '<div class="plan-req-actions">' + reqChip(r.status) + (r.status === 'pending' ? '<button class="btn btn-secondary btn-small" type="button" data-action="request-cancel" data-id="' + E(r.id) + '">Cancel</button>' : '') + '</div></li>';
    }).join('');
    var form = (p.status === 'active' && Y.can('add_expense')) ? '<section class="card mt14" aria-labelledby="pl-ask"><h2 class="h-card-title" id="pl-ask">Ask for approval</h2>' +
      '<p class="small muted">Use this when an expense needs your Owner’s approval first. Nothing is recorded until they approve it.</p>' +
      '<form id="form-plan-request" novalidate><div class="grid-2"><div class="field"><label for="rq-amount">Amount</label><input class="input" id="rq-amount" name="amount" type="text" inputmode="decimal" placeholder="For example, 450"></div>' +
      '<div class="field"><label for="rq-account">Paid from</label><select class="input" id="rq-account" name="account">' + Y.activeAccounts().map(function (a) { return '<option value="' + E(a.id) + '">' + E(a.name) + ' · ' + E(a.currency) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="grid-2"><div class="field"><label for="rq-category">Category</label><select class="input" id="rq-category" name="category">' + expenseCats().map(function (c) { return '<option value="' + E(c.id) + '">' + E(c.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="rq-date">Date</label><input class="input" id="rq-date" name="date" type="date" max="' + E(Y.isoToday()) + '" value="' + E(Y.isoToday()) + '"></div></div>' +
      '<div class="field"><label for="rq-reason">What is it for? (optional)</label><input class="input" id="rq-reason" name="reason" type="text" maxlength="160"></div>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Send to the Owner</button></form></section>' : '';
    var ceiling = c ? (c.overallCap - c.spent) : 0;
    return head + '<p>' + E(Y.PLAN_PERIODS[p.periodType]) + (c ? ' · ' + E(Y.dateLabel(c.start)) + ' to ' + E(Y.dateLabel(c.end)) : '') + '</p></div>' +
      '<div class="plan-title">' + stateChip(st) + (L.next && p.status === 'active' ? '<span class="small muted">Next: ' + E(Y.dateLabel(L.next.start)) + '</span>' : '') + '</div>' +
      (p.status === 'paused' ? '<div class="notice mt14"><p class="small">Your plan is paused. Ask your Owner when it will start again.</p></div>' : '') +
      (c ? '<section class="card mt14" aria-labelledby="pl-mine"><h2 class="h-card-title" id="pl-mine">This period</h2>' +
        '<div class="plan-tiles"><div><span class="small muted">Allocation</span><strong>' + E(money(cap)) + '</strong></div><div><span class="small muted">Spent</span><strong>' + E(money(spent)) + '</strong></div>' +
        '<div><span class="small muted">' + (spent > cap ? 'Over by' : 'Left') + '</span><strong>' + E(money(Math.abs(cap - spent))) + '</strong></div></div>' + meter(spent, cap, 'Used this period') +
        (c.carryIn ? '<p class="small mt10">Includes ' + E(money(c.carryIn)) + ' carried in from the last period.</p>' : '') +
        '<p class="small muted mt10">' + (p.carry ? 'Unused money carries into the next period.' : 'Unused money expires at the end of this period.') + (c.outside ? ' ' + E(money(c.outside)) + ' was spent outside this plan and doesn’t reduce it.' : '') + (ceiling > 0 ? '' : '') + '</p></section>' : '') +
      (catRows ? '<section class="card mt14" aria-labelledby="pl-mc"><h2 class="h-card-title" id="pl-mc">Categories</h2>' + catRows + restricted + '</section>' : (restricted ? '<section class="card mt14">' + restricted + '</section>' : '')) +
      (c && c.byCategory ? '' : '') +
      '<section class="mt14" aria-labelledby="pl-reqh"><h2 class="h-card-title" id="pl-reqh">Requests</h2>' + (reqRows ? '<ul class="list mt10">' + reqRows + '</ul>' : '<p class="small muted mt10">Requests you send appear here, with the Owner’s decision.</p>') + '</section>' +
      form;
  };

  Y.submitPlanRequest = function (form, message) {
    var p = Y.planPlanFor(Y.me().id);
    if (!p || p.status !== 'active') return message(form, 'error', 'Spending under your plan isn’t active right now.');
    var raw = form.querySelector('#rq-amount').value;
    var amount = Y.parseAmountIn(raw, (Y.find(Y.state.data.accounts, form.querySelector('#rq-account').value) || { currency: Y.cur() }).currency);
    if (amount === null) return message(form, 'error', 'Enter an amount greater than zero.');
    var acc = Y.find(Y.state.data.accounts, form.querySelector('#rq-account').value);
    if (!acc || acc.status === 'archived') return message(form, 'error', 'Choose an active account.');
    var date = form.querySelector('#rq-date').value;
    if (!date || date > Y.isoToday()) return message(form, 'error', 'Choose today or an earlier date.');
    var input = { amountMinor: amount, currency: acc.currency, accountId: acc.id, categoryId: form.querySelector('#rq-category').value, date: date, reason: form.querySelector('#rq-reason').value.trim() };
    var gate = Y.planGate(p, input);
    if (gate.action === 'block') return message(form, 'error', gate.reasons.map(Y.planReasonText).join(' '));
    Y.planRequestNew(p, input, gate.action === 'request' ? gate : { reasons: ['approval'], master: gate.master });
    Y.flash('Sent to the Owner. Nothing is recorded until they approve it.');
    return Y.go('#/my-plan');
  };

  /* ---------- decision sheets ---------- */
  Y.planRejectSheet = function (id) {
    var r = Y.find(Y.state.data.planRequests, id);
    if (!r) return '';
    return '<h2 class="sheet-title" id="sheet-title">Not approve this one?</h2>' +
      '<p class="small muted">' + E(money(r.amountMinor)) + ' · ' + E(catName(r.categoryId)) + ' · ' + E(Y.dateLabel(r.date)) + '. Nothing is recorded. You can say why, kindly.</p>' +
      '<div class="field mt10"><label for="reject-note">Note for the member (optional)</label><input class="input" id="reject-note" type="text" maxlength="160"></div>' +
      '<div class="row-wrap mt14"><button class="btn btn-primary btn-small" type="button" data-action="request-reject-do" data-id="' + E(id) + '">Not approve</button><button class="btn btn-secondary btn-small" type="button" data-action="sheet-close">Keep it waiting</button></div>';
  };
})();
