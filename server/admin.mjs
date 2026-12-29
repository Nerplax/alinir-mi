import { ApiError } from './accounts.mjs';
import { adminAuthenticator } from './admin-auth.mjs';
import { photoPaths } from '../shared/model.ts';

const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const time = value => new Date(value).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'});
const labels = {spam:'Spam',abuse:'Taciz',rights:'Hak ihlali',unsafe:'Güvenli olmayan içerik',other:'Diğer',
  deletion:'Hesap silme',support:'Destek',bug:'Hata bildirimi',crash:'Uygulama hatası',open:'Açık',dismissed:'İşlem gerekmedi',hidden:'Gizlendi',
  restored:'Geri açıldı',suspended:'Hesap askıda'};
const auditLabels={hide:'İçerik gizlendi',unhide:'İçerik geri açıldı',suspend:'Hesap askıya alındı',
  restore:'Hesabın askısı kaldırıldı',dismiss:'Şikâyet kapatıldı',resolve:'Destek talebi kapatıldı',
  hide_and_suspend:'İçerik gizlendi ve hesap askıya alındı',block_photos:'Görseller kalıcı yasaklandı'};
const idPattern = /^[a-z0-9-]{1,80}$/i;
const pageSize = 100;

function pagination(params, count, prefix) {
  const requested = Number(params.get('page'));
  const total = Math.max(1, Math.ceil(count / pageSize));
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(total, requested)) : 1;
  const link = (number, label) => '<a href="'+prefix+'&amp;page='+number+'">'+label+'</a>';
  return {
    offset: (page - 1) * pageSize,
    navigation: total === 1 ? '' : '<nav aria-label="Sayfalar">'+
      (page > 1 ? link(page - 1,'Önceki sayfa') : '')+
      '<span>'+page+' / '+total+'</span>'+
      (page < total ? link(page + 1,'Sonraki sayfa') : '')+'</nav>',
  };
}

export function adminPanel(db, transaction, settings = {}, { mediaStore, onContentChanged, onMemberChanged } = {}) {
  const {origin,key,totpSecret}=settings;
  if(!origin && !key && !totpSecret)return undefined;
  const url=new URL(origin);
  if(url.origin!==origin || !(url.protocol==='https:' || url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)) ||
    !/^[a-f0-9]{64}$/i.test(key??''))throw Error('Set a strict ALINIR_ADMIN_ORIGIN and a random 32-byte hexadecimal ALINIR_ADMIN_KEY.');
  if (url.protocol==='https:' && !totpSecret) throw Error('HTTPS admin access requires ALINIR_ADMIN_TOTP_SECRET.');
  if (totpSecret && url.protocol!=='https:') throw Error('Admin two-step authentication requires an HTTPS origin.');
  const { credentialsMatch, session } = adminAuthenticator(db, transaction, key, totpSecret);
  db.exec('CREATE TABLE IF NOT EXISTS admin_audit (id INTEGER PRIMARY KEY, operation TEXT NOT NULL, record TEXT NOT NULL, at INTEGER NOT NULL)');
  const getReport=db.prepare('SELECT * FROM reports WHERE id=?');
  const findPost=db.prepare('SELECT data FROM posts WHERE id=?');
  const findPerson=db.prepare("SELECT json_extract(data,'$.name') AS name, json_extract(data,'$.username') AS username FROM profiles WHERE id=?");
  const findRequest=db.prepare('SELECT * FROM requests WHERE id=?');
  const findDiagnostic=db.prepare('SELECT platform,system,app,build,model,source,signature FROM request_diagnostics WHERE request=?');
  const findHidden=db.prepare('SELECT 1 FROM hidden_content WHERE post=? AND entry=?');
  const isSuspended=db.prepare('SELECT 1 FROM suspensions WHERE subject=?');
  const countTargetReports=db.prepare("SELECT COUNT(DISTINCT reporter) AS count FROM reports WHERE post=? AND entry=? AND status='open'");
  const audit=db.prepare('INSERT INTO admin_audit(operation,record,at) VALUES(?,?,?)');
  const countAudit=db.prepare('SELECT count(*) AS count FROM admin_audit');
  const listAudit=db.prepare('SELECT operation,record,at FROM admin_audit ORDER BY id DESC LIMIT ? OFFSET ?');

  function personLabel(id) {
    const info = findPerson.get(id);
    if (!info) return 'Silinmiş hesap';
    return info.username ? `${info.name} (@${info.username})` : info.name;
  }

  function reportContent(report) {
    const postRow=findPost.get(report.post);
    const post=postRow&&JSON.parse(postRow.data);
    if(report.entry)return post?.entries.find(entry=>entry.id===report.entry && entry.authorId===report.subject);
    if(post?.authorId===report.subject)return {text:[post.question,post.product,post.details,post.specs].filter(Boolean).join('\n'),images:[...photoPaths(post),...photoPaths(post.contender)]};
    const ballot=post?.ballots?.[report.subject];
    if(ballot)return {...ballot,text:ballot.reason};
    if(!report.post)return {text:findPerson.get(report.subject)?.name};
  }

  function actions(kind,id,items) {
    return '<form method="post" action="/admin"><input type="hidden" name="kind" value="'+kind+'"><input type="hidden" name="id" value="'+escape(id)+'">'+
      items.map(([command,label])=>'<button name="operation" value="'+command+'">'+label+'</button>').join('')+'</form>';
  }

  function showReport(report) {
    const content=reportContent(report);
    const photos=photoPaths(content).filter(path=>/^\/media\/[a-z0-9-]{1,80}$/i.test(path));
    const ban=isSuspended.get(report.subject);
    const canHide=content&&report.post&&(report.entry || JSON.parse(findPost.get(report.post)?.data??'{}').authorId===report.subject);
    const hidden=canHide&&findHidden.get(report.post,report.entry);
    const openCount=report.post ? (countTargetReports.get(report.post, report.entry)?.count ?? 0) : 0;
    const commands=canHide ? [hidden?['unhide','İçeriği geri aç']:['hide','İçeriği gizle']] : [];
    const subjectExists=Boolean(findPerson.get(report.subject));
    if(canHide && !hidden && subjectExists && !ban) commands.push(['hide_and_suspend','Gizle ve hesabı askıya al']);
    if(photos.length && mediaStore?.blockPhotoHashes) commands.push(['block_photos','Görselleri kalıcı yasakla']);
    if(subjectExists)commands.push(ban ? ['restore','Askıyı kaldır'] : ['suspend','Hesabı askıya al']);
    if(report.status==='open')commands.push(['dismiss','İşlem yapmadan kapat']);
    return '<section><h2>'+escape(labels[report.reason])+'</h2><p>'+escape(time(report.created))+' · '+escape(labels[report.status]??report.status)+
      (openCount>1?' · <strong>'+openCount+' farklı bildirim</strong>':'')+
      (hidden?' · <strong>Gizli</strong>':'')+
      '</p><p>Şikâyet edilen hesap <strong>'+escape(personLabel(report.subject))+'</strong></p>'+
      (content?.text?'<blockquote>'+escape(content.text)+'</blockquote>':'<p>İçerik artık bulunmuyor.</p>')+
      photos.map((photo,index)=>'<img alt="Bildirilen fotoğraf '+(index+1)+'" src="/admin/photo?report='+escape(report.id)+'&amp;id='+escape(photo.slice(7))+'">').join('')+
      actions('report',report.id,commands)+'</section>';
  }

  function showRequest(request) {
    const device=findDiagnostic.get(request.id);
    return '<section><h2>'+escape(labels[request.kind])+'</h2><p>'+escape(time(request.created))+
      ' · '+(request.status==='open'?'Açık':'Kapalı')+'</p><p>'+escape(request.email)+'</p><blockquote>'+escape(request.note)+'</blockquote>'+
      (device?'<p>'+[device.platform,device.system,device.model,device.app,device.build,device.source,device.signature].filter(Boolean).map(escape).join(' · ')+'</p>':'')+
      (request.kind==='deletion' && request.status==='open'?
        '<p>Talep sahibinin kimliğini doğrula. Silmeyi doğrulama tamamlanınca sunucudaki inceleme aracıyla gerçekleştir.</p>':
        request.status==='open'?actions('request',request.id,[['resolve','Talebi kapat']]):'')+'</section>';
  }

  function searchMembers(q) {
    const term=(q??'').trim();
    const form='<form method="get" action="/admin"><input type="hidden" name="tab" value="members">'+
      '<input name="q" value="'+escape(term)+'" placeholder="İsim, @kullanıcı_adı, e-posta veya ID ara" maxlength="80">'+
      '<button>Üye ara</button></form>';
    if(!term) return '<h2>Üye arama ve moderasyon</h2>'+form+'<p>Askıya alma veya durumu kontrol etmek için isim, kullanıcı adı, e-posta ya da üye ID gir.</p>';
    const like='%'+term.replace(/^@/,'').toLowerCase()+'%';
    const rows=db.prepare(`
      SELECT p.id, json_extract(p.data,'$.name') AS name, json_extract(p.data,'$.username') AS username,
             a.email, EXISTS(SELECT 1 FROM suspensions s WHERE s.subject=p.id) AS suspended,
             (SELECT COUNT(*) FROM reports r WHERE r.subject=p.id AND r.status='open') AS openReports
      FROM profiles p
      LEFT JOIN accounts a ON a.id=p.id
      WHERE LOWER(COALESCE(json_extract(p.data,'$.name'),'')) LIKE ?
         OR LOWER(COALESCE(json_extract(p.data,'$.username'),'')) LIKE ?
         OR LOWER(COALESCE(a.email,'')) LIKE ?
         OR p.id = ?
      ORDER BY openReports DESC, p.rowid DESC
      LIMIT 40
    `).all(like, like, like, term);
    const list=rows.map(row=>'<section><h3>'+escape(row.name)+(row.username?' (@'+escape(row.username)+')':'')+'</h3>'+
      '<p><small>ID: '+escape(row.id)+(row.email?' · '+escape(row.email):'')+' · Açık şikâyet: '+row.openReports+
      (row.suspended?' · <strong>ASKIDA</strong>':' · Aktif')+'</small></p>'+
      actions('member',row.id,[row.suspended?['restore','Askıyı kaldır']:['suspend','Hesabı askıya al']])+'</section>').join('');
    return '<h2>Üye arama ve moderasyon</h2>'+form+(list || '<p>Eşleşen üye bulunamadı.</p>');
  }

  function page(params) {
    const tab=params.get('tab');
    if(tab==='members') return searchMembers(params.get('q'));
    if(tab==='audit'){
      const {offset,navigation}=pagination(params,countAudit.get().count,'/admin?tab=audit');
      return '<h2>İşlem geçmişi</h2><ul>'+listAudit.all(pageSize,offset).map(
        row=>'<li>'+escape(time(row.at))+' · '+escape(auditLabels[row.operation]??row.operation)+' · '+escape(row.record)+'</li>').join('')+'</ul>'+navigation;
    }
    const id=params.get('id');
    const support=tab==='requests';
    if(id){
      const record=(support?findRequest:getReport).get(id);
      return record ? (support?showRequest(record):showReport(record)) : '<p>Kayıt bulunamadı.</p>';
    }
    const closed=params.get('status')==='closed';
    const q=(params.get('q')??'').trim().slice(0,80);
    const reasonFilter=(params.get('reason')??'').trim();
    const table=support?'requests':'reports';
    const clauses=['status '+(closed?'<>':'=')+" 'open'"];
    const bindings=[];
    if(support && ['support','deletion','bug','crash'].includes(reasonFilter)) {
      clauses.push('kind=?');
      bindings.push(reasonFilter);
    } else if(!support && ['spam','abuse','rights','unsafe','other'].includes(reasonFilter)) {
      clauses.push('reason=?');
      bindings.push(reasonFilter);
    }
    if(q){
      const like='%'+q.replace(/^@/,'').toLowerCase()+'%';
      if(support){
        clauses.push('(LOWER(email) LIKE ? OR LOWER(note) LIKE ? OR id=?)');
        bindings.push(like,like,q);
      } else {
        clauses.push(`(id=? OR subject=? OR post=? OR EXISTS(
          SELECT 1 FROM profiles p WHERE p.id=reports.subject
            AND (LOWER(COALESCE(json_extract(p.data,'$.name'),'')) LIKE ? OR LOWER(COALESCE(json_extract(p.data,'$.username'),'')) LIKE ?)
        ))`);
        bindings.push(q,q,q,like,like);
      }
    }
    const whereSql=' FROM '+table+' WHERE '+clauses.join(' AND ');
    const queryParts=['tab='+(support?'requests':'reports')];
    if(closed)queryParts.push('status=closed');
    if(reasonFilter)queryParts.push('reason='+encodeURIComponent(reasonFilter));
    if(q)queryParts.push('q='+encodeURIComponent(q));
    const prefix='/admin?tab='+(support?'requests':'reports');
    const pagePrefix='/admin?'+queryParts.join('&amp;');
    const {count} = db.prepare('SELECT count(*) AS count'+whereSql).get(...bindings);
    const {offset,navigation} = pagination(params,count,pagePrefix);
    const rows=db.prepare('SELECT *'+whereSql+' ORDER BY created DESC, id DESC LIMIT ? OFFSET ?').all(...bindings,pageSize,offset);
    const list=rows.map(row=>{
      if(support){
        return '<li><a href="'+prefix+'&amp;id='+escape(row.id)+'">'+escape(labels[row.kind])+
          ' <small>'+escape(time(row.created))+' · '+escape(labels[row.status]??row.status)+(row.email?' · '+escape(row.email):'')+'</small></a></li>';
      }
      const hiddenMark=row.post && findHidden.get(row.post,row.entry) ? ' · Gizli' : '';
      const countMark=row.post ? (countTargetReports.get(row.post,row.entry)?.count ?? 0) : 0;
      return '<li><a href="'+prefix+'&amp;id='+escape(row.id)+'">'+escape(labels[row.reason])+
        ' — '+escape(personLabel(row.subject))+
        ' <small>'+escape(time(row.created))+' · '+escape(labels[row.status]??row.status)+
        (countMark>1?' · '+countMark+' bildirim':'')+hiddenMark+'</small></a></li>';
    }).join('');
    const filterChoices=support
      ? [['','Tümü'],['support','Destek'],['deletion','Silme'],['bug','Hata'],['crash','Çökme']]
      : [['','Tümü'],['unsafe','Güvenlik'],['abuse','Taciz'],['spam','Spam'],['rights','Hak ihlali'],['other','Diğer']];
    const filterForm='<form method="get" action="/admin"><input type="hidden" name="tab" value="'+(support?'requests':'reports')+'">'+
      (closed?'<input type="hidden" name="status" value="closed">':'')+
      '<input name="q" value="'+escape(q)+'" placeholder="'+(support?'E-posta, metin veya ID ara':'Üye, @kullanıcı_adı veya ID ara')+'" maxlength="80">'+
      '<select name="reason">'+filterChoices.map(([val,lbl])=>'<option value="'+val+'"'+(reasonFilter===val?' selected':'')+'>'+lbl+'</option>').join('')+'</select>'+
      '<button>Filtrele</button></form>';
    return '<h2>'+(support?'Destek ve hesap talepleri':'İçerik şikâyetleri')+' ('+count+')</h2><p><a href="'+prefix+'">Açık</a> · <a href="'+prefix+
      '&amp;status=closed">Kapatılan</a></p>'+filterForm+(list?'<ul>'+list+'</ul>':'<p>Bu listede kayıt yok.</p>')+navigation;
  }

  function change(form) {
    const id=form.get('id'), operation=form.get('operation'), kind=form.get('kind');
    if(!idPattern.test(id??''))throw new ApiError('Geçersiz kayıt.');
    if(kind==='member' && (operation==='suspend' || operation==='restore')){
      if(!findPerson.get(id))throw new ApiError('Hesap bulunamadı.',404);
      if(operation==='suspend'){
        db.prepare('INSERT OR IGNORE INTO suspensions(subject) VALUES(?)').run(id);
        db.prepare('DELETE FROM push_devices WHERE session IN (SELECT key FROM sessions WHERE owner=?)').run(id);
      } else {
        db.prepare('DELETE FROM suspensions WHERE subject=?').run(id);
      }
      onContentChanged?.();
      audit.run(operation,id,Date.now());
      return '/admin?tab=members&q='+encodeURIComponent(id);
    }
    if(kind==='request' && operation==='resolve'){
      const changed=db.prepare("UPDATE requests SET status='closed',email='',note='' WHERE id=? AND status='open' AND kind IN ('support','bug','crash')").run(id);
      if(!changed.changes)throw new ApiError('Açık destek talebi bulunamadı.',404);
    }else if(kind==='report'){
      const report=getReport.get(id);
      if(!report)throw new ApiError('Şikâyet bulunamadı.',404);
      let status='restored';
      let feedChanged=false;
      if(operation==='hide'||operation==='unhide'||operation==='hide_and_suspend'){
        const row=findPost.get(report.post);
        const post=row&&JSON.parse(row.data);
        const ownsContent=report.entry ? post?.entries.some(entry=>entry.id===report.entry&&entry.authorId===report.subject) : post?.authorId===report.subject;
        if(!ownsContent)throw new ApiError('Bildirilen içerik bulunamadı.',404);
        const sql=operation==='unhide'?'DELETE FROM hidden_content WHERE post=? AND entry=?':'INSERT OR IGNORE INTO hidden_content(post,entry) VALUES(?,?)';
        db.prepare(sql).run(report.post,report.entry);
        db.prepare('DELETE FROM push_outbox WHERE post=? AND receipt IS NULL').run(report.post);
        if((operation==='hide'||operation==='hide_and_suspend') && ['unsafe','rights'].includes(report.reason)) {
          const mediaIds=photoPaths(reportContent(report))
            .filter(path=>/^\/media\/[a-z0-9-]{1,80}$/i.test(path))
            .map(path=>path.slice(7));
          if(mediaIds.length) mediaStore?.blockPhotoHashes?.(mediaIds, report.reason);
        }
        if(operation==='hide_and_suspend'){
          if(findPerson.get(report.subject)){
            db.prepare('INSERT OR IGNORE INTO suspensions(subject) VALUES(?)').run(report.subject);
            db.prepare('DELETE FROM push_devices WHERE session IN (SELECT key FROM sessions WHERE owner=?)').run(report.subject);
          }
          status='suspended';
        } else if(operation==='hide'){
          status='hidden';
        }
        feedChanged=true;
      }else if(operation==='block_photos'){
        const mediaIds=photoPaths(reportContent(report))
          .filter(path=>/^\/media\/[a-z0-9-]{1,80}$/i.test(path))
          .map(path=>path.slice(7));
        if(!mediaIds.length)throw new ApiError('Bildirilen içerikte görsel bulunamadı.',404);
        mediaStore?.blockPhotoHashes?.(mediaIds, report.reason);
        const row=findPost.get(report.post);
        const post=row&&JSON.parse(row.data);
        const ownsContent=report.post && (report.entry ? post?.entries.some(entry=>entry.id===report.entry&&entry.authorId===report.subject) : post?.authorId===report.subject);
        if(ownsContent){
          db.prepare('INSERT OR IGNORE INTO hidden_content(post,entry) VALUES(?,?)').run(report.post,report.entry);
          db.prepare('DELETE FROM push_outbox WHERE post=? AND receipt IS NULL').run(report.post);
        }
        status='hidden';
        feedChanged=true;
      }else if(operation==='suspend'){
        if(!findPerson.get(report.subject))throw new ApiError('Hesap bulunamadı.',404);
        db.prepare('INSERT OR IGNORE INTO suspensions(subject) VALUES(?)').run(report.subject);
        db.prepare('DELETE FROM push_devices WHERE session IN (SELECT key FROM sessions WHERE owner=?)').run(report.subject);
        status='suspended';
        feedChanged=true;
      }else if(operation==='restore'){
        db.prepare('DELETE FROM suspensions WHERE subject=?').run(report.subject);
        feedChanged=true;
      }else if(operation==='dismiss' && report.status==='open'){
        status='dismissed';
      }else throw new ApiError('Geçersiz işlem.');
      db.prepare('UPDATE reports SET status=? WHERE id=?').run(status,id);
      if(feedChanged)onContentChanged?.();
      onMemberChanged?.(report.reporter);
    }else throw new ApiError('Geçersiz işlem.');
    audit.run(operation,id,Date.now());
    return '/admin?tab='+(kind==='request'?'requests':'reports')+'&id='+encodeURIComponent(id);
  }

  return async function serve(request,response) {
    response.setHeader('Cache-Control','no-store');
    response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('Referrer-Policy','same-origin');
    response.setHeader('Content-Type','text/plain; charset=utf-8');
    response.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    if(url.protocol==='https:')response.setHeader('Strict-Transport-Security','max-age=31536000');
    if(request.headers.host!==url.host)return response.writeHead(404).end();
    if(url.protocol==='http:' && !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(request.socket.remoteAddress))return response.writeHead(404).end();
    const hasSession = session?.valid(request) ?? false;
    if(!hasSession && !credentialsMatch(request.headers.authorization)){
      return response.writeHead(401,{'WWW-Authenticate':'Basic realm="Alinir mi operator", charset="UTF-8"'}).end('Yönetici girişi gerekli.');
    }
    const current=new URL(request.url,origin);
    const isHome = current.pathname === '/admin' || current.pathname === '/admin/';
    const isSession = session && current.pathname === '/admin/session';
    const isPhoto = current.pathname === '/admin/photo';
    if (!isHome && !isSession && !isPhoto) return response.writeHead(404).end();
    const verified = !session || hasSession;
    if(request.method==='POST'){
      if (!isSession && (!isHome || !verified)) return response.writeHead(403).end('Yönetici doğrulaması gerekli.');
      if(request.headers.origin!==origin || !request.headers['content-type']?.startsWith('application/x-www-form-urlencoded')){
        return response.writeHead(403).end('Geçersiz istek kaynağı.');
      }
      const chunks=[];
      let size=0;
      for await(const chunk of request){
        size+=chunk.length;
        if(size>4096)return response.writeHead(413).end();
        chunks.push(chunk);
      }
      const form = new URLSearchParams(Buffer.concat(chunks).toString());
      if (isSession) {
        if (hasSession) {
          const headers = {Location:'/admin'};
          if (form.get('logout') === '1') headers['Set-Cookie']=session.clear(request);
          return response.writeHead(303,headers).end();
        }
        const result = session.verify(form.get('code'));
        if (result.retryAfter) {
          return response.writeHead(429,{'Retry-After':result.retryAfter}).end('Çok fazla deneme oldu. Birkaç dakika sonra tekrar dene.');
        }
        if (!result.cookie) return response.writeHead(303,{Location:'/admin?verification=invalid'}).end();
        return response.writeHead(303,{Location:'/admin','Set-Cookie':result.cookie}).end();
      }
      return response.writeHead(303,{Location:transaction(()=>change(form))}).end();
    }
    if(request.method==='GET' && isPhoto){
      if (!verified) return response.writeHead(403).end();
      const report=getReport.get(current.searchParams.get('report'));
      const id=current.searchParams.get('id');
      if(!report || !idPattern.test(id??'') || !photoPaths(reportContent(report)).includes('/media/'+id))return response.writeHead(404).end();
      const photo=mediaStore ? await mediaStore.readPhoto(id) : db.prepare('SELECT bytes FROM media WHERE id=?').get(id);
      return photo?.bytes?.length ? response.writeHead(200,{'Content-Type':'image/jpeg'}).end(photo.bytes) : response.writeHead(404).end();
    }
    if (request.method==='GET' && isHome && !verified) {
      return response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(
        '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<title>Yönetici doğrulaması</title><main><h1>Yönetici doğrulaması</h1>'+
        (current.searchParams.get('verification')==='invalid' ? '<p role="alert">Kod geçersiz veya kullanılmış. Yeni kodu dene.</p>' : '')+
        '<form method="post" action="/admin/session"><label>Doğrulama kodu <input name="code" inputmode="numeric" '+
        'autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label> <button>Doğrula</button></form></main></html>');
    }
    if (!isHome) return response.writeHead(405,{Allow:isSession?'POST':'GET'}).end();
    if(request.method!=='GET')return response.writeHead(405,{Allow:'GET, POST'}).end();
    return response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(
      '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<title>Alınır mı? Yönetim</title><style>body{font:16px/1.55 system-ui;margin:0;background:#eff5f4;color:#153435}main{max-width:53rem;margin:auto;padding:1.4rem}'+
      'nav,form{display:flex;gap:.75rem;flex-wrap:wrap;align-items:center}a{color:#005960}section,li{background:white;border:1px solid #cddfdd;border-radius:12px;padding:1rem;margin:.5rem 0}'+
      'ul{list-style:none;padding:0}h1,h2,h3{line-height:1.2}blockquote{white-space:pre-wrap;overflow-wrap:anywhere;margin:1rem 0}'+
      'input,select{font:inherit;padding:.45rem .65rem;border:1px solid #bdd3d1;border-radius:8px;min-height:40px;background:white;color:#153435}'+
      'button{font:inherit;background:#145c60;color:white;border:0;border-radius:8px;padding:.55rem .75rem;min-height:44px;cursor:pointer}'+
      'img{max-width:min(100%,18rem);max-height:21rem;object-fit:contain;border-radius:8px;margin:.4rem}small{color:#455f60}</style>'+
      '<main><h1>Alınır mı? Yönetim</h1><nav><a href="/admin">Şikâyetler</a><a href="/admin?tab=requests">Talepler</a>'+
      '<a href="/admin?tab=members">Üyeler</a><a href="/admin?tab=audit">İşlem geçmişi</a></nav>'+
      (session ? '<form method="post" action="/admin/session"><button name="logout" value="1">Oturumu kapat</button></form>' : '')+
      page(current.searchParams)+'</main></html>');
  };
}
