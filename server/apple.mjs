import { createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, randomBytes, sign } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

const issuer = 'https://appleid.apple.com';
const verifier = new OAuth2Client();
const jsonPart = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function appleSignIn(env = process.env) {
  const clientId = env.APPLE_CLIENT_ID;
  const teamId = env.APPLE_TEAM_ID;
  const keyId = env.APPLE_KEY_ID;
  if (!clientId || !teamId || !keyId || !env.APPLE_PRIVATE_KEY || !env.APPLE_TOKEN_ENCRYPTION_KEY) return null;

  const encryptionKey = Buffer.from(env.APPLE_TOKEN_ENCRYPTION_KEY, 'base64');
  let privateKey;
  try { privateKey = createPrivateKey(env.APPLE_PRIVATE_KEY.replaceAll('\\n', '\n')); }
  catch { console.warn('Apple sign-in disabled: invalid private key.'); return null; }
  if (encryptionKey.length !== 32 || privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    console.warn('Apple sign-in disabled: invalid key configuration.');
    return null;
  }

  let certificates = new Map();
  let certificatesExpire = 0;
  function clientSecret() {
    const now = Math.floor(Date.now() / 1000);
    const data = jsonPart({ alg: 'ES256', kid: keyId }) + '.' + jsonPart({
      iss: teamId, aud: issuer, sub: clientId, iat: now, exp: now + 300,
    });
    const signature = sign('sha256', Buffer.from(data), { key: privateKey, dsaEncoding: 'ieee-p1363' });
    return data + '.' + signature.toString('base64url');
  }

  async function request(path, fields) {
    return fetch(issuer + path, {
      method: 'POST',
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret(), ...fields }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
  }

  async function claims(token, nonce) {
    if (typeof token !== 'string') throw new Error('Missing Apple identity token');
    const { alg, kid } = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
    if (alg !== 'RS256' || typeof kid !== 'string' || !kid) throw new Error('Invalid Apple signing key');
    if (Date.now() >= certificatesExpire || !certificates.has(kid)) {
      const response = await fetch(issuer + '/auth/keys', { redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Apple public keys unavailable');
      const { keys } = await response.json();
      certificates = new Map(keys.filter(key => key.kty === 'RSA' && key.alg === 'RS256').map(key => [
        key.kid, createPublicKey({ key, format: 'jwk' }).export({ type: 'spki', format: 'pem' }),
      ]));
      certificatesExpire = Date.now() + 60 * 60_000;
    }
    const certificate = certificates.get(kid);
    if (!certificate) throw new Error('Unknown Apple signing key');
    const ticket = await verifier.verifySignedJwtWithCertsAsync(token, { [kid]: certificate }, clientId, [issuer]);
    const payload = ticket.getPayload();
    if (payload?.nonce !== nonce || typeof payload.sub !== 'string' || !payload.sub ||
        !Number.isFinite(payload.exp) || payload.exp <= Date.now() / 1000) {
      throw new Error('Invalid Apple authorization');
    }
    return payload;
  }

  function seal(token) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }

  return {
    async exchange(code, nonce) {
      const response = await request('/auth/token', { grant_type: 'authorization_code', code });
      if (!response.ok) throw new Error('Apple authorization rejected');
      const { id_token, refresh_token } = await response.json();
      const payload = await claims(id_token, nonce);
      return {
        sub: payload.sub,
        email: [true, 'true'].includes(payload.email_verified) ? payload.email : undefined,
        grant: typeof refresh_token === 'string' && refresh_token.length ? seal(refresh_token) : undefined,
      };
    },
    async revoke(grant) {
      const bytes = Buffer.from(grant, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      const token = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
      const response = await request('/auth/revoke', { token, token_type_hint: 'refresh_token' });
      if (!response.ok) throw new Error('Apple token revocation unavailable');
    },
  };
}
