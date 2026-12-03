/* YUMNAN Phase 4 screens: Savings & Insights. Presentation and user actions only. Every figure comes from guidance-engine.js.
   Suggestions are never applied automatically: accepting one opens a habit form, and saving that form is the person's choice. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function money(v, code) { return Y.moneyIn(v, code || Y.cur()); }
  function amountText(minor) { var d = Y.digitsOf(Y.cur()); return minor ? (minor / Math.pow(10, d)).toFixed(d) : ''; }
  function fieldVal(form, id) { var el = form.querySelector('#' + id); return el ? String(el.value || '').trim() : ''; }
  function moneyField(id, label, minor, hint) {
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label><input class="input" id="' + id + '" type="text" inputmode="decimal" value="' + E(amountText(minor)) + '" placeholder="0.00">' +
      (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function textField(id, label, value, type, hint) {
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label><input class="input" id="' + id + '" type="' + (type || 'text') + '" value="' + E(value || '') + '">' +
      (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function select(id, label, options, value, hint) {
    return '<div class="field"><label for="' + id + '">' + E(label) + '</label><select class="input" id="' + id + '">' +
      options.map(function (o) { return '<option value="' + E(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + E(o[1]) + '</option>'; }).join('') +
      '</select>' + (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function nav(current) {
    var items = [['#/insights', 'Overview', 'overview'], ['#/insights/habits', 'Savings habits', 'habits'], ['#/insights/goals', 'Goals', 'goals'],
      ['#/insights/emergency', 'Emergency reserve', 'emergency'], ['#/insights/forecast', 'Forecast', 'forecast'], ['#/insights/debt', 'Debt guidance', 'debt']];
    return '<nav class="row-wrap mt10 income-nav" aria-label="Savings sections">' + items.map(function (i) {
      return '<a class="chip-btn' + (i[2] === current ? ' is-on' : '') + '" href="' + i[0] + '"' + (i[2] === current ? ' aria-current="page"' : '') + '>' + E(i[1]) + '</a>';
    }).join('') + '</nav>';
  }
  function head(title, lead, back) {
    return '<div class="screen-head"><p class="eyebrow"><a href="#/insights">Savings &amp; insights</a>' + (back ? ' / ' + E(back) : '') + '</p><h1 class="display">' + E(title) + '</h1>' + (lead ? '<p>' + E(lead) + '</p>' : '') + '</div>';
  }
  function gate() {
    if (!Y.can('fin_household') && !Y.can('dash_household')) return Y.unavailable('Not available for your role', 'Savings guidance is shown to people who can see household finances.');
    return null;
  }
  function range(r, cur) {
    if (r.low === null || r.high === null || r.low === undefined) return '';
    if (r.low === r.high || r.low === 0 && r.high === 0) return r.high ? money(r.high, cur) : '';
    return money(r.low, cur) + ' – ' + money(r.high, cur);
  }
  function statusChip(s) {
    var map = { new: ['New', 'neutral'], accepted: ['Accepted', 'ok'], in_progress: ['In progress', 'ok'], completed: ['Completed', 'ok'] };
    var m = map[s] || [s, 'neutral'];
    return Y.chip(m[0], m[1]);
  }
  function recCard(r) {
    var cur = Y.cur();
    var actions = '';
    if (r.kind === 'saving' && r.suggestedHabit) actions += '<button class="btn btn-primary btn-small" type="button" data-action="rec-accept" data-id="' + E(r.key) + '">Accept and adjust</button>';
    if (r.status === 'accepted') actions += '<button class="btn btn-secondary btn-small" type="button" data-action="rec-status" data-id="' + E(r.key) + '" data-value="completed">Mark completed</button>';
    actions += '<button class="btn btn-secondary btn-small" type="button" data-action="rec-status" data-id="' + E(r.key) + '" data-value="snoozed" data-until="' + E(Y.addDays(Y.isoToday(), 7)) + '">Snooze a week</button>';
    actions += '<button class="btn btn-secondary btn-small" type="button" data-action="rec-status" data-id="' + E(r.key) + '" data-value="dismissed">Not for me</button>';
    var est = range(r, cur);
    return '<li class="list-item static rec-item"><div class="list-main"><div class="list-title">' + E(r.title) + ' ' + statusChip(r.status) + '</div>' +
      '<div class="list-sub">' + E(r.noticed) + '</div><p class="small mt10"><strong>Why it matters:</strong> ' + E(r.why) + '</p><p class="small"><strong>Suggestion:</strong> ' + E(r.action) + '</p>' +
      (est ? '<p class="small"><strong>Potential:</strong> ' + E(est) + (r.frequency ? ' · ' + E(r.frequency) : '') + '</p>' : '') +
      '<p class="small muted">Confidence: ' + E(r.confidence) + ' · Generated ' + E(Y.dateLabel(r.generatedOn)) + '</p>' +
      '<details class="mt10"><summary class="small">How this was worked out</summary><p class="small">' + E(r.method) + '</p></details>' +
      '<p class="small muted mt10">This is a suggestion, not a judgement. Nothing moves until you choose to act.</p>' +
      '<div class="row-wrap mt10">' + actions + '</div></div></li>';
  }

  /* ---------- overview ---------- */
  S.insights = function () {
    var g = gate(); if (g) return g;
    var snap = Y.guideSnapshot(), h = snap.health, cur = Y.cur();
    var focus = snap.visible.filter(function (r) { return r.kind === 'saving' || r.kind === 'debt'; })[0];
    var ess = snap.recs.filter(function (r) { return r.key === 'emergency-gap'; })[0];
    var habitPlan = Y.guidanceData().habits.reduce(function (s, x) { return s + Y.habitAverageMonthly(x.amount, x.frequency) * (x.status === 'active' ? 1 : 0); }, 0);
    var yearPlan = Y.guidanceData().habits.reduce(function (s, x) { return s + (x.status === 'active' ? Y.countOccurrences(x.frequency, x.startDate, Y.isoToday(), Y.addDays(Y.isoToday(), 364)) * x.amount : 0); }, 0);
    var provisional = h.provisional ? '<p class="chip chip-neutral">Provisional</p>' : '';
    var insight = snap.insight ? '<section class="card mt14 insight-card" aria-label="Today"><p class="eyebrow">Today</p><p>' + E(snap.insight.text) + '</p></section>' : '';
    var what = h.surplusKnown ?
      '<section class="kpis mt14">' + tile('Available surplus', h.surplus, 'Income received less spending and commitments, ' + Y.monthName(h.month)) +
        tile('Still unallocated', h.unallocated, 'Surplus not yet set aside') + tile('Set aside this month', h.savingsContributions, 'Goal transfers and savings entries') +
        tile('Savings rate', null, h.savingsRate === null ? 'Needs income recorded' : Math.round(h.savingsRate * 10) / 10 + '% of income received', h.savingsRate) + '</section>' :
      '<section class="card mt14"><p>No income is recorded for ' + E(Y.monthName(h.month)) + ', so YUMNAN cannot say how much you can save yet. Record your income to see this.</p><a class="small" href="#/income">Go to income</a></section>';
    var recList = snap.visible.length ? '<ul class="list">' + snap.visible.map(recCard).join('') + '</ul>' :
      Y.empty('Nothing new to look at', 'Suggestions appear here when your records show something to look at. Dismissed or snoozed ones are kept out of view.');
    var habitsList = Y.guidanceData().habits.length ? '<ul class="list">' + Y.guidanceData().habits.map(function (x) {
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(x.title) + ' ' + (x.status === 'active' ? '' : Y.chip(x.status, 'neutral')) + '</div><div class="list-sub">' +
        E(money(x.amount)) + ' · ' + E(freqWord(x.frequency)) + ' · about ' + E(money(Y.habitAverageMonthly(x.amount, x.frequency))) + ' a month</div></div><a class="small" href="#/insights/habits">Manage</a></li>';
    }).join('') + '</ul>' : '<p class="small muted">No savings habits yet. Start with as little as ₹1.</p>';
    var detail = '<details class="mt14 card"><summary>How these numbers are worked out</summary><ul class="small stack mt10">' +
      '<li>Available surplus = income received − spending − commitments (loan repayments, fees, insurance and tax). Credit card payments are not counted, because the purchases on the card are.</li>' +
      '<li>Savings rate = contributions to goals and savings entries ÷ income received × 100.</li>' +
      '<li>Employee PF is taken from payroll and is not spending or new savings. Employer PF is not income.</li>' +
      '<li>Transfers between your own accounts are not counted anywhere.</li>' +
      '<li>Amounts in other currencies use the rate on each entry’s date. Entries with no rate are left out and counted in the notes.</li></ul></details>';
    var gaps = h.completeness.length ? '<section class="card mt14"><h2 class="h-card-title">What would improve these suggestions</h2><ul class="small stack">' + h.completeness.map(function (c) { return '<li>' + E(c) + '</li>'; }).join('') + '</ul></section>' : '';
    var focusCard = focus ? '<section class="card mt14"><p class="eyebrow">What to focus on next</p><h2 class="h-card-title">' + E(focus.title) + '</h2><p class="small">' + E(focus.action) + '</p></section>' :
      (ess ? '' : '<section class="card mt14"><p class="eyebrow">What to focus on next</p><p class="small">Keep recording. Suggestions come from your own patterns.</p></section>');
    return head('Savings & insights', 'What you can save, where you can save it, and how much it could grow to. Start with as little as ₹1.', null) + nav('overview') + provisional + insight +
      what + focusCard +
      '<section class="card mt14" aria-labelledby="where-save"><h2 class="h-card-title" id="where-save">Where you can save</h2>' + recList + '</section>' +
      '<div class="dash-two mt14"><section class="card"><h2 class="h-card-title">Savings habits</h2>' + habitsList +
      '<div class="row-wrap mt10"><a class="btn btn-primary btn-small" href="#/insights/habits?new=1">Add a habit</a></div></section>' +
      '<section class="card"><h2 class="h-card-title">How much could this add up to?</h2>' +
      '<dl class="facts"><dt>Habits, a typical month</dt><dd>' + E(money(habitPlan)) + '</dd><dt>Habits, next 12 months (planned)</dt><dd>' + E(money(yearPlan)) + '</dd></dl>' +
      '<table class="table mt10"><thead><tr><th scope="col">Habit</th><th scope="col">About a month</th></tr></thead><tbody>' +
      [[1, 'daily'], [5, 'daily'], [10, 'daily'], [20, 'daily'], [50, 'weekly']].map(function (x) { return '<tr><td>₹' + x[0] + ' ' + freqWord(x[1]) + '</td><td>' + E(money(Y.habitAverageMonthly(x[0] * Math.pow(10, Y.digitsOf(cur)), x[1]))) + '</td></tr>'; }).join('') +
      '</tbody></table><a class="small" href="#/insights/forecast">Try your own amounts in the forecast</a></section></div>' +
      '<section class="card mt14"><h2 class="h-card-title">Your savings habits</h2>' + habitsList + '</section>' +
      gaps + detail;
  };
  function freqWord(f) { return f === 'daily' ? 'a day' : f === 'weekly' ? 'a week' : 'a month'; }
  function tile(label, minor, sub, pct) {
    var value = pct !== undefined && pct !== null ? (pct === null ? '—' : Math.round(pct * 10) / 10 + '%') : (minor === null ? '—' : money(minor));
    if (pct === null) value = '—';
    return '<div class="kpi"><span class="eyebrow">' + E(label) + '</span><span class="kpi-value">' + E(value) + '</span><span class="small muted">' + E(sub) + '</span></div>';
  }

  /* ---------- habits ---------- */
  S.insightsHabits = function (params) {
    var g = gate(); if (g) return g;
    var st = Y.guidanceData(), cur = Y.cur();
    var edit = params && params.edit ? Y.find(st.habits, params.edit) : null;
    var fromRec = null;
    if (params && params.new && params.new !== '1') {
      var rec = Y.guideRecommendations(Y.guideHealth(Y.shiftMonth(Y.monthPrefix(), 1))).filter(function (r) { return r.key === params.new; })[0];
      fromRec = rec && rec.suggestedHabit ? rec : null;
    }
    var list = st.habits.length ? '<ul class="list">' + st.habits.map(function (x) {
      var rec = Y.habitRecordedIn(x, Y.monthStart(Y.monthPrefix()), Y.monthEnd(Y.monthPrefix()));
      var plan = Y.habitPlanIn(x, Y.monthStart(Y.monthPrefix()), Y.monthEnd(Y.monthPrefix()));
      var goal = x.goalId ? Y.find(Y.state.data.goals, x.goalId) : null;
      var buttons = x.status === 'active' ? '<button class="btn btn-secondary btn-small" type="button" data-action="habit-status" data-id="' + E(x.id) + '" data-value="paused">Pause</button>' +
          '<button class="btn btn-secondary btn-small" type="button" data-action="habit-status" data-id="' + E(x.id) + '" data-value="stopped">Stop</button>' :
        '<button class="btn btn-secondary btn-small" type="button" data-action="habit-status" data-id="' + E(x.id) + '" data-value="active">Resume</button>';
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(x.title) + ' ' + (x.status === 'active' ? '' : Y.chip(x.status === 'paused' ? 'Paused' : 'Stopped', 'neutral')) + '</div>' +
        '<div class="list-sub">' + E(money(x.amount)) + ' ' + E(freqWord(x.frequency)) + (goal ? ' · goal: ' + E(goal.name) : '') + '</div>' +
        '<div class="list-sub">Planned this month ' + E(money(plan)) + ' · recorded ' + E(money(rec)) + '</div></div>' +
        '<div class="row-actions"><a class="small" href="#/insights/habits?edit=' + E(x.id) + '">Edit</a> ' + buttons + '</div>' +
        (x.status !== 'stopped' ? '<form class="mt10 habit-record" id="form-habit-record-' + E(x.id) + '" data-id="' + E(x.id) + '" novalidate>' + textField('hr-date-' + x.id, 'Date', Y.isoToday(), 'date') +
          moneyField('hr-amount-' + x.id, 'Amount set aside', x.amount, 'This records what you set aside. It does not move money.') +
          '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Record saving</button></form>' : '') + '</li>';
    }).join('') + '</ul>' : Y.empty('No habits yet', 'Add a habit to save as little as ₹1 a day, or any amount on a schedule you choose.');
    var goalOpts = [['', 'No goal']].concat(Y.state.data.goals.filter(function (x) { return x.status === 'active'; }).map(function (x) { return [x.id, x.name]; }));
    var base = edit || (fromRec ? { title: fromRec.suggestedHabit.title, amount: fromRec.suggestedHabit.amount, frequency: fromRec.suggestedHabit.frequency, startDate: Y.isoToday(), goalId: null } : null);
    var form = (params && (params.new !== undefined || params.edit)) ? '<section class="card mt14"><h2 class="h-card-title">' + (edit ? 'Edit habit' : 'New habit') + '</h2>' +
      (fromRec ? '<p class="small muted">Starting from a suggestion. Change anything you like before saving.</p>' : '') +
      '<form id="form-habit" data-id="' + E(edit ? edit.id : '') + '" data-source="' + E(fromRec ? fromRec.key : '') + '" novalidate>' +
      textField('hb-title', 'Name', base ? base.title : '', 'text') +
      moneyField('hb-amount', 'Amount each time (from ₹1)', base ? base.amount : 0, 'Any amount from ₹1. Nothing is moved from your accounts.') +
      select('hb-frequency', 'How often', [['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']], base ? base.frequency : 'daily') +
      select('hb-goal', 'Savings goal (optional)', goalOpts, edit ? (edit.goalId || '') : '', 'Each habit counts for one goal only.') +
      textField('hb-start', 'Start date', edit ? edit.startDate : Y.isoToday(), 'date') +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">' + (edit ? 'Save habit' : 'Add habit') + '</button></form></section>' : '<div class="row-wrap mt14"><a class="btn btn-primary" href="#/insights/habits?new=1">Add a habit</a></div>';
    return head('Savings habits', 'Small, regular amounts you choose. Recording a saving tells YUMNAN what you set aside. It does not move money between accounts.', 'Habits') + nav('habits') +
      '<section class="card mt14">' + list + '</section>' + form;
  };

  /* ---------- goals ---------- */
  S.insightsGoals = function () {
    var g = gate(); if (g) return g;
    var today = Y.isoToday(), cp = Y.monthPrefix();
    var rows = Y.state.data.goals.filter(function (x) { return x.status !== 'archived'; }).map(function (x) {
      var target = Y.goalTargetMaster(x), saved = Y.goalProgress(x.id), remaining = Math.max(0, target - saved);
      var months = x.targetDate && x.targetDate > today ? Math.max(1, Y.monthsBetween(cp, x.targetDate.slice(0, 7))) : 12;
      var suggested = target ? Math.ceil(remaining / months) : null;
      var pct = target ? Math.min(100, Math.round(saved * 100 / target)) : 0;
      var fromHabits = Y.guidanceData().habits.filter(function (h) { return h.goalId === x.id && h.status === 'active'; });
      var planned = fromHabits.reduce(function (s, h) { return s + Y.habitAverageMonthly(h.amount, h.frequency); }, 0);
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(x.name) + ' ' + (x.status !== 'active' ? Y.chip(x.status, 'neutral') : '') + '</div>' +
        '<dl class="facts small mt10"><dt>Target</dt><dd>' + E(money(target)) + '</dd><dt>Current</dt><dd>' + E(money(saved)) + '</dd><dt>Remaining</dt><dd>' + E(money(remaining)) + '</dd>' +
        '<dt>Target date</dt><dd>' + E(x.targetDate ? Y.dateLabel(x.targetDate) : 'Not set') + '</dd><dt>Suggested a month</dt><dd>' + E(suggested === null ? '—' : money(suggested)) + '</dd>' +
        '<dt>Actual, 3-month average</dt><dd>' + E(money(Y.goalPace(x))) + '</dd><dt>Planned by habits</dt><dd>' + E(money(Math.round(planned))) + '</dd></dl>' +
        '<div class="progress" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + E(x.name) + ' progress"><span style="width:' + pct + '%"></span></div>' +
        '<p class="small muted">' + pct + '% of target. Habit amounts are plans, so they are not added to the current amount.</p></div></li>';
    }).join('');
    return head('Goals', 'Progress is based on what has actually been set aside. Planned habit amounts are shown separately, so the same money is never counted twice.', 'Goals') + nav('goals') +
      '<section class="card mt14">' + (rows ? '<ul class="list">' + rows + '</ul>' : Y.empty('No goals yet', 'Create a savings goal and it appears here.')) + '</section>';
  };

  /* ---------- emergency reserve ---------- */
  S.insightsEmergency = function () {
    var g = gate(); if (g) return g;
    var em = Y.guidanceData().emergency, ess = Y.guideEssentialMonthly();
    var base = em.essentialOverride !== null ? em.essentialOverride : ess.value;
    var plan = Y.guideEmergency({ essentialMonthly: base, targetMonths: em.targetMonths, saved: Y.guideEmergencySaved(), monthsToTarget: em.monthsToTarget });
    var card = plan.ready ? '<dl class="facts"><dt>Essential spending a month</dt><dd>' + E(money(plan.essentialMonthly)) + '</dd>' +
      '<dt>Target (' + plan.targetMonths + ' months)</dt><dd>' + E(money(plan.target)) + '</dd><dt>Emergency savings now</dt><dd>' + E(money(plan.saved)) + '</dd>' +
      '<dt>Remaining</dt><dd>' + E(money(plan.remaining)) + '</dd><dt>Suggested a month</dt><dd>' + E(money(plan.suggested)) + '</dd></dl>' +
      '<div class="progress mt10" role="progressbar" aria-valuenow="' + plan.progress + '" aria-valuemin="0" aria-valuemax="100" aria-label="Emergency reserve progress"><span style="width:' + plan.progress + '%"></span></div>' +
      '<p class="small muted mt10">Only money in a goal named Emergency counts here. Property, jewellery, locked investments and account balances are not treated as immediately available emergency cash.</p>' :
      '<p>Record at least one month of spending, or enter your essential monthly spending below, to see the reserve.</p>';
    var form = '<form id="form-emergency" novalidate>' +
      select('em-months', 'Reserve target', [[3, '3 months: steady income, few dependants'], [6, '6 months: the usual starting point'], [9, '9 months: variable income or dependants'], [12, '12 months: self-employed or uncertain income']], em.targetMonths, 'Choose what fits your circumstances. Nothing is assumed for you.') +
      textField('em-to', 'Months to reach it', em.monthsToTarget, 'number', 'Used to work out the suggested monthly amount.') +
      moneyField('em-override', 'Essential spending a month (optional, overrides the record)', em.essentialOverride, 'Leave empty to use the average of recent months.') +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Save assumptions</button></form>';
    return head('Emergency reserve', 'A cushion for unexpected costs. Shown from your own essential spending, with every assumption visible and editable.', 'Emergency') + nav('emergency') +
      '<section class="card mt14"><h2 class="h-card-title">Your reserve</h2>' + card + '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Assumptions</h2>' + form + '</section>';
  };

  /* ---------- forecast ---------- */
  S.insightsForecast = function () {
    var g = gate(); if (g) return g;
    var f = Y.guidanceData().forecast, start = Y.isoToday(), H = [3, 6, 12, 36, 60];
    var inp = { daily: f.daily, weekly: f.weekly, monthly: f.monthly, oneTime: f.oneTime, increasePct: f.increasePct, annualReturnPct: f.annualReturnPct };
    var ptsMinor = Math.pow(10, Y.digitsOf(Y.cur()));
    var calc = Y.guideForecast({ daily: Math.round(inp.daily * ptsMinor), weekly: Math.round(inp.weekly * ptsMinor), monthly: Math.round(inp.monthly * ptsMinor),
      oneTime: Math.round(inp.oneTime * ptsMinor), increasePct: inp.increasePct, annualReturnPct: inp.annualReturnPct }, start, H);
    var table = '<table class="table mt10"><thead><tr><th scope="col">Period</th><th scope="col">Contributions</th><th scope="col">Projected total</th><th scope="col">Assumed growth</th></tr></thead><tbody>' +
      H.map(function (h) {
        var r = calc[h];
        var label = h >= 12 ? (h / 12) + (h === 12 ? ' year' : ' years') : h + ' months';
        return '<tr><td>' + E(label) + '</td><td>' + E(money(r.contributed)) + '</td><td>' + E(money(r.value)) + '</td><td>' + E(money(r.growth)) + '</td></tr>';
      }).join('') + '</tbody></table>';
    var form = '<form id="form-forecast" novalidate>' +
      moneyField('fc-daily', 'Saved each day', Math.round(f.daily * ptsMinor), 'From ₹1. Leave 0 for none.') +
      moneyField('fc-weekly', 'Saved each week', Math.round(f.weekly * ptsMinor)) +
      moneyField('fc-monthly', 'Saved each month', Math.round(f.monthly * ptsMinor)) +
      moneyField('fc-oneoff', 'One-time amount to start with', Math.round(f.oneTime * ptsMinor)) +
      textField('fc-increase', 'Yearly increase in contributions (%)', f.increasePct, 'number', 'Applied each year from the second year.') +
      textField('fc-return', 'Assumed yearly return (%), optional', f.annualReturnPct, 'number', 'An assumption you enter. It is not guaranteed and not a forecast of any product. Use 0 to see contributions only.') +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Update forecast</button></form>';
    return head('Savings forecast', 'Try different amounts. Contributions and any growth you assume are shown separately.', 'Forecast') + nav('forecast') +
      '<section class="card mt14"><h2 class="h-card-title">Your projection</h2>' + table +
      '<p class="small muted mt10">Starts today. Daily and weekly amounts follow the calendar, so months with more days or weeks give more. Growth applies only to the return you entered.</p></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Change the amounts</h2>' + form + '</section>';
  };

  /* ---------- debt guidance ---------- */
  S.insightsDebt = function (params) {
    var g = gate(); if (g) return g;
    var loans = Y.guideLoans(), sel = params && params.loan ? params.loan : (loans[0] || {}).id;
    var extra = params && params.extra ? Number(params.extra) : 0;
    var rows = loans.length ? '<ul class="list">' + loans.map(function (l) {
      var c = Y.guideDebtCompare(l, 0);
      var line = c.ready && c.base && !c.base.never ? 'Clears in ' + c.base.months + ' months, with about ' + money(c.base.interest) + ' interest at the current EMI.' : (c.reason || 'Cannot be worked out.');
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(l.title) + '</div><div class="list-sub">Owed ' + E(money(l.outstanding)) +
        (l.emi ? ' · EMI ' + E(money(l.emi)) : '') + (l.ratePct !== null ? ' · ' + E(l.ratePct) + '% a year' : ' · rate not entered') + '</div><div class="list-sub">' + E(line) + '</div></div></li>';
    }).join('') + '</ul>' : Y.empty('No loans declared', 'Loans you add to your financial declaration appear here. Nothing is assumed for them.');
    var target = loans.filter(function (l) { return l.id === sel; })[0];
    var sim = '';
    if (target) {
      var cmp = Y.guideDebtCompare(target, extra);
      var opts = loans.map(function (l) { return [l.id, l.title]; });
      sim = '<section class="card mt14"><h2 class="h-card-title">Compare an extra repayment</h2>' +
        '<form id="form-debt-sim" novalidate>' + select('ds-loan', 'Loan', opts, sel) + moneyField('ds-extra', 'Extra paid each month', extra, 'A what-if. Nothing is paid by YUMNAN.') +
        '<div class="row-wrap"><button class="btn btn-primary btn-small" type="submit">Compare</button></div></form>';
      if (cmp.ready && cmp.base && !cmp.base.never && cmp.alt) {
        sim += '<dl class="facts mt10"><dt>Without extra</dt><dd>' + cmp.base.months + ' months · interest ' + E(money(cmp.base.interest)) + '</dd>' +
          '<dt>With ' + E(money(extra)) + ' extra</dt><dd>' + (cmp.alt.never ? 'Does not clear' : cmp.alt.months + ' months · interest ' + E(money(cmp.alt.interest))) + '</dd>' +
          '<dt>Months saved</dt><dd>' + (cmp.monthsSaved || 0) + '</dd><dt>Interest saved</dt><dd>' + E(money(cmp.interestSaved || 0)) + '</dd></dl>';
      } else { sim += '<p class="small mt10">' + E(cmp.reason || 'Not enough information to compare.') + '</p>'; }
      sim += '<p class="small muted mt10">Based on the EMI and rate you entered. Rates and terms are not assumed. Prioritise higher-rate debt, avoid late payment charges, and do not borrow more to save.</p></section>';
    }
    return head('Debt guidance', 'See what each loan costs and what an extra repayment would change. Educational, not advice.', 'Debt') + nav('debt') +
      '<section class="card mt14"><h2 class="h-card-title">Your loans</h2>' + rows + '</section>' + sim;
  };

  /* ---------- form submissions ---------- */
  Y.submitHabit = function (form, message, setError) {
    var cur = Y.cur();
    var amount = Y.parseMoneyText(fieldVal(form, 'hb-amount'), cur);
    if (amount === -1) { setError(form, 'hb-amount', 'Enter the amount as a number, for example 5 or 0.50.'); return message(form, 'error', 'Enter the amount as a number.'); }
    var v = { title: fieldVal(form, 'hb-title').slice(0, 60), amount: amount, frequency: fieldVal(form, 'hb-frequency'), goalId: fieldVal(form, 'hb-goal') || null, startDate: fieldVal(form, 'hb-start'), sourceKey: form.getAttribute('data-source') || null };
    if (!Y.householdOpen()) return message(form, 'error', 'This household is closed, so nothing can be changed.');
    var res = Y.habitSave(v, form.getAttribute('data-id') || null);
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Habit saved. It is a plan; nothing has moved between accounts.');
    return Y.go('#/insights/habits');
  };
  Y.submitHabitRecord = function (form, message, setError) {
    var id = form.getAttribute('data-id'), amount = Y.parseMoneyText(fieldVal(form, 'hr-amount-' + id), Y.cur());
    if (amount === -1) { setError(form, 'hr-amount-' + id, 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
    var res = Y.habitRecord(id, { date: fieldVal(form, 'hr-date-' + id), amount: amount });
    if (res.error) { if (res.field) setError(form, res.field + '-' + id, res.error); return message(form, 'error', res.error); }
    Y.flash('Saving recorded. This is what you set aside, not a transfer.');
    return Y.go('#/insights/habits');
  };
  Y.submitEmergency = function (form, message, setError) {
    var em = Y.guidanceData().emergency, cur = Y.cur();
    var ov = Y.parseMoneyText(fieldVal(form, 'em-override'), cur);
    if (ov === -1) { setError(form, 'em-override', 'Enter the amount as a number, or leave it empty.'); return message(form, 'error', 'Enter the amount as a number.'); }
    var months = Number(fieldVal(form, 'em-to'));
    if (!(months >= 1 && months <= 120)) { setError(form, 'em-to', 'Enter between 1 and 120 months.'); return message(form, 'error', 'Enter between 1 and 120 months.'); }
    em.targetMonths = Number(fieldVal(form, 'em-months')) || 6;
    em.monthsToTarget = months;
    em.essentialOverride = ov === null ? null : ov;
    Y.persist();
    Y.flash('Assumptions saved.');
    return Y.go('#/insights/emergency');
  };
  Y.submitForecast = function (form, message, setError) {
    var cur = Y.cur(), f = Y.guidanceData().forecast, vals = {}, bad = null;
    ['daily', 'weekly', 'monthly', 'oneoff'].forEach(function (k) {
      var v = Y.parseMoneyText(fieldVal(form, 'fc-' + k), cur);
      if (v === -1) bad = bad || 'fc-' + k;
      vals[k] = v === null ? 0 : v / Math.pow(10, Y.digitsOf(cur));
    });
    var inc = Number(fieldVal(form, 'fc-increase') || 0), ret = Number(fieldVal(form, 'fc-return') || 0);
    if (!bad && (!isFinite(inc) || inc < 0 || inc > 100)) bad = 'fc-increase';
    if (!bad && (!isFinite(ret) || ret < -50 || ret > 100)) bad = 'fc-return';
    if (bad) { setError(form, bad, 'Enter a valid amount or percentage.'); return message(form, 'error', 'Check the highlighted amount.'); }
    f.daily = vals.daily; f.weekly = vals.weekly; f.monthly = vals.monthly; f.oneTime = vals.oneoff; f.increasePct = inc; f.annualReturnPct = ret;
    Y.persist();
    Y.flash('Forecast updated.');
    return Y.go('#/insights/forecast');
  };
  Y.submitDebtSim = function (form) {
    var loan = fieldVal(form, 'ds-loan'), extra = Y.parseMoneyText(fieldVal(form, 'ds-extra'), Y.cur());
    return Y.go('#/insights/debt?loan=' + encodeURIComponent(loan) + '&extra=' + (extra && extra > 0 ? extra : 0));
  };
  Y.savingsAction = function (name, el) {
    var id = el.getAttribute('data-id');
    if (name === 'rec-accept') {
      var snap = Y.guideRecommendations(Y.guideHealth(Y.shiftMonth(Y.monthPrefix(), 1))).filter(function (r) { return r.key === id; })[0];
      if (snap && snap.suggestedHabit) { return Y.go('#/insights/habits?new=' + encodeURIComponent(id)); }
      Y.guideSetStatus(id, 'in_progress');
      return Y.route();
    }
    if (name === 'rec-status') {
      Y.guideSetStatus(id, el.getAttribute('data-value'), el.getAttribute('data-until'));
      return Y.route();
    }
    if (name === 'habit-status') {
      Y.habitSetStatus(id, el.getAttribute('data-value'));
      return Y.route();
    }
    return null;
  };
  // A small helper for the dashboard: one line about this month's savings, using real figures only.
  Y.insightsDashboardHtml = function () {
    if (!Y.can('dash_household') && !Y.can('fin_household')) return '';
    var h = Y.guideHealth(Y.shiftMonth(Y.monthPrefix(), 1));
    var line = h.surplusKnown ? (h.unallocated > 0 ? 'About ' + money(h.unallocated) + ' of last month’s surplus has not been set aside yet.' : 'Last month’s surplus is already set aside or was used.') :
      'Record income to see how much you can save.';
    return '<section class="card decl-dash" aria-labelledby="ins-dash-title"><div class="row-wrap jc-between"><div><p class="eyebrow">Savings &amp; insights</p><h2 class="h-card-title" id="ins-dash-title">What you can save</h2></div><a class="small" href="#/insights">Open</a></div>' +
      '<p class="small muted mt10">' + E(line) + '</p></section>';
  };
})();
