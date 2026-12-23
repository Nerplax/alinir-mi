import { isIP } from 'node:net';

function normalizeIp(raw) {
  if (typeof raw !== 'string') return '';
  let ip = raw.trim();
  if (!ip) return '';
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
  if (ip.toLowerCase().startsWith('::ffff:')) ip = ip.slice(7);
  return isIP(ip) ? ip : '';
}

/**
 * Resolves proxy trust configuration from env.
 * Auto-detects Railway (1 proxy hop) unless explicitly disabled with ALINIR_TRUST_PROXY=0.
 */
export function resolveTrustProxy(env = process.env) {
  const raw = env.ALINIR_TRUST_PROXY?.trim().toLowerCase();
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'none') {
    return { mode: 'off', hops: 0 };
  }
  if (raw === 'cloudflare' || raw === 'cf') {
    return { mode: 'cloudflare', hops: 1 };
  }
  if (raw === 'true' || raw === 'on') {
    return { mode: 'xff', hops: 1 };
  }
  if (raw && /^\d+$/.test(raw)) {
    const hops = Math.min(5, Math.max(1, Number(raw)));
    return { mode: 'xff', hops };
  }
  if (env.RAILWAY_ENVIRONMENT || env.RAILWAY_PROJECT_ID || env.RAILWAY_SERVICE_ID) {
    return { mode: 'xff', hops: 1 };
  }
  return { mode: 'off', hops: 0 };
}

/**
 * Extracts real client IP while preventing X-Forwarded-For spoofing.
 * For N trusted proxy hops, uses the Nth IP from the right of X-Forwarded-For.
 */
export function clientIp(request, trustProxy = { mode: 'off', hops: 0 }) {
  const socketIp = normalizeIp(request?.socket?.remoteAddress) || 'unknown';
  if (!trustProxy || trustProxy.mode === 'off') return socketIp;

  if (trustProxy.mode === 'cloudflare') {
    const cf = normalizeIp(request?.headers?.['cf-connecting-ip']);
    if (cf) return cf;
  }

  const xff = request?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const chain = xff
      .split(',')
      .map(part => normalizeIp(part))
      .filter(Boolean);
    if (chain.length) {
      const hops = Math.max(1, trustProxy.hops || 1);
      return chain[Math.max(0, chain.length - hops)];
    }
  }

  return socketIp;
}

export function isHttpsRequest(request, trustProxy = { mode: 'off', hops: 0 }) {
  if (request?.socket?.encrypted) return true;
  if (!trustProxy || trustProxy.mode === 'off') return false;
  const proto = String(request?.headers?.['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

export function parseCorsOrigins(env = process.env) {
  const raw = env.ALINIR_CORS_ORIGINS?.trim();
  if (!raw) return null;
  const origins = new Set();
  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/\/+$/, '');
    if (!cleaned) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Invalid entries are reported by auditProdConfig.
    }
  }
  return origins;
}

export function applyCorsAndSecurityHeaders(request, response, { corsOrigins = null, trustProxy } = {}) {
  const requestOrigin = typeof request.headers.origin === 'string' ? request.headers.origin.trim() : '';
  if (corsOrigins instanceof Set) {
    if (requestOrigin && corsOrigins.has(requestOrigin)) {
      response.setHeader('Access-Control-Allow-Origin', requestOrigin);
    }
    response.setHeader('Vary', 'Origin');
  } else {
    response.setHeader('Access-Control-Allow-Origin', '*');
  }
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-None-Match, X-Alinir-Mode');
  response.setHeader('Access-Control-Expose-Headers', 'ETag, Retry-After');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
  if (isHttpsRequest(request, trustProxy)) {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

/**
 * Validates an optional app/web redirect URI for one-tap Google OAuth completion.
 * Prevents open redirects by allowing only the app scheme, configured CORS origins,
 * or localhost/Expo Go URLs in non-production environments.
 */
export function safeGoogleRedirect(raw, env = process.env) {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return undefined;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.username || parsed.password || parsed.hash) return undefined;

  if (parsed.protocol === 'alinirmi:' && parsed.hostname === 'auth' && parsed.pathname === '/google') {
    return 'alinirmi://auth/google';
  }

  const isProd = env.NODE_ENV === 'production';
  if (!isProd) {
    if (parsed.protocol === 'exp:' && parsed.pathname.endsWith('/auth/google')) {
      return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return `${parsed.origin}${parsed.pathname}`;
    }
  }

  const corsOrigins = parseCorsOrigins(env);
  if (
    corsOrigins &&
    (parsed.protocol === 'https:' || (!isProd && parsed.protocol === 'http:')) &&
    corsOrigins.has(parsed.origin)
  ) {
    return `${parsed.origin}${parsed.pathname}`;
  }

  return undefined;
}
