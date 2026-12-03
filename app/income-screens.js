/* YUMNAN Phase 3 screens: the income overview, income sources, salary and payroll, payslips and businesses.
   Forms read values here; the rules live in income.js and statutory.js. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  function canSee(memberId) { return Y.can('fin_household') || memberId === Y.me().id; }
  function visibleSources() { return Y.incomeData().sources.filter(function (s) { return canSee(s.memberId); }); }
  function money(minor, code) { return Y.moneyIn(minor, code || Y.cur()); }
  function parseMoneyField(form, id, code) { var el = form.querySelector('#' + id); return Y.parseMoneyText(el ? el.value : '', code); }
  function fieldVal(form, id) { var el = form.querySelector('#' + id); return el ? String(el.value || '').trim() : ''; }
  function checked(form, id) { var el = form.querySelector('#' + id); return !!(el && el.checked); }
  function select(id, label, options, value, hint, required) {
    var opts = options.map(function (o) { var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return '<option value="' + E(v) + '"' + (v === value ? ' selected' : '') + '>' + E(l) + '</option>'; }).join('');
    return '<div class="field"><label for="' + id + '">' + E(label) + (required ? ' <span class="muted">(required)</span>' : '') + '</label><select class="input" id="' + id + '">' + (required ? '' : '<option value="">None</option>') + opts + '</select>' + (hint ? '<span class="hint">' + E(hint) + '</span>' : '') + '</div>';
  }
  function text(id, label, value, opts) {
    opts = opts || {};
    return '<div class="field"><label for="' + id + '">' + E(label) + (opts.required ? ' <span class="muted">(required)</span>' : '') + '</label><input class="input" id="' + id + '" type="' + (opts.type || 'text') + '"' +
      (opts.inputmode ? ' inputmode="' + opts.inputmode + '"' : '') + ' value="' + E(value === null || value === undefined ? '' : value) + '"' + (opts.max ? ' max="' + E(opts.max) + '"' : '') + (opts.placeholder ? ' placeholder="' + E(opts.placeholder) + '"' : '') + '>' + (opts.hint ? '<span class="hint">' + E(opts.hint) + '</span>' : '') + '</div>';
  }
  function moneyField(id, label, minor, code, hint) {
    return text(id, label, minor ? (minor / Math.pow(10, Y.digitsOf(code))).toFixed(Y.digitsOf(code)) : '', { inputmode: 'decimal', placeholder: '0.00', hint: hint });
  }
  function check(id, label, on, hint) {
    return '<div class="checkbox"><input id="' + id + '" type="checkbox"' + (on ? ' checked' : '') + '><div><label for="' + id + '">' + E(label) + '</label>' + (hint ? '<div class="small muted">' + E(hint) + '</div>' : '') + '</div></div>';
  }
  function memberOptions(sel) { return Y.state.data.members.map(function (m) { return [m.id, m.name]; }); }
  function notice(kind, text) { return '<div class="notice' + (kind === 'warn' ? ' is-warning' : '') + ' mt10"><p class="small">' + E(text) + '</p></div>'; }
  function tile(label, minor, code, sub, href) {
    var inner = '<span class="eyebrow">' + E(label) + '</span><span class="kpi-value">' + E(money(minor, code)) + '</span>' + (sub ? '<span class="small muted">' + E(sub) + '</span>' : '');
    return href ? '<a class="kpi kpi-link" href="' + E(href) + '">' + inner + '</a>' : '<div class="kpi">' + inner + '</div>';
  }
  function nav(current) {
    var items = [['#/income', 'Overview', 'overview'], ['#/income/sources', 'Sources', 'sources'], ['#/income/business', 'Businesses', 'business']];
    return '<nav class="row-wrap mt10 income-nav" aria-label="Income sections">' + items.map(function (i) {
      return '<a class="chip-btn' + (i[2] === current ? ' is-on' : '') + '" href="' + i[0] + '"' + (i[2] === current ? ' aria-current="page"' : '') + '>' + E(i[1]) + '</a>';
    }).join('') + '</nav>';
  }
  function head(title, lead, back) {
    return '<div class="screen-head"><p class="eyebrow"><a href="#/income">Income</a>' + (back ? ' / ' + E(back) : '') + '</p><h1 class="display">' + E(title) + '</h1>' + (lead ? '<p>' + E(lead) + '</p>' : '') + '</div>';
  }

  /* ---------- overview ---------- */
  S.income = function () {
    if (!Y.can('fin_household') && !Y.can('add_income')) return Y.unavailable('Not available for your role', 'Income is shown to people who record it.');
    var h = Y.householdIncome(), today = Y.isoToday(), month = today.slice(0, 7), cur = Y.cur();
    var payroll = Y.payrollSummary(month);
    var expected = 0, received = 0, rows = [];
    Y.incomeData().profiles.forEach(function (p) {
      if (!canSee(p.memberId)) return;
      var r = Y.salaryMonthFor(p, month);
      var toM = function (v) { var m = Y.incomeToMaster(v, p.currency, today); return m === null ? 0 : m; };
      expected += toM(r.expectedNet);
      if (r.status === 'received') received += toM(r.actualAmount);
      rows.push({ p: p, r: r });
    });
    var bizIn = Y.businessTransfersIn(month);
    var byMember = Object.keys(h.byMember).map(function (k) {
      return '<li class="split-row"><div class="split-label"><span>' + E(Y.memberName(k)) + '</span><span>' + E(money(h.byMember[k])) + '</span></div></li>';
    }).join('');
    var byType = Object.keys(h.byType).map(function (k) {
      var pct = h.monthly ? h.byType[k] * 100 / h.monthly : 0;
      return '<li class="split-row"><div class="split-label"><span>' + E(Y.INCOME_LABEL[k] || k) + '</span><span>' + E(money(h.byType[k])) + '</span></div>' + Y.progress(pct) + '</li>';
    }).join('');
    var unres = h.unresolved.length ? notice('warn', h.unresolved.length + ' income line' + (h.unresolved.length === 1 ? ' has' : 's have') + ' no exchange rate, so ' + (h.unresolved.length === 1 ? 'it isn’t' : 'they aren’t') + ' in these totals: ' + h.unresolved.join(', ') + '.') : '';
    var trend = Y.incomeTrend(6), maxT = Math.max.apply(null, trend.map(function (t) { return t.total; }).concat([1]));
    var trendHtml = '<ol class="trend-bars" aria-label="Income received, last six months">' + trend.map(function (t) {
      return '<li><span class="small muted">' + E(t.label) + '</span><span class="trend-bar" style="width:' + Math.round(t.total * 100 / maxT) + '%"></span><span class="small">' + E(money(Math.round(t.total))) + '</span></li>';
    }).join('') + '</ol>';
    var expRows = rows.map(function (x) {
      return '<li class="split-row"><div class="split-label"><span>' + E(Y.memberName(x.p.memberId)) + ' · ' + E(x.p.employer) + '</span><span>' + (x.r.status === 'received' ? 'Received ' + E(money(x.r.actualAmount, x.r.currency)) : 'Expected ' + E(money(x.r.expectedNet, x.r.currency))) + '</span></div></li>';
    }).join('');
    return head('Income', 'Where household income comes from, how much reaches the bank, and what is set aside. Amounts are in ' + cur + ' and marked as estimates where they are.', null) + nav('overview') +
      '<section class="kpis mt14">' + tile('Monthly income', h.monthly, cur, 'Employment, sources and fixed amounts', '#/income/sources') +
      tile('Annual income', h.monthly * 12, cur, 'Monthly times twelve', '#/income/sources') +
      tile('Fixed income', h.fixed, cur, 'Recurring, not irregular', '#/income/sources') +
      tile('Variable income', h.variable, cur, 'Irregular or occasional', '#/income/sources') + '</section>' + unres +
      '<div class="dash-two mt14">' + Y.card('Income by member', '<ul class="stack">' + (byMember || '<li class="small muted">No income declared yet.</li>') + '</ul>') +
      Y.card('Income by source', '<ul class="stack">' + (byType || '<li class="small muted">No income declared yet.</li>') + '</ul>') + '</div>' +
      '<div class="dash-two mt14">' + Y.card('Salary: expected and received this month', (expRows ? '<ul class="stack">' + expRows + '</ul>' : '<p class="small muted">Add a salary profile to track expected payments.</p>') +
        '<p class="small muted mt10">Expected ' + E(money(expected)) + ' · received ' + E(money(received)) + '. Income is counted only when you mark a salary as received.</p>') +
      Y.card('Payroll this month', '<dl class="facts"><dt>Salary deductions</dt><dd>' + E(money(payroll.deductions)) + '</dd><dt>Employee PF (your retirement)</dt><dd>' + E(money(payroll.employeePf)) + '</dd><dt>Employer PF (not in your pay)</dt><dd>' + E(money(payroll.employerPf)) + '</dd><dt>Take-home after deductions</dt><dd>' + E(money(payroll.takeHome)) + '</dd></dl>' +
        (payroll.unsupported.length ? '<p class="small muted mt10">Some salaries are entered by hand because their country has no built-in rules.</p>' : '')) + '</div>' +
      '<div class="dash-two mt14">' + Y.card('Income received, last six months', trendHtml + '<p class="small muted mt10">Income transactions recorded in YUMNAN, in ' + E(cur) + '.</p>') +
      Y.card('Businesses', '<p class="small">Business receipts are not household income. Only transfers you record count here.</p><p class="small mt10">Transferred to the household this month: <strong>' + E(money(Math.round(bizIn))) + '</strong></p><a class="small" href="#/income/business">Manage businesses</a>') + '</div>' +
      '<div class="row-wrap mt14"><a class="btn btn-primary" href="#/income/sources?new=1">Add income source</a>' +
      Y.incomeMembersLinks() + '</div>';
  };
  // Home dashboard card: this month's household income and salary status.
  Y.incomeDashboardHtml = function () {
    if (!Y.can('fin_household') && !Y.can('add_income')) return '';
    var h = Y.householdIncome(), cur = Y.cur(), month = Y.isoToday().slice(0, 7);
    var pending = 0, received = 0;
    Y.incomeData().profiles.forEach(function (p) {
      if (!canSee(p.memberId)) return;
      var r = Y.salaryMonthFor(p, month);
      if (r.status === 'received') received++; else pending++;
    });
    var sub = pending + received === 0 ? 'Add a salary profile or income source to see this here.' :
      (received + ' salar' + (received === 1 ? 'y' : 'ies') + ' received this month, ' + pending + ' still expected.');
    return '<section class="card decl-dash" aria-labelledby="inc-dash-title"><div class="row-wrap jc-between"><div><p class="eyebrow">Income · this month</p>' +
      '<h2 class="h-card-title" id="inc-dash-title">' + E(money(h.monthly, cur)) + ' a month</h2></div><a class="small" href="#/income">Details</a></div>' +
      '<p class="small muted mt10">' + E(sub) + (h.unresolved.length ? ' Some income has no exchange rate and is left out.' : '') + '</p></section>';
  };
  Y.incomeMembersLinks = function () {
    if (!Y.can('add_income') && !Y.can('fin_household')) return '';
    return Y.state.data.members.filter(function (m) { return canSee(m.id); }).map(function (m) {
      return '<a class="btn btn-secondary" href="#/income/salary/' + E(m.id) + '">Salary: ' + E(m.name) + '</a>';
    }).join('');
  };

  /* ---------- sources ---------- */
  function sourceForm(src) {
    var s = src || {}, mem = s.memberId || Y.me().id, cur = s.currency || Y.cur();
    return '<form id="form-income-source" data-id="' + E(s.id || '') + '" novalidate>' +
      text('in-name', 'Income source name', s.name, { required: true, placeholder: 'For example: Rent from the flat on 5th' }) +
      select('in-type', 'Income type', Y.INCOME_TYPES, s.type || 'other', null, true) +
      select('in-member', 'Who receives it', memberOptions(), mem, null, true) +
      text('in-payer', 'Employer or payer (optional)', s.payer, {}) +
      '<div class="filter-grid"><div class="field"><label for="in-amount">Amount</label><input class="input" id="in-amount" type="text" inputmode="decimal" value="' + E(s.amount ? (s.amount / Math.pow(10, Y.digitsOf(cur))).toFixed(Y.digitsOf(cur)) : '') + '" placeholder="0.00"></div>' +
      select('in-cadence', 'Amount is', [['monthly', 'Per month'], ['annual', 'Per year']], s.cadence || 'monthly') + '</div>' +
      Y.comboHtml('in-currency', 'Currency', 'currency', cur, 'Kept in this currency. Converted only for totals.') +
      select('in-frequency', 'How often it is received', Y.INCOME_FREQUENCIES, s.frequency || 'monthly') +
      text('in-payday', 'Usual payment day (1 to 31, optional)', s.payDay, { inputmode: 'numeric' }) +
      '<div class="filter-grid"><div class="field"><label for="in-start">Start date</label><input class="input" id="in-start" type="date" value="' + E(s.startDate || Y.isoToday()) + '"></div>' +
      '<div class="field"><label for="in-end">End date (optional)</label><input class="input" id="in-end" type="date" value="' + E(s.endDate || '') + '"></div></div>' +
      check('in-active', 'Active', s.active !== false, 'Inactive sources are kept but not counted.') +
      check('in-recurring', 'Recurring income', s.recurring !== false, 'Untick for one-off or unpredictable income.') +
      '<div class="field"><label for="in-notes">Notes (optional)</label><textarea class="input textarea" id="in-notes" rows="2" maxlength="300">' + E(s.notes || '') + '</textarea></div>' +
      '<div id="form-message" aria-live="polite"></div><div class="row-wrap"><button class="btn btn-primary" type="submit">' + (src ? 'Save changes' : 'Add income source') + '</button>' +
      (src ? '<button class="btn btn-secondary" type="button" data-action="income-remove" data-id="' + E(src.id) + '">Remove</button>' : '') + '</div></form>';
  }
  S.incomeSources = function (params) {
    if (!Y.can('add_income') && !Y.can('fin_household')) return Y.unavailable('Not available for your role', 'Only people who record income can change it.');
    var edit = params && params.edit ? Y.find(Y.incomeData().sources, params.edit) : null;
    var list = visibleSources().map(function (s) {
      var m = Y.incomeMonthlyMinor(s);
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(s.name) + ' ' + (s.active === false ? Y.chip('Inactive', 'neutral') : '') + '</div>' +
        '<div class="list-sub">' + E(Y.INCOME_LABEL[s.type] || s.type) + ' · ' + E(Y.memberName(s.memberId)) + ' · ' + E(s.frequency) + ' · ' + E(money(m, s.currency)) + ' a month' + (s.currency !== Y.cur() ? ' in ' + E(s.currency) : '') + '</div></div>' +
        '<a class="small" href="#/income/sources?edit=' + E(s.id) + '">Edit</a></li>';
    }).join('');
    var form = (edit || (params && params.new !== undefined)) ? '<section class="card mt14"><h2 class="h-card-title">' + (edit ? 'Edit income source' : 'New income source') + '</h2>' + sourceForm(edit) + '</section>' : '<div class="row-wrap mt14"><a class="btn btn-primary" href="#/income/sources?new=1">Add income source</a></div>';
    return head('Income sources', 'Every way money comes to a member: salary, business, rent, pension, interest and more. Declare each one separately.', 'Sources') + nav('sources') +
      '<section class="card mt14">' + (list ? '<ul class="list">' + list + '</ul>' : Y.empty('No income declared yet', 'Add salary, rent, pension or anything else that comes in.')) + '</section>' + form;
  };
  Y.submitIncomeSource = function (form, message, setError) {
    var id = form.getAttribute('data-id') || null;
    var cur = fieldVal(form, 'in-currency-value');
    var amount = parseMoneyField(form, 'in-amount', cur || Y.cur());
    if (amount === -1) { setError(form, 'in-amount', 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
    var payDay = fieldVal(form, 'in-payday') ? Number(fieldVal(form, 'in-payday')) : null;
    if (payDay !== null && (!(payDay >= 1 && payDay <= 31))) { setError(form, 'in-payday', 'Choose a day from 1 to 31.'); return message(form, 'error', 'Choose a day from 1 to 31.'); }
    var v = { name: fieldVal(form, 'in-name').slice(0, 80), type: fieldVal(form, 'in-type'), memberId: fieldVal(form, 'in-member'), payer: fieldVal(form, 'in-payer').slice(0, 80) || null,
      amount: amount, cadence: fieldVal(form, 'in-cadence'), currency: cur, frequency: fieldVal(form, 'in-frequency'), payDay: payDay,
      startDate: fieldVal(form, 'in-start') || null, endDate: fieldVal(form, 'in-end') || null, active: checked(form, 'in-active'), recurring: checked(form, 'in-recurring'),
      notes: form.querySelector('#in-notes').value.trim().slice(0, 300) || null };
    if (!Y.householdOpen()) return message(form, 'error', 'This household is closed, so nothing can be changed.');
    var res = Y.incomeSaveSource(v, id);
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Income source saved on this device.');
    return Y.go('#/income/sources');
  };

  /* ---------- salary and payroll ---------- */
  function componentRow(label, id, annualMinor, code, period) {
    var v = annualMinor ? (period === 'monthly' ? annualMinor / 12 : annualMinor) / Math.pow(10, Y.digitsOf(code)) : 0;
    return '<div class="field"><label for="sal-' + id + '">' + E(label) + '</label><input class="input" id="sal-' + id + '" type="text" inputmode="decimal" value="' + (annualMinor ? E(v.toFixed(Y.digitsOf(code))) : '') + '" placeholder="0.00"></div>';
  }
  function calcHtml(p, month) {
    var calc = Y.salaryCompute(p, month, { payslip: Y.payslipFor(p.memberId, month) }), cur = p.currency;
    var deds = calc.deductions.map(function (d) {
      return '<li class="split-row"><div class="split-label"><span>' + E(d.label) + ' <span class="small muted">' + E(d.source) + '</span></span><span>− ' + E(money(d.monthly, cur)) + '</span></div></li>';
    }).join('');
    var pf = calc.pf;
    var pfDetail = pf.applicable ? '<details class="mt10"><summary>How the PF amounts are worked out</summary><ul class="small stack">' +
      '<li>PF wage this month: ' + E(money(pf.wage, cur)) + ' (basic plus DA). The PF base is ' + E(money(pf.epfBase, cur)) + (pf.higherWage ? ', on actual wages under the higher-wage arrangement.' : ', capped at the statutory wage ceiling of ' + E(money(pf.rule.epfWageCeiling, cur)) + '.') + '</li>' +
      '<li>Employee EPF: 12% of the PF base = ' + E(money(pf.employee, cur)) + '. This comes out of your pay.</li>' +
      '<li>Employer EPF: ' + E(money(pf.employerEpf, cur)) + ' (the employer’s 12% share, less the pension part). Not in your pay.</li>' +
      (pf.epsEligible ? '<li>Employer pension (EPS): 8.33% of the wage up to ' + E(money(pf.rule.epsWageCeiling, cur)) + ' = ' + E(money(pf.eps, cur)) + '. Not in your pay.</li>' : '<li>Pension (EPS) not applicable, so the whole employer share goes to EPF.</li>') +
      '<li>EDLI insurance (employer): ' + E(money(pf.edli, cur)) + '. Not in your pay.</li>' +
      '<li>Administration charge (employer, per establishment): about ' + E(money(pf.admin, cur)) + ' on this wage. Not included in totals.</li>' +
      '<li>Rounded to the nearest rupee. Your employer’s payroll may round differently. Rules from ' + E(pf.rule.from) + '.</li></ul></details>' : '';
    var note = calc.unsupported ? notice('warn', 'Payroll rules for this country aren’t built into YUMNAN yet. These figures are the amounts you entered. Nothing has been calculated for you.') :
      notice('', calc.estimateNote);
    return '<section class="card mt14" aria-labelledby="sal-calc"><h2 class="h-card-title" id="sal-calc">Monthly salary, in plain terms</h2>' + note +
      '<dl class="facts mt10"><dt>Annual CTC (cost to company)</dt><dd>' + E(money(calc.annualCtc, cur)) + '</dd><dt>Monthly CTC equivalent</dt><dd>' + E(money(calc.monthlyCtc, cur)) + '</dd>' +
      '<dt>Fixed annual pay</dt><dd>' + E(money(calc.fixedAnnual, cur)) + '</dd><dt>Variable pay (yearly)</dt><dd>' + E(money(calc.variableAnnual, cur)) + '</dd>' +
      '<dt>Employer contributions (not in your pay), per month</dt><dd>' + E(money(calc.employerPfMonthly + calc.employerInsuranceMonthly, cur)) + '</dd></dl>' +
      '<h3 class="h-card-title mt14">From gross to take-home, each month</h3>' +
      '<ul class="stack"><li class="split-row"><div class="split-label"><span>Gross earnings</span><span>' + E(money(calc.grossMonthly, cur)) + '</span></div></li>' + deds +
      '<li class="split-row"><div class="split-label"><strong>Estimated take-home</strong><strong>' + E(money(calc.takeHome, cur)) + '</strong></div></li></ul>' + pfDetail +
      '<p class="small muted mt10">Income tax is entered by you, not worked out by YUMNAN. Variable pay, bonuses and employer benefits are not in your monthly take-home.</p></section>';
  }
  S.salary = function (memberId, params) {
    if (!canSee(memberId)) return Y.unavailable('Not available for your role', 'Salary details are shown to the person and to household finance managers.');
    var p = Y.salaryProfileOf(memberId), month = Y.isoToday().slice(0, 7);
    var member = Y.find(Y.state.data.members, memberId);
    var top = head(member ? member.name + ': salary and payroll' : 'Salary and payroll', 'Enter the salary structure as it appears on your offer or payslip. Where it is not your structure, change the figures.', 'Salary') + nav('sources');
    var pfOn = p && p.pf ? p.pf : { eligible: false, epsEligible: false, higherWage: false };
    var c = p ? p.components || {} : {}, period = (params && params.period) || 'annual';
    var form = '<form id="form-salary" data-id="' + E(p ? p.id : '') + '" data-member="' + E(memberId) + '" novalidate>' +
      '<section class="card"><h2 class="h-card-title">Employment</h2>' +
      text('sal-employer', 'Employer name', p ? p.employer : '', { required: true }) +
      text('sal-designation', 'Designation', p ? p.designation : '') +
      select('sal-type', 'Employment type', ['Full-time', 'Part-time', 'Contract', 'Other'], p ? p.employmentType : 'Full-time') +
      text('sal-joined', 'Date of joining', p ? p.joinDate : '', { type: 'date', max: Y.isoToday() }) +
      text('sal-location', 'Work location', p ? p.location : '') +
      select('sal-country', 'Country of employment', Y.PAYROLL_COUNTRIES.map(function (c) { return [c.code, c.name + (c.calculated ? '' : ' (entered by hand)')]; }), p ? p.country : 'IN', 'Only India has built-in payroll rules. Other countries use the amounts you enter.', true) +
      Y.comboHtml('sal-currency', 'Salary currency', 'currency', p ? p.currency : Y.cur(), 'The currency your salary is paid in.') +
      text('sal-creditday', 'Salary credit day (1 to 31)', p ? p.creditDay : '', { inputmode: 'numeric' }) +
      '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Pay structure</h2><p class="small muted">Enter yearly amounts, or switch to monthly. Leave a line empty if you don’t have it.</p>' +
      '<div class="segmented" role="group" aria-label="Amounts are"><a class="chip-btn' + (period === 'annual' ? ' is-on' : '') + '" href="#/income/salary/' + E(memberId) + '?period=annual">Yearly</a><a class="chip-btn' + (period === 'monthly' ? ' is-on' : '') + '" href="#/income/salary/' + E(memberId) + '?period=monthly">Monthly</a></div>' +
      Y.SALARY_FIELDS.map(function (f) { return componentRow(f[1], f[0], c[f[0]] || 0, p ? p.currency : Y.cur(), period); }).join('') +
      '<input type="hidden" id="sal-period" value="' + E(period) + '"></section>' +
      '<section class="card mt14"><h2 class="h-card-title">Your PF (Provident Fund) settings</h2><p class="small muted">Used for Indian employment only. Actual payslip values always take precedence.</p>' +
      check('sal-pf-eligible', 'I contribute to EPF (Employees’ Provident Fund)', pfOn.eligible) +
      check('sal-eps', 'I am eligible for the pension scheme (EPS)', pfOn.epsEligible, 'Most members who joined after 2014 are. Your employer confirms this.') +
      check('sal-higher', 'Higher-wage arrangement (contributing on actual pay above the ceiling)', pfOn.higherWage, 'Only if you and your employer have agreed it.') +
      epfLinkField(memberId, pfOn.epfItemId) +
      '</section>' +
      '<section class="card mt14"><h2 class="h-card-title">Monthly deductions you pay outside PF</h2>' +
      moneyField('sal-tds', 'Income tax (TDS) per month', p && p.manual ? p.manual.tds : 0, p ? p.currency : Y.cur(), 'As shown on your payslip.') +
      moneyField('sal-pt', 'Professional tax per month', p && p.manual ? p.manual.professionalTax : 0, p ? p.currency : Y.cur()) +
      moneyField('sal-insurance', 'Employee insurance per month', p && p.manual ? p.manual.insurance : 0, p ? p.currency : Y.cur()) +
      moneyField('sal-manual-pf', 'Employee PF per month (only for countries without PF rules)', p && p.manual ? p.manual.employeePf : 0, p ? p.currency : Y.cur()) +
      '</section>' +
      '<div id="form-message" aria-live="polite"></div><div class="row-wrap mt14"><button class="btn btn-primary" type="submit">Save salary profile</button></div></form>';
    var customList = p && (p.custom || []).length ? '<ul class="list">' + p.custom.map(function (x) {
      return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(x.name) + '</div><div class="list-sub">' + E(x.kind) + ' · ' + E(money(x.annual, p.currency)) + ' a year</div></div><button class="btn btn-secondary btn-small" type="button" data-action="salary-custom-remove" data-id="' + E(x.id) + '">Remove</button></li>';
    }).join('') + '</ul>' : '';
    var customForm = p ? '<section class="card mt14"><h2 class="h-card-title">Custom pay components</h2><p class="small muted">For anything your employer calls differently, such as a retention bonus or a food allowance.</p>' + customList +
      '<form id="form-salary-custom" data-id="' + E(p.id) + '" novalidate>' + text('cc-name', 'Name', '', { placeholder: 'For example: Food allowance' }) +
      select('cc-kind', 'Type', [['earning', 'Fixed pay (monthly)'], ['variable', 'Variable (yearly)'], ['benefit', 'Employer benefit (not paid to you)']], 'earning') +
      moneyField('cc-amount', 'Amount per year', 0, p.currency) +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Add component</button></form></section>' : '';
    var calcCard = p ? calcHtml(p, month) : '';
    var months = '';
    if (p) {
      var rows = [0, 1, 2, 3, 4, 5].map(function (i) {
        var d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 - i, 1));
        return d.toISOString().slice(0, 7);
      });
      months = '<section class="card mt14"><h2 class="h-card-title">Salary each month</h2><p class="small muted">Expected is what you should receive after deductions. Income is counted only once you mark a credit as received.</p><ul class="list">' +
        rows.map(function (mo) {
          var r = Y.salaryMonthFor(p, mo), diff = r.status === 'received' ? r.actualAmount - r.expectedNet : 0;
          var st = r.status === 'received' ? Y.chip('Received', 'ok') + ' <span class="small muted">' + E(Y.dateLabel(r.actualDate)) + ' · ' + E(money(r.actualAmount, r.currency)) + (diff ? ' · difference ' + (diff > 0 ? '+' : '−') + E(money(Math.abs(diff), r.currency)) : '') + '</span>' : '';
          var action = r.status === 'received' ? '' : '<a class="small" href="#/income/salary/' + E(memberId) + '?receive=' + E(r.id) + '">Mark as received</a>';
          var slip = Y.payslipFor(memberId, mo) ? Y.chip('Payslip', 'neutral') : '<a class="small" href="#/income/salary/' + E(memberId) + '?slip=' + E(mo) + '">Enter payslip</a>';
          return '<li class="list-item static"><div class="list-main"><div class="list-title">' + E(Y.monthName(mo)) + ' · expected ' + E(money(r.expectedNet, r.currency)) + '</div><div class="list-sub">Credit around ' + E(Y.dateLabel(r.expectedDate)) + '</div><div class="list-sub">' + st + '</div></div><div class="row-actions">' + slip + ' ' + action + '</div></li>';
        }).join('') + '</ul></section>';
    }
    var receiveId = params && params.receive, receiveCard = '';
    var pending = receiveId && p ? inc2(receiveId) : null;
    if (pending && pending.status !== 'received') {
      receiveCard = '<section class="card mt14"><h2 class="h-card-title">Mark salary as received for ' + E(Y.monthName(pending.month)) + '</h2>' +
        '<p class="small muted">This creates one income transaction. It is not created from the expected date.</p>' +
        '<form id="form-salary-received" data-id="' + E(pending.id) + '" novalidate>' +
        moneyField('mr-amount', 'Amount credited', pending.expectedNet, pending.currency, 'Expected ' + money(pending.expectedNet, pending.currency) + '. Enter the actual amount.') +
        text('mr-date', 'Date credited', Y.isoToday(), { type: 'date', max: Y.isoToday() }) +
        select('mr-account', 'Bank account that received it', Y.activeAccounts().map(function (a) { return [a.id, a.name + ' · ' + a.currency]; }), '', null, true) +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Record as received</button></form></section>';
    }
    var slipMonth = params && params.slip;
    var slipCard = slipMonth && p ? payslipForm(memberId, p, slipMonth) : '';
    var cmp = p ? comparisonHtml(memberId) : '';
    return top + form + customForm + calcCard + receiveCard + months + slipCard + cmp;
  };
  // Links the PF to an EPF entry already in the financial declaration. Nothing is created or changed there.
  function epfLinkField(memberId, selected) {
    var decl = Y.declCurrent ? Y.declCurrent() : null;
    var items = decl && decl.items && decl.items.inv ? decl.items.inv.filter(function (x) { return x.investmentType === 'EPF'; }) : [];
    var hint = items.length ? 'Shows the EPF balance you declared. Linking does not add an asset or change it.' :
      'To link it, first add your EPF under Investments in your financial declaration. No new asset is created here.';
    if (!items.length) return '<input type="hidden" id="sal-epf-link" value="">' + '<p class="small muted mt10">EPF link: ' + E(hint) + '</p>';
    return select('sal-epf-link', 'EPF entry in your declaration', items.map(function (x) {
      return [x.id, (x.institution || 'EPF') + ' · ' + money(x.value || 0, x.currency || Y.cur())];
    }), selected || '', hint, false);
  }
  function inc2(id) { return Y.incomeData().months.filter(function (m) { return m.id === id; })[0] || null; }
  function payslipForm(memberId, p, mo) {
    var s = Y.payslipFor(memberId, mo) || {}, cur = p.currency;
    return '<section class="card mt14"><h2 class="h-card-title">Payslip for ' + E(Y.monthName(mo)) + '</h2><p class="small muted">Type what is on the payslip. These values replace the estimate for this month. You can attach nothing here yet; keep the paper copy.</p>' +
      '<form id="form-payslip" data-member="' + E(memberId) + '" data-month="' + E(mo) + '" novalidate>' +
      moneyField('ps-gross', 'Gross earnings', s.gross, cur) + moneyField('ps-pf', 'Employee PF', s.employeePf, cur) + moneyField('ps-eps', 'Employer PF (for your records)', s.employerPf, cur) +
      moneyField('ps-tds', 'Income tax (TDS)', s.tds, cur) + moneyField('ps-pt', 'Professional tax', s.professionalTax, cur) + moneyField('ps-other', 'Other deductions', s.otherDeductions, cur) +
      moneyField('ps-net', 'Net salary (optional, checked against the figures above)', s.net, cur) +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">Save payslip</button></form></section>';
  }
  function comparisonHtml(memberId) {
    var months = Y.incomeData().payslips.filter(function (x) { return x.memberId === memberId; }).map(function (x) { return x.month; }).sort();
    if (months.length < 2) return '';
    var cur = months[months.length - 1], c = Y.payslipComparison(memberId, cur);
    if (!c) return '';
    var cc = c.currency;
    return '<section class="card mt14"><h2 class="h-card-title">Compared with last month</h2><dl class="facts"><dt>Gross earnings change</dt><dd>' + sgn(c.gross, cc) + '</dd><dt>Deductions change</dt><dd>' + sgn(c.deductions, cc) + '</dd><dt>Take-home change</dt><dd>' + sgn(c.net, cc) + '</dd></dl>' +
      '<p class="small muted mt10">' + E(Y.monthName(c.previous)) + ' to ' + E(Y.monthName(c.current)) + '. Positive deductions mean more was taken.</p></section>';
  }
  function sgn(v, code) { return (v > 0 ? '+' : v < 0 ? '−' : '') + E(money(Math.abs(v), code)); }

  Y.submitSalary = function (form, message, setError) {
    var memberId = form.getAttribute('data-member'), id = form.getAttribute('data-id') || null;
    var cur = fieldVal(form, 'sal-currency-value') || Y.cur();
    var period = fieldVal(form, 'sal-period') || 'annual';
    var mult = period === 'monthly' ? 12 : 1;
    var components = {};
    var bad = null;
    Y.SALARY_FIELDS.forEach(function (f) {
      var v = parseMoneyField(form, 'sal-' + f[0], cur);
      if (v === -1) bad = bad || { field: 'sal-' + f[0], error: 'Enter ' + f[1].toLowerCase() + ' as a number.' };
      components[f[0]] = v ? Math.round(v * mult) : 0;
    });
    var manual = {
      tds: parseMoneyField(form, 'sal-tds', cur), professionalTax: parseMoneyField(form, 'sal-pt', cur), insurance: parseMoneyField(form, 'sal-insurance', cur), employeePf: parseMoneyField(form, 'sal-manual-pf', cur)
    };
    Object.keys(manual).forEach(function (k) { if (manual[k] === -1) bad = bad || { field: 'sal-' + k, error: 'Enter the amounts as numbers.' }; if (manual[k] === null) manual[k] = 0; });
    if (bad) { setError(form, bad.field, bad.error); return message(form, 'error', bad.error); }
    var prev = id ? Y.incomeData().profiles.filter(function (p) { return p.id === id; })[0] : Y.salaryProfileOf(memberId);
    var v = {
      memberId: memberId, employer: fieldVal(form, 'sal-employer').slice(0, 80), designation: fieldVal(form, 'sal-designation').slice(0, 80), employmentType: fieldVal(form, 'sal-type'),
      joinDate: fieldVal(form, 'sal-joined') || null, location: fieldVal(form, 'sal-location').slice(0, 80) || null, country: fieldVal(form, 'sal-country'), currency: cur,
      creditDay: fieldVal(form, 'sal-creditday') ? Number(fieldVal(form, 'sal-creditday')) : null, payrollFrequency: 'monthly',
      components: components, custom: prev ? prev.custom || [] : [],
      pf: { eligible: checked(form, 'sal-pf-eligible'), epsEligible: checked(form, 'sal-eps'), higherWage: checked(form, 'sal-higher'), epfItemId: fieldVal(form, 'sal-epf-link') || null },
      manual: { tds: manual.tds, professionalTax: manual.professionalTax, insurance: manual.insurance, employeePf: manual.employeePf, other: prev && prev.manual ? prev.manual.other || [] : [] }
    };
    if (v.pf.eligible && v.country !== 'IN') { setError(form, 'sal-pf-eligible', 'EPF rules apply only to Indian employment. Untick this for a salary in another country.'); return message(form, 'error', 'EPF rules apply only to Indian employment.'); }
    if (!Y.householdOpen()) return message(form, 'error', 'This household is closed, so nothing can be changed.');
    var res = Y.salarySave(v, id || (prev && prev.id) || null);
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Salary profile saved on this device.');
    return Y.go('#/income/salary/' + memberId);
  };
  Y.submitSalaryCustom = function (form, message, setError) {
    var p = Y.incomeData().profiles.filter(function (x) { return x.id === form.getAttribute('data-id'); })[0];
    if (!p) return message(form, 'error', 'Save the salary profile first.');
    var name = fieldVal(form, 'cc-name').slice(0, 60);
    if (!name) { setError(form, 'cc-name', 'Give the component a name.'); return message(form, 'error', 'Give the component a name.'); }
    var amt = parseMoneyField(form, 'cc-amount', p.currency);
    if (amt === -1 || amt === null) { setError(form, 'cc-amount', 'Enter the yearly amount as a number.'); return message(form, 'error', 'Enter the yearly amount as a number.'); }
    p.custom = (p.custom || []).concat([{ id: Y.uid('cc-'), name: name, kind: fieldVal(form, 'cc-kind'), annual: amt }]);
    Y.persist();
    Y.flash('Component added.');
    return Y.go('#/income/salary/' + p.memberId);
  };
  Y.submitPayslip = function (form, message, setError) {
    var memberId = form.getAttribute('data-member'), month = form.getAttribute('data-month');
    var p = Y.salaryProfileOf(memberId), cur = p ? p.currency : Y.cur();
    var fields = ['ps-gross', 'ps-pf', 'ps-eps', 'ps-tds', 'ps-pt', 'ps-other', 'ps-net'], vals = {}, bad = null;
    fields.forEach(function (id) { var v = parseMoneyField(form, id, cur); if (v === -1) bad = bad || id; vals[id] = v; });
    if (bad) { setError(form, bad, 'Enter amounts as numbers.'); return message(form, 'error', 'Enter amounts as numbers.'); }
    if (vals['ps-gross'] === null) { setError(form, 'ps-gross', 'Enter the gross earnings.'); return message(form, 'error', 'Enter the gross earnings.'); }
    var res = Y.payslipSave({ memberId: memberId, month: month, currency: cur, gross: vals['ps-gross'], employeePf: vals['ps-pf'] || 0, employerPf: vals['ps-eps'] || 0,
      tds: vals['ps-tds'] || 0, professionalTax: vals['ps-pt'] || 0, otherDeductions: vals['ps-other'] || 0, net: vals['ps-net'] === null ? null : vals['ps-net'] });
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Payslip saved. It replaces the estimate for this month.');
    return Y.go('#/income/salary/' + memberId);
  };
  Y.submitSalaryReceived = function (form, message, setError) {
    var cur = (inc2(form.getAttribute('data-id')) || {}).currency || Y.cur();
    var amount = parseMoneyField(form, 'mr-amount', cur);
    if (amount === -1) { setError(form, 'mr-amount', 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
    var res = Y.salaryMarkReceived(form.getAttribute('data-id'), { amount: amount, date: fieldVal(form, 'mr-date'), accountId: fieldVal(form, 'mr-account') });
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Recorded as income. The difference from expected is shown on the month.');
    return Y.go('#/income/salary/' + inc2(form.getAttribute('data-id')).memberId);
  };

  /* ---------- businesses ---------- */
  S.business = function (params) {
    if (!Y.can('fin_household') && !Y.can('add_income')) return Y.unavailable('Not available for your role', 'Business income is shown to people who record it.');
    var list = Y.incomeData().businesses.filter(function (b) { return canSee(b.memberId); });
    var cards = list.map(function (b) {
      var recent = Y.incomeData().transfers.filter(function (t) { return t.businessId === b.id; });
      return '<section class="card mt14"><div class="row-wrap jc-between"><h2 class="h-card-title">' + E(b.name) + '</h2><span class="small muted">' + E(Y.memberName(b.memberId)) + '</span></div>' +
        '<dl class="facts"><dt>Gross receipts a month</dt><dd>' + E(money(b.grossReceipts, b.currency)) + '</dd><dt>Business expenses a month</dt><dd>− ' + E(money(b.expenses, b.currency)) + '</dd><dt>Net business income a month</dt><dd>' + E(money(b.netIncome, b.currency)) + '</dd><dt>Expected to be transferred to the household</dt><dd>' + E(money(b.expectedMonthly || 0, b.currency)) + '</dd></dl>' +
        '<p class="small muted">Net business income stays with the business until you transfer it. Only transfers count as household income.</p>' +
        '<p class="small mt10">Transfers recorded: ' + recent.length + ' · ' + E(money(recent.reduce(function (s, t) { return s + t.amount; }, 0), b.currency)) + '</p>' +
        '<form class="mt10" id="form-business-transfer" data-id="' + E(b.id) + '" novalidate>' + moneyField('bt-amount-' + b.id, 'Amount transferred to the household', 0, b.currency) +
        text('bt-date-' + b.id, 'Date of transfer', Y.isoToday(), { type: 'date', max: Y.isoToday() }) +
        select('bt-account-' + b.id, 'Household account that received it', Y.activeAccounts().map(function (a) { return [a.id, a.name + ' · ' + a.currency]; }), '', null, true) +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Record transfer as income</button></form>' +
        '<a class="small mt10" href="#/income/business?edit=' + E(b.id) + '">Edit business</a></section>';
    }).join('');
    var edit = params && params.edit ? Y.find(Y.incomeData().businesses, params.edit) : null;
    var form = '<section class="card mt14"><h2 class="h-card-title">' + (edit ? 'Edit business' : 'Add a business') + '</h2>' + businessForm(edit) + '</section>';
    return head('Businesses and self-employment', 'Keep the business separate from your personal income. Record what is transferred to the household.', 'Businesses') + nav('business') +
      cards + form;
  };
  function businessForm(b) {
    b = b || {};
    var cur = b.currency || Y.cur();
    return '<form id="form-business" data-id="' + E(b.id || '') + '" novalidate>' + text('bz-name', 'Business name', b.name, { required: true }) +
      select('bz-member', 'Owner', Y.state.data.members.map(function (m) { return [m.id, m.name]; }), b.memberId || Y.me().id, null, true) +
      text('bz-source', 'Type of work or income source', b.source) +
      Y.comboHtml('bz-currency', 'Currency', 'currency', cur, '') +
      moneyField('bz-receipts', 'Gross receipts a month', b.grossReceipts, cur) +
      moneyField('bz-expenses', 'Business expenses a month', b.expenses, cur) +
      select('bz-frequency', 'How often money is taken out', Y.INCOME_FREQUENCIES, b.frequency || 'monthly') +
      moneyField('bz-expected', 'Expected transfer to the household a month', b.expectedMonthly, cur) +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary" type="submit">' + (b.id ? 'Save business' : 'Add business') + '</button></form>';
  }
  Y.submitBusiness = function (form, message, setError) {
    var cur = fieldVal(form, 'bz-currency-value');
    var v = { name: fieldVal(form, 'bz-name').slice(0, 80), memberId: fieldVal(form, 'bz-member'), source: fieldVal(form, 'bz-source').slice(0, 80) || null, currency: cur,
      grossReceipts: parseMoneyField(form, 'bz-receipts', cur || Y.cur()), expenses: parseMoneyField(form, 'bz-expenses', cur || Y.cur()),
      frequency: fieldVal(form, 'bz-frequency'), expectedMonthly: parseMoneyField(form, 'bz-expected', cur || Y.cur()) };
    if (v.expectedMonthly === -1) v.expectedMonthly = 0;
    var res = Y.businessSave(v, form.getAttribute('data-id') || null);
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Business saved. Its receipts stay separate from household income.');
    return Y.go('#/income/business');
  };
  Y.submitBusinessTransfer = function (form, message, setError) {
    var bid = form.getAttribute('data-id'), b = Y.find(Y.incomeData().businesses, bid);
    if (!b) return message(form, 'error', 'That business isn’t here.');
    var amount = parseMoneyField(form, 'bt-amount-' + bid, b.currency);
    if (amount === -1) { setError(form, 'bt-amount-' + bid, 'Enter the amount as a number.'); return message(form, 'error', 'Enter the amount as a number.'); }
    var res = Y.businessTransferRecord(bid, { amount: amount, date: fieldVal(form, 'bt-date-' + bid), accountId: fieldVal(form, 'bt-account-' + bid) });
    if (res.error) { if (res.field) setError(form, res.field, res.error); return message(form, 'error', res.error); }
    Y.flash('Transfer recorded as household income.');
    return Y.go('#/income/business');
  };
  Y.incomeRemoveAction = function (name, el) {
    if (name === 'income-remove') {
      if (!window.confirm('Remove this income source? Past income transactions are kept.')) return;
      Y.incomeRemoveSource(el.getAttribute('data-id'));
      Y.flash('Income source removed.');
      return Y.go('#/income/sources');
    }
    if (name === 'salary-custom-remove') {
      var id = el.getAttribute('data-id'), p = Y.incomeData().profiles.filter(function (x) { return (x.custom || []).some(function (c) { return c.id === id; }); })[0];
      if (!p) return Y.route();
      if (!window.confirm('Remove this pay component?')) return;
      p.custom = p.custom.filter(function (c) { return c.id !== id; });
      Y.persist();
      return Y.go('#/income/salary/' + p.memberId);
    }
    return null;
  };
})();
