import {
  categories,
  criteria,
  normalize,
  participation,
  photoPaths,
  productKey,
  rankProducts,
  summarizeRatings,
  summarizeVotes,
  validPrice,
} from '../../shared/model.ts';
import { weeklyHelpfulAnswers } from '../../shared/community.ts';
import { modelIndex, parseBudget } from '../../shared/products.ts';
import { filteredModels, inCategory, sortOptions } from '../../shared/recommendations.ts';
import { searchQuestions } from '../../shared/search.ts';
import { ApiError } from '../accounts.mjs';
import { demoPhotos } from '../media.mjs';
import { policyVersion } from '../../shared/policy.ts';
import { FEED_TIME_EXPR } from './schema.mjs';

export function compactPost(post, viewer) {
  post.voteSummary = summarizeVotes(post.votes ?? {});
  post.votes = viewer && post.votes?.[viewer] ? { [viewer]: post.votes[viewer] } : {};
  if (post.rounds?.length) {
    for (const round of post.rounds) {
      round.voteSummary = summarizeVotes(round.votes ?? {});
      round.votes = viewer && round.votes?.[viewer] ? { [viewer]: round.votes[viewer] } : {};
    }
  }
  post.ratingSummary = summarizeRatings(post.ratings ?? {});
  post.ratings = viewer && post.ratings?.[viewer] ? { [viewer]: post.ratings[viewer] } : {};
  return post;
}

export function serializeModelPage(page, viewer) {
  const voteSummary = summarizeVotes(page.votes ?? {});
  const ratingSummary = summarizeRatings(page.ratings ?? {});
  const byPriceSummary = [...page.byPrice.entries()].map(([price, map]) => [price, summarizeVotes(map)]);
  const byPrice = [...page.byPrice.entries()].map(([price, map]) => [
    price,
    viewer && map?.[viewer] ? { [viewer]: map[viewer] } : {},
  ]);
  return {
    ...page,
    votes: viewer && page.votes?.[viewer] ? { [viewer]: page.votes[viewer] } : {},
    ratings: viewer && page.ratings?.[viewer] ? { [viewer]: page.ratings[viewer] } : {},
    voteSummary,
    ratingSummary,
    byPrice,
    byPriceSummary,
    posts: (page.posts ?? []).map(p => compactPost(structuredClone(p), viewer)),
  };
}

export function createQueries({ database, safety, authStore, demo, requireAccount, guestBrowse = false, schema }) {
  const allPosts = database.prepare('SELECT data FROM posts');
  const findPost = database.prepare('SELECT data FROM posts WHERE id = ?');
  const excludedDemoIds = JSON.stringify(demo ? [] : [...demoPhotos.keys()]);

  const postsByAuthor = database.prepare(`
    SELECT p.id, p.data
    FROM posts p
    INNER JOIN post_index idx ON idx.postId = p.id
    WHERE idx.authorId = $authorId
      AND NOT EXISTS (SELECT 1 FROM hidden_content WHERE post = p.id AND entry = '')
      AND p.id NOT IN (SELECT value FROM json_each($demoIds))
      AND idx.authorId NOT IN (SELECT value FROM json_each($excluded))
    ORDER BY idx.createdAt DESC, p.id DESC
    LIMIT $limit
  `);

  const postsByCommenter = database.prepare(`
    SELECT DISTINCT p.id, p.data
    FROM posts p
    INNER JOIN post_index idx ON idx.postId = p.id
    INNER JOIN member_post_activity mpa ON mpa.postId = p.id
    WHERE mpa.memberId = $authorId
      AND EXISTS (
        SELECT 1 FROM json_each(p.data, '$.entries') je
        WHERE json_extract(je.value, '$.authorId') = $authorId
      )
      AND NOT EXISTS (SELECT 1 FROM hidden_content WHERE post = p.id AND entry = '')
      AND p.id NOT IN (SELECT value FROM json_each($demoIds))
      AND idx.authorId NOT IN (SELECT value FROM json_each($excluded))
    ORDER BY idx.createdAt DESC, p.id DESC
    LIMIT $limit
  `);

  const feedRows = database.prepare(`
    SELECT id,data,${FEED_TIME_EXPR} AS created FROM posts
    WHERE ${FEED_TIME_EXPR} <= $created AND (${FEED_TIME_EXPR},id) < ($created,$id)
      AND NOT EXISTS (SELECT 1 FROM hidden_content WHERE post=posts.id AND entry='')
      AND id NOT IN (SELECT value FROM json_each($demoIds))
      AND COALESCE(json_extract(data,'$.authorId'),'') NOT IN (SELECT value FROM json_each($excluded))
      AND ($categories IS NULL OR json_extract(data,'$.category') IN (SELECT value FROM json_each($categories)))
      AND ($kind IS NULL OR ($kind = 'comparison' AND json_extract(data,'$.contender') IS NOT NULL) OR ($kind = 'poll' AND json_extract(data,'$.contender') IS NULL))
    ORDER BY ${FEED_TIME_EXPR} DESC,id DESC
    LIMIT $limit
  `);

  const searchIndexedWithFts = database.prepare(`
    SELECT p.id, p.data
    FROM posts p
    INNER JOIN post_index idx ON idx.postId = p.id
    INNER JOIN posts_fts fts ON fts.postId = p.id
    WHERE posts_fts MATCH $fts
      AND NOT EXISTS (SELECT 1 FROM hidden_content WHERE post = p.id AND entry = '')
      AND p.id NOT IN (SELECT value FROM json_each($demoIds))
      AND idx.authorId NOT IN (SELECT value FROM json_each($excluded))
      AND ($category IS NULL OR idx.category = $category)
      AND ($sub IS NULL OR idx.subcategory = $sub)
    ORDER BY idx.createdAt DESC, p.id DESC
    LIMIT $limit
  `);

  const searchIndexedNoFts = database.prepare(`
    SELECT p.id, p.data
    FROM posts p
    INNER JOIN post_index idx ON idx.postId = p.id
    WHERE NOT EXISTS (SELECT 1 FROM hidden_content WHERE post = p.id AND entry = '')
      AND p.id NOT IN (SELECT value FROM json_each($demoIds))
      AND idx.authorId NOT IN (SELECT value FROM json_each($excluded))
      AND ($category IS NULL OR idx.category = $category)
      AND ($sub IS NULL OR idx.subcategory = $sub)
      AND ($since IS NULL OR idx.createdAt >= $since)
    ORDER BY idx.createdAt DESC, p.id DESC
    LIMIT $limit
  `);

  const weeklyHelpfulPosts = database.prepare(`
    SELECT p.id, p.data
    FROM posts p
    INNER JOIN post_index idx ON idx.postId = p.id
    WHERE p.id IN (
      SELECT postId
      FROM entry_helpful_index
      WHERE ($category IS NULL OR category = $category)
      GROUP BY postId, entryId
      HAVING COUNT(*) >= 2
    )
      AND NOT EXISTS (SELECT 1 FROM hidden_content WHERE post = p.id AND entry = '')
      AND p.id NOT IN (SELECT value FROM json_each($demoIds))
      AND idx.authorId NOT IN (SELECT value FROM json_each($excluded))
    ORDER BY idx.createdAt DESC
    LIMIT 60
  `);

  const QUERY_CACHE_MAX = 64;
  const QUERY_CACHE_TTL_MS = 45_000;
  const queryCache = new Map();

  function getCachedQuery(cacheKey, now = Date.now()) {
    const hit = queryCache.get(cacheKey);
    if (!hit) return undefined;
    if (hit.expiresAt <= now) {
      queryCache.delete(cacheKey);
      return undefined;
    }
    queryCache.delete(cacheKey);
    queryCache.set(cacheKey, hit);
    return hit.value;
  }

  function setCachedQuery(cacheKey, value, now = Date.now()) {
    queryCache.delete(cacheKey);
    queryCache.set(cacheKey, { value, expiresAt: now + QUERY_CACHE_TTL_MS });
    if (queryCache.size > QUERY_CACHE_MAX) {
      const oldest = queryCache.keys().next().value;
      if (oldest !== undefined) queryCache.delete(oldest);
    }
  }

  function exclusionCacheKey(excluded) {
    return excluded.size ? [...excluded].sort().join(',') : '';
  }

  const postsByProductKey = database.prepare(`
    SELECT p.id, p.data
    FROM posts p
    INNER JOIN post_index idx ON idx.postId = p.id
    WHERE (idx.productKey = $key OR idx.contenderKey = $key)
      AND NOT EXISTS (SELECT 1 FROM hidden_content WHERE post = p.id AND entry = '')
      AND p.id NOT IN (SELECT value FROM json_each($demoIds))
      AND idx.authorId NOT IN (SELECT value FROM json_each($excluded))
    ORDER BY idx.createdAt DESC
  `);

  function hiddenContent() {
    const hidden = new Map();
    for (const row of safety.hiddenRows()) {
      if (!hidden.has(row.post)) hidden.set(row.post, new Set());
      hidden.get(row.post).add(row.entry);
    }
    return hidden;
  }

  function entryVisible(post, entry, excluded) {
    if (!entry || excluded?.has(entry.authorId) || safety.suspended(entry.authorId) || safety.hidden(post.id, entry.id)) {
      return false;
    }
    if (!entry.parentId) return true;
    const parent = post.entries.find(item => item.id === entry.parentId && !item.parentId && !item.product);
    return (
      !!parent &&
      !excluded?.has(parent.authorId) &&
      !safety.suspended(parent.authorId) &&
      !safety.hidden(post.id, parent.id)
    );
  }

  function filterPost(post, viewer, excluded, hiddenEntries) {
    for (const item of [post, post.contender].filter(Boolean)) {
      const { priceVerifiers } = item;
      delete item.priceVerifiers;
      if (!priceVerifiers) continue;
      const checks = Object.entries(priceVerifiers).filter(([id]) => !excluded.has(id));
      item.priceChecks = {
        count: checks.length,
        latest: checks.reduce((max, [, at]) => Math.max(max, at), 0) || undefined,
        mine: checks.some(([id]) => id === viewer),
      };
    }
    for (const votes of [post.votes, ...(post.rounds ?? []).map(round => round.votes)]) {
      for (const [id, vote] of Object.entries(votes)) if (id !== viewer) delete vote.deferred;
    }
    for (const entry of post.entries) {
      if (entry.unhelpful) entry.unhelpful = entry.unhelpful.filter(id => id === viewer);
    }
    if (excluded.size || hiddenEntries?.size) {
      post.entries = post.entries.filter(e => !excluded.has(e.authorId) && !hiddenEntries?.has(e.id));
      const roots = new Set(post.entries.filter(e => !e.parentId && !e.product).map(e => e.id));
      post.entries = post.entries.filter(e => !e.parentId || roots.has(e.parentId));
      for (const records of [post.votes, post.ratings, post.ballots, ...(post.rounds ?? []).map(r => r.votes)]) {
        if (records) {
          for (const id of Object.keys(records)) if (excluded.has(id)) delete records[id];
        }
      }
      for (const entry of post.entries) entry.helpful = entry.helpful.filter(id => !excluded.has(id));
      if (post.decision?.kind === 'alternative' && !post.entries.some(e => e.id === post.decision.entryId)) {
        delete post.decision;
        delete post.experience;
        delete post.experienceImage;
        delete post.experienceImages;
        delete post.monthReview;
        delete post.purchasedAt;
      }
    }
    if (demo && demoPhotos.has(post.id)) post.image = '/demo-photo/' + post.id;
    return post;
  }

  function projectPost(post, viewer, excluded, hiddenEntries) {
    return compactPost(filterPost(post, viewer, excluded, hiddenEntries), viewer);
  }

  function collectMemberIds(posts, extraIds = []) {
    const ids = new Set(extraIds.filter(Boolean));
    for (const post of posts) {
      if (post.authorId) ids.add(post.authorId);
      for (const entry of post.entries ?? []) {
        if (entry.authorId) ids.add(entry.authorId);
      }
      for (const id of Object.keys(post.ballots ?? {})) ids.add(id);
    }
    return [...ids];
  }

  function loadPeopleForPosts(posts, excluded, extraIds = []) {
    const ids = collectMemberIds(posts, extraIds);
    return schema.loadPublicPeople(ids, excluded, excludedDemoIds);
  }

  function collectProductKeys(posts, extraItems = []) {
    const keys = new Set();
    for (const p of posts) {
      keys.add(productKey(p));
      if (p.contender) keys.add(productKey({ ...p, ...p.contender }));
      for (const entry of p.entries ?? []) {
        if (entry.product) keys.add(productKey({ category: p.category, subcategory: p.subcategory, product: entry.product, brand: entry.brand }));
      }
    }
    for (const item of extraItems) {
      if (item) keys.add(productKey(item));
    }
    return [...keys];
  }

  function decorateSelf(me, excluded, hidden, loadedPostsById) {
    const { gallery, ...self } = authStore.decorate(me);
    if (requireAccount && ((!self.account && !guestBrowse) || me.terms?.version !== policyVersion)) {
      return { self, gateBlocked: true };
    }
    if (self.account) self.reportHistory = safety.receipts(me.id);
    if (self.notices?.length) {
      const checked = new Map(loadedPostsById ? [...loadedPostsById] : []);
      const lookupPost = postId => {
        if (checked.has(postId)) return checked.get(postId);
        if (!demo && demoPhotos.has(postId)) {
          checked.set(postId, null);
          return null;
        }
        const row = findPost.get(postId);
        if (!row) {
          checked.set(postId, null);
          return null;
        }
        const raw = JSON.parse(row.data);
        if (excluded.has(raw.authorId) || hidden.get(raw.id)?.has('')) {
          checked.set(postId, null);
          return null;
        }
        const projected = projectPost(raw, me.id, excluded, hidden.get(raw.id));
        checked.set(postId, projected);
        return projected;
      };
      self.notices = self.notices.filter(n => {
        if (excluded.has(n.actor)) return false;
        if (!n.postId) return true;
        const target = lookupPost(n.postId);
        if (!target) return false;
        return n.entryId ? target.entries.some(entry => entry.id === n.entryId) : true;
      });
    }
    if (self.searches) self.searches = self.searches.map(({ key, filters }) => ({ key, filters }));
    return { self, gateBlocked: false };
  }

  function feedPage(me, params) {
    const view = params.get('view') ?? 'all';
    const kind = params.get('kind') || undefined;
    const includePeople = params.get('includePeople') === '1';
    if (kind && !['poll', 'comparison'].includes(kind)) throw new ApiError('Geçersiz ilan türü.');
    const rawLimit = params.get('limit') ?? '20';
    const cursor = params.get('cursor');
    const previous = cursor && /^(all|interests)\.(\d{1,16})\.([a-z0-9_-]{1,80})$/i.exec(cursor);
    if (
      !['all', 'interests'].includes(view) ||
      !/^(?:[1-9]|[12]\d|30)$/.test(rawLimit) ||
      (cursor !== null && (!previous || previous[1] !== view || !Number.isSafeInteger(Number(previous[2]))))
    ) {
      throw new ApiError('Geçersiz akış sayfası.');
    }
    const limit = Number(rawLimit);
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const rows = feedRows.all({
      $created: previous ? Number(previous[2]) : Number.MAX_SAFE_INTEGER,
      $id: previous ? previous[3] : '~',
      $categories: view === 'interests' ? JSON.stringify(me.interests ?? []) : null,
      $kind: kind ?? null,
      $excluded: JSON.stringify([...excluded]),
      $demoIds: excludedDemoIds,
      $limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor = rows.length > limit ? view + '.' + last.created + '.' + last.id : null;
    const posts = page.map(row => projectPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
    if (includePeople) {
      return { posts, nextCursor, people: loadPeopleForPosts(posts, excluded, [me.id]) };
    }
    return { posts, nextCursor };
  }

  function getPost(me, postId) {
    const row = typeof postId === 'string' && findPost.get(postId);
    if (!row || (!demo && demoPhotos.has(postId))) throw new ApiError('Soru bulunamadı.', 404);
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const raw = JSON.parse(row.data);
    if (excluded.has(raw.authorId) || hidden.get(raw.id)?.has('')) throw new ApiError('Soru bulunamadı.', 404);
    const post = projectPost(raw, me.id, excluded, hidden.get(raw.id));
    return { post, people: loadPeopleForPosts([post], excluded, [me.id]) };
  }

  function memberProfile(me, memberId) {
    if (!memberId || typeof memberId !== 'string' || memberId.length > 80) {
      throw new ApiError('Kullanıcı bulunamadı.', 404);
    }
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const targetMap = schema.loadPublicPeople([memberId], excluded, excludedDemoIds);
    const person = targetMap[memberId];
    if (!person) throw new ApiError('Kullanıcı bulunamadı.', 404);
    if (memberId !== me.id && person.profileVisible === false) {
      return { person, posts: [], people: { [memberId]: person } };
    }
    const authored = postsByAuthor.all({
      $authorId: memberId,
      $excluded: JSON.stringify([...excluded]),
      $demoIds: excludedDemoIds,
      $limit: 40,
    });
    const commented = postsByCommenter.all({
      $authorId: memberId,
      $excluded: JSON.stringify([...excluded]),
      $demoIds: excludedDemoIds,
      $limit: 40,
    });
    const byId = new Map();
    for (const row of [...authored, ...commented]) {
      if (!byId.has(row.id)) {
        byId.set(row.id, projectPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
      }
    }
    const posts = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
    const people = loadPeopleForPosts(posts, excluded, [memberId, me.id]);
    return { person: people[memberId] ?? person, posts, people };
  }

  function bootstrap(me, params) {
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const { self, gateBlocked } = decorateSelf(me, excluded, hidden);
    if (gateBlocked) {
      return { state: { posts: [], people: {}, photos: [], me: self }, nextCursor: null };
    }
    const rawLimit = Number(params?.get?.('limit') ?? '25');
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 30 ? rawLimit : 25;
    const feed = feedRows.all({
      $created: Number.MAX_SAFE_INTEGER,
      $id: '~',
      $categories: null,
      $kind: null,
      $excluded: JSON.stringify([...excluded]),
      $demoIds: excludedDemoIds,
      $limit: limit + 1,
    });
    const firstPage = feed.slice(0, limit);
    const last = firstPage.at(-1);
    const nextCursor = feed.length > limit ? 'all.' + last.created + '.' + last.id : null;

    const byId = new Map();
    for (const row of firstPage) {
      byId.set(row.id, projectPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
    }
    for (const row of postsByAuthor.all({
      $authorId: me.id,
      $excluded: JSON.stringify([...excluded]),
      $demoIds: excludedDemoIds,
      $limit: 20,
    })) {
      if (!byId.has(row.id)) {
        byId.set(row.id, projectPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
      }
    }
    const extraIds = [
      ...(self.saved ?? []),
      ...(self.following ?? []),
      ...(self.notices ?? []).map(n => n.postId).filter(Boolean),
    ];
    let extrasAdded = 0;
    for (const postId of extraIds) {
      if (extrasAdded >= 40) break;
      if (byId.has(postId) || (!demo && demoPhotos.has(postId))) continue;
      const row = findPost.get(postId);
      if (!row) continue;
      const raw = JSON.parse(row.data);
      if (excluded.has(raw.authorId) || hidden.get(raw.id)?.has('')) continue;
      byId.set(raw.id, projectPost(raw, me.id, excluded, hidden.get(raw.id)));
      extrasAdded++;
    }

    const posts = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
    const noticeActors = (self.notices ?? []).map(n => n.actor).filter(Boolean);
    const blockedIds = self.blocked ?? [];
    const people = loadPeopleForPosts(posts, excluded, [me.id, ...noticeActors, ...blockedIds]);
    const relevantKeys = collectProductKeys(posts, [
      ...(self.owned ?? []),
      ...(self.shortlist ?? []),
      ...(self.watches ?? []).map(w => w.item),
    ]);
    const photos = schema.loadGalleryPhotos({ productKeys: relevantKeys, authorId: me.id, excluded });

    return {
      state: { posts, people, photos, me: self },
      nextCursor,
    };
  }

  function delta(me, { postId, deletedPostId, includePhotos = false, includeSelfPublic = false, photoKeys, extra = {} } = {}) {
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const loaded = new Map();
    let post;
    if (postId) {
      const row = findPost.get(postId);
      if (row && (demo || !demoPhotos.has(postId))) {
        const raw = JSON.parse(row.data);
        if (!excluded.has(raw.authorId) && !hidden.get(raw.id)?.has('')) {
          post = projectPost(raw, me.id, excluded, hidden.get(raw.id));
          loaded.set(post.id, post);
        }
      }
    }
    const { self } = decorateSelf(me, excluded, hidden, loaded);
    const payload = { mode: 'delta', me: self, ...extra };
    if (post) {
      payload.post = post;
      payload.people = loadPeopleForPosts([post], excluded, [me.id]);
    } else if (includeSelfPublic) {
      payload.people = schema.loadPublicPeople([me.id], excluded, excludedDemoIds);
    }
    if (deletedPostId) payload.deletedPostId = deletedPostId;
    if (includePhotos) {
      payload.photos = schema.loadGalleryPhotos({
        productKeys: photoKeys ?? null,
        authorId: me.id,
        excluded,
      });
    }
    return payload;
  }

  function parseOptionalNumber(raw) {
    if (raw === null || raw === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  }

  function search(me, params) {
    const query = (params.get('q') ?? '').trim().slice(0, 300);
    const requestText = (params.get('request') ?? '').trim().slice(0, 300);
    const categoryParam = params.get('category') || undefined;
    if (categoryParam && !categories.includes(categoryParam)) throw new ApiError('Kategori bulunamadı.');
    const sub = (params.get('sub') ?? '').trim().slice(0, 100);
    const brand = (params.get('brand') ?? '').trim().slice(0, 80);
    const minPrice = parseOptionalNumber(params.get('minPrice'));
    const maxPrice = parseOptionalNumber(params.get('budget'));
    const minScore = parseOptionalNumber(params.get('minScore'));
    const minRatings = parseOptionalNumber(params.get('minRatings'));
    const withPhotos = params.get('withPhotos') === '1' || params.get('withPhotos') === 'true';
    const kind = params.get('kind') || undefined;
    if (kind && !['poll', 'comparison'].includes(kind)) throw new ApiError('Geçersiz ilan türü.');
    const features = params
      .getAll('feature')
      .map(f => f.trim())
      .filter(Boolean)
      .slice(0, 12);
    const orderParam = params.get('order') ?? 'Önerilen';
    const order = sortOptions.includes(orderParam) ? orderParam : 'Önerilen';
    const questionOrder = params.get('questionOrder') ?? 'En yeni';
    const limit = Math.max(1, Math.min(60, Number(params.get('limit') ?? '20') || 20));

    const parsed = parseBudget(query);
    const budget = parsed && maxPrice !== undefined ? Math.min(parsed.max, maxPrice) : parsed?.max ?? maxPrice;
    if (
      (minPrice !== undefined && !validPrice(minPrice)) ||
      (budget !== undefined && !validPrice(budget)) ||
      (minPrice !== undefined && budget !== undefined && minPrice > budget)
    ) {
      throw new ApiError('Fiyat aralığını kontrol et.');
    }

    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const feedRev = schema.getFeedRev();
    const cacheKey =
      'search|' +
      feedRev +
      '|' +
      exclusionCacheKey(excluded) +
      '|' +
      JSON.stringify([
        query,
        requestText,
        categoryParam ?? '',
        sub,
        brand,
        minPrice ?? null,
        budget ?? null,
        minScore ?? null,
        minRatings ?? null,
        withPhotos,
        kind ?? '',
        features,
        order,
        questionOrder,
        limit,
      ]);

    let base = getCachedQuery(cacheKey);
    if (!base) {
      const textForFts = (parsed ? parsed.term : query) || requestText;
      const ftsQuery = schema.buildFtsQuery(textForFts);

      const rows = ftsQuery
        ? searchIndexedWithFts.all({
            $fts: ftsQuery,
            $category: categoryParam ?? null,
            $sub: sub || null,
            $excluded: JSON.stringify([...excluded]),
            $demoIds: excludedDemoIds,
            $limit: 500,
          })
        : searchIndexedNoFts.all({
            $category: categoryParam ?? null,
            $sub: sub || null,
            $since: null,
            $excluded: JSON.stringify([...excluded]),
            $demoIds: excludedDemoIds,
            $limit: 500,
          });

      const rawById = new Map();
      const candidatePosts = rows.map(row => {
        const parsedRow = JSON.parse(row.data);
        rawById.set(row.id, structuredClone(parsedRow));
        return filterPost(parsedRow, '', excluded, hidden.get(row.id));
      });
      const candidateKeys = collectProductKeys(candidatePosts);
      const photos = schema.loadGalleryPhotos({ productKeys: candidateKeys, excluded });
      const index = modelIndex({ posts: candidatePosts, photos });
      const filters = {
        category: categoryParam,
        sub,
        keywords: parsed ? '' : query,
        request: requestText || parsed?.term || '',
        brand,
        features,
        minPrice,
        budget,
        minScore,
        minRatings,
        withPhotos,
      };
      const matchedModels = filteredModels(index.values(), filters, order);
      const hasExtraFilters = Boolean(
        brand || minPrice !== undefined || budget !== undefined || minScore !== undefined || minRatings !== undefined || withPhotos || features.length || parsed || requestText,
      );

      let matchedPosts;
      if (!hasExtraFilters) {
        matchedPosts = searchQuestions(candidatePosts, parsed?.term ?? query, categoryParam, sub);
      } else {
        const related = new Set(matchedModels.flatMap(m => m.posts.map(p => p.id)));
        matchedPosts = candidatePosts.filter(
          p => related.has(p.id) && (!withPhotos || photoPaths(p).length > 0 || photoPaths(p.contender).length > 0),
        );
      }

      if (kind === 'comparison') matchedPosts = matchedPosts.filter(p => !!p.contender);
      else if (kind === 'poll') matchedPosts = matchedPosts.filter(p => !p.contender);

      matchedPosts.sort((a, b) => {
        switch (questionOrder) {
          case 'En çok oy':
            return participation(b) - participation(a) || b.createdAt - a.createdAt;
          case 'En çok yorum':
            return b.entries.length - a.entries.length || b.createdAt - a.createdAt;
          case 'Fiyat artan':
            return a.price - b.price || b.createdAt - a.createdAt;
          case 'Fiyat azalan':
            return b.price - a.price || b.createdAt - a.createdAt;
          default:
            return b.createdAt - a.createdAt;
        }
      });

      const topModels = matchedModels.slice(0, limit);
      const topPostIds = matchedPosts.slice(0, limit).map(p => p.id);
      const modelKeys = new Set(topModels.map(m => m.key));
      const keptRaw = new Map();
      for (const id of topPostIds) {
        if (rawById.has(id)) keptRaw.set(id, rawById.get(id));
      }
      for (const m of topModels) {
        for (const p of m.posts ?? []) {
          if (rawById.has(p.id)) keptRaw.set(p.id, rawById.get(p.id));
        }
      }
      base = {
        topModels,
        topPostIds,
        rawById: keptRaw,
        photos: photos.filter(ph => modelKeys.has(productKey(ph.item))),
        totalModels: matchedModels.length,
        totalPosts: matchedPosts.length,
      };
      setCachedQuery(cacheKey, base);
    }

    const projectFromRaw = id => {
      const raw = base.rawById.get(id);
      return raw ? projectPost(structuredClone(raw), me.id, excluded, hidden.get(id)) : null;
    };
    const slicedModels = base.topModels.map(m => {
      const serialized = serializeModelPage(m, me.id);
      serialized.posts = (m.posts ?? []).map(p => projectFromRaw(p.id)).filter(Boolean);
      return serialized;
    });
    const slicedPosts = base.topPostIds.map(projectFromRaw).filter(Boolean);
    const modelPosts = slicedModels.flatMap(m => m.posts ?? []);
    return {
      models: slicedModels,
      posts: slicedPosts,
      photos: base.photos,
      people: loadPeopleForPosts([...slicedPosts, ...modelPosts], excluded),
      totalModels: base.totalModels,
      totalPosts: base.totalPosts,
    };
  }

  function rankings(me, params) {
    const rawDays = Number(params.get('days') ?? '7');
    const days = [1, 7, 30, 90].includes(rawDays) ? rawDays : 7;
    const categoryParam = params.get('category') || undefined;
    if (categoryParam && !categories.includes(categoryParam)) throw new ApiError('Kategori bulunamadı.');
    const sub = (params.get('sub') ?? '').trim().slice(0, 100);
    const criterion = (params.get('criterion') ?? '').trim().slice(0, 100);
    const brand = (params.get('brand') ?? '').trim().slice(0, 80);
    const sort = params.get('sort') ?? 'Puan';
    const minPrice = parseOptionalNumber(params.get('minPrice'));
    const maxPrice = parseOptionalNumber(params.get('budget'));
    const minScore = parseOptionalNumber(params.get('minScore'));
    const minRatings = parseOptionalNumber(params.get('minRatings'));
    const onlyPhotos = params.get('withPhotos') === '1' || params.get('withPhotos') === 'true';
    const onlyBuy = params.get('onlyBuy') === '1' || params.get('onlyBuy') === 'true';
    if (criterion && categoryParam && sub && !criteria(categoryParam, sub).includes(criterion)) {
      throw new ApiError('Geçersiz değerlendirme ölçütü.');
    }

    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const feedRev = schema.getFeedRev();
    const cacheKey =
      'rankings|' +
      feedRev +
      '|' +
      exclusionCacheKey(excluded) +
      '|' +
      JSON.stringify([
        days,
        categoryParam ?? '',
        sub,
        criterion,
        brand,
        sort,
        minPrice ?? null,
        maxPrice ?? null,
        minScore ?? null,
        minRatings ?? null,
        onlyPhotos,
        onlyBuy,
      ]);

    let base = getCachedQuery(cacheKey);
    if (!base) {
      const rows = searchIndexedNoFts.all({
        $category: categoryParam ?? null,
        $sub: sub || null,
        $since: null,
        $excluded: JSON.stringify([...excluded]),
        $demoIds: excludedDemoIds,
        $limit: 1000,
      });
      const rawById = new Map();
      const candidatePosts = rows.map(row => {
        const parsedRow = JSON.parse(row.data);
        rawById.set(row.id, structuredClone(parsedRow));
        return filterPost(parsedRow, '', excluded, hidden.get(row.id));
      });
      const candidateKeys = collectProductKeys(candidatePosts);
      const photos = schema.loadGalleryPhotos({ productKeys: candidateKeys, excluded });
      const models = modelIndex({ posts: candidatePosts, photos });
      const since = Date.now() - days * 86_400_000;
      const rankedRaw = rankProducts(
        candidatePosts.filter(post => inCategory(post, categoryParam, sub) && normalize(post.brand ?? '').includes(normalize(brand))),
        since,
        criterion || undefined,
      )
        .filter(
          ({ post, count, average, buyShare }) =>
            (maxPrice === undefined || post.price <= maxPrice) &&
            (minPrice === undefined || post.price >= minPrice) &&
            (minRatings === undefined || count >= minRatings) &&
            (minScore === undefined || average >= minScore) &&
            (!onlyBuy || buyShare >= 0.5) &&
            (!onlyPhotos || !!models.get(productKey(post))?.photos.length),
        )
        .sort((a, b) => {
          if (sort === 'Düşük fiyat') return a.post.price - b.post.price || b.rank - a.rank;
          if (sort === 'Yüksek fiyat') return b.post.price - a.post.price || b.rank - a.rank;
          if (sort === 'En çok değerlendirme') return b.count - a.count || b.rank - a.rank;
          if (sort === 'En yeni') return b.post.createdAt - a.post.createdAt;
          if (sort === 'Al desteği') return b.buyShare - a.buyShare || b.rank - a.rank;
          return b.rank - a.rank || b.count - a.count;
        })
        .slice(0, 50);

      const helpfulRows = weeklyHelpfulPosts.all({
        $category: categoryParam ?? null,
        $excluded: JSON.stringify([...excluded]),
        $demoIds: excludedDemoIds,
      });
      const weeklyCandidates = helpfulRows.map(row => {
        const parsedRow = JSON.parse(row.data);
        if (!rawById.has(row.id)) rawById.set(row.id, structuredClone(parsedRow));
        return filterPost(parsedRow, '', excluded, hidden.get(row.id));
      });
      const weeklyCandidateIds = new Set();
      for (const p of weeklyCandidates) {
        for (const e of p.entries) {
          if (!e.helpful.length) continue;
          weeklyCandidateIds.add(e.authorId);
          for (const supporterId of e.helpful) weeklyCandidateIds.add(supporterId);
        }
      }
      const weeklyPeople = schema.loadPublicPeople([...weeklyCandidateIds], excluded, excludedDemoIds);
      const weekly = weeklyHelpfulAnswers({ posts: weeklyCandidates, people: weeklyPeople, me }).map(
        ({ post, entry, reactions, createdAt }) => ({
          postId: post.id,
          product: post.product,
          brand: post.brand,
          category: post.category,
          subcategory: post.subcategory,
          question: post.question,
          entry,
          reactions,
          createdAt,
        }),
      );

      const weeklyPostIds = [...new Set(weekly.map(w => w.postId))];
      const keptRaw = new Map();
      for (const r of rankedRaw) {
        if (rawById.has(r.post.id)) keptRaw.set(r.post.id, rawById.get(r.post.id));
      }
      for (const id of weeklyPostIds) {
        if (rawById.has(id)) keptRaw.set(id, rawById.get(id));
      }

      base = {
        rankedMeta: rankedRaw.map(({ post, ...rest }) => ({ ...rest, postId: post.id })),
        weekly,
        weeklyPostIds,
        rawById: keptRaw,
      };
      setCachedQuery(cacheKey, base);
    }

    const projectFromRaw = id => {
      const raw = base.rawById.get(id);
      return raw ? projectPost(structuredClone(raw), me.id, excluded, hidden.get(id)) : null;
    };
    const ranked = base.rankedMeta
      .map(({ postId, ...rest }) => {
        const post = projectFromRaw(postId);
        return post ? { ...rest, post } : null;
      })
      .filter(Boolean);
    const weeklyPosts = base.weeklyPostIds.map(projectFromRaw).filter(Boolean);

    return {
      entries: ranked,
      weeklyAnswers: base.weekly,
      weeklyPosts,
      people: loadPeopleForPosts([...ranked.map(r => r.post), ...weeklyPosts], excluded),
    };
  }

  function memberCollection(me, kind) {
    if (kind !== 'authored' && kind !== 'saved') throw new ApiError('Geçersiz liste türü.');
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const posts = [];
    const seen = new Set();
    if (kind === 'authored') {
      for (const row of postsByAuthor.all({
        $authorId: me.id,
        $excluded: JSON.stringify([...excluded]),
        $demoIds: excludedDemoIds,
        $limit: 100,
      })) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        posts.push(projectPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
      }
    } else {
      for (const postId of (me.saved ?? []).slice(0, 200)) {
        if (seen.has(postId) || (!demo && demoPhotos.has(postId))) continue;
        const row = findPost.get(postId);
        if (!row) continue;
        const raw = JSON.parse(row.data);
        if (excluded.has(raw.authorId) || hidden.get(raw.id)?.has('')) continue;
        seen.add(postId);
        posts.push(projectPost(raw, me.id, excluded, hidden.get(raw.id)));
      }
    }
    return { posts, people: loadPeopleForPosts(posts, excluded, [me.id]) };
  }

  function productDetail(me, key) {
    if (!key || typeof key !== 'string' || key.length > 400) throw new ApiError('Ürün bulunamadı.', 404);
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const directRows = postsByProductKey.all({
      $key: key,
      $excluded: JSON.stringify([...excluded]),
      $demoIds: excludedDemoIds,
    });
    let parsedKey;
    try {
      parsedKey = JSON.parse(key);
    } catch {
      throw new ApiError('Ürün anahtarı geçersiz.');
    }
    const category = Array.isArray(parsedKey) ? parsedKey[0] : undefined;
    const altRows =
      category && categories.includes(category)
        ? searchIndexedNoFts.all({
            $category: category,
            $sub: null,
            $since: null,
            $excluded: JSON.stringify([...excluded]),
            $demoIds: excludedDemoIds,
            $limit: 500,
          })
        : [];
    const byId = new Map();
    for (const row of [...directRows, ...altRows]) {
      if (!byId.has(row.id)) byId.set(row.id, filterPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
    }
    const candidatePosts = [...byId.values()];
    const photos = schema.loadGalleryPhotos({ productKeys: [key], excluded });
    const models = modelIndex({ posts: candidatePosts, photos });
    const page = models.get(key);
    if (!page) {
      return { page: null, photos, people: {} };
    }
    const serialized = serializeModelPage(page, me.id);
    return {
      page: serialized,
      photos,
      people: loadPeopleForPosts(serialized.posts, excluded),
    };
  }

  function modelsForKeys(me, keys) {
    const uniqueKeys = [...new Set(keys)].filter(Boolean);
    if (!uniqueKeys.length) return [];
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const excludedJson = JSON.stringify([...excluded]);
    const byId = new Map();
    const touchedCategories = new Set();
    for (const key of uniqueKeys) {
      for (const row of postsByProductKey.all({ $key: key, $excluded: excludedJson, $demoIds: excludedDemoIds })) {
        if (!byId.has(row.id)) byId.set(row.id, filterPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
      }
      try {
        const parsed = JSON.parse(key);
        if (Array.isArray(parsed) && categories.includes(parsed[0])) touchedCategories.add(parsed[0]);
      } catch {
        /* ignore malformed keys */
      }
    }
    for (const cat of touchedCategories) {
      for (const row of searchIndexedNoFts.all({
        $category: cat,
        $sub: null,
        $since: null,
        $excluded: excludedJson,
        $demoIds: excludedDemoIds,
        $limit: 500,
      })) {
        if (!byId.has(row.id)) byId.set(row.id, filterPost(JSON.parse(row.data), me.id, excluded, hidden.get(row.id)));
      }
    }
    const candidatePosts = [...byId.values()];
    const photos = schema.loadGalleryPhotos({ productKeys: uniqueKeys, excluded });
    const index = modelIndex({ posts: candidatePosts, photos });
    return uniqueKeys.map(k => index.get(k)).filter(Boolean);
  }

  function state(me) {
    const { gallery, ...self } = authStore.decorate(me);
    if (requireAccount && ((!self.account && !guestBrowse) || me.terms?.version !== policyVersion)) {
      return { posts: [], people: {}, photos: [], me: self };
    }
    if (self.account) self.reportHistory = safety.receipts(me.id);
    const excluded = safety.excluded(me);
    const hidden = hiddenContent();
    const posts = allPosts
      .all()
      .map(row => JSON.parse(row.data))
      .filter(post => !excluded.has(post.authorId) && !hidden.get(post.id)?.has('') && (demo || !demoPhotos.has(post.id)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(post => projectPost(post, me.id, excluded, hidden.get(post.id)));
    const people = schema.loadPublicPeople(null, excluded, excludedDemoIds);
    const photos = schema.loadGalleryPhotos({ productKeys: null, excluded });
    if (self.notices) {
      const visible = new Map(posts.map(p => [p.id, p]));
      self.notices = self.notices.filter(
        n =>
          !excluded.has(n.actor) &&
          (n.entryId ? visible.get(n.postId)?.entries.some(entry => entry.id === n.entryId) : !n.postId || visible.has(n.postId)),
      );
    }
    if (self.searches) self.searches = self.searches.map(({ key, filters }) => ({ key, filters }));
    return { posts, people, photos, me: self };
  }

  return {
    hiddenContent,
    entryVisible,
    projectPost,
    feedPage,
    getPost,
    memberProfile,
    memberCollection,
    bootstrap,
    delta,
    search,
    rankings,
    productDetail,
    modelsForKeys,
    state,
  };
}
