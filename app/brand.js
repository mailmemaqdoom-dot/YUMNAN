/* YUMNAN Brand Language System (Phase 7). The single source for brand voice, vocabulary and reusable copy.
   Rules for everyone writing copy here:
   - Emotional language for the experience; precise language for money, rules, errors and instructions.
   - Warm, never childish. Caring, never intrusive. Encouraging, never judgemental. Helpful, never preachy.
   - YUMNAN speaks as a companion, not as a person. No guilt. No artificial excitement.
   - Greetings and companion lines never reveal private financial information. They use only what the viewer may see.
   Screens should read copy from Y.COPY and Y.VOCAB, not from ad hoc strings. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.BRAND = {
    name: 'YUMNAN',
    promise: 'Money managed. Life made calmer.',
    principle: 'Powerful underneath. Effortless on the surface.'
  };

  // Vocabulary. Familiar financial words stay where clarity matters. Emotional names are used for the experience.
  Y.VOCAB = {
    home: 'Your home',                       // was Dashboard
    money: 'Money',
    moneyMoments: 'Money moments',           // was Transactions (list headings only)
    budgets: 'Budgets',                      // precise: kept
    plan: 'Our plan',                        // emotional subtitle for budgets
    savings: 'Savings',
    thingsThatMatter: 'Things that matter',  // was Savings goals (section headings)
    moments: 'Moments',                      // achievements and recognition
    littleWins: 'Little wins',               // was Badge collection
    ourJourney: 'Our journey',               // was Activity history / points history
    circle: 'Circle',
    ourCircle: 'Our circle',                 // was Community
    household: 'Household',
    exchange: 'Exchange',
    you: 'You',
    firstSteps: 'First steps'                // was Getting Started
  };

  // Shared copy. Keys are grouped by where they appear. Functions take only permitted information.
  Y.COPY = {
    invalid: 'A few details need another look.',
    saved: 'Added to your money records. This is a demonstration, so it stays on this device.',
    savedCircle: 'Shared with your circle.',
    updated: 'Updated. Your changes are saved on this device.',
    deleted: 'Removed from your money moments.',
    noChange: 'Nothing has changed yet.',
    offline: 'You’re offline for now. What you’ve set up is still on this device.',
    backOnline: 'You’re back online. Nothing you’ve done has been lost.',
    loading: 'Getting your home ready…',
    confirmDelete: 'Remove this entry? It will leave your totals. You can’t undo this in the demonstration.',
    cancel: 'Keep it',
    welcomeHousehold: 'Every home has its own story. Let’s make managing yours a little calmer.',
    firstEntry: 'Your money journey starts here. Add your first entry whenever you’re ready.',
    noGoals: 'Things that matter to you will live here. Name your first one whenever you’re ready.',
    noBudgets: 'A plan can be as simple as one category. Start with whatever feels most useful.',
    noMoments: 'Your moments will gather here as you go. Nothing is rushed.',
    noCircle: 'Your circle is quiet for now. Connect with people you trust when you’re ready.',
    budgetNear: 'You’ve used most of this month’s plan. There’s still room to make thoughtful choices.',
    budgetOver: 'This plan is above its amount this month. It happens. A quick look shows what changed.',
    budgetOk: 'Comfortably within the plan this month.',
    goalReached: 'Something meaningful just came a little closer.',
    goalMilestone: 'A little progress today. A meaningful difference tomorrow.',
    goalStart: 'Every goal begins with one contribution. Yours is already on its way.',
    reviewDone: 'Thanks for taking the time to look at things together.',
    recognitionSent: 'Thank you sent. Kind words travel further than numbers.',
    householdJoined: 'Welcome to the household. It’s good to have you here.',
    permissionsSaved: 'Permissions updated. Everyone affected will see the change.',
    masterChanged: 'Household reporting now uses the new currency. Your original amounts haven’t changed.'
  };

  // YUMNAN's own voice, rotated by context. Generic: safe in any shared space.
  Y.COMPANION = {
    morning: ['YUMNAN has a little thought for you today.', 'A calm start. YUMNAN is here when you need it.'],
    evening: ['YUMNAN is here to help you see where things stand.', 'The day is winding down. Your home is in order.'],
    budgetNear: ['YUMNAN noticed one plan is getting close to its limit. A look now keeps the rest of the month relaxed.'],
    quiet: ['Nothing needs your attention right now. That’s a good place to be.']
  };
  Y.companionLine = function (context) {
    var h = new Date().getHours();
    var pool = Y.COMPANION[context] || (h < 12 ? Y.COMPANION.morning : Y.COMPANION.evening);
    return pool[Math.floor(Date.now() / 86400000) % pool.length];
  };

  // Greeting for the Home screen. Uses the viewer's own first name only.
  Y.greetingFor = function (name) {
    var h = new Date().getHours();
    var part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    return part + ', ' + name;
  };

  // Relationship to the Household Owner. Optional, editable, and never used to decide permissions.
  Y.RELATIONSHIPS = ['Spouse', 'Son', 'Daughter', 'Father', 'Mother', 'Brother', 'Sister', 'Grandparent', 'Other relative', 'Friend', 'Other'];
  Y.relationshipOf = function (m) {
    if (!m) return null;
    if (m.role === 'Owner') return 'Household Owner';
    return m.relationship ? (m.relationship === 'Other' && m.relationshipNote ? m.relationshipNote : m.relationship) : null;
  };
  Y.relationshipPhrase = function (m) {
    var r = Y.relationshipOf(m);
    return r && r !== 'Household Owner' ? r : null;
  };

  // Budget and goal wording chosen by the amount used, so messages are specific, never generic.
  Y.budgetWords = function (pct) {
    if (pct > 100) return Y.COPY.budgetOver;
    if (pct >= 80) return Y.COPY.budgetNear;
    return Y.COPY.budgetOk;
  };
  Y.goalWords = function (pct, reached) {
    if (reached) return Y.COPY.goalReached;
    if (pct >= 25) return Y.COPY.goalMilestone;
    return Y.COPY.goalStart;
  };
})();

(function () {
  'use strict';
  var Y = window.YUMNAN, prev = Y.migrate;
  Y.migrate = function (d) {
    d = prev(d);
    var seeded = { m2: 'Spouse', m3: 'Daughter', m4: 'Other relative' };
    d.members.forEach(function (m) { if (m.relationship === undefined) m.relationship = seeded[m.id] || null; });
    return d;
  };
})();
