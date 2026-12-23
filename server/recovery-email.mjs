import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

const expiration=15*60_000;
const digest=code=>createHash('sha256').update(code).digest('hex');
const normalize=code=>typeof code==='string' ? code.replace(/[\s-]/g,'').toUpperCase() : '';
const escapeHtml=value=>String(value ?? '')
  .replace(/&/g,'&amp;')
  .replace(/</g,'&lt;')
  .replace(/>/g,'&gt;')
  .replace(/"/g,'&quot;')
  .replace(/'/g,'&#39;');

export function renderRecoveryEmail({code,purpose,language}) {
  const en=language==='en';
  const verify=purpose==='verify';
  const subject=en
    ? (verify ? 'Confirm your email · Alınır mı?' : 'Reset your password · Alınır mı?')
    : (verify ? 'E-posta adresini doğrula · Alınır mı?' : 'Şifreni yenile · Alınır mı?');
  const heading=en
    ? (verify ? 'Confirm your email address' : 'Reset your password')
    : (verify ? 'E-posta adresini doğrula' : 'Şifreni yenile');
  const intro=en
    ? (verify
        ? 'Enter this one-time verification code in the Alınır mı? app to confirm your email address:'
        : 'Enter this one-time recovery code in the Alınır mı? app to set a new password:')
    : (verify
        ? 'E-posta adresini doğrulamak için bu tek kullanımlık kodu Alınır mı? uygulamasına gir:'
        : 'Yeni şifre belirlemek için bu tek kullanımlık kurtarma kodunu Alınır mı? uygulamasına gir:');
  const footer=en
    ? 'This code expires in 15 minutes. If you did not request it, you can safely ignore this email.'
    : 'Bu kod 15 dakika geçerlidir. Bu işlemi sen başlatmadıysan e-postayı güvenle silebilirsin.';
  const text=`${heading}\n\nAlınır mı? ${en ? 'code' : 'kodu'}: ${code}\n\n${footer}`;
  const html=`<!doctype html>
<html lang="${en ? 'en' : 'tr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background:#f4f6f8;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:20px 24px 12px;border-bottom:1px solid #f1f5f9;">
        <span style="display:inline-block;font-weight:800;font-size:16px;letter-spacing:-0.02em;color:#0f766e;">Alınır mı?</span>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(heading)}</h1>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#475569;">${escapeHtml(intro)}</p>
        <div style="margin:0 0 20px;padding:18px;border-radius:12px;background:#f1f5f9;border:1px solid #cbd5e1;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.24em;color:#0f172a;">
          ${escapeHtml(code)}
        </div>
        <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">${escapeHtml(footer)}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
  return {subject,text,html};
}

export function recoveryEmailTransport(env=process.env, fetchImpl=fetch) {
  const secret=env.ALINIR_EMAIL_API_KEY?.trim();
  const from=env.ALINIR_EMAIL_FROM?.trim();
  if(!secret || !from)return undefined;
  return async ({email,code,purpose,language})=>{
    const {subject,text,html}=renderRecoveryEmail({code,purpose,language});
    const response=await fetchImpl('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
      body:JSON.stringify({from,to:[email],subject,text,html}),signal:AbortSignal.timeout(10_000),
    });
    if(!response.ok)throw Error('Recovery mail provider status '+response.status);
  };
}

export function adminAlertTransport(env=process.env, fetchImpl=fetch) {
  const secret=env.ALINIR_EMAIL_API_KEY?.trim();
  const from=env.ALINIR_EMAIL_FROM?.trim();
  const to=env.ALINIR_ADMIN_ALERT_EMAIL?.trim();
  if(!secret || !from || !to || !to.includes('@'))return undefined;
  const adminOrigin=env.ALINIR_ADMIN_ORIGIN?.trim() || '';
  const sentTimestamps=[];
  const HOUR=3_600_000;
  const MAX_PER_HOUR=20;
  return async ({subject,summary,lines=[],urgent=false})=>{
    const now=Date.now();
    while(sentTimestamps.length && now-sentTimestamps[0]>=HOUR)sentTimestamps.shift();
    if(!urgent && sentTimestamps.length>=MAX_PER_HOUR)return false;
    sentTimestamps.push(now);
    const linkLine=adminOrigin ? `Yönetici paneli: ${adminOrigin}/admin` : '';
    const detailLines=[...lines,linkLine].filter(Boolean);
    const text=[summary,'',...detailLines].join('\n');
    const html=`<!doctype html><html lang="tr"><meta charset="utf-8"><body style="font-family:system-ui,sans-serif;padding:20px;color:#0f172a;background:#f8fafc;">
      <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;">
        <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#0f766e;">Alınır mı? Moderasyon Uyarısı</p>
        <h1 style="margin:0 0 12px;font-size:18px;">${escapeHtml(summary)}</h1>
        ${detailLines.map(line=>`<p style="margin:6px 0;font-size:14px;color:#334155;">${escapeHtml(line)}</p>`).join('')}
      </div></body></html>`;
    const response=await fetchImpl('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
      body:JSON.stringify({from,to:[to],subject:`[Alınır mı?] ${subject}`,text,html}),signal:AbortSignal.timeout(10_000),
    });
    if(!response.ok)throw Error('Admin alert mail status '+response.status);
    return true;
  };
}

export function emailChallenges(db,deliver=recoveryEmailTransport()) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS verified_emails(owner TEXT PRIMARY KEY,email TEXT NOT NULL,verified INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS email_challenges(owner TEXT NOT NULL,purpose TEXT NOT NULL,email TEXT NOT NULL,
      proof TEXT NOT NULL,until INTEGER NOT NULL,issued INTEGER NOT NULL,guesses INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(owner,purpose));
    CREATE TRIGGER IF NOT EXISTS clean_email_challenges AFTER DELETE ON accounts BEGIN
      DELETE FROM email_challenges WHERE owner=OLD.id;
      DELETE FROM verified_emails WHERE owner=OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS reset_email_challenges AFTER UPDATE OF hash ON accounts WHEN OLD.hash IS NOT NEW.hash BEGIN
      DELETE FROM email_challenges WHERE owner=OLD.id;
    END;
  `);
  const verified=db.prepare('SELECT 1 FROM verified_emails WHERE owner=? AND email=?');
  const current=db.prepare('SELECT * FROM email_challenges WHERE owner=? AND purpose=?');
  const mark=db.prepare('INSERT OR REPLACE INTO verified_emails VALUES(?,?,?)');
  const forget=db.prepare('DELETE FROM email_challenges WHERE owner=? AND purpose=?');
  const expire=db.prepare('UPDATE email_challenges SET until=0 WHERE owner=? AND purpose=? AND proof=?');
  const guesses=db.prepare('UPDATE email_challenges SET guesses=guesses+1 WHERE owner=? AND purpose=?');

  function start(account,purpose,language) {
    if(!account || !deliver)return;
    const now=Date.now();
    db.prepare('DELETE FROM email_challenges WHERE issued<?').run(now-24*60*60_000);
    if((current.get(account.id,purpose)?.issued??0)>now-60_000)return;
    const code=String(randomInt(0,1_000_000)).padStart(6,'0');
    const proof=digest(code);
    db.prepare(`INSERT OR REPLACE INTO email_challenges(owner,purpose,email,proof,until,issued)
      VALUES(?,?,?,?,?,?)`).run(account.id,purpose,account.email,proof,now+expiration,now);
    void Promise.resolve().then(()=>deliver({email:account.email,code,purpose,language})).catch(error=>{
      if(db.isOpen)expire.run(account.id,purpose,proof);
      console.error('Account email delivery failed:', error instanceof Error ? error.message : 'unknown error');
    });
  }

  function consume(account,purpose,code) {
    const row=account&&current.get(account.id,purpose);
    if(!row||row.email!==account.email||row.until<=Date.now()||row.guesses>=5)return false;
    const normalized=normalize(code);
    if(!/^\d{6}$/.test(normalized)||!timingSafeEqual(Buffer.from(row.proof),Buffer.from(digest(normalized)))){
      guesses.run(account.id,purpose);
      return false;
    }
    forget.run(account.id,purpose);
    if(purpose==='verify')mark.run(account.id,account.email,Date.now());
    return true;
  }
  return {ready:!!deliver,start,consume,verified:account=>!!(account&&verified.get(account.id,account.email))};
}
