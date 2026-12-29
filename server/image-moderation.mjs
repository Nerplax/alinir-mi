import { createHash } from 'node:crypto';
import { ApiError } from './accounts.mjs';

export function hashImageBytes(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function createImageModerator(
  db,
  { env = process.env, fetcher = fetch, classifier } = {},
) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS blocked_media_hashes (
      hash TEXT PRIMARY KEY,
      reason TEXT NOT NULL,
      created INTEGER NOT NULL
    );
  `);

  const findBlocked = db.prepare('SELECT reason FROM blocked_media_hashes WHERE hash = ?');
  const insertBlocked = db.prepare(
    'INSERT OR REPLACE INTO blocked_media_hashes (hash, reason, created) VALUES (?, ?, ?)',
  );
  const deleteBlocked = db.prepare('DELETE FROM blocked_media_hashes WHERE hash = ?');

  const endpoint = env.ALINIR_IMAGE_MODERATION_URL?.trim();
  const apiKey = env.ALINIR_IMAGE_MODERATION_KEY?.trim();
  const strict = env.ALINIR_IMAGE_MODERATION_STRICT === '1';
  const hasExternal = Boolean(classifier || endpoint);

  async function runExternalCheck(buffer, hash, ownerId) {
    if (classifier) {
      return await classifier(buffer, { hash, ownerId });
    }
    if (!endpoint) return { allowed: true };
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'image/jpeg',
        'X-Image-SHA256': hash,
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: buffer,
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      throw new Error(`Image moderation status ${response.status}`);
    }
    return await response.json();
  }

  function isHashBlocked(hash) {
    return typeof hash === 'string' && hash.length === 64 && Boolean(findBlocked.get(hash));
  }

  function blockHash(hash, reason = 'unsafe') {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) return false;
    insertBlocked.run(hash.toLowerCase(), String(reason || 'unsafe').slice(0, 60), Date.now());
    return true;
  }

  function unblockHash(hash) {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) return false;
    return deleteBlocked.run(hash.toLowerCase()).changes > 0;
  }

  async function screenBuffer(buffer, { ownerId } = {}) {
    const hash = hashImageBytes(buffer);
    if (isHashBlocked(hash)) {
      throw new ApiError('Bu görsel topluluk kurallarına aykırı olduğu için yüklenemiyor.', 400);
    }
    if (hasExternal) {
      let verdict;
      try {
        verdict = await runExternalCheck(buffer, hash, ownerId);
      } catch (err) {
        if (strict) {
          throw new ApiError('Görsel güvenlik kontrolü şu an yapılamadı. Biraz sonra tekrar dene.', 503);
        }
        console.warn(
          'Image moderation check skipped:',
          err instanceof Error ? err.message : 'unknown error',
        );
        return { hash };
      }
      if (verdict && (verdict.blocked === true || verdict.allowed === false)) {
        throw new ApiError('Bu görsel güvenlik filtresine takıldığı için yüklenemedi.', 400);
      }
    }
    return { hash };
  }

  return {
    mode: hasExternal ? 'external+hash' : 'hash',
    hasExternal,
    hashBytes: hashImageBytes,
    isHashBlocked,
    blockHash,
    unblockHash,
    screenBuffer,
  };
}
