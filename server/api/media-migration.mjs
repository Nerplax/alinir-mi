import { createHash } from 'node:crypto';

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export async function migrateMediaToS3(
  database,
  backend,
  { dryRun = false, keepBlobs = false, batchSize = 20, vacuum = false, onProgress } = {},
) {
  const cols = database.prepare('PRAGMA table_info(media)').all();
  if (!cols.some(col => col.name === 'storageKey')) {
    database.exec('ALTER TABLE media ADD COLUMN storageKey TEXT');
  }

  const stats = database
    .prepare('SELECT COUNT(*) AS count, COALESCE(SUM(length(bytes)), 0) AS totalBytes FROM media WHERE storageKey IS NULL AND length(bytes) > 0')
    .get();
  const pendingCount = Number(stats?.count ?? 0);
  const pendingBytes = Number(stats?.totalBytes ?? 0);

  if (dryRun || pendingCount === 0) {
    return {
      dryRun,
      pendingCount,
      pendingBytes,
      migrated: 0,
      bytesMoved: 0,
      bytesFreed: 0,
      vacuumed: false,
      failed: [],
    };
  }

  if (!backend) {
    throw new Error('S3 media backend is not configured. Set ALINIR_MEDIA_S3_* environment variables.');
  }

  const limit = Math.max(1, Math.min(200, Math.floor(batchSize) || 20));
  const selectBatch = database.prepare(
    'SELECT id, bytes FROM media WHERE storageKey IS NULL AND length(bytes) > 0 AND id > ? ORDER BY id LIMIT ?',
  );
  const updateClear = database.prepare('UPDATE media SET storageKey = ?, bytes = ? WHERE id = ?');
  const updateKeep = database.prepare('UPDATE media SET storageKey = ? WHERE id = ?');
  const emptyBlob = Buffer.alloc(0);

  let cursor = '';
  let migrated = 0;
  let bytesMoved = 0;
  let bytesFreed = 0;
  const failed = [];

  while (true) {
    const rows = selectBatch.all(cursor, limit);
    if (!rows.length) break;
    for (const row of rows) {
      cursor = row.id;
      const bytes = Buffer.from(row.bytes);
      const expectedHash = sha256(bytes);
      try {
        const storageKey = await backend.put(`${row.id}.jpg`, bytes);
        const readBack = await backend.get(storageKey);
        if (!readBack) {
          failed.push({ id: row.id, reason: 'Uploaded object could not be read back for verification.' });
          continue;
        }
        const readBuffer = Buffer.from(readBack);
        if (readBuffer.length !== bytes.length || sha256(readBuffer) !== expectedHash) {
          failed.push({ id: row.id, reason: 'SHA-256 verification mismatch after upload.' });
          continue;
        }
        if (keepBlobs) {
          updateKeep.run(storageKey, row.id);
        } else {
          updateClear.run(storageKey, emptyBlob, row.id);
          bytesFreed += bytes.length;
        }
        migrated++;
        bytesMoved += bytes.length;
        onProgress?.({ id: row.id, storageKey, size: bytes.length, migrated, total: pendingCount });
      } catch (error) {
        failed.push({ id: row.id, reason: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  let vacuumed = false;
  if (vacuum && migrated > 0 && !keepBlobs && failed.length === 0) {
    database.exec('VACUUM');
    vacuumed = true;
  }

  return {
    dryRun: false,
    pendingCount,
    pendingBytes,
    migrated,
    bytesMoved,
    bytesFreed,
    vacuumed,
    failed,
  };
}
