/* YUMNAN Phase 4: savings guidance engine. Deterministic rules over the household's own records. No external AI.
   Layers, kept apart:
   - Data collection: reads transactions, transfers, goals, accounts, income and the confirmed declaration.
   - Calculations: pure functions of that data (health, surplus, savings rate, debt, emergency fund, forecast).
   - Recommendation rules: each rule returns the figures and the method that produced it.
   - Presentation and user actions live in savings-screens.js. Nothing here moves money.
   Rules that protect the household:
   - Savings suggestions are only made when income is known and exceeds spending and commitments.
   - A transfer to a goal is a contribution, not spending. Account-to-account moves are not counted at all.
   - Credit card payments are not counted as spending, because the purchases on the card already are.
   - Employee PF comes from payroll and is kept out of spending and out of the savings rate.
   - Loans, credit and credit availability are never counted as savings or income.
   - Frontend demonstration, saved on this device. Not server-side and not a security boundary. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  // Essential and discretionary spending, by expense group. A group is a need-type, not a verdict on any purchase.
  var ESSENTIAL_GROUPS = ['grp-food', 'grp-utilities', 'grp-household', 'grp-health', 'grp-kids', 'grp-housing', 'cat-transport', 'grp-pets'];
  var DISCRETIONARY_GROUPS = ['grp-outside', 'grp-personal', 'grp-clothing', 'grp-entertainment', 'grp-shopping', 'grp-travel', 'grp-gifts', 'grp-family', 'grp-misc'];
  var EXCLUDED_ACCOUNT_TYPES = ['Other']; // Bank, Savings, Cash, Mobile money and Wallet are spendable money; Other is not counted as liquid
  var SMALL_PURCHASE_MINOR_IN_MAJOR = 100; // a purchase under 100 major units counts as small
  var REPEAT_SMALL_MIN = 10;               // this many small purchases in one group in a month is worth a look
  var RISE_RATIO = 1.2;                    // a category 20% above its recent average is noted
  var TEA_MIN = 4;                         // outside tea or coffee purchases in a month before a suggestion
  var HIGH_RATE_PCT = 10;                  // a loan at or above this yearly rate is listed first

  function unit() { return Math.pow(10, Y.digitsOf(Y.cur())); }
  function dayIndex(iso) { return Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000); }
  function isoOfIndex(n) { return new Date(n * 86400000).toISOString().slice(0, 10); }
  function lastDay(prefix) { return new Date(Date.UTC(+prefix.slice(0, 4), +prefix.slice(5, 7), 0)).getUTCDate(); }

  /* ---------- state: stored apart from transactions ---------- */
  function emptyGuidance() {
    return { habits: [], recStatus: {}, recSeen: {}, emergency: { targetMonths: 6, monthsToTarget: 12, essentialOverride: null },
      forecast: { daily: 0, weekly: 0, monthly: 0, oneTime: 0, increasePct: 0, annualReturnPct: 0 } };
  }
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    if (!d.guidance) d.guidance = emptyGuidance();
    var e = emptyGuidance();
    Object.keys(e).forEach(function (k) { if (d.guidance[k] === undefined) d.guidance[k] = e[k]; });
    return d;
  };
  Y.guidanceData = function () { var d = Y.state.data; if (!d.guidance) d.guidance = emptyGuidance(); return d.guidance; };

  /* ---------- classification of a posted expense ---------- */
  // Classes: essential, discretionary, other, debt (loan repayments), fees, commitment, savings, excluded.
  Y.guideClass = function (t) {
    var name = Y.categoryName(t.categoryId), root = Y.categoryRoot(t.categoryId);
    if (name === 'Credit card payment') return 'excluded';
    if (root === 'grp-savings') return 'savings';
    if (name === 'Loan EMI') return 'debt';
    if (name === 'Interest payment' || name === 'Bank charges & fees' || name === 'Late fees & penalties') return 'fees';
    if (name === 'Insurance premium' || name === 'Tax payment') return 'commitment';
    if (ESSENTIAL_GROUPS.indexOf(root) >= 0) return 'essential';
    if (DISCRETIONARY_GROUPS.indexOf(root) >= 0) return 'discretionary';
    return 'other';
  };

  /* ---------- data collection for one calendar month ---------- */
  // Amounts are in the Master Currency. Entries in a currency with no rate are counted and reported, never guessed.
  Y.guideMonth = function (month) {
    var r = Y.monthRange(month), cur = Y.cur();
    var out = { month: month, income: 0, incomeCount: 0, essential: 0, discretionary: 0, other: 0, debt: 0, fees: 0, commitment: 0,
      savings: 0, goals: 0, txCount: 0, unresolved: 0, groups: {}, tea: { count: 0, total: 0 }, list: [] };
    Y.state.data.transactions.forEach(function (t) {
      if (!Y.isPosted(t) || t.date < r.from || t.date > r.to) return;
      var e = Y.txEffect(t);
      if (!e) return;
      out.txCount++;
      if (Y.txMasterInfo(t).source === 'unresolved') { out.unresolved++; return; }
      if (e.group === 'income') { out.income += e.value; out.incomeCount++; return; }
      if (e.group !== 'expense') return;
      var cls = Y.guideClass(t);
      if (cls === 'excluded') return;
      out[cls] += e.value;
      var root = Y.categoryRoot(t.categoryId), g = out.groups[root] || (out.groups[root] = { total: 0, count: 0, smallCount: 0, smallTotal: 0 });
      g.total += e.value; g.count++;
      if (e.value > 0 && e.value < SMALL_PURCHASE_MINOR_IN_MAJOR * unit()) { g.smallCount++; g.smallTotal += e.value; }
      if (/tea|coffee/i.test(Y.categoryName(t.categoryId)) && root === 'grp-outside') { out.tea.count++; out.tea.total += e.value; }
      out.list.push({ id: t.id, accountId: t.accountId, amount: t.amount, categoryId: t.categoryId, date: t.date, value: e.value, cls: cls, root: root, recurring: !!t.recurring });
    });
    Y.state.data.transfers.forEach(function (x) {
      if (x.to.type !== 'goal' || x.date < r.from || x.date > r.to) return;
      var v = x.recvCur === cur ? x.recvAmount : Y.convert(x.recvAmount, x.recvCur, cur, x.date);
      if (v === null) { out.unresolved++; return; }
      out.goals += v;
    });
    return out;
  };

  /* ---------- liquid funds, loans and net worth ---------- */
  Y.guideLiquid = function () {
    var cur = Y.cur(), today = Y.isoToday(), total = 0, unresolved = 0;
    Y.activeAccounts().forEach(function (a) {
      if (EXCLUDED_ACCOUNT_TYPES.indexOf(a.type) >= 0) return;
      var v = Y.convert(Y.accountBalance(a.id), a.currency, cur, today);
      if (v === null) unresolved++; else total += v;
    });
    return { total: total, unresolved: unresolved };
  };
  Y.guideDeclaration = function () { return Y.declCurrent ? Y.declCurrent() : null; };
  Y.guideNetWorth = function () {
    var d = Y.guideDeclaration();
    return d ? Y.declCompute(d).netWorth : null;
  };
  Y.guideLoans = function () {
    var d = Y.guideDeclaration(), cur = Y.cur();
    if (!d || !d.items || !d.items.loan) return [];
    var today = Y.isoToday();
    return d.items.loan.map(function (it) {
      var conv = function (v) { return v === null || v === undefined ? null : Y.convert(v, it.currency, cur, today); };
      return { id: it.id, title: (it.loanType || 'Loan') + (it.lender ? ' · ' + it.lender : ''), outstanding: conv(it.outstanding), emi: conv(it.emi),
        ratePct: it.rate === null || it.rate === undefined ? null : Number(it.rate), card: false };
    }).filter(function (l) { return l.outstanding !== null; });
  };

  /* ---------- health: the transparent set of numbers ---------- */
  // The report month is the last complete month when it has records, otherwise the current month (marked provisional).
  Y.guideReportMonth = function () {
    var cp = Y.monthPrefix(), last = Y.shiftMonth(cp, 1);
    return Y.guideMonth(last).txCount > 0 ? last : cp;
  };
  // Available surplus = actual income received − actual spending − financial commitments (debt, fees, commitments).
  // Savings rate = confirmed savings contributions ÷ actual income received × 100.
  Y.guideHealth = function (month) {
    var m = Y.guideMonth(month), expected = Y.householdIncome().monthly;
    var spending = m.essential + m.discretionary + m.other;
    var commitments = m.debt + m.fees + m.commitment;
    var contributions = m.savings + m.goals;
    var surplus = m.income - spending - commitments;
    var liquid = Y.guideLiquid(), netWorth = Y.guideNetWorth();
    var completeness = [];
    if (month === Y.monthPrefix()) completeness.unshift('Only part of ' + Y.monthName(month) + ' is recorded so far, so these figures are provisional.');
    if (m.incomeCount === 0) completeness.push('No income is recorded for ' + Y.monthName(month) + ', so the savings rate and surplus cannot be worked out.');
    if (m.txCount === 0) completeness.push('No spending is recorded for ' + Y.monthName(month) + '.');
    if (netWorth === null) completeness.push('No financial declaration is confirmed yet, so net worth and loan details are missing.');
    if (m.unresolved > 0) completeness.push(m.unresolved + ' entr' + (m.unresolved === 1 ? 'y is' : 'ies are') + ' in a currency with no exchange rate and ' + (m.unresolved === 1 ? 'is' : 'are') + ' left out.');
    if (liquid.unresolved > 0) completeness.push(liquid.unresolved + ' account' + (liquid.unresolved === 1 ? ' has' : 's have') + ' no exchange rate, so liquid funds are understated.');
    return {
      month: month, actualIncome: m.income, expectedIncome: expected, essential: m.essential, discretionary: m.discretionary, other: m.other,
      spending: spending, debt: m.debt, fees: m.fees, commitment: m.commitment, commitments: commitments,
      surplus: surplus, savingsContributions: contributions, savingsFromCategories: m.savings, savingsFromGoals: m.goals,
      savingsRate: m.income > 0 ? contributions * 100 / m.income : null,
      unallocated: surplus - contributions, liquid: liquid.total, netWorth: netWorth,
      surplusKnown: m.incomeCount > 0, provisional: completeness.length > 0, completeness: completeness, detail: m
    };
  };

  /* ---------- emergency fund ---------- */
  // Essential monthly spending is the average of the last three complete months that have spending records.
  Y.guideEssentialMonthly = function () {
    var cp = Y.monthPrefix(), sum = 0, n = 0;
    for (var k = 1; k <= 3; k++) {
      var m = Y.guideMonth(Y.shiftMonth(cp, k));
      if (m.txCount > 0) { sum += m.essential; n++; }
    }
    return n ? { value: Math.round(sum / n), months: n } : { value: null, months: 0 };
  };
  // Only money in the emergency goal counts as emergency savings. Account balances are spending money.
  Y.guideEmergencySaved = function () {
    var g = Y.state.data.goals.filter(function (x) { return /emergency/i.test(x.name) && x.status !== 'archived'; })[0];
    return g ? Y.goalProgress(g.id) : 0;
  };
  Y.guideEmergency = function (o) {
    var target = o.essentialMonthly === null || o.essentialMonthly === undefined ? null : o.essentialMonthly * o.targetMonths;
    if (target === null) return { ready: false, target: null, remaining: null, progress: null, suggested: null };
    var remaining = Math.max(0, target - o.saved);
    return { ready: true, essentialMonthly: o.essentialMonthly, targetMonths: o.targetMonths, target: target, saved: o.saved, remaining: remaining,
      progress: target > 0 ? Math.min(100, Math.round(o.saved * 100 / target)) : 0,
      suggested: o.monthsToTarget > 0 ? Math.ceil(remaining / o.monthsToTarget) : 0 };
  };

  /* ---------- calendar occurrences for micro-savings and forecasts ---------- */
  // Counts occurrences of a schedule between two dates (inclusive). daily: every day. weekly: every 7 days from the
  // start date. monthly: once a calendar month, on the start day (or the last day of shorter months).
  Y.countOccurrences = function (freq, startISO, fromISO, toISO) {
    var s = dayIndex(startISO), f = Math.max(dayIndex(fromISO), s), t = dayIndex(toISO);
    if (t < f) return 0;
    if (freq === 'daily') return t - f + 1;
    if (freq === 'weekly') { var n = 0; for (var d = f; d <= t; d++) if ((d - s) % 7 === 0) n++; return n; }
    if (freq === 'monthly') {
      var startDay = +startISO.slice(8, 10), count = 0, p = startISO.slice(0, 7), end = toISO.slice(0, 7);
      for (var guard = 0; p <= end && guard < 1200; guard++) {
        var day = Math.min(startDay, lastDay(p)), idx = dayIndex(p + '-' + ('0' + day).slice(-2));
        if (idx >= f && idx <= t) count++;
        p = Y.shiftMonth(p, -1);
      }
      return count;
    }
    return 0;
  };
  Y.monthEnd = function (p) { return p + '-' + ('0' + lastDay(p)).slice(-2); };
  Y.monthStart = function (p) { return p + '-01'; };
  // Average monthly amount of a daily, weekly or monthly amount, over a year of calendar days.
  Y.habitAverageMonthly = function (amount, freq) {
    if (freq === 'daily') return Math.round(amount * 365 / 12);
    if (freq === 'weekly') return Math.round(amount * 365 / 7 / 12);
    return amount;
  };

  /* ---------- micro-savings habits ---------- */
  // A habit is a plan, not a transaction. Records are what the person says they set aside. Nothing moves between accounts.
  Y.habitPeriodKey = function (h, iso) {
    if (h.frequency === 'daily') return iso;
    if (h.frequency === 'weekly') return 'w' + Math.floor((dayIndex(iso) - dayIndex(h.startDate)) / 7);
    return iso.slice(0, 7);
  };
  Y.habitPlanIn = function (h, fromISO, toISO) {
    if (h.status !== 'active') return 0;
    return Y.countOccurrences(h.frequency, h.startDate, fromISO, toISO) * h.amount;
  };
  Y.habitRecordedIn = function (h, fromISO, toISO) {
    return h.records.reduce(function (s, r) { return r.date >= fromISO && r.date <= toISO ? s + r.amount : s; }, 0);
  };
  // Refuses a second record for the same period: the same day for daily, week or month for the others.
  Y.habitRecord = function (habitId, v) {
    var h = Y.find(Y.guidanceData().habits, habitId);
    if (!h) return { error: 'That savings habit isn’t here.' };
    if (!v.date || v.date > Y.isoToday()) return { error: 'The date can’t be in the future.', field: 'hr-date' };
    if (v.date < h.startDate) return { error: 'The date is before this habit started.', field: 'hr-date' };
    if (v.amount === null || v.amount === undefined || v.amount < unit()) return { error: 'Enter at least one unit of the currency.', field: 'hr-amount' };
    var key = Y.habitPeriodKey(h, v.date);
    if (h.records.some(function (r) { return r.key === key; })) {
      return { error: 'A saving is already recorded for this ' + (h.frequency === 'daily' ? 'day' : h.frequency === 'weekly' ? 'week' : 'month') + '. Change that record instead, so it is not counted twice.', field: 'hr-date' };
    }
    h.records.push({ id: Y.uid('hr-'), key: key, date: v.date, amount: v.amount });
    Y.persist();
    return { ok: true };
  };
  Y.habitSave = function (v, id) {
    if (!v.title) return { error: 'Give the saving habit a name.', field: 'hb-title' };
    if (v.amount === null || v.amount === undefined || v.amount < unit()) return { error: 'Enter at least one unit of the currency, for example 1.', field: 'hb-amount' };
    if (['daily', 'weekly', 'monthly'].indexOf(v.frequency) < 0) return { error: 'Choose how often to save.', field: 'hb-frequency' };
    if (!v.startDate) return { error: 'Choose a start date.', field: 'hb-start' };
    var list = Y.guidanceData().habits, at = new Date().toISOString();
    if (id) {
      var h = Y.find(list, id);
      if (!h) return { error: 'That savings habit isn’t here.' };
      Object.assign(h, { title: v.title, amount: v.amount, frequency: v.frequency, startDate: v.startDate, goalId: v.goalId || null, updatedAt: at });
      Y.persist();
      return { ok: true, id: id };
    }
    var row = { id: Y.uid('hab-'), title: v.title, amount: v.amount, frequency: v.frequency, startDate: v.startDate, goalId: v.goalId || null,
      status: 'active', records: [], sourceKey: v.sourceKey || null, createdAt: at };
    list.push(row);
    Y.persist();
    return { ok: true, id: row.id };
  };
  Y.habitSetStatus = function (id, status) {
    var h = Y.find(Y.guidanceData().habits, id);
    if (!h || ['active', 'paused', 'stopped'].indexOf(status) < 0) return { error: 'That change isn’t available.' };
    h.status = status;
    Y.persist();
    return { ok: true };
  };

  /* ---------- forecast: contributions compounded monthly, shown for each horizon ---------- */
  // Assumed returns are only applied when the user enters them. They are never presented as guaranteed.
  Y.guideForecast = function (inp, startISO, horizons) {
    var r = Math.pow(1 + inp.annualReturnPct / 100, 1 / 12) - 1, value = 0, contributed = 0, out = {};
    var maxH = Math.max.apply(null, horizons), p = startISO.slice(0, 7);
    for (var i = 0; i < maxH; i++) {
      var from = i === 0 ? startISO : Y.monthStart(p), to = Y.monthEnd(p);
      var factor = Math.pow(1 + inp.increasePct / 100, Math.floor(i / 12));
      var c = inp.daily * Y.countOccurrences('daily', startISO, from, to) +
        inp.weekly * Y.countOccurrences('weekly', startISO, from, to) +
        inp.monthly + (i === 0 ? inp.oneTime : 0);
      c = Math.round(c * factor);
      contributed += c;
      value = value * (1 + r) + c;
      if (horizons.indexOf(i + 1) >= 0) out[i + 1] = { months: i + 1, contributed: Math.round(contributed), value: Math.round(value), growth: Math.round(value - contributed) };
      p = Y.shiftMonth(p, -1);
    }
    return out;
  };
  // Monthly contributions are taken on the first month, daily and weekly on their calendar dates.

  /* ---------- debt repayment scenarios ---------- */
  // Month by month, with interest rounded to the smallest unit. Returns never=true when the payment cannot cover interest.
  Y.guideDebtRun = function (balance, ratePct, payment, extra) {
    var rate = (ratePct || 0) / 100 / 12, bal = balance, pay = payment + (extra || 0), months = 0, interest = 0, paid = 0;
    if (pay <= 0 || balance <= 0) return { never: pay <= 0 && balance > 0, months: balance <= 0 ? 0 : null, interest: 0, paid: 0 };
    while (bal > 0 && months < 1200) {
      var i = Math.round(bal * rate);
      if (pay <= i) return { never: true, months: null, interest: interest, paid: paid };
      var due = Math.min(pay, bal + i);
      interest += i; paid += due; bal = bal + i - due; months++;
    }
    return { never: bal > 0, months: months, interest: interest, paid: paid };
  };
  // Interest saved and months saved by adding the extra amount each month to the same loan.
  Y.guideDebtCompare = function (loan, extra) {
    if (loan.emi === null || loan.emi === undefined || loan.emi <= 0) return { ready: false, reason: 'Add the monthly EMI to the declaration to compare repayments.' };
    if (loan.ratePct === null || loan.ratePct === undefined) return { ready: false, reason: 'Add the interest rate to the declaration to see interest. No rate is assumed.' };
    var base = Y.guideDebtRun(loan.outstanding, loan.ratePct, loan.emi, 0);
    var alt = Y.guideDebtRun(loan.outstanding, loan.ratePct, loan.emi, extra);
    if (base.never) return { ready: true, base: base, alt: alt, reason: 'The EMI does not cover the interest, so the loan does not clear. Repayment needs a closer look.' };
    return { ready: true, base: base, alt: alt, monthsSaved: alt.never ? 0 : base.months - alt.months, interestSaved: alt.never ? 0 : base.interest - alt.interest };
  };

  /* ---------- recommendation rules ---------- */
  // Each rule returns a plain object: key, kind, title, noticed, why, action, low, high (minor units or null), method,
  // frequency, confidence, category, suggestedHabit (optional).
  Y.guideRecommendations = function (h) {
    var out = [], u = unit(), last = h.month;
    var lastM = Y.guideMonth(last), prior = [1, 2, 3].map(function (k) { return Y.guideMonth(Y.shiftMonth(last, k)); });
    var canSave = h.surplusKnown && h.surplus > 0;
    var cur = Y.cur(), fmt = function (v) { return Y.moneyIn(v, cur); };
    var monthName = Y.monthName(last);
    if (!h.surplusKnown) return out;
    if (h.surplus < 0) out.push({ key: 'spending-ahead:' + last, kind: 'observation', title: 'Spending was more than income in ' + monthName,
      noticed: 'Spending and commitments came to more than income received in ' + monthName + '.', why: 'Knowing this early helps you plan the next month. It is not a judgement.',
      action: 'Look at the biggest category below, and decide if anything can wait.', low: null, high: null, method: 'Income received minus spending and commitments, in the Master Currency.',
      frequency: 'once', confidence: 'high', category: null });

    // Outside tea and coffee: the example from the brief. A ₹5 step on some of the days it happened.
    if (canSave && lastM.tea.count >= TEA_MIN) {
      var step = 5 * u, n = lastM.tea.count;
      var low = step * Math.round(n / 3), high = step * Math.round(2 * n / 3);
      out.push({ key: 'outside-tea', kind: 'saving', title: 'A little room in outside tea and coffee',
        noticed: 'Outside tea and coffee came to ' + fmt(lastM.tea.total) + ' in ' + monthName + ' across ' + n + ' purchases.',
        why: 'Small repeated buys add up over a month, and a little less on some days keeps the habit.',
        action: 'Try ₹5 less on some of those days. Choose the days yourself.', low: low, high: high,
        method: 'Step of ₹5 × one third of ' + n + ' purchases (low) to two thirds (high), rounded to whole purchases.',
        frequency: 'on selected days', confidence: n >= 8 ? 'high' : 'medium', category: 'Tea outside',
        suggestedHabit: { title: 'Outside tea and coffee', amount: step, frequency: 'daily' } });
    }

    // Repeated small purchases in one group.
    Object.keys(lastM.groups).forEach(function (root) {
      var g = lastM.groups[root];
      if (canSave && g.smallCount >= REPEAT_SMALL_MIN && ESSENTIAL_OR_DISC(root)) {
        out.push({ key: 'repeat-small:' + root + ':' + last, kind: 'saving', title: 'Many small purchases in ' + Y.categoryName(root),
          noticed: g.smallCount + ' small purchases in ' + Y.categoryName(root) + ' totalled ' + fmt(g.smallTotal) + ' in ' + monthName + '.',
          why: 'Frequent small buys are easy to miss in a total. Seeing them can help you choose which ones matter.',
          action: 'Pick one or two of these to skip or combine. Keep the rest.', low: Math.round(g.smallTotal * 0.1), high: Math.round(g.smallTotal * 0.2),
          method: '10% to 20% of the ' + fmt(g.smallTotal) + ' spent on purchases under ₹' + SMALL_PURCHASE_MINOR_IN_MAJOR + '.',
          frequency: 'monthly', confidence: 'medium', category: Y.categoryName(root) });
      }
    });

    // Possible duplicates: the same account, amount, category and day, recorded more than once.
    var seen = {}, dupes = [];
    lastM.list.forEach(function (x) { var k = [x.accountId, x.amount, x.categoryId, x.date].join('|'); seen[k] = (seen[k] || 0) + 1; });
    Object.keys(seen).forEach(function (k) { if (seen[k] > 1) dupes.push(k); });
    if (dupes.length) out.push({ key: 'duplicates:' + last, kind: 'observation', title: 'Possible duplicate entries in ' + monthName,
      noticed: dupes.length + ' entr' + (dupes.length === 1 ? 'y looks' : 'ies look') + ' the same: same account, amount, category and day.',
      why: 'A duplicate makes spending look higher than it was. YUMNAN does not remove anything automatically.',
      action: 'Check them in your transactions. Correct any that were recorded twice.', low: null, high: null,
      method: 'Entries sharing account, amount, category and date.', frequency: 'once', confidence: 'medium', category: null });

    // Fees and penalties.
    var lateFees = lastM.list.filter(function (x) { return Y.categoryName(x.categoryId) === 'Late fees & penalties'; }).reduce(function (s, x) { return s + x.value; }, 0);
    if (lateFees > 0) out.push({ key: 'late-fees:' + last, kind: 'saving', title: 'Avoidable late fees',
      noticed: 'Late fees and penalties came to ' + fmt(lateFees) + ' in ' + monthName + '.',
      why: 'These are often avoidable with a reminder a few days before the due date.',
      action: 'Set a reminder a few days before each due date, or set up automatic payment of the minimum.', low: 0, high: lateFees,
      method: 'The full amount of late-fee entries in the month is the most that could be avoided.', frequency: 'monthly', confidence: 'high', category: 'Late fees & penalties' });

    // Spending that rose against the recent average.
    Object.keys(lastM.groups).forEach(function (root) {
      var recent = lastM.groups[root].total, sum = 0, cnt = 0;
      prior.forEach(function (p) { var g = p.groups[root]; if (g) { sum += g.total; cnt++; } });
      if (cnt < 3 || sum === 0) return;
      var avg = sum / 3, diff = recent - avg;
      if (recent >= avg * RISE_RATIO && diff >= Math.max(1000, lastM.income * 0.05)) {
        out.push({ key: 'rise:' + root + ':' + last, kind: 'observation', title: Y.categoryName(root) + ' is above its recent pattern',
          noticed: Y.categoryName(root) + ' was ' + fmt(recent) + ' in ' + monthName + ', compared with an average of ' + fmt(Math.round(avg)) + ' over the three months before.',
          why: 'A change in a regular category is worth a look, whether or not it is planned.',
          action: 'See whether this was a planned or one-off expense. Nothing needs to change.', low: null, high: null,
          method: 'Flagged when the month is at least 20% above the three-month average and at least 5% of income (minimum ₹' + Math.round(1000 / u) + ').',
          frequency: 'once', confidence: 'medium', category: Y.categoryName(root) });
      }
    });

    // Recurring subscriptions: the monthly average of recurring entries in the last three complete months.
    var subs = [0, 1, 2].map(function (k) { return Y.guideMonth(Y.shiftMonth(last, k)).list.filter(function (x) { return Y.categoryName(x.categoryId) === 'Streaming subscriptions' || x.recurring; }); });
    var subTotal = subs.reduce(function (s, l) { return s + l.reduce(function (a, x) { return a + x.value; }, 0); }, 0);
    if (subTotal > 0) out.push({ key: 'subscriptions', kind: 'saving', title: 'Review your regular subscriptions',
      noticed: 'Recurring subscriptions came to about ' + fmt(Math.round(subTotal / 3)) + ' a month over the last three months.',
      why: 'Subscriptions are easy to keep after they stop being used.', action: 'Look at each one and keep those you use. Cancelling is your decision.',
      low: 0, high: Math.round(subTotal / 3), method: 'Average monthly recurring entries over the report month and the two months before it.',
      frequency: 'monthly', confidence: 'medium', category: 'Streaming subscriptions' });

    // Debt: higher-rate loans first, card balances paid in full, with no rate assumed.
    var loans = Y.guideLoans();
    loans.filter(function (l) { return l.ratePct !== null && l.ratePct >= HIGH_RATE_PCT; }).forEach(function (l) {
      out.push({ key: 'debt-rate:' + l.id, kind: 'debt', title: 'A higher-rate loan to look at: ' + l.title,
        noticed: 'This loan has a yearly rate of ' + l.ratePct + '%, with ' + fmt(l.outstanding) + ' still owed.',
        why: 'Money paid towards a higher-rate loan saves more interest than money put towards a lower-rate one.',
        action: 'Compare a repayment scenario in Debt guidance. Never borrow more to repay.', low: null, high: null,
        method: 'Loans at or above ' + HIGH_RATE_PCT + '% a year, from the declaration. The rate is what you entered.', frequency: 'once', confidence: 'high', category: 'Loans' });
    });

    // Emergency fund gap.
    var ess = Y.guideEssentialMonthly(), em = Y.guidanceData().emergency, ov = em.essentialOverride;
    var emg = Y.guideEmergency({ essentialMonthly: ov !== null ? ov : ess.value, targetMonths: em.targetMonths, saved: Y.guideEmergencySaved(), monthsToTarget: em.monthsToTarget });
    if (canSave && emg.ready && emg.remaining > 0) {
      out.push({ key: 'emergency-gap', kind: 'saving', title: 'Build your emergency reserve',
        noticed: 'Your emergency goal holds ' + fmt(emg.saved) + ' of the ' + fmt(emg.target) + ' suggested (' + emg.targetMonths + ' months of essentials).',
        why: 'A reserve lets an unexpected cost be paid without borrowing.',
        action: 'Set aside about ' + fmt(emg.suggested) + ' a month towards the emergency goal, if it fits.',
        low: Math.min(emg.suggested, Math.max(0, h.surplus)), high: emg.suggested,
        method: 'Remaining ' + fmt(emg.remaining) + ' ÷ ' + Y.guidanceData().emergency.monthsToTarget + ' months. Assumptions can be changed in Emergency reserve.',
        frequency: 'monthly', confidence: ess.months >= 3 ? 'high' : 'low', category: 'Emergency fund',
        goalFor: 'emergency', suggestedHabit: { title: 'Emergency reserve', amount: emg.suggested, frequency: 'monthly' } });
    }

    // Starter habit: only when income clearly exceeds spending and commitments.
    if (canSave && Y.guidanceData().habits.length === 0) {
      out.push({ key: 'starter-habit', kind: 'saving', title: 'Start with ₹1 a day',
        noticed: 'Income is more than spending and commitments in ' + monthName + ', so there may be room for a small habit.',
        why: 'A small amount every day builds the habit before the amount grows.',
        action: 'Start with ' + Y.moneyIn(u, cur) + ' a day. Change the amount or frequency whenever you like.',
        low: Y.habitAverageMonthly(u, 'daily'), high: Y.habitAverageMonthly(u, 'daily'),
        method: 'Average over a year of calendar days: ₹1 × 365 ÷ 12.', frequency: 'daily', confidence: 'high', category: 'Savings',
        suggestedHabit: { title: 'Daily saving', amount: u, frequency: 'daily' } });
    }
    return out;
  };
  function ESSENTIAL_OR_DISC(root) { return ESSENTIAL_GROUPS.indexOf(root) >= 0 || DISCRETIONARY_GROUPS.indexOf(root) >= 0; }

  // Status and seen date kept per recommendation. Status never changes the figures; it only changes what is shown.
  Y.guideVisible = function (recs) {
    var st = Y.guidanceData(), today = Y.isoToday(), added = false;
    var out = recs.map(function (r) {
      var s = st.recStatus[r.key] || { status: 'new' };
      if (!st.recSeen[r.key]) { st.recSeen[r.key] = today; added = true; }
      return Object.assign({}, r, { status: s.status === 'snoozed' && s.until && s.until <= today ? 'new' : s.status, until: s.until || null, generatedOn: st.recSeen[r.key] });
    }).filter(function (r) { return r.status !== 'dismissed' && r.status !== 'snoozed'; });
    if (added) Y.persist();
    return out;
  };
  Y.guideSetStatus = function (key, status, until) {
    var st = Y.guidanceData();
    st.recStatus[key] = { status: status, until: until || null, updatedAt: Y.isoToday() };
    Y.persist();
    return { ok: true };
  };

  /* ---------- the one daily insight: only from real data, never invented ---------- */
  Y.guideDailyInsight = function (h, recs) {
    var today = Y.isoToday(), st = Y.guidanceData();
    var dueHabit = st.habits.filter(function (x) { return x.status === 'active' && Y.countOccurrences(x.frequency, x.startDate, today, today) > 0 && !x.records.some(function (r) { return r.key === Y.habitPeriodKey(x, today); }); })[0];
    if (dueHabit) return { kind: 'habit', text: dueHabit.title + ': ' + Y.moneyIn(dueHabit.amount, Y.cur()) + ' is planned today. Record it whenever it suits you.' };
    var upcoming = Y.upcomingCommitments().filter(function (c) { return !c.paid && c.days >= 0 && c.days <= 3; })[0];
    if (upcoming) return { kind: 'commitment', text: upcoming.c.name + ' is due ' + (upcoming.days === 0 ? 'today' : 'in ' + upcoming.days + ' day' + (upcoming.days === 1 ? '' : 's')) + '.' };
    var goal = Y.state.data.goals.filter(function (g) { return g.status === 'active' && g.target; }).map(function (g) {
      return { g: g, pct: Math.floor(Y.goalProgress(g.id) * 100 / Y.goalTargetMaster(g)) };
    }).filter(function (x) { return x.pct >= 50 && x.pct < 100; })[0];
    if (goal) return { kind: 'milestone', text: goal.g.name + ' is ' + goal.pct + '% of the way there.' };
    var tea = recs.filter(function (r) { return r.key === 'outside-tea'; })[0];
    if (tea) return { kind: 'saving', text: 'A small idea: ' + tea.action };
    return null;
  };

  /* ---------- top-level snapshot used by the screens ---------- */
  Y.guideSnapshot = function () {
    var h = Y.guideHealth(Y.guideReportMonth());
    var recs = Y.guideRecommendations(h);
    return { health: h, recs: recs, visible: Y.guideVisible(recs), insight: Y.guideDailyInsight(h, recs) };
  };
})();
