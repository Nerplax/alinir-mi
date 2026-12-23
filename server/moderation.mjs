import { randomUUID } from 'node:crypto';
import { ApiError } from './accounts.mjs';
export function moderation(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, reporter TEXT NOT NULL, subject TEXT NOT NULL, post TEXT NOT NULL, entry TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', UNIQUE(reporter,subject,post,entry));
    CREATE TABLE IF NOT EXISTS suspensions(subject TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS hidden_content(post TEXT NOT NULL, entry TEXT NOT NULL, PRIMARY KEY(post,entry));
    CREATE TABLE IF NOT EXISTS report_receipts(id TEXT PRIMARY KEY, reporter TEXT NOT NULL, reason TEXT NOT NULL,
      created INTEGER NOT NULL, status TEXT NOT NULL, reviewed INTEGER, read INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS report_receipts_reporter ON report_receipts(reporter,created);
    INSERT OR IGNORE INTO report_receipts(id,reporter,reason,created,status)
      SELECT id,reporter,reason,created,status FROM reports;
    CREATE TRIGGER IF NOT EXISTS report_receipt_created AFTER INSERT ON reports BEGIN
      INSERT OR IGNORE INTO report_receipts(id,reporter,reason,created,status)
        VALUES(NEW.id,NEW.reporter,NEW.reason,NEW.created,NEW.status);
    END;
    CREATE TRIGGER IF NOT EXISTS report_receipt_reviewed AFTER UPDATE OF status ON reports
      WHEN OLD.status<>NEW.status BEGIN
      UPDATE report_receipts SET status=NEW.status,reviewed=unixepoch()*1000,read=0 WHERE id=NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS report_receipt_moved AFTER UPDATE OF reporter ON reports BEGIN
      UPDATE report_receipts SET reporter=NEW.reporter WHERE id=NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS report_receipt_deleted AFTER DELETE ON profiles BEGIN
      DELETE FROM report_receipts WHERE reporter=OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS clear_hidden_post AFTER DELETE ON posts BEGIN DELETE FROM hidden_content WHERE post=OLD.id; END;`);
  const get=db.prepare('SELECT data FROM profiles WHERE id=?');
  const suspended=id=>!!db.prepare('SELECT 1 FROM suspensions WHERE subject=?').get(id);
  const findHidden=db.prepare('SELECT 1 FROM hidden_content WHERE post=? AND entry=?');
  const allHidden=db.prepare('SELECT post,entry FROM hidden_content');
  const hidden=(post,entry='')=>!!findHidden.get(post,entry);
  const receipts=db.prepare('SELECT id,reason,created,status,reviewed,read FROM report_receipts WHERE reporter=? ORDER BY coalesce(reviewed,created) DESC LIMIT 100');
  const markAll=db.prepare('UPDATE report_receipts SET read=1 WHERE reporter=? AND read=0');
  const markOne=db.prepare('UPDATE report_receipts SET read=1 WHERE reporter=? AND id=? AND read=0');
  const findBlockers=db.prepare('SELECT blockerId FROM profile_blocks WHERE blockedId=?');
  const clearBlocker=db.prepare('DELETE FROM profile_blocks WHERE blockerId=?');
  const addBlockRow=db.prepare('INSERT OR IGNORE INTO profile_blocks(blockerId,blockedId) VALUES(?,?)');
  function excluded(me) {
    const ids=new Set(me.blocked ?? []);
    for(const {subject} of db.prepare('SELECT subject FROM suspensions').all())ids.add(subject);
    for(const {blockerId} of findBlockers.all(me.id))ids.add(blockerId);
    return ids;
  }
  function action(me,a) {
    const peer=get.get(a.subject);
    if(!peer||a.subject===me.id)throw new ApiError('Geçerli bir kullanıcı seç.');
    if(a.type==='block') {
      if(typeof a.enabled!=='boolean')throw new ApiError('Geçersiz seçim.');
      const ids=new Set(me.blocked ?? []);
      if(a.enabled)ids.add(a.subject);else ids.delete(a.subject);
      me.blocked=[...ids];
      db.prepare('UPDATE profiles SET data=? WHERE id=?').run(JSON.stringify(me),me.id);
      clearBlocker.run(me.id);
      for(const blockedId of me.blocked) addBlockRow.run(me.id,blockedId);
    } else {
      if(!['spam','abuse','rights','unsafe','other'].includes(a.reason))throw new ApiError('Bildirim nedeni seç.');
      const row=db.prepare('SELECT data FROM posts WHERE id=?').get(a.postId??'');
      if(a.postId && !row)throw new ApiError('Soru bulunamadı.',404);
      const p=row&&JSON.parse(row.data);
      if(a.entryId ? !p?.entries.some(e=>e.id===a.entryId && e.authorId===a.subject) : p && p.authorId!==a.subject && !p.ballots?.[a.subject])throw new ApiError('Geçersiz seçim.');
      db.prepare('INSERT OR IGNORE INTO reports(id,reporter,subject,post,entry,reason,created) VALUES(?,?,?,?,?,?,?)')
        .run(randomUUID(),me.id,a.subject,a.postId??'',a.entryId??'',a.reason,Date.now());
    }
  }
  function screen(a) {
    const fields=['question','editQuestion'].includes(a.type) ? [a.question?.question,a.question?.details,a.question?.specs,a.question?.product,a.question?.brand,a.question?.contender?.product,a.question?.contender?.brand,a.question?.contender?.specs] :
      a.type==='entry' ? [a.entry?.text,a.entry?.product] : a.type==='profile' ? [a.profile?.name] : [a.text,a.reason];
    const solicit=/(?:şifreni|kurtarma anahtarını)\s+(?:bana\s+)?(?:gönder|yolla)|(?:send|give)\s+me\s+your\s+(?:password|recovery key)/iu;
    if(fields.some(v=>typeof v==='string' && solicit.test(v)))throw new ApiError('Paylaşım güvenlik filtresine takıldı. Destek üzerinden inceleme isteyebilirsin.');
  }
  return {excluded,action,suspended,screen,hidden,hiddenRows:()=>allHidden.all(),
    receipts:reporter=>receipts.all(reporter).map(row=>({
      ...row,read:!!row.read,status:row.status==='open'?'pending':
        ['dismiss','dismissed'].includes(row.status)?'closed':['restore','restored'].includes(row.status)?'restored':'acted',
    })),
    readReceipts:(reporter,id)=>id===undefined?markAll.run(reporter):typeof id==='string'&&markOne.run(reporter,id),
  };
}
