/* YUMNAN Daily Hello (Phase 9): original content library, date-based selection and this device's choices.
   Frontend demonstration only. Nothing here is published by a server, scheduled, or delivered.
   Each item records scheduling metadata (status, language, scheduledFor) so a future backend can take over.
   Dates use the device's own calendar day. Financial tips stay general and educational. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.DAILY_CATEGORIES = [
    { key: 'morning', label: 'Morning Hello' },
    { key: 'thought', label: 'A Little Thought' },
    { key: 'money', label: 'Money Wisdom' },
    { key: 'budget', label: 'Budget Companion' },
    { key: 'savings', label: 'Savings Inspiration' },
    { key: 'moments', label: 'Family Moments' },
    { key: 'steps', label: 'Small Steps' }
  ];
  Y.DAILY_REACTIONS = [{ key: 'warm', label: 'Warmed my day' }, { key: 'helpful', label: 'Helpful' }, { key: 'needed', label: 'Needed this' }];
  Y.DAILY_PROMPTS = [
    'What is one thing you would like to make easier today?',
    'What is one small step towards something meaningful?',
    'What would make this week feel more organised?'
  ];

  /* Content library. Written for YUMNAN. Nothing is quoted from another author.
     status: 'published' | 'draft' | 'retired'. Only published items are ever featured. */
  function item(id, cat, headline, message, support, tip, cta) {
    return {
      id: id, cat: cat, lang: 'en', status: 'published', scheduledFor: null, visual: cat,
      headline: headline, message: message, support: support, tip: tip || null, cta: cta || null
    };
  }
  Y.DAILY_BASE = [
    item('dh-001', 'morning', 'A new day, a fresh beginning.', 'Not every good day starts with a plan. Some start with a window opened, a glass of water, and a little quiet before the house wakes.', 'There is no ideal morning to measure yourself against. Yours only needs to be yours.'),
    item('dh-002', 'morning', 'Take one breath before the day gets busy.', 'Before the messages, reminders and errands arrive, pause for a moment and notice what is already going well.', 'Calm is something you can practise in small doses, several times a day.'),
    item('dh-003', 'morning', 'Every home has its own rhythm.', 'Some households run like clockwork and others hum along in their own time. Let today unfold at the pace it needs.', 'Comparing your rhythm with someone else’s rarely helps. Your own is enough to work with.'),
    item('dh-004', 'morning', 'Start the day a little kinder.', 'A patient word at breakfast, a shared cup of tea, a quick thank-you. Small things like these set the tone of a home more than we tend to notice.', 'They cost nothing, and they often mean the most.'),
    item('dh-005', 'morning', 'A calmer day can begin with one question.', 'What would make today feel manageable? Answer that, and let the rest wait its turn.', 'You do not need to solve the whole week before breakfast.'),

    item('dh-006', 'thought', 'Patience is quieter than it looks.', 'Progress often happens in the gaps nobody photographs. A slow week is still a week that moved forward.', 'Patience is usually a practice rather than a personality trait, so it can be learnt.'),
    item('dh-007', 'thought', 'Hope doesn’t need a guarantee.', 'You can hope for a better month without knowing how it will turn out. Hope is a way of choosing where to look.', 'Let it be enough to keep going one day at a time.'),
    item('dh-008', 'thought', 'Consistency usually beats intensity.', 'Ten steady minutes, repeated, can change more than one heroic weekend. Ordinary habits are the ones that last.', 'Aim to be reliable rather than flawless.'),
    item('dh-009', 'thought', 'Gratitude can be specific.', 'Think of one ordinary thing that worked well today: a bus that arrived on time, a meal that tasted good, a message that came when you needed it.', 'Noticing small things trains attention towards what is already working.'),
    item('dh-010', 'thought', 'Resilience is mostly unglamorous.', 'It looks like returning to the task, asking for help, and trying again after a difficult day. Nobody needs to witness it for it to count.', 'Recovering from a setback is part of the process, not evidence against it.'),

    item('dh-011', 'money', 'Spending has a pattern. Noticing it is the first step.', 'Most of us spend in familiar patterns: the same shop, the same day, the same small purchase. Seeing the pattern gives you a choice about it.', 'Awareness comes before any change, and it does not need discipline.', 'Look back over the last two weeks and notice three things you bought without really deciding to.', { label: 'Open Money', href: '#/money', perms: ['dash_household'] }),
    item('dh-012', 'money', 'Planning ahead can be gentle.', 'A plan does not have to predict everything. Knowing roughly what the next month asks of you is often enough to make it feel lighter.', 'Planning makes room. It is not a promise you have to keep perfectly.', 'Note the one payment you already know is coming in the next thirty days.'),
    item('dh-013', 'money', 'Needs and wants can both be valid.', 'A need keeps daily life running. A want makes life feel good. Both matter, and it helps to know which one you are choosing.', 'Knowing the difference makes decisions clearer, not stricter.', 'Before a non-essential purchase, ask whether it is a need, a want, or something you had already planned.'),
    item('dh-014', 'money', 'Unexpected costs are part of ordinary life.', 'A car repair, a school form, a sudden visit to the doctor. Almost every household meets these at some point, and preparing for them is simply good sense.', 'You do not have to be ready for everything, only for the most likely surprises.', 'Think of the one surprise cost that would be hardest to absorb, and whether a small cushion could soften it.'),
    item('dh-015', 'money', 'Healthy money habits grow gradually.', 'Reviewing your accounts once a week, checking a receipt, or setting something aside on payday are small habits that build confidence over time.', 'The habit matters more than the amount when you are starting out.', 'Choose one habit to try this week, and keep it small enough to repeat.'),

    item('dh-016', 'budget', 'Review one category at a time.', 'A full review of every category can feel heavy. Choose one, look at what happened, and stop there.', 'Small, repeated reviews are usually more useful than one long reckoning.', 'Pick the category that surprised you most last month.', { label: 'Open Budgets', href: '#/budgets', perms: ['dash_household', 'manage_budgets'] }),
    item('dh-017', 'budget', 'Leave room for the unexpected.', 'A useful plan includes a little space for what you could not foresee. That space is part of the plan, not a failure of it.', 'Some months will not follow the figures exactly, and that is normal.'),
    item('dh-018', 'budget', 'A budget should reflect real life.', 'The plan that works is the one you can actually live with, not an idealised version of your month. Adjust it to fit how things really go.', 'Changing a plan when life changes is a sign that it is working.', 'Compare one plan with what really happened, and adjust the line that felt unrealistic.'),
    item('dh-019', 'budget', 'Small adjustments are often enough.', 'A modest change to one category often does more than a dramatic overhaul. Trim, shift or pause a single line and see how it feels.', 'You can always adjust again next month.'),
    item('dh-020', 'budget', 'Not every overspend needs a fix.', 'Sometimes a month runs over because life happened. Naming it calmly is more useful than trying to make the numbers disappear.', 'Notice what happened, then decide whether the plan needs to change.', 'Write one sentence about why a category went over, without judging yourself.'),

    item('dh-021', 'savings', 'Small regular contributions add up.', 'A modest amount set aside each month can build something meaningful, one payday at a time. Consistency does most of the work.', 'You do not need a large sum to begin. You need a rhythm.', null, { label: 'Open Savings', href: '#/savings', perms: ['dash_household', 'manage_goals'] }),
    item('dh-022', 'savings', 'An emergency cushion is a gift to your future self.', 'Having something set aside for the unexpected can make a difficult week feel less urgent. It buys time and calm.', 'Whatever size you start with is a real step.', 'Decide on a first target that feels reachable within a few months.'),
    item('dh-023', 'savings', 'Meaningful goals deserve patience.', 'The things that matter most, a trip, a fresh start, a home improvement, rarely arrive quickly. Their slowness is part of what makes them worth reaching.', 'Patience is an active choice to keep showing up.'),
    item('dh-024', 'savings', 'Progress doesn’t need to look like anyone else’s.', 'Someone else’s savings story is not a measure of yours. Your progress is real even when it looks different.', 'Measure yourself against where you started, not against anyone’s highlights.'),
    item('dh-025', 'savings', 'Keep the bigger picture close.', 'Naming the milestone you are saving towards turns a number into a direction. It becomes easier to decide what to say yes and no to.', 'Revisit the reason now and then, not only the balance.', 'Write the milestone in one sentence and keep it where you will see it.'),

    item('dh-026', 'moments', 'Shared responsibility lightens everyone’s load.', 'When tasks and decisions are shared openly, a home feels less like one person’s job. Every contribution matters, including the ones nobody notices.', 'Naming what someone does is a quiet way of saying thank you.', null, { label: 'Open Household', href: '#/household' }),
    item('dh-027', 'moments', 'Appreciation is worth saying out loud.', 'A simple “thanks for sorting that” can change the tone of an evening. People rarely hear appreciation too often.', 'Say it to someone you live with today, about something ordinary.'),
    item('dh-028', 'moments', 'Everyday contributions hold a home together.', 'Making the bed, collecting the post, remembering a birthday. These moments carry more of a household than the big occasions do.', 'Notice one of them today, yours or someone else’s.'),
    item('dh-029', 'moments', 'Support looks different in every home.', 'Sometimes it means taking over a task. Sometimes it means listening without fixing anything. Both are care, and both are worth offering.', 'Ask what would help, rather than guessing.'),
    item('dh-030', 'moments', 'Celebrate the small wins together.', 'A finished project, a good report, a week that went more smoothly than expected. Marking these together makes a home that is good to be in.', 'A small celebration is still a celebration.', 'Share one small win with someone you live with, in person or in Circle.'),

    item('dh-031', 'steps', 'Review one account today.', 'You do not need to go through everything at once. Open one account, notice what has changed, and close it again.', 'A few minutes of looking is often enough to feel in touch. Skip it if today is already full.', null, { label: 'Open Money', href: '#/money', perms: ['dash_household'] }),
    item('dh-032', 'steps', 'Record an entry you haven’t added yet.', 'If you remember a purchase from the last few days, add it while it is fresh. Missing one entry is ordinary, and catching it up is simply tidy.', 'Entries are never a test. They are a record of your week.', null, { label: 'Add an entry', href: '#/money/new?type=out', perms: ['add_expense'] }),
    item('dh-033', 'steps', 'Check the progress of one savings goal.', 'Take a look at a single goal and notice how far it has come. A quick look is enough to keep it alive in your mind.', 'Progress does not have to be dramatic to be real.', null, { label: 'Open Savings', href: '#/savings', perms: ['dash_household', 'manage_goals'] }),
    item('dh-034', 'steps', 'Talk through one upcoming expense.', 'Discussing an expense before it arrives can take the pressure off everyone. A short conversation is often all it needs.', 'Agree on what matters for now, and leave the rest for later.', 'Name one expense in the next month that the household should talk about.'),
    item('dh-035', 'steps', 'Review one recurring commitment.', 'Memberships, subscriptions and regular payments are easy to forget. Looking at one of them each season keeps them honest.', 'A commitment is a choice, and it is allowed to change.', null, { label: 'Open Budgets', href: '#/budgets', perms: ['dash_household', 'manage_budgets'] })
  ];

  /* ---------- editorial workflow: draft, pending review, approved, scheduled, published, archived ---------- */
  var EDIT_ALLOWED = { draft: ['pending'], pending: ['approved', 'draft'], approved: ['scheduled', 'published', 'draft'], scheduled: ['published', 'archived'], published: ['archived'], archived: ['published'] };
  Y.dailyEditCheck = function (c) {
    var errs = [];
    if (!c.headline || c.headline.trim().length < 4) errs.push('Give it a headline of at least four characters.');
    if (!c.message || c.message.trim().length < 20) errs.push('Write a main message of at least twenty characters.');
    if (!Y.DAILY_CATEGORIES.some(function (k) { return k.key === c.cat; })) errs.push('Choose a category.');
    var all = [c.headline, c.message, c.support, c.tip].filter(Boolean).join(' ');
    if (Y.FINANCIAL_PATTERN && Y.FINANCIAL_PATTERN.test(all)) errs.push('Keep amounts and account details out of Daily Hello.');
    return errs;
  };
  // Moves one entry to a new state. Returns { ok } or { error }. Nothing is published globally: the device rotation changes.
  Y.dailyEditTransition = function (id, to, opts) {
    opts = opts || {};
    var it = Y.dailyItem(id);
    if (!it) return { error: 'That entry isn’t in the library.' };
    var from = it.status;
    if ((EDIT_ALLOWED[from] || []).indexOf(to) < 0) return { error: 'An entry can’t move from ' + from + ' to ' + to + ' directly.' };
    var today = Y.isoToday(), next = { status: to, from: it.from || null, until: it.until === undefined ? null : it.until };
    if (to === 'pending') { var e = Y.dailyEditCheck(it); if (e.length) return { error: e[0] }; }
    if (to === 'scheduled') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.from || '') || opts.from < today) return { error: 'Choose a start day today or later.' };
      next.from = opts.from;
    }
    // Publishing starts today for a new entry, and keeps the original start for a returning one, so past days never change.
    if (to === 'published') { next.from = next.from && next.from <= today ? next.from : today; next.until = null; }
    if (to === 'archived') next.until = Y.addDays(today, -1);
    if (to === 'draft' || to === 'pending' || to === 'approved') { next.until = null; }
    if (it.from === undefined) next.from = today;
    if (Y.DAILY_BASE.indexOf(it) >= 0) {
      Y.editorialStore.overrides[id] = next;
    } else {
      Object.assign(it, { status: to, from: next.from, until: next.until });
      Y.editorialStore.candidates = Y.editorialStore.candidates.map(function (c) { return c.id === id ? Object.assign({}, c, { status: to, from: next.from, until: next.until }) : c; });
    }
    saveEditorial();
    Y.dailyRebuild();
    return { ok: true, status: to };
  };
  Y.dailyAddCandidate = function (input) {
    var c = { id: Y.uid('dh-c-'), cat: input.cat, lang: 'en', status: 'draft', headline: (input.headline || '').trim().slice(0, 90), message: (input.message || '').trim().slice(0, 300),
      support: (input.support || '').trim().slice(0, 200), tip: (input.tip || '').trim().slice(0, 200) || null, cta: null, from: null, until: null, scheduledFor: null, visual: input.cat, author: 'Editorial' };
    var e = Y.dailyEditCheck(c);
    if (e.length) return { error: e[0] };
    Y.editorialStore.candidates.push(c);
    saveEditorial();
    Y.dailyRebuild();
    return { ok: true, item: c };
  };
  // Demonstration editorial states: a draft, a pending review, an approved entry, and one scheduled for later in the year.
  Y.dailySeedEditorial = function () {
    if (Y.editorialStore.candidates.length) return;
    var seeds = [
      { id: 'dh-c-d1', cat: 'thought', status: 'draft', headline: 'Small kindnesses add up slowly.', message: 'A short note to someone, a thank-you said plainly, a door held open. None of it is grand, and all of it adds to a home people like to live in.', support: 'Nothing here needs to be planned.', tip: null },
      { id: 'dh-c-p1', cat: 'steps', status: 'pending', headline: 'Look at one day this week.', message: 'Pick a single day from the last week and see what it held. Notice one thing that went well and one thing that could be easier next time.', support: 'It is enough to look once.', tip: 'Choose the day that feels most ordinary.' },
      { id: 'dh-c-a1', cat: 'moments', status: 'approved', headline: 'Ask about someone’s good day.', message: 'Invite the people you live with to share one good thing from their day. Listen without rushing to advise or fix.', support: 'Being asked is its own small gift.', tip: null },
      { id: 'dh-c-s1', cat: 'morning', status: 'scheduled', from: '2026-12-14', headline: 'Winter mornings can be gentle.', message: 'Shorter days ask for slower starts. Give the morning a little more room than it needs, and let the first hour be your own.', support: 'The rhythm can change with the season.', tip: null }
    ].map(function (c) { return Object.assign({ lang: 'en', until: null, cta: null, author: 'Editorial', scheduledFor: null, visual: c.cat }, c, { from: c.from || null }); });
    Y.editorialStore.candidates = seeds;
    saveEditorial();
    Y.dailyRebuild();
  };

  /* ---------- preferences and this device’s choices (stored with the household demo) ---------- */
  function defaults() {
    return {
      prefs: {
        show: true, feed: true, language: 'en',
        categories: Y.DAILY_CATEGORIES.map(function (c) { return c.key; }),
        notify: { on: false, time: '08:00', quietFrom: '21:00', quietTo: '07:00' }
      },
      reactions: {}, saved: [], notes: {}
    };
  }
  var prev = Y.migrate;
  Y.migrate = function (d) {
    d = prev(d);
    var base = defaults();
    if (!d.daily) d.daily = base;
    var dl = d.daily;
    dl.prefs = Object.assign({}, base.prefs, dl.prefs || {});
    dl.prefs.notify = Object.assign({}, base.prefs.notify, dl.prefs.notify || {});
    if (!dl.prefs.categories || !dl.prefs.categories.length) dl.prefs.categories = base.prefs.categories;
    dl.reactions = dl.reactions || {};
    dl.saved = dl.saved || [];
    dl.notes = dl.notes || {};
    return d;
  };

  function daily() {
    var d = Y.state.data;
    if (!d) return defaults();
    if (!d.daily) d.daily = defaults();
    return d.daily;
  }
  Y.dailyPrefs = function () { return daily().prefs; };

  /* ---------- calendar days (device calendar, no server time) ---------- */
  function two(n) { return (n < 10 ? '0' : '') + n; }
  Y.dayKey = function (date) {
    var d = date || new Date();
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  };
  Y.dayNumber = function (key) {
    var p = key.split('-');
    return Math.round(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000);
  };
  Y.dayKeyAdd = function (key, delta) {
    var u = new Date((Y.dayNumber(key) + delta) * 86400000);
    return Y.dayKey(new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()));
  };
  Y.dayLabel = function (key) {
    var p = key.split('-');
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  };
  Y.dayShort = function (key) {
    var p = key.split('-');
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  };

  /* ---------- editorial state and the rotation ----------
     Each entry has a status and an active window. A day’s pool holds the published or scheduled entries that were
     active on that day, so adding, scheduling or archiving changes only the days it touches, never the past. */
  var SEED = 'yumnan-daily-v1', WINDOW = 20, ANCHOR = Y.dayNumber('2000-01-01');
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) {
    var x = hash(seed) || 1;
    return function () { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  }
  Y.DAILY_STATES = ['draft', 'pending', 'approved', 'scheduled', 'published', 'archived'];
  var EDIT_KEY = 'yumnan.editorial.v1';
  Y.DAILY_VERSION = 0;
  function loadEditorial() {
    try {
      var raw = localStorage.getItem(EDIT_KEY), o = raw ? JSON.parse(raw) : null;
      return { overrides: (o && o.overrides) || {}, candidates: (o && Array.isArray(o.candidates)) ? o.candidates : [] };
    } catch (e) { return { overrides: {}, candidates: [] }; }
  }
  Y.editorialStore = loadEditorial();
  function saveEditorial() {
    try { localStorage.setItem(EDIT_KEY, JSON.stringify(Y.editorialStore)); } catch (e) { /* storage unavailable: edits last for this visit */ }
  }
  var sequences = {};
  // Rebuilds the library from the base set, the candidates and the editorial overrides.
  Y.dailyRebuild = function () {
    Y.DAILY_BASE.forEach(function (it) {
      var o = Y.editorialStore.overrides[it.id];
      if (!it.from) it.from = '2000-01-01';
      if (it.until === undefined) it.until = null;
      if (o) { it.status = o.status; it.from = o.from || it.from; it.until = o.until === undefined ? it.until : o.until; }
    });
    Y.DAILY_CANDIDATES = Y.editorialStore.candidates.map(function (c) {
      return Object.assign({ from: null, until: null, lang: 'en', scheduledFor: null, visual: c.cat }, c);
    });
    Y.DAILY_LIBRARY = Y.DAILY_BASE.concat(Y.DAILY_CANDIDATES);
    Y.DAILY_VERSION++;
    sequences = {};
  };
  Y.dailyRebuild();
  Y.dailySeedEditorial();
  function activeOn(it, day) {
    return (it.status === 'published' || it.status === 'scheduled') && (it.from || '2000-01-01') <= day && (!it.until || day <= it.until);
  }
  Y.dailyActiveOn = function (day) { return Y.DAILY_LIBRARY.filter(function (it) { return activeOn(it, day); }); };

  Y.dailyItem = function (id) { return Y.find(Y.DAILY_LIBRARY, id); };
  function allowedCats() {
    var cats = daily().prefs.categories || [];
    return cats.length ? cats : Y.DAILY_CATEGORIES.map(function (c) { return c.key; });
  }
  function sequenceFor(cats, lang) {
    var tag = cats.slice().sort().join(',') + '|' + lang;
    if (!sequences[tag]) sequences[tag] = { cats: cats, lang: lang, list: [], draw: rng(SEED + ':' + tag) };
    return sequences[tag];
  }
  function dayFromIndex(i) {
    var u = new Date((ANCHOR + i) * 86400000);
    return Y.dayKey(new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()));
  }
  // One pick per day, from that day’s pool, avoiding recent repeats and the same category on consecutive days.
  function extendTo(s, index) {
    while (s.list.length <= index) {
      var day = dayFromIndex(s.list.length);
      var pool = Y.DAILY_LIBRARY.filter(function (it) { return it.lang === s.lang && s.cats.indexOf(it.cat) >= 0 && activeOn(it, day); });
      if (!pool.length) { s.list.push(null); continue; }
      var n = s.list.length;
      var recent = s.list.slice(Math.max(0, n - WINDOW)).filter(Boolean);
      var last = s.list.slice(-2).filter(Boolean).map(function (id) { var x = Y.dailyItem(id); return x ? x.cat : null; });
      var fresh = pool.filter(function (p) { return recent.indexOf(p.id) < 0; });
      var varied = fresh.filter(function (p) { return last.indexOf(p.cat) < 0; });
      var choices = varied.length ? varied : (fresh.length ? fresh : pool);
      s.list.push(choices[Math.floor(s.draw() * choices.length)].id);
    }
  }
  // The Daily Hello for a calendar day. Null when nothing is active that day: the screens show a gentle fallback.
  Y.dailyAt = function (key) {
    var lang = daily().prefs.language || 'en', s = sequenceFor(allowedCats(), lang);
    var index = Y.dayNumber(key) - ANCHOR;
    if (index < 0) return null;
    extendTo(s, index);
    var id = s.list[index];
    return id ? Y.dailyItem(id) : null;
  };
  Y.dailyCategory = function (key) {
    for (var i = 0; i < Y.DAILY_CATEGORIES.length; i++) if (Y.DAILY_CATEGORIES[i].key === key) return Y.DAILY_CATEGORIES[i];
    return Y.DAILY_CATEGORIES[0];
  };
  Y.dailyPrompt = function (key) { return Y.DAILY_PROMPTS[Y.dayNumber(key) % Y.DAILY_PROMPTS.length]; };

  /* ---------- reactions, saving, notes (this device only; no counts are invented) ---------- */
  Y.dailyReacted = function (id, key) { var r = daily().reactions[id]; return !!(r && r[key]); };
  Y.dailyToggleReaction = function (id, key) {
    var dl = daily(), r = dl.reactions[id] || (dl.reactions[id] = {});
    r[key] = !r[key];
  };
  Y.dailySaved = function (id) { return daily().saved.indexOf(id) >= 0; };
  Y.dailyToggleSave = function (id) {
    var dl = daily(), i = dl.saved.indexOf(id);
    if (i >= 0) { dl.saved.splice(i, 1); return false; }
    dl.saved.unshift(id);
    return true;
  };
  Y.dailyNote = function (key) { return daily().notes[key] || ''; };
  Y.dailySaveNote = function (key, text) {
    var t = String(text || '').trim().slice(0, 280);
    if (t) daily().notes[key] = t; else delete daily().notes[key];
    return t;
  };

  /* Sharing sends only the YUMNAN message and a link to that day. Nothing personal is included. */
  Y.dailyShare = function (id, key) {
    var it = Y.dailyItem(id);
    if (!it) return;
    var link = location.href.split('#')[0] + '#/circle/daily' + (key ? '?d=' + key : '');
    var text = it.headline + '\n\n' + it.message + '\n\n— YUMNAN Daily Hello';
    if (navigator.share) {
      navigator.share({ title: 'YUMNAN Daily Hello', text: text, url: link }).catch(function () { /* cancelled */ });
      return;
    }
    var done = function () { Y.flash('Copied. The message and its link are on your clipboard.'); };
    var fail = function () { Y.flash('Sharing isn’t available here. The link is ' + link); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link + '\n\n' + text).then(done, fail); else fail();
  };

  /* Saving preferences: stores choices on this device. Scheduled delivery does not exist yet. */
  Y.submitDailyPrefs = function (form, message) {
    var p = daily().prefs;
    var cats = Array.prototype.slice.call(form.querySelectorAll('input[name="cat"]:checked')).map(function (i) { return i.value; });
    if (!cats.length) return message(form, 'error', 'Choose at least one kind of Daily Hello.');
    var notifyOn = !!form.querySelector('#dp-notify').checked;
    p.show = !!form.querySelector('#dp-show').checked;
    p.feed = !!form.querySelector('#dp-feed').checked;
    p.categories = cats;
    p.language = 'en';
    p.notify = {
      on: notifyOn,
      time: form.querySelector('#dp-time').value || '08:00',
      quietFrom: form.querySelector('#dp-quiet-from').value || '21:00',
      quietTo: form.querySelector('#dp-quiet-to').value || '07:00'
    };
    var note = notifyOn
      ? ' Real notifications need a backend service, which this demonstration doesn’t have, so none will be sent yet.'
      : '';
    return message(form, 'info', 'Your Daily Hello choices are saved on this device.' + note);
  };
  Y.submitDailyNote = function (form) {
    var key = form.getAttribute('data-day');
    var saved = Y.dailySaveNote(key, form.querySelector('#dn-text').value);
    Y.flash(saved ? 'Your reflection is kept on this device, for this demonstration.' : 'Your reflection was cleared.');
    return Y.route();
  };
})();
