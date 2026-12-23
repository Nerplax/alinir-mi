import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createS3ObjectBackend, s3MediaSettings } from '../server/api/media-store.mjs';
import { migrateMediaToS3 } from '../server/api/media-migration.mjs';

function parseArgs(argv) {
  const args = {
    db: process.env.ALINIR_DB_PATH || 'server/data/alinir.sqlite',
    dryRun: false,
    keepBlobs: false,
    vacuum: false,
    batchSize: 20,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--keep-blobs') args.keepBlobs = true;
    else if (arg === '--vacuum') args.vacuum = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--db' && argv[i + 1]) args.db = argv[++i];
    else if (arg === '--batch' && argv[i + 1]) args.batchSize = Number(argv[++i]) || 20;
  }
  return args;
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage: node scripts/migrate-media-to-s3.mjs [options]

Options:
  --db <path>     SQLite database file (default: ALINIR_DB_PATH or server/data/alinir.sqlite)
  --dry-run       Inspect how many SQLite media blobs would be migrated without modifying anything
  --keep-blobs    Copy to S3 and record storageKey, but do not clear SQLite blob bytes
  --vacuum        Run SQLite VACUUM after all uploads are verified and blobs cleared
  --batch <n>     Number of rows per batch (default: 20)
`);
  process.exit(0);
}

const dbPath = resolve(args.db);
if (!existsSync(dbPath)) {
  console.error(`Database file not found: ${dbPath}`);
  process.exit(1);
}

const settings = s3MediaSettings(process.env);
if (!args.dryRun && !settings) {
  console.error(
    'Missing S3 media settings. Define ALINIR_MEDIA_S3_BUCKET, ALINIR_MEDIA_S3_ENDPOINT, ALINIR_MEDIA_S3_ACCESS_KEY_ID, and ALINIR_MEDIA_S3_SECRET_ACCESS_KEY.',
  );
  process.exit(1);
}

const database = new DatabaseSync(dbPath);
database.exec('PRAGMA busy_timeout = 5000;');

try {
  const backend = settings ? createS3ObjectBackend(settings) : null;
  const result = await migrateMediaToS3(database, backend, {
    dryRun: args.dryRun,
    keepBlobs: args.keepBlobs,
    batchSize: args.batchSize,
    vacuum: args.vacuum,
    onProgress: ({ migrated, total, id, size }) => {
      console.log(`[${migrated}/${total}] Verified & migrated ${id} (${(size / 1024).toFixed(1)} KB)`);
    },
  });

  if (result.dryRun) {
    console.log(
      `Dry run complete: ${result.pendingCount} photo(s) (${mb(result.pendingBytes)}) waiting in SQLite (${dbPath}).`,
    );
    if (!settings) {
      console.log('Note: ALINIR_MEDIA_S3_* environment variables are not set yet.');
    }
  } else {
    console.log(
      `Migration finished: ${result.migrated}/${result.pendingCount} migrated (${mb(result.bytesMoved)}), ` +
        `${mb(result.bytesFreed)} cleared from SQLite${result.vacuumed ? ', VACUUM completed' : ''}.`,
    );
    if (result.failed.length) {
      console.error(`Failed (${result.failed.length}):`);
      for (const item of result.failed) console.error(`  - ${item.id}: ${item.reason}`);
      process.exitCode = 1;
    }
  }
} finally {
  database.close();
}
