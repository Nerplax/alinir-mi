import { createHash, createHmac, randomUUID } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { photoLimit, photoPaths } from '../../shared/model.ts';
import { ApiError } from '../accounts.mjs';
import { preparePhoto, UPLOAD_TOKEN_RE } from '../media.mjs';

const UPLOAD_TTL_MS = 60 * 60_000;

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key, value) {
  return createHmac('sha256', key).update(value).digest();
}

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * Generates a standard AWS Signature Version 4 presigned GET URL for any S3-compatible store
 * (Tigris, Cloudflare R2, AWS S3, MinIO) without extra runtime dependencies.
 */
export function presignS3GetUrl(settings, storageKey, expiresSeconds = 900, now = new Date()) {
  const endpointUrl = new URL(settings.endpoint);
  const host = settings.forcePathStyle ? endpointUrl.host : `${settings.bucket}.${endpointUrl.host}`;
  const encodedKey = storageKey.split('/').map(encodeRfc3986).join('/');
  const canonicalUri = settings.forcePathStyle ? `/${encodeRfc3986(settings.bucket)}/${encodedKey}` : `/${encodedKey}`;

  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = iso.slice(0, 15) + 'Z';
  const dateStamp = amzDate.slice(0, 8);
  const region = settings.region || 'auto';
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const expires = Math.max(60, Math.min(3600, Math.floor(expiresSeconds)));

  const queryParams = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${settings.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host'],
  ].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const canonicalQuery = queryParams.map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`).join('&');
  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = ['GET', canonicalUri, canonicalQuery, canonicalHeaders, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${settings.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return `${endpointUrl.protocol}//${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function s3MediaSettings(env = process.env) {
  const bucket = env.ALINIR_MEDIA_S3_BUCKET?.trim();
  const endpoint = env.ALINIR_MEDIA_S3_ENDPOINT?.trim();
  const accessKeyId = env.ALINIR_MEDIA_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.ALINIR_MEDIA_S3_SECRET_ACCESS_KEY?.trim();
  if (!bucket || !endpoint || !accessKeyId || !secretAccessKey) return null;
  const region = env.ALINIR_MEDIA_S3_REGION?.trim() || 'auto';
  const prefix = (env.ALINIR_MEDIA_S3_PREFIX?.trim() || 'alinir-mi/media').replace(/^\/+|\/+$/g, '');
  let localEndpoint = false;
  try {
    const parsed = new URL(endpoint);
    localEndpoint = ['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch {
    localEndpoint = false;
  }
  const forcePathStyle =
    env.ALINIR_MEDIA_S3_FORCE_PATH_STYLE !== undefined
      ? env.ALINIR_MEDIA_S3_FORCE_PATH_STYLE === '1'
      : localEndpoint;
  return { bucket, endpoint, region, prefix, accessKeyId, secretAccessKey, forcePathStyle };
}

export function createS3ObjectBackend(settings) {
  const client = new S3Client({
    region: settings.region,
    endpoint: settings.endpoint,
    credentials: {
      accessKeyId: settings.accessKeyId,
      secretAccessKey: settings.secretAccessKey,
    },
    forcePathStyle: Boolean(settings.forcePathStyle),
  });

  return {
    async put(key, bytes) {
      await client.send(
        new PutObjectCommand({
          Bucket: settings.bucket,
          Key: `${settings.prefix}/${key}`,
          Body: bytes,
          ContentType: 'image/jpeg',
        }),
      );
      return `${settings.prefix}/${key}`;
    },
    async get(storageKey) {
      const result = await client.send(
        new GetObjectCommand({
          Bucket: settings.bucket,
          Key: storageKey,
        }),
      );
      if (!result.Body) return null;
      return Buffer.from(await result.Body.transformToByteArray());
    },
    signGet(storageKey, expiresSeconds = 900) {
      return presignS3GetUrl(settings, storageKey, expiresSeconds);
    },
    async remove(storageKey) {
      try {
        await client.send(
          new DeleteObjectCommand({
            Bucket: settings.bucket,
            Key: storageKey,
          }),
        );
      } catch {
        // Best-effort object cleanup; metadata row is already removed in SQLite.
      }
    },
  };
}

export function createMediaStore(database, { externalBackend, imageModerator } = {}) {
  const backend = externalBackend ?? (() => {
    const settings = s3MediaSettings();
    return settings ? createS3ObjectBackend(settings) : null;
  })();

  const insertMedia = database.prepare(
    'INSERT INTO media (id, postId, entryId, bytes, storageKey, sha256) VALUES (?,?,?,?,?,?)',
  );
  const selectMedia = database.prepare('SELECT bytes, postId, entryId, storageKey, sha256 FROM media WHERE id=?');
  const selectMediaMeta = database.prepare('SELECT postId, entryId, storageKey, sha256 FROM media WHERE id=?');
  const selectByOwner = database.prepare('SELECT id, storageKey FROM media WHERE id=? AND postId=?');
  const selectByPost = database.prepare('SELECT id, storageKey FROM media WHERE postId=?');
  const selectByPostEntry = database.prepare('SELECT id, storageKey FROM media WHERE postId=? AND entryId=?');
  const deleteByOwner = database.prepare('DELETE FROM media WHERE id=? AND postId=?');
  const deleteByPost = database.prepare('DELETE FROM media WHERE postId=?');
  const deleteByPostEntry = database.prepare('DELETE FROM media WHERE postId=? AND entryId=?');

  const insertUpload = database.prepare(
    'INSERT INTO media_uploads (id, ownerId, bytes, storageKey, sha256, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const selectUpload = database.prepare(
    'SELECT id, bytes, storageKey, sha256, createdAt FROM media_uploads WHERE id = ? AND ownerId = ?',
  );
  const deleteUpload = database.prepare('DELETE FROM media_uploads WHERE id = ? AND ownerId = ?');
  const selectUploadsByOwner = database.prepare('SELECT id, storageKey FROM media_uploads WHERE ownerId = ?');
  const deleteUploadsByOwner = database.prepare('DELETE FROM media_uploads WHERE ownerId = ?');
  const selectExpiredUploads = database.prepare('SELECT id, storageKey FROM media_uploads WHERE createdAt < ?');
  const deleteExpiredUploads = database.prepare('DELETE FROM media_uploads WHERE createdAt < ?');

  const pendingDeletes = [];

  async function stageUploads(buffers, hashes = []) {
    if (!backend || !buffers.length) {
      return buffers.map((bytes, idx) => ({
        bytes,
        storageKey: null,
        sha256: hashes[idx] ?? (imageModerator ? imageModerator.hashBytes(bytes) : sha256Hex(bytes)),
      }));
    }
    const staged = [];
    for (let i = 0; i < buffers.length; i++) {
      const bytes = buffers[i];
      const id = randomUUID();
      const storageKey = await backend.put(`${id}.jpg`, bytes);
      staged.push({
        id,
        bytes: Buffer.alloc(0),
        storageKey,
        sha256: hashes[i] ?? (imageModerator ? imageModerator.hashBytes(bytes) : sha256Hex(bytes)),
      });
    }
    return staged;
  }

  /**
   * Stores a validated binary image in media_uploads (and S3 if enabled) so subsequent POST /action
   * only transmits lightweight upload:<uuid> tokens instead of megabytes of base64 JSON.
   */
  async function createBinaryUpload(ownerId, jpegBuffer) {
    const screened = imageModerator
      ? await imageModerator.screenBuffer(jpegBuffer, { ownerId })
      : { hash: sha256Hex(jpegBuffer) };
    const cutoff = Date.now() - UPLOAD_TTL_MS;
    if (backend) {
      for (const stale of selectExpiredUploads.all(cutoff)) {
        if (stale.storageKey) pendingDeletes.push(stale.storageKey);
      }
    }
    deleteExpiredUploads.run(cutoff);

    const id = randomUUID();
    let storageKey = null;
    let storedBytes = jpegBuffer;
    if (backend) {
      storageKey = await backend.put(`${id}.jpg`, jpegBuffer);
      storedBytes = Buffer.alloc(0);
    }
    insertUpload.run(id, ownerId, storedBytes, storageKey, screened.hash, Date.now());
    await flushDeletes();
    return `upload:${id}`;
  }

  /**
   * Accepts mixed photo inputs: either pre-uploaded "upload:<uuid>" tokens (from POST /media/upload)
   * or legacy base64 strings.
   */
  async function prepareMixedPhotos(ownerId, list, legacy) {
    if (list !== undefined && (!Array.isArray(list) || list.length > photoLimit || list.some(item => !item))) {
      throw new ApiError('En fazla 6 fotoğraf ekleyebilirsin.');
    }
    const items = list ?? (legacy === undefined || legacy === '' ? [] : [legacy]);
    const resolved = [];
    const rawBase64 = [];
    const rawHashes = [];
    const base64Positions = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (typeof item === 'string' && UPLOAD_TOKEN_RE.test(item)) {
        const uploadId = item.slice(7);
        const row = selectUpload.get(uploadId, ownerId);
        if (!row || Date.now() - row.createdAt > UPLOAD_TTL_MS) {
          throw new ApiError('Yüklenen fotoğrafın süresi doldu. Fotoğrafı tekrar seç.');
        }
        const uploadHash = row.sha256 || (row.bytes?.length ? sha256Hex(row.bytes) : null);
        if (uploadHash && imageModerator?.isHashBlocked(uploadHash)) {
          throw new ApiError('Bu görsel topluluk kurallarına aykırı olduğu için yüklenemiyor.', 400);
        }
        resolved.push({
          id: row.id,
          bytes: row.bytes,
          storageKey: row.storageKey ?? null,
          sha256: uploadHash,
          claimUploadId: row.id,
          ownerId,
        });
      } else {
        const bytes = await preparePhoto(item);
        const screened = imageModerator
          ? await imageModerator.screenBuffer(bytes, { ownerId })
          : { hash: sha256Hex(bytes) };
        rawBase64.push(bytes);
        rawHashes.push(screened.hash);
        base64Positions.push(i);
        resolved.push(null);
      }
    }

    if (rawBase64.length) {
      const staged = await stageUploads(rawBase64, rawHashes);
      for (let j = 0; j < staged.length; j++) {
        resolved[base64Positions[j]] = staged[j];
      }
    }
    return resolved;
  }

  function savePhoto(upload, postId, entryId = null) {
    const isStaged = upload && typeof upload === 'object' && 'bytes' in upload && !(upload instanceof Uint8Array);
    const id = (isStaged && upload.id) || randomUUID();
    const bytes = isStaged ? upload.bytes : upload;
    const storageKey = isStaged ? upload.storageKey ?? null : null;
    const sha256 = isStaged
      ? upload.sha256 ?? (bytes?.length ? sha256Hex(bytes) : null)
      : bytes?.length
        ? sha256Hex(bytes)
        : null;
    if (isStaged && upload.claimUploadId) {
      const removed = deleteUpload.run(upload.claimUploadId, upload.ownerId);
      if (!removed.changes) throw new ApiError('Yüklenen fotoğraf daha önce kullanıldı. Fotoğrafı tekrar seç.', 409);
    }
    insertMedia.run(id, postId, entryId, bytes, storageKey, sha256);
    return '/media/' + id;
  }

  function replacePhoto(previous, upload, remove, ownerId, slot) {
    if (!upload && !remove) return previous;
    if (previous?.startsWith('/media/')) {
      const id = previous.slice(7);
      const existing = selectByOwner.get(id, ownerId);
      if (existing?.storageKey && backend) pendingDeletes.push(existing.storageKey);
      deleteByOwner.run(id, ownerId);
    }
    return upload ? savePhoto(upload, ownerId, slot) : undefined;
  }

  function replacePhotos(previous, uploads, remove, owner, slot, keep) {
    const old = photoPaths(previous);
    if (keep !== undefined && (!Array.isArray(keep) || keep.some(path => !old.includes(path)))) {
      throw new ApiError('Fotoğraf listesi değişti. Soruyu yeniden aç.', 409);
    }
    const kept = keep === undefined ? (remove || uploads.length ? [] : old) : [...new Set(keep)];
    if (kept.length + uploads.length > photoLimit) {
      throw new ApiError('En fazla 6 fotoğraf ekleyebilirsin.');
    }
    for (const path of old) {
      if (!kept.includes(path)) replacePhoto(path, undefined, true, owner, slot);
    }
    const paths = [...kept, ...uploads.map(upload => savePhoto(upload, owner, slot))];
    return { image: paths[0], images: paths.length > 1 ? paths : undefined };
  }

  function removeById(postId, id) {
    if (backend) {
      const existing = selectByOwner.get(id, postId);
      if (existing?.storageKey) pendingDeletes.push(existing.storageKey);
    }
    deleteByOwner.run(id, postId);
  }

  function removeByEntry(postId, entryId) {
    if (backend) {
      for (const row of selectByPostEntry.all(postId, entryId)) {
        if (row.storageKey) pendingDeletes.push(row.storageKey);
      }
    }
    deleteByPostEntry.run(postId, entryId);
  }

  function removeByEntries(postId, entryIds) {
    for (const entryId of entryIds) removeByEntry(postId, entryId);
  }

  function removeAllForPost(postId) {
    if (backend) {
      for (const row of selectByPost.all(postId)) {
        if (row.storageKey) pendingDeletes.push(row.storageKey);
      }
    }
    deleteByPost.run(postId);
  }

  function removeUploadsForOwner(ownerId) {
    if (backend) {
      for (const row of selectUploadsByOwner.all(ownerId)) {
        if (row.storageKey) pendingDeletes.push(row.storageKey);
      }
    }
    deleteUploadsByOwner.run(ownerId);
  }

  function discardDeletes() {
    pendingDeletes.length = 0;
  }

  async function flushDeletes() {
    if (!backend || !pendingDeletes.length) return;
    const keys = pendingDeletes.splice(0, pendingDeletes.length);
    await Promise.allSettled(keys.map(key => backend.remove(key)));
  }

  function readPhotoMeta(id) {
    const item = selectMediaMeta.get(id);
    return item ? { postId: item.postId, entryId: item.entryId, storageKey: item.storageKey } : null;
  }

  function signedUrl(storageKey, expiresSeconds = 900) {
    if (!storageKey || !backend || typeof backend.signGet !== 'function') return null;
    return backend.signGet(storageKey, expiresSeconds);
  }

  async function readPhoto(id) {
    const item = selectMedia.get(id);
    if (!item) return null;
    if (item.storageKey && backend) {
      const bytes = await backend.get(item.storageKey);
      if (!bytes) return null;
      return { bytes, postId: item.postId, entryId: item.entryId };
    }
    return { bytes: item.bytes, postId: item.postId, entryId: item.entryId };
  }

  function blockPhotoHashes(mediaIds, reason = 'unsafe') {
    if (!imageModerator || !Array.isArray(mediaIds)) return 0;
    let blocked = 0;
    for (const id of mediaIds) {
      const row = selectMedia.get(id);
      if (!row) continue;
      const hash = row.sha256 || (row.bytes?.length ? sha256Hex(row.bytes) : null);
      if (hash && imageModerator.blockHash(hash, reason)) blocked++;
    }
    return blocked;
  }

  return {
    externalEnabled: !!backend,
    stageUploads,
    createBinaryUpload,
    prepareMixedPhotos,
    savePhoto,
    replacePhoto,
    replacePhotos,
    removeById,
    removeByEntry,
    removeByEntries,
    removeAllForPost,
    removeUploadsForOwner,
    discardDeletes,
    flushDeletes,
    readPhotoMeta,
    signedUrl,
    readPhoto,
    blockPhotoHashes,
  };
}
