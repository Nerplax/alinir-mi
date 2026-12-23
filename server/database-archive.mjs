import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, mkdtemp, open, rm, rmdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { backupDatabase, verifyDatabaseBackup } from './database-backup.mjs';

const magic = Buffer.from('ALINIRMI-BACKUP-1\n');
const ivLength = 12;
const tagLength = 16;
const headerLength = magic.length + ivLength;

export function archiveKey(encoded) {
  if (!/^[a-f0-9]{64}$/i.test(encoded ?? '')) throw Error('ALINIR_BACKUP_KEY için 64 haneli bir onaltılık anahtar gerekiyor.');
  return Buffer.from(encoded,'hex');
}

async function encrypt(snapshot, staged, key) {
  const iv = randomBytes(ivLength);
  const header = Buffer.concat([magic,iv]);
  const cipher = createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(header);
  const output = await open(staged,'wx',0o600);
  try { await output.writeFile(header); }
  finally { await output.close(); }
  await pipeline(createReadStream(snapshot),cipher,createWriteStream(staged,{flags:'a'}));
  const tag = await open(staged,'a');
  try {
    await tag.writeFile(cipher.getAuthTag());
    await tag.sync();
  } finally { await tag.close(); }
}

async function decrypt(input, staged, key) {
  const {size} = await stat(input);
  if (size <= headerLength + tagLength) throw Error('Yedek arşivi eksik.');
  const archive = await open(input,'r');
  try {
    const header = Buffer.alloc(headerLength), tag = Buffer.alloc(tagLength);
    const [{bytesRead: headerRead}, {bytesRead: tagRead}] = await Promise.all([
      archive.read(header,0,header.length,0),
      archive.read(tag,0,tag.length,size-tag.length),
    ]);
    if (headerRead !== headerLength || tagRead !== tagLength || !header.subarray(0,magic.length).equals(magic)) {
      throw Error('Yedek arşivi biçimi geçersiz.');
    }
    const decipher = createDecipheriv('aes-256-gcm',key,header.subarray(magic.length));
    decipher.setAAD(header);
    decipher.setAuthTag(tag);
    await pipeline(archive.createReadStream({start:headerLength,end:size-tagLength-1,autoClose:false}),
      decipher,createWriteStream(staged,{flags:'wx',mode:0o600}));
  } finally { await archive.close(); }
  verifyDatabaseBackup(staged);
}

export async function databaseArchive(operation, inputPath, outputPath, key) {
  if(!['create','restore'].includes(operation))throw Error('Yedek işlemi geçersiz.');
  const input = resolve(inputPath), output = resolve(outputPath);
  if (input === output) throw Error('Kaynak ve hedef yolları farklı olmalı.');
  const work = await mkdtemp(join(dirname(output), '.alinir-backup-'));
  const staged = join(work, 'output'), snapshot = join(work, 'snapshot.sqlite');
  try {
    if (operation === 'create') {
      await backupDatabase(input,snapshot);
      await encrypt(snapshot,staged,key);
    } else {
      await decrypt(input,staged,key);
    }
    await link(staged,output);
  } finally {
    await Promise.all([staged,snapshot].flatMap(file=>['','-wal','-shm','-journal']
      .map(suffix=>rm(file+suffix,{force:true}))));
    await rmdir(work);
  }
}
