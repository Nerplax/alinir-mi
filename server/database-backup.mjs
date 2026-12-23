import { randomUUID } from 'node:crypto';
import { link, open, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

export function verifyDatabaseBackup(path) {
  const copy = new DatabaseSync(path, { readOnly: true });
  try {
    const check = copy.prepare('PRAGMA quick_check').all();
    if (check.length !== 1 || Object.values(check[0])[0] !== 'ok') {
      throw Error('Yedek SQLite bütünlük kontrolünden geçemedi.');
    }
  } finally { copy.close(); }
}

export async function backupDatabase(sourcePath, destinationPath) {
  const source = resolve(sourcePath), destination = resolve(destinationPath);
  if (source === destination) throw Error('Yedek için farklı bir dosya yolu ver.');
  const staged = destination + '.' + randomUUID() + '.tmp';
  const live = new DatabaseSync(source, { readOnly: true });
  let created = false;
  try {
    live.exec('PRAGMA busy_timeout=5000');
    const file = await open(staged, 'wx', 0o600);
    created = true;
    await file.close();
    await backup(live, staged);
    const snapshot = new DatabaseSync(staged);
    try { snapshot.exec('PRAGMA journal_mode=DELETE'); }
    finally { snapshot.close(); }
    verifyDatabaseBackup(staged);
    await link(staged, destination);
  } finally {
    live.close();
    if(created)await Promise.all(['','-wal','-shm','-journal'].map(suffix=>rm(staged+suffix,{force:true})));
  }
}
