'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

const plain = (x) => JSON.parse(JSON.stringify(x));
function fresh() {
  const env = load();
  env.Y.enterStore();
  return env;
}
const acting = (Y, id) => { Y.state.viewAs = id; return id; };

/* ---------- Moments: a category, some words or a photo, and never money ---------- */

test('a Moment needs a valid category and some words or a photo', () => {
  const { Y } = fresh();
  assert.deepEqual(plain(Y.validateMoment({ category: 'small-win', text: 'Did the washing up without being asked.', hasMedia: false })), []);
  assert.ok(Y.validateMoment({ category: '', text: 'Nice day.', hasMedia: false }).length > 0, 'category required');
  assert.ok(Y.validateMoment({ category: 'small-win', text: '', hasMedia: false }).length > 0, 'words or photo required');
  assert.ok(Y.validateMoment({ category: 'small-win', text: '', hasMedia: true }).length === 0, 'a photo alone is enough');
});

test('Moments keep money amounts and balances out', () => {
  const { Y } = fresh();
  const errs = Y.validateMoment({ category: 'savings-milestone', text: 'We reached 50,000 rupees in the fund!', hasMedia: false });
  assert.ok(errs.length > 0, 'an amount is refused');
  assert.ok(Y.validateMoment({ category: 'savings-milestone', text: 'The fund has passed the quarter mark.', hasMedia: false }).length === 0);
});

test('the Moment categories are a fixed, celebratory list', () => {
  const { Y } = fresh();
  const ids = Y.MOMENT_CATEGORIES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, 'no duplicate categories');
  assert.ok(ids.includes('savings-milestone') && ids.includes('small-win'));
  assert.equal(Y.momentLabel('small-win'), 'Small win');
  assert.equal(Y.momentLabel('nope'), 'Moment');
});

/* ---------- Circle: saving is personal; reporting and moderation are recorded ---------- */

test('saving a Circle post is personal and reversible', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const before = Y.state.data.circle.saved.length;
  const on = Y.circleToggleSave('pm-1');
  assert.equal(on.saved, true);
  assert.equal(Y.circleIsSaved('pm-1'), true);
  const off = Y.circleToggleSave('pm-1');
  assert.equal(off.saved, false);
  assert.equal(Y.state.data.circle.saved.length, before, 'back to where it started');
});

test('anyone who can see a post can report it, and the report is recorded', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const r = Y.reportPost('pm-1', 'Something to check');
  assert.equal(r.ok, true);
  assert.equal(Y.circlePost('pm-1').reported, true);
  assert.equal(Y.state.data.circle.modLog[0].action, 'reported');
  assert.equal(Y.state.data.circle.modLog[0].reason, 'Something to check');
});

test('only people allowed to moderate can restore, remove or show a post', () => {
  const { Y } = fresh();
  acting(Y, 'm3');
  assert.equal(Y.canModerate(), false, 'Riya is a Member here');
  const denied = Y.moderatePost('pm-1', 'restored', '');
  assert.ok(denied.error, 'refused for a Member');
  assert.ok(Y.circlePost('pm-1'), 'the post is untouched');
});

test('the Owner can moderate, and each decision is written to the moderation history', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  Y.reportPost('pm-2', 'Check this');
  const ok = Y.moderatePost('pm-2', 'restored', 'Reviewed, kept');
  assert.equal(ok.ok, true);
  assert.equal(Y.circlePost('pm-2').reported, false);
  const latest = Y.state.data.circle.modLog[0];
  assert.equal(latest.action, 'restored');
  assert.equal(latest.postId, 'pm-2');
  assert.equal(latest.by, 'm1', 'the decision names who made it');
  assert.match(Y.moderationHistoryHtml(), /Restored/);
});

test('removing a post through moderation also removes it from saved posts', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  Y.circleToggleSave('pm-1');
  const r = Y.moderatePost('pm-1', 'removed', 'Off topic');
  assert.equal(r.ok, true);
  assert.equal(Y.circlePost('pm-1'), null);
  assert.equal(Y.circleIsSaved('pm-1'), false);
});

/* ---------- points: revoked when a reversal cancels the entry; no leaderboard ---------- */

test('a reversed entry no longer earns points, and the award stays on record marked revoked', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  Y.syncMoments();
  const t = Y.state.data.transactions.find((x) => x.memberId === 'm1' && x.kind === 'expense' && !x.reversedBy && !x.reverses);
  assert.ok(t, 'a posted expense exists to test with');
  const award = Y.state.data.pointAwards.find((a) => a.key === 'tx-' + t.id);
  assert.ok(award, 'the entry earned a point award');
  const sumLive = () => Y.state.data.pointAwards.filter((a) => a.memberId === 'm1' && !a.revoked).reduce((s, a) => s + a.points, 0);
  const r = Y.reverseTransaction(t.id, { date: Y.isoToday(), reason: 'Entered by mistake' });
  assert.ok(!r.error, 'reversal succeeds');
  Y.syncMoments();
  assert.ok(award.revoked, 'the award is marked revoked');
  assert.equal(Y.pointsFor('m1'), sumLive(), 'points count only live awards');
});

test('there is no leaderboard or ranking of people', () => {
  const { Y } = fresh();
  ['leaderboard', 'rankings', 'ranking', 'leaderboardFor'].forEach((k) => assert.equal(Y[k], undefined, k + ' does not exist'));
});

/* ---------- Daily Hello: a 30-day library, stable history, editorial states, no comments ---------- */

test('the library holds at least thirty published entries', () => {
  const { Y } = fresh();
  const published = Y.DAILY_BASE.filter((it) => it.status === 'published').length;
  assert.ok(published >= 30, 'at least thirty published, found ' + published);
});

test('a day’s Daily Hello is stable: adding a new entry leaves earlier days unchanged', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const today = Y.dayKey();
  const past = [];
  for (let k = 1; k <= 20; k++) {
    const key = Y.dayKeyAdd(today, -k);
    past.push([key, Y.dailyAt(key) && Y.dailyAt(key).id]);
  }
  const added = Y.dailyAddCandidate({ cat: 'thought', headline: 'A small plan for the week', message: 'Pick one calm thing to look forward to, and let the rest of the week be ordinary.' });
  assert.ok(added.ok, 'candidate saved as a draft');
  const id = added.item.id;
  assert.equal(Y.dailyEditTransition(id, 'pending').ok, true);
  assert.equal(Y.dailyEditTransition(id, 'approved').ok, true);
  assert.equal(Y.dailyEditTransition(id, 'published').ok, true);
  past.forEach(([key, expected]) => {
    const now = Y.dailyAt(key);
    assert.equal(now && now.id, expected, 'unchanged for ' + key);
  });
});

test('an entry that is not published does not appear in anyone’s Daily Hello', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const added = Y.dailyAddCandidate({ cat: 'thought', headline: 'Only a draft for now', message: 'This stays a draft until someone approves it for publishing.' });
  const key = Y.dayKeyAdd(Y.dayKey(), 3);
  for (let k = 0; k < 30; k++) {
    const it = Y.dailyAt(Y.dayKeyAdd(Y.dayKey(), k));
    if (it) assert.notEqual(it.id, added.item.id);
  }
  assert.ok(key);
});

test('editorial moves follow the allowed order, and a draft cannot jump straight to published', () => {
  const { Y } = fresh();
  assert.ok(Y.dailyEditTransition('dh-c-d1', 'published').error, 'draft to published is refused');
  assert.equal(Y.dailyEditTransition('dh-c-d1', 'pending').ok, true, 'draft to pending is allowed');
  assert.ok(Y.dailyEditTransition('dh-c-a1', 'scheduled', { from: '2000-01-02' }).error, 'a past start day is refused');
  assert.equal(Y.dailyEditTransition('dh-c-a1', 'scheduled', { from: Y.addDays(Y.isoToday(), 14) }).ok, true, 'a future start day is allowed');
});

test('an entry with an amount or account detail is refused by the content check', () => {
  const { Y } = fresh();
  const r = Y.dailyAddCandidate({ cat: 'money', headline: 'Watch your balance', message: 'Keep an eye on the bank balance before the month ends, always.' });
  assert.ok(r.error, 'refused');
});

test('Daily Hello has no comments: entries carry no comment field', () => {
  const { Y } = fresh();
  assert.ok(Y.DAILY_LIBRARY.every((it) => !('comments' in it)));
});

test('sharing a Daily Hello to Circle is explicit: nothing is posted until it is asked for', () => {
  const { Y } = fresh();
  acting(Y, 'm1');
  const before = Y.state.data.circle.posts.length;
  Y.dailyAt(Y.dayKey());
  Y.dailyAt(Y.dayKeyAdd(Y.dayKey(), -2));
  assert.equal(Y.state.data.circle.posts.length, before, 'viewing posts nothing');
  const shared = Y.dailyShareToCircle(Y.DAILY_BASE[0].id);
  assert.equal(shared.ok, true);
  assert.equal(Y.state.data.circle.posts.length, before + 1, 'one post, when asked');
  assert.match(shared.post.text, /shared from Daily Hello/);
});

test('a Daily Hello date with no entries falls back to null, not an error', () => {
  const { Y } = fresh();
  assert.equal(Y.dailyAt('1990-01-01'), null);
});

test('local calendar dates are built from the device date, not from UTC', () => {
  const { Y } = fresh();
  assert.equal(Y.dayKey(new Date(2026, 0, 5, 12)), '2026-01-05');
});

/* ---------- notification preferences: choices only, no delivery is claimed ---------- */

test('notification choices can be saved, but a summary must be off or weekly', () => {
  const { Y } = fresh();
  assert.ok(Y.setEngagePrefs({ dailyHello: true, moments: true, circle: true, recognition: true, digest: 'daily' }).error, 'unknown frequency refused');
  const saved = Y.setEngagePrefs({ dailyHello: false, moments: true, circle: false, recognition: true, digest: 'weekly' });
  assert.equal(saved.ok, true);
  assert.deepEqual(plain(Y.engagePrefs()), { dailyHello: false, moments: true, circle: false, recognition: true, digest: 'weekly' });
});

test('saving notification choices claims no delivery and sends nothing', () => {
  const { Y } = fresh();
  const r = Y.setEngagePrefs({ dailyHello: true, moments: true, circle: true, recognition: true, digest: 'weekly' });
  const text = JSON.stringify(r).toLowerCase();
  assert.equal(text.includes('sent'), false, 'no sent claim');
  assert.equal(text.includes('delivered'), false, 'no delivered claim');
});

/* ---------- migration and household isolation ---------- */

test('the Maple demonstration Moments are seeded only for the Maple household', () => {
  const { Y } = fresh();
  assert.ok(Y.state.data.circle.posts.some((p) => p.id === 'pm-1' && p.kind === 'moment'), 'Maple has its Moments');
  const other = plain(Y.state.data);
  other.household.identifier = 'OTHER';
  other.circle.momentSeeded = false;
  other.circle.posts = other.circle.posts.filter((p) => p.kind !== 'moment');
  const migrated = Y.migrate(other);
  assert.equal(migrated.circle.posts.some((p) => p.id === 'pm-1'), false, 'another household gains no Maple content');
});

test('migrating an older household adds the new fields without losing its data', () => {
  const { Y } = fresh();
  const old = plain(Y.state.data);
  delete old.engage;
  delete old.circle.saved;
  delete old.circle.modLog;
  const migrated = Y.migrate(old);
  assert.deepEqual(plain(migrated.engage), { dailyHello: true, moments: true, circle: true, recognition: true, digest: 'off' });
  assert.ok(Array.isArray(migrated.circle.saved));
  assert.ok(Array.isArray(migrated.circle.modLog));
  assert.equal(migrated.transactions.length, Y.state.data.transactions.length);
});
