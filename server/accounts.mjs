import { photoPaths, productKey } from '../shared/model.ts';
import { validateUsername } from '../shared/username.ts';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import { appleSignIn } from './apple.mjs';
import { safeGoogleRedirect } from './api/http-security.mjs';
import { emailChallenges } from './recovery-email.mjs';

const derive = promisify(scrypt);
const secret = (size = 32) => randomBytes(size).toString('hex');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const lifetime = 30 * 86400000;

export class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function emailOf(raw) {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ApiError('Geçerli bir e-posta adresi gir.');
  return email;
}
async function passwordHash(password, salt) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128)
    throw new ApiError('Şifre 8–128 karakter olmalı.');
  return (await derive(password, salt, 64)).toString('hex');
}

export function accounts(db, transaction, state, mailTransport, hooks = {}) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, google TEXT UNIQUE, salt TEXT, hash TEXT, recovery TEXT); CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);',
  );
  db.exec(`
    CREATE TABLE IF NOT EXISTS apple_accounts (subject TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL, grant TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS apple_revocations (subject TEXT PRIMARY KEY, grant TEXT NOT NULL, retry_at INTEGER NOT NULL);
  `);
  transaction(() => {
    for (const row of db.prepare('SELECT id, token FROM profiles WHERE token IS NOT NULL').all()) {
      db.prepare('INSERT OR IGNORE INTO sessions VALUES (?,?,?)').run(
        digest(row.token),
        row.id,
        Number.MAX_SAFE_INTEGER,
      );
    }
    db.exec('UPDATE profiles SET token=NULL WHERE token IS NOT NULL');
  });
  const profile = (id) => JSON.parse(db.prepare('SELECT data FROM profiles WHERE id=?').get(id).data);
  const account = (id) => db.prepare('SELECT * FROM accounts WHERE id=?').get(id);
  const findEmail = (email) => db.prepare('SELECT * FROM accounts WHERE email=?').get(email);
  const save = (me) => {
    db.prepare('UPDATE profiles SET data=? WHERE id=?').run(JSON.stringify(me), me.id);
    hooks.onProfileSaved?.(me);
  };
  const googleReady = !!(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REDIRECT_URI
  );
  const google = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI,
  );
  const apple = appleSignIn();
  const emailProof = emailChallenges(db,mailTransport);
  const flows = new Map();
  const appleChallenges = new Map();
  const attempts = new Map();
  const authFailures = new Map();
  const MAX_RATE_KEYS = 20_000;
  const AUTH_FAILURE_WINDOW = 15 * 60_000;
  const MAX_AUTH_FAILURES = 10;
  let revoking = false;

  function pruneBounded(map, now) {
    for (const [id, v] of map) if (v.until <= now) map.delete(id);
    if (map.size > MAX_RATE_KEYS) {
      const excess = map.size - MAX_RATE_KEYS;
      let n = 0;
      for (const id of map.keys()) {
        map.delete(id);
        if (++n >= excess) break;
      }
    }
  }

  function checkAuthFailures(email) {
    const now = Date.now();
    pruneBounded(authFailures, now);
    const entry = authFailures.get(email);
    if (entry && entry.until > now && entry.count >= MAX_AUTH_FAILURES) {
      throw new ApiError('Çok fazla başarısız deneme oldu. 15 dakika sonra tekrar dene.', 429);
    }
  }

  function recordAuthFailure(email) {
    const now = Date.now();
    const current = authFailures.get(email);
    const entry = current && current.until > now
      ? { count: current.count + 1, until: current.until }
      : { count: 1, until: now + AUTH_FAILURE_WINDOW };
    authFailures.set(email, entry);
  }

  function clearAuthFailures(email) {
    authFailures.delete(email);
  }

  async function revokeDeletedAppleAccounts() {
    if (!apple || revoking || !db.isOpen) return;
    revoking = true;
    try {
      const queued = db.prepare('SELECT subject, grant FROM apple_revocations WHERE retry_at<=? ORDER BY rowid LIMIT 5').all(Date.now());
      for (const { subject, grant } of queued) {
        if (!db.isOpen) break;
        try {
          await apple.revoke(grant);
          if (db.isOpen) db.prepare('DELETE FROM apple_revocations WHERE subject=? AND grant=?').run(subject, grant);
        } catch {
          if (db.isOpen) db.prepare('UPDATE apple_revocations SET retry_at=? WHERE subject=? AND grant=?').run(Date.now() + 60_000, subject, grant);
        }
      }
    } finally {
      revoking = false;
    }
  }
  function limit(key, max = 24) {
    const now = Date.now();
    pruneBounded(attempts, now);
    const value = attempts.get(key) ?? { count: 0, until: now + 60000 };
    attempts.set(key, value);
    if (++value.count > max) throw new ApiError('Bir dakika sonra tekrar dene.', 429);
  }
  function identity(token) {
    const row = db
      .prepare('SELECT owner FROM sessions WHERE key=? AND expires>?')
      .get(digest(token), Date.now());
    if (!row) throw new ApiError('Oturumun sona erdi.', 401);
    return profile(row.owner);
  }
  function issue(me, extra = {}) {
    const token = secret();
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(
      digest(token),
      me.id,
      account(me.id) ? Date.now() + lifetime : Number.MAX_SAFE_INTEGER,
    );
    return { token, state: state(me), ...extra };
  }
  function guest() {
    const me = { id: randomUUID(), name: 'Yeni üye', interests: [], saved: [] };
    db.prepare('INSERT INTO profiles VALUES (?,NULL,?)').run(me.id, JSON.stringify(me));
    hooks.onProfileSaved?.(me);
    return issue(me);
  }
  function removeIdentity(id) {
    db.prepare('DELETE FROM sessions WHERE owner=?').run(id);
    db.prepare('INSERT INTO apple_revocations SELECT subject,grant,0 FROM apple_accounts WHERE owner=?').run(id);
    db.prepare('DELETE FROM apple_accounts WHERE owner=?').run(id);
    db.prepare('DELETE FROM accounts WHERE id=?').run(id);
    db.prepare('DELETE FROM question_submissions WHERE authorId=?').run(id);
    hooks.mediaStore?.removeUploadsForOwner(id);
    db.prepare('DELETE FROM profiles WHERE id=?').run(id);
  }
  // Move guest contributions when signing in, or erase contributions on account deletion.
  function transfer(from, to) {
    const removed = new Set();
    if(to){
      db.prepare('UPDATE OR IGNORE reports SET subject=? WHERE subject=?').run(to,from);
      db.prepare('UPDATE OR IGNORE reports SET reporter=? WHERE reporter=?').run(to,from);
      db.prepare('UPDATE OR IGNORE suspensions SET subject=? WHERE subject=?').run(to,from);
    }
    db.prepare('DELETE FROM reports WHERE subject=? OR reporter=?').run(from,from);
    db.prepare('DELETE FROM suspensions WHERE subject=?').run(from);
    for (const { blockerId } of db.prepare('SELECT blockerId FROM profile_blocks WHERE blockedId=?').all(from)) {
      const row = db.prepare('SELECT data FROM profiles WHERE id=?').get(blockerId);
      if (!row) continue;
      const p = JSON.parse(row.data);
      p.blocked = [...new Set((p.blocked ?? []).flatMap(id => (id === from ? (to && to !== p.id ? [to] : []) : [id])))];
      save(p);
    }
    const sourceMedia = 'member:' + from;
    if (to) {
      if (profile(to).avatar) {
        if (hooks.mediaStore) hooks.mediaStore.removeByEntry(sourceMedia, 'avatar');
        else db.prepare("DELETE FROM media WHERE postId=? AND entryId='avatar'").run(sourceMedia);
      }
      db.prepare('UPDATE media SET postId=? WHERE postId=?').run('member:' + to, sourceMedia);
    } else if (hooks.mediaStore) {
      hooks.mediaStore.removeAllForPost(sourceMedia);
    } else {
      db.prepare('DELETE FROM media WHERE postId=?').run(sourceMedia);
    }
    const touchedPostIds = hooks.postsTouchedBy
      ? hooks.postsTouchedBy(from)
      : db.prepare('SELECT id FROM posts').all().map(r => r.id);
    for (const postId of touchedPostIds) {
      const row = db.prepare('SELECT id,data FROM posts WHERE id=?').get(postId);
      if (!row) continue;
      const post = JSON.parse(row.data);
      if (post.authorId === from && !to) {
        if (hooks.mediaStore) hooks.mediaStore.removeAllForPost(post.id);
        else db.prepare('DELETE FROM media WHERE postId=?').run(post.id);
        db.prepare('DELETE FROM posts WHERE id=?').run(post.id);
        hooks.onPostDeleted?.(post.id);
        removed.add(post.id);
        continue;
      }
      if (post.authorId === from) post.authorId = to;
      for(const item of [post,post.contender]) {
        const checks=item?.priceVerifiers;
        if(!checks)continue;
        if(to&&checks[from])checks[to]=Math.max(checks[from],checks[to]??0);
        delete checks[from];
        delete checks[post.authorId];
      }
      const oldBallotPhotos = Object.values(post.ballots ?? {}).flatMap(photoPaths);
      for (const values of [post.votes, post.ratings, post.ballots ?? {}, ...(post.rounds ?? []).map(round => round.votes)]) {
        if (to && values[from] && (!values[to] || values[from].at > values[to].at)) values[to] = values[from];
        delete values[from];
        delete values[post.authorId];
      }
      const remainingPhotos = new Set(Object.values(post.ballots ?? {}).flatMap(photoPaths));
      for (const path of oldBallotPhotos) {
        if (!remainingPhotos.has(path)) {
          if (hooks.mediaStore) hooks.mediaStore.removeById(post.id, path.slice(7));
          else db.prepare('DELETE FROM media WHERE postId=? AND id=?').run(post.id, path.slice(7));
        }
      }
      if (!to) {
        const removed = new Set(post.entries.filter(entry=>entry.authorId===from).map(entry=>entry.id));
        post.entries = post.entries.filter(entry=>{
          if (!removed.has(entry.id) && !removed.has(entry.parentId)) return true;
          if (hooks.mediaStore) hooks.mediaStore.removeByEntry(post.id, entry.id);
          else db.prepare('DELETE FROM media WHERE postId=? AND entryId=?').run(post.id, entry.id);
          return false;
        });
      }
      for (const entry of post.entries) {
        if (entry.authorId === from) entry.authorId = to;
        entry.helpful = [
          ...new Set(
            entry.helpful.map((id) => (id === from ? to : id)).filter((id) => id && id !== entry.authorId),
          ),
        ];
        if (entry.unhelpful) entry.unhelpful = [...new Set(entry.unhelpful.map(id=>id===from?to:id)
          .filter(id=>id && id!==entry.authorId && !entry.helpful.includes(id)))];
      }
      if (
        post.decision?.kind === 'alternative' &&
        !post.entries.some((e) => e.id === post.decision.entryId)
      ) {
        delete post.decision;
        if (hooks.mediaStore) hooks.mediaStore.removeByEntries(post.id, ['month', 'experience']);
        else db.prepare("DELETE FROM media WHERE postId=? AND entryId IN ('month','experience')").run(post.id);
        delete post.monthReview;
        delete post.purchasedAt;
        delete post.experienceImage;
        delete post.experienceImages;
        delete post.experience;
      }
      const data = JSON.stringify(post);
      if (row.data !== data) {
        db.prepare('UPDATE posts SET data=? WHERE id=?').run(data, post.id);
        hooks.onPostSaved?.(post);
      }
    }
    const affectedProfileIds = new Set();
    for (const postId of removed) {
      for (const id of hooks.membersReferencingPost?.(postId) ?? []) affectedProfileIds.add(id);
    }
    for (const id of hooks.membersWithNoticesFrom?.(from) ?? []) affectedProfileIds.add(id);
    if (affectedProfileIds.size) {
      for (const memberId of affectedProfileIds) {
        if (memberId === from) continue;
        const row = db.prepare('SELECT data FROM profiles WHERE id=?').get(memberId);
        if (!row) continue;
        const p = JSON.parse(row.data);
        p.saved = p.saved.filter(id => !removed.has(id));
        p.following = (p.following ?? []).filter(id => !removed.has(id));
        if (p.notices) {
          p.notices = p.notices
            .filter(n => !removed.has(n.postId) && (to || n.actor !== from))
            .map(n => (n.actor === from ? { ...n, actor: to } : n));
        }
        if (JSON.stringify(p) !== row.data) save(p);
      }
    }
    if (removed.size || touchedPostIds.length) hooks.onFeedChanged?.();
    if (to) {
      const dest = profile(to),
        source = profile(from);
      if(source.terms && (!dest.terms || source.terms.at>dest.terms.at)) dest.terms=source.terms;
      dest.blocked=[...new Set([...(dest.blocked??[]),...(source.blocked??[])])].filter(id=>id!==from && id!==to);
      dest.gallery = [...(dest.gallery ?? []), ...(source.gallery ?? [])];
      dest.avatar ??= source.avatar;
      const searches = new Map();
      for (const s of [...(dest.searches ?? []), ...(source.searches ?? [])]) {
        const prior = searches.get(s.key);
        searches.set(s.key, prior ? {...s,seen:[...new Set([...prior.seen,...s.seen])]} : s);
      }
      dest.searches = [...searches.values()];
      const combined = [...(dest.shortlist ?? []), ...(source.shortlist ?? [])];
      dest.shortlist = [...new Map(combined.map(p => [productKey(p),p])).values()].slice(0,3);
      const watches = [...(source.watches ?? []), ...(dest.watches ?? [])];
      dest.watches = [...new Map(watches.map(w => [productKey(w.item),w])).values()];
      const owned = [...(dest.owned ?? []), ...(source.owned ?? [])];
      dest.owned = [...new Map(owned.map(item => [productKey(item), item])).values()];
      dest.saved = [...new Set([...dest.saved, ...source.saved])];
      dest.following = [...new Set([...(dest.following ?? []), ...(source.following ?? [])])];
      dest.notices = [...(source.notices ?? []), ...(dest.notices ?? [])].slice(0, 80);
      save(dest);
    }
    removeIdentity(from);
  }
  function rotate(me, extra) {
    db.prepare('DELETE FROM sessions WHERE owner=?').run(me.id);
    return issue(me, extra);
  }
  function recovery() {
    return secret(16).match(/.{4}/g).join('-');
  }
  async function handle(action, token, ip) {
    const me = identity(token);
    const current = account(me.id);
    limit(ip, 60);
    if (action.op === 'logout' || action.op === 'delete') {
      const reply = transaction(() => {
        if (action.op === 'delete') {
          if (action.code !== 'SİL') throw new ApiError('Silme onayını kontrol et.');
          transfer(me.id, null);
        } else {
          db.prepare('DELETE FROM sessions WHERE key=?').run(digest(token));
        }
        return guest();
      });
      if (action.op === 'delete') void revokeDeletedAppleAccounts().catch(() => {});
      return reply;
    }
    if (action.op === 'changePassword') {
      if (!current?.hash) throw new ApiError('Bu hesap şifre ile giriş kullanmıyor.', 403);
      const previous = await passwordHash(action.currentPassword, current.salt);
      if (!timingSafeEqual(Buffer.from(previous), Buffer.from(current.hash))) throw new ApiError('Mevcut şifre yanlış.');
      const salt = secret(16), code = recovery(), hash = await passwordHash(action.password, salt);
      return transaction(() => {
        identity(token);
        if (account(me.id)?.hash !== current.hash) throw new ApiError('Oturumun sona erdi.', 401);
        db.prepare('UPDATE accounts SET salt=?,hash=?,recovery=? WHERE id=?').run(salt, hash, digest(code), me.id);
        return rotate(profile(me.id), { recovery: code });
      });
    }
    if(action.op==='emailVerifyStart' || action.op==='emailVerifyFinish') {
      if(!current?.hash)throw new ApiError('Şifre ile kayıtlı bir hesap gerekiyor.',403);
      if(!emailProof.ready)throw new ApiError('E-posta gönderimi henüz hazır değil.',503);
      if(emailProof.verified(current))return {state:state(me)};
      if(action.op==='emailVerifyStart') {
        transaction(()=>emailProof.start(account(identity(token).id),'verify',action.language));
      } else {
        const approved=transaction(()=>emailProof.consume(account(identity(token).id),'verify',action.code));
        if(!approved)throw new ApiError('E-posta kodu geçersiz veya süresi doldu.');
      }
      return {state:state(me)};
    }
    if (current) throw new ApiError('Önce mevcut hesaptan çıkış yap.');
    if (action.op === 'googleStart') {
      if (!googleReady) throw new ApiError('Google girişi için sunucu ayarları gerekiyor.', 503);
      const stateId = secret();
      const redirectUri = safeGoogleRedirect(action.redirectUri);
      for (const [key, flow] of flows) if (flow.until < Date.now() || flow.owner === me.id) flows.delete(key);
      flows.set(stateId, {
        owner: me.id,
        language: action.language === 'en' ? 'en' : 'tr',
        redirectUri,
        until: Date.now() + 600000,
      });
      return {
        state: state(me),
        googleUrl: google.generateAuthUrl({
          scope: ['openid', 'email', 'profile'],
          state: stateId,
          prompt: 'select_account',
        }),
      };
    }
    if (action.op === 'googleFinish') {
      const pair = [...flows].find(
        ([, f]) =>
          f.owner === me.id && f.until > Date.now() && f.code && f.code === action.code?.trim().toUpperCase(),
      );
      if (!pair) throw new ApiError('Google onay kodu geçersiz veya süresi doldu.');
      const [key, flow] = pair;
      return transaction(() => {
        const existing = db.prepare('SELECT id FROM accounts WHERE google=?').get(flow.sub);
        let target = me.id;
        if (existing) {
          target = existing.id;
          transfer(me.id, target);
        } else {
          const duplicate = findEmail(flow.email);
          if (duplicate) throw new ApiError(duplicate.hash
            ? 'Bu e-posta için şifreyle giriş yap.'
            : 'Bu e-posta zaten kayıtlı. İlk kullandığın yöntemle giriş yap.');
          db.prepare('INSERT INTO accounts(id,email,google) VALUES(?,?,?)').run(target, flow.email, flow.sub);
          me.name = me.name === 'Yeni üye' ? flow.name : me.name;
          if (!me.username && hooks.allocateUniqueUsername) {
            me.username = hooks.allocateUniqueUsername(me.name !== 'Yeni üye' ? me.name : flow.email.split('@')[0], target);
          }
          if (process.env.ALINIR_BETA_PIONEER !== '0') me.pioneer = true;
          me.onboardingPending = true;
          save(me);
          db.prepare('DELETE FROM sessions WHERE owner=?').run(me.id);
        }
        flows.delete(key);
        return issue(profile(target));
      });
    }
    if (action.op === 'appleStart' || action.op === 'appleFinish') {
      if (!apple) throw new ApiError('Apple ile giriş henüz etkin değil.', 503);
      const key = digest(token);
      if (action.op === 'appleStart') {
        const now = Date.now();
        for (const [id, pending] of appleChallenges) if (pending.until <= now) appleChallenges.delete(id);
        const challenge = secret();
        appleChallenges.set(key, { challenge, until: now + 600_000 });
        return { state: state(me), appleChallenge: challenge };
      }
      const pending = appleChallenges.get(key);
      if (!pending || pending.until <= Date.now() || pending.challenge !== action.challenge ||
          typeof action.code !== 'string' || !action.code || action.code.length > 4096) {
        throw new ApiError('Apple giriş isteğinin süresi doldu. Tekrar dene.');
      }
      appleChallenges.delete(key);
      let verified;
      try { verified = await apple.exchange(action.code, pending.challenge); }
      catch { throw new ApiError('Apple hesabı doğrulanamadı. Tekrar dene.'); }
      const subject = digest(verified.sub);
      return transaction(() => {
        identity(token);
        if (account(me.id)) throw new ApiError('Önce mevcut hesaptan çıkış yap.');
        if (db.prepare('SELECT 1 FROM apple_revocations WHERE subject=?').get(subject)) {
          throw new ApiError('Önceki Apple bağlantısı kaldırılıyor. Biraz sonra tekrar dene.', 409);
        }
        const existing = db.prepare('SELECT owner,grant FROM apple_accounts WHERE subject=?').get(subject);
        if (existing) {
          if (verified.grant) db.prepare('UPDATE apple_accounts SET grant=? WHERE subject=?').run(verified.grant, subject);
          transfer(me.id, existing.owner);
          return issue(profile(existing.owner));
        }
        if (!verified.email || !verified.grant) throw new ApiError('Apple ile kayıt için e-posta paylaşımını onayla. Adresini gizleyebilirsin.');
        const email = emailOf(verified.email);
        if (findEmail(email)) throw new ApiError('Bu e-posta zaten kayıtlı. İlk kullandığın yöntemle giriş yap.', 409);
        db.prepare('INSERT INTO accounts(id,email) VALUES(?,?)').run(me.id, email);
        db.prepare('INSERT INTO apple_accounts(subject,owner,grant) VALUES(?,?,?)').run(subject, me.id, verified.grant);
        const name = typeof action.name === 'string' ? action.name.trim().slice(0, 40) : '';
        if (name && me.name === 'Yeni üye') me.name = name;
        if (!me.username && hooks.allocateUniqueUsername) {
          me.username = hooks.allocateUniqueUsername(me.name !== 'Yeni üye' ? me.name : email.split('@')[0], me.id);
        }
        if (process.env.ALINIR_BETA_PIONEER !== '0') me.pioneer = true;
        me.onboardingPending = true;
        save(me);
        return rotate(me);
      });
    }
    const email = emailOf(action.email);
    limit('email:' + email);
    const found = findEmail(email);
    if(action.op==='emailResetStart') {
      if(!emailProof.ready)throw new ApiError('E-posta gönderimi henüz hazır değil.',503);
      transaction(()=>{
        const candidate=findEmail(email);
        if(candidate?.hash&&emailProof.verified(candidate))emailProof.start(candidate,'reset',action.language);
      });
      return {state:state(me)};
    }
    if (action.op === 'register') {
      const name = typeof action.name === 'string' ? action.name.trim() : '';
      if (!name || name.length > 40) throw new ApiError('Görünen ad 1–40 karakter olmalı.');
      const hasExplicitUsername = action.username !== undefined && String(action.username).trim() !== '';
      let chosenUsername;
      if (hasExplicitUsername) {
        const checked = validateUsername(action.username);
        if (!checked.ok) throw new ApiError(checked.message, 400);
        chosenUsername = checked.normalized;
      }
      const salt = secret(16),
        code = recovery(),
        hash = await passwordHash(action.password, salt);
      return transaction(() => {
        identity(token);
        if (findEmail(email) || account(me.id)) throw new ApiError('Bu e-posta zaten kullanılıyor.', 409);
        if (chosenUsername && hooks.isUsernameAvailable && !hooks.isUsernameAvailable(chosenUsername, me.id)) {
          throw new ApiError('Bu kullanıcı adı zaten alınmış.', 409);
        }
        db.prepare('INSERT INTO accounts(id,email,salt,hash,recovery) VALUES(?,?,?,?,?)').run(
          me.id,
          email,
          salt,
          hash,
          digest(code),
        );
        const latest = profile(me.id);
        latest.name = name;
        if (chosenUsername) {
          latest.username = chosenUsername;
          latest.usernameChangedAt = Date.now();
        } else if (!latest.username && hooks.allocateUniqueUsername) {
          latest.username = hooks.allocateUniqueUsername(name || email.split('@')[0], me.id);
        }
        if (process.env.ALINIR_BETA_PIONEER !== '0') latest.pioneer = true;
        latest.onboardingPending = true;
        save(latest);
        let emailVerificationSent = false;
        if (action.sendVerifyEmail && emailProof.ready) {
          emailProof.start(account(me.id), 'verify', action.language);
          emailVerificationSent = true;
        }
        return rotate(latest, { recovery: code, ...(emailVerificationSent ? { emailVerificationSent: true } : {}) });
      });
    }
    if (action.op === 'login') {
      checkAuthFailures(email);
      const hash = await passwordHash(action.password, found?.salt ?? 'missing-account');
      return transaction(() => {
        identity(token);
        const latest = findEmail(email);
        if (!latest?.hash || !timingSafeEqual(Buffer.from(hash), Buffer.from(latest.hash))) {
          recordAuthFailure(email);
          throw new ApiError('E-posta veya şifre yanlış.');
        }
        clearAuthFailures(email);
        transfer(me.id, latest.id);
        return issue(profile(latest.id));
      });
    }
    if (action.op === 'reset' || action.op === 'emailResetFinish') {
      checkAuthFailures(email);
      const byEmail=action.op==='emailResetFinish';
      if(byEmail&&!emailProof.ready)throw new ApiError('E-posta gönderimi henüz hazır değil.',503);
      const challenge = digest(
        String(action.code ?? '')
          .trim()
          .toLowerCase(),
      );
      const salt = secret(16),
        code = recovery(),
        hash = await passwordHash(action.password, salt);
      const reply=transaction(() => {
        identity(token);
        const latest = findEmail(email);
        const valid=byEmail
          ? !!(latest?.hash&&emailProof.verified(latest)&&emailProof.consume(latest,'reset',action.code))
          : !!latest?.recovery&&timingSafeEqual(Buffer.from(challenge),Buffer.from(latest.recovery));
        if(!valid)return null;
        db.prepare('UPDATE accounts SET salt=?,hash=?,recovery=? WHERE id=?').run(
          salt,
          hash,
          digest(code),
          latest.id,
        );
        transfer(me.id, latest.id);
        return rotate(profile(latest.id), { recovery: code });
      });
      if(!reply){
        recordAuthFailure(email);
        throw new ApiError(byEmail?'E-posta kodu geçersiz veya süresi doldu.':'Kurtarma anahtarı geçersiz.');
      }
      clearAuthFailures(email);
      return reply;
    }
    throw new ApiError('Hesap işlemi tanınmadı.');
  }
  async function callback(url) {
    const flow = flows.get(url.searchParams.get('state'));
    if (!flow || flow.used || flow.until < Date.now() || !url.searchParams.get('code'))
      throw new ApiError('Google işlemi sona erdi. Uygulamadan tekrar başlat.');
    flow.used = true;
    try {
      const { tokens } = await google.getToken(url.searchParams.get('code'));
      const ticket = await google.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      const user = ticket.getPayload();
      if (!user?.email_verified || !user.sub) throw new Error();
      flow.sub = user.sub;
      flow.email = emailOf(user.email);
      flow.name = String(user.name || 'Yeni üye').slice(0, 40);
      flow.code = secret(6).toUpperCase();
      const text =
        (flow.language === 'en'
          ? 'Return to Alınır mı? and enter this Google verification code: '
          : 'Alınır mı? uygulamasına dön ve Google onay kodunu gir: ') + flow.code;
      let redirectUrl;
      if (flow.redirectUri) {
        const target = new URL(flow.redirectUri);
        target.searchParams.set('code', flow.code);
        redirectUrl = target.href;
      }
      return { text, redirectUrl };
    } catch {
      throw new ApiError(flow.language==='en'?'Couldn’t verify your Google account. Try again from the app.':'Google hesabı doğrulanamadı. Uygulamadan tekrar dene.');
    }
  }
  return {
    handle,
    callback,
    appleReady: !!apple,
    emailRecoveryReady: emailProof.ready,
    revokeDeletedAppleAccounts,
    eraseVerified(email) {
      const found=findEmail(email);
      if(!found)return false;
      transfer(found.id,null);
      return true;
    },
    guest,
    identity,
    hasAccount: id => Boolean(account(id)),
    decorate(me) {
      const a = account(me.id);
      const provider = a?.google ? 'google'
        : (a && db.prepare('SELECT 1 FROM apple_accounts WHERE owner=?').get(me.id)) ? 'apple' : 'password';
      return {
        ...me,
        googleReady,
        appleReady: !!apple,
        emailRecoveryReady: emailProof.ready,
        ...(hooks.guestBrowse ? { guestBrowseReady: true } : {}),
        account: a ? { email: a.email, provider, ...(a.hash&&emailProof.verified(a)?{emailVerified:true}:{}) } : undefined,
      };
    },
  };
}
