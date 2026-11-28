/* YUMNAN finance rules (Phase 4). One shared model for the dashboard, Money, Budgets and Savings.
   Rules:
   - Transfers between accounts are never income or expense. Goal contributions are transfers too.
   - Refunds reduce expenses for the period they fall in. They are not income.
   - Adjustments correct balances. They are shown separately and never counted as income or expense.
   - Every amount keeps its original currency. Totals convert at each transaction's own reference rate.
   - Goals hold their own currency. Progress is shown in that currency and converted for household totals.
   Demonstration data only. Changes are saved on this device, never to an account. */
(function () {
  'use strict';
  var Y = window.YUMNAN;
  var STORE = 'yumnan.demo.v1';

  Y.ACCOUNT_TYPES = ['Bank', 'Savings', 'Cash', 'Mobile money', 'Wallet', 'Other'];
  Y.PAYMENT_METHODS = ['Bank transfer', 'Cash', 'Card', 'Mobile money', 'Other'];
  Y.GOAL_ICONS = [['general', '◎', 'General'], ['emergency', '✚', 'Emergency'], ['holiday', '✈', 'Holiday'], ['home', '⌂', 'Home'], ['education', '✎', 'Education'], ['vehicle', '➜', 'Vehicle'], ['personal', '★', 'Personal']];
  Y.goalIcon = function (key) { var g = Y.GOAL_ICONS.filter(function (x) { return x[0] === key; })[0]; return g ? g[1] : '◎'; };

  function payFor(accountId) {
    if (accountId === 'acc-cash' || accountId === 'acc-ke-wallet') return 'Cash';
    if (accountId === 'acc-usd' || accountId === 'acc-ke-bank') return 'Bank transfer';
    return 'Bank transfer';
  }
  function monthRange(prefix) {
    var last = new Date(Date.UTC(+prefix.slice(0, 4), +prefix.slice(5, 7), 0)).getUTCDate();
    return { from: prefix + '-01', to: prefix + '-' + Y.pad(last), label: Y.monthName(prefix) };
  }
  Y.monthRange = monthRange;
  function dueIn(prefix, day) {
    var last = new Date(Date.UTC(+prefix.slice(0, 4), +prefix.slice(5, 7), 0)).getUTCDate();
    return prefix + '-' + Y.pad(Math.min(day, last));
  }

  /* ---------- demo data upgrades (applied to every seed so the shared model is complete) ---------- */
  Y.migrate = function (d) {
    var cur = d.household.currency, cp = Y.monthPrefix();
    d.accounts.forEach(function (a) {
      if (!a.status) a.status = 'active';
      if (a.notes === undefined) a.notes = '';
      if (a.owner === undefined) a.owner = ({ 'acc-usd': 'm2', 'acc-ke-wallet': 'm3', 'acc-cash': 'm3', 'acc-ke-bank': 'm2' })[a.id] || 'household';
      if (a.id === 'acc-ke-wallet') { a.type = 'Mobile money'; a.name = 'Mobile money (Kenya)'; }
    });
    d.transactions.forEach(function (t) {
      if (!t.kind) t.kind = t.direction === 'in' ? 'income' : 'expense';
      if (!t.time) t.time = '12:00';
      if (!t.payment) t.payment = payFor(t.accountId);
      if (t.description === undefined) t.description = t.note || '';
      if (t.attachment === undefined) t.attachment = false;
    });
    d.budgets.forEach(function (b) {
      if (!b.status) b.status = 'active';
      if (b.recurring === undefined) b.recurring = true;
      if (b.memberId === undefined) b.memberId = null;
      if (!b.createdAt) b.createdAt = '2026-01-14';
    });
    d.goals.forEach(function (g) {
      if (!g.currency) g.currency = cur;
      if (g.description === undefined) g.description = '';
      if (!g.icon) g.icon = 'general';
      if (g.targetDate === undefined) g.targetDate = null;
      if (!g.createdAt) g.createdAt = '2026-01-14';
    });
    var holiday = Y.find(d.goals, 'goal-holiday');
    if (holiday) { holiday.name = 'Family Holiday'; holiday.icon = 'holiday'; holiday.description = 'Two weeks together next year.'; holiday.targetDate = '2027-06-30'; }
    var repairs = Y.find(d.goals, 'goal-repairs');
    if (repairs) { repairs.name = 'New Home'; repairs.icon = 'home'; repairs.description = 'Deposit and first repairs for the new flat.'; repairs.targetDate = '2028-03-31'; }
    if (!Y.find(d.goals, 'goal-emergency') && Y.find(d.accounts, 'acc-current')) {
      d.goals.push({ id: 'goal-emergency', name: 'Emergency Fund', description: 'Six months of everyday costs, kept safe and easy to reach.', icon: 'emergency', target: 30000000, currency: cur, status: 'active', targetDate: null, createdAt: '2026-02-03' });
      d.goals.push({ id: 'goal-education', name: 'Education', description: 'Next term’s fees and books, set aside early.', icon: 'education', target: 60000000, currency: cur, status: 'active', targetDate: '2027-01-15', createdAt: '2026-03-21' });
      d.goals.push({ id: 'goal-vehicle', name: 'Vehicle', description: 'A reliable car when the time is right. Paused while repairs come first.', icon: 'vehicle', target: 80000000, currency: cur, status: 'paused', targetDate: null, createdAt: '2026-05-10' });
      d.goals.push({ id: 'goal-personal', name: 'Personal goal', description: 'A new bicycle for weekend rides.', icon: 'personal', target: 4000000, currency: cur, status: 'completed', targetDate: null, completedAt: Y.shiftMonth(cp, 1) + '-18', createdAt: '2026-04-02' });
      var mk = function (id, goal, amt, date) {
        d.transfers.push({ id: id, date: date, from: { type: 'account', id: 'acc-current' }, to: { type: 'goal', id: goal }, sentCur: cur, sentAmount: amt, recvCur: cur, recvAmount: amt, fee: 0, rate: 1, src: 'same', note: 'Set aside' });
      };
      mk('x6', 'goal-emergency', 3000000, Y.shiftMonth(cp, 2) + '-14');
      mk('x7', 'goal-emergency', 2000000, Y.dayIn(cp, 9));
      mk('x8', 'goal-education', 4000000, Y.shiftMonth(cp, 3) + '-21');
      mk('x9', 'goal-vehicle', 2000000, Y.shiftMonth(cp, 2) + '-03');
      mk('x10', 'goal-personal', 4000000, Y.shiftMonth(cp, 1) + '-12');
    }
    if (!d.commitments) {
      d.commitments = !Y.find(d.accounts, 'acc-current') ? [] : [
        { id: 'c1', name: 'Electricity', amount: 184000, currency: cur, accountId: 'acc-current', categoryId: 'cat-bills', day: 8, status: 'active', paidMonth: null, memberId: 'm1' },
        { id: 'c2', name: 'School term fees', amount: 1500000, currency: cur, accountId: 'acc-current', categoryId: 'cat-school', day: 12, status: 'active', paidMonth: null, memberId: 'm1' },
        { id: 'c3', name: 'School transport (Kenya)', amount: 1200000, currency: 'KES', accountId: 'acc-ke-bank', categoryId: 'cat-transport', day: 18, status: 'active', paidMonth: null, memberId: 'm2' },
        { id: 'c4', name: 'Home insurance (USD)', amount: 9500, currency: 'USD', accountId: 'acc-usd', categoryId: 'cat-household', day: 22, status: 'active', paidMonth: null, memberId: 'm2' }
      ];
    }
    if (!d.dash) d.dash = null;
    return d;
  };
  var baseSeed = Y.seedDemo;
  Y.seedDemo = function () { return Y.migrate(baseSeed()); };

  /* ---------- persistence on this device (per-viewer convenience, never an account) ---------- */
  Y.persist = function () {
    if (!Y.state.demo || !Y.state.data) return;
    try { localStorage.setItem(STORE, JSON.stringify({ v: 1, data: Y.state.data, viewAs: Y.state.viewAs })); } catch (e) { /* storage unavailable: the demo still works */ }
  };
  Y.restore = function () {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o && o.v === 1 && o.data && o.data.household && o.data.transactions) return { data: Y.migrate(o.data), viewAs: o.viewAs || 'm1' };
    } catch (e) { /* unreadable: start fresh */ }
    return null;
  };
  Y.resetDemo = function () { try { localStorage.removeItem(STORE); } catch (e) { /* nothing stored */ } };

  /* ---------- periods ---------- */
  Y.dash = function () {
    if (!Y.state.dash) Y.state.dash = { mode: 'month', offset: 0, from: null, to: null };
    return Y.state.dash;
  };
  Y.periodRange = function () {
    var p = Y.dash(), today = Y.isoToday();
    if (p.mode === 'today') return { from: today, to: today, label: 'Today' };
    if (p.mode === 'week') return { from: Y.addDays(today, -6), to: today, label: 'Last 7 days' };
    if (p.mode === 'custom' && p.from && p.to) return { from: p.from <= p.to ? p.from : p.to, to: p.from <= p.to ? p.to : p.from, label: Y.dateLabel(p.from <= p.to ? p.from : p.to) + ' – ' + Y.dateLabel(p.from <= p.to ? p.to : p.from) };
    var prefix = Y.shiftMonth(Y.monthPrefix(), p.offset);
    return monthRange(prefix);
  };
  Y.inRange = function (t, r) { return t.date >= r.from && t.date <= r.to; };

  /* ---------- flows: the single place income and expense are counted ---------- */
  Y.flows = function (list, r) {
    var inc = 0, gross = 0, refunds = 0, adj = 0, count = 0;
    list.forEach(function (t) {
      if (!Y.inRange(t, r)) return;
      count++;
      var v = Y.txMaster(t);
      if (t.kind === 'income') inc += v;
      else if (t.kind === 'expense') gross += v;
      else if (t.kind === 'refund') refunds += v;
      else if (t.kind === 'adjustment') adj += t.direction === 'in' ? v : -v;
    });
    return { income: inc, expense: gross - refunds, gross: gross, refunds: refunds, adjustments: adj, net: inc - (gross - refunds), count: count };
  };
  Y.monthTotals = function (list) {
    var f = Y.flows(list, monthRange(Y.monthPrefix()));
    return { income: f.income, expense: f.expense };
  };
  Y.categorySpent = function (categoryId, r, memberId) {
    r = r || monthRange(Y.monthPrefix());
    var s = 0;
    Y.state.data.transactions.forEach(function (t) {
      if (t.categoryId !== categoryId || !Y.inRange(t, r)) return;
      if (memberId && t.memberId !== memberId) return;
      if (t.kind === 'expense') s += Y.txMaster(t);
      else if (t.kind === 'refund') s -= Y.txMaster(t);
    });
    return Math.max(0, s);
  };
  Y.isActiveAccount = function (a) { return a.status !== 'archived'; };
  Y.activeAccounts = function () { return Y.state.data.accounts.filter(Y.isActiveAccount); };

  /* ---------- goals: own currency, converted for household totals ---------- */
  Y.goalProgressIn = function (id) {
    var g = Y.find(Y.state.data.goals, id), p = 0;
    if (!g) return 0;
    Y.state.data.transfers.forEach(function (x) {
      if (x.to.type === 'goal' && x.to.id === id) { var a = x.recvCur === g.currency ? x.recvAmount : Y.convert(x.recvAmount, x.recvCur, g.currency, x.date); if (a !== null) p += a; }
      if (x.from.type === 'goal' && x.from.id === id) { var b = x.sentCur === g.currency ? x.sentAmount : Y.convert(x.sentAmount, x.sentCur, g.currency, x.date); if (b !== null) p -= b; }
    });
    return p;
  };
  Y.goalProgress = function (id) {
    var g = Y.find(Y.state.data.goals, id);
    if (!g) return 0;
    var v = Y.convert(Y.goalProgressIn(id), g.currency, Y.cur(), Y.isoToday());
    return v === null ? 0 : v;
  };
  Y.goalTargetMaster = function (g) {
    if (!g.target) return 0;
    var v = Y.convert(g.target, g.currency, Y.cur(), Y.isoToday());
    return v === null ? 0 : v;
  };
  Y.savingsSummary = function () {
    var target = 0, saved = 0, active = 0, completed = 0;
    Y.state.data.goals.forEach(function (g) {
      if (g.status === 'archived') return;
      if (g.status === 'completed') completed++; else if (g.status === 'active') active++;
      if (g.target) { target += Y.goalTargetMaster(g); saved += Y.goalProgress(g.id); }
    });
    return { target: target, saved: saved, pct: target ? Math.min(100, Math.round(saved * 100 / target)) : 0, active: active, completed: completed };
  };
  // Pace from recent contributions: average of the last three months with money going in.
  Y.goalPace = function (g) {
    var cp = Y.monthPrefix(), total = 0, months = 0;
    for (var k = 0; k < 3; k++) {
      var r = monthRange(Y.shiftMonth(cp, k)), sum = 0;
      Y.state.data.transfers.forEach(function (x) {
        if (x.to.type === 'goal' && x.to.id === g.id && x.date >= r.from && x.date <= r.to) {
          var v = x.recvCur === g.currency ? x.recvAmount : Y.convert(x.recvAmount, x.recvCur, g.currency, x.date);
          if (v) sum += v;
        }
      });
      if (sum > 0) { total += sum; months++; }
    }
    return months ? Math.round(total / months) : 0;
  };

  /* ---------- budgets (active ones drive health; paused and archived are kept for reference) ---------- */
  Y.activeBudgets = function () { return Y.state.data.budgets.filter(function (b) { return b.status === 'active'; }); };
  Y.budgetSummary = function () {
    var budgeted = 0, spent = 0, available = 0;
    Y.activeBudgets().forEach(function (b) {
      var s = Y.categorySpent(b.categoryId, null, b.memberId || null);
      budgeted += b.amount; spent += s; available += Math.max(0, b.amount - s);
    });
    return { budgeted: budgeted, spent: spent, available: available, pct: budgeted ? Math.round(spent * 100 / budgeted) : 0 };
  };
  Y.budgetHealth = function (pct) {
    var note = Y.budgetWords(pct);
    if (pct > 100) return { key: 'over', label: 'Above plan this month', note: note };
    if (pct >= 80) return { key: 'near', label: 'Getting close', note: note };
    return { key: 'ok', label: 'On track', note: note };
  };

  /* ---------- commitments (bills and regular payments) ---------- */
  Y.nextDue = function (c) {
    var today = Y.isoToday(), cp = today.slice(0, 7);
    var due = dueIn(cp, c.day);
    var paidThisCycle = c.paidMonth === cp;
    if (due < today || paidThisCycle) due = dueIn(Y.shiftMonth(cp, -1), c.day);
    var days = Math.round((new Date(due + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000);
    return { date: due, days: days, paid: c.paidMonth === due.slice(0, 7) && due.slice(0, 7) === cp };
  };
  Y.upcomingCommitments = function () {
    return Y.state.data.commitments.filter(function (c) { return c.status === 'active'; }).map(function (c) {
      var n = Y.nextDue(c);
      return { c: c, due: n.date, days: n.days, paid: n.paid, master: Y.convert(c.amount, c.currency, Y.cur(), n.date) || 0 };
    }).sort(function (a, b) { return a.due < b.due ? -1 : 1; });
  };

  /* ---------- recent-activity helpers used by the dashboard ---------- */
  Y.addDays = function (iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  Y.kindLabel = { income: 'Income', expense: 'Expense', refund: 'Refund', adjustment: 'Adjustment', transfer: 'Transfer' };
})();
