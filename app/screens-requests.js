/* YUMNAN Phase 5 screens: money requests, floats and settlements. Presentation and user actions only.
   Every rule and figure comes from requests.js. Members see their own requests; reviewers see the household board. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function money(v, code) { return Y.moneyIn(v, code || Y.cur()); }
  function fieldVal(form, id) { var el = form.querySelector('#' + id); return el ? String(el.value || '').trim() : ''; }
  function minorField(id, label, value, currency, hint) {
    var d = Y.digitsOf(currency), text = value ? (value / Math.pow(10, d)).toFixed(d) : '';
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label><input class="input" id="' + id + '" type="text" inputmode="decimal" value="' + E(text) + '" placeholder="0.00">' + (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function textField(id, label, value, type, hint, extra) {
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label><input class="input" id="' + id + '" type="' + (type || 'text') + '" value="' + E(value || '') + '"' + (extra || '') + '>' + (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function area(id, label, value, hint) {
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label><textarea class="input" id="' + id + '" rows="2">' + E(value || '') + '</textarea>' + (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function select(id, label, options, value, hint) {
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label><select class="input" id="' + id + '">' +
      options.map(function (o) { return '<option value="' + E(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + E(o[1]) + '</option>'; }).join('') +
      '</select>' + (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function expenseCategories() {
    return Y.state.data.categories.filter(function (c) { return c.kind === 'out' && !c.archived; })
      .map(function (c) { return [c.id, Y.categoryPath(c.id)]; });
  }
  function accountOptions(currency) {
    return Y.activeAccounts().filter(function (a) { return !currency || a.currency === currency; }).map(function (a) { return [a.id, a.name + ' · ' + a.currency]; });
  }
  function memberName(id) { var m = Y.find(Y.state.data.members, id); return m ? m.name : 'Member'; }
  function typeLabel(t) { var x = Y.REQ_TYPES.filter(function (p) { return p[0] === t; })[0]; return x ? x[1] : 'Request'; }
  function stageTone(s) {
    return { clarify: 'changed', rejected: 'changed', cancelled: 'neutral' }[s] || '';
  }
  function stageChip(r) {
    var s = Y.reqStage(r);
    return '<span class="chip' + (stageTone(s) ? ' chip-' + stageTone(s) : '') + '">' + E(Y.reqStageLabel(r)) + '</span>';
  }
  function notice(kind, text) { return '<div class="notice' + (kind === 'warning' ? ' is-warning' : '') + '"><p>' + E(text) + '</p></div>'; }
  function notAvailable(title, text) { return Y.unavailable ? Y.unavailable(title, text) : Y.empty(title, text); }
  function nav(current) {
    var items = [['#/requests', 'My requests', 'mine']];
    if (Y.canReviewRequests()) items.push(['#/requests/review', 'Household board', 'board']);
    if (Y.isOwner()) items.push(['#/requests/rules', 'Request rules', 'rules']);
    return '<nav class="chip-row" aria-label="Money request sections">' + items.map(function (i) {
      return '<a class="chip-btn' + (i[2] === current ? ' is-on' : '') + '" href="' + i[0] + '"' + (i[2] === current ? ' aria-current="page"' : '') + '>' + E(i[1]) + '</a>';
    }).join('') + '</nav>';
  }
  function head(title, lede) {
    return '<div class="screen-head"><p class="eyebrow">Money requests</p><h1 class="display">' + E(title) + '</h1>' + (lede ? '<p>' + E(lede) + '</p>' : '') + '</div>';
  }
  function fact(label, value) { return '<div class="kpi"><div class="small muted">' + E(label) + '</div><div class="kpi-value">' + E(value) + '</div></div>'; }
  function timeline(r) {
    if (!r.history.length) return Y.empty('No history yet', 'Actions on this request appear here, in order.');
    return '<ol class="list">' + r.history.slice().reverse().map(function (h) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(h.note || h.action) + '</div><div class="list-sub">' + E(Y.dateLabel(h.at)) + ' · ' + E(memberName(h.by)) + '</div></div></li>';
    }).join('') + '</ol>';
  }
  function notices(m) {
    var list = Y.reqNoticesFor(m).slice(0, 8);
    if (!list.length) return Y.empty('Nothing new', 'Updates on requests appear here.');
    return '<div class="list">' + list.map(function (n) {
      var unread = n.readBy.indexOf(m.id) < 0;
      return '<a class="list-item" href="' + (n.audience === 'reviewers' ? '#/requests/review/' : '#/requests/') + E(n.requestId) + '" data-action="req-read" data-id="' + E(n.id) + '">' +
        '<div class="list-main"><div class="list-title">' + (unread ? '<span class="chip">New</span> ' : '') + E(n.text) + '</div><div class="list-sub">' + E(Y.dateLabel(n.at)) + '</div></div></a>';
    }).join('') + '</div>';
  }

  /* ---------- member: my requests ---------- */
  S.requests = function () {
    var me = Y.me();
    if (!Y.canRaiseRequest(me)) return notAvailable('Money requests aren’t open to you', 'Viewers can see household totals, not request workflows.');
    var mine = Y.reqsForMember(me.id);
    var toSettle = mine.reduce(function (s, r) { return s + (r.settlement.status === 'open' ? Y.reqOutstanding(r) : 0); }, 0);
    var toReturn = mine.reduce(function (s, r) { return s + (r.settlement.status === 'open' ? Y.reqUnreturned(r) : 0); }, 0);
    var received = mine.reduce(function (s, r) { return s + Y.reqDisbursed(r); }, 0);
    var approved = mine.reduce(function (s, r) { return s + (['approved', 'partial'].indexOf(r.status) >= 0 ? r.approvedMinor : 0); }, 0);
    var rows = mine.map(function (r) {
      return '<a class="card" href="#/requests/' + E(r.id) + '"><div class="row-wrap jc-between"><div><div class="list-title">' + E(r.title) + '</div><div class="small muted">' + E(typeLabel(r.type)) + ' · ' + E(Y.dateLabel(r.requestedOn)) + '</div></div><div class="right"><div class="kpi-value">' + E(money(r.amountMinor, r.currency)) + '</div>' + stageChip(r) + '</div></div></a>';
    }).join('');
    return '<div class="screen">' + head('Money requests', 'Ask for money for the household or for yourself. You’ll see what was approved, what was received, and what to settle.') + nav('mine') +
      '<div class="row-wrap mt10"><a class="btn btn-primary" href="#/requests/new">Ask for money</a></div>' +
      '<section class="kpi-grid mt18" aria-label="Your money position">' + fact('Approved', money(approved)) + fact('Received', money(received)) + fact('To settle', money(toSettle)) + fact('To return', money(toReturn)) + '</section>' +
      '<section class="mt18"><h2 class="h-card-title">Your requests</h2>' + (rows ? '<div class="list">' + rows + '</div>' : Y.empty('No requests yet', 'When you need money for a household expense or a temporary need, ask here.')) + '</section>' +
      '<section class="mt18"><h2 class="h-card-title">Updates</h2>' + notices(me) + '</section></div>';
  };

  /* ---------- member: raise a request ---------- */
  S.requestNew = function (params) {
    var me = Y.me();
    if (!Y.canRaiseRequest(me)) return notAvailable('Money requests aren’t open to you', 'Viewers can’t raise requests.');
    var parent = params.parent ? Y.reqById(params.parent) : null;
    if (parent && (parent.memberId !== me.id || ['approved', 'partial'].indexOf(parent.status) < 0)) parent = null;
    var cur = Y.cur(), rules = Y.reqRules();
    var fields = (parent ? notice('info', 'This request adds to “' + parent.title + '”. It needs its own approval. The approved amount on the original isn’t changed.') : '') +
      textField('rq-title', 'What is it for?', parent ? 'More for ' + parent.title : '', 'text', 'Short and clear, for example “School fees” or “Groceries for the week”.', ' maxlength="80" required') +
      '<div class="grid-2">' + minorField('rq-amount', 'Amount', 0, cur, 'Ask for as little as 1.') + select('rq-currency', 'Currency', Y.CURRENCY_CODES.map(function (c) { return [c, c]; }), cur) + '</div>' +
      select('rq-type', 'Type of request', Y.REQ_TYPES, parent ? 'household' : 'household', 'A temporary float is money handed over now and settled later.') +
      select('rq-category', 'Category', expenseCategories(), 'grp-food', 'Pick the most specific category you can.') +
      area('rq-purpose', 'Explanation', '', 'Say what the money is for, so the reviewer can decide quickly.') +
      '<div class="grid-2">' + textField('rq-requested', 'Date you are asking', Y.isoToday(), 'date') + textField('rq-required', 'Needed by (optional)', '', 'date') + '</div>' +
      select('rq-pay', 'How you’d like to receive it', Y.REQ_PAY_METHODS.map(function (p) { return [p, p]; }), 'Bank transfer') +
      (parent ? '<input type="hidden" id="rq-parent" value="' + E(parent.id) + '">' : '') +
      (rules.limitMinor ? '<p class="small muted">Requests are limited to ' + E(money(rules.limitMinor)) + ' in this household.</p>' : '');
    return '<div class="screen">' + head(parent ? 'Ask for more' : 'Ask for money', 'The household reviews every request. Nothing is paid until it is approved and handed over.') +
      '<form class="card" id="form-request-new" novalidate>' + fields + '<div id="form-message" aria-live="polite"></div>' +
      '<div class="row-wrap mt10"><button class="btn btn-primary" type="submit">Send request</button><a class="btn btn-secondary" href="#/requests">Cancel</a></div></form></div>';
  };

  /* ---------- member: one request, its money and settlement ---------- */
  S.requestDetail = function (id) {
    var me = Y.me(), r = Y.reqById(id);
    if (!r || !Y.canSeeRequest(r, me)) return notAvailable('Request not found', 'It may belong to another member, or it may not exist.');
    var out = Y.reqOutstanding(r), open = r.settlement.status === 'open';
    var canSettle = r.memberId === me.id && open && Y.reqDisbursed(r) > 0;
    var disb = r.disbursements.length ? '<ul class="list">' + r.disbursements.map(function (d) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(money(d.amountMinor, r.currency)) + ' on ' + E(Y.dateLabel(d.date)) + '</div><div class="list-sub">' + E(d.method) + (d.reference ? ' · Ref ' + E(d.reference) : '') + (d.recipient ? ' · To ' + E(d.recipient) : '') + '</div></div></li>';
    }).join('') + '</ul>' : Y.empty('Nothing handed over yet', 'When the household hands over money, it appears here.');
    var entries = r.entries.length ? '<ul class="list">' + r.entries.map(function (e) {
      var tone = e.status === 'accepted' ? '' : e.status === 'submitted' ? '' : 'changed';
      var label = { submitted: 'Waiting for review', accepted: 'Accepted', rejected: 'Not accepted', clarify: 'More detail needed' }[e.status];
      var canResend = r.memberId === me.id && (e.status === 'rejected' || e.status === 'clarify');
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(money(e.amountMinor, r.currency)) + ' · ' + E(e.description || Y.categoryName(e.categoryId)) + '</div><div class="list-sub">' + E(Y.dateLabel(e.date)) + ' · ' + E(Y.categoryPath(e.categoryId)) + ' · ' + E(label) + (e.note ? ' — ' + E(e.note) : '') + '</div>' +
        (canResend ? '<details class="mt10"><summary class="small">Send this again</summary>' + entryForm(r, e) + '</details>' : '') + '</div><span class="chip' + (tone ? ' chip-' + tone : '') + '">' + E(label) + '</span></li>';
    }).join('') + '</ul>' : Y.empty('No spending reported yet', 'Add each expense as you spend it. Only accepted expenses count in the household.');
    var returns = r.returns.length ? '<ul class="list">' + r.returns.map(function (x) {
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(money(x.amountMinor, r.currency)) + ' returned</div><div class="list-sub">' + E(Y.dateLabel(x.date)) + ' · ' + E(x.status === 'confirmed' ? 'Confirmed' : x.status === 'rejected' ? 'Not confirmed' : 'Waiting for confirmation') + (x.note ? ' — ' + E(x.note) : '') + '</div></div></li>';
    }).join('') + '</ul>' : '';
    var clar = r.status === 'clarify' && r.memberId === me.id ? '<section class="card mt18"><h2 class="h-card-title">Answer the reviewer</h2><p class="small muted">' + E(r.clarifications.filter(function (c) { return !c.response; }).map(function (c) { return c.text; }).join(' ')) + '</p>' +
      '<form id="form-request-respond-' + E(r.id) + '" novalidate>' + area('rs-text-' + r.id, 'Your answer', '', '') + '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Send answer</button></form></section>' : '';
    var decision = r.decision && r.decision.note ? '<p class="small"><strong>Decision note:</strong> ' + E(r.decision.note) + (r.decision.conditions ? ' Conditions: ' + E(r.decision.conditions) : '') + '</p>' : '';
    var override = r.decision && r.decision.override ? '<p class="small muted">Approved past a household rule by the Owner: ' + E(r.decision.override.reason) + '</p>' : '';
    var cancel = r.memberId === me.id && ['submitted', 'review', 'clarify'].indexOf(r.status) >= 0 ? '<button class="btn btn-secondary btn-small" type="button" data-action="req-cancel" data-id="' + E(r.id) + '">Cancel this request</button>' : '';
    var addMore = r.memberId === me.id && ['approved', 'partial'].indexOf(r.status) >= 0 && open ? '<a class="btn btn-secondary btn-small" href="#/requests/new?parent=' + E(r.id) + '">Ask for more</a>' : '';
    var settleForm = canSettle ? '<section class="card mt18"><h2 class="h-card-title">Add an expense</h2><p class="small muted">You have ' + E(money(Y.reqOutstanding(r) - Y.reqPendingEntries(r) - Y.reqPendingReturns(r), r.currency)) + ' left to account for.</p>' +
      '<form id="form-request-entry-' + E(r.id) + '" novalidate>' + entryFields(r, null) + '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Submit expense</button></form></section>' : '';
    var returnForm = canSettle && Y.reqUnreturned(r) > 0 ? '<section class="card mt18"><h2 class="h-card-title">Return unused money</h2><p class="small muted">You still hold ' + E(money(Y.reqUnreturned(r), r.currency)) + '. The reviewer confirms it.</p>' +
      '<form id="form-request-return-' + E(r.id) + '" novalidate>' + returnFields(r) + '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Send return</button></form></section>' : '';
    return '<div class="screen">' + head(r.title, typeLabel(r.type) + ' · ' + Y.categoryPath(r.categoryId)) + (r.memberId === me.id ? nav('mine') : '') +
      '<div class="row-wrap">' + stageChip(r) + '</div>' +
      '<section class="kpi-grid mt18">' + fact('Asked', money(r.amountMinor, r.currency)) + fact('Approved', ['approved', 'partial'].indexOf(r.status) >= 0 ? money(r.approvedMinor, r.currency) : 'Not yet') + fact('Received', money(Y.reqDisbursed(r), r.currency)) + fact('Still to account for', open ? money(out, r.currency) : 'Settled') + '</section>' +
      (r.purpose ? '<p class="mt18">' + E(r.purpose) + '</p>' : '') + decision + override +
      '<div class="row-wrap mt10">' + cancel + addMore + '</div>' +
      clar +
      '<section class="mt18"><h2 class="h-card-title">Money received</h2>' + disb + '</section>' +
      '<section class="mt18"><h2 class="h-card-title">Spending reported</h2>' + entries + '</section>' + settleForm + returnForm +
      (returns ? '<section class="mt18"><h2 class="h-card-title">Returns</h2>' + returns + '</section>' : '') +
      '<section class="mt18"><h2 class="h-card-title">History</h2>' + timeline(r) + '</section></div>';
  };
  function entryFields(r, e) {
    return minorField('en-amount', 'Amount spent', e ? e.amountMinor : 0, r.currency) + textField('en-date', 'Date', e ? e.date : Y.isoToday(), 'date') +
      select('en-category', 'Category', expenseCategories(), e ? e.categoryId : 'grp-food') +
      textField('en-desc', 'What did you buy?', e ? e.description : '', 'text', 'Optional, for example “Vegetables, Saturday market”.', ' maxlength="120"') +
      select('en-method', 'How you paid', Y.REQ_PAY_METHODS.map(function (p) { return [p, p]; }), 'Cash');
  }
  function entryForm(r, e) { return '<form id="form-request-entry-edit-' + E(e.id) + '" novalidate>' + entryFields(r, e) + '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Send again</button></form>'; }
  function returnFields(r) {
    return minorField('rt-amount', 'Amount returned', Y.reqUnreturned(r), r.currency) + textField('rt-date', 'Date', Y.isoToday(), 'date') +
      select('rt-account', 'Returned to', accountOptions(r.currency).length ? accountOptions(r.currency) : [['', 'No account in ' + r.currency]], '') +
      select('rt-method', 'How', Y.REQ_PAY_METHODS.map(function (p) { return [p, p]; }), 'Cash') + textField('rt-note', 'Note (optional)', '', 'text', '', ' maxlength="240"');
  }

  /* ---------- reviewer: household board ---------- */
  S.requestBoard = function (params) {
    if (!Y.canReviewRequests()) return notAvailable('Only reviewers see the household board', 'The Owner can allow Admins to review requests from the Household settings.');
    var list = Y.reqsVisible();
    var f = { member: params.member || '', stage: params.stage || '', category: params.category || '', from: params.from || '', to: params.to || '' };
    var filtered = Y.reqFilter(list, f);
    var t = Y.reqTotals(list);
    var sections = [
      ['Needs your decision', filtered.filter(function (r) { return ['submitted', 'review', 'clarify'].indexOf(r.status) >= 0; })],
      ['Approved, waiting to be handed over', filtered.filter(function (r) { return Y.reqStage(r) === 'awaiting' || Y.reqStage(r) === 'partdisb'; })],
      ['Floats to settle', filtered.filter(function (r) { return Y.reqStage(r) === 'settle'; })],
      ['Settled', filtered.filter(function (r) { return Y.reqStage(r) === 'settled'; })],
      ['Not approved or cancelled', filtered.filter(function (r) { return ['rejected', 'cancelled'].indexOf(Y.reqStage(r)) >= 0; })]
    ];
    var memberOpts = [['', 'Everyone']].concat(Y.activeMembers().map(function (m) { return [m.id, m.name]; }));
    var stageOpts = [['', 'Any stage']].concat(Object.keys(Y.REQ_STAGE).map(function (k) { return [k, Y.REQ_STAGE[k]]; })).concat([['overdue', 'Overdue']]);
    var catOpts = [['', 'Any category']].concat(Y.state.data.categories.filter(function (c) { return c.kind === 'out' && !c.parentId && !c.archived; }).map(function (c) { return [c.id, c.name]; }));
    var filters = '<form class="card mt18" id="form-request-filter" novalidate><div class="grid-2">' + select('rf-member', 'Member', memberOpts, f.member) + select('rf-stage', 'Status', stageOpts, f.stage) + '</div>' +
      '<div class="grid-2">' + select('rf-category', 'Category', catOpts, f.category) + '<div class="field"><label for="rf-from">Requested from</label><input class="input" id="rf-from" type="date" value="' + E(f.from) + '"></div></div>' +
      '<div class="grid-2"><div class="field"><label for="rf-to">Requested to</label><input class="input" id="rf-to" type="date" value="' + E(f.to) + '"></div><div></div></div>' +
      '<button class="btn btn-secondary btn-small" type="submit">Apply filters</button></form>';
    var groups = sections.map(function (s) {
      if (!s[1].length) return '';
      return '<section class="mt18"><h2 class="h-card-title">' + E(s[0]) + ' · ' + s[1].length + '</h2><div class="list">' + s[1].map(function (r) {
        return '<a class="list-item" href="#/requests/review/' + E(r.id) + '"><div class="list-main"><div class="list-title">' + E(r.title) + '</div><div class="list-sub">' + E(memberName(r.memberId)) + ' · ' + E(typeLabel(r.type)) + ' · ' + E(Y.dateLabel(r.requestedOn)) + '</div></div><div class="right"><div class="kpi-value">' + E(money(r.amountMinor, r.currency)) + '</div>' + stageChip(r) + '</div></a>';
      }).join('') + '</div></section>';
    }).join('');
    var overdue = list.filter(Y.reqIsOverdue);
    return '<div class="screen">' + head('Household board', 'Who needs money, why, what needs a decision, and what is still with members.') + nav('board') +
      (overdue.length ? notice('warning', overdue.length + ' float' + (overdue.length === 1 ? ' is' : 's are') + ' past the settlement deadline.') : '') +
      '<section class="kpi-grid mt18">' + fact('Awaiting decisions', String(t.decisions)) + fact('Approved', money(t.approved)) + fact('Handed over', money(t.disbursed)) + fact('Outstanding floats', money(t.outstanding)) + fact('Expenses to review', money(t.awaitingSettlement)) + fact('Overdue', String(t.overdueCount)) + '</section>' +
      (t.unresolved ? '<p class="small muted mt10">' + t.unresolved + ' amount(s) can’t be converted to the household currency and are left out of these totals.</p>' : '') +
      filters + (groups || Y.empty('Nothing matches', 'Change the filters to see other requests.')) + '</div>';
  };

  /* ---------- reviewer: one request ---------- */
  S.requestReviewDetail = function (id) {
    if (!Y.canReviewRequests()) return notAvailable('Only reviewers see this', 'Ask the Owner for request review access.');
    var r = Y.reqById(id);
    if (!r) return notAvailable('Request not found', 'It may not exist in this household.');
    var canDisb = Y.canDisburseRequests(), open = r.settlement.status === 'open', isOwner = Y.isOwner();
    var pending = ['submitted', 'review', 'clarify'].indexOf(r.status) >= 0;
    var decide = pending ? '<section class="card mt18"><h2 class="h-card-title">Decide</h2>' + (r.status !== 'review' ? '<button class="btn btn-secondary btn-small" type="button" data-action="req-review" data-id="' + E(r.id) + '">Start review</button>' : '') +
      '<form id="form-request-decide-' + E(r.id) + '" novalidate>' + select('rd-decision', 'Decision', [['approve', 'Approve in full'], ['partial', 'Approve a lower amount'], ['clarify', 'Ask for more information'], ['reject', 'Not approved']], 'approve') +
      minorField('rd-amount', 'Approved amount (for a lower amount)', r.amountMinor, r.currency, 'Requested: ' + money(r.amountMinor, r.currency)) +
      area('rd-note', 'Note to the member', '', 'Required for a rejection or a request for information.') +
      area('rd-conditions', 'Conditions (optional)', '', 'For example “for groceries only”.') +
      (isOwner ? area('rd-override', 'Owner override reason (only if a household rule applies)', '', 'Recorded with the decision.') : '') +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Record decision</button></form></section>' : '';
    var entries = r.entries.length ? '<ul class="list">' + r.entries.map(function (e) {
      var review = e.status === 'submitted' ? '<div class="row-wrap mt10"><button class="btn btn-primary btn-small" type="button" data-action="req-entry-accept" data-id="' + E(r.id) + '" data-entry="' + E(e.id) + '">Accept</button></div>' +
        '<form id="form-request-entry-decide-' + E(e.id) + '" novalidate>' + select('ed-decision', 'Decision', [['reject', 'Not accepted'], ['clarify', 'Ask for detail']], 'reject') + area('ed-note', 'Explanation', '', 'Say what needs to change.') + '<button class="btn btn-secondary btn-small" type="submit">Send decision</button><div id="form-message" aria-live="polite"></div></form>' : '';
      return '<li class="list-item"><div class="list-main"><div class="list-title">' + E(money(e.amountMinor, r.currency)) + ' · ' + E(e.description || Y.categoryName(e.categoryId)) + '</div><div class="list-sub">' + E(Y.dateLabel(e.date)) + ' · ' + E(Y.categoryPath(e.categoryId)) + (e.note ? ' — ' + E(e.note) : '') + '</div>' + review + '</div></li>';
    }).join('') + '</ul>' : Y.empty('No spending reported', 'Entries appear here when the member reports them.');
    var disburse = ['approved', 'partial'].indexOf(r.status) >= 0 && open && Y.reqLeftToDisburse(r) > 0
      ? (canDisb ? '<section class="card mt18"><h2 class="h-card-title">Hand over money</h2><p class="small muted">Left to hand over: ' + E(money(Y.reqLeftToDisburse(r), r.currency)) + '. This moves money into a float account. It is not an expense.</p>' +
        '<form id="form-request-disburse-' + E(r.id) + '" novalidate>' + minorField('db-amount', 'Amount handed over', Y.reqLeftToDisburse(r), r.currency) +
        textField('db-date', 'Date', Y.isoToday(), 'date') + select('db-account', 'Paid from', accountOptions(r.currency).length ? accountOptions(r.currency) : [['', 'No account in ' + r.currency]], '') +
        select('db-method', 'How', Y.REQ_PAY_METHODS.map(function (p) { return [p, p]; }), r.payMethod || 'Bank transfer') + textField('db-recipient', 'Given to', memberName(r.memberId), 'text', '', ' maxlength="60"') +
        textField('db-ref', 'Reference (optional)', '', 'text', '', ' maxlength="60"') + area('db-notes', 'Notes (optional)', '', '') +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Record handover</button></form></section>'
        : notice('info', 'Your role can’t record money handed out. The Owner can allow it under Household permissions.'))
      : '';
    var returns = r.returns.filter(function (x) { return x.status === 'submitted'; }).map(function (x) {
      return '<div class="card mt10"><div class="list-title">' + E(money(x.amountMinor, r.currency)) + ' returned on ' + E(Y.dateLabel(x.date)) + '</div><div class="row-wrap mt10"><button class="btn btn-primary btn-small" type="button" data-action="req-return-confirm" data-id="' + E(r.id) + '" data-return="' + E(x.id) + '">Confirm money received back</button></div>' +
        '<form id="form-request-return-decide-' + E(x.id) + '" novalidate>' + area('rr-note', 'Reason, if it doesn’t match', '', '') + '<button class="btn btn-secondary btn-small" type="submit">Not confirmed</button><div id="form-message" aria-live="polite"></div></form></div>';
    }).join('');
    var close = open && Y.reqDisbursed(r) > 0 ? '<section class="card mt18"><h2 class="h-card-title">Close the settlement</h2>' +
      (Y.reqOutstanding(r) === 0 && !Y.reqPendingEntries(r) && !Y.reqPendingReturns(r) ? '<form id="form-request-close-' + E(r.id) + '" novalidate><button class="btn btn-primary" type="submit">Close: everything is accounted for</button></form>'
        : '<p class="small muted">Still with the member: ' + E(money(Y.reqOutstanding(r), r.currency)) + '. Confirm returns and review entries before closing.' + (isOwner ? '</p><form id="form-request-close-' + E(r.id) + '" novalidate>' + area('cl-reason', 'Owner override: reason for closing with money still outstanding', '', '') + '<button class="btn btn-secondary" type="submit">Close with reason</button></form>' : '</p>')) + '</section>' : '';
    return '<div class="screen">' + head(r.title, memberName(r.memberId) + ' · ' + typeLabel(r.type) + ' · ' + Y.categoryPath(r.categoryId)) + nav('board') +
      '<div class="row-wrap">' + stageChip(r) + '</div>' +
      '<section class="kpi-grid mt18">' + fact('Asked', money(r.amountMinor, r.currency)) + fact('Approved', ['approved', 'partial'].indexOf(r.status) >= 0 ? money(r.approvedMinor, r.currency) : '—') + fact('Handed over', money(Y.reqDisbursed(r), r.currency)) + fact('Still with member', money(Y.reqOutstanding(r), r.currency)) + '</section>' +
      (r.purpose ? '<p class="mt18">' + E(r.purpose) + '</p>' : '') + decide +
      (r.requiredBy ? '<p class="small muted">Needed by ' + E(Y.dateLabel(r.requiredBy)) + '</p>' : '') +
      '<section class="mt18"><h2 class="h-card-title">Spending reported</h2>' + entries + '</section>' +
      disburse + (returns ? '<section class="mt18"><h2 class="h-card-title">Money coming back</h2>' + returns + '</section>' : '') + close +
      '<section class="mt18"><h2 class="h-card-title">History</h2>' + timeline(r) + '</section></div>';
  };

  /* ---------- Owner: request rules ---------- */
  S.requestRules = function () {
    if (!Y.canEditRequestRules()) return notAvailable('Only the Owner sets request rules', 'Rules apply to every request in the household.');
    var rules = Y.reqRules(), cur = Y.cur();
    var roots = Y.state.data.categories.filter(function (c) { return c.kind === 'out' && !c.parentId && !c.archived; });
    var open = rules.categories || roots.map(function (c) { return c.id; });
    var cats = roots.map(function (c) {
      return '<div class="checkbox"><input id="rr-cat-' + E(c.id) + '" name="rrcat" type="checkbox" value="' + E(c.id) + '"' + (open.indexOf(c.id) >= 0 ? ' checked' : '') + '><label for="rr-cat-' + E(c.id) + '">' + E(c.name) + '</label></div>';
    }).join('');
    return '<div class="screen">' + head('Request rules', 'Every rule is off until you set it. Blank means no limit. Changes apply to requests raised and decided from now on.') + nav('rules') +
      '<form class="card mt18" id="form-request-rules" novalidate>' +
      minorField('rr-limit', 'Largest request (in ' + cur + ')', rules.limitMinor, cur, 'Leave empty for no limit.') +
      minorField('rr-threshold', 'Approval threshold (in ' + cur + ')', rules.thresholdMinor, cur, 'Above this, only the Owner decides. Leave empty for no threshold.') +
      textField('rr-advance', 'Raise up to this many days before the need-by date', rules.advanceDays === null || rules.advanceDays === undefined ? '' : String(rules.advanceDays), 'number', 'Leave empty for no limit.', ' min="0" inputmode="numeric"') +
      textField('rr-settle', 'Days to settle a float after it is handed over', rules.settlementDays === null || rules.settlementDays === undefined ? '' : String(rules.settlementDays), 'number', 'Leave empty for no deadline. Overdue floats are flagged, never blocked.', ' min="0" inputmode="numeric"') +
      '<fieldset class="mt10"><legend class="small">Categories open to requests</legend><p class="small muted">Leave all ticked for no restriction.</p>' + cats + '</fieldset>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary mt10" type="submit">Save rules</button></form></div>';
  };

  /* ---------- submitters: one dispatcher, so the shell stays small ---------- */
  Y.submitRequestForm = function (form, message, setError) {
    var id = form.id;
    if (id === 'form-request-new') {
      var cur = fieldVal(form, 'rq-currency');
      var amt = Y.parseMoneyText(fieldVal(form, 'rq-amount'), cur);
      if (amt === -1 || amt === null) { setError(form, 'rq-amount', 'Enter the amount as a number, for example 1 or 3000.'); return message(form, 'error', 'Enter the amount as a number.'); }
      var v = { title: fieldVal(form, 'rq-title'), amountMinor: amt, currency: cur, type: fieldVal(form, 'rq-type'), categoryId: fieldVal(form, 'rq-category'),
        purpose: fieldVal(form, 'rq-purpose'), requestedOn: fieldVal(form, 'rq-requested'), requiredBy: fieldVal(form, 'rq-required') || null, payMethod: fieldVal(form, 'rq-pay'), parentId: fieldVal(form, 'rq-parent') || null };
      if (!v.title) { setError(form, 'rq-title', 'Give the request a short title.'); return message(form, 'error', 'Give the request a short title.'); }
      var res = Y.reqRaise(v);
      if (res.error) { if (res.errors) Object.keys(res.errors).forEach(function (k) { var el = { amount: 'rq-amount', title: 'rq-title', category: 'rq-category', requestedOn: 'rq-requested', requiredBy: 'rq-required', currency: 'rq-currency', type: 'rq-type', payMethod: 'rq-pay', parent: 'rq-parent' }[k]; if (el && form.querySelector('#' + el)) setError(form, el, res.errors[k]); }); return message(form, 'error', res.error); }
      Y.flash('Request sent. The household reviews it; nothing is paid until it is approved.');
      return Y.go('#/requests/' + res.request.id);
    }
    var rid = null;
    if (id.indexOf('form-request-respond-') === 0) {
      rid = id.slice('form-request-respond-'.length);
      var rs = Y.reqRespond(rid, fieldVal(form, 'rs-text-' + rid));
      if (rs.error) return message(form, 'error', rs.error);
      Y.flash('Answer sent to the reviewer.'); return Y.go('#/requests/' + rid);
    }
    if (id.indexOf('form-request-entry-edit-') === 0) {
      var eid = id.slice('form-request-entry-edit-'.length);
      var ed = findEntryRequest(eid);
      if (!ed) return message(form, 'error', 'That entry isn’t on a request.');
      var ea = Y.parseMoneyText(fieldVal(form, 'en-amount'), ed.r.currency);
      if (ea === -1 || ea === null) { setError(form, 'en-amount', 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
      var er = Y.reqResubmitEntry(ed.r.id, eid, { amountMinor: ea, date: fieldVal(form, 'en-date'), categoryId: fieldVal(form, 'en-category'), description: fieldVal(form, 'en-desc') });
      if (er.error) return message(form, 'error', er.error);
      Y.flash('Sent again for review.'); return Y.go('#/requests/' + ed.r.id);
    }
    if (id.indexOf('form-request-entry-decide-') === 0) {
      var edid = id.slice('form-request-entry-decide-'.length), ero = findEntryRequest(edid);
      if (!ero) return message(form, 'error', 'That entry isn’t on a request.');
      var edr = Y.reqDecideEntry(ero.r.id, edid, { decision: fieldVal(form, 'ed-decision'), note: fieldVal(form, 'ed-note') });
      if (edr.error) { setError(form, 'ed-note', edr.error); return message(form, 'error', edr.error); }
      Y.flash('Decision sent to the member.'); return Y.go('#/requests/review/' + ero.r.id);
    }
    if (id.indexOf('form-request-entry-') === 0) {
      rid = id.slice('form-request-entry-'.length);
      var rq = Y.reqById(rid), aa = rq ? Y.parseMoneyText(fieldVal(form, 'en-amount'), rq.currency) : null;
      if (!rq) return message(form, 'error', 'That request isn’t in this household.');
      if (aa === -1 || aa === null) { setError(form, 'en-amount', 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
      var sres = Y.reqSubmitEntry(rid, { amountMinor: aa, date: fieldVal(form, 'en-date'), categoryId: fieldVal(form, 'en-category'), description: fieldVal(form, 'en-desc'), method: fieldVal(form, 'en-method') });
      if (sres.error) { if (sres.field) setError(form, 'en-' + sres.field, sres.error); return message(form, 'error', sres.error); }
      Y.flash('Expense reported. It counts once a reviewer accepts it.'); return Y.go('#/requests/' + rid);
    }
    if (id.indexOf('form-request-return-decide-') === 0) {
      var rtid = id.slice('form-request-return-decide-'.length), rr = null;
      Y.state.data.moneyRequests.forEach(function (x) { if (Y.find(x.returns, rtid)) rr = x; });
      if (!rr) return message(form, 'error', 'That return isn’t on a request.');
      var rj = Y.reqRejectReturn(rr.id, rtid, fieldVal(form, 'rr-note'));
      if (rj.error) return message(form, 'error', rj.error);
      Y.flash('Return not confirmed. The member has been told why.'); return Y.go('#/requests/review/' + rr.id);
    }
    if (id.indexOf('form-request-return-') === 0) {
      rid = id.slice('form-request-return-'.length);
      var rt = Y.reqSubmitReturn(rid, { amountMinor: Y.parseMoneyText(fieldVal(form, 'rt-amount'), (Y.reqById(rid) || {}).currency), date: fieldVal(form, 'rt-date'), accountId: fieldVal(form, 'rt-account'), method: fieldVal(form, 'rt-method'), note: fieldVal(form, 'rt-note') });
      if (rt.error) { if (rt.field) setError(form, 'rt-' + rt.field, rt.error); return message(form, 'error', rt.error); }
      Y.flash('Return sent. A reviewer confirms it before it is recorded.'); return Y.go('#/requests/' + rid);
    }
    if (id.indexOf('form-request-decide-') === 0) {
      rid = id.slice('form-request-decide-'.length);
      var rq2 = Y.reqById(rid);
      var dv = { decision: fieldVal(form, 'rd-decision'), note: fieldVal(form, 'rd-note'), conditions: fieldVal(form, 'rd-conditions'), overrideReason: fieldVal(form, 'rd-override') };
      if (dv.decision === 'partial' || dv.decision === 'approve') {
        var pa = Y.parseMoneyText(fieldVal(form, 'rd-amount'), rq2 ? rq2.currency : Y.cur());
        if (pa === -1) { setError(form, 'rd-amount', 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
        dv.amountMinor = dv.decision === 'approve' ? (rq2 ? rq2.amountMinor : null) : pa;
        if (dv.decision === 'partial' && pa === null) { setError(form, 'rd-amount', 'Enter the amount to approve.'); return message(form, 'error', 'Enter the amount to approve.'); }
        if (dv.decision === 'partial' && rq2 && pa === rq2.amountMinor) dv.decision = 'approve';
      }
      var dres = Y.reqDecide(rid, dv);
      if (dres.error) { if (dres.field) setError(form, dres.field === 'overrideReason' ? 'rd-override' : 'rd-' + dres.field, dres.error); return message(form, 'error', dres.error); }
      Y.flash('Decision recorded. The member has been told.'); return Y.go('#/requests/review/' + rid);
    }
    if (id.indexOf('form-request-disburse-') === 0) {
      rid = id.slice('form-request-disburse-'.length);
      var dq = Y.reqById(rid);
      var dam = Y.parseMoneyText(fieldVal(form, 'db-amount'), dq ? dq.currency : Y.cur());
      if (dam === -1 || dam === null) { setError(form, 'db-amount', 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
      var dsb = Y.reqDisburse(rid, { amountMinor: dam, date: fieldVal(form, 'db-date'), accountId: fieldVal(form, 'db-account'), method: fieldVal(form, 'db-method'), recipient: fieldVal(form, 'db-recipient'), reference: fieldVal(form, 'db-ref'), notes: fieldVal(form, 'db-notes') });
      if (dsb.error) { if (dsb.field) setError(form, 'db-' + dsb.field, dsb.error); return message(form, 'error', dsb.error); }
      Y.flash('Handover recorded. The money is in the float account, not spent.'); return Y.go('#/requests/review/' + rid);
    }
    if (id.indexOf('form-request-close-') === 0) {
      rid = id.slice('form-request-close-'.length);
      var cres = Y.reqCloseSettlement(rid, { reason: fieldVal(form, 'cl-reason') });
      if (cres.error) return message(form, 'error', cres.error);
      Y.flash('Settlement closed. The record is kept.'); return Y.go('#/requests/review/' + rid);
    }
    if (id === 'form-request-filter') {
      var q = [];
      ['member', 'stage', 'category', 'from', 'to'].forEach(function (k) {
        var val = fieldVal(form, { member: 'rf-member', stage: 'rf-stage', category: 'rf-category', from: 'rf-from', to: 'rf-to' }[k]);
        if (val) q.push(k + '=' + encodeURIComponent(val));
      });
      return Y.go('#/requests/review' + (q.length ? '?' + q.join('&') : ''));
    }
    if (id === 'form-request-rules') {
      var cats = Array.prototype.slice.call(form.querySelectorAll('input[name="rrcat"]'));
      var allCats = cats.map(function (c) { return c.value; }), picked = cats.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
      var lim = Y.parseMoneyText(fieldVal(form, 'rr-limit'), Y.cur()), thr = Y.parseMoneyText(fieldVal(form, 'rr-threshold'), Y.cur());
      if (lim === -1) { setError(form, 'rr-limit', 'Enter the amount as a number, or leave it empty.'); return message(form, 'error', 'Enter the amount as a number.'); }
      if (thr === -1) { setError(form, 'rr-threshold', 'Enter the amount as a number, or leave it empty.'); return message(form, 'error', 'Enter the amount as a number.'); }
      var adv = fieldVal(form, 'rr-advance'), set = fieldVal(form, 'rr-settle');
      if ((adv && !/^\d{1,3}$/.test(adv)) || (set && !/^\d{1,3}$/.test(set))) return message(form, 'error', 'Days must be whole numbers, 0 or more.');
      Y.state.data.requestRules = { limitMinor: lim, thresholdMinor: thr, advanceDays: adv === '' ? null : Number(adv), settlementDays: set === '' ? null : Number(set), categories: picked.length === allCats.length ? null : picked };
      Y.persist();
      Y.flash('Request rules saved. They apply from now on.');
      return Y.go('#/requests/rules');
    }
    return undefined;
  };
  function findEntryRequest(entryId) {
    var found = null;
    Y.state.data.moneyRequests.forEach(function (x) { if (!found && Y.find(x.entries, entryId)) found = { r: x }; });
    return found;
  }

  /* ---------- actions on buttons ---------- */
  Y.requestAction = function (name, el) {
    var id = el.getAttribute('data-id');
    if (name === 'req-read') { Y.reqMarkRead(id); return; }
    if (name === 'req-review') { var rv = Y.reqDecide(id, { decision: 'review' }); if (rv.error) Y.flash(rv.error); return Y.go('#/requests/review/' + id); }
    if (name === 'req-cancel') { var cx = Y.reqCancel(id); Y.flash(cx.error || 'Request cancelled. Nothing was recorded.'); return Y.go('#/requests/' + id); }
    if (name === 'req-entry-accept') { var ea = Y.reqAcceptEntry(id, el.getAttribute('data-entry')); Y.flash(ea.error || 'Accepted. It is now a household expense, recorded once.'); return Y.go('#/requests/review/' + id); }
    if (name === 'req-return-confirm') { var rc = Y.reqConfirmReturn(id, el.getAttribute('data-return')); Y.flash(rc.error || 'Confirmed. The money is back in the chosen account.'); return Y.go('#/requests/review/' + id); }
  };

  /* ---------- Owner dashboard for money visibility, reached from the board ---------- */
  Y.requestsDashboardHtml = function () {
    if (!Y.canReviewRequests() && !Y.canRaiseRequest()) return '';
    var list = Y.canReviewRequests() ? Y.reqsVisible() : Y.reqsForMember(Y.me().id);
    var t = Y.reqTotals(list), waiting = list.filter(function (r) { return ['submitted', 'review', 'clarify'].indexOf(r.status) >= 0; }).length;
    var link = Y.canReviewRequests() ? '#/requests/review' : '#/requests';
    return '<section class="card decl-dash" aria-labelledby="req-dash-title"><div class="row-wrap jc-between"><div><p class="eyebrow">Money requests</p><h2 class="h-card-title" id="req-dash-title">' +
      (Y.canReviewRequests() ? (waiting ? waiting + ' waiting for a decision' : 'Nothing waiting for a decision') : 'Your requests') + '</h2></div><a class="small" href="' + link + '">Open</a></div>' +
      '<p class="small muted mt10">' + (Y.canReviewRequests() ? 'Outstanding floats: ' + E(money(t.outstanding)) + (t.overdueCount ? ' · ' + t.overdueCount + ' overdue' : '') : 'Open your requests to see what is approved and what to settle.') + '</p></section>';
  };
})();
