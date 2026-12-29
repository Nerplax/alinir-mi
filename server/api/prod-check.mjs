import { offsiteSettings } from '../offsite-backup.mjs';
import { resolveTrustProxy } from './http-security.mjs';
import { s3MediaSettings } from './media-store.mjs';

function hasAny(env, keys) {
  return keys.some(k => Boolean(env[k]?.trim()));
}

function hasAll(env, keys) {
  return keys.every(k => Boolean(env[k]?.trim()));
}

export function auditProdConfig(env = process.env) {
  const checks = [];
  const push = (id, label, status, detail, requiredForBeta = false) => {
    checks.push({ id, label, status, detail, requiredForBeta });
  };

  // 1. Runtime & demo mode
  const isProd = env.NODE_ENV === 'production';
  if (env.ALINIR_DEMO === '1') {
    push('mode', 'Çalışma modu', isProd ? 'fail' : 'warn', 'ALINIR_DEMO=1 açık; canlı sunucuda kapalı olmalı.', true);
  } else {
    push('mode', 'Çalışma modu', 'ok', isProd ? 'NODE_ENV=production (canlı mod)' : 'Canlı veritabanı modu (demo kapalı)', true);
  }

  // 2. Database path
  if (env.ALINIR_DB_PATH?.trim()) {
    push('db', 'Veritabanı yolu', 'ok', `ALINIR_DB_PATH tanımlı (${env.ALINIR_DB_PATH.trim()})`, true);
  } else {
    push('db', 'Veritabanı yolu', 'warn', 'ALINIR_DB_PATH boş; Railway kalıcı volume yolu önerilir.', true);
  }

  // 3. Rate limiting
  if (env.ALINIR_DISABLE_RATE_LIMIT === '1') {
    push('rateLimit', 'Spam koruması (/action)', 'fail', 'ALINIR_DISABLE_RATE_LIMIT=1 canlıda kapatılmalı.', true);
  } else {
    push('rateLimit', 'Spam koruması (/action)', 'ok', 'Kullanıcı bazlı hız sınırı etkin.', true);
  }

  // 4. Tigris / S3 media storage
  const mediaKeys = [
    'ALINIR_MEDIA_S3_BUCKET',
    'ALINIR_MEDIA_S3_ENDPOINT',
    'ALINIR_MEDIA_S3_ACCESS_KEY_ID',
    'ALINIR_MEDIA_S3_SECRET_ACCESS_KEY',
  ];
  const mediaSettings = s3MediaSettings(env);
  if (mediaSettings) {
    try {
      const parsed = new URL(mediaSettings.endpoint);
      if (parsed.protocol !== 'https:') {
        push('media', 'Tigris / S3 Medya', 'fail', 'ALINIR_MEDIA_S3_ENDPOINT HTTPS olmalıdır.', true);
      } else {
        push('media', 'Tigris / S3 Medya', 'ok', `Etkin (bucket: ${mediaSettings.bucket}, prefix: ${mediaSettings.prefix})`, true);
      }
    } catch {
      push('media', 'Tigris / S3 Medya', 'fail', 'ALINIR_MEDIA_S3_ENDPOINT geçerli bir URL değil.', true);
    }
  } else if (hasAny(env, mediaKeys)) {
    const missing = mediaKeys.filter(k => !env[k]?.trim());
    push('media', 'Tigris / S3 Medya', 'fail', `Eksik değişkenler: ${missing.join(', ')}`, true);
  } else {
    push('media', 'Tigris / S3 Medya', 'warn', 'Kapalı (SQLite içine yazılıyor). Canlı beta öncesi Tigris/R2 önerilir.', true);
  }

  // 5. Encrypted offsite SQLite backup
  const backupKeys = [
    'ALINIR_BACKUP_S3_BUCKET',
    'ALINIR_BACKUP_S3_ENDPOINT',
    'ALINIR_BACKUP_S3_ACCESS_KEY_ID',
    'ALINIR_BACKUP_S3_SECRET_ACCESS_KEY',
    'ALINIR_BACKUP_KEY',
  ];
  if (hasAny(env, backupKeys)) {
    try {
      const settings = offsiteSettings(env);
      if (settings) {
        push('backup', 'Şifreli S3 Yedekleme', 'ok', `Etkin (bucket: ${settings.bucket}, prefix: ${settings.prefix})`, true);
      } else {
        push('backup', 'Şifreli S3 Yedekleme', 'fail', 'ALINIR_BACKUP_S3_BUCKET eksik.', true);
      }
    } catch (error) {
      push(
        'backup',
        'Şifreli S3 Yedekleme',
        'fail',
        error instanceof Error ? error.message : 'Yedekleme ayarları geçersiz.',
        true,
      );
    }
  } else {
    push('backup', 'Şifreli S3 Yedekleme', 'warn', 'Yapılandırılmamış. Günlük şifreli Tigris yedeği önerilir.', true);
  }

  // 6. Resend Email Recovery
  const emailKey = env.ALINIR_EMAIL_API_KEY?.trim();
  const emailFrom = env.ALINIR_EMAIL_FROM?.trim();
  if (emailKey && emailFrom) {
    if (!emailFrom.includes('@')) {
      push('email', 'Resend E-posta Kurtarma', 'fail', 'ALINIR_EMAIL_FROM geçerli bir gönderen e-posta adresi içermeli.', true);
    } else {
      push('email', 'Resend E-posta Kurtarma', 'ok', `Etkin (gönderen: ${emailFrom})`, true);
    }
  } else if (emailKey || emailFrom) {
    push('email', 'Resend E-posta Kurtarma', 'fail', 'ALINIR_EMAIL_API_KEY ve ALINIR_EMAIL_FROM birlikte tanımlanmalı.', true);
  } else {
    push('email', 'Resend E-posta Kurtarma', 'warn', 'Kapalı; kullanıcılar şifre sıfırlama maili alamaz.', true);
  }

  // 7. Admin Panel
  const adminKeys = ['ALINIR_ADMIN_ORIGIN', 'ALINIR_ADMIN_KEY', 'ALINIR_ADMIN_TOTP_SECRET'];
  if (hasAll(env, adminKeys)) {
    const origin = env.ALINIR_ADMIN_ORIGIN.trim();
    if (!origin.startsWith('https://') || origin.endsWith('/')) {
      push('admin', 'Yönetici Paneli', 'fail', 'ALINIR_ADMIN_ORIGIN https:// ile başlamalı ve sonda / olmamalı.', false);
    } else {
      push('admin', 'Yönetici Paneli', 'ok', `Etkin (${origin})`, false);
    }
  } else if (hasAny(env, adminKeys)) {
    const missing = adminKeys.filter(k => !env[k]?.trim());
    push('admin', 'Yönetici Paneli', 'fail', `Eksik admin değişkenleri: ${missing.join(', ')}`, false);
  } else {
    push('admin', 'Yönetici Paneli', 'warn', 'Canlı panel kapalı (yalnızca yerel panel kullanılabilir).', false);
  }

  // 8. Expo Push Notifications
  if (env.ALINIR_PUSH_ENABLED === '1') {
    if (!env.ALINIR_EXPO_PUSH_ACCESS_TOKEN?.trim()) {
      push('push', 'Push Bildirimleri', 'fail', 'ALINIR_PUSH_ENABLED=1 ancak ALINIR_EXPO_PUSH_ACCESS_TOKEN eksik.', false);
    } else {
      push('push', 'Push Bildirimleri', 'ok', 'Expo Push gönderimi etkin.', false);
    }
  } else {
    push('push', 'Push Bildirimleri', 'warn', 'Kapalı (ALINIR_PUSH_ENABLED=1 ile açılır).', false);
  }

  // 9. Google / Apple Sign-In (optional)
  const googleKeys = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'];
  if (hasAll(env, googleKeys)) {
    push('google', 'Google Girişi', 'ok', 'Etkin.', false);
  } else if (hasAny(env, googleKeys)) {
    const missing = googleKeys.filter(k => !env[k]?.trim());
    push('google', 'Google Girişi', 'fail', `Eksik değişkenler: ${missing.join(', ')}`, false);
  } else {
    push('google', 'Google Girişi', 'warn', 'Kapalı (isteğe bağlı).', false);
  }

  const appleKeys = ['APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_TOKEN_ENCRYPTION_KEY'];
  if (hasAll(env, appleKeys)) {
    push('apple', 'Apple Girişi', 'ok', 'Etkin.', false);
  } else if (hasAny(env, appleKeys)) {
    const missing = appleKeys.filter(k => !env[k]?.trim());
    push('apple', 'Apple Girişi', 'fail', `Eksik değişkenler: ${missing.join(', ')}`, false);
  } else {
    push('apple', 'Apple Girişi', 'warn', 'Kapalı (isteğe bağlı; iOS App Store için gerekir).', false);
  }

  // 10. Reverse proxy IP trust & CORS allowlist
  const trustProxy = resolveTrustProxy(env);
  if (trustProxy.mode !== 'off') {
    push('proxy', 'Proxy IP Algılama', 'ok', `Etkin (${trustProxy.mode}, ${trustProxy.hops} hop).`, false);
  } else {
    push('proxy', 'Proxy IP Algılama', 'warn', 'Kapalı; Railway veya Cloudflare arkasında ALINIR_TRUST_PROXY=1 (veya cloudflare) önerilir.', false);
  }

  const rawCors = env.ALINIR_CORS_ORIGINS?.trim();
  if (rawCors) {
    const parts = rawCors.split(',').map(p => p.trim()).filter(Boolean);
    const invalid = parts.filter(item => {
      try {
        const u = new URL(item);
        return u.protocol !== 'https:' && u.protocol !== 'http:';
      } catch {
        return true;
      }
    });
    if (invalid.length) {
      push('cors', 'CORS İzin Listesi', 'fail', `Geçersiz origin: ${invalid.join(', ')}`, false);
    } else {
      push('cors', 'CORS İzin Listesi', 'ok', `${parts.length} izinli origin tanımlı.`, false);
    }
  } else {
    push('cors', 'CORS İzin Listesi', 'warn', 'Boş (* açık); canlı web yayınında ALINIR_CORS_ORIGINS tanımlanması önerilir.', false);
  }

  // 11. Publisher legal identity & admin moderation alerts
  if (env.ALINIR_OPERATOR?.trim() && env.ALINIR_CONTACT?.trim()) {
    push('legal', 'Yayıncı & KVKK Bilgileri', 'ok', 'Yayıncı adı ve iletişim bilgisi tanımlı.', false);
  } else {
    push('legal', 'Yayıncı & KVKK Bilgileri', 'warn', 'ALINIR_OPERATOR, ALINIR_ADDRESS ve ALINIR_CONTACT yayından önce tanımlanmalı.', false);
  }

  if (env.ALINIR_ADMIN_ALERT_EMAIL?.trim()) {
    if (!env.ALINIR_ADMIN_ALERT_EMAIL.includes('@')) {
      push('adminAlert', 'Moderasyon E-posta Uyarısı', 'fail', 'ALINIR_ADMIN_ALERT_EMAIL geçerli bir e-posta adresi olmalı.', false);
    } else if (!emailKey || !emailFrom) {
      push('adminAlert', 'Moderasyon E-posta Uyarısı', 'warn', 'Uyarı e-postası için Resend (ALINIR_EMAIL_*) ayarları da gerekli.', false);
    } else {
      push('adminAlert', 'Moderasyon E-posta Uyarısı', 'ok', 'Yeni şikâyet ve güvenlik bildirimleri e-posta ile iletilecek.', false);
    }
  } else {
    push('adminAlert', 'Moderasyon E-posta Uyarısı', 'warn', 'ALINIR_ADMIN_ALERT_EMAIL tanımlı değil; şikâyetler yalnızca panelden görülür.', false);
  }

  // 12. Image moderation strategy (hash blocklist + optional external classifier)
  const imageModUrl = env.ALINIR_IMAGE_MODERATION_URL?.trim();
  if (imageModUrl) {
    try {
      const parsed = new URL(imageModUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('protocol');
      push('imageModeration', 'Görsel Moderasyon', 'ok', 'SHA-256 görsel yasak listesi + harici görsel tarayıcı aktif.', false);
    } catch {
      push('imageModeration', 'Görsel Moderasyon', 'fail', 'ALINIR_IMAGE_MODERATION_URL geçerli bir HTTP/HTTPS adresi olmalı.', false);
    }
  } else {
    push('imageModeration', 'Görsel Moderasyon', 'ok', 'SHA-256 görsel yasak listesi aktif; büyüyünce harici tarayıcı (ALINIR_IMAGE_MODERATION_URL) bağlanabilir.', false);
  }

  const summary = {
    ok: checks.filter(c => c.status === 'ok').length,
    warn: checks.filter(c => c.status === 'warn').length,
    fail: checks.filter(c => c.status === 'fail').length,
  };
  const readyForBeta = checks.every(c => c.status !== 'fail' && (!c.requiredForBeta || c.status === 'ok'));
  return { checks, summary, readyForBeta };
}
