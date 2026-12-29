import { categories, normalize, photoPaths, productKey } from '../../shared/model.ts';
import {
  hasEarnedFeaturedBadge,
  resolveCategoryTier,
  TRUST_BADGE_TARGETS,
} from '../../shared/badges.ts';
import { bilingualPath, featureWords } from '../../shared/search.ts';
import { slugifyUsernameBase, USERNAME_MAX } from '../../shared/username.ts';

export const FEED_TIME_EXPR = "COALESCE(CAST(json_extract(data,'$.createdAt') AS INTEGER),0)";
export const CONSULTATION_END_EXPR = "json_extract(data,'$.consultation.endsAt')";
export const AWAITING_RESULT_EXPR = `${CONSULTATION_END_EXPR} IS NOT NULL AND json_extract(data,'$.consultation.notified') IS NULL`;

export function buildSearchDocument(post) {
  const altProducts = (post.entries ?? [])
    .filter(e => e.product)
    .map(e => `${e.brand ?? ''} ${e.product}`);
  const parts = [
    post.product,
    post.brand ?? '',
    bilingualPath(post.category, post.subcategory),
    post.question,
    post.details,
    post.specs ?? '',
    post.contender?.product ?? '',
    post.contender?.brand ?? '',
    post.contender?.specs ?? '',
    ...altProducts,
  ];
  return featureWords(parts.filter(Boolean).join(' '));
}

export function createSchema(database) {
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, token TEXT UNIQUE, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS question_submissions (
      authorId TEXT NOT NULL, submissionId TEXT NOT NULL, postId TEXT NOT NULL, PRIMARY KEY (authorId, submissionId)
    );
    CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, postId TEXT NOT NULL, entryId TEXT, bytes BLOB NOT NULL);
    CREATE INDEX IF NOT EXISTS media_post ON media(postId);
    CREATE TABLE IF NOT EXISTS media_uploads (
      id TEXT PRIMARY KEY,
      ownerId TEXT NOT NULL,
      bytes BLOB NOT NULL,
      storageKey TEXT,
      createdAt INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS media_uploads_owner ON media_uploads(ownerId, createdAt);
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS hidden_content(post TEXT NOT NULL, entry TEXT NOT NULL, PRIMARY KEY(post,entry));
    CREATE INDEX IF NOT EXISTS posts_feed_order ON posts(${FEED_TIME_EXPR} DESC,id DESC);
    CREATE INDEX IF NOT EXISTS posts_consultation_due ON posts(${CONSULTATION_END_EXPR}) WHERE ${AWAITING_RESULT_EXPR};

    CREATE TABLE IF NOT EXISTS post_index (
      postId TEXT PRIMARY KEY,
      authorId TEXT NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL,
      brand TEXT NOT NULL,
      product TEXT NOT NULL,
      productKey TEXT NOT NULL,
      contenderKey TEXT,
      price REAL NOT NULL,
      createdAt INTEGER NOT NULL,
      hasPhotos INTEGER NOT NULL DEFAULT 0,
      isComparison INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS post_index_cat ON post_index(category, subcategory, createdAt DESC);
    CREATE INDEX IF NOT EXISTS post_index_product ON post_index(productKey);
    CREATE INDEX IF NOT EXISTS post_index_contender ON post_index(contenderKey);
    CREATE INDEX IF NOT EXISTS post_index_author ON post_index(authorId);
    CREATE INDEX IF NOT EXISTS post_index_price ON post_index(price);
    CREATE INDEX IF NOT EXISTS post_index_created ON post_index(createdAt DESC, postId DESC);

    CREATE VIRTUAL TABLE IF NOT EXISTS posts_fts USING fts5(
      postId UNINDEXED,
      searchText,
      tokenize = 'unicode61 remove_diacritics 2'
    );

    CREATE TABLE IF NOT EXISTS profile_follows (
      postId TEXT NOT NULL,
      memberId TEXT NOT NULL,
      PRIMARY KEY (postId, memberId)
    );
    CREATE INDEX IF NOT EXISTS profile_follows_member ON profile_follows(memberId);

    CREATE TABLE IF NOT EXISTS profile_saved (
      postId TEXT NOT NULL,
      memberId TEXT NOT NULL,
      PRIMARY KEY (postId, memberId)
    );
    CREATE INDEX IF NOT EXISTS profile_saved_member ON profile_saved(memberId);

    CREATE TABLE IF NOT EXISTS profile_notices (
      postId TEXT NOT NULL,
      memberId TEXT NOT NULL,
      PRIMARY KEY (postId, memberId)
    );
    CREATE INDEX IF NOT EXISTS profile_notices_member ON profile_notices(memberId);

    CREATE TABLE IF NOT EXISTS profile_notice_actors (
      actorId TEXT NOT NULL,
      memberId TEXT NOT NULL,
      PRIMARY KEY (actorId, memberId)
    );
    CREATE INDEX IF NOT EXISTS profile_notice_actors_member ON profile_notice_actors(memberId);

    CREATE TABLE IF NOT EXISTS profile_blocks (
      blockerId TEXT NOT NULL,
      blockedId TEXT NOT NULL,
      PRIMARY KEY (blockerId, blockedId)
    );
    CREATE INDEX IF NOT EXISTS profile_blocks_blocked ON profile_blocks(blockedId);

    CREATE TABLE IF NOT EXISTS profile_watches (
      productKey TEXT NOT NULL,
      threshold REAL NOT NULL,
      memberId TEXT NOT NULL,
      PRIMARY KEY (productKey, memberId)
    );
    CREATE INDEX IF NOT EXISTS profile_watches_lookup ON profile_watches(productKey, threshold);
    CREATE INDEX IF NOT EXISTS profile_watches_member ON profile_watches(memberId);

    CREATE TABLE IF NOT EXISTS profile_owned (
      productKey TEXT NOT NULL,
      memberId TEXT NOT NULL,
      PRIMARY KEY (productKey, memberId)
    );
    CREATE INDEX IF NOT EXISTS profile_owned_member ON profile_owned(memberId);

    CREATE TABLE IF NOT EXISTS profile_searches (
      memberId TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS member_public (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT,
      avatar TEXT,
      gender TEXT,
      age TEXT,
      shareDemographics INTEGER NOT NULL DEFAULT 0,
      pioneer INTEGER NOT NULL DEFAULT 0,
      featuredBadge TEXT
    );

    CREATE TABLE IF NOT EXISTS member_gallery (
      authorId TEXT NOT NULL,
      productKey TEXT NOT NULL,
      image TEXT NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (authorId, image)
    );
    CREATE INDEX IF NOT EXISTS member_gallery_product ON member_gallery(productKey);

    CREATE TABLE IF NOT EXISTS entry_helpful_index (
      postId TEXT NOT NULL,
      entryId TEXT NOT NULL,
      category TEXT NOT NULL,
      postAuthorId TEXT NOT NULL,
      authorId TEXT NOT NULL,
      parentId TEXT,
      parentAuthorId TEXT,
      supporterId TEXT NOT NULL,
      isAlternative INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (postId, entryId, supporterId)
    );
    CREATE INDEX IF NOT EXISTS entry_helpful_author ON entry_helpful_index(authorId, category);
    CREATE INDEX IF NOT EXISTS entry_helpful_post ON entry_helpful_index(postId);

    CREATE TABLE IF NOT EXISTS member_badge_signals (
      memberId TEXT NOT NULL,
      kind TEXT NOT NULL,
      signalKey TEXT NOT NULL,
      postId TEXT NOT NULL,
      entryId TEXT NOT NULL DEFAULT '',
      postAuthorId TEXT NOT NULL,
      PRIMARY KEY (memberId, kind, signalKey, postId)
    );
    CREATE INDEX IF NOT EXISTS member_badge_signals_member ON member_badge_signals(memberId, kind);
    CREATE INDEX IF NOT EXISTS member_badge_signals_post ON member_badge_signals(postId);

    CREATE TABLE IF NOT EXISTS member_post_activity (
      memberId TEXT NOT NULL,
      postId TEXT NOT NULL,
      PRIMARY KEY (memberId, postId)
    );
    CREATE INDEX IF NOT EXISTS member_post_activity_post ON member_post_activity(postId);

    CREATE TABLE IF NOT EXISTS revision_state (
      scope TEXT PRIMARY KEY,
      rev INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO revision_state (scope, rev) VALUES ('feed', 0);

    CREATE TABLE IF NOT EXISTS member_revisions (
      memberId TEXT PRIMARY KEY,
      rev INTEGER NOT NULL DEFAULT 0
    );

    DROP TRIGGER IF EXISTS clean_profile_indexes;
    CREATE TRIGGER clean_profile_indexes AFTER DELETE ON profiles BEGIN
      DELETE FROM profile_follows WHERE memberId = OLD.id;
      DELETE FROM profile_saved WHERE memberId = OLD.id;
      DELETE FROM profile_notices WHERE memberId = OLD.id;
      DELETE FROM profile_notice_actors WHERE memberId = OLD.id OR actorId = OLD.id;
      DELETE FROM profile_blocks WHERE blockerId = OLD.id OR blockedId = OLD.id;
      DELETE FROM profile_watches WHERE memberId = OLD.id;
      DELETE FROM profile_owned WHERE memberId = OLD.id;
      DELETE FROM profile_searches WHERE memberId = OLD.id;
      DELETE FROM member_public WHERE id = OLD.id;
      DELETE FROM member_gallery WHERE authorId = OLD.id;
      DELETE FROM member_post_activity WHERE memberId = OLD.id;
      DELETE FROM member_badge_signals WHERE memberId = OLD.id;
      DELETE FROM member_revisions WHERE memberId = OLD.id;
      DELETE FROM media_uploads WHERE ownerId = OLD.id;
    END;
  `);

  // Safe migration: optional S3 object key & SHA-256 moderation hash columns for media
  const mediaCols = database.prepare('PRAGMA table_info(media)').all();
  if (!mediaCols.some(col => col.name === 'storageKey')) {
    database.exec('ALTER TABLE media ADD COLUMN storageKey TEXT');
  }
  if (!mediaCols.some(col => col.name === 'sha256')) {
    database.exec('ALTER TABLE media ADD COLUMN sha256 TEXT');
  }
  const uploadCols = database.prepare('PRAGMA table_info(media_uploads)').all();
  if (!uploadCols.some(col => col.name === 'sha256')) {
    database.exec('ALTER TABLE media_uploads ADD COLUMN sha256 TEXT');
  }

  // Safe migration: unique username, pioneer flag, and featuredBadge columns on member_public
  const memberPublicCols = database.prepare('PRAGMA table_info(member_public)').all();
  if (!memberPublicCols.some(col => col.name === 'username')) {
    database.exec('ALTER TABLE member_public ADD COLUMN username TEXT');
  }
  if (!memberPublicCols.some(col => col.name === 'pioneer')) {
    database.exec('ALTER TABLE member_public ADD COLUMN pioneer INTEGER NOT NULL DEFAULT 0');
  }
  if (!memberPublicCols.some(col => col.name === 'featuredBadge')) {
    database.exec('ALTER TABLE member_public ADD COLUMN featuredBadge TEXT');
  }
  database.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS member_public_username ON member_public(LOWER(username)) WHERE username IS NOT NULL',
  );

  // Safe migration: isAlternative flag on entry_helpful_index
  const helpfulCols = database.prepare('PRAGMA table_info(entry_helpful_index)').all();
  if (!helpfulCols.some(col => col.name === 'isAlternative')) {
    database.exec('ALTER TABLE entry_helpful_index ADD COLUMN isAlternative INTEGER NOT NULL DEFAULT 0');
  }

  const upsertIndex = database.prepare(`
    INSERT INTO post_index (
      postId, authorId, category, subcategory, brand, product, productKey, contenderKey,
      price, createdAt, hasPhotos, isComparison
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(postId) DO UPDATE SET
      authorId = excluded.authorId,
      category = excluded.category,
      subcategory = excluded.subcategory,
      brand = excluded.brand,
      product = excluded.product,
      productKey = excluded.productKey,
      contenderKey = excluded.contenderKey,
      price = excluded.price,
      createdAt = excluded.createdAt,
      hasPhotos = excluded.hasPhotos,
      isComparison = excluded.isComparison
  `);
  const deleteIndex = database.prepare('DELETE FROM post_index WHERE postId = ?');
  const deleteFts = database.prepare('DELETE FROM posts_fts WHERE postId = ?');
  const insertFts = database.prepare('INSERT INTO posts_fts (postId, searchText) VALUES (?, ?)');
  const clearPostHelpful = database.prepare('DELETE FROM entry_helpful_index WHERE postId = ?');
  const addPostHelpful = database.prepare(`
    INSERT OR IGNORE INTO entry_helpful_index
      (postId, entryId, category, postAuthorId, authorId, parentId, parentAuthorId, supporterId, isAlternative)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const clearPostBadgeSignals = database.prepare('DELETE FROM member_badge_signals WHERE postId = ?');
  const addPostBadgeSignal = database.prepare(`
    INSERT OR IGNORE INTO member_badge_signals
      (memberId, kind, signalKey, postId, entryId, postAuthorId)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const clearPostActivity = database.prepare('DELETE FROM member_post_activity WHERE postId = ?');
  const addPostActivity = database.prepare('INSERT OR IGNORE INTO member_post_activity (memberId, postId) VALUES (?, ?)');

  const clearFollows = database.prepare('DELETE FROM profile_follows WHERE memberId = ?');
  const addFollow = database.prepare('INSERT OR IGNORE INTO profile_follows (postId, memberId) VALUES (?, ?)');
  const clearSaved = database.prepare('DELETE FROM profile_saved WHERE memberId = ?');
  const addSaved = database.prepare('INSERT OR IGNORE INTO profile_saved (postId, memberId) VALUES (?, ?)');
  const clearNotices = database.prepare('DELETE FROM profile_notices WHERE memberId = ?');
  const addNotice = database.prepare('INSERT OR IGNORE INTO profile_notices (postId, memberId) VALUES (?, ?)');
  const clearNoticeActors = database.prepare('DELETE FROM profile_notice_actors WHERE memberId = ?');
  const addNoticeActor = database.prepare('INSERT OR IGNORE INTO profile_notice_actors (actorId, memberId) VALUES (?, ?)');
  const clearBlocks = database.prepare('DELETE FROM profile_blocks WHERE blockerId = ?');
  const addBlock = database.prepare('INSERT OR IGNORE INTO profile_blocks (blockerId, blockedId) VALUES (?, ?)');
  const clearWatches = database.prepare('DELETE FROM profile_watches WHERE memberId = ?');
  const addWatch = database.prepare('INSERT OR REPLACE INTO profile_watches (productKey, threshold, memberId) VALUES (?, ?, ?)');
  const clearOwned = database.prepare('DELETE FROM profile_owned WHERE memberId = ?');
  const addOwned = database.prepare('INSERT OR IGNORE INTO profile_owned (productKey, memberId) VALUES (?, ?)');
  const clearSearchFlag = database.prepare('DELETE FROM profile_searches WHERE memberId = ?');
  const addSearchFlag = database.prepare('INSERT OR IGNORE INTO profile_searches (memberId) VALUES (?)');
  const upsertPublic = database.prepare(`
    INSERT INTO member_public (id, name, username, avatar, gender, age, shareDemographics, pioneer, featuredBadge)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      username = excluded.username,
      avatar = excluded.avatar,
      gender = excluded.gender,
      age = excluded.age,
      shareDemographics = excluded.shareDemographics,
      pioneer = excluded.pioneer,
      featuredBadge = excluded.featuredBadge
  `);
  const queryUsernameOwner = database.prepare(
    'SELECT id FROM member_public WHERE username IS NOT NULL AND LOWER(username) = LOWER(?) LIMIT 1',
  );
  const clearGallery = database.prepare('DELETE FROM member_gallery WHERE authorId = ?');
  const addGallery = database.prepare(
    'INSERT OR REPLACE INTO member_gallery (authorId, productKey, image, data) VALUES (?, ?, ?, ?)',
  );

  const bumpFeedStmt = database.prepare("UPDATE revision_state SET rev = rev + 1 WHERE scope = 'feed'");
  const readFeedRevStmt = database.prepare("SELECT rev FROM revision_state WHERE scope = 'feed'");
  const bumpMemberStmt = database.prepare(`
    INSERT INTO member_revisions (memberId, rev) VALUES (?, 1)
    ON CONFLICT(memberId) DO UPDATE SET rev = rev + 1
  `);
  const readMemberRevStmt = database.prepare('SELECT rev FROM member_revisions WHERE memberId = ?');

  const queryFollowers = database.prepare('SELECT memberId FROM profile_follows WHERE postId = ?');
  const queryBlockers = database.prepare('SELECT blockerId FROM profile_blocks WHERE blockedId = ?');
  const queryWatchers = database.prepare('SELECT memberId FROM profile_watches WHERE productKey = ? AND threshold >= ?');
  const queryOwners = database.prepare(
    'SELECT DISTINCT memberId FROM profile_owned WHERE productKey IN (SELECT value FROM json_each(?))',
  );
  const querySearchMembers = database.prepare('SELECT memberId FROM profile_searches');
  const queryNoticeActorMembers = database.prepare('SELECT memberId FROM profile_notice_actors WHERE actorId = ?');
  const queryPostRefs = database.prepare(`
    SELECT memberId FROM profile_follows WHERE postId = ?
    UNION
    SELECT memberId FROM profile_saved WHERE postId = ?
    UNION
    SELECT memberId FROM profile_notices WHERE postId = ?
  `);
  const queryPostsByMemberActivity = database.prepare(`
    SELECT postId FROM member_post_activity WHERE memberId = ?
    UNION
    SELECT postId FROM post_index WHERE authorId = ?
  `);

  const queryPublicByIds = database.prepare(`
    SELECT id, name, username, avatar, gender, age, shareDemographics, pioneer, featuredBadge
    FROM member_public
    WHERE id IN (SELECT value FROM json_each(?))
  `);
  const queryAllPublic = database.prepare(
    'SELECT id, name, username, avatar, gender, age, shareDemographics, pioneer, featuredBadge FROM member_public',
  );
  const queryHelpfulForAuthors = database.prepare(`
    SELECT eh.authorId, eh.category, eh.postId, eh.entryId, eh.supporterId, eh.isAlternative
    FROM entry_helpful_index eh
    INNER JOIN member_public sup ON sup.id = eh.supporterId
    WHERE eh.authorId IN (SELECT value FROM json_each($ids))
      AND eh.postAuthorId NOT IN (SELECT value FROM json_each($excluded))
      AND eh.supporterId NOT IN (SELECT value FROM json_each($excluded))
      AND eh.postId NOT IN (SELECT value FROM json_each($demoIds))
      AND NOT EXISTS (
        SELECT 1 FROM hidden_content hc
        WHERE hc.post = eh.postId AND (hc.entry = '' OR hc.entry = eh.entryId)
      )
      AND (eh.parentId IS NULL OR (
        COALESCE(eh.parentAuthorId, '') NOT IN (SELECT value FROM json_each($excluded))
        AND NOT EXISTS (
          SELECT 1 FROM hidden_content hc WHERE hc.post = eh.postId AND hc.entry = eh.parentId
        )
      ))
  `);
  const queryBadgeSignalsForMembers = database.prepare(`
    SELECT bs.memberId, bs.kind, bs.signalKey
    FROM member_badge_signals bs
    WHERE bs.memberId IN (SELECT value FROM json_each($ids))
      AND bs.postAuthorId NOT IN (SELECT value FROM json_each($excluded))
      AND bs.postId NOT IN (SELECT value FROM json_each($demoIds))
      AND NOT EXISTS (
        SELECT 1 FROM hidden_content hc
        WHERE hc.post = bs.postId AND (hc.entry = '' OR (bs.entryId != '' AND hc.entry = bs.entryId))
      )
  `);
  const queryGalleryByKeys = database.prepare(`
    SELECT authorId, data
    FROM member_gallery
    WHERE (productKey IN (SELECT value FROM json_each($keys)) OR ($authorId IS NOT NULL AND authorId = $authorId))
      AND authorId NOT IN (SELECT value FROM json_each($excluded))
  `);
  const queryAllGallery = database.prepare(`
    SELECT authorId, data
    FROM member_gallery
    WHERE authorId NOT IN (SELECT value FROM json_each($excluded))
  `);

  function bumpFeedRev() {
    bumpFeedStmt.run();
  }

  function getFeedRev() {
    return readFeedRevStmt.get()?.rev ?? 0;
  }

  function bumpMemberRev(memberId) {
    if (memberId) bumpMemberStmt.run(memberId);
  }

  function getMemberRev(memberId) {
    return memberId ? (readMemberRevStmt.get(memberId)?.rev ?? 0) : 0;
  }

  function syncProfileIndex(member, { bumpRev = true } = {}) {
    if (!member?.id) return;
    const id = member.id;
    upsertPublic.run(
      id,
      member.name ?? 'Yeni üye',
      member.username ?? null,
      member.avatar ?? null,
      member.gender ?? null,
      member.age ?? null,
      member.shareDemographics === true ? 1 : 0,
      member.pioneer === true ? 1 : 0,
      member.featuredBadge ? JSON.stringify(member.featuredBadge) : null,
    );
    clearFollows.run(id);
    for (const postId of member.following ?? []) {
      if (postId) addFollow.run(postId, id);
    }
    clearSaved.run(id);
    for (const postId of member.saved ?? []) {
      if (postId) addSaved.run(postId, id);
    }
    clearNotices.run(id);
    clearNoticeActors.run(id);
    for (const notice of member.notices ?? []) {
      if (notice?.postId) addNotice.run(notice.postId, id);
      if (notice?.actor) addNoticeActor.run(notice.actor, id);
    }
    clearBlocks.run(id);
    for (const blockedId of member.blocked ?? []) {
      if (blockedId) addBlock.run(id, blockedId);
    }
    clearWatches.run(id);
    for (const watch of member.watches ?? []) {
      if (watch?.item && Number.isFinite(watch.threshold)) {
        addWatch.run(productKey(watch.item), watch.threshold, id);
      }
    }
    clearOwned.run(id);
    for (const item of member.owned ?? []) {
      if (item) addOwned.run(productKey(item), id);
    }
    clearGallery.run(id);
    for (const photo of member.gallery ?? []) {
      if (photo?.item && photo?.image) {
        addGallery.run(id, productKey(photo.item), photo.image, JSON.stringify(photo));
      }
    }
    if (member.searches?.length) addSearchFlag.run(id);
    else clearSearchFlag.run(id);
    if (bumpRev) bumpMemberRev(id);
  }

  function followersOf(postId) {
    return queryFollowers.all(postId).map(r => r.memberId);
  }

  function blockersOf(memberId) {
    return queryBlockers.all(memberId).map(r => r.blockerId);
  }

  function watchersOf(key, amount) {
    return queryWatchers.all(key, amount).map(r => r.memberId);
  }

  function ownersOf(keys) {
    const unique = [...new Set(keys)].filter(Boolean);
    if (!unique.length) return [];
    return queryOwners.all(JSON.stringify(unique)).map(r => r.memberId);
  }

  function membersWithSearches() {
    return querySearchMembers.all().map(r => r.memberId);
  }

  function membersReferencingPost(postId) {
    return queryPostRefs.all(postId, postId, postId).map(r => r.memberId);
  }

  function membersWithNoticesFrom(actorId) {
    return queryNoticeActorMembers.all(actorId).map(r => r.memberId);
  }

  function postsTouchedBy(memberId) {
    return queryPostsByMemberActivity.all(memberId, memberId).map(r => r.postId);
  }

  function syncPostIndex(post) {
    const primaryKey = productKey(post);
    const contenderKey = post.contender
      ? productKey({
          category: post.category,
          subcategory: post.subcategory,
          product: post.contender.product,
          brand: post.contender.brand,
        })
      : null;
    const hasPhotos = photoPaths(post).length > 0 || photoPaths(post.contender).length > 0 ? 1 : 0;
    upsertIndex.run(
      post.id,
      post.authorId,
      post.category,
      post.subcategory,
      normalize(post.brand ?? ''),
      normalize(post.product),
      primaryKey,
      contenderKey,
      post.price,
      post.createdAt,
      hasPhotos,
      post.contender ? 1 : 0,
    );
    deleteFts.run(post.id);
    insertFts.run(post.id, buildSearchDocument(post));

    // Sync helpful reactions index for O(K) public profile stats without scanning all posts
    clearPostHelpful.run(post.id);
    const entriesById = new Map((post.entries ?? []).map(e => [e.id, e]));
    for (const entry of post.entries ?? []) {
      if (!entry.helpful?.length) continue;
      const parent = entry.parentId ? entriesById.get(entry.parentId) : undefined;
      const isAlternative = entry.product ? 1 : 0;
      for (const supporterId of entry.helpful) {
        if (!supporterId || supporterId === entry.authorId) continue;
        addPostHelpful.run(
          post.id,
          entry.id,
          post.category,
          post.authorId,
          entry.authorId,
          entry.parentId ?? null,
          parent?.authorId ?? null,
          supporterId,
          isAlternative,
        );
      }
    }

    // Sync trust-badge signals in O(K) indexed table (experience, chosen alternative, price verify, early helper)
    clearPostBadgeSignals.run(post.id);
    if (post.monthReview || (typeof post.experience === 'string' && post.experience.trim().length > 0)) {
      addPostBadgeSignal.run(post.authorId, 'experience', post.id, post.id, '', post.authorId);
    }
    if (post.decision?.kind === 'alternative' && post.decision.entryId) {
      const chosen = entriesById.get(post.decision.entryId);
      if (chosen?.product && chosen.authorId && chosen.authorId !== post.authorId) {
        addPostBadgeSignal.run(
          chosen.authorId,
          'chosen_alt',
          `${post.id}:${chosen.id}`,
          post.id,
          chosen.id,
          post.authorId,
        );
      }
    }
    const priceItems = [
      { item: post, key: primaryKey },
      ...(post.contender && contenderKey ? [{ item: post.contender, key: contenderKey }] : []),
    ];
    for (const { item, key } of priceItems) {
      for (const verifierId of Object.keys(item.priceVerifiers ?? {})) {
        if (!verifierId || verifierId === post.authorId) continue;
        addPostBadgeSignal.run(verifierId, 'price_verify', key, post.id, '', post.authorId);
      }
    }
    // First 3 unique non-author advisers (by earliest vote / ballot / entry timestamp) earn early_help credit
    const earliestByAdviser = new Map();
    const recordAdviser = (memberId, at, entryId = '') => {
      if (!memberId || memberId === post.authorId) return;
      const ts = Number.isFinite(at) ? at : post.createdAt;
      const existing = earliestByAdviser.get(memberId);
      if (!existing) {
        earliestByAdviser.set(memberId, { at: ts, entryId });
      } else {
        const nextEntry = existing.entryId === '' || entryId === '' ? '' : ts < existing.at ? entryId : existing.entryId;
        earliestByAdviser.set(memberId, { at: Math.min(existing.at, ts), entryId: nextEntry });
      }
    };
    for (const [id, vote] of Object.entries(post.votes ?? {})) recordAdviser(id, vote?.at, '');
    for (const round of post.rounds ?? []) {
      for (const [id, vote] of Object.entries(round.votes ?? {})) recordAdviser(id, vote?.at, '');
    }
    for (const [id, ballot] of Object.entries(post.ballots ?? {})) recordAdviser(id, ballot?.at, '');
    for (const entry of post.entries ?? []) recordAdviser(entry.authorId, entry.createdAt ?? post.createdAt, entry.id);
    const earlyAdvisers = [...earliestByAdviser.entries()]
      .sort((a, b) => a[1].at - b[1].at || (a[0] < b[0] ? -1 : 1))
      .slice(0, 3);
    for (const [adviserId, info] of earlyAdvisers) {
      addPostBadgeSignal.run(adviserId, 'early_help', post.id, post.id, info.entryId, post.authorId);
    }

    // Track every member who interacted with this post so login/delete never full-scans posts
    clearPostActivity.run(post.id);
    const actors = new Set([post.authorId]);
    for (const id of Object.keys(post.votes ?? {})) actors.add(id);
    for (const round of post.rounds ?? []) {
      for (const id of Object.keys(round.votes ?? {})) actors.add(id);
    }
    for (const id of Object.keys(post.ratings ?? {})) actors.add(id);
    for (const id of Object.keys(post.ballots ?? {})) actors.add(id);
    for (const item of [post, post.contender]) {
      for (const id of Object.keys(item?.priceVerifiers ?? {})) actors.add(id);
    }
    for (const entry of post.entries ?? []) {
      actors.add(entry.authorId);
      for (const id of entry.helpful ?? []) actors.add(id);
      for (const id of entry.unhelpful ?? []) actors.add(id);
    }
    for (const actorId of actors) {
      if (actorId) addPostActivity.run(actorId, post.id);
    }
  }

  function removePostIndex(postId) {
    deleteIndex.run(postId);
    deleteFts.run(postId);
    clearPostHelpful.run(postId);
    clearPostBadgeSignals.run(postId);
    clearPostActivity.run(postId);
  }

  function findUsernameOwner(normalized) {
    if (!normalized) return null;
    return queryUsernameOwner.get(normalized)?.id ?? null;
  }

  function isUsernameAvailable(normalized, excludeMemberId = null) {
    const owner = findUsernameOwner(normalized);
    return !owner || owner === excludeMemberId;
  }

  function allocateUniqueUsername(baseName, excludeMemberId = null) {
    const base = slugifyUsernameBase(baseName);
    if (isUsernameAvailable(base, excludeMemberId)) return base;
    for (let suffix = 2; suffix < 10_000; suffix++) {
      const suffixText = String(suffix);
      const candidate = `${base.slice(0, USERNAME_MAX - suffixText.length)}${suffixText}`;
      if (isUsernameAvailable(candidate, excludeMemberId)) return candidate;
    }
    const fallback = `${base.slice(0, 12)}_${Math.floor(10000 + Math.random() * 89999)}`;
    return fallback.slice(0, USERNAME_MAX);
  }

  function loadPublicPeople(ids, excluded, demoIdsJson = '[]') {
    const excludedSet = excluded instanceof Set ? excluded : new Set(excluded ?? []);
    let rows;
    if (ids === null) {
      rows = queryAllPublic.all();
    } else {
      const uniqueIds = [...new Set(ids)].filter(Boolean);
      if (!uniqueIds.length) return {};
      rows = queryPublicByIds.all(JSON.stringify(uniqueIds));
    }
    if (!rows.length) return {};

    const people = {};
    const visibleIds = [];
    const rowMeta = new Map();
    for (const row of rows) {
      const visible = !excludedSet.has(row.id);
      if (visible) {
        visibleIds.push(row.id);
        let parsedFeatured;
        if (row.featuredBadge) {
          try {
            parsedFeatured = JSON.parse(row.featuredBadge);
          } catch {}
        }
        rowMeta.set(row.id, { pioneer: row.pioneer === 1, featuredBadge: parsedFeatured });
      }
      people[row.id] = {
        name: row.name,
        ...(visible && row.username ? { username: row.username } : {}),
        helpful: 0,
        avatar: visible ? (row.avatar ?? undefined) : undefined,
        ...(!visible && { profileVisible: false }),
        ...(visible && row.shareDemographics === 1
          ? {
              ...(row.gender ? { gender: row.gender } : {}),
              ...(row.age ? { age: row.age } : {}),
            }
          : {}),
      };
    }

    if (visibleIds.length) {
      const idsJson = JSON.stringify(visibleIds);
      const excludedJson = JSON.stringify([...excludedSet]);
      const helpfulRows = queryHelpfulForAuthors.all({
        $ids: idsJson,
        $excluded: excludedJson,
        $demoIds: demoIdsJson,
      });

      // Group supporters by (authorId, category, postId, entryId)
      const byEntry = new Map();
      for (const row of helpfulRows) {
        const key = `${row.authorId}\0${row.category}\0${row.postId}\0${row.entryId}`;
        let entry = byEntry.get(key);
        if (!entry) {
          entry = {
            authorId: row.authorId,
            category: row.category,
            isAlternative: row.isAlternative === 1,
            supporters: new Set(),
          };
          byEntry.set(key, entry);
        }
        entry.supporters.add(row.supporterId);
      }

      const categoryCredits = new Map();
      const helpfulAltCounts = new Map();
      for (const entry of byEntry.values()) {
        const author = people[entry.authorId];
        const reactions = entry.supporters.size;
        if (!author || !reactions) continue;
        author.helpful += reactions;
        if (entry.isAlternative) {
          helpfulAltCounts.set(entry.authorId, (helpfulAltCounts.get(entry.authorId) ?? 0) + 1);
        }
        if (!categories.includes(entry.category)) continue;
        author.helpfulByCategory ??= {};
        const totals = (author.helpfulByCategory[entry.category] ??= { answers: 0, reactions: 0 });
        totals.answers++;
        totals.reactions += reactions;
        const cKey = `${entry.authorId}\0${entry.category}`;
        const credit = categoryCredits.get(cKey) ?? {
          authorId: entry.authorId,
          category: entry.category,
          answers: 0,
          people: new Set(),
        };
        credit.answers++;
        for (const id of entry.supporters) credit.people.add(id);
        categoryCredits.set(cKey, credit);
      }

      for (const credit of categoryCredits.values()) {
        const author = people[credit.authorId];
        if (!author) continue;
        const distinctPeople = credit.people.size;
        author.categoryPeople ??= {};
        author.categoryPeople[credit.category] = distinctPeople;
        const tier = resolveCategoryTier(credit.answers, distinctPeople);
        if (tier) {
          (author.helpfulBadges ??= []).push(credit.category);
          author.categoryBadges ??= {};
          author.categoryBadges[credit.category] = tier;
        }
      }

      const signalRows = queryBadgeSignalsForMembers.all({
        $ids: idsJson,
        $excluded: excludedJson,
        $demoIds: demoIdsJson,
      });
      const signalsByMember = new Map();
      for (const row of signalRows) {
        let bucket = signalsByMember.get(row.memberId);
        if (!bucket) {
          bucket = {
            experience: new Set(),
            chosen_alt: new Set(),
            price_verify: new Set(),
            early_help: new Set(),
          };
          signalsByMember.set(row.memberId, bucket);
        }
        bucket[row.kind]?.add(row.signalKey);
      }

      for (const memberId of visibleIds) {
        const author = people[memberId];
        const meta = rowMeta.get(memberId);
        const sig = signalsByMember.get(memberId);
        const expCount = sig?.experience.size ?? 0;
        const chosenAltCount = sig?.chosen_alt.size ?? 0;
        const helpfulAltCount = helpfulAltCounts.get(memberId) ?? 0;
        const priceCount = sig?.price_verify.size ?? 0;
        const helperCount = sig?.early_help.size ?? 0;
        const pioneerEarned = Boolean(meta?.pioneer);

        const expEarned = expCount >= TRUST_BADGE_TARGETS.experience;
        const altEarned = chosenAltCount >= 1 || helpfulAltCount >= TRUST_BADGE_TARGETS.alternative;
        const priceEarned = priceCount >= TRUST_BADGE_TARGETS.price;
        const helperEarned = helperCount >= TRUST_BADGE_TARGETS.helper;

        author.badgeProgress = {
          experience: {
            current: Math.min(expCount, TRUST_BADGE_TARGETS.experience),
            target: TRUST_BADGE_TARGETS.experience,
            earned: expEarned,
          },
          alternative: {
            current: altEarned
              ? TRUST_BADGE_TARGETS.alternative
              : Math.min(helpfulAltCount, TRUST_BADGE_TARGETS.alternative),
            target: TRUST_BADGE_TARGETS.alternative,
            earned: altEarned,
          },
          price: {
            current: Math.min(priceCount, TRUST_BADGE_TARGETS.price),
            target: TRUST_BADGE_TARGETS.price,
            earned: priceEarned,
          },
          helper: {
            current: Math.min(helperCount, TRUST_BADGE_TARGETS.helper),
            target: TRUST_BADGE_TARGETS.helper,
            earned: helperEarned,
          },
          pioneer: {
            current: pioneerEarned ? 1 : 0,
            target: TRUST_BADGE_TARGETS.pioneer,
            earned: pioneerEarned,
          },
        };

        const trustBadges = [];
        if (expEarned) trustBadges.push('experience');
        if (altEarned) trustBadges.push('alternative');
        if (priceEarned) trustBadges.push('price');
        if (helperEarned) trustBadges.push('helper');
        if (pioneerEarned) trustBadges.push('pioneer');
        if (trustBadges.length) author.trustBadges = trustBadges;

        if (meta?.featuredBadge && hasEarnedFeaturedBadge(author, meta.featuredBadge)) {
          author.featuredBadge = meta.featuredBadge;
        }
      }
    }

    return people;
  }

  function loadGalleryPhotos({ productKeys, authorId = null, excluded } = {}) {
    const excludedJson = JSON.stringify([...(excluded ?? [])]);
    let rows;
    if (productKeys === null) {
      rows = queryAllGallery.all({ $excluded: excludedJson });
    } else {
      const keys = [...new Set(productKeys ?? [])].filter(Boolean);
      if (!keys.length && !authorId) return [];
      rows = queryGalleryByKeys.all({
        $keys: JSON.stringify(keys),
        $authorId: authorId,
        $excluded: excludedJson,
      });
    }
    return rows.map(row => ({ ...JSON.parse(row.data), authorId: row.authorId }));
  }

  function ensureIndexCurrent(transaction) {
    const postCount = database.prepare('SELECT COUNT(*) AS count FROM posts').get().count;
    const indexCount = database.prepare('SELECT COUNT(*) AS count FROM post_index').get().count;
    const scaleMarker = database.prepare("SELECT 1 FROM metadata WHERE key = 'scale-index-v4'").get();
    if (!scaleMarker || postCount !== indexCount) {
      transaction(() => {
        database.exec(`
          DELETE FROM post_index;
          DELETE FROM posts_fts;
          DELETE FROM entry_helpful_index;
          DELETE FROM member_badge_signals;
          DELETE FROM member_post_activity;
          DELETE FROM profile_follows;
          DELETE FROM profile_saved;
          DELETE FROM profile_notices;
          DELETE FROM profile_notice_actors;
          DELETE FROM profile_blocks;
          DELETE FROM profile_watches;
          DELETE FROM profile_owned;
          DELETE FROM profile_searches;
          DELETE FROM member_public;
          DELETE FROM member_gallery;
        `);
        const profiles = database.prepare('SELECT data FROM profiles').all();
        for (const row of profiles) syncProfileIndex(JSON.parse(row.data), { bumpRev: false });
        const posts = database.prepare('SELECT data FROM posts').all();
        for (const row of posts) syncPostIndex(JSON.parse(row.data));
        database.prepare("INSERT OR IGNORE INTO metadata VALUES ('post-index-v1')").run();
        database.prepare("INSERT OR IGNORE INTO metadata VALUES ('profile-index-v1')").run();
        database.prepare("INSERT OR IGNORE INTO metadata VALUES ('scale-index-v2')").run();
        database.prepare("INSERT OR IGNORE INTO metadata VALUES ('scale-index-v3')").run();
        database.prepare("INSERT OR IGNORE INTO metadata VALUES ('scale-index-v4')").run();
      });
    }
  }

  function buildFtsQuery(raw) {
    const tokens = featureWords(raw).match(/[\p{L}\p{N}]+/gu) ?? [];
    if (!tokens.length) return '';
    return tokens.map(token => `"${token.replace(/"/g, '')}"*`).join(' AND ');
  }

  return {
    syncPostIndex,
    removePostIndex,
    syncProfileIndex,
    followersOf,
    blockersOf,
    watchersOf,
    ownersOf,
    membersWithSearches,
    membersReferencingPost,
    membersWithNoticesFrom,
    postsTouchedBy,
    findUsernameOwner,
    isUsernameAvailable,
    allocateUniqueUsername,
    loadPublicPeople,
    loadGalleryPhotos,
    bumpFeedRev,
    getFeedRev,
    bumpMemberRev,
    getMemberRev,
    ensureIndexCurrent,
    buildFtsQuery,
  };
}
