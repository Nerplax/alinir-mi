import { createHash } from 'node:crypto';
import { ApiError } from './accounts.mjs';

const sessionKey=token=>createHash('sha256').update(token).digest('hex');
const day=86_400_000;
const logDelivery=process.env.ALINIR_PUSH_LOG_DELIVERY==='1';
const templates={
  tr:{price:'Bir ürün hedef fiyatına indi.',comment:'Takip ettiğin bir soruya yeni yorum geldi.',consultation:'Süreli danışmanın sonucu hazır.'},
  en:{price:'A product reached your target price.',comment:'A question you follow received a new comment.',consultation:'Your timed poll results are ready.'},
};

function cleanPushLabel(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 64);
}

export function formatPushBody(locale, kind, label) {
  const lang = locale === 'en' ? 'en' : 'tr';
  const clean = cleanPushLabel(label);
  if (!clean) return templates[lang][kind];
  if (lang === 'en') {
    if (kind === 'price') return `${clean} reached your target price.`;
    if (kind === 'comment') return `${clean} · New comment on a question you follow.`;
    return `${clean} · Your timed poll results are ready.`;
  }
  if (kind === 'price') return `${clean} hedef fiyatına indi.`;
  if (kind === 'comment') return `${clean} · Takip ettiğin soruya yeni yorum geldi.`;
  return `${clean} · Süreli danışmanın sonucu hazır.`;
}

export function expoPushTransport() {
  if(process.env.ALINIR_PUSH_ENABLED!=='1')return undefined;
  const accessToken=process.env.ALINIR_EXPO_PUSH_ACCESS_TOKEN;
  if(process.env.NODE_ENV==='production' && !accessToken)throw Error('ALINIR_EXPO_PUSH_ACCESS_TOKEN is required for production push.');
  async function call(endpoint,body) {
    const response=await fetch('https://exp.host/--/api/v2/push/'+endpoint,{
      method:'POST',headers:{'Content-Type':'application/json',...(accessToken&&{Authorization:'Bearer '+accessToken})},
      body:JSON.stringify(body),signal:AbortSignal.timeout(10_000),
    });
    if(!response.ok)throw new Error('Push service status '+response.status);
    return (await response.json()).data;
  }
  return {
    send:async message=>{
      const result=await call('send',message);
      return Array.isArray(result)?result[0]:result;
    },
    receipt:async id=>(await call('getReceipts',{ids:[id]}))?.[id],
  };
}

export function pushNotifications(db, transaction, {transport, maySend}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_devices (
      session TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, locale TEXT NOT NULL,
      price INTEGER NOT NULL, comment INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_outbox (
      notice TEXT NOT NULL, session TEXT NOT NULL, post TEXT NOT NULL, actor TEXT NOT NULL,
      kind TEXT NOT NULL, created INTEGER NOT NULL, due INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0, receipt TEXT, PRIMARY KEY(notice,session)
    );
    CREATE INDEX IF NOT EXISTS push_due ON push_outbox(due);
    CREATE TRIGGER IF NOT EXISTS push_clear_session AFTER DELETE ON sessions BEGIN
      DELETE FROM push_devices WHERE session=OLD.key;
    END;
    CREATE TRIGGER IF NOT EXISTS push_clear_device AFTER DELETE ON push_devices BEGIN
      DELETE FROM push_outbox WHERE session=OLD.session;
    END;
  `);
  transaction(()=>{
    if(!db.prepare("SELECT 1 FROM pragma_table_info('push_devices') WHERE name='consultation'").get()) {
      db.exec('ALTER TABLE push_devices ADD COLUMN consultation INTEGER NOT NULL DEFAULT 0');
    }
    if(!db.prepare("SELECT 1 FROM pragma_table_info('push_outbox') WHERE name='label'").get()) {
      db.exec("ALTER TABLE push_outbox ADD COLUMN label TEXT NOT NULL DEFAULT ''");
    }
  });
  const find=db.prepare('SELECT * FROM push_devices WHERE session=?');
  const remove=db.prepare('DELETE FROM push_devices WHERE session=?');
  const drop=db.prepare('DELETE FROM push_outbox WHERE notice=? AND session=?');
  const requeue=db.prepare('UPDATE push_outbox SET due=?, receipt=? WHERE notice=? AND session=?');
  let draining=false;

  function preferences(token) {
    const row=token&&find.get(sessionKey(token));
    return {price:!!row?.price,comment:!!row?.comment,...(row?.consultation && {consultation:true})};
  }

  function subscribe(token, action) {
    if(typeof action.price!=='boolean'||typeof action.comment!=='boolean'||
      (action.consultation!==undefined && typeof action.consultation!=='boolean')||!['tr','en'].includes(action.language)) {
      throw new ApiError('Bildirim tercihlerini kontrol et.');
    }
    const key=sessionKey(token);
    const before=find.get(key);
    const consultation=action.consultation ?? !!before?.consultation;
    if(!action.price&&!action.comment&&!consultation) {remove.run(key);return;}
    if (action.consultation===undefined && !action.price && !action.comment && before) {
      db.prepare('UPDATE push_devices SET price=0,comment=0,locale=? WHERE session=?').run(action.language,key);
      db.prepare("DELETE FROM push_outbox WHERE session=? AND receipt IS NULL AND kind IN ('price','comment')").run(key);
      return;
    }
    if(!transport)throw new ApiError('Telefon bildirimleri sunucuda henüz açılmadı.',503);
    if(typeof action.token!=='string'||! /^(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,150}\]$/.test(action.token)) {
      throw new ApiError('Telefon bildirim kaydı geçersiz.');
    }
    if(before?.token!==action.token) {
      remove.run(key);
      db.prepare('DELETE FROM push_devices WHERE token=?').run(action.token);
    }
    db.prepare(`INSERT INTO push_devices(session,token,locale,price,comment,consultation) VALUES (?,?,?,?,?,?) ON CONFLICT(session) DO UPDATE SET
      locale=excluded.locale,price=excluded.price,comment=excluded.comment,consultation=excluded.consultation`)
      .run(key,action.token,action.language,+action.price,+action.comment,+consultation);
    db.prepare(`DELETE FROM push_outbox WHERE session=? AND receipt IS NULL AND (
      (kind='price' AND ?=0) OR (kind='comment' AND ?=0) OR (kind='consultation' AND ?=0))`).run(key,+action.price,+action.comment,+consultation);
  }

  function enqueue(owner,notice,kind,label='') {
    if(!transport)return 0;
    const now=Date.now();
    const cleanLabel=cleanPushLabel(label);
    return db.prepare(`INSERT OR IGNORE INTO push_outbox(notice,session,post,actor,kind,created,due,label)
      SELECT ?, sid.key, ?, ?, ?, ?, ?, ? FROM sessions sid JOIN push_devices device ON device.session=sid.key
      WHERE sid.owner=? AND sid.expires>? AND ((?='price' AND device.price=1) OR (?='comment' AND device.comment=1) OR (?='consultation' AND device.consultation=1))`)
      .run(notice.id,notice.postId,notice.actor,kind,now,now,cleanLabel,owner,now,kind,kind,kind).changes;
  }

  async function drain() {
    if(!transport||draining||!db.isOpen)return;
    draining=true;
    try {
      const now=Date.now();
      const jobs=transaction(()=>{
        db.prepare('DELETE FROM push_devices WHERE NOT EXISTS(SELECT 1 FROM sessions WHERE sessions.key=push_devices.session AND expires>?)').run(now);
        db.prepare('DELETE FROM push_outbox WHERE created<?').run(now-day);
        const rows=db.prepare(`SELECT j.*,d.token,d.locale,sid.owner FROM push_outbox j
          JOIN push_devices d ON d.session=j.session JOIN sessions sid ON sid.key=j.session
          WHERE j.due<=? ORDER BY j.due LIMIT 12`).all(now);
        const lease=db.prepare('UPDATE push_outbox SET due=?,attempts=attempts+1 WHERE notice=? AND session=?');
        for(const job of rows)lease.run(now+3*60_000,job.notice,job.session);
        return rows;
      });
      for(const job of jobs) {
        if(!db.isOpen)break;
        const device=find.get(job.session);
        if(!device||device.token!==job.token||(!job.receipt&&(!device[job.kind]||!maySend(job)))) {
          drop.run(job.notice,job.session);continue;
        }
        try {
          const reply=job.receipt ? await transport.receipt(job.receipt) : await transport.send({
            to:job.token,title:'Alınır mı?',body:formatPushBody(job.locale,job.kind,job.label),channelId:'community',sound:'default',
            data:{postId:job.post,owner:job.owner,noticeId:job.notice},
          });
          if(!db.isOpen)break;
          if(!job.receipt&&!reply)throw Error('Missing push ticket');
          const deliveryError=reply?.details?.error;
          if(deliveryError==='DeviceNotRegistered') {
            if(logDelivery)console.info('Push state:',job.kind,'device-not-registered');
            if(find.get(job.session)?.token===job.token)remove.run(job.session);
          } else if(!job.receipt&&reply?.status==='ok'&&reply.id&&transport.receipt) {
            if(logDelivery)console.info('Push state:',job.kind,'provider-ticket-accepted');
            requeue.run(now+15*60_000,reply.id,job.notice,job.session);
          } else if((job.receipt&&!reply)||deliveryError==='MessageRateExceeded') {
            requeue.run(now+15*60_000,job.receipt,job.notice,job.session);
          } else {
            if(logDelivery&&job.receipt&&reply?.status==='ok')console.info('Push state:',job.kind,'provider-receipt-ok');
            if(reply?.status==='error') {
              const known=['InvalidCredentials','MismatchSenderId','MessageTooBig'];
              console.warn('Push delivery rejected:',known.includes(deliveryError)?deliveryError:'Other');
            }
            drop.run(job.notice,job.session);
          }
        } catch {
          if(!db.isOpen)break;
          if(!job.receipt&&job.attempts>=3){
            console.warn('Push delivery retry limit reached.');
            drop.run(job.notice,job.session);
          } else requeue.run(now+60_000*2**Math.min(job.attempts,5),job.receipt,job.notice,job.session);
        }
      }
    } finally {draining=false;}
  }
  return { ready:!!transport,preferences,subscribe,enqueue,drain };
}
