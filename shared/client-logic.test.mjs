import assert from 'node:assert/strict';
import test from 'node:test';
import { relativeTime } from './model.ts';
import {
  nextCategoryTier,
  resolveCardBadge,
  resolveCategoryTier,
} from './badges.ts';
import { suggestCategoriesForText } from './categorySuggest.ts';
import {
  slugifyUsernameBase,
  USERNAME_CHANGE_COOLDOWN_MS,
  usernameCooldownRemainingDays,
  validateUsername,
} from './username.ts';
import { applyOptimisticAction, replayOptimisticActions } from '../src/services/optimistic.ts';
import { applyDeltaReply, mergeBootstrapState, mergePartialData, mergePosts } from '../src/services/stateMerge.ts';

test('suggestCategoriesForText infers Turkish and English products with brand hints', () => {
  const cases = [
    { input: 'Apple AirPods Pro 2', category: 'Elektronik', subcategory: 'Kulaklık', brand: 'Apple' },
    { input: 'Sony WH-1000XM5 kablosuz kulaklık', category: 'Elektronik', subcategory: 'Kulaklık', brand: 'Sony' },
    { input: 'Roborock S8 robot süpürge', category: 'Ev ve Mutfak', subcategory: 'Robot Süpürge' },
    { input: 'Stanley Quencher Termos', category: 'Spor ve Outdoor', subcategory: 'Termos', brand: 'Stanley' },
    { input: 'Philips Airfryer XXL', category: 'Ev ve Mutfak', subcategory: 'Airfryer', brand: 'Philips' },
    { input: 'Nike Air Force 1', category: 'Giyim ve Aksesuar', subcategory: 'Spor Ayakkabı', brand: 'Nike' },
    { input: 'CeraVe Nemlendirici Krem', category: 'Kozmetik ve Bakım', subcategory: 'Nemlendirici', brand: 'CeraVe' },
    { input: 'La Roche-Posay Güneş Kremi SPF 50', category: 'Kozmetik ve Bakım', subcategory: 'Güneş Kremi', brand: 'La Roche-Posay' },
    { input: 'RTX 4070 Super', category: 'Bilgisayar Bileşenleri', subcategory: 'Ekran Kartı' },
    { input: 'Logitech MX Master 3S', category: 'Telefon ve PC Aksesuarları', subcategory: 'Fare', brand: 'Logitech' },
  ];

  for (const item of cases) {
    const hints = suggestCategoriesForText(item.input, 3);
    assert.ok(hints.length > 0, `Expected suggestions for "${item.input}"`);
    assert.equal(hints[0].category, item.category, `Wrong category for "${item.input}": got ${hints[0].category}`);
    assert.equal(hints[0].subcategory, item.subcategory, `Wrong subcategory for "${item.input}": got ${hints[0].subcategory}`);
    if (item.brand) {
      assert.equal(hints[0].brand, item.brand, `Expected brand ${item.brand} for "${item.input}"`);
    }
  }

  assert.deepEqual(suggestCategoriesForText('ab'), []);
});

test('optimistic state reducer applies instant actions and supports surgical rollback via replay', () => {
  const baseState = {
    me: {
      id: 'u2',
      name: 'Bob',
      interests: ['Elektronik'],
      saved: [],
      following: [],
      shortlist: [],
      notices: [{ id: 'n1', postId: 'p1', text: 'Test', read: false }],
    },
    people: {
      u1: { name: 'Alice', helpful: 0 },
      u2: { name: 'Bob', helpful: 0 },
    },
    posts: [
      {
        id: 'p1',
        authorId: 'u1',
        product: 'WH-1000XM5',
        brand: 'Sony',
        category: 'Elektronik',
        subcategory: 'Kulaklık',
        price: 10000,
        question: 'Alınır mı?',
        details: 'Ofis için',
        specs: '',
        audience: {},
        createdAt: Date.now() - 1000,
        votes: {},
        entries: [{ id: 'e1', authorId: 'u1', text: 'İyi', owns: true, helpful: [] }],
        ratings: {},
      },
    ],
  };

  // Queue Save + Vote + Helpful simultaneously
  const queue = [
    { type: 'save', postId: 'p1' },
    { type: 'vote', postId: 'p1', choice: 'buy', round: 0 },
    { type: 'helpful', postId: 'p1', entryId: 'e1' },
    { type: 'readNotices', noticeId: 'n1' },
  ];

  const optimistic = replayOptimisticActions(baseState, queue);
  assert.deepEqual(optimistic.me.saved, ['p1']);
  assert.equal(optimistic.posts[0].votes.u2.choice, 'buy');
  assert.deepEqual(optimistic.posts[0].entries[0].helpful, ['u2']);
  assert.equal(optimistic.me.notices[0].read, true);

  // Original state must remain untouched (immutability)
  assert.deepEqual(baseState.me.saved, []);
  assert.equal(baseState.posts[0].votes.u2, undefined);

  // Simulate Vote failing while Save stays pending -> surgical rollback preserves Save!
  const rolledBack = replayOptimisticActions(baseState, [queue[0]]);
  assert.deepEqual(rolledBack.me.saved, ['p1']);
  assert.equal(rolledBack.posts[0].votes.u2, undefined);

  // Reject optimistic vote on own post
  const ownVote = applyOptimisticAction({ ...baseState, me: { ...baseState.me, id: 'u1' } }, { type: 'vote', postId: 'p1', choice: 'buy', round: 0 });
  assert.equal(ownVote, null);
});

test('optimistic ballot supports instant toggle, switching sides, and skips when photos are attached', () => {
  const baseState = {
    me: { id: 'u2', name: 'Bob', interests: ['Elektronik'], saved: [], following: [] },
    people: { u1: { name: 'Alice', helpful: 0 }, u2: { name: 'Bob', helpful: 0 } },
    posts: [
      {
        id: 'cmp-1',
        authorId: 'u1',
        product: 'WH-1000XM5',
        brand: 'Sony',
        category: 'Elektronik',
        subcategory: 'Kulaklık',
        price: 10000,
        contender: { product: 'QuietComfort Ultra', brand: 'Bose', price: 11500, specs: '' },
        question: 'Hangisini almalıyım?',
        details: '',
        specs: '',
        audience: {},
        createdAt: Date.now() - 1000,
        votes: {},
        ballots: {},
        entries: [],
        ratings: {},
      },
    ],
  };

  const pickedFirst = applyOptimisticAction(baseState, { type: 'ballot', postId: 'cmp-1', side: 'first', reason: '' });
  assert.equal(pickedFirst?.posts[0].ballots?.u2?.side, 'first');

  const switchedSecond = applyOptimisticAction(pickedFirst, { type: 'ballot', postId: 'cmp-1', side: 'second', reason: 'Daha rahat' });
  assert.equal(switchedSecond?.posts[0].ballots?.u2?.side, 'second');
  assert.equal(switchedSecond?.posts[0].ballots?.u2?.reason, 'Daha rahat');

  const cleared = applyOptimisticAction(switchedSecond, { type: 'ballot', postId: 'cmp-1', side: null, reason: '' });
  assert.equal(cleared?.posts[0].ballots?.u2, undefined);

  // When uploading photos, defer to server response
  const withPhoto = applyOptimisticAction(baseState, { type: 'ballot', postId: 'cmp-1', side: 'first', reason: '', photos: ['data'] });
  assert.equal(withPhoto, null);

  // Author cannot ballot on their own comparison
  const ownBallot = applyOptimisticAction({ ...baseState, me: { ...baseState.me, id: 'u1' } }, { type: 'ballot', postId: 'cmp-1', side: 'first', reason: '' });
  assert.equal(ownBallot, null);
});

test('relativeTime formats minutes, hours, days, and older dates accurately', () => {
  const now = Date.now();
  assert.equal(relativeTime(now - 20_000), 'Az önce');
  assert.equal(relativeTime(now - 5 * 60_000), '5 dk önce');
  assert.equal(relativeTime(now - 3 * 3_600_000), '3 sa önce');
  assert.equal(relativeTime(now - 4 * 86_400_000), '4 gün önce');
  const older = relativeTime(now - 45 * 86_400_000);
  assert.ok(!older.includes('gün önce') && older.length >= 4);
});

test('stateMerge applies delta updates, preserves paginated posts on bootstrap refresh, and handles account switch', () => {
  const olderPost = {
    id: 'p-old',
    authorId: 'u1',
    product: 'Older Item',
    category: 'Elektronik',
    subcategory: 'Kulaklık',
    price: 1000,
    question: 'Eski soru',
    details: '',
    specs: '',
    audience: {},
    createdAt: 1000,
    votes: {},
    entries: [],
    ratings: {},
  };
  const newerPost = { ...olderPost, id: 'p-new', product: 'Newer Item', createdAt: 2000 };
  const base = {
    me: { id: 'u2', name: 'Bob', interests: [], saved: [] },
    people: { u1: { name: 'Alice', helpful: 0 }, u2: { name: 'Bob', helpful: 0 } },
    posts: [newerPost, olderPost],
    photos: [],
  };

  // Delta vote updates only targeted post while keeping older paginated post untouched
  const votedPost = { ...newerPost, votes: { u2: { choice: 'buy', at: 2100 } } };
  const afterVote = applyDeltaReply(base, {
    mode: 'delta',
    me: { ...base.me, saved: ['p-new'] },
    post: votedPost,
    people: { u2: { name: 'Bob', helpful: 1 } },
  });
  assert.equal(afterVote.posts.length, 2);
  assert.equal(afterVote.posts[0].votes.u2.choice, 'buy');
  assert.deepEqual(afterVote.me.saved, ['p-new']);
  assert.equal(afterVote.people.u2.helpful, 1);

  // Delta delete removes only deletedPostId
  const afterDelete = applyDeltaReply(afterVote, {
    mode: 'delta',
    me: { ...base.me, saved: [] },
    deletedPostId: 'p-new',
  });
  assert.deepEqual(afterDelete.posts.map(p => p.id), ['p-old']);

  // Bootstrap refresh merges top page while keeping older scrolled posts in cache
  const freshPost = { ...olderPost, id: 'p-fresh', product: 'Fresh', createdAt: 3000 };
  const mergedBoot = mergeBootstrapState(afterDelete, {
    me: base.me,
    posts: [freshPost],
    people: { u3: { name: 'Carol', helpful: 2 } },
    photos: [],
  });
  assert.deepEqual(mergedBoot.posts.map(p => p.id), ['p-fresh', 'p-old']);
  assert.equal(mergedBoot.people.u3.name, 'Carol');

  // Account switch replaces state completely
  const switched = mergeBootstrapState(mergedBoot, {
    me: { id: 'u9', name: 'Other', interests: [], saved: [] },
    posts: [freshPost],
    people: { u9: { name: 'Other', helpful: 0 } },
    photos: [],
  });
  assert.deepEqual(switched.posts.map(p => p.id), ['p-fresh']);
  assert.equal(switched.people.u2, undefined);

  // On-demand partial merge adds posts + people cleanly
  const hydrated = mergePartialData(switched, {
    posts: [olderPost],
    people: { u1: { name: 'Alice', helpful: 5 } },
  });
  assert.deepEqual(hydrated.posts.map(p => p.id), ['p-fresh', 'p-old']);
  assert.equal(hydrated.people.u1.helpful, 5);
});

test('username validation, slugification, and 14-day cooldown helpers enforce all rules', () => {
  assert.deepEqual(validateUsername('  @Alperen_01 '), { ok: true, normalized: 'alperen_01' });
  assert.deepEqual(validateUsername('a.b'), { ok: true, normalized: 'a.b' });
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('a'.repeat(21)).ok, false);
  assert.equal(validateUsername('_start').ok, false);
  assert.equal(validateUsername('.start').ok, false);
  assert.equal(validateUsername('end.').ok, false);
  assert.equal(validateUsername('two..dots').ok, false);
  assert.equal(validateUsername('türkçe').ok, false);
  for (const word of ['admin', 'operator', 'destek', 'support', 'alinirmi', 'mod', 'root', 'api', 'legal', 'help']) {
    const res = validateUsername(word);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'reserved');
  }
  assert.equal(slugifyUsernameBase('Çağrı Şimşek'), 'cagri_simsek');
  assert.equal(slugifyUsernameBase('admin'), 'admin_uye');
  assert.equal(slugifyUsernameBase('Ö'), 'ouye');

  const now = 1_700_000_000_000;
  assert.equal(usernameCooldownRemainingDays(undefined, now), 0);
  assert.equal(usernameCooldownRemainingDays(now, now), 14);
  assert.equal(usernameCooldownRemainingDays(now - 13 * 86_400_000 - 1000, now), 1);
  assert.equal(usernameCooldownRemainingDays(now - USERNAME_CHANGE_COOLDOWN_MS, now), 0);
});

test('badge tiers and card badge priority resolve cleanly with at most one tag', () => {
  assert.equal(resolveCategoryTier(2, 3), null);
  assert.equal(resolveCategoryTier(3, 2), null);
  assert.equal(resolveCategoryTier(3, 3), 'bronze');
  assert.equal(resolveCategoryTier(10, 7), 'bronze');
  assert.equal(resolveCategoryTier(10, 8), 'silver');
  assert.equal(resolveCategoryTier(25, 19), 'silver');
  assert.equal(resolveCategoryTier(25, 20), 'gold');

  assert.equal(nextCategoryTier(null)?.tier, 'bronze');
  assert.equal(nextCategoryTier('bronze')?.tier, 'silver');
  assert.equal(nextCategoryTier('silver')?.tier, 'gold');
  assert.equal(nextCategoryTier('gold'), null);

  const member = {
    categoryBadges: { Elektronik: 'silver' },
    trustBadges: ['experience', 'pioneer'],
    featuredBadge: { kind: 'trust', id: 'experience' },
  };
  // Priority 1: matching post category overrides featured badge
  assert.deepEqual(resolveCardBadge(member, 'Elektronik'), {
    kind: 'category',
    category: 'Elektronik',
    tier: 'silver',
  });
  // Priority 2: other category falls back to featured trust badge
  assert.deepEqual(resolveCardBadge(member, 'Ev ve Mutfak'), {
    kind: 'trust',
    id: 'experience',
  });
  // Stale unearned featured badge returns null
  assert.equal(
    resolveCardBadge(
      { categoryBadges: {}, trustBadges: ['pioneer'], featuredBadge: { kind: 'trust', id: 'price' } },
      'Ev ve Mutfak',
    ),
    null,
  );
});

test('mergePosts bounds client cache to 240 posts while pinning authored, saved, and followed items', () => {
  const me = { id: 'me', saved: ['old-saved'], following: ['old-followed'], notices: [] };
  const posts = [
    { id: 'old-authored', authorId: 'me', createdAt: 1 },
    { id: 'old-saved', authorId: 'other', createdAt: 2 },
    { id: 'old-followed', authorId: 'other', createdAt: 3 },
  ];
  for (let i = 0; i < 280; i++) {
    posts.push({ id: `p-${i}`, authorId: 'other', createdAt: 100 + i });
  }
  const merged = mergePosts([], posts, undefined, me);
  assert.equal(merged.length, 240);
  const ids = new Set(merged.map(p => p.id));
  assert.equal(ids.has('old-authored'), true);
  assert.equal(ids.has('old-saved'), true);
  assert.equal(ids.has('old-followed'), true);
  assert.equal(ids.has('p-279'), true);
  assert.equal(ids.has('p-0'), false);
});
