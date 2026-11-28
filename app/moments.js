/* YUMNAN Moments rules (Phase 5): points, badges, recognition. Recognition layer only: it reads Money,
   Budgets and Savings records and never changes them. All point values, thresholds and levels are
   DEMONSTRATION rules, not financial policy. Points reward recording, reviewing and planning. They never
   reward spending more, and missed goals are never penalised. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  // Demonstration rules. Shown to users in Moments so the system is transparent.
  Y.POINT_RULES = [
    { id: 'income', label: 'Recording an income entry', points: 3, limit: 'Up to three entries a day count' },
    { id: 'expense', label: 'Recording an expense', points: 2, limit: 'Up to three entries a day count' },
    { id: 'consistency', label: 'Recording on four different days in a month', points: 10, limit: 'Once a month' },
    { id: 'review', label: 'Completing a budget review', points: 15, limit: 'Once a month per person' },
    { id: 'plan', label: 'Keeping a plan within its limit after a review', points: 10, limit: 'Once per plan a month' },
    { id: 'planning', label: 'Setting up a budget plan', points: 5, limit: 'Once per plan' },
    { id: 'contribution', label: 'Contributing to a savings goal', points: 5, limit: 'Each contribution, once' },
    { id: 'milestone', label: 'Reaching a savings milestone (25, 50 or 75%)', points: 10, limit: 'Once per milestone, shared by the household' },
    { id: 'goal', label: 'Completing a savings goal', points: 25, limit: 'Once per goal, shared by the household' }
  ];
  Y.ruleById = function (id) { return Y.POINT_RULES.filter(function (r) { return r.id === id; })[0] || { id: id, label: id, points: 0 }; };
  // Demonstration levels. Points needed to reach each level.
  Y.LEVELS = [[0, 'Beginning'], [60, 'Building habits'], [120, 'Steady and organised'], [200, 'Household confident'], [320, 'Trusted helper']];
  Y.levelFor = function (total) {
    var lv = Y.LEVELS[0], next = null;
    Y.LEVELS.forEach(function (l, i) { if (total >= l[0]) { lv = l; next = Y.LEVELS[i + 1] || null; } });
    return { name: lv[1], at: lv[0], next: next };
  };

  var BIOS = { m1: 'Keeping the Maple Court books calm and kind.', m2: 'Planning the holiday, one small step at a time.', m3: 'Learning as I go. Receipts are my new hobby.', m4: 'Here to cheer everyone on from the sidelines.' };
  var SEED_RECOG = [
    { id: 'r1', from: 'm1', to: 'm2', kind: 'budget', message: 'Thank you for reviewing the budgets with me this month.', date: '2026-11-20' },
    { id: 'r2', from: 'm3', to: 'household', kind: 'organisation', message: 'Thanks for keeping the receipts sorted for everyone.', date: '2026-11-14' },
    { id: 'r3', from: 'm2', to: 'm3', kind: 'consistency', message: 'Your daily entries make our month so much clearer.', date: '2026-11-09' }
  ];
  Y.RECOG_KINDS = [
    { id: 'consistency', label: 'Consistent record keeping', glyph: '✦' },
    { id: 'savings', label: 'Supporting a savings goal', glyph: '◎' },
    { id: 'budget', label: 'Completing a budget review', glyph: '◔' },
    { id: 'organisation', label: 'Helping keep things organised', glyph: '⌂' },
    { id: 'milestone', label: 'Reaching a shared milestone', glyph: '★' }
  ];

  /* ---------- demo data upgrades ---------- */
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) {
    d = prevMigrate(d);
    d.members.forEach(function (m) {
      m.perms = Object.assign({}, Y.ROLE_DEFAULTS[m.role] || {}, m.perms || {});
      if (m.bio === undefined) m.bio = BIOS[m.id] || '';
      if (!m.avatar) m.avatar = 'av-olive';
    });
    if (!d.pointAwards) d.pointAwards = [];
    if (!d.badgeUnlocks) d.badgeUnlocks = {};
    if (!d.reviews) d.reviews = [];
    if (!d.recognitions) d.recognitions = d.members.some(function (x) { return x.id === 'm2'; }) ? SEED_RECOG.map(function (r) { return Object.assign({}, r); }) : [];
    if (d.syncedOnce === undefined) d.syncedOnce = false;
    d.transfers.forEach(function (x) { if (!x.by) x.by = d.members[0].id; });
    d.budgets.forEach(function (b) {
      if (b.createdBy === undefined) b.createdBy = null;
      if (b.id === 'bud-transport' && !b.memberId) b.memberId = 'm3';
    });
    var c = d.circle;
    if (!c.outgoing) c.outgoing = [];
    if (!c.muted) c.muted = [];
    c.privacy = Object.assign({ householdCirclePosting: true, reportsHoldPosts: true, achievements: true, requests: true, discoverable: false, circleAchievements: true, membersSeeActivity: true }, c.privacy || {});
    c.posts.forEach(function (p) {
      if (!p.kind) p.kind = 'text';
      if (!p.comments) p.comments = [];
      if (p.commentsOff === undefined) p.commentsOff = false;
      if (!p.visibility) p.visibility = 'Connections';
      if (!p.audience) p.audience = [];
      if (!p.createdAt) p.createdAt = '2026-11-27';
    });
    var have = {};
    c.posts.forEach(function (p) { have[p.id] = true; });
    var seedPosts = [
      { id: 'p5', authorId: 'c2', kind: 'milestone', text: 'Our emergency fund just passed a quarter of the way. Small steps add up.', when: '3 days ago', createdAt: '2026-11-25', visibility: 'Connections', reactions: { love: 4, well: 2, inspired: 1 }, mine: {}, comments: [{ by: 'Maya Iyer', text: 'That is wonderful to see.' }], reported: false },
      { id: 'p6', authorId: 'c3', kind: 'tip', text: 'Batch your grocery list on Sundays. It saves decisions all week long.', when: '4 days ago', createdAt: '2026-11-24', visibility: 'Connections', reactions: { love: 3, well: 5, inspired: 2 }, mine: {}, comments: [], reported: false },
      { id: 'p7', authorId: 'c1', kind: 'question', text: 'How do you split school costs between two accounts without it getting messy?', when: '5 days ago', createdAt: '2026-11-23', visibility: 'Connections', reactions: { love: 1, well: 0, inspired: 2 }, mine: {}, comments: [{ by: 'Lena Berg', text: 'A shared category and a monthly review works for us.' }], reported: false },
      { id: 'p8', authorId: 'c2', kind: 'reflection', text: 'Looking back, the month we stopped guessing was the month things got calmer.', when: '1 week ago', createdAt: '2026-11-21', visibility: 'Connections', reactions: { love: 6, well: 1, inspired: 4 }, mine: {}, comments: [], reported: false }
    ];
    seedPosts.forEach(function (p) { if (!have[p.id]) c.posts.push(p); });
    return d;
  };

  /* ---------- permissions for recognition and Circle ---------- */
  Y.canRecognise = function () { return Y.can('recognise'); };
  Y.canPostCircle = function () {
    if (!Y.can('post_circle')) return false;
    if (Y.isOwner()) return true;
    return !!Y.state.data.circle.privacy.householdCirclePosting;
  };

  /* ---------- points ledger: derived from qualifying records, stored once, never removed ---------- */
  function dayCount(list, key) { var m = {}; list.forEach(function (x) { m[key(x)] = (m[key(x)] || 0) + 1; }); return m; }

  Y.syncMoments = function () {
    var d = Y.state.data, keys = {}, today = Y.isoToday();
    d.pointAwards.forEach(function (a) { keys[a.key] = true; });
    function award(key, memberId, rule, date, label) {
      if (keys[key]) return;
      keys[key] = true;
      d.pointAwards.push({ key: key, memberId: memberId, rule: rule, points: Y.ruleById(rule).points, date: date, label: label });
    }
    // Recording: own income and expense entries, up to three a day, and identical duplicates are not rewarded twice.
    var seen = {}, perDay = {};
    d.transactions.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (t) {
      if (t.kind !== 'income' && t.kind !== 'expense') return;
      var sig = [t.date, t.accountId, t.amount, t.categoryId, t.description || t.note].join('|');
      if (seen[sig]) return;
      seen[sig] = true;
      var dk = t.memberId + '|' + t.date;
      perDay[dk] = (perDay[dk] || 0) + 1;
      if (perDay[dk] > 3) return;
      var rule = t.kind === 'income' ? 'income' : 'expense';
      award('tx-' + t.id, t.memberId, rule, t.date, t.kind === 'income' ? 'Recorded an income entry' : 'Recorded an expense in ' + Y.categoryName(t.categoryId));
    });
    // Consistency: four different recording days in one month.
    var days = {};
    d.transactions.forEach(function (t) { if (t.kind === 'income' || t.kind === 'expense') days[t.memberId + '|' + t.date] = t.date; });
    var monthDays = {};
    Object.keys(days).forEach(function (k) { var p = k.split('|'), mk = p[0] + '|' + days[k].slice(0, 7); monthDays[mk] = (monthDays[mk] || 0) + 1; });
    Object.keys(monthDays).forEach(function (mk) {
      if (monthDays[mk] < 4) return;
      var p = mk.split('|');
      award('consistency-' + mk, p[0], 'consistency', p[1] + '-01', 'Recorded entries on four different days in ' + Y.monthName(p[1]));
    });
    // Budget reviews and plans kept within their limit.
    d.reviews.forEach(function (r) {
      award('review-' + r.id, r.memberId, 'review', r.date, 'Completed a budget review');
      if (r.month !== Y.monthPrefix()) return;
      d.budgets.forEach(function (b) {
        if (b.status !== 'active') return;
        var spent = Y.categorySpent(b.categoryId, null, b.memberId || null);
        if (spent <= b.amount) award('plan-' + b.id + '-' + r.month, r.memberId, 'plan', r.date, 'Kept ' + Y.categoryName(b.categoryId) + ' within its plan after a review');
      });
    });
    d.budgets.forEach(function (b) { if (b.createdBy) award('planning-' + b.id, b.createdBy, 'planning', b.createdAt, 'Set up a plan for ' + Y.categoryName(b.categoryId)); });
    // Savings contributions and milestones (milestones and completed goals belong to the household).
    d.transfers.forEach(function (x) {
      if (x.to.type !== 'goal') return;
      var g = Y.find(d.goals, x.to.id);
      award('contrib-' + x.id, x.by || Y.state.data.members[0].id, 'contribution', x.date, 'Contributed to ' + (g ? g.name : 'a savings goal'));
    });
    d.goals.forEach(function (g) {
      if (!g.target) return;
      var run = 0, cross = [25, 50, 75];
      d.transfers.filter(function (x) { return x.to.type === 'goal' && x.to.id === g.id; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (x) {
        var v = x.recvCur === g.currency ? x.recvAmount : Y.convert(x.recvAmount, x.recvCur, g.currency, x.date);
        if (v) run += v;
        cross.forEach(function (pct, i) {
          if (run * 100 / g.target >= pct) { award('milestone-' + g.id + '-' + pct, 'household', 'milestone', x.date, 'Reached ' + pct + '% of ' + g.name); cross[i] = 1000; }
        });
      });
      if (g.status === 'completed') award('goal-' + g.id, 'household', 'goal', g.completedAt || today, 'Completed ' + g.name);
    });

    // A reversed entry no longer counts: its point is withdrawn, and the award stays on record, marked as revoked.
    var reversedKeys = {};
    d.transactions.forEach(function (t) { if (t.reversedBy) reversedKeys['tx-' + t.id] = true; });
    d.pointAwards.forEach(function (a) { if (reversedKeys[a.key] && !a.revoked) a.revoked = today; });

    // Badge unlocks, recorded once per person. The first sync of a demo is quiet; later unlocks are celebrated.
    var fresh = [];
    d.members.forEach(function (m) {
      Y.achievements(m.id).forEach(function (a) {
        if (a.cur < a.target) return;
        var u = d.badgeUnlocks[m.id] || (d.badgeUnlocks[m.id] = {});
        if (u[a.id]) return;
        u[a.id] = today;
        if (d.syncedOnce && m.id === Y.me().id) fresh.push(a);
      });
    });
    d.syncedOnce = true;
    if (fresh.length) Y.state.newUnlocks = fresh.concat(Y.state.newUnlocks || []);
  };

  Y.pointsFor = function (mid) {
    return Y.state.data.pointAwards.filter(function (a) { return a.memberId === mid && !a.revoked; }).reduce(function (s, a) { return s + a.points; }, 0);
  };
  Y.pointsInfo = function (mid) {
    mid = mid || Y.me().id;
    var total = Y.pointsFor(mid), lv = Y.levelFor(total);
    var awards = Y.state.data.pointAwards.filter(function (a) { return a.memberId === mid; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var household = Y.state.data.pointAwards.filter(function (a) { return a.memberId === 'household'; }).length;
    return { total: total, level: lv.name, next: lv.next, nextAt: lv.next ? lv.next[0] : null, toNext: lv.next ? lv.next[0] - total : 0, floor: lv.at, awards: awards, household: household };
  };

  /* ---------- badges ---------- */
  Y.BADGE_CATEGORIES = [['consistency', 'Consistency'], ['budget', 'Budget management'], ['savings', 'Savings'], ['household', 'Household'], ['milestones', 'Milestones']];
  // Counts for one person. Household-wide achievements count for everyone.
  Y.achievements = function (mid) {
    mid = mid || Y.me().id;
    var d = Y.state.data;
    var own = d.transactions.filter(function (t) { return t.memberId === mid && (t.kind === 'income' || t.kind === 'expense') && !t.reversedBy; });
    var ownExpenses = own.filter(function (t) { return t.kind === 'expense'; }).length;
    var ownDays = {}; own.forEach(function (t) { ownDays[t.date] = 1; });
    var contribs = d.transfers.filter(function (x) { return x.to.type === 'goal' && (x.by || Y.state.data.members[0].id) === mid; });
    var contributors = {}; d.transfers.forEach(function (x) { if (x.to.type === 'goal') contributors[x.by || Y.state.data.members[0].id] = 1; });
    var monthsMine = {}; d.reviews.forEach(function (r) { if (r.memberId === mid) monthsMine[r.month] = 1; });
    var awards = d.pointAwards;
    var consistencyMonths = awards.filter(function (a) { return a.memberId === mid && a.rule === 'consistency'; }).length;
    var plansKept = awards.filter(function (a) { return a.rule === 'plan'; }).length;
    var milestones = awards.filter(function (a) { return a.rule === 'milestone'; }).length;
    var recog = d.recognitions.filter(function (r) { return r.from === mid || r.to === mid; }).length;
    var recogGiven = d.recognitions.filter(function (r) { return r.from === mid; }).length;
    var teamMonth = {}; var cp = Y.monthPrefix();
    d.transactions.forEach(function (t) { if (t.date.slice(0, 7) === cp && (t.kind === 'income' || t.kind === 'expense')) teamMonth[t.memberId] = 1; });
    var activeBudgets = d.budgets.filter(function (b) { return b.status === 'active'; }).length;
    var assigned = d.budgets.filter(function (b) { return b.memberId && b.status === 'active'; }).length;
    var goalsDone = d.goals.filter(function (g) { return g.status === 'completed'; }).length;
    var monthsTracked = d.history.length + 1;
    function row(id, cat, name, desc, criteria, cur, target, unit) { return { id: id, cat: cat, name: name, desc: desc, criteria: criteria, cur: cur, target: target, unit: unit || '' }; }
    return [
      row('first-step', 'consistency', 'First Entry', 'Your first recorded expense.', 'Record one expense.', Math.min(1, ownExpenses), 1),
      row('getting-started', 'consistency', 'First Steps', 'A few good days of records.', 'Record entries on five different days.', Object.keys(ownDays).length, 5, 'days'),
      row('steady-hands', 'consistency', 'Steady Hands', 'Steady, unhurried record keeping.', 'Record entries on ten different days.', Object.keys(ownDays).length, 10, 'days'),
      row('consistency-champion', 'consistency', 'Consistency Champion', 'Consistency that lasts across months.', 'Keep consistent records in three different months.', consistencyMonths, 3, 'months'),
      row('budget-planner', 'budget', 'Budget Planner', 'Your first plan, set with care.', 'Have at least one active budget plan.', Math.min(1, activeBudgets), 1),
      row('mindful-spending', 'budget', 'Mindful Spending', 'Keeping a plan within its limit after reviewing it.', 'Keep a plan within its limit after a review.', Math.min(1, plansKept), 1),
      row('budget-balance', 'budget', 'Budget Balance', 'Taking time to look at the plans together.', 'Complete a budget review.', Math.min(1, Object.keys(monthsMine).length), 1),
      row('planning-ahead', 'budget', 'Planning Ahead', 'Several plans running at once.', 'Keep three active plans at the same time.', Math.min(3, activeBudgets), 3, 'plans'),
      row('first-contribution', 'savings', 'First Contribution', 'Setting money aside for something that matters.', 'Contribute to a savings goal.', Math.min(1, contribs.length), 1),
      row('savings-starter', 'savings', 'Savings Starter', 'A habit of saving, one step at a time.', 'Make three contributions to savings goals.', contribs.length, 3, 'contributions'),
      row('growing-together', 'savings', 'Growing Together', 'Savings supported by more than one person.', 'Have contributions from two household members.', Math.min(2, Object.keys(contributors).length), 2, 'people'),
      row('goal-achieved', 'savings', 'Goal Achieved', 'A savings goal reached in full.', 'Reach a savings goal in full.', Math.min(1, goalsDone), 1),
      row('household-helper', 'household', 'Household Helper', 'Thanking someone for their effort.', 'Send an appreciation to a household member.', Math.min(1, recogGiven), 1),
      row('shared-responsibility', 'household', 'Shared Responsibility', 'A plan that someone else looks after.', 'Have a budget assigned to a household member.', Math.min(1, assigned), 1),
      row('team-effort', 'household', 'Team Effort', 'Several people keeping records this month.', 'Two household members record entries in the same month.', Math.min(2, Object.keys(teamMonth).length), 2, 'people'),
      row('household-champion', 'household', 'Household Champion', 'Recognition given and received.', 'Give or receive three recognitions.', recog, 3, 'recognitions'),
      row('first-month', 'milestones', 'First Month', 'A full month of records.', 'Complete your first full month of tracking.', Math.min(1, d.history.length), 1),
      row('hundred-entries', 'milestones', '100 Entries', 'One hundred entries recorded with care.', 'Record one hundred entries.', own.length, 100, 'entries'),
      row('financial-milestone', 'milestones', 'Financial Milestone', 'The household reached a savings milestone.', 'Reach a 25% milestone on a savings goal.', Math.min(1, milestones), 1),
      row('long-term-commitment', 'milestones', 'Long-Term Commitment', 'Staying with it over time.', 'Keep records going for six months.', monthsTracked, 6, 'months')
    ];
  };
  Y.badgeById = function (id) { return Y.achievements().filter(function (a) { return a.id === id; })[0] || null; };
  Y.unlockDate = function (mid, id) { var u = Y.state.data.badgeUnlocks[mid]; return u ? u[id] : null; };

  /* ---------- recognition and household milestones (no financial amounts) ---------- */
  Y.recognitionsFor = function (mid) {
    return Y.state.data.recognitions.filter(function (r) { return r.to === mid || r.to === 'household' || r.from === mid; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  };
  Y.householdMilestones = function () {
    var d = Y.state.data, out = [];
    d.goals.forEach(function (g) {
      if (g.status === 'completed') out.push({ when: g.completedAt || Y.isoToday(), text: g.name + ' was reached. Well done, everyone.', tone: 'ok' });
      else if (g.target && Y.goalProgress(g.id) * 100 / Y.goalTargetMaster(g) >= 25) out.push({ when: g.createdAt, text: g.name + ' is at least a quarter of the way there.', tone: '' });
    });
    d.pointAwards.filter(function (a) { return a.memberId === 'household' && a.rule === 'milestone'; }).forEach(function (a) { out.push({ when: a.date, text: a.label + '.', tone: '' }); });
    var reviewers = {}; d.reviews.forEach(function (r) { reviewers[r.memberId] = 1; });
    if (Object.keys(reviewers).length >= 2) out.push({ when: Y.isoToday(), text: 'Budgets have been reviewed by more than one person this year.', tone: '' });
    return out.sort(function (a, b) { return a.when < b.when ? 1 : -1; });
  };

  /* ---------- Circle eligibility for Moments shares ---------- */
  Y.shareableBadges = function () {
    return Y.achievements().filter(function (a) { return a.cur >= a.target; });
  };
})();
