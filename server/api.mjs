import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import {
  canRespond,
  consultationIsOver,
  consultationResult,
  photoPaths,
  priceLabel,
  productKey,
  productTitle,
} from '../shared/model.ts';
import { policyVersion } from '../shared/policy.ts';
import { isOldPrice } from '../shared/priceFreshness.ts';
import { modelIndex } from '../shared/products.ts';
import { filteredModels } from '../shared/recommendations.ts';
import { validateUsername } from '../shared/username.ts';
import { accounts, ApiError } from './accounts.mjs';
import { adminPanel } from './admin.mjs';
import { supportDiagnostics } from './diagnostics.mjs';
import { legalPages } from './legal.mjs';
import { demoPhotos, maxPhotoBytes, preparePhotoBuffer } from './media.mjs';
import { moderation } from './moderation.mjs';
import { offsiteSettings } from './offsite-backup.mjs';
import { expoPushTransport, pushNotifications } from './push.mjs';
import { questionLinks } from './question-share.mjs';
import { adminAlertTransport } from './recovery-email.mjs';
import { seedData } from './seed.mjs';
import { handleProductAction } from './api/actions-products.mjs';
import {
  handleDeleteQuestion,
  handleEditQuestion,
  handleNewQuestion,
  handlePostLifecycle,
} from './api/actions-questions.mjs';
import { handleMemberAction, handlePostSocialAction } from './api/actions-social.mjs';
import { handleVoteAndPriceAction } from './api/actions-votes.mjs';
import { fetchLinkPreview } from './api/link-preview.mjs';
import {
  applyCorsAndSecurityHeaders,
  clientIp,
  parseCorsOrigins,
  resolveTrustProxy,
} from './api/http-security.mjs';
import { createMediaStore } from './api/media-store.mjs';
import { createImageModerator } from './image-moderation.mjs';
import { createQueries } from './api/queries.mjs';
import { createActionRateLimiter } from './api/rate-limit.mjs';
import { AWAITING_RESULT_EXPR, CONSULTATION_END_EXPR, createSchema } from './api/schema.mjs';
import { price, readBody } from './api/validation.mjs';

export function createApi(
  path,
  {
    demo = false,
    requireAccount = true,
    guestBrowse = process.env.ALINIR_GUEST_BROWSE !== '0' && !process.env.NODE_TEST_CONTEXT,
    allowLegacyState = process.env.NODE_ENV !== 'production' || process.env.ALINIR_ALLOW_LEGACY_STATE === '1',
    pushTransport = expoPushTransport(),
    pushInterval = 15_000,
    consultationInterval = 15_000,
    mailTransport,
    adminAlert = adminAlertTransport(),
    autoHideThreshold,
    mediaStorage,
    imageClassifier,
    linkPreviewFetcher,
    linkPreviewResolver,
    rateLimits = !demo && !process.env.NODE_TEST_CONTEXT,
    trustProxy = resolveTrustProxy(),
    corsOrigins = parseCorsOrigins(),
    admin = {
      key: process.env.ALINIR_ADMIN_KEY,
      origin: process.env.ALINIR_ADMIN_ORIGIN,
      totpSecret: process.env.ALINIR_ADMIN_TOTP_SECRET,
    },
  } = {},
) {
  const database = new DatabaseSync(path);
  const schema = createSchema(database);

  const addProfile = database.prepare('INSERT INTO profiles VALUES (?, ?, ?)');
  const updateProfileStmt = database.prepare('UPDATE profiles SET data = ? WHERE id = ?');
  const updateProfile = {
    run(json, id) {
      updateProfileStmt.run(json, id);
      schema.syncProfileIndex(JSON.parse(json));
    },
  };
  const allProfiles = database.prepare('SELECT data FROM profiles');
  const findProfile = database.prepare('SELECT data FROM profiles WHERE id=?');

  const allPosts = database.prepare('SELECT data FROM posts');
  const dueConsultations = database.prepare(
    `SELECT data FROM posts WHERE ${AWAITING_RESULT_EXPR} AND ${CONSULTATION_END_EXPR}<=? ORDER BY ${CONSULTATION_END_EXPR} LIMIT 32`,
  );
  const hasDueConsultation = database.prepare(
    `SELECT 1 FROM posts WHERE ${AWAITING_RESULT_EXPR} AND ${CONSULTATION_END_EXPR}<=? LIMIT 1`,
  );
  const findPost = database.prepare('SELECT data FROM posts WHERE id = ?');
  const addPost = database.prepare('INSERT INTO posts VALUES (?, ?)');
  const updatePost = database.prepare('UPDATE posts SET data = ? WHERE id = ?');
  const findSubmission = database.prepare(
    'SELECT postId FROM question_submissions WHERE authorId = ? AND submissionId = ?',
  );
  const addSubmission = database.prepare('INSERT INTO question_submissions VALUES (?, ?, ?)');

  let rollbackMediaDeletes;
  function transaction(operation) {
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      database.exec('COMMIT');
      return result;
    } catch (error) {
      database.exec('ROLLBACK');
      rollbackMediaDeletes?.();
      throw error;
    }
  }

  transaction(() => {
    if (!demo) return;
    const marker = database.prepare("INSERT OR IGNORE INTO metadata VALUES ('seed-v1')").run();
    if (!marker.changes) return;
    const { authors, posts } = seedData();
    for (const profile of authors) {
      addProfile.run(profile.id, null, JSON.stringify(profile));
      schema.syncProfileIndex(profile);
    }
    for (const post of posts) {
      addPost.run(post.id, JSON.stringify(post));
      schema.syncPostIndex(post);
    }
  });

  // Legacy decisions did not record a purchase date. Start their waiting period on upgrade.
  transaction(() => {
    if (!database.prepare("INSERT OR IGNORE INTO metadata VALUES ('purchase-dates-v1')").run().changes) return;
    for (const row of allPosts.all()) {
      const post = JSON.parse(row.data);
      if (post.decision && post.decision.kind !== 'passed' && !post.purchasedAt) {
        post.purchasedAt = Date.now();
        updatePost.run(JSON.stringify(post), post.id);
      }
    }
  });

  schema.ensureIndexCurrent(transaction);

  const notifyAdmin = payload => {
    if (!adminAlert) return;
    void Promise.resolve()
      .then(() => adminAlert(payload))
      .catch(error => console.warn('Admin alert email failed:', error instanceof Error ? error.message : 'unknown'));
  };

  const safety = moderation(database, {
    autoHideThreshold,
    duplicateProtection: rateLimits !== false,
    onAutoHide: () => schema.bumpFeedRev(),
    onReport: info => {
      notifyAdmin({
        subject: info.autoHidden ? 'İçerik otomatik gizlendi' : `Yeni şikâyet (${info.reason})`,
        summary: info.autoHidden
          ? `Bir içerik ${info.reportCount} farklı bildirim aldığı için otomatik gizlendi.`
          : `Yeni bir topluluk şikâyeti kaydedildi (${info.reason}).`,
        lines: [
          `Şikâyet ID: ${info.id}`,
          `Neden: ${info.reason}`,
          info.postId ? `Soru ID: ${info.postId}` : '',
          info.entryId ? `Yanıt ID: ${info.entryId}` : '',
          `Şikâyet edilen üye: ${info.subject}`,
        ],
        urgent: info.autoHidden || info.reason === 'unsafe',
      });
    },
  });
  const imageModerator = createImageModerator(database, { classifier: imageClassifier });
  const mediaStore = createMediaStore(database, { externalBackend: mediaStorage, imageModerator });
  rollbackMediaDeletes = mediaStore.discardDeletes;
  const serveLegal = legalPages(database, {
    trustProxy,
    onRequest: reqInfo => {
      notifyAdmin({
        subject: reqInfo.kind === 'deletion' ? 'Yeni hesap silme talebi' : 'Yeni destek/KVKK talebi',
        summary: `Yeni bir ${reqInfo.kind === 'deletion' ? 'hesap silme' : 'destek'} başvurusu alındı.`,
        lines: [`Talep ID: ${reqInfo.id}`, `Tür: ${reqInfo.kind}`],
        urgent: reqInfo.kind === 'deletion',
      });
    },
  });
  const serveSharedQuestion = questionLinks(id => {
    if (safety.hidden(id)) return null;
    const row = findPost.get(id);
    if (!row) return null;
    const post = JSON.parse(row.data);
    if (safety.suspended(post.authorId)) return null;
    const summary = consultationResult(post);
    return {
      category: post.category,
      subcategory: post.subcategory,
      firstTitle: productTitle(post),
      secondTitle: post.contender ? productTitle(post.contender) : undefined,
      price: post.price,
      secondPrice: post.contender?.price,
      question: post.question,
      comparison: summary.comparison,
      firstVotes: summary.first,
      secondVotes: summary.second,
    };
  });
  const diagnostics = supportDiagnostics(database);
  const serveAdmin = adminPanel(database, transaction, admin, {
    mediaStore,
    onContentChanged: schema.bumpFeedRev,
    onMemberChanged: schema.bumpMemberRev,
  });

  let queries;
  const deltaContext = new AsyncLocalStorage();
  const authStore = accounts(
    database,
    transaction,
    me => (deltaContext.getStore() ? queries.bootstrap(me).state : queries.state(me)),
    mailTransport,
    {
      onProfileSaved: schema.syncProfileIndex,
      onPostSaved: schema.syncPostIndex,
      onPostDeleted: schema.removePostIndex,
      postsTouchedBy: schema.postsTouchedBy,
      membersReferencingPost: schema.membersReferencingPost,
      membersWithNoticesFrom: schema.membersWithNoticesFrom,
      onFeedChanged: schema.bumpFeedRev,
      isUsernameAvailable: schema.isUsernameAvailable,
      allocateUniqueUsername: schema.allocateUniqueUsername,
      mediaStore,
      guestBrowse,
    },
  );

  // Backfill unique initial usernames and alpha/beta pioneer flag for existing registered accounts
  const betaPioneer = process.env.ALINIR_BETA_PIONEER !== '0';
  transaction(() => {
    const registeredRows = database
      .prepare(
        `SELECT p.id, p.data, a.email
         FROM profiles p
         INNER JOIN accounts a ON a.id = p.id
         WHERE json_extract(p.data, '$.username') IS NULL
            OR ($betaPioneer = 1 AND json_extract(p.data, '$.pioneer') IS NULL)`,
      )
      .all({ $betaPioneer: betaPioneer ? 1 : 0 });
    for (const row of registeredRows) {
      const member = JSON.parse(row.data);
      let changed = false;
      if (!member.username) {
        const base = member.name && member.name !== 'Yeni üye' ? member.name : (row.email?.split('@')[0] || 'uye');
        member.username = schema.allocateUniqueUsername(base, member.id);
        changed = true;
      }
      if (betaPioneer && member.pioneer === undefined) {
        member.pioneer = true;
        changed = true;
      }
      if (changed) {
        updateProfileStmt.run(JSON.stringify(member), member.id);
        schema.syncProfileIndex(member, { bumpRev: false });
      }
    }
    if (demo) {
      const demoProfiles = database
        .prepare("SELECT id, data FROM profiles WHERE json_extract(data, '$.username') IS NULL")
        .all();
      const seedIds = new Set(seedData().authors.map(a => a.id));
      for (const row of demoProfiles) {
        if (!seedIds.has(row.id)) continue;
        const member = JSON.parse(row.data);
        member.username = schema.allocateUniqueUsername(member.name || member.id, member.id);
        if (betaPioneer && member.pioneer === undefined) member.pioneer = true;
        updateProfileStmt.run(JSON.stringify(member), member.id);
        schema.syncProfileIndex(member, { bumpRev: false });
      }
    }
  });
  queries = createQueries({ database, safety, authStore, demo, requireAccount, guestBrowse, schema });
  const actionLimiter = createActionRateLimiter(rateLimits);

  const push = pushNotifications(database, transaction, {
    transport: pushTransport,
    maySend: job => {
      const row = findProfile.get(job.owner);
      const record = findPost.get(job.post);
      if (!row || !record || safety.hidden(job.post) || !authStore.hasAccount(job.owner) || safety.suspended(job.owner)) {
        return false;
      }
      const member = JSON.parse(row.data);
      const post = JSON.parse(record.data);
      const excluded = safety.excluded(member);
      return (
        member.terms?.version === policyVersion &&
        !excluded.has(job.actor) &&
        !excluded.has(post.authorId) &&
        (job.kind !== 'comment' || member.following?.includes(job.post))
      );
    },
  });

  function completeConsultation(post, member) {
    post.consultation.notified = true;
    if (!member || safety.hidden(post.id) || safety.suspended(member.id)) return;
    const notice = {
      actor: member.id,
      id: randomUUID(),
      postId: post.id,
      text: 'Süreli danışma tamamlandı.',
      read: false,
      createdAt: Date.now(),
      kind: 'consultation',
      result: consultationResult(post),
    };
    member.notices = [notice, ...(member.notices ?? [])].slice(0, 80);
    updateProfile.run(JSON.stringify(member), member.id);
    schema.bumpFeedRev();
    push.enqueue(member.id, notice, 'consultation', productTitle(post));
  }

  function closeConsultations() {
    const now = Date.now();
    if (!hasDueConsultation.get(now)) return;
    transaction(() => {
      for (const { data } of dueConsultations.all(now)) {
        const post = JSON.parse(data);
        const owner = findProfile.get(post.authorId);
        completeConsultation(post, owner && JSON.parse(owner.data));
        updatePost.run(JSON.stringify(post), post.id);
      }
    });
  }

  function notify(
    post,
    actor,
    text,
    recipients = member => member.following?.includes(post.id),
    pushKind,
    kind,
    entryId,
    candidateIds = schema.followersOf(post.id),
  ) {
    const excluded = safety.excluded(JSON.parse(findProfile.get(actor).data));
    const seen = new Set();
    for (const candidateId of candidateIds) {
      if (!candidateId || candidateId === actor || seen.has(candidateId) || excluded.has(candidateId)) continue;
      seen.add(candidateId);
      const row = findProfile.get(candidateId);
      if (!row) continue;
      const member = JSON.parse(row.data);
      if (!recipients(member)) continue;
      const notice = {
        actor,
        id: randomUUID(),
        postId: post.id,
        text: typeof text === 'function' ? text(member) : text,
        read: false,
        createdAt: Date.now(),
        ...(kind && { kind }),
        ...(entryId && { entryId }),
      };
      const previous = member.notices ?? [];
      member.notices = [
        notice,
        ...(kind ? previous.filter(item => item.kind !== kind || item.postId !== post.id) : previous),
      ].slice(0, 80);
      updateProfile.run(JSON.stringify(member), member.id);
      if (pushKind) push.enqueue(member.id, notice, pushKind, productTitle(post));
    }
  }

  function setWatch(member, item, threshold) {
    const key = productKey(item);
    member.watches = (member.watches ?? []).filter(w => productKey(w.item) !== key);
    if (threshold !== null) member.watches.push({ item, threshold: price(threshold) });
  }

  function pricePublished(post, actor, item, amount, observation) {
    const notified = new Set();
    let jobs = 0;
    if (observation?.seenOn && isOldPrice(observation.seenOn)) return notified;
    const key = productKey(item);
    const watcherIds = schema.watchersOf(key, amount);
    if (!watcherIds.length) return notified;
    const excluded = safety.excluded(JSON.parse(findProfile.get(actor).data));
    for (const watcherId of watcherIds) {
      if (watcherId === actor || excluded.has(watcherId)) continue;
      const row = findProfile.get(watcherId);
      if (!row) continue;
      const member = JSON.parse(row.data);
      const match = member.watches?.find(w => productKey(w.item) === key && amount <= w.threshold);
      if (!match) continue;
      notified.add(member.id);
      setWatch(member, item, null);
      const notice = {
        actor,
        id: randomUUID(),
        postId: post.id,
        product: item,
        read: false,
        createdAt: Date.now(),
        text: item.product + ' hedef fiyatına ulaştı · ' + priceLabel(amount),
      };
      member.notices = [notice, ...(member.notices ?? [])].slice(0, 80);
      updateProfile.run(JSON.stringify(member), member.id);
      jobs += push.enqueue(member.id, notice, 'price', productTitle(item));
    }
    if (process.env.ALINIR_PUSH_LOG_DELIVERY === '1') {
      console.info('Price alert routing:', { inApp: notified.size, pushJobs: jobs });
    }
    return notified;
  }

  function checkSearches(actor, postId, keys) {
    const memberIds = schema.membersWithSearches();
    if (!memberIds.length) return;
    const excluded = safety.excluded(actor);
    const members = [];
    for (const memberId of memberIds) {
      if (excluded.has(memberId)) continue;
      const row = findProfile.get(memberId);
      if (!row) continue;
      const member = JSON.parse(row.data);
      if (member.searches?.length) members.push(member);
    }
    if (!members.length) return;
    const touched = queries.modelsForKeys(actor, keys);
    if (!touched.length) return;
    for (const member of members) {
      let changed = false;
      const notices = new Map();
      for (const search of member.searches) {
        for (const page of filteredModels(touched, search.filters)) {
          if (search.seen.includes(page.key)) continue;
          search.seen.push(page.key);
          changed = true;
          if (member.id !== actor.id) {
            notices.set(page.key, {
              actor: actor.id,
              id: randomUUID(),
              postId,
              product: page.item,
              text: 'Takip ettiğin aramaya uygun ürün: ' + page.item.product,
              read: false,
              createdAt: Date.now(),
            });
          }
        }
      }
      if (changed) {
        member.notices = [...notices.values(), ...(member.notices ?? [])].slice(0, 80);
        updateProfile.run(JSON.stringify(member), member.id);
      }
    }
  }

  function makeReply(deltaMode) {
    return (me, meta = {}) => {
      if (!deltaMode) return { state: queries.state(me), ...(meta.extra ?? {}) };
      if (meta.bootstrap) {
        const boot = queries.bootstrap(me);
        return { mode: 'bootstrap', ...boot, ...(meta.extra ?? {}) };
      }
      return queries.delta(me, meta);
    };
  }

  const excludedDemoIds = JSON.stringify(demo ? [] : [...demoPhotos.keys()]);

  function makeActionContext(deltaMode) {
    return {
      database,
      allProfiles,
      findProfile,
      findPost,
      addPost,
      updatePost,
      updateProfile,
      findSubmission,
      addSubmission,
      safety,
      authStore,
      diagnostics,
      mediaStore,
      schema,
      excludedDemoIds,
      state: me => queries.state(me),
      reply: makeReply(deltaMode),
      entryVisible: (post, entry, excluded) => queries.entryVisible(post, entry, excluded),
      completeConsultation,
      pricePublished,
      notify,
      setWatch,
      checkSearches,
    };
  }

  function act(me, action, uploads, secondUploads, deltaMode = false) {
    const actionContext = makeActionContext(deltaMode);
    const memberResult = handleMemberAction(actionContext, me, action, uploads);
    if (memberResult) return memberResult;

    const productResult = handleProductAction(actionContext, me, action, uploads);
    if (productResult) return productResult;

    if (action.type === 'question') {
      return handleNewQuestion(actionContext, me, action, uploads, secondUploads);
    }

    const row = typeof action.postId === 'string' && findPost.get(action.postId);
    if (!row || (!demo && demoPhotos.has(action.postId))) throw new ApiError('Soru bulunamadı.', 404);
    const post = JSON.parse(row.data);
    const excluded = safety.excluded(me);
    if (
      safety.hidden(post.id) ||
      excluded.has(post.authorId) ||
      (action.entryId &&
        (safety.hidden(post.id, action.entryId) ||
          post.entries.some(e => e.id === action.entryId && excluded.has(e.authorId))))
    ) {
      throw new ApiError('Soru bulunamadı.', 404);
    }
    const owner = post.authorId === me.id;
    const matches = canRespond(post, me);

    if (action.type === 'deleteQuestion') return handleDeleteQuestion(actionContext, me, post, owner);
    if (action.type === 'editQuestion') {
      return handleEditQuestion(actionContext, me, post, owner, action, uploads, secondUploads);
    }

    if (['vote', 'voteReason', 'defer', 'target', 'reprice'].includes(action.type)) {
      if (post.contender) throw new ApiError('Bu soruda iki üründen birini seç.');
      if ((action.round ?? 0) !== (post.rounds?.length ?? 0)) {
        throw new ApiError('Fiyat değişti. Güncel fiyatı kontrol edip tekrar dene.', 409);
      }
    }
    const now = Date.now();
    const closed = consultationIsOver(post, now);
    if (closed && ['vote', 'voteReason', 'defer', 'target', 'ballot'].includes(action.type)) {
      throw new ApiError('Bu danışmanın oylaması sona erdi.', 409);
    }

    const socialResult = handlePostSocialAction(actionContext, me, post, matches, excluded, action, uploads);
    if (socialResult.handled) {
      if (socialResult.response) return socialResult.response;
    } else if (!handleVoteAndPriceAction(actionContext, me, post, owner, matches, closed, now, action, uploads)) {
      if (!handlePostLifecycle(actionContext, me, post, owner, action, uploads)) {
        throw new ApiError('İşlem tanınmadı.');
      }
    }

    updatePost.run(JSON.stringify(post), post.id);
    schema.syncPostIndex(post);
    if (['reprice', 'decision', 'experience', 'monthReview'].includes(action.type)) {
      schema.bumpFeedRev();
    } else {
      schema.bumpMemberRev(me.id);
      schema.bumpMemberRev(post.authorId);
      for (const followerId of schema.followersOf(post.id)) schema.bumpMemberRev(followerId);
    }
    if (action.type === 'rating' || action.type === 'reprice') checkSearches(me, post.id, [productKey(post)]);
    if (action.type === 'entry' && post.entries.at(-1)?.product) {
      const e = post.entries.at(-1);
      checkSearches(me, post.id, [productKey({ ...post, product: e.product, brand: e.brand })]);
    }
    return actionContext.reply(me, { postId: post.id });
  }

  const instanceId = randomUUID();
  const photoActions = new Set([
    'question',
    'editQuestion',
    'entry',
    'ballot',
    'monthReview',
    'experience',
    'profile',
    'gallery',
  ]);
  let photoWorkers = 0;

  function createRateLimiter(maxPerMinute) {
    const buckets = new Map();
    const MAX_KEYS = 20_000;
    let clearAt = 0;
    return address => {
      const now = Date.now();
      if (now >= clearAt || buckets.size > MAX_KEYS) {
        for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
        if (buckets.size > MAX_KEYS) {
          const excess = buckets.size - MAX_KEYS;
          let n = 0;
          for (const key of buckets.keys()) {
            buckets.delete(key);
            if (++n >= excess) break;
          }
        }
        clearAt = now + 60_000;
      }
      let bucket = buckets.get(address);
      if (!bucket || bucket.until <= now) {
        bucket = { count: 0, until: now + 60_000 };
        buckets.set(address, bucket);
      }
      return ++bucket.count <= maxPerMinute;
    };
  }

  const allowGuest = createRateLimiter(240);
  const allowPreview = createRateLimiter(20);

  function enforceReadLimit(memberId, kind, response) {
    const limitCheck = actionLimiter.check(memberId, kind);
    if (!limitCheck.allowed) {
      response.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
      throw new ApiError('Çok hızlı işlem yapıyorsun. Biraz bekleyip tekrar dene.', 429);
    }
  }

  function checkActionAccess(me, action, publishing) {
    if (requireAccount && action.type !== 'account' && action.type !== 'acceptTerms' && !authStore.hasAccount(me.id)) {
      throw new ApiError('Devam etmek için giriş yap veya hesap aç.', 403);
    }
    if (publishing && me.terms?.version !== policyVersion) {
      throw new ApiError('Devam etmek için güncel sözleşmeyi incele.', 428);
    }
    if (publishing && safety.suspended(me.id)) {
      throw new ApiError('Hesap kısıtlandı. Destek üzerinden itiraz edebilirsin.', 403);
    }
  }

  function requireReadAccess(token) {
    const me = authStore.identity(token);
    if (requireAccount && !guestBrowse && !authStore.hasAccount(me.id)) {
      throw new ApiError('Devam etmek için giriş yap veya hesap aç.', 403);
    }
    if (requireAccount && me.terms?.version !== policyVersion) {
      throw new ApiError('Devam etmek için güncel sözleşmeyi incele.', 428);
    }
    return me;
  }

  function requireWriteAccount(token) {
    const me = authStore.identity(token);
    if (requireAccount && !authStore.hasAccount(me.id)) {
      throw new ApiError('Devam etmek için giriş yap veya hesap aç.', 403);
    }
    if (requireAccount && me.terms?.version !== policyVersion) {
      throw new ApiError('Devam etmek için güncel sözleşmeyi incele.', 428);
    }
    return me;
  }

  const externalRevision = database.prepare('SELECT data_version AS external FROM pragma_data_version');
  const readiness = database.prepare('SELECT key FROM metadata LIMIT 1');

  function buildEtag(me, token, request) {
    const feedRev = schema.getFeedRev();
    const memberRev = schema.getMemberRev(me.id);
    const external = externalRevision.get().external;
    const region =
      request.headers['cf-ipcountry'] ??
      request.headers['cloudfront-viewer-country'] ??
      request.headers['x-vercel-ip-country'] ??
      '';
    const { price: p, comment: c, consultation: cons } = push.preferences(token);
    return (
      '"' +
      instanceId +
      '-' +
      me.id +
      '-f' +
      feedRev +
      '-m' +
      memberRev +
      '-' +
      external +
      '-' +
      +p +
      +c +
      Number(!!cons) +
      '-' +
      (/^[A-Z]{2}$/.test(region) ? region : '') +
      '"'
    );
  }

  const server = createServer({ requestTimeout: 90_000, headersTimeout: 15_000 }, async (request, response) => {
    const endpoint = request.url?.split('?')[0];
    if (endpoint === '/admin' || endpoint?.startsWith('/admin/')) {
      if (!serveAdmin) return response.writeHead(404).end();
      try {
        return await serveAdmin(request, response);
      } catch (error) {
        if (!(error instanceof ApiError)) console.error('Admin operation failed', error.message);
        return response
          .writeHead(error instanceof ApiError ? error.status : 500, { 'Content-Type': 'text/plain; charset=utf-8' })
          .end(error instanceof ApiError ? error.message : 'İşlem tamamlanamadı.');
      }
    }
    applyCorsAndSecurityHeaders(request, response, { corsOrigins, trustProxy });
    response.setHeader('Content-Type', 'application/json; charset=utf-8');

    function send(code, body) {
      const meTarget = body?.state?.me ?? body?.me;
      if (meTarget) {
        const region =
          request.headers['cf-ipcountry'] ??
          request.headers['cloudfront-viewer-country'] ??
          request.headers['x-vercel-ip-country'];
        if (typeof region === 'string' && /^[A-Z]{2}$/.test(region) && region !== 'XX') body.country = region;
        if (meTarget.account) {
          meTarget.pushReady = push.ready;
          const token = body.token ?? /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
          meTarget.pushPreferences = push.preferences(token);
        }
      }
      response.writeHead(code).end(body === undefined ? undefined : JSON.stringify(body));
    }

    try {
      const auth = request.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/);
      if (await serveSharedQuestion(request, response)) return;
      if (endpoint?.startsWith('/legal/') && (await serveLegal(request, response))) return;
      if (request.method === 'OPTIONS') return send(204);

      const mediaRequest =
        request.method === 'GET' && (endpoint?.startsWith('/media/') || endpoint?.startsWith('/demo-photo/'));
      let mediaExcluded;
      if (mediaRequest && (auth || requireAccount)) {
        if (!auth) throw new ApiError('Oturum bulunamadı.', 401);
        const viewer = requireReadAccess(auth[1]);
        mediaExcluded = safety.excluded(viewer);
      }

      if (request.method === 'GET' && endpoint?.startsWith('/media/')) {
        const mediaId = endpoint.slice(7);
        const meta = mediaStore.readPhotoMeta(mediaId);
        if (!meta) throw new ApiError('Görsel bulunamadı.', 404);
        const post = meta.postId.startsWith('member:') ? undefined : findPost.get(meta.postId);
        if (post) {
          const p = JSON.parse(post.data);
          const ballot =
            meta.entryId === 'ballot' &&
            Object.entries(p.ballots ?? {}).find(([, b]) => photoPaths(b).includes(endpoint));
          const entry = p.entries.find(e => e.id === meta.entryId);
          const owner = ballot && ballot[0];
          if (
            safety.hidden(p.id) ||
            (meta.entryId && safety.hidden(p.id, meta.entryId)) ||
            (entry && !queries.entryVisible(p, entry, mediaExcluded)) ||
            safety.suspended(p.authorId) ||
            mediaExcluded?.has(p.authorId) ||
            (owner && (safety.suspended(owner) || mediaExcluded?.has(owner)))
          ) {
            throw new ApiError('Görsel bulunamadı.', 404);
          }
        } else if (
          !meta.postId.startsWith('member:') ||
          safety.suspended(meta.postId.slice(7)) ||
          mediaExcluded?.has(meta.postId.slice(7))
        ) {
          throw new ApiError('Görsel bulunamadı.', 404);
        }
        const etag = `"media-${mediaId}"`;
        const cacheHeaders = {
          ETag: etag,
          'Cache-Control': 'private, max-age=86400, immutable',
          'X-Content-Type-Options': 'nosniff',
        };
        if (request.headers['if-none-match'] === etag) {
          response.writeHead(304, cacheHeaders);
          return response.end();
        }
        const mediaQuery = new URL(request.url, 'http://localhost').searchParams;
        if (meta.storageKey && mediaQuery.get('proxy') !== '1') {
          const signed = mediaStore.signedUrl(meta.storageKey, 900);
          if (signed) {
            response.writeHead(302, {
              Location: signed,
              ETag: etag,
              'Cache-Control': 'private, max-age=600',
              'Referrer-Policy': 'no-referrer',
              'X-Content-Type-Options': 'nosniff',
            });
            return response.end();
          }
        }
        const item = await mediaStore.readPhoto(mediaId);
        if (!item) throw new ApiError('Görsel bulunamadı.', 404);
        response.writeHead(200, { 'Content-Type': 'image/jpeg', ...cacheHeaders });
        return response.end(item.bytes);
      }

      if (demo && request.method === 'GET' && endpoint?.startsWith('/demo-photo/')) {
        const id = endpoint.slice(12);
        const file = demoPhotos.get(id);
        const record = findPost.get(id);
        if (!file || !record || safety.hidden(id) || mediaExcluded?.has(JSON.parse(record.data).authorId)) {
          throw new ApiError('Görsel bulunamadı.', 404);
        }
        const etag = `"demo-${id}"`;
        const cacheHeaders = {
          ETag: etag,
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        };
        if (request.headers['if-none-match'] === etag) {
          response.writeHead(304, cacheHeaders);
          return response.end();
        }
        const bytes = await readFile(new URL('../assets/' + file, import.meta.url));
        response.writeHead(200, { 'Content-Type': file.endsWith('.jpg') ? 'image/jpeg' : 'image/png', ...cacheHeaders });
        return response.end(bytes);
      }

      if (endpoint === '/health' && request.method === 'GET') {
        try {
          readiness.get();
        } catch {
          return send(503, { ok: false });
        }
        let backupOffsite = false;
        try {
          backupOffsite = Boolean(offsiteSettings());
        } catch {
          backupOffsite = false;
        }
        return send(200, {
          ok: true,
          mediaStorage: mediaStore.externalEnabled ? 's3' : 'sqlite',
          emailRecovery: authStore.emailRecoveryReady,
          pushEnabled: Boolean(pushTransport),
          backupOffsite,
          guestBrowse: Boolean(guestBrowse),
          adminAlerts: Boolean(adminAlert),
          imageModeration: imageModerator.mode,
        });
      }

      if (endpoint === '/session' && request.method === 'POST') {
        if (!allowGuest(clientIp(request, trustProxy))) {
          response.setHeader('Retry-After', '60');
          throw new ApiError('Bir dakika sonra tekrar dene.', 429);
        }
        return send(201, transaction(authStore.guest));
      }

      if (endpoint === '/auth/google/callback' && request.method === 'GET') {
        const result = await authStore.callback(new URL(request.url, 'http://localhost'));
        if (result.redirectUrl) {
          response.writeHead(302, {
            Location: result.redirectUrl,
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
          });
          return response.end();
        }
        response.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return response.end(result.text);
      }

      if (!auth) throw new ApiError('Oturum bulunamadı.', 401);
      const parsedUrl = new URL(request.url, 'http://localhost');

      if (endpoint === '/media/upload' && request.method === 'POST') {
        const me = requireWriteAccount(auth[1]);
        if (safety.suspended(me.id)) {
          throw new ApiError('Hesap kısıtlandı. Destek üzerinden itiraz edebilirsin.', 403);
        }
        const limitCheck = actionLimiter.check(me.id, 'mutation');
        if (!limitCheck.allowed) {
          response.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
          throw new ApiError('Çok hızlı işlem yapıyorsun. Biraz bekleyip tekrar dene.', 429);
        }
        if (photoWorkers >= 4) throw new ApiError('Fotoğraf yükleme yoğun. Biraz sonra tekrar dene.', 503);
        const declared = Number(request.headers['content-length']);
        if (declared > maxPhotoBytes) throw new ApiError('En fazla 6 MB boyutunda bir fotoğraf seç.', 413);
        photoWorkers++;
        try {
          const chunks = [];
          let total = 0;
          for await (const chunk of request) {
            total += chunk.length;
            if (total > maxPhotoBytes) throw new ApiError('En fazla 6 MB boyutunda bir fotoğraf seç.', 413);
            chunks.push(chunk);
          }
          const jpeg = await preparePhotoBuffer(Buffer.concat(chunks));
          const uploadId = await mediaStore.createBinaryUpload(me.id, jpeg);
          return send(201, { uploadId });
        } finally {
          photoWorkers--;
        }
      }

      if (endpoint === '/username-available' && request.method === 'GET') {
        const me = authStore.identity(auth[1]);
        const limitCheck = actionLimiter.check(me.id, 'interactive');
        if (!limitCheck.allowed) {
          response.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
          throw new ApiError('Çok hızlı işlem yapıyorsun. Biraz bekleyip tekrar dene.', 429);
        }
        const checked = validateUsername(parsedUrl.searchParams.get('u') ?? '');
        if (!checked.ok) {
          return send(200, { available: false, normalized: checked.normalized, reason: checked.message });
        }
        const available = schema.isUsernameAvailable(checked.normalized, me.id);
        return send(200, {
          available,
          normalized: checked.normalized,
          ...(available ? {} : { reason: 'Bu kullanıcı adı zaten alınmış.' }),
        });
      }

      if (endpoint === '/bootstrap' && request.method === 'GET') {
        const me = authStore.identity(auth[1]);
        enforceReadLimit(me.id, 'readLight', response);
        const tag = buildEtag(me, auth[1], request);
        response.setHeader('ETag', tag);
        if (request.headers['if-none-match'] === tag) return send(304);
        return send(200, queries.bootstrap(me, parsedUrl.searchParams));
      }

      if (endpoint === '/feed' && request.method === 'GET') {
        const me = requireReadAccess(auth[1]);
        enforceReadLimit(me.id, 'readLight', response);
        return send(200, queries.feedPage(me, parsedUrl.searchParams));
      }

      if (endpoint?.startsWith('/posts/') && request.method === 'GET') {
        const me = requireReadAccess(auth[1]);
        enforceReadLimit(me.id, 'readLight', response);
        const postId = decodeURIComponent(endpoint.slice(7));
        return send(200, queries.getPost(me, postId));
      }

      if (endpoint?.startsWith('/members/') && request.method === 'GET') {
        const me = requireReadAccess(auth[1]);
        enforceReadLimit(me.id, 'readHeavy', response);
        const memberId = decodeURIComponent(endpoint.slice(9));
        return send(200, queries.memberProfile(me, memberId));
      }

      if (endpoint === '/me/posts' && request.method === 'GET') {
        const me = requireWriteAccount(auth[1]);
        enforceReadLimit(me.id, 'readLight', response);
        return send(200, queries.memberCollection(me, parsedUrl.searchParams.get('kind')));
      }

      if (endpoint === '/search' && request.method === 'GET') {
        const me = requireReadAccess(auth[1]);
        enforceReadLimit(me.id, 'readHeavy', response);
        return send(200, queries.search(me, parsedUrl.searchParams));
      }

      if (endpoint === '/rankings' && request.method === 'GET') {
        const me = requireReadAccess(auth[1]);
        enforceReadLimit(me.id, 'readHeavy', response);
        return send(200, queries.rankings(me, parsedUrl.searchParams));
      }

      if (endpoint === '/products/detail' && request.method === 'GET') {
        const me = requireReadAccess(auth[1]);
        enforceReadLimit(me.id, 'readHeavy', response);
        return send(200, queries.productDetail(me, parsedUrl.searchParams.get('key')));
      }

      if (endpoint === '/sync' && request.method === 'GET') {
        const me = authStore.identity(auth[1]);
        enforceReadLimit(me.id, 'readLight', response);
        const tag = buildEtag(me, auth[1], request);
        response.setHeader('ETag', tag);
        if (request.headers['if-none-match'] === tag) return send(304);
        const unread =
          (me.notices?.filter(n => !n.read).length ?? 0) +
          (authStore.hasAccount(me.id) ? safety.unreadReceiptsCount(me.id) : 0);
        return send(200, {
          revision: tag,
          feedRev: schema.getFeedRev(),
          memberRev: schema.getMemberRev(me.id),
          unread,
        });
      }

      if (endpoint === '/link-preview' && request.method === 'POST') {
        const me = requireWriteAccount(auth[1]);
        if (safety.suspended(me.id)) {
          throw new ApiError('Hesap kısıtlandı. Destek üzerinden itiraz edebilirsin.', 403);
        }
        if (!allowPreview(me.id)) {
          response.setHeader('Retry-After', '60');
          throw new ApiError('Bir dakika sonra tekrar dene.', 429);
        }
        const body = await readBody(request, { maxBytes: 16 * 1024 });
        if (typeof body.url !== 'string' || !body.url.trim() || body.url.length > 600) {
          throw new ApiError('Ürün bağlantısı https:// veya http:// ile başlamalı.');
        }
        const preview = await fetchLinkPreview(body.url.trim(), {
          fetcher: linkPreviewFetcher,
          resolver: linkPreviewResolver,
        });
        return send(200, { preview });
      }

      if (endpoint === '/state' && request.method === 'GET') {
        if (!allowLegacyState) {
          throw new ApiError('Bu uç artık kullanılmıyor. Lütfen uygulamayı güncelle.', 410);
        }
        const me = authStore.identity(auth[1]);
        enforceReadLimit(me.id, 'readHeavy', response);
        const tag = buildEtag(me, auth[1], request);
        response.setHeader('ETag', tag);
        if (request.headers['if-none-match'] === tag) return send(304);
        return send(200, { state: queries.state(me) });
      }

      if (endpoint === '/action' && request.method === 'POST') {
        authStore.identity(auth[1]);
        const action = await readBody(request, {
          maxBytes: 32 * 1024 * 1024,
          softLimitBytes: 256 * 1024,
          allowLargeStream: prefix => {
            const typeMatch = /"type"\s*:\s*"([^"]+)"/.exec(prefix);
            if (typeMatch) return photoActions.has(typeMatch[1]);
            return /"(?:question|entry|photos?|contenderPhotos?|profile)"\s*:/.test(prefix);
          },
          validateLargeBody: body => photoActions.has(body.type),
        });
        const me = authStore.identity(auth[1]);
        const deltaMode = request.headers['x-alinir-mode'] === 'delta';
        const publishing =
          ![
            'account',
            'acceptTerms',
            'report',
            'block',
            'readNotices',
            'removeGallery',
            'pushDevice',
            'diagnosticsPreference',
            'bugReport',
            'crashDiagnostic',
          ].includes(action.type) ||
          (action.type === 'account' &&
            ['register', 'googleStart', 'googleFinish', 'appleStart', 'appleFinish'].includes(action.op));
        checkActionAccess(me, action, publishing);
        const limitCheck = actionLimiter.check(me.id, action.type);
        if (!limitCheck.allowed) {
          response.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
          throw new ApiError('Çok hızlı işlem yapıyorsun. Biraz bekleyip tekrar dene.', 429);
        }
        if (publishing) safety.screen(action, me.id);
        if (action.type === 'pushDevice') {
          if (!authStore.hasAccount(me.id) || me.terms?.version !== policyVersion || safety.suspended(me.id)) {
            throw new ApiError('Devam etmek için giriş yap veya hesap aç.', 403);
          }
          return send(
            200,
            transaction(() => {
              const member = authStore.identity(auth[1]);
              push.subscribe(auth[1], action);
              return deltaMode ? queries.delta(member) : { state: queries.state(member) };
            }),
          );
        }
        if (action.type === 'editQuestion') {
          const savedQuestion = typeof action.postId === 'string' && findPost.get(action.postId);
          if (!savedQuestion) throw new ApiError('Soru bulunamadı.', 404);
          if (JSON.parse(savedQuestion.data).authorId !== me.id) {
            throw new ApiError('Bu işlemi yalnızca soru sahibi yapabilir.', 403);
          }
        }
        const drafting = action.type === 'question' || action.type === 'editQuestion';
        const input = drafting ? action.question : action.type === 'entry' ? action.entry : action;
        const hasPhotos =
          photoActions.has(action.type) &&
          (input?.photo !== undefined ||
            input?.photos !== undefined ||
            (drafting && input?.contender && (input.contenderPhotos !== undefined || input.contenderPhoto !== undefined)));
        let uploads = [];
        let secondUploads = [];
        if (hasPhotos) {
          if (photoWorkers >= 4) throw new ApiError('Fotoğraf yükleme yoğun. Biraz sonra tekrar dene.', 503);
          photoWorkers++;
          try {
            uploads = await mediaStore.prepareMixedPhotos(me.id, input.photos, input.photo);
            if (drafting && input.contender) {
              secondUploads = await mediaStore.prepareMixedPhotos(
                me.id,
                input.contenderPhotos,
                input.contenderPhoto,
              );
            }
          } finally {
            photoWorkers--;
          }
        }
        const result =
          action.type === 'account'
            ? await deltaContext.run(deltaMode, async () => {
                const reply = await authStore.handle(action, auth[1], clientIp(request, trustProxy));
                return deltaMode ? { mode: 'bootstrap', ...reply } : reply;
              })
            : transaction(() => {
                const member = authStore.identity(auth[1]);
                if (hasPhotos) checkActionAccess(member, action, publishing);
                return act(member, action, uploads, secondUploads, deltaMode);
              });
        await mediaStore.flushDeletes();
        return send(200, result);
      }
      throw new ApiError('Sayfa bulunamadı.', 404);
    } catch (error) {
      if (!(error instanceof ApiError)) console.error(error);
      send(error instanceof ApiError ? error.status : 500, {
        message: error instanceof ApiError ? error.message : 'Bir sorun oluştu. Tekrar dene.',
      });
    }
  });

  let appleRevocations;
  let pushTimer;
  let consultationTimer;
  server.once('listening', () => {
    const closeDue = () => {
      try {
        closeConsultations();
      } catch (error) {
        console.error('Consultation closing unavailable:', error.message);
      }
    };
    closeDue();
    consultationTimer = setInterval(closeDue, consultationInterval).unref();
  });
  if (push.ready) {
    server.once('listening', () => {
      const drain = () => void push.drain().catch(error => console.error('Push queue unavailable:', error.message));
      drain();
      pushTimer = setInterval(drain, pushInterval).unref();
    });
  }
  if (authStore.appleReady) {
    const retry = () => void authStore.revokeDeletedAppleAccounts().catch(() => {});
    server.once('listening', () => {
      retry();
      appleRevocations = setInterval(retry, 60_000).unref();
    });
  }
  server.once('close', () => {
    clearInterval(appleRevocations);
    clearInterval(pushTimer);
    clearInterval(consultationTimer);
    database.close();
  });
  return server;
}
