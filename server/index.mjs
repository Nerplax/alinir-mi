import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createApi } from './api.mjs';
import { backupDatabase, verifyDatabaseBackup } from './database-backup.mjs';
import { offsiteSettings, offsiteStore, scheduleOffsiteBackups } from './offsite-backup.mjs';

const data = new URL('../.data/', import.meta.url);
mkdirSync(data, { recursive: true });
const port = Number(process.env.ALINIR_API_PORT || process.env.PORT || 4311);
const demo = process.env.NODE_ENV !== 'production' && process.env.ALINIR_DEMO === '1';
const file = demo ? 'alinir-mi.sqlite' : 'alinir-mi-live.sqlite';
const databasePath = process.env.ALINIR_DB_PATH || fileURLToPath(new URL(file, data));
const { values } = parseArgs({ options: { 'backup-before-start': { type: 'string' } } });
if(values['backup-before-start']) {
  const destination = resolve(values['backup-before-start']);
  if(resolve(databasePath) === destination)throw Error('Yedek yolu veritabanından farklı olmalı.');
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  if(!existsSync(destination)) {
    try { await backupDatabase(databasePath, destination); }
    catch(error) {
      if(error.code !== 'EEXIST')throw error;
    }
  }
  verifyDatabaseBackup(destination);
  console.log('Pre-upgrade SQLite backup verified.');
}
const server = createApi(databasePath, {
  demo,
  rateLimits: !demo && process.env.ALINIR_DISABLE_RATE_LIMIT !== '1',
});
server.listen(port, '0.0.0.0', () => {
  console.log(`Alınır mı? API: http://localhost:${port}`);
  if(demo)return;
  try {
    const settings=offsiteSettings();
    if(settings)server.once('close',scheduleOffsiteBackups(databasePath,offsiteStore(settings)));
  } catch {
    console.warn('Offsite backups are unavailable because their settings are incomplete or invalid.');
  }
});
