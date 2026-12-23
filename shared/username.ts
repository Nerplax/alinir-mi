export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const USERNAME_CHANGE_COOLDOWN_DAYS = 14;
export const USERNAME_CHANGE_COOLDOWN_MS = USERNAME_CHANGE_COOLDOWN_DAYS * 86_400_000;

export const RESERVED_USERNAMES = new Set([
  'admin',
  'operator',
  'destek',
  'support',
  'alinirmi',
  'alinir_mi',
  'alinir.mi',
  'mod',
  'moderator',
  'system',
  'root',
  'api',
  'legal',
  'help',
]);

export type UsernameValidationCode = 'empty' | 'length' | 'format' | 'dots' | 'reserved';
export type UsernameValidationResult =
  | { ok: true; normalized: string }
  | { ok: false; normalized: string; code: UsernameValidationCode; message: string };

export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(raw: unknown): UsernameValidationResult {
  const normalized = normalizeUsername(raw);
  if (!normalized) {
    return {
      ok: false,
      normalized,
      code: 'empty',
      message: 'Kullanıcı adı 3–20 karakter olmalı.',
    };
  }
  if (normalized.length < USERNAME_MIN || normalized.length > USERNAME_MAX) {
    return {
      ok: false,
      normalized,
      code: 'length',
      message: 'Kullanıcı adı 3–20 karakter olmalı.',
    };
  }
  if (!/^[a-z0-9][a-z0-9._]*$/.test(normalized)) {
    return {
      ok: false,
      normalized,
      code: 'format',
      message: 'Yalnızca küçük harf (a-z), rakam, nokta ve alt çizgi kullan; harf veya rakamla başla.',
    };
  }
  if (normalized.includes('..') || normalized.endsWith('.')) {
    return {
      ok: false,
      normalized,
      code: 'dots',
      message: 'Art arda nokta kullanılamaz ve nokta ile bitemez.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      ok: false,
      normalized,
      code: 'reserved',
      message: 'Bu kullanıcı adı sistem tarafından ayrılmış.',
    };
  }
  return { ok: true, normalized };
}

const TURKISH_ASCII_MAP: Record<string, string> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  İ: 'i',
  I: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

export function slugifyUsernameBase(raw?: string, fallback = 'uye'): string {
  const mapped = String(raw ?? '')
    .replace(/[çÇğĞıİIöÖşŞüÜ]/g, ch => TURKISH_ASCII_MAP[ch] ?? ch)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  let slug = mapped
    .replace(/[^a-z0-9._]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/_{2,}/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  if (!slug || !/^[a-z0-9]/.test(slug)) slug = fallback;
  if (slug.length > 14) slug = slug.slice(0, 14).replace(/[._]+$/g, '');
  if (slug.length < USERNAME_MIN) slug = `${slug}${fallback}`.slice(0, Math.max(USERNAME_MIN, 6));
  if (RESERVED_USERNAMES.has(slug)) slug = `${slug}_uye`.slice(0, 14);
  return slug;
}

export function usernameCooldownRemainingDays(changedAt?: number, now = Date.now()): number {
  if (!changedAt || !Number.isFinite(changedAt)) return 0;
  const remainingMs = changedAt + USERNAME_CHANGE_COOLDOWN_MS - now;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 86_400_000);
}

export function formatHandle(username?: string): string {
  return username ? `@${username}` : '';
}
