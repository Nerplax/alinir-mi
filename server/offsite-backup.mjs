import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, rmdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { archiveKey, databaseArchive } from './database-archive.mjs';

const checkInterval = 5 * 60_000;
const retryDelay = 15 * 60_000;
const transferTimeout = 10 * 60_000;

export function offsiteSettings(env = process.env) {
  if(!env.ALINIR_BACKUP_S3_BUCKET)return undefined;
  const bucket=env.ALINIR_BACKUP_S3_BUCKET;
  const endpoint=new URL(env.ALINIR_BACKUP_S3_ENDPOINT);
  const prefix=env.ALINIR_BACKUP_S3_PREFIX ?? 'alinir-mi/beta';
  const local=env.NODE_ENV!=='production' && ['localhost','127.0.0.1'].includes(endpoint.hostname);
  if((endpoint.protocol!=='https:' && !(local && endpoint.protocol==='http:')) ||
    endpoint.pathname!=='/' || endpoint.search || endpoint.hash || endpoint.username || endpoint.password) {
    throw Error('Alınır mı? yedek deposu için geçerli bir HTTPS adresi gerekiyor.');
  }
  if(!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) ||
    !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(prefix) ||
    !env.ALINIR_BACKUP_S3_ACCESS_KEY_ID || !env.ALINIR_BACKUP_S3_SECRET_ACCESS_KEY) {
    throw Error('Alınır mı? yedek deposunun ayarları eksik veya geçersiz.');
  }
  const forcePathStyle=env.ALINIR_BACKUP_S3_FORCE_PATH_STYLE!==undefined
    ? env.ALINIR_BACKUP_S3_FORCE_PATH_STYLE==='1'
    : local || endpoint.hostname!=='t3.storageapi.dev';
  return {bucket,prefix,key:archiveKey(env.ALINIR_BACKUP_KEY),endpoint:endpoint.origin,
    region:env.ALINIR_BACKUP_S3_REGION ?? 'auto',
    forcePathStyle,
    credentials:{accessKeyId:env.ALINIR_BACKUP_S3_ACCESS_KEY_ID,secretAccessKey:env.ALINIR_BACKUP_S3_SECRET_ACCESS_KEY}};
}

export function offsiteStore(settings) {
  const client=new S3Client({
    endpoint:settings.endpoint,region:settings.region,credentials:settings.credentials,
    forcePathStyle:settings.forcePathStyle ?? true,maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
  });
  function keyFor(day) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day) {
      throw Error('Yedek tarihi YYYY-AA-GG biçiminde olmalı.');
    }
    return settings.prefix+'/sqlite/'+day+'.alinir.enc';
  }

  async function withArchive(operation) {
    const directory=await mkdtemp(join(tmpdir(),'alinir-offsite-'));
    const archive=join(directory,'snapshot.enc');
    try { return await operation(archive); }
    finally {
      await rm(archive,{force:true});
      await rmdir(directory);
    }
  }

  return {
    async upload(databasePath, day) {
      const key=keyFor(day);
      return withArchive(async archive=>{
        await databaseArchive('create',databasePath,archive,settings.key);
        const {size}=await stat(archive);
        const body=createReadStream(archive);
        try {
          await client.send(new PutObjectCommand({Bucket:settings.bucket,Key:key,Body:body,ContentLength:size,
            IfNoneMatch:'*',ContentType:'application/octet-stream'}),{abortSignal:AbortSignal.timeout(transferTimeout)});
          return 'uploaded';
        } catch(error) {
          if(error.$metadata?.httpStatusCode===412)return 'already-exists';
          throw error;
        } finally { body.destroy(); }
      });
    },
    async restore(day, destination) {
      const key=keyFor(day);
      await withArchive(async archive=>{
        const signal=AbortSignal.timeout(transferTimeout);
        const result=await client.send(new GetObjectCommand({Bucket:settings.bucket,Key:key}),{abortSignal:signal});
        await pipeline(result.Body,createWriteStream(archive,{flags:'wx',mode:0o600}),{signal});
        await databaseArchive('restore',archive,destination,settings.key);
      });
    },
    close() {client.destroy();},
  };
}

export function scheduleOffsiteBackups(databasePath, store) {
  let running=false,backedUpDay,attemptAfter=0;
  async function tick() {
    const now=new Date();
    const day=now.toISOString().slice(0,10);
    if(running || now.getUTCHours()<2 || day===backedUpDay || now.getTime()<attemptAfter)return;
    running=true;
    try {
      const result=await store.upload(databasePath,day);
      backedUpDay=day;
      console.info('Offsite backup:',day,result);
    } catch(error) {
      attemptAfter=Date.now()+retryDelay;
      console.warn('Offsite backup failed. Retrying.',Number(error.$metadata?.httpStatusCode)||'transport');
    } finally { running=false; }
  }
  const timer=setInterval(()=>void tick(),checkInterval).unref();
  void tick();
  return ()=>{
    clearInterval(timer);
    store.close();
  };
}
