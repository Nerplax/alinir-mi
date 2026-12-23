import { randomUUID } from 'node:crypto';
import { policyTitles, policyText, policyVersion } from '../shared/policy.ts';
import { clientIp } from './api/http-security.mjs';

const MAX_ATTEMPT_KEYS = 5_000;
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function legalPages(db, { trustProxy = { mode: 'off', hops: 0 }, onRequest } = {}) {
  db.exec("CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open')");
  const attempts=new Map();
  return async function serve(req,res) {
    const path=new URL(req.url,'http://localhost');
    const kind=path.pathname.slice('/legal/'.length);
    const lang=path.searchParams.get('lang')==='en'?'en':'tr';
    const en=lang==='en', titles=policyTitles[lang];
    if(!Object.hasOwn(titles,kind)) return false;
    const input=kind==='support'||kind==='deletion';
    const title=titles[kind];
    let status=200, feedback='';
    if(req.method==='POST' && input) {
      let size=0;const chunks=[];
      for await(const part of req){size+=part.length;if(size>8192){res.writeHead(413).end();return true;}chunks.push(part);}
      const data=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const email=(data.get('email')??'').trim().toLowerCase(),note=(data.get('note')??'').trim();
      const now=Date.now(), addr=clientIp(req, trustProxy);
      for(const [a,v] of attempts)if(v.until<=now)attempts.delete(a);
      if(attempts.size>MAX_ATTEMPT_KEYS){
        const oldest=attempts.keys().next().value;
        if(oldest!==undefined)attempts.delete(oldest);
      }
      const counter=attempts.get(addr)??{count:0,until:now+3600000};attempts.set(addr,counter);
      if(++counter.count>12){status=429;feedback=en?'Please try again later.':'Lütfen daha sonra tekrar dene.';}
      else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||note.length>1500||(!note&&kind==='support')){status=400;feedback=en?'Check your email and request.':'E-posta ve talebini kontrol et.';}
      else {
        const id=randomUUID();
        db.prepare('INSERT INTO requests(id,kind,email,note,created) VALUES(?,?,?,?,?)').run(id,kind,email,note,now);
        onRequest?.({ id, kind, email, note, created: now });
        status=201;feedback=(en?'Request received. Reference ':'Talebin kaydedildi. Başvuru numaran ')+id;
      }
    }else if(req.method!=='GET'){res.writeHead(405).end();return true;}
    const operator=[process.env.ALINIR_OPERATOR,process.env.ALINIR_ADDRESS,process.env.ALINIR_CONTACT].filter(Boolean).map(escape).join(' · ');
    const nav=Object.keys(titles).map(k=>'<a href="/legal/'+k+'?lang='+lang+'">'+escape(titles[k])+'</a>').join(' ');
    const form=input&&status!==201?'<form method="post"><label>'+ (en?'Contact email':'İletişim e-postası')+'<input required type="email" maxlength="254" name="email" autocomplete="email"></label><label>'+ (en?'Your request':'Talebin')+'<textarea name="note" maxlength="1500" '+(kind==='support'?'required':'')+'></textarea></label><button>'+ (en?'Submit request':'Talebi gönder')+'</button></form>':'';
    const isProd = process.env.NODE_ENV === 'production';
    const subtitle = operator
      ? '<p>' + operator + '</p>'
      : isProd
        ? '<p>' + (en ? 'Türkiye 18+ beta · Use the support form below for privacy, moderation and account requests.' : 'Türkiye 18+ beta · Gizlilik, moderasyon ve hesap talepleri için aşağıdaki destek kanalını kullanabilirsin.') + '</p>'
        : '<p>' + (en ? 'Local test edition · configure ALINIR_OPERATOR, ALINIR_ADDRESS and ALINIR_CONTACT for production.' : 'Yerel geliştirme sürümü · üretim yayını için yayıncı ve iletişim bilgilerini ortam değişkenlerinden tanımla.') + '</p>';
    const body='<!doctype html><html lang="'+lang+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+' · Alınır mı?</title><style>body{font:17px/1.55 system-ui,sans-serif;max-width:46rem;margin:auto;padding:1.3rem;color:#153736;background:#f6faf8}a{color:#075e65}nav{display:flex;flex-wrap:wrap;gap:.7rem}label{display:block;margin:1rem 0}input,textarea,button{box-sizing:border-box;padding:.7rem;font:inherit;width:100%}textarea{min-height:6rem}button{background:#145c60;color:white;border:0;border-radius:8px}small{display:block}h1{line-height:1.2}</style><main><a href="?lang='+(en?'tr':'en')+'">'+(en?'Türkçe':'English')+'</a><h1>'+title+'</h1><small>Alınır mı? · '+policyVersion+'</small>'+subtitle+policyText[lang][kind].map(s=>'<p>'+escape(s)+'</p>').join('')+(feedback?'<p role="status"><strong>'+escape(feedback)+'</strong></p>':'')+form+'<hr><nav>'+nav+'</nav></main></html>';
    res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'Referrer-Policy':'no-referrer'}).end(body);return true;
  };
}
