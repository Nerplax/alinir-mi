import { randomUUID } from 'node:crypto';
import { ApiError } from './accounts.mjs';

const SOLICIT_RE =
  /(?:şifreni|kurtarma anahtarını)\s+(?:bana\s+)?(?:gönder|yolla)|(?:send|give)\s+me\s+your\s+(?:password|recovery key)/iu;

const SPAM_SCAM_RE =
  /(?:deneme\s+bonusu|yatırımsız\s+bonus|canlı\s+bahis|illegal\s+bahis|casino\s+bonus|freespin\s+kazan|bedava\s+para\s+kazan|ibana\s+(?:para\s+)?(?:gönder|yolla)|whatsapp(?:'tan|tan)?\s+(?:yaz|ulaş).*kazan|t\.me\/[a-z0-9_]+.*(?:bonus|bahis|kazan|vip))/iu;

const SEVERE_ABUSE_RE =
  /(?<![\p{L}\p{N}_])(?:orospu(?:\s+çocu(?:ğ|g)u)?|amına\s*koy(?:ay[ıi]m|im|du[ğg]um)?|amk|aq|siktir(?:\s*git)?|sikik|sikeyim|sikerim|yarrak|yarak|piç(?:\s+kurusu)?|götveren|pezevenk|kahpe|motherfucker|fuck\s+you|nigger|faggot)(?![\p{L}\p{N}_])/iu;

const REPEAT_CHAR_RE = /(.)\1{11,}/u;
const URL_COUNT_RE = /https?:\/\/\S+/gi;

const MAX_RECENT_TEXTS = 5_000;
const DUPLICATE_WINDOW_MS = 5 * 60_000;

export function moderation(
  db,
  {
    autoHideThreshold = Number(process.env.ALINIR_AUTO_HIDE_REPORTS || 3),
    duplicateProtection = true,
    onAutoHide,
    onReport,
  } = {},
) {
  const threshold = Number.isInteger(autoHideThreshold) && autoHideThreshold >= 2 ? autoHideThreshold : 3;
  db.exec(`CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, reporter TEXT NOT NULL, subject TEXT NOT NULL, post TEXT NOT NULL, entry TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', UNIQUE(reporter,subject,post,entry));
    CREATE TABLE IF NOT EXISTS suspensions(subject TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS hidden_content(post TEXT NOT NULL, entry TEXT NOT NULL, PRIMARY KEY(post,entry));
    CREATE TABLE IF NOT EXISTS report_receipts(id TEXT PRIMARY KEY, reporter TEXT NOT NULL, reason TEXT NOT NULL,
      created INTEGER NOT NULL, status TEXT NOT NULL, reviewed INTEGER, read INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS report_receipts_reporter ON report_receipts(reporter,created);
    CREATE INDEX IF NOT EXISTS report_receipts_unread ON report_receipts(reporter,read);
    CREATE INDEX IF NOT EXISTS reports_target ON reports(post,entry,status);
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
  const unreadReceipts=db.prepare('SELECT COUNT(*) AS count FROM report_receipts WHERE reporter=? AND read=0');
  const markAll=db.prepare('UPDATE report_receipts SET read=1 WHERE reporter=? AND read=0');
  const markOne=db.prepare('UPDATE report_receipts SET read=1 WHERE reporter=? AND id=? AND read=0');
  const findBlockers=db.prepare('SELECT blockerId FROM profile_blocks WHERE blockedId=?');
  const clearBlocker=db.prepare('DELETE FROM profile_blocks WHERE blockerId=?');
  const addBlockRow=db.prepare('INSERT OR IGNORE INTO profile_blocks(blockerId,blockedId) VALUES(?,?)');
  const countOpenReports=db.prepare(
    "SELECT COUNT(DISTINCT reporter) AS count FROM reports WHERE post=? AND entry=? AND status='open'",
  );
  const hideStmt=db.prepare('INSERT OR IGNORE INTO hidden_content(post,entry) VALUES(?,?)');
  const recentTexts = new Map();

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
      return { autoHidden: false };
    } else {
      if(!['spam','abuse','rights','unsafe','other'].includes(a.reason))throw new ApiError('Bildirim nedeni seç.');
      const row=db.prepare('SELECT data FROM posts WHERE id=?').get(a.postId??'');
      if(a.postId && !row)throw new ApiError('Soru bulunamadı.',404);
      const p=row&&JSON.parse(row.data);
      if(a.entryId ? !p?.entries.some(e=>e.id===a.entryId && e.authorId===a.subject) : p && p.authorId!==a.subject && !p.ballots?.[a.subject])throw new ApiError('Geçersiz seçim.');
      const reportId = randomUUID();
      const postId = a.postId ?? '';
      const entryId = a.entryId ?? '';
      const inserted = db.prepare('INSERT OR IGNORE INTO reports(id,reporter,subject,post,entry,reason,created) VALUES(?,?,?,?,?,?,?)')
        .run(reportId,me.id,a.subject,postId,entryId,a.reason,Date.now());
      let autoHidden = false;
      let reportCount = 0;
      const canAutoHideTarget = Boolean(
        postId && (entryId || (p && p.authorId === a.subject)),
      );
      if (canAutoHideTarget) {
        reportCount = countOpenReports.get(postId, entryId)?.count ?? 0;
        if (reportCount >= threshold && !findHidden.get(postId, entryId)) {
          hideStmt.run(postId, entryId);
          db.prepare('DELETE FROM push_outbox WHERE post=? AND receipt IS NULL').run(postId);
          autoHidden = true;
          onAutoHide?.({ postId, entryId, count: reportCount, reason: a.reason, subject: a.subject });
        }
      }
      if (inserted.changes > 0) {
        onReport?.({
          id: reportId,
          reporter: me.id,
          subject: a.subject,
          postId,
          entryId,
          reason: a.reason,
          autoHidden,
          reportCount,
        });
      }
      return { autoHidden, reportCount };
    }
  }
  function screen(a, memberId) {
    const fields=['question','editQuestion'].includes(a.type) ? [a.question?.question,a.question?.details,a.question?.specs,a.question?.product,a.question?.brand,a.question?.contender?.product,a.question?.contender?.brand,a.question?.contender?.specs] :
      a.type==='entry' ? [a.entry?.text,a.entry?.product] : a.type==='profile' ? [a.profile?.name] : [a.text,a.reason];
    for (const value of fields) {
      if (typeof value !== 'string' || !value.trim()) continue;
      if (SOLICIT_RE.test(value)) {
        throw new ApiError('Paylaşım güvenlik filtresine takıldı. Destek üzerinden inceleme isteyebilirsin.');
      }
      if (SPAM_SCAM_RE.test(value)) {
        throw new ApiError('Paylaşım spam veya reklam filtresine takıldı. Yalnızca gerçek ürün deneyimi paylaşabilirsin.');
      }
      if (SEVERE_ABUSE_RE.test(value)) {
        throw new ApiError('Paylaşım topluluk kurallarına aykırı ifadeler içeriyor. Lütfen dilini düzenle.');
      }
      if (REPEAT_CHAR_RE.test(value)) {
        throw new ApiError('Paylaşım aşırı karakter tekrarı içeriyor. Lütfen metni düzenle.');
      }
      const urls = value.match(URL_COUNT_RE);
      if (urls && urls.length >= 4) {
        throw new ApiError('Tek bir paylaşımda en fazla 3 bağlantı yer alabilir.');
      }
    }
    if (duplicateProtection && memberId && (a.type === 'entry' || a.type === 'question')) {
      const primary =
        a.type === 'entry'
          ? a.entry?.text
          : `${a.question?.product ?? ''}|${a.question?.brand ?? ''}|${a.question?.question ?? ''}`;
      const rawText = a.type === 'entry' ? a.entry?.text : a.question?.question;
      const normalized = typeof primary === 'string' ? primary.trim().toLowerCase().replace(/\s+/g, ' ') : '';
      const contentLen = typeof rawText === 'string' ? rawText.trim().length : 0;
      if (contentLen >= 24) {
        const now = Date.now();
        for (const [k, v] of recentTexts) if (v.until <= now) recentTexts.delete(k);
        if (recentTexts.size > MAX_RECENT_TEXTS) {
          const oldest = recentTexts.keys().next().value;
          if (oldest !== undefined) recentTexts.delete(oldest);
        }
        const key = `${memberId}:${a.type}:${normalized}`;
        const prev = recentTexts.get(key);
        if (prev && prev.until > now && prev.count >= 2) {
          throw new ApiError('Aynı içeriği arka arkaya paylaşamazsın. Biraz bekleyip tekrar dene.', 429);
        }
        recentTexts.set(key, {
          count: prev && prev.until > now ? prev.count + 1 : 1,
          until: now + DUPLICATE_WINDOW_MS,
        });
      }
    }
  }
  return {excluded,action,suspended,screen,hidden,hiddenRows:()=>allHidden.all(),
    receipts:reporter=>receipts.all(reporter).map(row=>({
      ...row,read:!!row.read,status:row.status==='open'?'pending':
        ['dismiss','dismissed'].includes(row.status)?'closed':['restore','restored'].includes(row.status)?'restored':'acted',
    })),
    unreadReceiptsCount:reporter=>unreadReceipts.get(reporter)?.count ?? 0,
    readReceipts:(reporter,id)=>id===undefined?markAll.run(reporter):typeof id==='string'&&markOne.run(reporter,id),
  };
}
