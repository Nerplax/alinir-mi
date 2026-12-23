import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const cookieName = '__Host-alinir-admin';
const sessionLifetime = 30 * 60_000;
const retryWindow = 5 * 60_000;
const step = 30_000;
const digest = value => createHash('sha256').update(value).digest('hex');

function decodeSecret(secret) {
  if (!/^[A-Z2-7]{32}$/.test(secret ?? '')) {
    throw Error('Configure ALINIR_ADMIN_TOTP_SECRET with a 32-character base32 authenticator secret.');
  }
  const bits = [...secret].map(character => alphabet.indexOf(character).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)));
}

function codeAt(key, counter) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac('sha1', key).update(message).digest();
  const offset = hash.at(-1) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export function adminAuthenticator(db, transaction, password, secret) {
  const expected = Buffer.from(digest('Basic '+Buffer.from('operator:'+password).toString('base64')), 'hex');
  const credentialsMatch = header => typeof header === 'string' && header.length <= 180
    && timingSafeEqual(Buffer.from(digest(header), 'hex'), expected);
  if (!secret) return { credentialsMatch };

  const key = decodeSecret(secret);
  const scope = digest(Buffer.concat([expected, key]));
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY, scope TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS admin_auth (
      scope TEXT PRIMARY KEY, last_counter INTEGER NOT NULL, attempts INTEGER NOT NULL, until INTEGER NOT NULL
    );
  `);
  const check = db.prepare('SELECT 1 FROM admin_sessions WHERE token=? AND scope=? AND expires>?');
  const revoke = db.prepare('DELETE FROM admin_sessions WHERE token=? AND scope=?');
  const forgetExpired = db.prepare('DELETE FROM admin_sessions WHERE scope<>? OR expires<=?');
  const add = db.prepare('INSERT INTO admin_sessions VALUES (?,?,?)');
  const attempts = db.prepare('SELECT last_counter, attempts, until FROM admin_auth WHERE scope=?');
  const record = db.prepare(`
    INSERT INTO admin_auth VALUES (?,?,?,?)
    ON CONFLICT(scope) DO UPDATE SET last_counter=excluded.last_counter,attempts=excluded.attempts,until=excluded.until
  `);

  function cookieToken(request) {
    const match = request.headers.cookie?.match(/(?:^|;\s*)__Host-alinir-admin=([A-Fa-f0-9]{64})(?=;|$)/);
    return match ? digest(match[1]) : undefined;
  }

  const cookie = (token, seconds) => `${cookieName}=${token}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`;

  return {
    credentialsMatch,
    session: {
      valid(request) {
        const token = cookieToken(request);
        return !!token && !!check.get(token, scope, Date.now());
      },
      clear(request) {
        const token = cookieToken(request);
        if (token) revoke.run(token, scope);
        return cookie('', 0);
      },
      verify(value) {
        const now = Date.now();
        const counter = Math.floor(now / step);
        const input = /^[0-9]{6}$/.test(value ?? '') ? Buffer.from(value) : undefined;
        return transaction(() => {
          const previous = attempts.get(scope);
          const count = previous?.until > now ? previous.attempts : 0;
          if (count >= 5) return { retryAfter: Math.ceil((previous.until - now) / 1000) };
          const high = previous?.last_counter ?? -1;
          const match = input && [counter - 1, counter, counter + 1]
            .find(candidate => candidate > high && timingSafeEqual(input, Buffer.from(codeAt(key, candidate))));
          if (match === undefined) {
            record.run(scope, high, count + 1, count ? previous.until : now + retryWindow);
            return {};
          }
          const token = randomBytes(32).toString('hex');
          record.run(scope, match, 0, 0);
          forgetExpired.run(scope, now);
          add.run(digest(token), scope, now + sessionLifetime);
          return { cookie: cookie(token, sessionLifetime / 1000) };
        });
      },
    },
  };
}
