import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { policyVersion } from '../shared/policy.ts';
import { productKey } from '../shared/model.ts';
import { OAuth2Client } from 'google-auth-library';
import { createApi } from './api.mjs';
import {
  clientIp,
  parseCorsOrigins,
  resolveTrustProxy,
  safeGoogleRedirect,
} from './api/http-security.mjs';
import { extractLinkFromInput, fetchLinkPreview, isPrivateIp, parseProductHtml } from './api/link-preview.mjs';
import { presignS3GetUrl } from './api/media-store.mjs';
import { migrateMediaToS3 } from './api/media-migration.mjs';
import { auditProdConfig } from './api/prod-check.mjs';
import { offsiteSettings } from './offsite-backup.mjs';
import { recoveryEmailTransport, renderRecoveryEmail } from './recovery-email.mjs';

// Valid 1x1 PNG base64
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function startServer(options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'alinir-enhanced-'));
  const dbPath = join(dir, 'test.sqlite');
  const server = createApi(dbPath, { demo: false, requireAccount: true, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
    const res = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = text;
    }
    return { status: res.status, headers: res.headers, body: json };
  }

  async function registerUser(name, email) {
    const sess = await api('/session', { method: 'POST' });
    let token = sess.body.token;
    await api('/action', {
      method: 'POST',
      token,
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });
    const reg = await api('/action', {
      method: 'POST',
      token,
      body: { type: 'account', op: 'register', email, password: 'TestPassword123!', name },
    });
    assert.equal(reg.status, 200);
    token = reg.body.token;
    return { token, id: reg.body.state.me.id };
  }

  return {
    dir,
    dbPath,
    baseUrl,
    server,
    api,
    registerUser,
    async close() {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test('SQLite FTS5 /search, /posts/:id, /products/detail, /rankings and /sync work end-to-end', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('Alice', 'alice@example.com');
    const bob = await env.registerUser('Bob', 'bob@example.com');
    const carol = await env.registerUser('Carol', 'carol@example.com');
    const dave = await env.registerUser('Dave', 'dave@example.com');

    // Create two questions in different categories
    const q1 = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      body: {
        type: 'question',
        question: {
          product: 'WH-1000XM5',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 11500,
          question: 'Sony WH-1000XM5 bu fiyata alınır mı?',
          details: 'Ofiste aktif gürültü engelleme için kullanacağım.',
          specs: 'ANC · Bluetooth · 30 saat pil',
          audience: {},
        },
      },
    });
    assert.equal(q1.status, 200);
    const post1Id = q1.body.createdId;

    const q2 = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      body: {
        type: 'question',
        question: {
          product: 'Quencher Termos',
          brand: 'Stanley',
          category: 'Spor ve Outdoor',
          subcategory: 'Termos',
          price: 1850,
          question: 'Stanley termos alınır mı?',
          details: 'Gün boyu soğuk su için.',
          specs: '1.18L · Çelik',
          audience: {},
        },
      },
    });
    assert.equal(q2.status, 200);

    // 1. FTS5 search with Turkish diacritics stripped & English alias
    const ftsTr = await env.api('/search?q=kulaklik', { token: bob.token });
    assert.equal(ftsTr.status, 200);
    assert.equal(ftsTr.body.totalPosts, 1);
    assert.equal(ftsTr.body.posts[0].id, post1Id);

    const ftsEn = await env.api('/search?q=headphones', { token: bob.token });
    assert.equal(ftsEn.status, 200);
    assert.equal(ftsEn.body.totalPosts, 1);
    assert.equal(ftsEn.body.posts[0].product, 'WH-1000XM5');

    // Budget phrase inside search query
    const ftsBudget = await env.api('/search?q=2000%20TL%20termos', { token: bob.token });
    assert.equal(ftsBudget.status, 200);
    assert.equal(ftsBudget.body.totalModels, 1);
    assert.equal(ftsBudget.body.models[0].item.product, 'Quencher Termos');

    // 2. Single post endpoint GET /posts/:id
    const single = await env.api(`/posts/${post1Id}`, { token: bob.token });
    assert.equal(single.status, 200);
    assert.equal(single.body.post.id, post1Id);
    assert.equal(single.body.people[alice.id].name, 'Alice');

    // 3. Product detail endpoint GET /products/detail
    const key = productKey({ category: 'Elektronik', subcategory: 'Kulaklık', brand: 'Sony', product: 'WH-1000XM5' });
    const prod = await env.api(`/products/detail?key=${encodeURIComponent(key)}`, { token: bob.token });
    assert.equal(prod.status, 200);
    assert.equal(prod.body.page.item.product, 'WH-1000XM5');
    assert.ok(Array.isArray(prod.body.page.byPrice));

    // 4. Server-side /rankings after 3 raters score WH-1000XM5
    for (const user of [bob, carol, dave]) {
      const rateRes = await env.api('/action', {
        method: 'POST',
        token: user.token,
        body: {
          type: 'rating',
          postId: post1Id,
          scores: { 'Fiyat / performans': 8, 'Ses kalitesi': 9, Konfor: 9, Pil: 9 },
        },
      });
      assert.equal(rateRes.status, 200);
    }
    const ranked = await env.api('/rankings?days=7&category=Elektronik', { token: alice.token });
    assert.equal(ranked.status, 200);
    assert.equal(ranked.body.entries.length, 1);
    assert.equal(ranked.body.entries[0].post.id, post1Id);
    assert.equal(ranked.body.entries[0].count, 3);

    // 5. Lightweight /sync conditional ETag
    const sync1 = await env.api('/sync', { token: alice.token });
    assert.equal(sync1.status, 200);
    const etag = sync1.headers.get('etag');
    assert.ok(etag);
    const sync304 = await env.api('/sync', { token: alice.token, headers: { 'If-None-Match': etag } });
    assert.equal(sync304.status, 304);

    // Mutate something -> /sync returns 200 with a fresh ETag
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'vote', postId: post1Id, choice: 'buy', round: 0 },
    });
    const syncAfter = await env.api('/sync', { token: alice.token, headers: { 'If-None-Match': etag } });
    assert.equal(syncAfter.status, 200);
    assert.notEqual(syncAfter.headers.get('etag'), etag);
  } finally {
    await env.close();
  }
});

test('POST /link-preview extracts product metadata and blocks SSRF targets', async () => {
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true);
  assert.equal(isPrivateIp('10.1.2.3'), true);
  assert.equal(isPrivateIp('192.168.0.1'), true);
  assert.equal(isPrivateIp('::1'), true);
  assert.equal(isPrivateIp('93.184.216.34'), false);

  const sampleHtml = `
    <!doctype html>
    <html>
      <head>
        <title>Apple AirPods Pro 2 - Trendyol</title>
        <meta property="og:title" content="Apple AirPods Pro 2 (USB-C) - Trendyol" />
        <meta property="og:site_name" content="Trendyol" />
        <meta property="og:image" content="https://cdn.example.com/airpods.jpg" />
        <meta property="og:description" content="Aktif gürültü engelleme ve MagSafe şarj kutusu." />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Product",
            "name": "AirPods Pro 2 (USB-C)",
            "brand": { "@type": "Brand", "name": "Apple" },
            "offers": { "@type": "Offer", "price": "9499.90", "priceCurrency": "TRY" }
          }
        </script>
      </head>
      <body></body>
    </html>
  `;

  const parsed = parseProductHtml(sampleHtml, new URL('https://www.trendyol.com/apple/airpods-pro-2'));
  assert.equal(parsed.product, 'AirPods Pro 2 (USB-C)');
  assert.equal(parsed.brand, 'Apple');
  assert.equal(parsed.price, 9499.9);
  assert.equal(parsed.store, 'Trendyol');
  assert.equal(parsed.image, 'https://cdn.example.com/airpods.jpg');

  const env = await startServer({
    linkPreviewResolver: async host => {
      if (host === 'private.example.test') return [{ address: '127.0.0.1', family: 4 }];
      return [{ address: '93.184.216.34', family: 4 }];
    },
    linkPreviewFetcher: async href => {
      if (href.includes('redirect-private')) {
        return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
      }
      return new Response(sampleHtml, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  });

  try {
    const user = await env.registerUser('Tester', 'tester@example.com');

    // Happy path
    const ok = await env.api('/link-preview', {
      method: 'POST',
      token: user.token,
      body: { url: 'https://www.trendyol.com/apple/airpods-pro-2' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.preview.product, 'AirPods Pro 2 (USB-C)');
    assert.equal(ok.body.preview.brand, 'Apple');
    assert.equal(ok.body.preview.price, 9499.9);
    assert.equal(ok.body.preview.store, 'Trendyol');

    // SSRF blocks: localhost, metadata IP, private DNS, redirect to private IP
    for (const blocked of [
      'http://localhost:4311/health',
      'http://127.0.0.1/admin',
      'http://169.254.169.254/latest/meta-data/',
      'https://private.example.test/item',
      'https://www.trendyol.com/redirect-private',
    ]) {
      const res = await env.api('/link-preview', {
        method: 'POST',
        token: user.token,
        body: { url: blocked },
      });
      assert.equal(res.status, 400, `Expected SSRF block for ${blocked}`);
    }
  } finally {
    await env.close();
  }
});

test('External S3 media adapter stores blobs outside SQLite, serves them, and deletes on post removal', async () => {
  const objects = new Map();
  const mockS3 = {
    async put(key, bytes) {
      const fullKey = `test-prefix/${key}`;
      objects.set(fullKey, Buffer.from(bytes));
      return fullKey;
    },
    async get(storageKey) {
      return objects.get(storageKey) ?? null;
    },
    async remove(storageKey) {
      objects.delete(storageKey);
    },
  };

  const env = await startServer({ mediaStorage: mockS3 });
  try {
    const health = await env.api('/health');
    assert.equal(health.body.mediaStorage, 's3');

    const user = await env.registerUser('PhotoUser', 'photo@example.com');
    const created = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: {
        type: 'question',
        question: {
          product: 'Test Camera',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kamera',
          price: 25000,
          question: 'Test kamera alınır mı?',
          details: 'Fotoğrafçılık için.',
          specs: '',
          audience: {},
          photos: [TINY_PNG_BASE64],
        },
      },
    });
    assert.equal(created.status, 200);
    assert.equal(objects.size, 1);

    const post = created.body.state.posts.find(p => p.id === created.body.createdId);
    assert.ok(post.image.startsWith('/media/'));

    // Verify SQLite stores empty blob + storageKey
    const verifyDb = new DatabaseSync(env.dbPath, { readOnly: true });
    const row = verifyDb.prepare('SELECT length(bytes) AS byteLen, storageKey FROM media WHERE id = ?').get(post.image.slice(7));
    verifyDb.close();
    assert.equal(row.byteLen, 0);
    assert.ok(row.storageKey.startsWith('test-prefix/'));

    // GET /media/:id reads back JPEG bytes from S3 adapter
    const imgRes = await fetch(`http://127.0.0.1:${env.server.address().port}${post.image}`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/jpeg');
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    assert.equal(imgBuf[0], 0xff);
    assert.equal(imgBuf[1], 0xd8);

    // Deleting the question cleans up the S3 object
    const del = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: { type: 'deleteQuestion', postId: post.id },
    });
    assert.equal(del.status, 200);
    assert.equal(objects.size, 0);
  } finally {
    await env.close();
  }
});

test('GET /feed and GET /search filter by post kind (poll vs comparison)', async () => {
  const env = await startServer();
  try {
    const user = await env.registerUser('FilterUser', 'filter@example.com');
    const pollRes = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: {
        type: 'question',
        question: {
          product: 'AirPods Pro 2',
          brand: 'Apple',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 9500,
          question: 'AirPods Pro 2 alınır mı?',
          details: 'Günlük kullanım için.',
          specs: '',
          audience: {},
        },
      },
    });
    assert.equal(pollRes.status, 200);

    const cmpRes = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: {
        type: 'question',
        question: {
          product: 'WH-1000XM5',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 11500,
          contender: {
            product: 'QuietComfort Ultra',
            brand: 'Bose',
            price: 13000,
            specs: '',
          },
          question: 'Sony mi Bose mu?',
          details: 'Uçuşlar için.',
          specs: '',
          audience: {},
        },
      },
    });
    assert.equal(cmpRes.status, 200);

    const searchCmp = await env.api('/search?kind=comparison', { token: user.token });
    assert.equal(searchCmp.status, 200);
    assert.equal(searchCmp.body.posts.length, 1);
    assert.equal(searchCmp.body.posts[0].id, cmpRes.body.createdId);

    const searchPoll = await env.api('/search?kind=poll', { token: user.token });
    assert.equal(searchPoll.status, 200);
    assert.ok(searchPoll.body.posts.length >= 1);
    assert.ok(searchPoll.body.posts.every(p => !p.contender));

    const feedCmp = await env.api('/feed?view=all&kind=comparison', { token: user.token });
    assert.equal(feedCmp.status, 200);
    assert.equal(feedCmp.body.posts.length, 1);
    assert.equal(feedCmp.body.posts[0].id, cmpRes.body.createdId);

    const feedPoll = await env.api('/feed?view=all&kind=poll', { token: user.token });
    assert.equal(feedPoll.status, 200);
    assert.ok(feedPoll.body.posts.every(p => !p.contender));

    const badKind = await env.api('/search?kind=invalid', { token: user.token });
    assert.equal(badKind.status, 400);
  } finally {
    await env.close();
  }
});

test('GET /bootstrap, GET /members/:id, GET /feed?includePeople=1, and delta POST /action work cleanly', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('Alice', 'alice-delta@example.com');
    const bob = await env.registerUser('Bob', 'bob-delta@example.com');

    // 1. Delta question creation returns compact { mode: 'delta', me, post, people, createdId } (no full state array!)
    const created = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'Pixel Buds Pro 2',
          brand: 'Google',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 8200,
          question: 'Pixel Buds Pro 2 alınır mı?',
          details: 'Android telefonla günlük kullanım.',
          specs: '',
          audience: {},
        },
      },
    });
    assert.equal(created.status, 200);
    assert.equal(created.body.mode, 'delta');
    assert.equal(created.body.state, undefined);
    assert.ok(created.body.createdId);
    assert.equal(created.body.post.id, created.body.createdId);
    assert.equal(created.body.me.id, alice.id);
    assert.equal(created.body.people[alice.id].name, 'Alice');

    const postId = created.body.createdId;

    // 2. GET /bootstrap returns bounded state + ETag + 304 on repeat
    const boot1 = await env.api('/bootstrap', { token: bob.token });
    assert.equal(boot1.status, 200);
    assert.ok(boot1.headers.get('etag'));
    assert.equal(boot1.body.state.me.id, bob.id);
    assert.equal(boot1.body.state.posts.length, 1);
    assert.equal(boot1.body.state.people[alice.id].name, 'Alice');

    const boot304 = await env.api('/bootstrap', {
      token: bob.token,
      headers: { 'If-None-Match': boot1.headers.get('etag') },
    });
    assert.equal(boot304.status, 304);

    // 3. Delta vote + save return tiny payloads (no full state)
    const voteRes = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'vote', postId, choice: 'buy', round: 0 },
    });
    assert.equal(voteRes.status, 200);
    assert.equal(voteRes.body.mode, 'delta');
    assert.equal(voteRes.body.state, undefined);
    assert.equal(voteRes.body.post.votes[bob.id].choice, 'buy');

    const saveRes = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'save', postId },
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.body.mode, 'delta');
    assert.equal(saveRes.body.post, undefined);
    assert.deepEqual(saveRes.body.me.saved, [postId]);

    // 4. Legacy mode (without X-Alinir-Mode: delta) still returns full { state } for 0.1.10 APK compatibility
    const legacySave = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'save', postId },
    });
    assert.equal(legacySave.status, 200);
    assert.ok(Array.isArray(legacySave.body.state.posts));
    assert.deepEqual(legacySave.body.state.me.saved, []);

    // 5. GET /feed?includePeople=1 and GET /members/:id
    const feedWithPeople = await env.api('/feed?view=all&includePeople=1', { token: bob.token });
    assert.equal(feedWithPeople.status, 200);
    assert.equal(feedWithPeople.body.posts.length, 1);
    assert.equal(feedWithPeople.body.people[alice.id].name, 'Alice');

    const memberRes = await env.api(`/members/${encodeURIComponent(alice.id)}`, { token: bob.token });
    assert.equal(memberRes.status, 200);
    assert.equal(memberRes.body.person.name, 'Alice');
    assert.equal(memberRes.body.posts.length, 1);
    assert.equal(memberRes.body.posts[0].id, postId);

    // 6. Delta delete returns deletedPostId without scanning all posts
    const delRes = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'deleteQuestion', postId },
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.mode, 'delta');
    assert.equal(delRes.body.deletedPostId, postId);
    assert.equal(delRes.body.state, undefined);
  } finally {
    await env.close();
  }
});

test('Per-user /action rate limiter throttles bursts with 429 and Retry-After without affecting other users', async () => {
  const env = await startServer({
    rateLimits: {
      question: { max: 2, windowMs: 60_000 },
      interactive: { max: 3, windowMs: 60_000 },
    },
  });
  try {
    const alice = await env.registerUser('RateAlice', 'rate-alice@example.com');
    const bob = await env.registerUser('RateBob', 'rate-bob@example.com');
    const makeQuestion = name => ({
      type: 'question',
      question: {
        product: name,
        brand: 'Sony',
        category: 'Elektronik',
        subcategory: 'Kulaklık',
        price: 5000,
        question: `${name} alınır mı?`,
        details: 'Günlük kullanım için değerlendirme.',
        specs: '',
        audience: {},
      },
    });

    const q1 = await env.api('/action', { method: 'POST', token: alice.token, body: makeQuestion('Model 1') });
    const q2 = await env.api('/action', { method: 'POST', token: alice.token, body: makeQuestion('Model 2') });
    const q3 = await env.api('/action', { method: 'POST', token: alice.token, body: makeQuestion('Model 3') });
    assert.equal(q1.status, 200);
    assert.equal(q2.status, 200);
    assert.equal(q3.status, 429);
    assert.ok(Number(q3.headers.get('retry-after')) >= 1);

    // Bob is unaffected by Alice's rate limit
    const bobQ = await env.api('/action', { method: 'POST', token: bob.token, body: makeQuestion('Bob Model') });
    assert.equal(bobQ.status, 200);
  } finally {
    await env.close();
  }
});

test('GET /media/:id serves Cache-Control + ETag and returns 304 without reading S3 bytes again', async () => {
  const objects = new Map();
  let getCalls = 0;
  const mockS3 = {
    async put(key, bytes) {
      const fullKey = `media-cache/${key}`;
      objects.set(fullKey, Buffer.from(bytes));
      return fullKey;
    },
    async get(storageKey) {
      getCalls++;
      return objects.get(storageKey) ?? null;
    },
    async remove(storageKey) {
      objects.delete(storageKey);
    },
  };

  const env = await startServer({ mediaStorage: mockS3 });
  try {
    const user = await env.registerUser('CacheUser', 'cache@example.com');
    const created = await env.api('/action', {
      method: 'POST',
      token: user.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'Cache Lens',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kamera',
          price: 18000,
          question: 'Lens alınır mı?',
          details: 'Fotoğrafçılık için.',
          specs: '',
          audience: {},
          photos: [TINY_PNG_BASE64],
        },
      },
    });
    assert.equal(created.status, 200);
    const mediaPath = created.body.post.image;
    const baseUrl = `http://127.0.0.1:${env.server.address().port}`;

    const first = await fetch(baseUrl + mediaPath, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(first.status, 200);
    const etag = first.headers.get('etag');
    assert.ok(etag);
    assert.match(first.headers.get('cache-control') ?? '', /max-age=86400/);
    assert.equal(getCalls, 1);

    // Repeat with If-None-Match -> 304 without touching S3 get()!
    const cached = await fetch(baseUrl + mediaPath, {
      headers: { Authorization: `Bearer ${user.token}`, 'If-None-Match': etag },
    });
    assert.equal(cached.status, 304);
    assert.equal(getCalls, 1);
  } finally {
    await env.close();
  }
});

test('POST /action question allows optional empty details for fast 10-second posting', async () => {
  const env = await startServer();
  try {
    const user = await env.registerUser('QuickPoster', 'quick@example.com');
    const res = await env.api('/action', {
      method: 'POST',
      token: user.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'AirPods 4',
          brand: 'Apple',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 6499,
          question: 'AirPods 4 alınır mı?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.post.details, '');
    assert.equal(res.body.post.question, 'AirPods 4 alınır mı?');
  } finally {
    await env.close();
  }
});

test('Public share preview /q/:id renders comparison votes safely, escapes HTML, and hides moderated posts', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('GizliAlice', 'alice-share@example.com');
    const bob = await env.registerUser('GizliBob', 'bob-share@example.com');
    const created = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'Model <A>',
          brand: 'MarkaA',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 4999,
          question: 'Hangisi <script>alert(1)</script> daha iyi?',
          details: 'Çok gizli kişisel notum',
          specs: '',
          audience: {},
          contender: { product: 'Model B', brand: 'MarkaB', price: 5499, specs: '' },
        },
      },
    });
    assert.equal(created.status, 200);
    const postId = created.body.createdId;

    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'ballot', postId, side: 'first', reason: 'Gizli tercih gerekçesi' },
    });

    const baseUrl = `http://127.0.0.1:${env.server.address().port}`;
    const res = await fetch(`${baseUrl}/q/${postId}?lang=tr`);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.match(html, /MarkaA Model &lt;A&gt; vs MarkaB Model B/);
    assert.match(html, /Karşılaştırma/);
    assert.match(html, /1 oy/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
    assert.doesNotMatch(html, /GizliAlice|GizliBob|Çok gizli kişisel notum|Gizli tercih gerekçesi/);

    // Unknown ID returns generic card
    const missing = await fetch(`${baseUrl}/q/does-not-exist?lang=en`);
    assert.equal(missing.status, 200);
    const missingHtml = await missing.text();
    assert.match(missingHtml, /Shared question/);
  } finally {
    await env.close();
  }
});

test('GET /me/posts hydrates authored & saved lists, /search returns budget models+photos, /rankings includes weeklyPosts', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('AliceCol', 'alice-col@example.com');
    const bob = await env.registerUser('BobCol', 'bob-col@example.com');
    const carol = await env.registerUser('CarolCol', 'carol-col@example.com');
    const dave = await env.registerUser('DaveCol', 'dave-col@example.com');

    const p1 = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'BudgetBuds Pro',
          brand: 'SoundLab',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 2499,
          question: '2500 altına alınır mı?',
          details: '',
          specs: 'Kablosuz · ANC',
          audience: {},
        },
      },
    });
    assert.equal(p1.status, 200);
    const postId = p1.body.createdId;

    // Bob saves Alice's post and writes a helpful reply
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'save', postId },
    });
    const commented = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'entry', postId, entry: { text: 'Pil ömrü ve ANC fiyatına göre çok başarılı.', owns: true } },
    });
    assert.equal(commented.status, 200);
    const entryId = commented.body.post.entries[0].id;

    // Alice, Carol, Dave mark Bob's answer as helpful so it qualifies for weekly answers
    for (const voter of [alice, carol, dave]) {
      const react = await env.api('/action', {
        method: 'POST',
        token: voter.token,
        headers: { 'X-Alinir-Mode': 'delta' },
        body: { type: 'entryReaction', postId, entryId, reaction: 'helpful' },
      });
      assert.equal(react.status, 200);
    }

    // 1. /me/posts?kind=authored for Alice & /me/posts?kind=saved for Bob
    const authored = await env.api('/me/posts?kind=authored', { token: alice.token });
    assert.equal(authored.status, 200);
    assert.equal(authored.body.posts.length, 1);
    assert.equal(authored.body.posts[0].id, postId);

    const saved = await env.api('/me/posts?kind=saved', { token: bob.token });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.posts.length, 1);
    assert.equal(saved.body.posts[0].id, postId);

    const invalid = await env.api('/me/posts?kind=unknown', { token: bob.token });
    assert.equal(invalid.status, 400);

    // 2. /search with budget + category + feature returns matching model & posts
    const budgetSearch = await env.api('/search?budget=3000&category=Elektronik&feature=ANC', { token: bob.token });
    assert.equal(budgetSearch.status, 200);
    assert.equal(budgetSearch.body.models.length, 1);
    assert.equal(budgetSearch.body.models[0].item.product, 'BudgetBuds Pro');
    assert.ok(Array.isArray(budgetSearch.body.photos));

    // 3. /rankings returns weeklyAnswers + full weeklyPosts for client hydration
    const rankings = await env.api('/rankings?days=7', { token: alice.token });
    assert.equal(rankings.status, 200);
    assert.equal(rankings.body.weeklyAnswers.length, 1);
    assert.equal(rankings.body.weeklyPosts.length, 1);
    assert.equal(rankings.body.weeklyPosts[0].id, postId);
  } finally {
    await env.close();
  }
});

test('SQLite profile index tables stay synced across follow, watch, owned, search, and account deletion', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('IndexAlice', 'idx-alice@example.com');
    const bob = await env.registerUser('IndexBob', 'idx-bob@example.com');

    const created = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'IndexPhone X',
          brand: 'IndexCo',
          category: 'Elektronik',
          subcategory: 'Telefon',
          price: 19999,
          question: 'Alınır mı?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });
    assert.equal(created.status, 200);
    const postId = created.body.createdId;
    const product = { category: 'Elektronik', subcategory: 'Telefon', product: 'IndexPhone X', brand: 'IndexCo' };

    // Bob follows, saves, watches price, marks owned, and follows a search
    for (const body of [
      { type: 'follow', postId, enabled: true },
      { type: 'save', postId },
      { type: 'priceWatch', product, threshold: 18000 },
      { type: 'owned', product, enabled: true },
      { type: 'followSearch', filters: { category: 'Elektronik', budget: 25000 }, enabled: true },
    ]) {
      const res = await env.api('/action', { method: 'POST', token: bob.token, headers: { 'X-Alinir-Mode': 'delta' }, body });
      assert.equal(res.status, 200);
    }

    const db = new DatabaseSync(env.dbPath);
    try {
      assert.equal(db.prepare('SELECT COUNT(*) AS c FROM profile_follows WHERE postId = ?').get(postId).c, 1);
      assert.equal(db.prepare('SELECT COUNT(*) AS c FROM profile_saved WHERE postId = ?').get(postId).c, 1);
      assert.equal(
        db.prepare('SELECT COUNT(*) AS c FROM profile_watches WHERE productKey = ? AND threshold >= 17500').get(productKey(product)).c,
        1,
      );
      assert.equal(db.prepare('SELECT COUNT(*) AS c FROM profile_owned WHERE productKey = ?').get(productKey(product)).c, 1);
      assert.equal(db.prepare('SELECT COUNT(*) AS c FROM profile_searches').get().c, 1);
    } finally {
      db.close();
    }

    // Reprice down triggers indexed price watch and clears watch row from profile_watches
    const repriced = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'reprice', postId, round: 0, price: 17500 },
    });
    assert.equal(repriced.status, 200);

    // Bob deletes his account -> AFTER DELETE trigger clears all profile_* rows
    const deleted = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'account', op: 'delete', code: 'SİL' },
    });
    assert.equal(deleted.status, 200);

    const dbAfter = new DatabaseSync(env.dbPath);
    try {
      for (const table of ['profile_follows', 'profile_saved', 'profile_watches', 'profile_owned', 'profile_searches']) {
        assert.equal(dbAfter.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c, 0, `${table} should be empty after delete`);
      }
    } finally {
      dbAfter.close();
    }
  } finally {
    await env.close();
  }
});

test('migrateMediaToS3 supports dry-run, rejects corrupt uploads safely, and verifies+clears SQLite blobs cleanly', async () => {
  // Start with SQLite media storage (no S3 backend yet)
  const env = await startServer();
  let originalBytes;
  let mediaPath;
  let token;
  try {
    const user = await env.registerUser('MigUser', 'mig@example.com');
    token = user.token;
    const created = await env.api('/action', {
      method: 'POST',
      token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'MigCam',
          brand: 'Optik',
          category: 'Elektronik',
          subcategory: 'Kamera',
          price: 12000,
          question: 'Kamera alınır mı?',
          details: '',
          specs: '',
          audience: {},
          photos: [TINY_PNG_BASE64],
        },
      },
    });
    assert.equal(created.status, 200);
    mediaPath = created.body.post.image;
    const baseUrl = `http://127.0.0.1:${env.server.address().port}`;
    const res = await fetch(baseUrl + mediaPath, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 200);
    originalBytes = Buffer.from(await res.arrayBuffer());
    assert.ok(originalBytes.length > 0);

    // 1. Dry-run touches nothing
    const db = new DatabaseSync(env.dbPath);
    try {
      const dry = await migrateMediaToS3(db, null, { dryRun: true });
      assert.equal(dry.dryRun, true);
      assert.equal(dry.pendingCount, 1);
      assert.equal(dry.pendingBytes, originalBytes.length);
      assert.equal(dry.migrated, 0);

      // 2. Corrupt S3 backend fails SHA-256 verification and keeps SQLite blob intact
      const corruptS3 = {
        async put(key) {
          return `bad/${key}`;
        },
        async get() {
          return Buffer.from('corrupted-bytes');
        },
      };
      const badRun = await migrateMediaToS3(db, corruptS3);
      assert.equal(badRun.migrated, 0);
      assert.equal(badRun.failed.length, 1);
      const stillInSqlite = db.prepare('SELECT storageKey, length(bytes) AS len FROM media').get();
      assert.equal(stillInSqlite.storageKey, null);
      assert.equal(stillInSqlite.len, originalBytes.length);

      // 3. Real S3 backend verifies SHA-256, clears SQLite blob, and runs VACUUM
      const bucket = new Map();
      const goodS3 = {
        async put(key, bytes) {
          const storageKey = `alinir-mi/media/${key}`;
          bucket.set(storageKey, Buffer.from(bytes));
          return storageKey;
        },
        async get(storageKey) {
          return bucket.get(storageKey) ?? null;
        },
        async remove(storageKey) {
          bucket.delete(storageKey);
        },
      };
      const goodRun = await migrateMediaToS3(db, goodS3, { vacuum: true });
      assert.equal(goodRun.migrated, 1);
      assert.equal(goodRun.failed.length, 0);
      assert.equal(goodRun.bytesFreed, originalBytes.length);
      assert.equal(goodRun.vacuumed, true);

      const migratedRow = db.prepare('SELECT storageKey, length(bytes) AS len FROM media').get();
      assert.ok(migratedRow.storageKey?.startsWith('alinir-mi/media/'));
      assert.equal(migratedRow.len, 0);

      // 4. Re-running migration is idempotent (0 pending)
      const secondRun = await migrateMediaToS3(db, goodS3);
      assert.equal(secondRun.pendingCount, 0);
      assert.equal(secondRun.migrated, 0);

      // 5. Restarting API with goodS3 serves the exact original bytes from S3
      const server2 = createApi(env.dbPath, { demo: false, requireAccount: true, mediaStorage: goodS3 });
      await new Promise(resolve => server2.listen(0, '127.0.0.1', resolve));
      try {
        const url2 = `http://127.0.0.1:${server2.address().port}${mediaPath}`;
        const served = await fetch(url2, { headers: { Authorization: `Bearer ${token}` } });
        assert.equal(served.status, 200);
        const servedBytes = Buffer.from(await served.arrayBuffer());
        assert.deepEqual(servedBytes, originalBytes);
      } finally {
        await new Promise(resolve => server2.close(resolve));
      }
    } finally {
      db.close();
    }
  } finally {
    await env.close();
  }
});

test('Resend recovery email renders TR/EN HTML+text, /health reports safe service summary, and auditProdConfig validates env', async () => {
  // 1. HTML + text template rendering & escaping
  const trMail = renderRecoveryEmail({ code: 'ABCD-1234-EF56-7890', purpose: 'reset', language: 'tr' });
  assert.match(trMail.subject, /Şifreni yenile/);
  assert.match(trMail.text, /ABCD-1234-EF56-7890/);
  assert.match(trMail.html, /ABCD-1234-EF56-7890/);
  assert.match(trMail.html, /Alınır mı\?/);

  const enMail = renderRecoveryEmail({ code: '1111-2222-3333-4444', purpose: 'verify', language: 'en' });
  assert.match(enMail.subject, /Confirm your email/);
  assert.match(enMail.html, /Confirm your email address/);
  assert.match(enMail.html, /1111-2222-3333-4444/);

  // Transport sends both text and html to Resend endpoint
  let sentPayload;
  const transport = recoveryEmailTransport(
    { ALINIR_EMAIL_API_KEY: 're_test_key', ALINIR_EMAIL_FROM: 'Alınır mı? <noreply@alinirmi.example>' },
    async (url, init) => {
      assert.equal(url, 'https://api.resend.com/emails');
      assert.equal(init.headers.Authorization, 'Bearer re_test_key');
      sentPayload = JSON.parse(init.body);
      return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
    },
  );
  await transport({ email: 'user@example.com', code: 'AAAA-BBBB-CCCC-DDDD', purpose: 'reset', language: 'tr' });
  assert.equal(sentPayload.from, 'Alınır mı? <noreply@alinirmi.example>');
  assert.deepEqual(sentPayload.to, ['user@example.com']);
  assert.match(sentPayload.html, /AAAA-BBBB-CCCC-DDDD/);
  assert.match(sentPayload.text, /AAAA-BBBB-CCCC-DDDD/);

  // 2. /health exposes safe boolean/enum service summary without leaking secrets
  const env = await startServer({ mailTransport: async () => {} });
  try {
    const health = await env.api('/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.body, {
      ok: true,
      mediaStorage: 'sqlite',
      emailRecovery: true,
      pushEnabled: false,
      backupOffsite: false,
      guestBrowse: false,
      adminAlerts: false,
      imageModeration: 'hash',
    });
  } finally {
    await env.close();
  }

  // 3. auditProdConfig catches partial/invalid settings and passes full beta config
  const emptyReport = auditProdConfig({});
  assert.equal(emptyReport.readyForBeta, false);
  assert.equal(emptyReport.summary.fail, 0);

  const brokenReport = auditProdConfig({
    NODE_ENV: 'production',
    ALINIR_DEMO: '1',
    ALINIR_DISABLE_RATE_LIMIT: '1',
    ALINIR_MEDIA_S3_BUCKET: 'only-bucket',
    ALINIR_EMAIL_API_KEY: 're_123',
    ALINIR_EMAIL_FROM: 'not-an-email',
    ALINIR_PUSH_ENABLED: '1',
  });
  assert.equal(brokenReport.readyForBeta, false);
  assert.ok(brokenReport.summary.fail >= 5);

  const goodReport = auditProdConfig({
    NODE_ENV: 'production',
    ALINIR_DB_PATH: '/data/alinir.sqlite',
    ALINIR_MEDIA_S3_BUCKET: 'alinir-media',
    ALINIR_MEDIA_S3_ENDPOINT: 'https://t3.storage.dev',
    ALINIR_MEDIA_S3_ACCESS_KEY_ID: 'tid_media',
    ALINIR_MEDIA_S3_SECRET_ACCESS_KEY: 'tsec_media',
    ALINIR_BACKUP_S3_BUCKET: 'alinir-backups',
    ALINIR_BACKUP_S3_ENDPOINT: 'https://t3.storage.dev',
    ALINIR_BACKUP_S3_ACCESS_KEY_ID: 'tid_bak',
    ALINIR_BACKUP_S3_SECRET_ACCESS_KEY: 'tsec_bak',
    ALINIR_BACKUP_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    ALINIR_EMAIL_API_KEY: 're_live_123',
    ALINIR_EMAIL_FROM: 'Alınır mı? <noreply@alinirmi.com>',
    ALINIR_ADMIN_ORIGIN: 'https://api.alinirmi.com',
    ALINIR_ADMIN_KEY: 'secret-admin-key',
    ALINIR_ADMIN_TOTP_SECRET: 'JBSWY3DPEHPK3PXP',
    ALINIR_PUSH_ENABLED: '1',
    ALINIR_EXPO_PUSH_ACCESS_TOKEN: 'expo_token_123',
  });
  assert.equal(goodReport.readyForBeta, true);
  assert.equal(goodReport.summary.fail, 0);
});

test('Stage 1 security: proxy IP anti-spoofing, CORS allowlist, HSTS, and body size caps', async () => {
  // 1. Trust proxy auto-detection & X-Forwarded-For spoofing resistance
  assert.deepEqual(resolveTrustProxy({}), { mode: 'off', hops: 0 });
  assert.deepEqual(resolveTrustProxy({ RAILWAY_PROJECT_ID: 'proj_1' }), { mode: 'xff', hops: 1 });
  assert.deepEqual(resolveTrustProxy({ RAILWAY_PROJECT_ID: 'proj_1', ALINIR_TRUST_PROXY: '0' }), { mode: 'off', hops: 0 });
  assert.deepEqual(resolveTrustProxy({ ALINIR_TRUST_PROXY: 'cloudflare' }), { mode: 'cloudflare', hops: 1 });

  const spoofedReq = {
    socket: { remoteAddress: '::ffff:10.0.0.5' },
    headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.42', 'cf-connecting-ip': '198.51.100.7' },
  };
  assert.equal(clientIp(spoofedReq, { mode: 'off', hops: 0 }), '10.0.0.5');
  assert.equal(clientIp(spoofedReq, { mode: 'xff', hops: 1 }), '203.0.113.42');
  assert.equal(clientIp(spoofedReq, { mode: 'xff', hops: 2 }), '1.2.3.4');
  assert.equal(clientIp(spoofedReq, { mode: 'cloudflare', hops: 1 }), '198.51.100.7');

  // 2. CORS allowlist & HSTS over proxied HTTPS + non-photo 256KB body cap
  const corsOrigins = parseCorsOrigins({ ALINIR_CORS_ORIGINS: 'https://alinirmi.app, https://beta.alinirmi.app/' });
  const env = await startServer({
    trustProxy: { mode: 'xff', hops: 1 },
    corsOrigins,
  });
  try {
    const allowed = await env.api('/health', {
      headers: { Origin: 'https://alinirmi.app', 'X-Forwarded-Proto': 'https' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://alinirmi.app');
    assert.equal(allowed.headers.get('vary'), 'Origin');
    assert.match(allowed.headers.get('strict-transport-security') ?? '', /max-age=31536000/);
    assert.equal(allowed.headers.get('x-frame-options'), 'DENY');

    const blocked = await env.api('/health', {
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(blocked.status, 200);
    assert.equal(blocked.headers.get('access-control-allow-origin'), null);

    // Non-photo /action payload > 256 KB is rejected with 413
    const user = await env.registerUser('SizeTester', 'size@example.com');
    const oversizedVote = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: { type: 'vote', postId: 'p1', choice: 'buy', padding: 'x'.repeat(300 * 1024) },
    });
    assert.equal(oversizedVote.status, 413);

    // /link-preview payload > 16 KB is rejected with 413
    const oversizedPreview = await env.api('/link-preview', {
      method: 'POST',
      token: user.token,
      body: { url: 'https://example.com/' + 'a'.repeat(20 * 1024) },
    });
    assert.equal(oversizedPreview.status, 413);
  } finally {
    await env.close();
  }
});

test('Stage 1 auth: 6-digit numeric email OTP and one-tap Google OAuth redirect allowlist', async t => {
  // 1. 6-digit numeric OTP verification
  const deliveries = [];
  const env = await startServer({
    mailTransport: async mail => deliveries.push(mail),
  });
  try {
    const user = await env.registerUser('OtpUser', 'otp@example.com');
    const start = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: { type: 'account', op: 'emailVerifyStart', language: 'tr' },
    });
    assert.equal(start.status, 200);
    assert.equal(deliveries.length, 1);
    assert.match(deliveries[0].code, /^\d{6}$/);

    const bad = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: { type: 'account', op: 'emailVerifyFinish', code: '999999' },
    });
    assert.equal(bad.status, 400);

    const ok = await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: { type: 'account', op: 'emailVerifyFinish', code: deliveries[0].code },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.state.me.account.emailVerified, true);
  } finally {
    await env.close();
  }

  // 2. safeGoogleRedirect blocks open redirects and allows app scheme
  assert.equal(safeGoogleRedirect('alinirmi://auth/google'), 'alinirmi://auth/google');
  assert.equal(safeGoogleRedirect('https://evil.example/steal'), undefined);
  assert.equal(safeGoogleRedirect('javascript:alert(1)'), undefined);
  assert.equal(
    safeGoogleRedirect('https://alinirmi.app/', { NODE_ENV: 'production', ALINIR_CORS_ORIGINS: 'https://alinirmi.app' }),
    'https://alinirmi.app/',
  );

  // 3. Google OAuth callback returns 302 to app scheme when requested, ignores unsafe redirect
  const settings = {
    GOOGLE_CLIENT_ID: 'unit-test',
    GOOGLE_CLIENT_SECRET: 'unit-test',
    GOOGLE_REDIRECT_URI: 'http://localhost/auth/google/callback',
  };
  const original = Object.fromEntries(Object.keys(settings).map(k => [k, process.env[k]]));
  Object.assign(process.env, settings);
  t.mock.method(OAuth2Client.prototype, 'getToken', async () => ({ tokens: { id_token: 'test-only' } }));
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({
    getPayload: () => ({ sub: 'one-tap-sub', email: 'onetap@example.test', name: 'OneTap', email_verified: true }),
  }));
  const oauthEnv = await startServer();
  try {
    const sess = await oauthEnv.api('/session', { method: 'POST' });
    const token = sess.body.token;
    await oauthEnv.api('/action', {
      method: 'POST',
      token,
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });

    const startRes = await oauthEnv.api('/action', {
      method: 'POST',
      token,
      body: { type: 'account', op: 'googleStart', language: 'tr', redirectUri: 'alinirmi://auth/google' },
    });
    assert.equal(startRes.status, 200);
    const state = new URL(startRes.body.googleUrl).searchParams.get('state');

    const { port } = oauthEnv.server.address();
    const cbRes = await fetch(`http://127.0.0.1:${port}/auth/google/callback?code=ok&state=${state}`, {
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    const loc = cbRes.headers.get('location');
    assert.ok(loc && loc.startsWith('alinirmi://auth/google?code='));
    const code = new URL(loc).searchParams.get('code');

    const finishRes = await oauthEnv.api('/action', {
      method: 'POST',
      token,
      body: { type: 'account', op: 'googleFinish', code },
    });
    assert.equal(finishRes.status, 200);
    assert.equal(finishRes.body.state.me.account.provider, 'google');

    // Unsafe redirectUri must NOT produce a 302 redirect
    const sess2 = await oauthEnv.api('/session', { method: 'POST' });
    await oauthEnv.api('/action', {
      method: 'POST',
      token: sess2.body.token,
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });
    const evilStart = await oauthEnv.api('/action', {
      method: 'POST',
      token: sess2.body.token,
      body: { type: 'account', op: 'googleStart', language: 'tr', redirectUri: 'https://evil.example/phish' },
    });
    const evilState = new URL(evilStart.body.googleUrl).searchParams.get('state');
    const evilCb = await fetch(`http://127.0.0.1:${port}/auth/google/callback?code=ok&state=${evilState}`, {
      redirect: 'manual',
    });
    assert.equal(evilCb.status, 200);
    assert.equal(evilCb.headers.get('location'), null);
  } finally {
    await oauthEnv.close();
    for (const [k, v] of Object.entries(original)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('Stage 2 scaling & privacy: scoped ETag, profile_blocks index, compact vote/rating summaries', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('ScaleAlice', 'scale-alice@example.com');
    const bob = await env.registerUser('ScaleBob', 'scale-bob@example.com');
    const carol = await env.registerUser('ScaleCarol', 'scale-carol@example.com');

    const created = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'Scale Headphones',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 8000,
          question: 'Alınır mı?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });
    const postId = created.body.createdId;

    const aliceSync0 = await env.api('/sync', { token: alice.token });
    const carolSync0 = await env.api('/sync', { token: carol.token });

    // Bob votes on Alice's post + adds target price & rating
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'vote', postId, choice: 'skip', round: 0 },
    });
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'target', postId, round: 0, value: 6500 },
    });
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'rating', postId, scores: { 'Ses kalitesi': 9, Konfor: 8 } },
    });

    // Scoped ETag: Alice (author) changes -> 200, Carol (unrelated user) stays 304!
    const aliceSync1 = await env.api('/sync', {
      token: alice.token,
      headers: { 'If-None-Match': aliceSync0.headers.get('etag') },
    });
    assert.equal(aliceSync1.status, 200);
    const carolSync1 = await env.api('/sync', {
      token: carol.token,
      headers: { 'If-None-Match': carolSync0.headers.get('etag') },
    });
    assert.equal(carolSync1.status, 304);

    // Bob saves a post -> ONLY Bob's ETag changes, Alice and Carol stay 304!
    const aliceTag1 = aliceSync1.headers.get('etag');
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'save', postId },
    });
    const aliceSync2 = await env.api('/sync', {
      token: alice.token,
      headers: { 'If-None-Match': aliceTag1 },
    });
    assert.equal(aliceSync2.status, 304);

    // Vote & rating privacy: Carol sees aggregated summary, ZERO other voter/rater userIds!
    const carolPost = await env.api(`/posts/${postId}`, { token: carol.token });
    assert.equal(carolPost.status, 200);
    assert.deepEqual(carolPost.body.post.votes, {});
    assert.deepEqual(carolPost.body.post.ratings, {});
    assert.equal(carolPost.body.post.voteSummary.skip, 1);
    assert.equal(carolPost.body.post.voteSummary.targetMedian, 6500);
    assert.equal(carolPost.body.post.ratingSummary.count, 1);
    assert.deepEqual(carolPost.body.post.ratingSummary.byCriterion['Ses kalitesi'], { sum: 9, count: 1 });

    // Bob sees his own vote & rating
    const bobPost = await env.api(`/posts/${postId}`, { token: bob.token });
    assert.equal(bobPost.body.post.votes[bob.id].target, 6500);
    assert.equal(bobPost.body.post.ratings[bob.id].scores['Ses kalitesi'], 9);

    // profile_blocks index syncs and hides mutually
    await env.api('/action', {
      method: 'POST',
      token: carol.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'block', subject: alice.id, enabled: true },
    });
    const verifyDb = new DatabaseSync(env.dbPath, { readOnly: true });
    const blockRow = verifyDb
      .prepare('SELECT blockerId, blockedId FROM profile_blocks WHERE blockerId = ? AND blockedId = ?')
      .get(carol.id, alice.id);
    verifyDb.close();
    assert.ok(blockRow);
    const hiddenForAlice = await env.api(`/members/${carol.id}`, { token: alice.token });
    assert.equal(hiddenForAlice.body.person.profileVisible, false);
  } finally {
    await env.close();
  }
});

test('Stage 2 media & link preview: binary POST /media/upload, SigV4 302 redirect, and resilient link parsing', async () => {
  // 1. AWS SigV4 presigned GET URL generator
  const signedSample = presignS3GetUrl(
    {
      bucket: 'alinir-media',
      endpoint: 'https://t3.storage.dev',
      region: 'auto',
      accessKeyId: 'tid_test',
      secretAccessKey: 'tsec_test',
    },
    'alinir-mi/media/sample.jpg',
    900,
    new Date('2026-12-15T12:00:00Z'),
  );
  const parsedSig = new URL(signedSample);
  assert.equal(parsedSig.hostname, 'alinir-media.t3.storage.dev');
  assert.equal(parsedSig.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(parsedSig.searchParams.get('X-Amz-Expires'), '900');
  assert.match(parsedSig.searchParams.get('X-Amz-Signature') ?? '', /^[0-9a-f]{64}$/);

  // 2. Binary upload + 302 signed S3 redirect + ?proxy=1 fallback
  const objects = new Map();
  let getCalls = 0;
  const mockS3 = {
    async put(key, bytes) {
      const fullKey = `bin-prefix/${key}`;
      objects.set(fullKey, Buffer.from(bytes));
      return fullKey;
    },
    async get(storageKey) {
      getCalls++;
      return objects.get(storageKey) ?? null;
    },
    signGet(storageKey) {
      return `https://cdn.s3.example/${storageKey}?X-Amz-Signature=signed123`;
    },
    async remove(storageKey) {
      objects.delete(storageKey);
    },
  };
  const env = await startServer({ mediaStorage: mockS3 });
  try {
    const alice = await env.registerUser('BinAlice', 'bin-alice@example.com');
    const bob = await env.registerUser('BinBob', 'bin-bob@example.com');
    const baseUrl = `http://127.0.0.1:${env.server.address().port}`;
    const pngBytes = Buffer.from(TINY_PNG_BASE64, 'base64');

    const upRes = await fetch(baseUrl + '/media/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/octet-stream',
      },
      body: pngBytes,
    });
    assert.equal(upRes.status, 201);
    const { uploadId } = await upRes.json();
    assert.match(uploadId, /^upload:[0-9a-f-]{36}$/i);

    // Bob cannot steal Alice's upload token
    const steal = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'Stolen',
          brand: 'X',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 1000,
          question: 'Alınır mı?',
          details: '',
          specs: '',
          audience: {},
          photos: [uploadId],
        },
      },
    });
    assert.equal(steal.status, 400);

    // Alice attaches her binary upload to a question
    const created = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: {
        type: 'question',
        question: {
          product: 'Binary Cam',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kamera',
          price: 15000,
          question: 'Alınır mı?',
          details: '',
          specs: '',
          audience: {},
          photos: [uploadId],
        },
      },
    });
    assert.equal(created.status, 200);
    const mediaPath = created.body.post.image;
    assert.ok(mediaPath.startsWith('/media/'));

    // Default GET /media/:id issues 302 to signed S3 URL without calling S3.get()!
    const redirectRes = await fetch(baseUrl + mediaPath, {
      headers: { Authorization: `Bearer ${alice.token}` },
      redirect: 'manual',
    });
    assert.equal(redirectRes.status, 302);
    assert.match(redirectRes.headers.get('location') ?? '', /^https:\/\/cdn\.s3\.example\/bin-prefix\//);
    assert.equal(getCalls, 0);

    // Explicit ?proxy=1 fallback streams bytes through server
    const proxyRes = await fetch(baseUrl + mediaPath + '?proxy=1', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(proxyRes.status, 200);
    assert.equal(getCalls, 1);
  } finally {
    await env.close();
  }

  // 3. Link preview share-text extraction, microdata/inline price parsing, and graceful 403 handling
  assert.equal(extractLinkFromInput('Buna bak! https://www.hepsiburada.com/urun-p-123 harika'), 'https://www.hepsiburada.com/urun-p-123');
  assert.equal(extractLinkFromInput('trendyol.com/sony/xm5'), 'https://trendyol.com/sony/xm5');

  const microHtml = `<html><head><title>Dyson V15 - Hepsiburada</title></head><body><h1 itemprop="name">Dyson V15 Detect</h1><span itemprop="brand">Dyson</span><script>window.__STATE__={"sellingPrice":"24999.50"}</script></body></html>`;
  const parsedMicro = parseProductHtml(microHtml, new URL('https://www.hepsiburada.com/dyson-v15'));
  assert.equal(parsedMicro.product, 'Dyson V15 Detect');
  assert.equal(parsedMicro.brand, 'Dyson');
  assert.equal(parsedMicro.price, 24999.5);
  assert.equal(parsedMicro.store, 'Hepsiburada');

  const blockedPreview = await fetchLinkPreview('https://www.hepsiburada.com/dyson-v15', {
    resolver: async () => [{ address: '93.184.216.34', family: 4 }],
    fetcher: async () => new Response('Forbidden', { status: 403 }),
  });
  assert.equal(blockedPreview.blocked, true);
  assert.equal(blockedPreview.store, 'Hepsiburada');
  assert.equal(blockedPreview.url, 'https://www.hepsiburada.com/dyson-v15');
});

test('Admin panel serves S3-backed report photos and invalidates /sync ETags on moderation actions', async () => {
  const objects = new Map();
  const mockS3 = {
    async put(key, bytes) {
      const fullKey = `admin-s3/${key}`;
      objects.set(fullKey, Buffer.from(bytes));
      return fullKey;
    },
    async get(storageKey) {
      return objects.get(storageKey) ?? null;
    },
    async remove(storageKey) {
      objects.delete(storageKey);
    },
  };

  const key = randomBytes(32).toString('hex');
  const origin = 'http://127.0.0.1';
  const authHeader = 'Basic ' + Buffer.from(`operator:${key}`).toString('base64');
  const env = await startServer({ mediaStorage: mockS3, admin: { key, origin } });
  const baseUrl = `http://127.0.0.1:${env.server.address().port}`;

  const adminReq = (path = '/admin', { method = 'GET', body, headers = {} } = {}) =>
    new Promise((resolve, reject) => {
      const encoded = body?.toString();
      const req = httpRequest(
        baseUrl + path,
        {
          method,
          headers: {
            Host: '127.0.0.1',
            Authorization: authHeader,
            ...headers,
            ...(encoded
              ? {
                  'Content-Type': 'application/x-www-form-urlencoded',
                  'Content-Length': Buffer.byteLength(encoded),
                }
              : {}),
          },
        },
        async res => {
          try {
            const chunks = [];
            for await (const chunk of res) chunks.push(chunk);
            resolve({ status: res.statusCode, headers: res.headers, bytes: Buffer.concat(chunks) });
          } catch (error) {
            reject(error);
          }
        },
      );
      req.once('error', reject);
      req.end(encoded);
    });

  try {
    const owner = await env.registerUser('AdminPhotoOwner', 'admin-photo-owner@example.com');
    const reporter = await env.registerUser('AdminReporter', 'admin-reporter@example.com');
    const bystander = await env.registerUser('AdminBystander', 'admin-bystander@example.com');

    const created = await env.api('/action', {
      method: 'POST',
      token: owner.token,
      body: {
        type: 'question',
        question: {
          product: 'S3 Reported Lens',
          brand: 'Sigma',
          category: 'Elektronik',
          subcategory: 'Kamera',
          price: 18000,
          question: 'Bu lens alınır mı?',
          details: 'Gece çekimi.',
          specs: '',
          audience: {},
          photos: [TINY_PNG_BASE64],
        },
      },
    });
    assert.equal(created.status, 200);
    const postId = created.body.createdId;
    const photoPath = created.body.state.posts.find(p => p.id === postId).image;
    const photoId = photoPath.slice(7);

    // Confirm SQLite blob is empty and photo lives in S3
    const verifyDb = new DatabaseSync(env.dbPath, { readOnly: true });
    const row = verifyDb.prepare('SELECT length(bytes) AS len, storageKey FROM media WHERE id = ?').get(photoId);
    verifyDb.close();
    assert.equal(row.len, 0);
    assert.ok(row.storageKey.startsWith('admin-s3/'));

    // Reporter flags the post
    const repRes = await env.api('/action', {
      method: 'POST',
      token: reporter.token,
      body: { type: 'report', subject: owner.id, postId, reason: 'spam' },
    });
    assert.equal(repRes.status, 200);

    const queue = await adminReq('/admin');
    assert.equal(queue.status, 200);
    const reportId = queue.bytes.toString('utf8').match(/&amp;id=([a-f0-9-]+)/)?.[1];
    assert.ok(reportId);

    // Admin /admin/photo reads JPEG bytes through mediaStore (S3)
    const adminPhoto = await adminReq(`/admin/photo?report=${reportId}&id=${photoId}`);
    assert.equal(adminPhoto.status, 200);
    assert.equal(adminPhoto.headers['content-type'], 'image/jpeg');
    assert.ok(adminPhoto.bytes.length > 0);
    assert.equal(adminPhoto.bytes[0], 0xff);
    assert.equal(adminPhoto.bytes[1], 0xd8);

    // Snapshot /sync ETags for both reporter and bystander before admin actions
    const repSync0 = await env.api('/sync', { token: reporter.token });
    const bySync0 = await env.api('/sync', { token: bystander.token });
    const repTag0 = repSync0.headers.get('etag');
    const byTag0 = bySync0.headers.get('etag');
    assert.equal((await env.api('/sync', { token: bystander.token, headers: { 'If-None-Match': byTag0 } })).status, 304);

    // Admin hides content -> both bystander and reporter must get 200 (not 304) from /sync
    const hideRes = await adminReq('/admin', {
      method: 'POST',
      headers: { Origin: origin },
      body: new URLSearchParams({ kind: 'report', operation: 'hide', id: reportId }),
    });
    assert.equal(hideRes.status, 303);

    const bySyncAfterHide = await env.api('/sync', { token: bystander.token, headers: { 'If-None-Match': byTag0 } });
    const repSyncAfterHide = await env.api('/sync', { token: reporter.token, headers: { 'If-None-Match': repTag0 } });
    assert.equal(bySyncAfterHide.status, 200);
    assert.equal(repSyncAfterHide.status, 200);
    assert.ok(repSyncAfterHide.body.unread >= 1);
    assert.equal((await env.api('/feed?view=all', { token: bystander.token })).body.posts.length, 0);

    // Admin unhides content -> bystander ETag updates again
    const byTag1 = bySyncAfterHide.headers.get('etag');
    const unhideRes = await adminReq('/admin', {
      method: 'POST',
      headers: { Origin: origin },
      body: new URLSearchParams({ kind: 'report', operation: 'unhide', id: reportId }),
    });
    assert.equal(unhideRes.status, 303);
    const bySyncAfterUnhide = await env.api('/sync', { token: bystander.token, headers: { 'If-None-Match': byTag1 } });
    assert.equal(bySyncAfterUnhide.status, 200);
    assert.equal((await env.api('/feed?view=all', { token: bystander.token })).body.posts.length, 1);

    // Admin suspends & restores owner -> bystander ETag updates on both
    const byTag2 = bySyncAfterUnhide.headers.get('etag');
    assert.equal(
      (
        await adminReq('/admin', {
          method: 'POST',
          headers: { Origin: origin },
          body: new URLSearchParams({ kind: 'report', operation: 'suspend', id: reportId }),
        })
      ).status,
      303,
    );
    const bySyncAfterSuspend = await env.api('/sync', { token: bystander.token, headers: { 'If-None-Match': byTag2 } });
    assert.equal(bySyncAfterSuspend.status, 200);
    assert.equal((await env.api('/feed?view=all', { token: bystander.token })).body.posts.length, 0);

    const byTag3 = bySyncAfterSuspend.headers.get('etag');
    assert.equal(
      (
        await adminReq('/admin', {
          method: 'POST',
          headers: { Origin: origin },
          body: new URLSearchParams({ kind: 'report', operation: 'restore', id: reportId }),
        })
      ).status,
      303,
    );
    const bySyncAfterRestore = await env.api('/sync', { token: bystander.token, headers: { 'If-None-Match': byTag3 } });
    assert.equal(bySyncAfterRestore.status, 200);

    // Dismissing a new open report invalidates reporter's ETag (receipt unread) without invalidating bystander's feed ETag
    const post2 = await env.api('/action', {
      method: 'POST',
      token: owner.token,
      body: {
        type: 'question',
        question: {
          product: 'Second Item',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 4500,
          question: 'İkinci ürün alınır mı?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });
    await env.api('/action', {
      method: 'POST',
      token: reporter.token,
      body: { type: 'report', subject: owner.id, postId: post2.body.createdId, reason: 'other' },
    });
    const queue2 = await adminReq('/admin');
    const reportId2 = queue2.bytes.toString('utf8').match(/&amp;id=([a-f0-9-]+)/)?.[1];
    assert.ok(reportId2 && reportId2 !== reportId);

    const repTagBeforeDismiss = (await env.api('/sync', { token: reporter.token })).headers.get('etag');
    const byTagBeforeDismiss = (await env.api('/sync', { token: bystander.token })).headers.get('etag');
    assert.equal(
      (
        await adminReq('/admin', {
          method: 'POST',
          headers: { Origin: origin },
          body: new URLSearchParams({ kind: 'report', operation: 'dismiss', id: reportId2 }),
        })
      ).status,
      303,
    );
    assert.equal(
      (await env.api('/sync', { token: reporter.token, headers: { 'If-None-Match': repTagBeforeDismiss } })).status,
      200,
    );
    assert.equal(
      (await env.api('/sync', { token: bystander.token, headers: { 'If-None-Match': byTagBeforeDismiss } })).status,
      304,
    );
  } finally {
    await env.close();
  }
});

test('Account deletion and guest transfer clean up all S3 media objects including avatars, gallery, entries, ballots, and staged uploads', async () => {
  const objects = new Map();
  const mockS3 = {
    async put(key, bytes) {
      const fullKey = `erase-s3/${key}`;
      objects.set(fullKey, Buffer.from(bytes));
      return fullKey;
    },
    async get(storageKey) {
      return objects.get(storageKey) ?? null;
    },
    async remove(storageKey) {
      objects.delete(storageKey);
    },
  };

  const env = await startServer({ mediaStorage: mockS3 });
  const baseUrl = `http://127.0.0.1:${env.server.address().port}`;
  try {
    const alice = await env.registerUser('EraseAlice', 'erase-alice@example.com');
    const bob = await env.registerUser('EraseBob', 'erase-bob@example.com');

    // Bob creates a regular post and a comparison post (without photos)
    const bobPoll = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: {
        type: 'question',
        question: {
          product: 'Bob Phone',
          brand: 'Apple',
          category: 'Elektronik',
          subcategory: 'Telefon',
          price: 45000,
          question: 'Bob telefonu alınır mı?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });
    const bobCmp = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: {
        type: 'question',
        question: {
          product: 'Bob Earbud A',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 6000,
          contender: { product: 'Bob Earbud B', brand: 'Bose', price: 7000, specs: '' },
          question: 'Hangisi?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });

    // Alice uploads 6 separate S3 objects across every media slot
    // 1. Avatar
    assert.equal(
      (
        await env.api('/action', {
          method: 'POST',
          token: alice.token,
          body: { type: 'profile', photo: TINY_PNG_BASE64, profile: { name: 'EraseAlice', interests: ['Elektronik'] } },
        })
      ).status,
      200,
    );
    // 2. Gallery photo
    assert.equal(
      (
        await env.api('/action', {
          method: 'POST',
          token: alice.token,
          body: {
            type: 'gallery',
            product: { category: 'Elektronik', subcategory: 'Telefon', brand: 'Apple', product: 'Bob Phone' },
            photos: [TINY_PNG_BASE64],
          },
        })
      ).status,
      200,
    );
    // 3. Alice's own photo question
    assert.equal(
      (
        await env.api('/action', {
          method: 'POST',
          token: alice.token,
          body: {
            type: 'question',
            question: {
              product: 'Alice Watch',
              brand: 'Garmin',
              category: 'Elektronik',
              subcategory: 'Akıllı Saat',
              price: 14000,
              question: 'Saat alınır mı?',
              details: '',
              specs: '',
              audience: {},
              photos: [TINY_PNG_BASE64],
            },
          },
        })
      ).status,
      200,
    );
    // 4. Alice's comment with photo on Bob's poll
    assert.equal(
      (
        await env.api('/action', {
          method: 'POST',
          token: alice.token,
          body: {
            type: 'entry',
            postId: bobPoll.body.createdId,
            entry: { text: 'Ben kullanıyorum', owns: true, photos: [TINY_PNG_BASE64] },
          },
        })
      ).status,
      200,
    );
    // 5. Alice's comparison ballot with photo on Bob's comparison
    assert.equal(
      (
        await env.api('/action', {
          method: 'POST',
          token: alice.token,
          body: {
            type: 'ballot',
            postId: bobCmp.body.createdId,
            side: 'first',
            reason: 'Daha iyi',
            photos: [TINY_PNG_BASE64],
          },
        })
      ).status,
      200,
    );
    // 6. Staged binary upload left unclaimed in media_uploads
    const uploadRes = await fetch(baseUrl + '/media/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/octet-stream',
      },
      body: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    assert.equal(uploadRes.status, 201);
    assert.equal(objects.size, 6);

    // Deleting Alice's account must remove ALL 6 S3 objects
    const delRes = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      body: { type: 'account', op: 'delete', code: 'SİL' },
    });
    assert.equal(delRes.status, 200);
    assert.equal(objects.size, 0);
  } finally {
    await env.close();
  }

  // Legacy guest transfer: guest avatar & unclaimed upload are removed from S3 when destination already has an avatar
  const guestEnv = await startServer({ mediaStorage: mockS3, requireAccount: false });
  const guestBaseUrl = `http://127.0.0.1:${guestEnv.server.address().port}`;
  try {
    const dest = await guestEnv.registerUser('DestBob', 'dest-bob@example.com');
    assert.equal(
      (
        await guestEnv.api('/action', {
          method: 'POST',
          token: dest.token,
          body: { type: 'profile', photo: TINY_PNG_BASE64, profile: { name: 'DestBob', interests: [] } },
        })
      ).status,
      200,
    );
    assert.equal(objects.size, 1);

    const guestSess = await guestEnv.api('/session', { method: 'POST' });
    await guestEnv.api('/action', {
      method: 'POST',
      token: guestSess.body.token,
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });
    // Guest sets an avatar + leaves a staged upload
    assert.equal(
      (
        await guestEnv.api('/action', {
          method: 'POST',
          token: guestSess.body.token,
          body: { type: 'profile', photo: TINY_PNG_BASE64, profile: { name: 'GuestBob', interests: [] } },
        })
      ).status,
      200,
    );
    const guestUpload = await fetch(guestBaseUrl + '/media/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${guestSess.body.token}`,
        'Content-Type': 'application/octet-stream',
      },
      body: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    assert.equal(guestUpload.status, 201);
    assert.equal(objects.size, 3);

    // Logging into dest (which already has an avatar) drops guest's duplicate avatar + unclaimed upload from S3
    const loginRes = await guestEnv.api('/action', {
      method: 'POST',
      token: guestSess.body.token,
      body: { type: 'account', op: 'login', email: 'dest-bob@example.com', password: 'TestPassword123!' },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(objects.size, 1);
  } finally {
    await guestEnv.close();
  }
});

test('scripts/review.mjs fulfil-deletion keeps SQLite search/profile indexes and cross-member references clean', async () => {
  const env = await startServer();
  const baseUrl = `http://127.0.0.1:${env.server.address().port}`;
  try {
    const alice = await env.registerUser('ReviewAlice', 'review-alice@example.com');
    const bob = await env.registerUser('ReviewBob', 'review-bob@example.com');

    const alicePost = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      body: {
        type: 'question',
        question: {
          product: 'UniqueReviewGadget99',
          brand: 'Acme',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 3500,
          question: 'UniqueReviewGadget99 alınır mı?',
          details: 'Test.',
          specs: '',
          audience: {},
        },
      },
    });
    const alicePostId = alicePost.body.createdId;

    const bobPost = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: {
        type: 'question',
        question: {
          product: 'BobRouter',
          brand: 'Asus',
          category: 'Elektronik',
          subcategory: 'Modem ve Router',
          price: 4200,
          question: 'Router alınır mı?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });
    const bobPostId = bobPost.body.createdId;

    // Bob follows & saves Alice's post and follows his own post; Alice comments on Bob's post (creating a notice for Bob)
    await env.api('/action', { method: 'POST', token: bob.token, body: { type: 'save', postId: alicePostId } });
    await env.api('/action', { method: 'POST', token: bob.token, body: { type: 'follow', postId: alicePostId, enabled: true } });
    await env.api('/action', { method: 'POST', token: bob.token, body: { type: 'follow', postId: bobPostId, enabled: true } });
    await env.api('/action', {
      method: 'POST',
      token: alice.token,
      body: { type: 'entry', postId: bobPostId, entry: { text: 'Güzel router', owns: false } },
    });

    // Submit public deletion request for Alice and fulfil via scripts/review.mjs
    const reqRes = await fetch(baseUrl + '/legal/deletion?lang=tr', {
      method: 'POST',
      body: new URLSearchParams({ email: 'review-alice@example.com', note: 'Hesabımı silin' }),
    });
    assert.equal(reqRes.status, 201);
    const dbRead = new DatabaseSync(env.dbPath, { readOnly: true });
    const delReq = dbRead.prepare("SELECT id FROM requests WHERE kind = 'deletion' AND status = 'open'").get();
    dbRead.close();
    assert.ok(delReq?.id);

    execFileSync(process.execPath, ['scripts/review.mjs', env.dbPath, 'fulfil-deletion', delReq.id, 'ownership-verified']);

    // Verify all secondary indexes & cross-member references were cleaned up immediately
    const verifyDb = new DatabaseSync(env.dbPath, { readOnly: true });
    try {
      assert.equal(verifyDb.prepare('SELECT COUNT(*) AS c FROM post_index WHERE postId = ?').get(alicePostId).c, 0);
      assert.equal(verifyDb.prepare('SELECT COUNT(*) AS c FROM posts_fts WHERE postId = ?').get(alicePostId).c, 0);
      assert.equal(verifyDb.prepare('SELECT COUNT(*) AS c FROM profile_saved WHERE postId = ?').get(alicePostId).c, 0);
      assert.equal(verifyDb.prepare('SELECT COUNT(*) AS c FROM profile_follows WHERE postId = ?').get(alicePostId).c, 0);
      assert.equal(verifyDb.prepare('SELECT COUNT(*) AS c FROM profile_notice_actors WHERE actorId = ?').get(alice.id).c, 0);
      assert.equal(verifyDb.prepare('SELECT COUNT(*) AS c FROM member_post_activity WHERE memberId = ?').get(alice.id).c, 0);
    } finally {
      verifyDb.close();
    }

    // Live server reflects deletion immediately in /search and Bob's /bootstrap
    const searchRes = await env.api('/search?q=UniqueReviewGadget99', { token: bob.token });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.posts.length, 0);

    const bobBoot = await env.api('/bootstrap', { token: bob.token });
    assert.equal(bobBoot.status, 200);
    assert.equal(bobBoot.body.state.me.saved.includes(alicePostId), false);
    assert.equal((bobBoot.body.state.me.following ?? []).includes(alicePostId), false);
    assert.equal((bobBoot.body.state.me.notices ?? []).some(n => n.actor === alice.id), false);
  } finally {
    await env.close();
  }
});

test('GET /feed paginates filtered kind=comparison across cursors even when newer polls precede them', async () => {
  const env = await startServer();
  try {
    const user = await env.registerUser('KindPager', 'kind-pager@example.com');
    const cmpIds = [];
    for (let i = 1; i <= 2; i++) {
      const res = await env.api('/action', {
        method: 'POST',
        token: user.token,
        body: {
          type: 'question',
          question: {
            product: `CompareA ${i}`,
            brand: 'BrandA',
            category: 'Elektronik',
            subcategory: 'Telefon',
            price: 20000 + i * 1000,
            contender: { product: `CompareB ${i}`, brand: 'BrandB', price: 21000 + i * 1000, specs: '' },
            question: `Karşılaştırma ${i}?`,
            details: '',
            specs: '',
            audience: {},
          },
        },
      });
      assert.equal(res.status, 200);
      cmpIds.push(res.body.createdId);
    }

    // Add several newer polls on top so unfiltered page 1 contains zero comparisons
    for (let i = 1; i <= 4; i++) {
      const res = await env.api('/action', {
        method: 'POST',
        token: user.token,
        body: {
          type: 'question',
          question: {
            product: `NewerPoll ${i}`,
            brand: 'BrandC',
            category: 'Elektronik',
            subcategory: 'Telefon',
            price: 15000 + i * 100,
            question: `Poll ${i} alınır mı?`,
            details: '',
            specs: '',
            audience: {},
          },
        },
      });
      assert.equal(res.status, 200);
    }

    const unfiltered = await env.api('/feed?view=all&limit=3', { token: user.token });
    assert.equal(unfiltered.body.posts.length, 3);
    assert.ok(unfiltered.body.posts.every(p => !p.contender));

    // Kind-filtered pagination returns the older comparisons immediately across cursors
    const page1 = await env.api('/feed?view=all&kind=comparison&limit=1&includePeople=1', { token: user.token });
    assert.equal(page1.status, 200);
    assert.equal(page1.body.posts.length, 1);
    assert.equal(page1.body.posts[0].id, cmpIds[1]);
    assert.ok(page1.body.nextCursor);

    const page2 = await env.api(
      `/feed?view=all&kind=comparison&limit=1&includePeople=1&cursor=${encodeURIComponent(page1.body.nextCursor)}`,
      { token: user.token },
    );
    assert.equal(page2.status, 200);
    assert.equal(page2.body.posts.length, 1);
    assert.equal(page2.body.posts[0].id, cmpIds[0]);
    assert.equal(page2.body.nextCursor, null);

    // Non-matching interest + comparison returns empty list with null cursor (never stalls)
    await env.api('/action', {
      method: 'POST',
      token: user.token,
      body: { type: 'profile', profile: { name: 'KindPager', interests: ['Spor ve Outdoor'] } },
    });
    const emptyInterests = await env.api('/feed?view=interests&kind=comparison&limit=20', { token: user.token });
    assert.equal(emptyInterests.status, 200);
    assert.deepEqual(emptyInterests.body.posts, []);
    assert.equal(emptyInterests.body.nextCursor, null);
  } finally {
    await env.close();
  }
});

test('offsiteSettings selects virtual-host style for Railway storageapi buckets and respects overrides', () => {
  const base = {
    NODE_ENV: 'production',
    ALINIR_BACKUP_S3_BUCKET: 'alinir-backups-demo',
    ALINIR_BACKUP_S3_ACCESS_KEY_ID: 'key',
    ALINIR_BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
    ALINIR_BACKUP_KEY: 'ab'.repeat(32),
  };
  assert.equal(offsiteSettings({ ...base, ALINIR_BACKUP_S3_ENDPOINT: 'https://t3.storageapi.dev' }).forcePathStyle, false);
  assert.equal(offsiteSettings({ ...base, ALINIR_BACKUP_S3_ENDPOINT: 'https://t3.storage.dev' }).forcePathStyle, true);
  assert.equal(
    offsiteSettings({
      ...base,
      ALINIR_BACKUP_S3_ENDPOINT: 'https://t3.storageapi.dev',
      ALINIR_BACKUP_S3_FORCE_PATH_STYLE: '1',
    }).forcePathStyle,
    true,
  );
  assert.equal(
    offsiteSettings({
      ...base,
      NODE_ENV: 'development',
      ALINIR_BACKUP_S3_ENDPOINT: 'http://127.0.0.1:9000',
    }).forcePathStyle,
    true,
  );
});

test('Username system: registration, /username-available, migration, 14-day cooldown, and deletion release', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'alinir-username-'));
  const dbPath = join(dir, 'app.sqlite');

  async function boot() {
    const server = createApi(dbPath, { demo: false, requireAccount: true });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
      const res = await fetch(baseUrl + path, {
        method,
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : undefined };
    }
    async function createGuest() {
      const sess = await api('/session', { method: 'POST' });
      const token = sess.body.token;
      await api('/action', {
        method: 'POST',
        token,
        body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
      });
      return { token };
    }
    return {
      api,
      createGuest,
      close: () => new Promise(resolve => server.close(resolve)),
    };
  }

  let env = await boot();
  try {
    // 1. Guest can check /username-available before registering
    const guest = await env.createGuest();
    const checkReserved = await env.api('/username-available?u=admin', { token: guest.token });
    assert.equal(checkReserved.status, 200);
    assert.equal(checkReserved.body.available, false);
    assert.match(checkReserved.body.reason, /ayrılmış/);

    const checkFree = await env.api('/username-available?u=@Alperen.01', { token: guest.token });
    assert.equal(checkFree.status, 200);
    assert.equal(checkFree.body.available, true);
    assert.equal(checkFree.body.normalized, 'alperen.01');

    // 2. Register with explicit username
    const regA = await env.api('/action', {
      method: 'POST',
      token: guest.token,
      body: {
        type: 'account',
        op: 'register',
        name: 'Alperen Leblebici',
        username: 'Alperen.01',
        email: 'alp@example.test',
        password: 'password123',
      },
    });
    assert.equal(regA.status, 200);
    const tokenA = regA.body.token;
    const idA = regA.body.state.me.id;
    assert.equal(regA.body.state.me.username, 'alperen.01');
    assert.equal(regA.body.state.people[idA].username, 'alperen.01');
    assert.ok(regA.body.state.me.usernameChangedAt > 0);

    // Owner still sees own username as available, while another session sees it taken
    const ownCheck = await env.api('/username-available?u=alperen.01', { token: tokenA });
    assert.equal(ownCheck.body.available, true);

    const guestB = await env.createGuest();
    const takenCheck = await env.api('/username-available?u=ALPEREN.01', { token: guestB.token });
    assert.equal(takenCheck.body.available, false);
    assert.match(takenCheck.body.reason, /alınmış/);

    // Duplicate registration fails with 409
    const dupReg = await env.api('/action', {
      method: 'POST',
      token: guestB.token,
      body: {
        type: 'account',
        op: 'register',
        name: 'Another User',
        username: 'ALPEREN.01',
        email: 'other@example.test',
        password: 'password123',
      },
    });
    assert.equal(dupReg.status, 409);

    // Explicit username registration activates 14-day cooldown immediately
    const earlyChange = await env.api('/action', {
      method: 'POST',
      token: tokenA,
      body: {
        type: 'profile',
        profile: { name: 'Alperen L.', username: 'alperen_new', interests: [] },
      },
    });
    assert.equal(earlyChange.status, 400);
    assert.match(earlyChange.body.message, /14 günde bir/);

    // Editing name without changing username succeeds even during cooldown
    const nameOnly = await env.api('/action', {
      method: 'POST',
      token: tokenA,
      body: {
        type: 'profile',
        profile: { name: 'Alperen L.', username: 'alperen.01', interests: ['Elektronik'] },
      },
    });
    assert.equal(nameOnly.status, 200);
    assert.equal(nameOnly.body.state.me.name, 'Alperen L.');
    assert.equal(nameOnly.body.state.me.username, 'alperen.01');

    // 3. Auto-assigned username (legacy/OAuth flow) allows FIRST change without 14-day lock
    const regB = await env.api('/action', {
      method: 'POST',
      token: guestB.token,
      body: {
        type: 'account',
        op: 'register',
        name: 'Çağrı Şimşek',
        email: 'cagri@example.test',
        password: 'password123',
      },
    });
    assert.equal(regB.status, 200);
    const tokenB = regB.body.token;
    const idB = regB.body.state.me.id;
    assert.equal(regB.body.state.me.username, 'cagri_simsek');
    assert.equal(regB.body.state.me.usernameChangedAt, undefined);

    const firstCustom = await env.api('/action', {
      method: 'POST',
      token: tokenB,
      body: {
        type: 'profile',
        profile: { name: 'Çağrı Şimşek', username: 'cagri.dev', interests: [] },
      },
    });
    assert.equal(firstCustom.status, 200);
    assert.equal(firstCustom.body.state.me.username, 'cagri.dev');
    assert.ok(firstCustom.body.state.me.usernameChangedAt > 0);

    // Second change right after first custom choice is blocked for 14 days
    const secondCustom = await env.api('/action', {
      method: 'POST',
      token: tokenB,
      body: {
        type: 'profile',
        profile: { name: 'Çağrı Şimşek', username: 'cagri_2', interests: [] },
      },
    });
    assert.equal(secondCustom.status, 400);
    assert.match(secondCustom.body.message, /14 günde bir/);

    // 4. Simulate legacy registered user without username + cooldown expiry across restart
    await env.close();
    const rawDb = new DatabaseSync(dbPath);
    const rowA = JSON.parse(rawDb.prepare('SELECT data FROM profiles WHERE id = ?').get(idA).data);
    rowA.usernameChangedAt = Date.now() - 15 * 86_400_000;
    rawDb.prepare('UPDATE profiles SET data = ? WHERE id = ?').run(JSON.stringify(rowA), idA);
    // Strip username from user B to test startup migration
    const rowB = JSON.parse(rawDb.prepare('SELECT data FROM profiles WHERE id = ?').get(idB).data);
    delete rowB.username;
    delete rowB.usernameChangedAt;
    rawDb.prepare('UPDATE profiles SET data = ? WHERE id = ?').run(JSON.stringify(rowB), idB);
    rawDb.prepare('UPDATE member_public SET username = NULL WHERE id = ?').run(idB);
    rawDb.close();

    env = await boot();
    // Migrated user B got a unique initial slug and can change it freely
    const memberB = await env.api(`/members/${idB}`, { token: tokenA });
    assert.equal(memberB.status, 200);
    assert.equal(memberB.body.person.username, 'cagri_simsek');

    // User A (past 14 days) can now change username, freeing alperen.01
    const afterCooldown = await env.api('/action', {
      method: 'POST',
      token: tokenA,
      body: {
        type: 'profile',
        profile: { name: 'Alperen L.', username: 'alperen_tr', interests: ['Elektronik'] },
      },
    });
    assert.equal(afterCooldown.status, 200);
    assert.equal(afterCooldown.body.state.me.username, 'alperen_tr');

    // User B can claim the freed alperen.01
    const claimFreed = await env.api('/action', {
      method: 'POST',
      token: tokenB,
      body: {
        type: 'profile',
        profile: { name: 'Çağrı Şimşek', username: 'alperen.01', interests: [] },
      },
    });
    assert.equal(claimFreed.status, 200);
    assert.equal(claimFreed.body.state.me.username, 'alperen.01');

    // Deleting user A releases alperen_tr in SQLite unique index
    const deleted = await env.api('/action', {
      method: 'POST',
      token: tokenA,
      body: { type: 'account', op: 'delete', code: 'SİL' },
    });
    assert.equal(deleted.status, 200);
    const freedCheck = await env.api('/username-available?u=alperen_tr', { token: tokenB });
    assert.equal(freedCheck.body.available, true);
  } finally {
    await env.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('Badge system: tiered category expertise, 5 trust badges, featured showcase, and index consistency', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('AliceBadge', 'alice-badge@example.test');
    const bob = await env.registerUser('BobBadge', 'bob-badge@example.test');
    const voters = [];
    for (let i = 1; i <= 8; i++) {
      voters.push(await env.registerUser(`Voter${i}`, `voter${i}-badge@example.test`));
    }

    // 1. Pioneer badge is granted to alpha/beta registered members
    const initialBob = await env.api(`/members/${bob.id}`, { token: bob.token });
    assert.equal(initialBob.status, 200);
    assert.ok(initialBob.body.person.trustBadges?.includes('pioneer'));
    assert.equal(initialBob.body.person.badgeProgress.pioneer.earned, true);
    assert.equal(initialBob.body.person.badgeProgress.experience.current, 0);
    assert.equal(initialBob.body.person.badgeProgress.price.current, 0);

    // Reject featuring an unearned badge
    const badFeature = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'featuredBadge', badge: { kind: 'trust', id: 'price' } },
    });
    assert.equal(badFeature.status, 400);

    // 2. Real Reviewer (experience): decision + experience note unlocks 'experience'
    const expQ = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: {
        type: 'question',
        question: {
          product: 'ExpHeadphone',
          brand: 'BrandX',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 3000,
          question: 'Alınır mı?',
          details: '',
          specs: '',
          audience: {},
        },
      },
    });
    const expPostId = expQ.body.createdId;
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'decision', postId: expPostId, decision: { kind: 'bought' } },
    });
    const expRes = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'experience', postId: expPostId, text: 'Bir haftadır kullanıyorum, pil harika.' },
    });
    assert.equal(expRes.status, 200);
    assert.ok(expRes.body.people[bob.id].trustBadges.includes('experience'));
    assert.equal(expRes.body.people[bob.id].badgeProgress.experience.earned, true);

    // Feature 'experience' badge
    const featuredRes = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'featuredBadge', badge: { kind: 'trust', id: 'experience' } },
    });
    assert.equal(featuredRes.status, 200);
    assert.deepEqual(featuredRes.body.people[bob.id].featuredBadge, { kind: 'trust', id: 'experience' });

    // Deleting the experience post revokes 'experience' and automatically hides stale featuredBadge
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'deleteQuestion', postId: expPostId },
    });
    const afterDel = await env.api(`/members/${bob.id}`, { token: alice.token });
    assert.equal(afterDel.body.person.badgeProgress.experience.earned, false);
    assert.equal(afterDel.body.person.featuredBadge, undefined);

    // 3. Price Detective (price) + Decision Ally (helper) + Alternative Hunter (alternative) across 5 distinct products
    const postIds = [];
    for (let i = 1; i <= 5; i++) {
      const q = await env.api('/action', {
        method: 'POST',
        token: alice.token,
        body: {
          type: 'question',
          question: {
            product: `Model-${i}`,
            brand: `Brand-${i}`,
            category: 'Elektronik',
            subcategory: 'Telefon',
            price: 10000 + i * 500,
            question: `Model-${i} alınır mı?`,
            details: '',
            specs: '',
            audience: {},
          },
        },
      });
      const pid = q.body.createdId;
      postIds.push(pid);
      const quote = JSON.stringify([10000 + i * 500, '', '']);
      const cp = await env.api('/action', {
        method: 'POST',
        token: bob.token,
        body: { type: 'confirmPrice', postId: pid, round: 0, side: 'first', quote, enabled: true },
      });
      assert.equal(cp.status, 200);
      // Bob votes early (1st voter) on all 5 questions -> unlocks 'helper'
      await env.api('/action', {
        method: 'POST',
        token: bob.token,
        body: { type: 'vote', postId: pid, choice: 'buy', round: 0 },
      });
    }

    // Bob proposes an alternative on post 1 and Alice picks it as decision -> unlocks 'alternative'
    const altEntry = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: {
        type: 'entry',
        postId: postIds[0],
        entry: { text: 'Bunun yerine daha iyi pil var.', owns: true, product: 'AltPro', brand: 'AltBrand', price: 9500 },
      },
    });
    const altId = altEntry.body.state.posts.find(p => p.id === postIds[0]).entries[0].id;
    await env.api('/action', {
      method: 'POST',
      token: alice.token,
      body: { type: 'decision', postId: postIds[0], decision: { kind: 'alternative', entryId: altId } },
    });

    const bobBadges = await env.api(`/members/${bob.id}`, { token: alice.token });
    assert.equal(bobBadges.body.person.badgeProgress.price.current, 5);
    assert.equal(bobBadges.body.person.badgeProgress.price.earned, true);
    assert.equal(bobBadges.body.person.badgeProgress.helper.current, 5);
    assert.equal(bobBadges.body.person.badgeProgress.helper.earned, true);
    assert.equal(bobBadges.body.person.badgeProgress.alternative.earned, true);
    assert.ok(bobBadges.body.person.trustBadges.includes('price'));
    assert.ok(bobBadges.body.person.trustBadges.includes('helper'));
    assert.ok(bobBadges.body.person.trustBadges.includes('alternative'));

    // 4. Tiered Category Expertise: 3 replies/3 people -> bronze, 10 replies/8 people -> silver
    const replyRefs = [];
    for (let i = 0; i < 10; i++) {
      const targetPostId = postIds[i % postIds.length];
      const r = await env.api('/action', {
        method: 'POST',
        token: bob.token,
        headers: { 'X-Alinir-Mode': 'delta' },
        body: {
          type: 'entry',
          postId: targetPostId,
          entry: { text: `Elektronik inceleme notu ${i + 1}`, owns: true },
        },
      });
      const createdEntry = r.body.post.entries.at(-1);
      replyRefs.push({ postId: targetPostId, entryId: createdEntry.id });
    }
    // Give 3 replies helpful reactions from 3 distinct voters -> bronze
    for (let i = 0; i < 3; i++) {
      await env.api('/action', {
        method: 'POST',
        token: voters[i].token,
        body: { type: 'helpful', postId: replyRefs[i].postId, entryId: replyRefs[i].entryId },
      });
    }
    const bronzeView = await env.api(`/members/${bob.id}`, { token: alice.token });
    assert.equal(bronzeView.body.person.categoryBadges.Elektronik, 'bronze');
    assert.deepEqual(bronzeView.body.person.helpfulBadges, ['Elektronik']);
    assert.equal(bronzeView.body.person.categoryPeople.Elektronik, 3);

    // Give remaining 7 replies helpful reactions across 8 total distinct voters -> upgrades to silver
    for (let i = 3; i < 10; i++) {
      const voter = voters[i % 8];
      await env.api('/action', {
        method: 'POST',
        token: voter.token,
        body: { type: 'helpful', postId: replyRefs[i].postId, entryId: replyRefs[i].entryId },
      });
    }
    const silverView = await env.api(`/members/${bob.id}`, { token: alice.token });
    assert.equal(silverView.body.person.categoryBadges.Elektronik, 'silver');
    assert.equal(silverView.body.person.categoryPeople.Elektronik, 8);

    // Featuring category badge works and can be cleared with null
    const featCat = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'featuredBadge', badge: { kind: 'category', category: 'Elektronik' } },
    });
    assert.equal(featCat.status, 200);
    assert.deepEqual(featCat.body.state.people[bob.id].featuredBadge, {
      kind: 'category',
      category: 'Elektronik',
    });

    const clearFeat = await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'featuredBadge', badge: null },
    });
    assert.equal(clearFeat.status, 200);
    assert.equal(clearFeat.body.state.people[bob.id].featuredBadge, undefined);
  } finally {
    await env.close();
  }
});

test('Beta hardening: legacy /state 410, GET read rate limits, legal trustProxy IP, and login brute-force lockout', async () => {
  const alerts = [];
  const env = await startServer({
    allowLegacyState: false,
    trustProxy: { mode: 'xff', hops: 1 },
    rateLimits: {
      readHeavy: { max: 2, windowMs: 60_000 },
      readLight: { max: 50, windowMs: 60_000 },
      question: { max: 8, windowMs: 3_600_000 },
      entry: { max: 15, windowMs: 60_000 },
      interactive: { max: 60, windowMs: 60_000 },
      report: { max: 10, windowMs: 3_600_000 },
      mutation: { max: 25, windowMs: 60_000 },
    },
    adminAlert: async payload => {
      alerts.push(payload);
      return true;
    },
  });
  try {
    const user = await env.registerUser('Hardening', 'hardening@example.test');

    // 1. Legacy /state returns 410 Gone when disabled
    const legacy = await env.api('/state', { token: user.token });
    assert.equal(legacy.status, 410);

    // 2. Heavy GET endpoints (/search, /rankings) enforce readHeavy rate limit
    assert.equal((await env.api('/search?q=test', { token: user.token })).status, 200);
    assert.equal((await env.api('/rankings?days=7', { token: user.token })).status, 200);
    const throttled = await env.api('/search?q=again', { token: user.token });
    assert.equal(throttled.status, 429);
    assert.ok(Number(throttled.headers.get('retry-after')) >= 1);

    // 3. /legal/support isolates rate limit per X-Forwarded-For IP (not proxy socket IP) and notifies admin
    for (let i = 0; i < 12; i++) {
      const res = await fetch(`${env.baseUrl}/legal/support`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Forwarded-For': '198.51.100.10',
        },
        body: new URLSearchParams({ email: 'a@example.test', note: `Support ${i}` }),
      });
      assert.equal(res.status, 201);
    }
    const blockedSameIp = await fetch(`${env.baseUrl}/legal/support`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Forwarded-For': '198.51.100.10',
      },
      body: new URLSearchParams({ email: 'a@example.test', note: 'Support 13' }),
    });
    assert.equal(blockedSameIp.status, 429);

    const allowedDifferentIp = await fetch(`${env.baseUrl}/legal/support`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Forwarded-For': '198.51.100.25',
      },
      body: new URLSearchParams({ email: 'b@example.test', note: 'Different IP support' }),
    });
    assert.equal(allowedDifferentIp.status, 201);
    assert.ok(alerts.length >= 1);

    // 4. Per-email brute-force lockout triggers after 10 failed logins
    const guestSess = await env.api('/session', { method: 'POST' });
    const guestToken = guestSess.body.token;
    await env.api('/action', {
      method: 'POST',
      token: guestToken,
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });
    for (let i = 0; i < 10; i++) {
      const fail = await env.api('/action', {
        method: 'POST',
        token: guestToken,
        body: { type: 'account', op: 'login', email: 'hardening@example.test', password: 'wrong-password' },
      });
      assert.equal(fail.status, 400);
    }
    const locked = await env.api('/action', {
      method: 'POST',
      token: guestToken,
      body: { type: 'account', op: 'login', email: 'hardening@example.test', password: 'TestPassword123!' },
    });
    assert.equal(locked.status, 429);
  } finally {
    await env.close();
  }
});

test('Beta moderation: content screening, 3-report auto-hide, admin alerts, and admin member search + hide_and_suspend', async () => {
  const alerts = [];
  const adminKey = '11'.repeat(32);
  const dir = await mkdtemp(join(tmpdir(), 'alinir-mod-'));
  const dbPath = join(dir, 'mod.sqlite');
  const server = createApi(dbPath, {
    demo: false,
    requireAccount: true,
    rateLimits: true,
    autoHideThreshold: 3,
    adminAlert: async payload => {
      alerts.push(payload);
      return true;
    },
    admin: { origin: 'http://127.0.0.1:4399', key: adminKey },
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  function adminReq(path, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: '127.0.0.1',
          port,
          path,
          method,
          headers: { Host: '127.0.0.1:4399', ...headers },
        },
        res => {
          const chunks = [];
          res.on('data', c => chunks.push(c));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
        },
      );
      req.on('error', reject);
      if (body) req.write(body);
      req.end();
    });
  }

  async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
    const res = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = text;
    }
    return { status: res.status, headers: res.headers, body: json };
  }
  async function reg(name, email) {
    const s = await api('/session', { method: 'POST' });
    const tkn = s.body.token;
    await api('/action', { method: 'POST', token: tkn, body: { type: 'acceptTerms', version: policyVersion, language: 'tr' } });
    const r = await api('/action', {
      method: 'POST',
      token: tkn,
      body: { type: 'account', op: 'register', name, email, password: 'TestPassword123!' },
    });
    return { token: r.body.token, id: r.body.state.me.id };
  }

  try {
    const author = await reg('ModAuthor', 'modauthor@example.test');
    const r1 = await reg('Rep1', 'rep1@example.test');
    const r2 = await reg('Rep2', 'rep2@example.test');
    const r3 = await reg('Rep3', 'rep3@example.test');

    // 1. Screening blocks spam/scam, severe abuse, repeated chars, 4+ links, but allows normal words like "siklon"
    const baseQ = {
      product: 'Dyson Siklon V15',
      brand: 'Dyson',
      category: 'Ev ve Mutfak',
      subcategory: 'Robot Süpürge',
      price: 24000,
      question: 'Siklon süpürge bu fiyata alınır mı?',
      details: 'Evde kedi tüyü var.',
    };
    const okQ = await api('/action', { method: 'POST', token: author.token, body: { type: 'question', question: baseQ } });
    assert.equal(okQ.status, 200);
    const postId = okQ.body.createdId;

    const spamRes = await api('/action', {
      method: 'POST',
      token: author.token,
      body: { type: 'entry', postId, entry: { text: 'Yatırımsız bonus kazanmak için hemen tıkla!', owns: false } },
    });
    assert.equal(spamRes.status, 400);

    const repeatRes = await api('/action', {
      method: 'POST',
      token: author.token,
      body: { type: 'entry', postId, entry: { text: 'Çooooooooooooooook iyi', owns: false } },
    });
    assert.equal(repeatRes.status, 400);

    const linkFloodRes = await api('/action', {
      method: 'POST',
      token: author.token,
      body: {
        type: 'entry',
        postId,
        entry: { text: 'https://a.test https://b.test https://c.test https://d.test', owns: false },
      },
    });
    assert.equal(linkFloodRes.status, 400);

    // Duplicate spam blocks 3rd identical long comment in 5 minutes
    const dupText = 'Bu ürünü iki aydır kullanıyorum gayet memnun kaldım tavsiye ederim.';
    assert.equal((await api('/action', { method: 'POST', token: r1.token, body: { type: 'entry', postId, entry: { text: dupText, owns: true } } })).status, 200);
    assert.equal((await api('/action', { method: 'POST', token: r1.token, body: { type: 'entry', postId, entry: { text: dupText, owns: true } } })).status, 200);
    assert.equal((await api('/action', { method: 'POST', token: r1.token, body: { type: 'entry', postId, entry: { text: dupText, owns: true } } })).status, 429);

    // 2. Three distinct reports auto-hide the post and trigger an urgent admin alert
    await api('/action', { method: 'POST', token: r1.token, body: { type: 'report', subject: author.id, postId, reason: 'spam' } });
    await api('/action', { method: 'POST', token: r2.token, body: { type: 'report', subject: author.id, postId, reason: 'spam' } });
    // Still visible after 2 reports
    assert.equal((await api(`/posts/${postId}`, { token: r3.token })).status, 200);

    await api('/action', { method: 'POST', token: r3.token, body: { type: 'report', subject: author.id, postId, reason: 'spam' } });
    // Auto-hidden after 3rd distinct report
    assert.equal((await api(`/posts/${postId}`, { token: r3.token })).status, 404);
    assert.ok(alerts.some(a => a.urgent && /otomatik gizlendi/i.test(a.subject)));

    // 3. Admin panel supports search, members tab, and hide_and_suspend
    const authHeader = 'Basic ' + Buffer.from(`operator:${adminKey}`).toString('base64');
    const adminSearch = await adminReq('/admin?tab=members&q=ModAuthor', {
      headers: { Authorization: authHeader },
    });
    assert.equal(adminSearch.status, 200);
    assert.match(adminSearch.text, /ModAuthor/);

    const reportsList = await adminReq('/admin?tab=reports&reason=spam&q=ModAuthor', {
      headers: { Authorization: authHeader },
    });
    assert.equal(reportsList.status, 200);
    const reportIdMatch = /tab=reports&amp;id=([a-z0-9-]+)/i.exec(reportsList.text);
    assert.ok(reportIdMatch);

    const formBody = new URLSearchParams({ kind: 'report', id: reportIdMatch[1], operation: 'hide_and_suspend' }).toString();
    const combo = await adminReq('/admin', {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:4399',
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': String(Buffer.byteLength(formBody)),
      },
      body: formBody,
    });
    assert.equal(combo.status, 303);

    // Author is now suspended and cannot publish
    const blockedPost = await api('/action', {
      method: 'POST',
      token: author.token,
      body: { type: 'question', question: { ...baseQ, product: 'Yeni Ürün' } },
    });
    assert.equal(blockedPost.status, 403);
  } finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});

test('Guest read-only browse mode: browse feed, detail, search, and media after terms while blocking all writes', async () => {
  const env = await startServer({ guestBrowse: true });
  try {
    const author = await env.registerUser('Seller', 'seller@example.test');
    const created = await env.api('/action', {
      method: 'POST',
      token: author.token,
      body: {
        type: 'question',
        question: {
          product: 'AirPods Pro 2',
          brand: 'Apple',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 9500,
          question: 'Günlük kullanım için alınır mı?',
          details: 'Ofiste kullanacağım.',
          photo: TINY_PNG_BASE64,
        },
      },
    });
    assert.equal(created.status, 200);
    const postId = created.body.createdId;
    const imagePath = created.body.state.posts[0].image;

    // 1. Unauthenticated requests remain 401
    assert.equal((await env.api('/feed')).status, 401);

    // 2. Guest without terms acceptance gets 428 on /feed
    const rawSession = await env.api('/session', { method: 'POST' });
    const rawToken = rawSession.body.token;
    assert.equal((await env.api('/feed', { token: rawToken })).status, 428);

    // 3. After accepting terms, guest can browse bootstrap, feed, detail, search, and media
    const accepted = await env.api('/action', {
      method: 'POST',
      token: rawToken,
      headers: { 'X-Alinir-Mode': 'delta' },
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.state.me.guestBrowseReady, true);
    assert.equal(accepted.body.state.posts.length, 1);

    const feedRes = await env.api('/feed?view=all&includePeople=1', { token: rawToken });
    assert.equal(feedRes.status, 200);
    assert.equal(feedRes.body.posts[0].id, postId);

    const detailRes = await env.api(`/posts/${postId}`, { token: rawToken });
    assert.equal(detailRes.status, 200);

    const searchRes = await env.api('/search?q=AirPods', { token: rawToken });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.posts.length, 1);

    const imgRes = await fetch(env.baseUrl + imagePath, { headers: { Authorization: `Bearer ${rawToken}` } });
    assert.equal(imgRes.status, 200);

    // 4. Guest still cannot vote, comment, ask, upload media, or fetch link previews
    assert.equal((await env.api('/action', { method: 'POST', token: rawToken, body: { type: 'vote', postId, choice: 'buy' } })).status, 403);
    assert.equal((await env.api('/action', { method: 'POST', token: rawToken, body: { type: 'save', postId } })).status, 403);
    assert.equal((await env.api('/action', { method: 'POST', token: rawToken, body: { type: 'entry', postId, entry: { text: 'Alınır', owns: false } } })).status, 403);
    assert.equal((await env.api('/link-preview', { method: 'POST', token: rawToken, body: { url: 'https://example.com' } })).status, 403);
    const uploadRes = await fetch(`${env.baseUrl}/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${rawToken}`, 'Content-Type': 'application/octet-stream' },
      body: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    assert.equal(uploadRes.status, 403);
  } finally {
    await env.close();
  }
});

test('Signup automatic email verification sends 6-digit code when opted in and verifies cleanly', async () => {
  const deliveries = [];
  const env = await startServer({
    mailTransport: async mail => {
      deliveries.push(mail);
    },
  });
  try {
    const guest = await env.api('/session', { method: 'POST' });
    await env.api('/action', {
      method: 'POST',
      token: guest.body.token,
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });

    const reg = await env.api('/action', {
      method: 'POST',
      token: guest.body.token,
      body: {
        type: 'account',
        op: 'register',
        email: 'autoverify@example.test',
        name: 'Oto Doğrulama',
        username: 'oto_dogrulama',
        password: 'password1234',
        language: 'tr',
        sendVerifyEmail: true,
      },
    });
    assert.equal(reg.status, 200);
    assert.equal(reg.body.emailVerificationSent, true);
    assert.equal(reg.body.state.me.account.emailVerified, undefined);
    // Allow microtask delivery
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(deliveries.length, 1);
    assert.equal(deliveries[0].purpose, 'verify');
    assert.equal(deliveries[0].email, 'autoverify@example.test');
    assert.match(deliveries[0].code, /^\d{6}$/);

    // Wrong code rejected
    const bad = await env.api('/action', {
      method: 'POST',
      token: reg.body.token,
      body: { type: 'account', op: 'emailVerifyFinish', code: '000000' === deliveries[0].code ? '999999' : '000000' },
    });
    assert.equal(bad.status, 400);

    // Correct code verifies email
    const ok = await env.api('/action', {
      method: 'POST',
      token: reg.body.token,
      body: { type: 'account', op: 'emailVerifyFinish', code: deliveries[0].code },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.state.me.account.emailVerified, true);
  } finally {
    await env.close();
  }
});

test('Scaling cache and /sync payload: /search and /rankings keep viewer privacy across cache hits and invalidate on writes', async () => {
  const env = await startServer();
  try {
    const alice = await env.registerUser('ScaleAlice', 'scale-alice@example.test');
    const bob = await env.registerUser('ScaleBob', 'scale-bob@example.test');
    const carol = await env.registerUser('ScaleCarol', 'scale-carol@example.test');
    const dave = await env.registerUser('ScaleDave', 'scale-dave@example.test');

    const created = await env.api('/action', {
      method: 'POST',
      token: alice.token,
      body: {
        type: 'question',
        question: {
          product: 'Sony WH-1000XM5',
          brand: 'Sony',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 12000,
          question: 'Sony kulaklık alınır mı?',
          details: 'Yolculuk için.',
        },
      },
    });
    const postId = created.body.createdId;

    // Bob votes skip + adds a private defer note; Bob, Carol, Dave rate the product (3 raters for rankings)
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'vote', postId, choice: 'skip', round: 0 },
    });
    await env.api('/action', {
      method: 'POST',
      token: bob.token,
      body: { type: 'defer', postId, round: 0, note: 'Sadece Bob görmeli' },
    });
    for (const user of [bob, carol, dave]) {
      const rateRes = await env.api('/action', {
        method: 'POST',
        token: user.token,
        body: { type: 'rating', postId, scores: { 'Ses kalitesi': 9 } },
      });
      assert.equal(rateRes.status, 200);
    }

    // First /search populates cache (for Bob) -> Bob sees his own vote & private defer note
    const searchBob = await env.api('/search?category=Elektronik&sub=Kulakl%C4%B1k', { token: bob.token });
    assert.equal(searchBob.status, 200);
    assert.equal(searchBob.body.posts.length, 1);
    assert.equal(searchBob.body.posts[0].votes[bob.id]?.deferred?.note, 'Sadece Bob görmeli');

    // Second /search hits cache (for Carol) -> Carol MUST NOT see Bob's vote or private defer note
    const searchCarol = await env.api('/search?category=Elektronik&sub=Kulakl%C4%B1k', { token: carol.token });
    assert.equal(searchCarol.status, 200);
    assert.equal(searchCarol.body.posts[0].votes[bob.id], undefined);
    assert.equal(searchCarol.body.posts[0].voteSummary.skip, 1);

    // /rankings hits cache cleanly and separates viewer votes/ratings
    const rankBob = await env.api('/rankings?days=7&category=Elektronik&sub=Kulakl%C4%B1k', { token: bob.token });
    const rankCarol = await env.api('/rankings?days=7&category=Elektronik&sub=Kulakl%C4%B1k', { token: carol.token });
    assert.equal(rankBob.status, 200);
    assert.equal(rankBob.body.entries.length, 1);
    assert.equal(rankBob.body.entries[0].post.votes[bob.id]?.deferred?.note, 'Sadece Bob görmeli');
    assert.equal(rankCarol.body.entries[0].post.votes[bob.id], undefined);

    // New post in same subcategory invalidates feedRev & cache immediately
    const created2 = await env.api('/action', {
      method: 'POST',
      token: carol.token,
      body: {
        type: 'question',
        question: {
          product: 'Bose QC Ultra',
          brand: 'Bose',
          category: 'Elektronik',
          subcategory: 'Kulaklık',
          price: 14000,
          question: 'Bose alınır mı?',
          details: '',
        },
      },
    });
    assert.equal(created2.status, 200);
    const searchAfterWrite = await env.api('/search?category=Elektronik&sub=Kulakl%C4%B1k', { token: carol.token });
    assert.equal(searchAfterWrite.body.posts.length, 2);

    // /sync returns revision, feedRev, memberRev, and unread
    const syncRes = await env.api('/sync', { token: alice.token });
    assert.equal(syncRes.status, 200);
    assert.equal(typeof syncRes.body.feedRev, 'number');
    assert.equal(typeof syncRes.body.memberRev, 'number');
    assert.equal(typeof syncRes.body.unread, 'number');
    assert.ok(syncRes.body.feedRev >= 1);
  } finally {
    await env.close();
  }
});

test('Image moderation blocks banned SHA-256 photo hashes across accounts and supports external classifier hook', async () => {
  const adminKey = 'b'.repeat(64);
  let classifierVerdict = { allowed: true };
  let classifierCalls = 0;

  const fixedPort = 4390 + Math.floor(Math.random() * 500);
  const fixedOrigin = `http://127.0.0.1:${fixedPort}`;
  const tempDir = await mkdtemp(join(tmpdir(), 'alinir-imgmod-'));
  const dbPath = join(tempDir, 'test.sqlite');
  const server = createApi(dbPath, {
    demo: false,
    requireAccount: true,
    rateLimits: false,
    pushTransport: null,
    admin: { origin: fixedOrigin, key: adminKey },
    imageClassifier: async () => {
      classifierCalls++;
      return classifierVerdict;
    },
  });
  await new Promise(resolve => server.listen(fixedPort, '127.0.0.1', resolve));

  const callApi = async (path, { method = 'GET', token, body } = {}) => {
    const res = await fetch(`${fixedOrigin}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
    return { status: res.status, body: parsed };
  };

  const register = async (name, email) => {
    const s = await callApi('/session', { method: 'POST' });
    await callApi('/action', {
      method: 'POST',
      token: s.body.token,
      body: { type: 'acceptTerms', version: policyVersion, language: 'tr' },
    });
    const r = await callApi('/action', {
      method: 'POST',
      token: s.body.token,
      body: { type: 'account', op: 'register', name, email, password: 'password1234' },
    });
    return { token: r.body.token, id: r.body.state.me.id };
  };

  const basicAuth = 'Basic ' + Buffer.from(`operator:${adminKey}`).toString('base64');

  try {
    // 1. /health reports external+hash mode
    const health = await callApi('/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.imageModeration, 'external+hash');

    const uploader = await register('Uploader', 'img-up@example.test');
    const reporter = await register('Reporter', 'img-rep@example.test');
    const reuploader = await register('Reuploader', 'img-reup@example.test');

    // 2. External classifier rejects unsafe upload
    classifierVerdict = { allowed: false, reason: 'nsfw' };
    const rejectedUpload = await fetch(`${fixedOrigin}/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${uploader.token}`, 'Content-Type': 'application/octet-stream' },
      body: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    assert.equal(rejectedUpload.status, 400);
    assert.ok(classifierCalls >= 1);

    // 3. Allowed upload creates a post with a photo
    classifierVerdict = { allowed: true };
    const created = await callApi('/action', {
      method: 'POST',
      token: uploader.token,
      body: {
        type: 'question',
        question: {
          product: 'Moderation Test Camera',
          brand: 'Canon',
          category: 'Elektronik',
          subcategory: 'Kamera',
          price: 15000,
          question: 'Kamera alınır mı?',
          details: '',
          photos: [TINY_PNG_BASE64],
        },
      },
    });
    assert.equal(created.status, 200);
    const postId = created.body.createdId;

    // 4. Reporter flags post as unsafe; admin blocks photos via block_photos
    assert.equal(
      (
        await callApi('/action', {
          method: 'POST',
          token: reporter.token,
          body: { type: 'report', subject: uploader.id, postId, reason: 'unsafe' },
        })
      ).status,
      200,
    );
    const queue = await fetch(`${fixedOrigin}/admin`, { headers: { Authorization: basicAuth } });
    const reportId = (await queue.text()).match(/&amp;id=([a-f0-9-]+)/)?.[1];
    assert.ok(reportId);

    const blockRes = await fetch(`${fixedOrigin}/admin`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Authorization: basicAuth,
        Origin: fixedOrigin,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ kind: 'report', operation: 'block_photos', id: reportId }).toString(),
    });
    assert.equal(blockRes.status, 303);

    // 5. Another user trying to re-upload the exact same image (binary OR base64) is blocked by SHA-256 hash list
    const reupBinary = await fetch(`${fixedOrigin}/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reuploader.token}`, 'Content-Type': 'application/octet-stream' },
      body: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    assert.equal(reupBinary.status, 400);

    const reupBase64 = await callApi('/action', {
      method: 'POST',
      token: reuploader.token,
      body: {
        type: 'question',
        question: {
          product: 'Reupload Item',
          brand: 'Canon',
          category: 'Elektronik',
          subcategory: 'Kamera',
          price: 15000,
          question: 'Tekrar yüklenen görsel?',
          details: '',
          photos: [TINY_PNG_BASE64],
        },
      },
    });
    assert.equal(reupBase64.status, 400);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(tempDir, { recursive: true, force: true });
  }
});
