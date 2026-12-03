/* YUMNAN Phase 3: income sources, salary profiles, the PF engine, payroll months, payslips and business transfers.
   Calculations are pure and depend only on the data passed in. Statutory rules come from statutory.js.
   Principles:
   - Earned, received, deducted, invested and employer-paid amounts are kept in separate fields and never mixed.
   - Employer contributions never reduce take-home pay and are never money in the bank.
   - Only a confirmed salary or business transfer creates an income transaction, and only once.
   - Countries without a built-in ruleset use the amounts entered by hand. Nothing is invented.
   Frontend demonstration, saved on this device. Not server-side and not a security boundary. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.INCOME_TYPES = [
    ['employment', 'Employment / salary'], ['business', 'Business income'], ['freelance', 'Freelance / consulting'],
    ['rental', 'Rental income'], ['pension', 'Pension'], ['interest', 'Interest income'], ['dividends', 'Dividends'],
    ['returns', 'Investment returns'], ['agri', 'Agricultural income'], ['benefits', 'Government benefits'],
    ['family', 'Family support'], ['other', 'Other income']
  ];
  Y.INCOME_FREQUENCIES = [['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['half-yearly', 'Half-yearly'], ['annual', 'Yearly'], ['irregular', 'Irregular']];
  Y.INCOME_LABEL = {};
  Y.INCOME_TYPES.forEach(function (t) { Y.INCOME_LABEL[t[0]] = t[1]; });

  /* ---------- storage and migration ---------- */
  function emptyIncome() { return { sources: [], profiles: [], payslips: [], months: [], businesses: [], transfers: [] }; }
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    if (!d.income) d.income = emptyIncome();
    Object.keys(emptyIncome()).forEach(function (k) { if (!d.income[k]) d.income[k] = []; });
    return d;
  };
  function inc() { var d = Y.state.data; if (!d.income) d.income = emptyIncome(); return d.income; }
  function nowIso() { return new Date().toISOString(); }
  Y.incomeData = inc;

  /* ---------- money helpers ---------- */
  // null = left empty, -1 = not an amount, otherwise minor units (zero allowed).
  Y.parseMoneyText = function (text, code) {
    var t = String(text || '').trim();
    if (!t) return null;
    var v = Y.parseAmountIn(t, code);
    if (v !== null) return v;
    if (/^[0.,\s]+$/.test(t) && /\d/.test(t)) return 0;
    return -1;
  };
  // Rounds to the nearest whole unit of the currency (rupee for INR).
  Y.roundWhole = function (minor, code) {
    var unit = Math.pow(10, Y.digitsOf(code || 'INR'));
    return Math.round(minor / unit) * unit;
  };
  function roundRupee(minor) { return Y.roundWhole(minor, 'INR'); }

  /* ---------- income sources ---------- */
  // Monthly equivalent of a source, in its own currency. Yearly amounts are divided by twelve.
  Y.incomeMonthlyMinor = function (src) {
    if (src.cadence === 'annual') return Math.round(src.amount / 12);
    return src.amount;
  };
  Y.incomeIsFixed = function (src) { return !!src.recurring && src.frequency !== 'irregular'; };
  Y.incomeActiveOn = function (src, iso) {
    if (!src.active) return false;
    if (src.startDate && src.startDate > iso) return false;
    if (src.endDate && src.endDate < iso) return false;
    return true;
  };
  Y.incomeSaveSource = function (v, id) {
    if (!v.name) return { error: 'Give the income source a name.', field: 'in-name' };
    if (!Y.INCOME_LABEL[v.type]) return { error: 'Choose an income type.', field: 'in-type' };
    if (!v.memberId) return { error: 'Choose who receives this income.', field: 'in-member' };
    if (v.amount === null || v.amount === undefined || v.amount < 0) return { error: 'Enter the amount.', field: 'in-amount' };
    if (!v.currency) return { error: 'Choose a currency.', field: 'in-currency' };
    if (v.startDate && v.endDate && v.endDate < v.startDate) return { error: 'The end date is before the start date.', field: 'in-end' };
    var list = inc().sources, at = nowIso();
    var row = Object.assign({}, v, { id: id || Y.uid('src-'), updatedAt: at });
    if (id) {
      var i = list.map(function (x) { return x.id; }).indexOf(id);
      if (i < 0) return { error: 'That income source isn’t here.' };
      row.createdAt = list[i].createdAt; list[i] = row;
    } else { row.createdAt = at; list.push(row); }
    Y.persist();
    return { ok: true, id: row.id };
  };
  Y.incomeRemoveSource = function (id) {
    inc().sources = inc().sources.filter(function (s) { return s.id !== id; });
    Y.persist();
    return { ok: true };
  };

  /* ---------- the PF engine (India, EPF and EPS) ---------- */
  // Pure: takes the profile, the rule in force for the payroll month, and the monthly wage base in minor units.
  // Returns each employee and employer amount separately. Nothing here is added to a bank balance.
  Y.pfCompute = function (pf, rule, basicDaMonthly) {
    var zero = { applicable: false, wage: 0, employee: 0, employerEpf: 0, eps: 0, edli: 0, admin: 0, employerTotal: 0, employeeTotal: 0, epsEligible: false, higherWage: false, rule: rule || null };
    if (!pf || !pf.eligible || !rule) return zero;
    var unit = Math.pow(10, Y.digitsOf(rule.currency));
    var wage = Math.round(basicDaMonthly);
    var epfBase = pf.higherWage ? wage : Math.min(wage, rule.epfWageCeiling);
    var employee = Math.round(epfBase * rule.employeeRate / unit) * unit;
    var employerTotal = Math.round(epfBase * rule.employerEpfRate / unit) * unit;
    var eps = pf.epsEligible ? Math.round(Math.min(wage, rule.epsWageCeiling) * rule.epsRate / unit) * unit : 0;
    var employerEpf = employerTotal - eps;
    var edli = Math.round(Math.min(wage, rule.edliWageCeiling) * rule.edliRate / unit) * unit;
    var admin = Math.round(Math.max(epfBase * rule.adminRate, rule.adminMinimumMonthly) / unit) * unit;
    return { applicable: true, wage: wage, epfBase: epfBase, employee: employee, employerEpf: employerEpf, eps: eps, edli: edli,
      admin: admin, employerTotal: employerTotal, employeeTotal: employee, epsEligible: !!pf.epsEligible, higherWage: !!pf.higherWage, rule: rule };
  };

  /* ---------- salary profile and calculator ---------- */
  Y.SALARY_FIELDS = [
    ['basic', 'Basic salary', 'earning'], ['da', 'Dearness allowance', 'earning'], ['hra', 'House Rent Allowance', 'earning'],
    ['special', 'Special allowance', 'earning'], ['conveyance', 'Conveyance allowance', 'earning'], ['medical', 'Medical allowance', 'earning'],
    ['otherAllowance', 'Other allowances', 'earning'], ['bonus', 'Performance bonus', 'variable'], ['variable', 'Variable pay', 'variable'],
    ['employerPf', 'Employer PF contribution (if not calculated)', 'benefit'], ['employerInsurance', 'Employer insurance contribution', 'benefit'],
    ['gratuity', 'Gratuity provision', 'benefit'], ['otherBenefit', 'Other employer benefits', 'benefit']
  ];
  Y.salaryCountryRule = function (profile, monthISO) {
    var c = Y.payrollCountry(profile.country);
    if (!c || !c.calculated) return null;
    return Y.statutoryFor(profile.country, monthISO);
  };
  // Calculates the salary picture for one profile and payroll month. Amounts are annual or monthly minor units as named.
  Y.salaryCompute = function (profile, monthISO, opts) {
    opts = opts || {};
    var cur = profile.currency, c = profile.components || {}, custom = profile.custom || [], manual = profile.manual || {};
    var rule = opts.rule !== undefined ? opts.rule : Y.salaryCountryRule(profile, monthISO);
    var sumKind = function (kind) {
      var s = 0;
      Y.SALARY_FIELDS.forEach(function (f) { if (f[2] === kind) s += c[f[0]] || 0; });
      custom.forEach(function (x) { if (x.kind === kind) s += x.annual || 0; });
      return s;
    };
    var fixedAnnual = sumKind('earning'), variableAnnual = sumKind('variable');
    var basicDaMonthly = ((c.basic || 0) + (c.da || 0)) / 12;
    var pf = Y.pfCompute(profile.pf, profile.pf && profile.pf.eligible ? rule : null, basicDaMonthly);
    // Employer PF: calculated when the EPF rules apply (the typed figure is then ignored); otherwise the typed annual figure.
    var employerStatutoryMonthly = pf.applicable ? pf.employerTotal : 0;
    var employerPfMonthly = pf.applicable ? pf.employerTotal : Math.round((c.employerPf || 0) / 12);
    var benefitsAnnual = sumKind('benefit') - (c.employerPf || 0);
    var employerPfAnnual = pf.applicable ? employerStatutoryMonthly * 12 : (c.employerPf || 0);
    var annualCtc = fixedAnnual + variableAnnual + benefitsAnnual + employerPfAnnual;
    // Payslip values, when entered for this month, take precedence over estimates.
    var slip = opts.payslip || null;
    var grossMonthly = slip ? slip.gross : Math.round(fixedAnnual / 12);
    var deductions = [];
    if (slip) {
      deductions.push({ key: 'employeePf', label: 'Employee PF', monthly: slip.employeePf, source: 'actual payslip' });
      deductions.push({ key: 'tds', label: 'Income tax (TDS)', monthly: slip.tds, source: 'actual payslip' });
      deductions.push({ key: 'professionalTax', label: 'Professional tax', monthly: slip.professionalTax, source: 'actual payslip' });
      deductions.push({ key: 'other', label: 'Other deductions', monthly: slip.otherDeductions, source: 'actual payslip' });
    } else {
      var employeePf = pf.applicable ? pf.employee : (manual.employeePf || 0);
      deductions.push({ key: 'employeePf', label: 'Employee PF', monthly: employeePf, source: pf.applicable ? 'calculated' : 'entered' });
      deductions.push({ key: 'tds', label: 'Income tax (TDS)', monthly: manual.tds || 0, source: 'entered' });
      deductions.push({ key: 'professionalTax', label: 'Professional tax', monthly: manual.professionalTax || 0, source: 'entered' });
      var otherM = (manual.insurance || 0);
      (manual.other || []).forEach(function (o) { otherM += o.monthly || 0; });
      deductions.push({ key: 'other', label: 'Other deductions', monthly: otherM, source: 'entered' });
    }
    var totalDeductions = deductions.reduce(function (s, d) { return s + d.monthly; }, 0);
    var employerInsM = Math.round((c.employerInsurance || 0) / 12);
    return {
      currency: cur, annualCtc: annualCtc, monthlyCtc: Math.round(annualCtc / 12),
      fixedAnnual: fixedAnnual, variableAnnual: variableAnnual, benefitsAnnual: benefitsAnnual,
      employerStatutoryMonthly: employerStatutoryMonthly, employerPfMonthly: employerPfMonthly, employerInsuranceMonthly: employerInsM,
      grossMonthly: grossMonthly, deductions: deductions, totalDeductions: totalDeductions,
      takeHome: grossMonthly - totalDeductions,
      pf: pf, pfCalculated: !!(pf.applicable), rule: rule,
      unsupported: !rule, actual: !!slip,
      estimateNote: slip ? 'Uses the payslip entered for this month.' : pf.applicable ? 'Estimated. Your employer’s payroll takes precedence.' : 'Entered by hand. Not checked against statutory rules.'
    };
  };

  Y.salarySave = function (v, id) {
    if (!v.memberId) return { error: 'Choose the member this salary belongs to.', field: 'sal-member' };
    if (!v.employer) return { error: 'Enter the employer’s name.', field: 'sal-employer' };
    if (!Y.payrollCountry(v.country)) return { error: 'Choose the country of employment.', field: 'sal-country' };
    if (!v.currency) return { error: 'Choose the salary currency.', field: 'sal-currency' };
    if (v.creditDay && (v.creditDay < 1 || v.creditDay > 31)) return { error: 'The salary credit day is between 1 and 31.', field: 'sal-credit' };
    var list = inc().profiles, at = nowIso();
    var row = Object.assign({}, v, { id: id || Y.uid('sal-'), updatedAt: at });
    if (id) { var i = list.map(function (x) { return x.id; }).indexOf(id); if (i >= 0) { row.createdAt = list[i].createdAt; list[i] = row; } else list.push(row); }
    else { row.createdAt = at; list.push(row); }
    Y.persist();
    return { ok: true, id: row.id };
  };
  Y.salaryProfileOf = function (memberId) {
    return inc().profiles.filter(function (p) { return p.memberId === memberId; })[0] || null;
  };

  /* ---------- payslips ---------- */
  Y.payslipFor = function (memberId, month) {
    return inc().payslips.filter(function (p) { return p.memberId === memberId && p.month === month; })[0] || null;
  };
  // Net is worked out from the entries. If a net figure is typed, it must agree (to the smallest unit).
  Y.payslipSave = function (v) {
    var deductions = v.employeePf + v.tds + v.professionalTax + v.otherDeductions;
    var computed = v.gross - deductions;
    if (v.gross < 0 || deductions < 0) return { error: 'Amounts can’t be negative.' };
    if (v.net !== null && v.net !== undefined && Math.abs(v.net - computed) > 0) {
      return { error: 'Net pay should be gross minus deductions, which is ' + Y.moneyIn(computed, v.currency) + '. Check the entries, or leave net pay empty.', field: 'ps-net' };
    }
    var list = inc().payslips;
    var existing = Y.payslipFor(v.memberId, v.month);
    var row = Object.assign({}, v, { net: computed, id: existing ? existing.id : Y.uid('ps-'), updatedAt: nowIso() });
    if (existing) list[list.indexOf(existing)] = row; else list.push(row);
    Y.persist();
    return { ok: true, id: row.id, net: computed };
  };
  // Change from the previous payslip to this one, for a member.
  Y.payslipComparison = function (memberId, month) {
    var slips = inc().payslips.filter(function (p) { return p.memberId === memberId; }).sort(function (a, b) { return a.month < b.month ? -1 : 1; });
    var cur = slips.filter(function (p) { return p.month === month; })[0];
    var prev = slips.filter(function (p) { return p.month < month; }).slice(-1)[0];
    if (!cur || !prev) return null;
    var dedCur = cur.employeePf + cur.tds + cur.professionalTax + cur.otherDeductions;
    var dedPrev = prev.employeePf + prev.tds + prev.professionalTax + prev.otherDeductions;
    return { previous: prev.month, current: cur.month, gross: cur.gross - prev.gross, deductions: dedCur - dedPrev, net: cur.net - prev.net,
      currentDeductions: dedCur, previousDeductions: dedPrev, currentNet: cur.net, previousNet: prev.net, currency: cur.currency };
  };

  /* ---------- salary months: expected versus actually credited ---------- */
  Y.salaryMonthFor = function (profile, month) {
    var calc = Y.salaryCompute(profile, month, { payslip: Y.payslipFor(profile.memberId, month) });
    var day = profile.creditDay || 1;
    var last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
    var expectedDate = month + '-' + ('0' + Math.min(day, last)).slice(-2);
    var row = inc().months.filter(function (m) { return m.profileId === profile.id && m.month === month; })[0];
    if (row) {
      // Expected amounts follow the salary profile until the month is marked as received.
      if (row.status !== 'received') {
        var changed = row.expectedNet !== calc.takeHome || row.expectedDate !== expectedDate || row.currency !== profile.currency;
        row.expectedNet = calc.takeHome; row.expectedDate = expectedDate; row.currency = profile.currency;
        if (changed) Y.persist();
      }
      return row;
    }
    row = { id: Y.uid('mo-'), profileId: profile.id, memberId: profile.memberId, month: month, currency: profile.currency,
      expectedDate: expectedDate, expectedNet: calc.takeHome, status: 'expected', actualAmount: null, actualDate: null, accountId: null, txId: null };
    inc().months.push(row);
    Y.persist();
    return row;
  };
  function incomeCategoryId() {
    var cats = Y.state.data.categories.filter(function (c) { return c.kind === 'in' && !c.archived; });
    var sal = cats.filter(function (c) { return /salary/i.test(c.name); })[0];
    return (sal || cats[0] || {}).id || null;
  }
  // Marks a salary as credited and creates ONE income transaction for it. Never created from the expected date alone.
  Y.salaryMarkReceived = function (rowId, v) {
    var row = inc().months.filter(function (m) { return m.id === rowId; })[0];
    if (!row) return { error: 'That salary month isn’t here.' };
    if (row.txId) return { error: 'This salary is already recorded as income. It can’t be recorded twice.' };
    if (row.status === 'received') return { error: 'This salary is already marked as received.' };
    if (v.amount === null || v.amount === undefined || v.amount <= 0) return { error: 'Enter the amount that was credited.', field: 'mr-amount' };
    var acc = Y.find(Y.state.data.accounts, v.accountId);
    if (!acc || acc.status === 'archived') return { error: 'Choose the bank account that received the salary.', field: 'mr-account' };
    if (!v.date || v.date > Y.isoToday()) return { error: 'The credit date can’t be in the future.', field: 'mr-date' };
    var tx = {
      id: Y.uid('t'), date: v.date, time: '12:00', accountId: acc.id, currency: acc.currency, direction: 'in', amount: v.amount,
      categoryId: incomeCategoryId(), note: 'Salary ' + row.month, description: 'Salary ' + row.month, notes: '', merchant: null, recurring: true,
      memberId: row.memberId, kind: 'income', planId: null, payment: 'Bank transfer', attachment: false,
      fx: Y.fxSnapshot(v.amount, acc.currency, Y.cur(), v.date), status: 'posted', history: [], reversedBy: null, reverses: null,
      rec: { source: 'Salary credit', manual: true }, salaryMonth: row.month
    };
    if (acc.currency !== row.currency) {
      // A salary is recorded in the account's currency. Differences are shown, never converted silently.
      row.currencyNote = 'Credited in ' + acc.currency + ', salary is in ' + row.currency + '.';
    }
    Y.state.data.transactions.push(tx);
    row.status = 'received';
    row.actualAmount = v.amount; row.actualDate = v.date; row.accountId = acc.id; row.txId = tx.id;
    Y.persist();
    return { ok: true, txId: tx.id, difference: v.amount - row.expectedNet };
  };

  /* ---------- business income: receipts stay separate; only transfers to the household become income ---------- */
  Y.businessSave = function (v, id) {
    if (!v.name) return { error: 'Give the business a name.', field: 'bz-name' };
    if (!v.memberId) return { error: 'Choose the owner.', field: 'bz-member' };
    if (!v.currency) return { error: 'Choose a currency.', field: 'bz-currency' };
    if (v.grossReceipts === null || v.grossReceipts < 0) return { error: 'Enter the gross receipts each month.', field: 'bz-receipts' };
    if (v.expenses === null || v.expenses < 0) return { error: 'Enter the business expenses each month, or 0.', field: 'bz-expenses' };
    var list = inc().businesses, at = nowIso();
    var row = Object.assign({}, v, { id: id || Y.uid('biz-'), netIncome: v.grossReceipts - v.expenses, updatedAt: at });
    if (id) { var i = list.map(function (x) { return x.id; }).indexOf(id); if (i >= 0) { row.createdAt = list[i].createdAt; list[i] = row; } else list.push(row); }
    else { row.createdAt = at; list.push(row); }
    Y.persist();
    return { ok: true, id: row.id, netIncome: row.netIncome };
  };
  // A transfer from the business to the household creates one income transaction. It is refused if already recorded.
  Y.businessTransferRecord = function (businessId, v) {
    var biz = Y.find(inc().businesses, businessId);
    if (!biz) return { error: 'That business isn’t here.' };
    if (v.amount === null || v.amount === undefined || v.amount <= 0) return { error: 'Enter the amount transferred to the household.', field: 'bt-amount' };
    var acc = Y.find(Y.state.data.accounts, v.accountId);
    if (!acc || acc.status === 'archived') return { error: 'Choose the household account that received the transfer.', field: 'bt-account' };
    if (!v.date || v.date > Y.isoToday()) return { error: 'The date can’t be in the future.', field: 'bt-date' };
    var tx = {
      id: Y.uid('t'), date: v.date, time: '12:00', accountId: acc.id, currency: acc.currency, direction: 'in', amount: v.amount,
      categoryId: incomeCategoryId(), note: 'Transfer from ' + biz.name, description: 'Transfer from ' + biz.name, notes: '', merchant: null, recurring: false,
      memberId: biz.memberId, kind: 'income', planId: null, payment: 'Bank transfer', attachment: false,
      fx: Y.fxSnapshot(v.amount, acc.currency, Y.cur(), v.date), status: 'posted', history: [], reversedBy: null, reverses: null,
      rec: { source: 'Business transfer', manual: true }
    };
    Y.state.data.transactions.push(tx);
    inc().transfers.push({ id: Y.uid('bt-'), businessId: biz.id, date: v.date, amount: v.amount, currency: acc.currency, accountId: acc.id, txId: tx.id });
    Y.persist();
    return { ok: true, txId: tx.id };
  };

  /* ---------- household totals (master currency, unresolved items reported, never guessed) ---------- */
  // Converts an amount of a currency into the household's Master Currency on a date. Null if no rate exists.
  Y.incomeToMaster = function (minor, code, dateISO) {
    return Y.convert(minor, code, Y.cur(), dateISO || Y.isoToday());
  };
  Y.householdIncome = function () {
    var today = Y.isoToday(), res = { monthly: 0, fixed: 0, variable: 0, byMember: {}, byType: {}, unresolved: [], lines: [] };
    var add = function (memberId, type, minor, code, fixed, label, key) {
      var m = Y.incomeToMaster(minor, code, today);
      if (m === null) { res.unresolved.push(label); return; }
      res.monthly += m;
      if (fixed) res.fixed += m; else res.variable += m;
      res.byMember[memberId] = (res.byMember[memberId] || 0) + m;
      res.byType[type] = (res.byType[type] || 0) + m;
      res.lines.push({ key: key, label: label, type: type, memberId: memberId, monthly: m, fixed: fixed });
    };
    inc().profiles.forEach(function (p) {
      var calc = Y.salaryCompute(p, today.slice(0, 7), { payslip: Y.payslipFor(p.memberId, today.slice(0, 7)) });
      add(p.memberId, 'employment', calc.grossMonthly, p.currency, true, (p.employer || 'Salary'), 'profile:' + p.id);
    });
    var hasProfile = {};
    inc().profiles.forEach(function (p) { hasProfile[p.memberId] = true; });
    inc().sources.forEach(function (s) {
      if (!Y.incomeActiveOn(s, today)) return;
      // Employment sources for someone with a salary profile would count twice, so the profile is used instead.
      if (s.type === 'employment' && hasProfile[s.memberId]) return;
      // Business owners’ receipts are not household income. Only transfers count, below.
      if (s.type === 'business') return;
      add(s.memberId, s.type, Y.incomeMonthlyMinor(s), s.currency, Y.incomeIsFixed(s), s.name, 'source:' + s.id);
    });
    return res;
  };
  // Money that reached the household from businesses in the month (transfers only).
  Y.businessTransfersIn = function (monthISO) {
    return inc().transfers.filter(function (t) { return t.date.slice(0, 7) === monthISO; })
      .reduce(function (s, t) { var m = Y.incomeToMaster(t.amount, t.currency, t.date); return s + (m || 0); }, 0);
  };
  // Income actually received in each of the last months, from income transactions (master currency).
  Y.incomeTrend = function (count) {
    var out = [], base = Y.isoToday().slice(0, 7), y = +base.slice(0, 4), m = +base.slice(5, 7);
    for (var i = count - 1; i >= 0; i--) {
      var mm = m - i, yy = y;
      while (mm <= 0) { mm += 12; yy -= 1; }
      var key = yy + '-' + ('0' + mm).slice(-2), total = 0;
      Y.state.data.transactions.forEach(function (t) {
        if (t.kind !== 'income' || !Y.isPosted(t) || t.date.slice(0, 7) !== key) return;
        var v = Y.incomeToMaster(t.amount, t.currency, t.date);
        if (v !== null) total += v;
      });
      out.push({ month: key, label: Y.monthShort(key), total: total });
    }
    return out;
  };
  // Salary deductions and retirement contributions this month, by member, in the Master Currency.
  Y.payrollSummary = function (monthISO) {
    var res = { deductions: 0, employeePf: 0, employerPf: 0, eps: 0, takeHome: 0, unsupported: [] };
    inc().profiles.forEach(function (p) {
      var calc = Y.salaryCompute(p, monthISO, { payslip: Y.payslipFor(p.memberId, monthISO) });
      var toM = function (v) { var m = Y.incomeToMaster(v, p.currency, monthISO + '-01'); return m === null ? 0 : m; };
      res.deductions += toM(calc.totalDeductions);
      res.takeHome += toM(calc.takeHome);
      res.employeePf += toM(calc.deductions[0].monthly);
      res.employerPf += toM(calc.pf.applicable ? calc.pf.employerTotal : calc.employerPfMonthly);
      res.eps += toM(calc.pf.eps || 0);
      if (calc.unsupported) res.unsupported.push(p.memberId);
    });
    return res;
  };
})();
