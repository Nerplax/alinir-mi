import { execFileSync } from 'node:child_process';
import { createHmac, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import assert from 'node:assert/strict';
import { policyVersion } from '../shared/policy.ts';
import { once } from 'node:events';
import { createServer, request as httpRequest } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { OAuth2Client } from 'google-auth-library';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parsePrice, rankProducts, voteTotals, targetSummary } from '../shared/model.ts';
import { createApi } from './api.mjs';
import { backupDatabase } from './database-backup.mjs';
import { offsiteSettings, offsiteStore } from './offsite-backup.mjs';
import { featureChoices, filteredModels, recommendModels } from '../shared/recommendations.ts';
import { modelIndex, parseBudget, budgetModels, suggestedModels } from '../shared/products.ts';
import { productKey, monthDelay } from '../shared/model.ts';
import { english as catalogEnglish } from '../shared/catalog-en.ts';
import { catalog } from '../shared/catalog.ts';
import { categories, subcategories } from '../shared/model.ts';
import { categorySuggestions, searchQuestions } from '../shared/search.ts';
import { marketDay, priceQuote } from '../shared/priceFreshness.ts';
import { editPixels } from '../shared/photoEdits.ts';
import { questionsForOwners, questionsToHelp, weeklyHelpfulAnswers } from '../shared/community.ts';
import { questionAppLink, questionIdFromAppLink, questionIdFromPath, questionPath } from '../shared/questionLinks.ts';
import { setTimeout as delay } from 'node:timers/promises';

test('owners can edit and remove questions with six photos while votes and photo access stay consistent', async () => {
  const service = await listen(':memory:', false, true);
  try {
    async function member(name) {
      const guest = await acceptedSession(service);
      return service.request('/action', {
        method:'POST',token:guest.token,payload:{type:'account',op:'register',name,email:`${name}@example.test`,password:'example123'},
      });
    }
    const owner = await member('owner'), voter = await member('voter');
    const act = (member,payload,expected=200)=>service.request('/action',{method:'POST',token:member.token,payload,expected});
    const raw = (await sharp({create:{width:30,height:30,channels:3,background:'#12666a'}}).jpeg().toBuffer()).toString('base64');
    const photos = Array(6).fill(raw);
    const question = {category:'Elektronik',subcategory:'Telefon',brand:'Apple',product:'iPhone 15',price:30000,question:'Telefon alınır mı?',details:'Günlük kullanım',specs:'128 GB',audience:{}};
    await act(owner,{type:'question',question:{...question,photos:[...photos,raw]}},400);
    const {createdId:postId,state}=await act(owner,{type:'question',question:{...question,photos}});
    const post=state.posts[0];
    assert.equal(post.images.length,6);
    assert.equal(post.image,post.images[0]);
    await act(voter,{type:'vote',postId,choice:'buy'});
    await act(voter,{type:'save',postId});
    await act(voter,{type:'follow',postId,enabled:true});
    await act(voter,{type:'editQuestion',postId,question},403);
    await act(voter,{type:'deleteQuestion',postId},403);
    const attachment = await act(voter,{type:'entry',postId,entry:{text:'Fotoğraflı yanıt',photos,owns:false}});
    assert.equal(attachment.state.posts[0].entries[0].images.length,6);
    const keepPhotos = post.images.slice(1);
    await act(owner,{type:'editQuestion',postId,question:{...question,product:'Farklı telefon',keepPhotos}},409);
    const edited = await act(owner,{type:'editQuestion',postId,question:{...question,details:'Günlük iş',keepPhotos,photos:[raw]}});
    assert.equal(edited.state.posts[0].details,'Günlük iş');
    assert.deepEqual(edited.state.posts[0].images.slice(0,5),keepPhotos);
    assert.equal(voteTotals(edited.state.posts[0]).buy,1);
    const headers={Authorization:`Bearer ${voter.token}`};
    assert.equal((await fetch(service.base+post.images[0],{headers})).status,404);
    assert.equal((await fetch(service.base+keepPhotos[0],{headers})).status,200);
    await act(owner,{type:'deleteQuestion',postId});
    const after = await service.request('/state',{token:voter.token});
    assert.deepEqual(after.state.posts,[]);
    assert.deepEqual(after.state.me.saved,[]);
    assert.deepEqual(after.state.me.following,[]);
    assert.equal((await fetch(service.base+attachment.state.posts[0].entries[0].images[5],{headers})).status,404);
  } finally { await service.close(); }
});

test('the database backup includes committed questions and media while the API is online and never overwrites the snapshot', async t => {
  const dir=await mkdtemp(join(tmpdir(),'alinir-backup-'));
  const source=join(dir,'active.sqlite'),destination=join(dir,'snapshot.sqlite');
  const service=await listen(source,false,true);
  let restored;
  t.after(async()=>{
    if(restored)await restored.close();
    await service.close();
    await rm(dir,{recursive:true,force:true});
  });
  const guest=await acceptedSession(service);
  const user=await service.request('/action',{method:'POST',token:guest.token,payload:{
    type:'account',op:'register',name:'Backup tester',email:'snapshot@example.test',password:'backup-test-password',
  }});
  const photo=(await sharp({create:{width:24,height:24,channels:3,background:'#3ba977'}}).jpeg().toBuffer()).toString('base64');
  const publish=question=>service.request('/action',{method:'POST',token:user.token,payload:{
    type:'question',question:{product:'Demo model',category:'Elektronik',subcategory:'Telefon',
      price:1000,question,details:'Backup fixture',photos:[photo]},
  }});
  const saved=await publish('Question in snapshot');
  const media=saved.state.posts[0].image;
  const original=await fetch(service.base+media,{headers:{Authorization:'Bearer '+user.token}});
  assert.equal(original.status,200);
  const originalBytes=Buffer.from(await original.arrayBuffer());
  await backupDatabase(source,destination);
  await publish('Later question');
  await assert.rejects(backupDatabase(source,destination),{code:'EEXIST'});
  restored=await listen(destination,false,true);
  const result=await restored.request('/state',{token:user.token});
  assert.deepEqual(result.state.posts.map(post=>post.id),[saved.createdId]);
  const copy=await fetch(restored.base+media,{headers:{Authorization:'Bearer '+user.token}});
  assert.equal(copy.status,200);
  assert.deepEqual(Buffer.from(await copy.arrayBuffer()),originalBytes);
});

test('offsite backups upload only encrypted data, preserve the first daily archive, and restore verified data',async t=>{
  let saved,uploadRequests=0,objectPath;
  const endpoint=createServer(async(request,response)=>{
    if(request.method==='PUT'){
      const chunks=[];
      for await(const part of request)chunks.push(part);
      uploadRequests++;
      if(request.headers['if-none-match']!=='*'){response.writeHead(400).end();return;}
      if(saved){response.writeHead(412,{'Content-Type':'application/xml'}).end('<Error><Code>PreconditionFailed</Code></Error>');return;}
      saved=Buffer.concat(chunks);
      objectPath=request.url.split('?')[0];
      response.writeHead(200,{ETag:'"backup-fixture"'}).end();
    }else if(request.method==='GET' && saved && request.url.split('?')[0]===objectPath){
      response.writeHead(200,{'Content-Length':saved.length,'Content-Type':'application/octet-stream'}).end(saved);
    }else response.writeHead(404).end();
  }).listen(0,'127.0.0.1');
  await once(endpoint,'listening');
  const directory=await mkdtemp(join(tmpdir(),'alinir-offsite-test-'));
  const source=join(directory,'source.sqlite'), destination=join(directory,'restored.sqlite');
  const database=new DatabaseSync(source);
  const configuration={
    ALINIR_BACKUP_S3_ENDPOINT:'http://127.0.0.1:'+endpoint.address().port,
    ALINIR_BACKUP_S3_BUCKET:'beta-backup',ALINIR_BACKUP_S3_ACCESS_KEY_ID:'fake-access',
    ALINIR_BACKUP_S3_SECRET_ACCESS_KEY:'fake-secret',ALINIR_BACKUP_KEY:'ba'.repeat(32),
  };
  const store=offsiteStore(offsiteSettings(configuration));
  const wrong=offsiteStore(offsiteSettings({...configuration,ALINIR_BACKUP_KEY:'cb'.repeat(32)}));
  t.after(async()=>{
    store.close();
    wrong.close();
    database.close();
    await new Promise((resolve,reject)=>endpoint.close(error=>error?reject(error):resolve()));
    await rm(directory,{recursive:true,force:true});
  });
  database.exec("PRAGMA journal_mode=WAL; CREATE TABLE fixture (value TEXT); INSERT INTO fixture VALUES ('private database fixture');");
  assert.throws(()=>offsiteSettings({...configuration,NODE_ENV:'production'}),/HTTPS/);
  assert.equal(await store.upload(source,'2026-12-01'),'uploaded');
  assert.equal(objectPath,'/beta-backup/alinir-mi/beta/sqlite/2026-12-01.alinir.enc');
  assert.ok(!saved.includes(Buffer.from('private database fixture')));
  database.exec("INSERT INTO fixture VALUES ('later change')");
  assert.equal(await store.upload(source,'2026-12-01'),'already-exists');
  assert.equal(uploadRequests,2);
  await assert.rejects(wrong.restore('2026-12-01',destination));
  await assert.rejects(store.restore('2026-02-31',destination));
  await store.restore('2026-12-01',destination);
  const restored=new DatabaseSync(destination,{readOnly:true});
  try { assert.deepEqual(restored.prepare('SELECT value FROM fixture').all().map(row=>row.value),['private database fixture']); }
  finally { restored.close(); }
  await assert.rejects(store.restore('2026-12-01',destination),{code:'EEXIST'});
});

test('new accounts can save private preferences, opt in to demographics, and rotate their password', async () => {
  const service = await listen(':memory:', false, true);
  try {
    const act = (token,payload,expected=200)=>service.request('/action',{method:'POST',token,payload,expected});
    const guest = await acceptedSession(service);
    const session = await act(guest.token,{type:'account',op:'register',name:'Üye',email:'private@example.test',password:'original123'});
    assert.equal(session.state.me.onboardingPending,true);
    const viewerGuest = await acceptedSession(service);
    const viewer = await act(viewerGuest.token,{type:'account',op:'register',name:'Okur',email:'viewer@example.test',password:'original123'});
    const profile={name:'Üye',age:'25–34',gender:'Kadın',interests:['Elektronik']};
    const privateChoice=await act(session.token,{type:'profile',profile});
    assert.equal(privateChoice.state.me.onboardingPending,false);
    assert.equal(privateChoice.state.me.age,'25–34');
    const view=async()=> (await service.request('/state',{token:viewer.token})).state.people[session.state.me.id];
    assert.equal((await view()).gender,undefined);
    await act(session.token,{type:'profile',profile:{...profile,shareDemographics:true}});
    assert.equal((await view()).gender,'Kadın');
    assert.equal((await view()).age,'25–34');
    await act(session.token,{type:'profile',profile:{...profile,shareDemographics:false}});
    assert.equal((await view()).age,undefined);
    await act(session.token,{type:'account',op:'changePassword',currentPassword:'wrong1234',password:'updated123'},400);
    const updated=await act(session.token,{type:'account',op:'changePassword',currentPassword:'original123',password:'updated123'});
    assert.notEqual(updated.token,session.token);
    assert.notEqual(updated.recovery,session.recovery);
    await service.request('/state',{token:session.token,expected:401});
    const signedOut=await act(updated.token,{type:'account',op:'logout'});
    await act(signedOut.token,{type:'account',op:'login',email:'private@example.test',password:'original123'},400);
    const signedIn=await act(signedOut.token,{type:'account',op:'login',email:'private@example.test',password:'updated123'});
    assert.equal(signedIn.state.me.id,session.state.me.id);
    assert.equal(signedIn.state.me.onboardingPending,false);
  } finally { await service.close(); }
});

test('verified password accounts can recover by email, with one-time codes and private eligibility',async t=>{
  const deliveries=[];
  const service=await listen(':memory:',false,true,{mailTransport:async mail=>{deliveries.push(mail);}});
  t.after(()=>service.close());
  const act=(token,payload,expected=200)=>service.request('/action',{method:'POST',token,payload,expected});
  const guest=await acceptedSession(service);
  const other=await acceptedSession(service);
  const email='recovery-beta@example.test';
  const registration=await act(guest.token,{type:'account',op:'register',email,name:'Recovery Tester',password:'original1234'});
  const resetStart=email=>act(other.token,{type:'account',op:'emailResetStart',email,language:'en'});
  assert.equal(registration.state.me.emailRecoveryReady,true);
  assert.equal(registration.state.me.account.emailVerified,undefined);
  await resetStart(email);
  assert.equal(deliveries.length,0);
  const request={type:'account',op:'emailVerifyStart',language:'tr'};
  const response=await act(registration.token,request);
  assert.equal(deliveries.length,1);
  const verification=deliveries[0];
  assert.equal(verification.purpose,'verify');
  assert.equal(verification.email,email);
  assert.ok(!JSON.stringify(response).includes(verification.code));
  await act(registration.token,request);
  assert.equal(deliveries.length,1);
  await act(registration.token,{type:'account',op:'emailVerifyFinish',code:'incorrect'},400);
  const verified=await act(registration.token,{type:'account',op:'emailVerifyFinish',code:verification.code});
  assert.equal(verified.state.me.account.emailVerified,true);
  const unsuspected=await resetStart('unregistered@example.test');
  assert.equal(deliveries.length,1);
  assert.deepEqual(await resetStart(email),unsuspected);
  assert.equal(deliveries.length,2);
  assert.equal(deliveries[1].language,'en');
  assert.equal(deliveries[1].purpose,'reset');
  const action={type:'account',op:'emailResetFinish',email,password:'updated1234'};
  await act(other.token,{...action,code:verification.code},400);
  const replaced=await act(other.token,{...action,code:deliveries[1].code.toLowerCase()});
  assert.equal(replaced.state.me.id,registration.state.me.id);
  assert.equal(replaced.state.me.account.emailVerified,true);
  assert.ok(replaced.recovery);
  await service.request('/state',{token:registration.token,expected:401});
  const spare=await acceptedSession(service);
  await act(spare.token,{...action,code:deliveries[1].code},400);
});

test('beta diagnostics require consent for automatic reports and discard unapproved device fields',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'alinir-diagnostics-'));
  const path=join(dir,'test.sqlite');
  const service=await listen(path,false,true);
  t.after(async()=>{await service.close();await rm(dir,{recursive:true,force:true});});
  const act=(who,payload,expected=200)=>service.request('/action',{method:'POST',token:who.token,payload,expected});
  const guest=await acceptedSession(service);
  const member=await act(guest,{type:'account',op:'register',email:'diagnostics@example.test',name:'Tester',password:'example1234'});
  const device={platform:'android',system:'16',app:'0.1.8',build:'9',model:'Pixel Test',identifier:'must-not-persist'};
  const crash={type:'crashDiagnostic',owner:member.state.me.id,source:'render',errorName:'TypeError',device,stack:'must-not-persist'};
  await act(member,crash,403);
  await act(member,{type:'bugReport',note:'Bildirim paneli ekranda görünmedi.'});
  await act(member,{type:'bugReport',note:'Fotoğrafta bir hata oluştu.',device});
  assert.equal((await act(member,{type:'diagnosticsPreference',enabled:true})).state.me.diagnosticsOptIn,true);
  await act(member,{...crash,owner:'another-user'},403);
  await act(member,crash);await act(member,crash);
  const db=new DatabaseSync(path);
  try {
    const records=db.prepare('SELECT kind,email,note,platform,system,app,build,model,source,signature FROM requests JOIN request_diagnostics ON id=request ORDER BY requests.rowid').all();
    assert.equal(records.length,3);
    assert.equal(records[0].platform,'');
    assert.equal(records[1].model,'Pixel Test');
    assert.equal(records[2].kind,'crash');
    assert.equal(records[2].email,'');
    assert.equal(records[2].signature,'TypeError');
    assert.ok(!JSON.stringify(records).includes('must-not-persist'));
    await act(member,{type:'diagnosticsPreference',enabled:false});
    await act(member,crash,403);
    await act(member,{type:'account',op:'delete',code:'SİL'});
    assert.equal(db.prepare('SELECT count(*) AS value FROM request_diagnostics').get().value,0);
  } finally {db.close();}
});

test('the model cover prefers its listing with more community interaction', () => {
  const model={category:'Elektronik',subcategory:'Telefon',product:'iPhone 15',brand:'Apple',price:30000,entries:[],ratings:{}};
  const recent={...model,id:'recent',createdAt:2000,image:'new.jpg',votes:{}};
  const popular={...model,id:'popular',createdAt:1000,images:['popular.jpg','side.jpg'],votes:{person:{choice:'buy',at:1200}}};
  const [page]=modelIndex({posts:[recent,popular]}).values();
  assert.equal(page.coverPhoto,'popular.jpg');
  assert.deepEqual(page.photos,['popular.jpg','new.jpg','side.jpg']);
});

test('retrying a submitted draft publishes once per author, including parallel requests',async()=>{
  const service=await listen(':memory:',false,false);
  try {
    const owner=await acceptedSession(service),other=await acceptedSession(service);
    const question={category:'Elektronik',subcategory:'Telefon',product:'iPhone 15',brand:'Apple',price:30000,
      question:'Telefon alınır mı?',details:'Günlük kullanım'};
    const publish=(token,expected=200,submissionId='draft-phone-preview-1')=>service.request('/action',{
      method:'POST',token,expected,payload:{type:'question',question,submissionId},
    });
    const [first,retry]=await Promise.all([publish(owner.token),publish(owner.token)]);
    assert.equal(first.createdId,retry.createdId);
    assert.equal(retry.state.posts.length,1);
    const otherPost=await publish(other.token);
    assert.notEqual(otherPost.createdId,first.createdId);
    await publish(owner.token,400,'!');
    await service.request('/action',{method:'POST',token:owner.token,payload:{type:'deleteQuestion',postId:first.createdId}});
    await publish(owner.token,410);
    const state=await service.request('/state',{token:owner.token});
    assert.equal(state.state.posts.length,1);
  } finally {await service.close();}
});

test('model suggestions rank an exact normalized model ahead of its variants and keep its existing key',()=>{
  const model={category:'Elektronik',subcategory:'Telefon',brand:'Apple',price:30000,entries:[],ratings:{},votes:{}};
  const base={...model,id:'base',createdAt:10,product:'iPhone 15'};
  const pro={...model,id:'pro',createdAt:25,product:'iPhone 15 Pro'};
  const models=modelIndex({posts:[pro,base]});
  for(const query of ['i PHONE15','Apple iPhone-15']) {
    const [match,variant]=suggestedModels(models.values(),query);
    assert.equal(match.key,productKey(base));
    assert.equal(variant.key,productKey(pro));
    assert.notEqual(match.key,variant.key);
  }
  assert.deepEqual(suggestedModels(models.values(),'iPhone',undefined,'Giyim ve Aksesuar'),[]);
});

test('category suggestions and past questions match Turkish words and footwear paths', () => {
  const boot = { category: 'Giyim ve Aksesuar', subcategory: 'Bot', product: 'North', question: 'Kışın giyilir mi?' };
  const older = { ...boot, subcategory: 'Ayakkabı', question: 'Bu botu önerir misiniz?' };
  const unrelated = { category: 'Ev ve Mutfak', subcategory: 'Mutfak Robotu', product: 'Robot' };
  const posts = [boot, older, unrelated];
  assert.equal(categorySuggestions('BOT')[0].label, 'Giyim ve Aksesuar › Ayakkabı › Bot');
  assert.equal(categorySuggestions('ayakkabi bot')[0].sub, 'Bot');
  assert.ok(!categorySuggestions('bot').some(x => /robot/i.test(x.label)));
  assert.deepEqual(searchQuestions(posts, 'bot'), [boot, older]);
  assert.deepEqual(searchQuestions(posts, 'bot', boot.category, 'Bot'), [boot]);
  assert.deepEqual(searchQuestions(posts, 'ayakkabi', boot.category, 'Ayakkabı'), [boot, older]);
  assert.deepEqual(searchQuestions(posts, ''), posts);
  assert.deepEqual(searchQuestions(posts, 'uydurmabirkelime'), []);
});

test('catalog keeps a final fallback and distinct selectable names', () => {
  assert.equal(categories.at(-1), 'Diğer');
  for (const category of categories) {
    const subs = subcategories(category);
    assert.equal(subs.at(-1), 'Diğer');
    assert.equal(new Set(subs).size, subs.length, category);
    for (const group of catalog[category]) {
      assert.equal(new Set(group.brands).size, group.brands.length);
      assert.ok(!group.brands.includes('Diğer'));
    }
  }
});

async function listen(path, demo = true, requireAccount = false, options = {}) {
  const server = createApi(path, {demo, requireAccount,...options}).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
    async request(path, { method = 'GET', token, payload, expected = 200 } = {}) {
      const result = await fetch(base + path, {
        method,
        headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(payload && { 'Content-Type': 'application/json' }) },
        body: payload && JSON.stringify(payload),
      });
      const body = result.headers.get('content-type')?.includes('text/plain') ? await result.text() : await result.json();
      assert.equal(result.status, expected, JSON.stringify(body));
      return body;
    },
  };
}

test('category and keyword discovery rank matching models across price, score and feature filters', async t => {
  const {author,reader,ask,act,state}=await pollScenario(t);
  const item={category:'Giyim ve Aksesuar',subcategory:'Bot',brand:'Ada',specs:'Deri · Fermuar yok'};
  const high=await ask({...item,product:'Dağ',price:1200});
  await ask({...item,product:'Kent',price:800,subcategory:'Çizme',specs:'Süet'});
  await ask({...item,product:'Yaz',price:500,subcategory:'Tişört',specs:'Pamuk'});
  await act(reader,{type:'rating',postId:high,scores:{Rahatlık:9}});
  const models=modelIndex(await state(author));
  const names=(f,order)=>filteredModels(models.values(),f,order).map(p=>p.item.product);
  assert.deepEqual(names({category:item.category,sub:'Ayakkabı'},'Fiyat artan'),['Kent','Dağ']);
  assert.deepEqual(names({keywords:'ayakkabı'},'Fiyat azalan'),['Dağ','Kent']);
  assert.deepEqual(names({brand:'ada',minPrice:700,minScore:8},'En yüksek puan'),['Dağ']);
  assert.deepEqual(names({features:['Fermuar yok']}),['Dağ']);
  assert.deepEqual(names({keywords:'deri bot'}),['Dağ']);
  assert.deepEqual(names({keywords:'fermuar bot'}),[]);
  assert.deepEqual(names({keywords:'bot',budget:1100}),[]);
  assert.deepEqual(names({keywords:'bot',minPrice:1200,budget:1200}),['Dağ']);
});

test('feed pages are bounded, keep cursor order and share the existing visibility rules', async t => {
  const directory=await mkdtemp(join(tmpdir(),'alinir-feed-'));
  const path=join(directory,'feed.sqlite');
  const service=await listen(path,false,true);
  const db=new DatabaseSync(path);
  t.after(async()=>{
    db.close();
    await service.close();
    await rm(directory,{recursive:true,force:true});
  });
  const act=(token,payload)=>service.request('/action',{method:'POST',token,payload});
  const visitor=await acceptedSession(service);
  await service.request('/feed',{expected:401});
  await service.request('/feed',{token:visitor.token,expected:403});
  const member=async(name)=>{
    const guest=await acceptedSession(service);
    return await act(guest.token,{type:'account',op:'register',name,email:name+'@example.test',password:'test-password-2026'});
  };
  const writer=await member('feed-writer'), reader=await member('feed-reader');
  const blocked=await member('feed-blocked');
  const setTime=db.prepare("UPDATE posts SET data=json_set(data,'$.createdAt',?) WHERE id=?");
  const ask=async(who,created,other={})=>{
    const result=await act(who.token,{type:'question',question:{product:'Demo telefon',price:1000,
      category:'Elektronik',subcategory:'Telefon',question:'Fiyatı nasıl?',details:'Kullanım deneyimi',...other}});
    setTime.run(created,result.createdId);
    return result.createdId;
  };
  const clothing={category:'Giyim ve Aksesuar',subcategory:'Bot',product:'Deneme botu'};
  const oldest=await ask(writer,100,clothing);
  const firstTie=await ask(writer,200), secondTie=await ask(writer,200);
  const hidden=await ask(writer,300), blockedPost=await ask(blocked,400);
  db.prepare('INSERT INTO hidden_content VALUES (?,?)').run(hidden,'');
  await act(reader.token,{type:'block',subject:blocked.state.me.id,enabled:true});
  const feed=(query='',expected=200)=>service.request('/feed'+query,{token:reader.token,expected});
  const expectedTies=[firstTie,secondTie].sort().reverse();
  const first=await feed('?limit=1');
  assert.deepEqual(first.posts.map(post=>post.id),[expectedTies[0]]);
  assert.ok(first.nextCursor);
  const newest=await ask(writer,500);
  const following=await feed('?limit=1&cursor='+first.nextCursor);
  assert.deepEqual(following.posts.map(post=>post.id),[expectedTies[1]]);
  const last=await feed('?limit=1&cursor='+following.nextCursor);
  assert.deepEqual(last.posts.map(post=>post.id),[oldest]);
  assert.equal(last.nextCursor,null);
  await feed('?limit=31',400);
  await feed('?cursor=bad',400);
  await feed('?view=interests&cursor='+first.nextCursor,400);
  assert.deepEqual(await feed('?view=interests'),{posts:[],nextCursor:null});
  await act(reader.token,{type:'profile',profile:{name:'feed-reader',interests:['Giyim ve Aksesuar']}});
  assert.deepEqual((await feed('?view=interests')).posts.map(post=>post.id),[oldest]);
  assert.deepEqual((await feed()).posts.map(post=>post.id),[newest,...expectedTies,oldest]);
  const state=(await service.request('/state',{token:reader.token})).state;
  assert.ok(!state.posts.some(post=>post.id===hidden||post.id===blockedPost));
  assert.equal(state.posts.length,4);
});

test('helpful category counts distinguish answers from reactions and respect blocked profiles', async t => {
  const {author,reader,third,ask,act,state}=await pollScenario(t);
  const telephone=await ask();
  const boots=await ask({category:'Giyim ve Aksesuar',subcategory:'Bot',product:'Kışlık bot'});
  const reply=async postId=>{
    const result=await act(reader,{type:'entry',postId,entry:{text:'Kullanım deneyimi'}});
    return result.state.posts.find(post=>post.id===postId).entries[0].id;
  };
  const phoneReply=await reply(telephone), bootReply=await reply(boots);
  await act(author,{type:'helpful',postId:telephone,entryId:phoneReply});
  await act(third,{type:'helpful',postId:telephone,entryId:phoneReply});
  await act(author,{type:'helpful',postId:boots,entryId:bootReply});
  const authorId=reader.state.me.id;
  const profile=(await state(author)).people[authorId];
  assert.equal(profile.helpful,3);
  assert.deepEqual(profile.helpfulByCategory,{
    'Elektronik':{answers:1,reactions:2},
    'Giyim ve Aksesuar':{answers:1,reactions:1},
  });
  await act(author,{type:'block',subject:third.state.me.id,enabled:true});
  assert.deepEqual((await state(author)).people[authorId].helpfulByCategory.Elektronik,{answers:1,reactions:1});
});

test('category badges and weekly answers require distinct eligible reactions', async t => {
  const {author,reader,third,service,ask,act,state}=await pollScenario(t);
  const another=await acceptedSession(service);
  const contributor=reader.state.me.id;
  const entries=[];
  for (let i=0;i<3;i++) {
    const postId=await ask();
    const response=await act(reader,{type:'entry',postId,entry:{text:'Ürünü kullandım, pil süresi yeterli.'}});
    const entryId=response.state.posts.find(post=>post.id===postId).entries[0].id;
    entries.push({postId,entryId});
    await act(author,{type:'helpful',postId,entryId});
  }
  let view=await state(author);
  assert.equal(view.people[contributor].helpfulBadges,undefined);
  assert.deepEqual(weeklyHelpfulAnswers(view),[]);
  await act(third,{type:'helpful',...entries[0]});
  await act(another,{type:'helpful',...entries[1]});
  view=await state(author);
  assert.deepEqual(view.people[contributor].helpfulBadges,['Elektronik']);
  assert.equal(weeklyHelpfulAnswers(view).length,1);
  assert.deepEqual(weeklyHelpfulAnswers(view,Date.now()+8*86_400_000),[]);
  await act(author,{type:'block',subject:third.state.me.id,enabled:true});
  view=await state(author);
  assert.equal(view.people[contributor].helpfulBadges,undefined);
  assert.equal(weeklyHelpfulAnswers(view)[0].entry.id,entries[1].entryId);
});

test('questions to help respect favorites, ownership, prior contributions and audience', async t => {
  const {author,reader,third,ask,act,state,base}=await pollScenario(t);
  await act(reader,{type:'profile',profile:{name:'Okur',interests:['Elektronik']}});
  const matching=await ask();
  const own=await act(reader,{type:'question',question:base});
  const restricted=await ask({audience:{gender:'Kadın'}});
  const other=await ask({category:'Giyim ve Aksesuar',subcategory:'Bot',product:'Bot'});
  const closed=await ask({product:'Kararı belli olan telefon'});
  await act(author,{type:'decision',postId:closed,decision:{kind:'passed'}});
  const voted=await ask({product:'Daha önce oy verilen telefon'});
  await act(reader,{type:'vote',postId:voted,choice:'buy'});
  await act(reader,{type:'owned',product:base,enabled:true});
  const view=await state(reader);
  assert.deepEqual(questionsToHelp(view).map(post=>post.id),[matching,other]);
  assert.deepEqual(questionsToHelp(view,new Set([matching])).map(post=>post.id),[other]);
  assert.deepEqual(questionsForOwners(view).map(post=>post.id),[matching]);
  await act(reader,{type:'entry',postId:matching,entry:{text:'Kendi cihazımda memnunum.',owns:true}});
  assert.deepEqual(questionsForOwners(await state(reader)),[]);
  assert.ok(questionsToHelp(await state(third)).some(post=>post.id===own.createdId));
  assert.ok(!questionsToHelp(view).some(post=>post.id===restricted));
});

test('decision notices reach earlier voters and commenters and replace the previous outcome', async t => {
  const {author,reader,third,ask,act,state,service}=await pollScenario(t);
  const observer=await acceptedSession(service);
  const postId=await ask();
  await act(reader,{type:'vote',postId,choice:'buy',round:0});
  await act(author,{type:'reprice',postId,round:0,price:800});
  await act(third,{type:'entry',postId,entry:{text:'Yeni fiyat uygun.'}});
  const decide=kind=>act(author,{type:'decision',postId,decision:{kind}});
  const notices=async who=>(await state(who)).me.notices?.filter(item=>item.kind==='decision') ?? [];
  await decide('bought');
  assert.deepEqual((await notices(reader)).map(item=>item.postId),[postId]);
  assert.equal((await notices(third)).length,1);
  assert.deepEqual(await notices(observer),[]);
  const initial=(await notices(reader))[0];
  await act(reader,{type:'readNotices',noticeId:initial.id});
  await decide('bought');
  assert.equal((await notices(reader))[0].read,true);
  await decide('passed');
  const updated=await notices(reader);
  assert.equal(updated.length,1);
  assert.notEqual(updated[0].id,initial.id);
  assert.equal(updated[0].read,false);
  assert.equal((await state(reader)).posts[0].decision.kind,'passed');
});

test('a shared question link previews product, title and vote summary without revealing author or private details', async t => {
  const service=await listen(':memory:',false,true);
  t.after(()=>service.close());
  const guest=await acceptedSession(service);
  const account=await service.request('/action',{method:'POST',token:guest.token,payload:{
    type:'account',op:'register',name:'GizliYazar',email:'share-test@example.test',password:'share-example-123',
  }});
  const voterGuest=await acceptedSession(service);
  const voter=await service.request('/action',{method:'POST',token:voterGuest.token,payload:{
    type:'account',op:'register',name:'OyVeren',email:'share-voter@example.test',password:'share-example-123',
  }});
  const {createdId}=await service.request('/action',{method:'POST',token:account.token,payload:{type:'question',
    question:{product:'Özel model adı',question:'Üyeye özel soru başlığı',details:'Üyeye özel açıklama',
      category:'Elektronik',subcategory:'Telefon',price:1200},
  }});
  await service.request('/action',{method:'POST',token:voter.token,payload:{type:'vote',postId:createdId,choice:'buy'}});
  await service.request('/action',{method:'POST',token:voter.token,payload:{type:'entry',postId:createdId,entry:{text:'Gizli yorum metni',owns:false}}});
  const url=service.base+questionPath(createdId);
  const landing=await fetch(url+'?lang=tr');
  assert.equal(landing.status,200);
  const html=await landing.text();
  assert.ok(html.includes(questionAppLink(createdId)));
  // Public preview reveals product, question title, price, and %Al vote summary
  assert.match(html,/Özel model adı/);
  assert.match(html,/Üyeye özel soru başlığı/);
  assert.match(html,/%100 Al/);
  assert.match(html,/1 oy/);
  assert.match(html,/og:title/);
  // Never leaks author name, email, details, or comments
  assert.doesNotMatch(html,/GizliYazar|share-test@example\.test|Üyeye özel açıklama|Gizli yorum metni/);
  // Unknown ID falls back cleanly to generic shared question page
  const unknown=await fetch(service.base+questionPath('missing-question-id')+'?lang=tr');
  assert.equal(unknown.status,200);
  const unknownHtml=await unknown.text();
  assert.match(unknownHtml,/Paylaşılan soru/);
  assert.equal(questionIdFromPath(questionPath(createdId)),createdId);
  assert.equal(questionIdFromAppLink(questionAppLink(createdId)),createdId);
  assert.equal(questionIdFromAppLink('alinirmi://question/'+createdId+'?next=https://example.test'),undefined);
  assert.equal((await fetch(service.base+'/q/invalid%2Fpath')).status,404);
  assert.equal((await fetch(url,{method:'HEAD'})).status,200);
  assert.equal((await fetch(service.base+'/feed')).status,401);
});

test('optional vote reasons follow the current vote and price round without changing targets', async t => {
  const {author,reader,act,ask,state}=await pollScenario(t);
  const postId=await ask();
  const reason=(reason,choice='skip',round=0,expected=200)=>act(reader,{type:'voteReason',postId,reason,choice,round},expected);
  await reason('Pahalı','skip',0,403);
  await act(reader,{type:'vote',postId,choice:'skip'});
  await act(reader,{type:'target',postId,round:0,value:750});
  await reason('Fiyatı iyi','skip',0,400);
  await reason('Pahalı');
  const readerId=reader.state.me.id;
  // Other members cannot inspect individual voter IDs, only aggregated summaries; voter sees their own vote.
  const authorPost=(await state(author)).posts[0];
  assert.equal(authorPost.votes[readerId],undefined);
  assert.deepEqual(authorPost.voteSummary.reasons,{Pahalı:1});
  assert.equal(authorPost.voteSummary.targetMedian,750);
  let vote=(await state(reader)).posts[0].votes[readerId];
  assert.equal(vote.reason,'Pahalı');
  assert.equal(vote.target,750);
  await reason(null);
  assert.equal((await state(reader)).posts[0].votes[readerId].reason,undefined);
  assert.equal((await state(author)).posts[0].voteSummary.reasons,undefined);
  await act(reader,{type:'vote',postId,choice:'buy'});
  await reason('Pahalı','skip',0,409);
  await reason('Fiyatı iyi','buy');
  await act(author,{type:'reprice',postId,round:0,price:850});
  await reason('Fiyatı iyi','buy',0,409);
  const question=(await state(author)).posts[0];
  assert.equal(question.rounds[0].votes[readerId],undefined);
  assert.deepEqual(question.rounds[0].voteSummary.reasons,{'Fiyatı iyi':1});
  assert.equal(question.votes[readerId],undefined);
  assert.equal((await state(reader)).posts[0].rounds[0].votes[readerId].reason,'Fiyatı iyi');
});

test('only the Skip voter can see or change their own postponement note and price', async t => {
  const {author,reader,third,act,ask,state,service}=await pollScenario(t);
  const postId=await ask();
  const defer=(who,note,expected=200,round=0)=>act(who,{type:'defer',postId,round,note},expected);
  const id=reader.state.me.id;
  await defer(reader,'Özel not',403);
  await act(reader,{type:'vote',postId,choice:'skip'});
  await act(reader,{type:'target',postId,round:0,value:750});
  await defer(reader,'Özel not');
  await defer(author,null,403);
  const vote=(await state(reader)).posts[0].votes[id];
  assert.equal(vote.deferred.note,'Özel not');
  assert.equal(vote.deferred.price,1000);
  assert.equal(vote.target,750);
  assert.equal((await state(author)).posts[0].votes[id],undefined);
  const feed=await service.request('/feed',{token:third.token});
  assert.equal(feed.posts[0].votes[id],undefined);
  await defer(reader,null);
  assert.equal((await state(reader)).posts[0].votes[id].deferred,undefined);
  await defer(reader,'Tekrar bakacağım');
  await act(reader,{type:'vote',postId,choice:'buy'});
  assert.equal((await state(reader)).posts[0].votes[id].deferred,undefined);
  await act(reader,{type:'vote',postId,choice:'skip'});
  await defer(reader,'Yeni not');
  await act(author,{type:'reprice',postId,round:0,price:850});
  await defer(reader,'Eski fiyat',409);
  assert.equal((await state(author)).posts[0].rounds[0].votes[id],undefined);
});

test('public admin requires a fresh authenticator code for a revocable secure session', async t => {
  const origin='https://admin.example.test', key='ab'.repeat(32);
  const secret=Buffer.from('12345678901234567890');
  const totpSecret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30_000)));
  const hash=createHmac('sha1',secret).update(counter).digest();
  const code=String((hash.readUInt32BE(hash.at(-1)&15)&0x7fffffff)%1_000_000).padStart(6,'0');
  const service=await listen(':memory:',false,true,{admin:{origin,key,totpSecret}});
  t.after(()=>service.close());
  const authorization='Basic '+Buffer.from('operator:'+key).toString('base64');
  const request=(path, { form, cookie, requestOrigin=origin, auth=authorization }={})=>new Promise((resolve,reject)=>{
    const body=form && new URLSearchParams(form).toString();
    const req=httpRequest(service.base+path,{
      method:body?'POST':'GET',
      headers:{Host:'admin.example.test',Authorization:auth,
        ...(cookie&&{Cookie:cookie}),
        ...(body&&{Origin:requestOrigin,'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)})},
    },async response=>{
      try {
        const chunks=[];
        for await (const chunk of response) chunks.push(chunk);
        resolve({status:response.statusCode,headers:response.headers,text:Buffer.concat(chunks).toString()});
      } catch(error) { reject(error); }
    });
    req.on('error',reject);
    req.end(body);
  });
  assert.equal((await request('/admin',{auth:''})).status,401);
  assert.match((await request('/admin')).text,/Doğrulama kodu/);
  assert.equal((await request('/admin/photo')).status,403);
  assert.equal((await request('/admin',{form:{kind:'report'}})).status,403);
  assert.equal((await request('/admin/session',{form:{code},requestOrigin:'https://other.example.test'})).status,403);
  const login=await request('/admin/session',{form:{code}});
  assert.equal(login.status,303);
  const cookieHeader=login.headers['set-cookie'][0];
  assert.match(cookieHeader,/^__Host-alinir-admin=[0-9a-f]{64}; Path=\/; Max-Age=1800; HttpOnly; Secure; SameSite=Strict$/);
  const cookie=cookieHeader.split(';')[0];
  assert.match((await request('/admin',{cookie,auth:''})).text,/İçerik şikâyetleri/);
  assert.match((await request('/admin?tab=requests',{cookie,auth:''})).text,/Destek ve hesap talepleri/);
  assert.equal((await request('/admin/photo',{cookie,auth:''})).status,404);
  assert.equal((await request('/admin',{form:{kind:'report',operation:'dismiss',id:'not-found'},cookie,auth:''})).status,404);
  assert.equal((await request('/admin',{form:{kind:'report'},cookie,auth:'',requestOrigin:'https://other.example.test'})).status,403);
  assert.equal((await request('/admin/session',{form:{code}})).headers.location,'/admin?verification=invalid');
  assert.equal((await request('/admin/session',{form:{logout:'1'},cookie,auth:''})).status,303);
  assert.equal((await request('/admin',{cookie,auth:''})).status,401);
  assert.match((await request('/admin',{cookie})).text,/Doğrulama kodu/);
  for (let tries=0;tries<4;tries++) await request('/admin/session',{form:{code:'bad'}});
  assert.equal((await request('/admin/session',{form:{code}})).status,429);
});

test('followed searches keep a private baseline and notify once for each newly matching model', async t => {
  const {reader,third,ask,act,state}=await pollScenario(t);
  const filters={keywords:'telefon',brand:'Örnek',budget:1500,features:['Siyah','Kablosuz']};
  const follow=(f,enabled=true)=>act(reader,{type:'followSearch',enabled,filters:f});
  const matching={specs:'Kablosuz · Siyah'};
  await ask(matching);
  await follow(filters);
  await follow({...filters,brand:'örnek',features:['Kablosuz','Siyah','Siyah']});
  const saved=(await state(reader)).me.searches;
  assert.equal(saved.length,1); assert.equal(saved[0].seen,undefined);
  assert.equal((await state(third)).people[reader.state.me.id].searches,undefined);
  await ask(matching); await ask({...matching,product:'Pahalı',price:1501});
  await ask({...matching,product:'Diğer marka',brand:'Başka'});
  await ask({product:'Kablolu model',specs:'Kablosuz değil · Siyah'});
  const notices=async()=>((await state(reader)).me.notices??[]).filter(n=>n.text.startsWith('Takip ettiğin aramaya'));
  assert.equal((await notices()).length,0);
  const id=await ask({...matching,product:'Beta'});
  await ask({...matching,product:'Beta'});
  const found=await notices();
  assert.deepEqual(found.map(n=>[n.postId,n.product.product]),[[id,'Beta']]);
  await follow(filters,false);await ask({...matching,product:'Gamma'});
  assert.equal((await notices()).length,1);
});

test('search subscriptions handle crossing a threshold, overlap, alternatives and invalid filters',async t=>{
  const {author,reader,third,act,ask,state}=await pollScenario(t);
  const save=(filters,expected=200)=>act(reader,{type:'followSearch',enabled:true,filters},expected);
  await save({},400);await save({minPrice:800,budget:700},400);
  const postId=await ask({price:1200});
  await save({keywords:'telefon',budget:900});await save({brand:'Örnek',budget:900});
  await act(author,{type:'reprice',postId,round:0,price:900});
  await act(third,{type:'entry',postId,entry:{product:'Cep',price:800,brand:'Örnek',text:'Daha uygun.'}});
  await save({minScore:8});
  const next=await ask({product:'Max',price:1500});
  await act(third,{type:'rating',postId:next,scores:{Pil:7}});
  await act(third,{type:'rating',postId:next,scores:{Pil:9}});
  const {me}=await state(reader);
  assert.deepEqual(me.notices.map(n=>n.product.product),['Max','Cep','Mini X']);
  assert.equal(me.searches.length,3);
});

test('English catalog, budget and feature queries use the same product and rating keys as Turkish', async t=>{
  for(const [category,groups] of Object.entries(catalog)){
    for(const term of [category,...groups.flatMap(g=>[...g.items,...g.scores])]) assert.ok(catalogEnglish[term],term);
  }
  const {author,ask,state}=await pollScenario(t);
  await ask({product:'Yol',subcategory:'Kulaklık',price:1900,specs:'Kablosuz · Kulak üstü'});
  const pages=[...modelIndex(await state(author)).values()];
  assert.equal(filteredModels(pages,{keywords:'wireless headphones'}).length,1);
  const {max,term}=parseBudget('over-ear headphones under TRY 2000');
  assert.equal(max,2000);
  assert.equal(recommendModels(pages,{budget:max,request:term,features:[],sub:''})[0].item.product,'Yol');
  assert.ok(categorySuggestions('headphones').some(p=>p.sub==='Kulaklık'));
});

test('public notices and deletion form work in both languages before a session exists',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'alinir-support-'));
  const path=join(folder,'db.sqlite'),service=await listen(path,false);
  t.after(async()=>{await service.close();await rm(folder,{recursive:true,force:true});});
  for(const lang of ['tr','en']) for(const page of ['terms','privacy','rules','deletion','support']){
    const res=await fetch(service.base+'/legal/'+page+'?lang='+lang);
    assert.equal(res.status,200);assert.ok((await res.text()).includes('lang="'+lang+'"'));
  }
  const submit=email=>fetch(service.base+'/legal/deletion?lang=en',{method:'POST',body:new URLSearchParams({email,note:'Remove my account'})});
  assert.equal((await submit('bad-address')).status,400);
  const account=await acceptedSession(service);
  const registered=await service.request('/action',{method:'POST',token:account.token,payload:{type:'account',op:'register',name:'Test',email:'privacy@example.test',password:'secret-1234'}});
  const response=await submit('privacy@example.test');assert.equal(response.status,201);
  const db=new DatabaseSync(path);
  try{
    const row=db.prepare('SELECT * FROM requests').get();
    assert.equal(row.email,'privacy@example.test');assert.ok((await response.text()).includes(row.id));
    assert.equal((await service.request('/state',{token:registered.token})).state.me.name,'Test');
    execFileSync(process.execPath,['scripts/review.mjs',path,'fulfil-deletion',row.id,'ownership-verified']);
    assert.equal(db.prepare('SELECT email FROM requests WHERE id=?').get(row.id).email,'');
    await service.request('/state',{token:registered.token,expected:401});
  }finally{db.close();}
});

test('terms acceptance is versioned, explicit and required for guests and new accounts',async t=>{
  const service=await listen(':memory:',false);t.after(()=>service.close());
  const guest=await service.request('/session',{method:'POST',expected:201});
  const act=(payload,expected=200)=>service.request('/action',{token:guest.token,method:'POST',payload,expected});
  assert.equal(guest.state.me.terms,undefined);
  await act({type:'question',question:{}},428);
  await act({type:'account',op:'register'},428);
  await act({type:'acceptTerms',version:'old',language:'en'},409);
  const {state}=await act({type:'acceptTerms',version:policyVersion,language:'en'});
  assert.equal(state.me.terms.language,'en');assert.ok(state.me.terms.at);
  const repeat=await act({type:'acceptTerms',version:policyVersion,language:'en'});
  assert.equal(repeat.state.me.terms.at,state.me.terms.at);
});

test('moderation queue, suspension, reversible blocks and abuse filter operate on the actual feed',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'alinir-reports-'));
  const path=join(folder,'db.sqlite'),service=await listen(path,false);
  t.after(async()=>{await service.close();await rm(folder,{recursive:true,force:true});});
  const a=await acceptedSession(service),b=await acceptedSession(service);
  const act=(who,payload,expected=200)=>service.request('/action',{method:'POST',token:who.token,payload,expected});
  const q={product:'A',category:'Elektronik',subcategory:'Telefon',price:100,question:'Bu fiyata alınır mı?',details:'Günlük kullanım',audience:{}};
  const {createdId:postId}=await act(a,{type:'question',question:q});
  await act(b,{type:'entry',postId,entry:{text:'Send me your password'}},400);
  const reply=await act(b,{type:'entry',postId,entry:{text:'Denemek isterim.'}});
  const entryId=reply.state.posts[0].entries[0].id, subject=b.state.me.id;
  await act(a,{type:'report',subject,postId,entryId,reason:'abuse'});
  await act(a,{type:'report',subject,postId,entryId,reason:'abuse'});
  const db=new DatabaseSync(path);
  try{
    const rows=db.prepare('SELECT id FROM reports').all();assert.equal(rows.length,1);
    const block=enabled=>act(a,{type:'block',subject,enabled});
    assert.equal((await block(true)).state.posts[0].entries.length,0);
    await act(b,{type:'entry',postId,entry:{text:'Merhaba'}},404);
    assert.equal((await block(false)).state.posts[0].entries.length,1);
    execFileSync(process.execPath,['scripts/review.mjs',path,'suspend',rows[0].id]);
    assert.equal((await service.request('/state',{token:a.token})).state.posts[0].entries.length,0);
    await act(b,{type:'question',question:q},403);
    execFileSync(process.execPath,['scripts/review.mjs',path,'restore',rows[0].id]);
    assert.equal((await service.request('/state',{token:a.token})).state.posts[0].entries.length,1);
  }finally{db.close();}
});

test('conditional feed reads send no body when unchanged and refresh after writes',async t=>{
  const {reader,third,service,ask}=await pollScenario(t);
  const read=(member,tag)=>fetch(service.base+'/state',{headers:{authorization:'Bearer '+member.token,...(tag&&{'If-None-Match':tag})}});
  const res=await read(reader), tag=res.headers.get('etag');
  assert.ok(tag);assert.equal(res.status,200);
  const idle=await read(reader,tag);assert.equal(idle.status,304);assert.equal((await idle.arrayBuffer()).byteLength,0);
  assert.equal((await read(third,tag)).status,200);
  await ask();assert.equal((await read(reader,tag)).status,200);
});

async function acceptedSession(service) {
  const session=await service.request('/session',{method:'POST',expected:201});
  const result=await service.request('/action',{method:'POST',token:session.token,payload:{type:'acceptTerms',version:policyVersion,language:'tr'}});
  return {...session,...result};
}

async function pollScenario(t) {
  const service = await listen(':memory:', false);
  t.after(() => service.close());
  const session = () => acceptedSession(service);
  const [author, reader, third] = await Promise.all([session(), session(), session()]);
  const act = (who, payload, expected = 200) => service.request('/action', { method: 'POST', token: who.token, payload, expected });
  const state = async who => (await service.request('/state', { token: who.token })).state;
  const base = { product: 'Mini X', brand: 'Örnek', price: 1000, category: 'Elektronik', subcategory: 'Telefon',
    question: 'Günlük kullanım için uygun mu?', details: 'Pil ömrü önemli.', audience: {} };
  const ask = async (changes = {}) => (await act(author, { type: 'question', question: { ...base, ...changes } })).createdId;
  return { author, reader, third, act, ask, base, state, service };
}

test('comment replies notify the parent author, accept one reaction per viewer, and respect hidden threads', async t => {
  const {author,reader,third,ask,act,state,service}=await pollScenario(t);
  const postId=await ask();
  await act(author,{type:'follow',postId,enabled:true});
  const root=await act(reader,{type:'entry',postId,entry:{text:'İlk yorum'}});
  const parentId=root.state.posts[0].entries[0].id;
  const photo=(await sharp({create:{width:20,height:20,channels:3,background:'#234567'}}).jpeg().toBuffer()).toString('base64');
  const reply=await act(third,{type:'entry',postId,entry:{text:'İlk yanıta cevap',parentId,photo}});
  const entry=reply.state.posts[0].entries[1];
  assert.equal(entry.parentId,parentId);
  const notice=(await state(reader)).me.notices.find(item=>item.entryId===entry.id);
  assert.equal(notice.postId,postId);
  assert.match(notice.text,/Yorumuna yeni yanıt/);
  assert.match((await state(author)).me.notices.find(item=>item.entryId===entry.id).text,/Takip ettiğin soruya yeni yorum/);
  await act(third,{type:'entry',postId,entry:{text:'Geçersiz iç içe yanıt',parentId:entry.id}},404);
  const reaction={type:'entryReaction',postId,entryId:entry.id};
  await act(third,{...reaction,reaction:'helpful'},403);
  await act(author,{...reaction,reaction:'helpful'});
  const changed=await act(author,{...reaction,reaction:'unhelpful'});
  assert.deepEqual(changed.state.posts[0].entries[1].helpful,[]);
  assert.equal(changed.state.posts[0].entries[1].unhelpful.length,1);
  assert.deepEqual((await state(reader)).posts[0].entries[1].unhelpful,[]);
  const removed=await act(author,{...reaction,reaction:null});
  assert.deepEqual(removed.state.posts[0].entries[1].unhelpful,[]);
  const readerId=(await state(reader)).me.id;
  await act(author,{type:'block',subject:readerId,enabled:true});
  assert.deepEqual((await state(author)).posts[0].entries,[]);
  await act(author,{...reaction,reaction:'helpful'},404);
  const headers={Authorization:`Bearer ${author.token}`};
  assert.equal((await fetch(service.base+entry.image,{headers})).status,404);
});

test('model profiles deduplicate voters, separate alternatives, and find models at a Turkish budget', async t => {
  const {author, reader, ask, act, state, base, service} = await pollScenario(t);
  const old = await ask(), newer = await ask({product:'MİNİ X', price:1250});
  await act(reader,{type:'vote',postId:old,choice:'buy'});
  await act(reader,{type:'vote',postId:newer,choice:'skip'});
  await act(reader,{type:'target',postId:newer,value:850,round:0});
  await act(reader,{type:'rating',postId:newer,scores:{Pil:8}});
  await act(reader,{type:'entry',postId:old,entry:{product:'Mini S',price:900,brand:'Örnek',text:'Daha hafif.'}});
  const detail = await service.request('/products/detail?key=' + encodeURIComponent(productKey(base)), { token: author.token });
  const serverPage = detail.page;
  assert.equal(serverPage.posts.length,2); assert.equal(serverPage.price,1250);
  assert.equal(voteTotals(serverPage).total,1); assert.equal(targetSummary(serverPage.votes,serverPage.voteSummary).median,850);
  assert.equal(serverPage.ratingSummary.count,1);
  assert.equal(serverPage.reasons.length,0);
  const models = modelIndex(await state(author));
  for (const q of ['1.250 TL’ye kadar telefon','telefon 1.250 TL altında','en fazla 1,25 bin lira telefon']) {
    const {max, term} = parseBudget(q);
    assert.equal(max,1250); assert.equal(term,'telefon');
    assert.equal(budgetModels(models.values(),max,term).length,2);
  }
  const [alt] = budgetModels(models.values(),900,'telefon');
  assert.equal(alt.item.product,'Mini S'); assert.equal(alt.reasons[0].text,'Daha hafif.');
  assert.deepEqual(budgetModels(models.values(),899,'telefon'),[]);
});

test('monthly review opens after 30 days, follows the purchased model and informs advisers once', async t => {
  const {author, reader, ask, act, state, base, service} = await pollScenario(t);
  const postId = await ask({contender:{product:'Max X',price:1400}});
  await act(reader,{type:'ballot',postId,side:'second',reason:'Pili iyi.'});
  await act(author,{type:'decision',postId,decision:{kind:'second'}});
  const {purchasedAt} = (await state(author)).posts[0];
  const photo = (await sharp({create:{width:5,height:5,channels:3,background:'#123456'}}).png().toBuffer()).toString('base64');
  const action = {type:'monthReview',postId,purchasedAt,again:true,text:'Bir ay sonra da memnunum.',photo};
  const clock = t.mock.method(Date,'now',()=>purchasedAt+monthDelay-1);
  await act(author,action,403);
  clock.mock.mockImplementation(()=>purchasedAt+monthDelay);
  await act(reader,action,403); await act(author,action);
  const stored = await state(reader);
  const model = modelIndex(stored).get(productKey({...base,brand:'',product:'Max X'}));
  assert.equal(model.purchases[0].monthReview.again,true);
  const image = model.purchases[0].monthReview.image;
  assert.ok(model.photos.includes(image));
  await act(author,{...action,again:false,photo:undefined});
  assert.equal((await state(reader)).me.notices.filter(n=>n.text.startsWith('Bir ay sonra')).length,1);
  await act(author,{type:'decision',postId,decision:{kind:'passed'}});
  assert.equal((await state(reader)).posts[0].monthReview,undefined);
  assert.equal((await fetch(service.base+image)).status,404);
});

test('photo galleries, avatars and comparison photos retain their model and owner',async t=>{
  const {author,reader,ask,act,state,base,service} = await pollScenario(t);
  const photo = (await sharp({create:{width:8,height:8,channels:3,background:'#047f65'}}).png().toBuffer()).toString('base64');
  const postId=await ask({photo,contender:{product:'Second',price:1400},contenderPhoto:photo});
  await act(reader,{type:'profile',profile:{name:'Okur',interests:[]},photo});
  await act(reader,{type:'gallery',product:base,photo});
  await act(reader,{type:'ballot',postId,side:'second',photo});
  const snap = await state(author), post = snap.posts[0];
  const index = modelIndex(snap);
  const [gallery] = snap.photos;
  assert.ok(index.get(productKey(base)).photos.includes(gallery.image));
  assert.deepEqual(index.get(productKey({...base,brand:'',product:'Second'})).photos,[post.contender.image,post.ballots[reader.state.me.id].image]);
  const avatar = snap.people[reader.state.me.id].avatar;
  assert.equal((await fetch(service.base + avatar)).status,200);
  await act(author,{type:'removeGallery',image:gallery.image},404);
  await act(reader,{type:'removeGallery',image:gallery.image});
  await act(reader,{type:'profile',profile:{name:'Okur',interests:[]},removePhoto:true});
  await act(reader,{type:'ballot',postId,side:'first'});
  for (const path of [avatar,gallery.image,post.ballots[reader.state.me.id].image]) assert.equal((await fetch(service.base+path)).status,404);
});

test('wizard combines budget, category, descriptive text and selected features with strict model evidence', async t => {
  const {author,ask,state}=await pollScenario(t);
  await ask({product:'Atlas',price:2000,specs:'Siyah · Kablosuz · Aktif gürültü engelleme · 16 GB RAM · 512GB SSD'});
  await ask({product:'Mini',price:1500,specs:'Siyah · Kablosuz değil · 8 GB RAM · 16 GB SSD'});
  await ask({product:'Pahalı',price:2001,specs:'Siyah · Kablosuz · 32 GB RAM'});
  const models=modelIndex(await state(author));
  const options={budget:2000,category:'Elektronik',sub:'Telefon',request:'siyah kablosuz bir telefon istiyorum',features:['ANC']};
  const find=changes=>recommendModels(models.values(),{...options,...changes}).map(p=>p.item.product);
  assert.deepEqual(parseBudget('Bütçem 2 bin, en az 16 GB RAM istiyorum'),{max:2000,term:', en az 16 gb ram istiyorum'});
  assert.deepEqual(find({}),['Atlas']);
  assert.deepEqual(find({request:'en az 16GB RAM',features:[]}),['Atlas']);
  assert.deepEqual(find({request:'en az 32 GB RAM',features:[]}),[]);
  assert.deepEqual(find({category:'Ev ve Mutfak'}),[]);
  assert.deepEqual(find({request:'turuncu'}),[]);
  assert.deepEqual(find({budget:NaN}),[]);
  assert.ok(featureChoices(models.values(),'Elektronik','Telefon').includes('Kablosuz'));
});

test('threshold alerts cover a new question, rival, alternative and repricing once per subscription', async t => {
  const {author,reader,third,ask,act,state,base}=await pollScenario(t);
  const postId=await ask();
  const watch=()=>act(reader,{type:'priceWatch',product:base,threshold:700});
  const notices=async()=> (await state(reader)).me.notices?.filter(n=>n.product) ?? [];
  await act(reader,{type:'vote',postId,round:0,choice:'skip'});
  await act(reader,{type:'target',postId,round:0,value:700,watch:true});
  await ask({price:701}); await ask({brand:'Başka',price:600});
  assert.equal((await notices()).length,0);
  await act(author,{type:'reprice',postId,round:0,price:700});
  assert.equal((await state(reader)).me.notices.length,1);
  assert.equal((await state(reader)).me.watches.length,0);
  await ask({price:600}); assert.equal((await notices()).length,1);
  await watch(); await ask({product:'Alternatif',contender:{product:base.product,brand:base.brand,price:650}});
  await watch(); await act(third,{type:'entry',postId,entry:{product:base.product,brand:base.brand,price:500,text:'İndirimde'}});
  await watch(); await ask({price:699}); assert.equal((await notices()).length,4);
  await watch(); await act(reader,{type:'priceWatch',product:base,threshold:null});
  await ask({price:490}); assert.equal((await notices()).length,4);
});

test('app notifications arrive on another session and can be read individually or together',async t=>{
  const {author,reader,third,ask,act,state,base}=await pollScenario(t);
  const postId=await ask();
  await act(reader,{type:'follow',postId,enabled:true});
  await act(reader,{type:'priceWatch',product:base,threshold:700});
  await act(third,{type:'entry',postId,entry:{text:'Yeni yorum'}});
  await act(author,{type:'reprice',postId,round:0,price:675});
  const inbox=async()=>(await state(reader)).me.notices;
  const [price,comment]=await inbox();
  assert.equal(price.product.product,base.product);
  assert.match(comment.text,/yeni yorum/);
  assert.ok([price,comment].every(n=>!n.read));
  await act(reader,{type:'readNotices',noticeId:comment.id});
  assert.deepEqual((await inbox()).map(n=>n.read),[false,true]);
  await act(reader,{type:'readNotices'});
  assert.ok((await inbox()).every(n=>n.read));
  assert.ok(!(await state(third)).me.notices?.length);
});

test('operator review is restricted and hides or restores reported content and media',async t=>{
  const key=randomBytes(32).toString('hex');
  const origin='http://127.0.0.1';
  const service=await listen(':memory:',false,false,{admin:{key,origin}});
  t.after(()=>service.close());
  const act=(who,payload,expected=200)=>service.request('/action',{method:'POST',token:who.token,payload,expected});
  async function member(name){
    const guest=await acceptedSession(service);
    return act(guest,{type:'account',op:'register',email:name+'@example.test',name,password:'example1234'});
  }
  const [owner,reader]=await Promise.all([member('report-owner'),member('report-reader')]);
  const state=async who=>(await service.request('/state',{token:who.token})).state;
  const photo=(await sharp({create:{width:30,height:25,channels:3,background:'#445ea1'}}).jpeg().toBuffer()).toString('base64');
  const question={product:'Foto testi',category:'Elektronik',subcategory:'Telefon',price:1000,
    question:'Karşılaştırma <numune>',details:'İnceleme',photos:[photo]};
  const {createdId:postId,state:initial}=await act(owner,{type:'question',question});
  const {image}=initial.posts[0];
  await act(reader,{type:'report',subject:owner.state.me.id,postId,reason:'other'});
  const media=path=>fetch(service.base+path,{headers:{Authorization:'Bearer '+reader.token}});
  assert.equal((await media(image)).status,200);
  await act(reader,{type:'block',subject:owner.state.me.id,enabled:true});
  assert.equal((await media(image)).status,404);
  await act(reader,{type:'block',subject:owner.state.me.id,enabled:false});
  const authorization='Basic '+Buffer.from('operator:'+key).toString('base64');
  const admin=(path='/admin',options={})=>new Promise((resolve,reject)=>{
    const body=options.body?.toString();
    const request=httpRequest(service.base+path,{method:options.method,
      headers:{Host:'127.0.0.1',Authorization:authorization,...options.headers,
        ...(body&&{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)})}},async response=>{
      try {
        const chunks=[];
        for await(const chunk of response)chunks.push(chunk);
        resolve(new Response(Buffer.concat(chunks),{status:response.statusCode,headers:response.headers}));
      } catch(error){reject(error);}
    });
    request.once('error',reject);
    request.end(body);
  });
  assert.equal((await admin('/admin',{headers:{Authorization:'Bearer '+owner.token}})).status,401);
  const queue=await admin();
  assert.equal(queue.status,200);
  assert.match(queue.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(queue.headers.get('access-control-allow-origin'),null);
  const id=(await queue.text()).match(/&amp;id=([a-f0-9-]+)/)?.[1];
  assert.ok(id);
  const pending=(await state(reader)).me.reportHistory[0];
  assert.equal(pending.status,'pending');
  assert.equal(pending.read,true);
  assert.deepEqual((await state(owner)).me.reportHistory,[]);
  const detail=await (await admin('/admin?id='+id)).text();
  assert.match(detail,/Karşılaştırma &lt;numune&gt;/);
  const photoId=image.slice(7);
  assert.equal((await admin('/admin/photo?report='+id+'&id='+photoId)).status,200);
  const change=(operation,source=origin)=>admin('/admin',{method:'POST',headers:{Origin:source},
    body:new URLSearchParams({kind:'report',operation,id})});
  assert.equal((await change('hide','https://other.example.test')).status,403);
  assert.equal((await change('hide')).status,303);
  const result=(await state(reader)).me.reportHistory[0];
  assert.equal(result.status,'acted');
  assert.equal(result.read,false);
  assert.equal(result.subject,undefined);
  assert.equal((await act(reader,{type:'readNotices',noticeId:id})).state.me.reportHistory[0].read,true);
  assert.equal((await state(reader)).posts.length,0);
  assert.equal((await media(image)).status,404);
  assert.equal((await admin('/admin/photo?report='+id+'&id='+photoId)).status,200);
  await act(reader,{type:'follow',postId,enabled:true},404);
  assert.equal((await change('unhide')).status,303);
  assert.equal((await media(image)).status,200);
  const {state:reply}=await act(owner,{type:'entry',postId,entry:{text:'Bildirilen yorum',photos:[photo]}});
  const entry=reply.posts[0].entries[0];
  await act(reader,{type:'report',subject:owner.state.me.id,postId,entryId:entry.id,reason:'abuse'});
  const nextId=(await (await admin()).text()).match(/&amp;id=([a-f0-9-]+)/)?.[1];
  assert.ok(nextId&&nextId!==id);
  const next=await admin('/admin',{method:'POST',headers:{Origin:origin},
    body:new URLSearchParams({kind:'report',operation:'hide',id:nextId})});
  assert.equal(next.status,303);
  assert.equal((await state(reader)).posts[0].entries.length,0);
  assert.equal((await media(entry.image)).status,404);
  assert.equal((await media(image)).status,200);
  assert.match(await (await admin('/admin?tab=audit')).text(),/İçerik geri açıldı/);
});

test('operator queues include older requests, reports and audit records with stable page ordering',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'alinir-admin-pages-'));
  const path=join(directory,'db.sqlite');
  const key=randomBytes(32).toString('hex');
  const service=await listen(path,false,true,{admin:{key,origin:'http://127.0.0.1'}});
  const db=new DatabaseSync(path);
  t.after(async()=>{db.close();await service.close();await rm(directory,{recursive:true,force:true});});
  const request=db.prepare('INSERT INTO requests(id,kind,email,note,created,status) VALUES(?,?,?,?,?,?)');
  const report=db.prepare('INSERT INTO reports(id,reporter,subject,post,entry,reason,created) VALUES(?,?,?,?,?,?,?)');
  const audit=db.prepare('INSERT INTO admin_audit(operation,record,at) VALUES(?,?,?)');
  for(let i=0;i<=100;i++){
    const suffix=String(i).padStart(3,'0');
    request.run('open-'+suffix,'support','help@example.test','Open request',1,'open');
    request.run('closed-'+suffix,'support','','',1,'closed');
    report.run('report-'+suffix,'reporter-'+suffix,'subject','','','other',1);
    audit.run('resolve','audit-'+suffix,1);
  }
  const admin=path=>new Promise((resolve,reject)=>{
    httpRequest(service.base+path,{headers:{Host:'127.0.0.1',Authorization:'Basic '+Buffer.from('operator:'+key).toString('base64')}},async response=>{
      try {
        assert.equal(response.statusCode,200);
        response.setEncoding('utf8');
        let body='';
        for await(const chunk of response)body+=chunk;
        resolve(body);
      } catch(error){reject(error);}
    }).on('error',reject).end();
  });
  for(const [url,id] of [
    ['/admin?tab=reports','report'],
    ['/admin?tab=requests','open'],
    ['/admin?tab=requests&status=closed','closed'],
    ['/admin?tab=audit','audit'],
  ]){
    const first=await admin(url);
    assert.match(first,new RegExp(id+'-100'));
    assert.doesNotMatch(first,new RegExp(id+'-000'));
    assert.match(first,/Sonraki sayfa/);
    const second=await admin(url+'&page=2');
    assert.match(second,new RegExp(id+'-000'));
    assert.doesNotMatch(second,new RegExp(id+'-001'));
    assert.match(second,/Önceki sayfa/);
    assert.doesNotMatch(second,/Sonraki sayfa/);
  }
  assert.match(await admin('/admin?tab=requests&status=closed'),/status=closed&amp;page=2/);
  assert.match(await admin('/admin?tab=requests&page=invalid'),/open-100/);
});

test('price source and community confirmations describe only the current quote',async t=>{
  const {author,reader,third,ask,act,state,base}=await pollScenario(t);
  const seenOn=marketDay();
  const info={store:'Örnek Mağaza',seenOn};
  const postId=await ask({priceInfo:info});
  const current=async who=>(await state(who)).posts.find(post=>post.id===postId);
  const initial=await current(reader);
  assert.deepEqual(initial.priceInfo,info);
  const action={type:'confirmPrice',postId,side:'first',round:0,quote:priceQuote(initial),enabled:true};
  await act(author,action,403);
  await Promise.all([act(reader,action),act(reader,action)]);
  assert.equal((await current(reader)).priceChecks.count,1);
  assert.equal((await current(reader)).priceChecks.mine,true);
  assert.equal((await current(third)).priceChecks.mine,false);
  assert.equal((await current(third)).priceVerifiers,undefined);
  await act(third,action);
  assert.equal((await current(author)).priceChecks.count,2);
  await act(third,{...action,enabled:false});
  assert.equal((await current(author)).priceChecks.count,1);
  await act(author,{type:'editQuestion',postId,question:{...base,details:'Updated copy'}});
  assert.deepEqual((await current(reader)).priceInfo,info);
  assert.equal((await current(reader)).priceChecks.count,1);
  const updated={store:'İkinci Mağaza',seenOn};
  await act(author,{type:'reprice',postId,round:0,price:900,priceInfo:updated});
  await act(reader,action,409);
  const latest=await current(reader);
  assert.equal(latest.priceChecks,undefined);
  assert.deepEqual(latest.priceInfo,updated);
  assert.deepEqual(latest.rounds[0].priceInfo,info);
  const duel=await ask({priceInfo:info,contender:{product:'Mini Z',price:850,priceInfo:updated}});
  const duelPost=(await state(reader)).posts.find(post=>post.id===duel);
  await act(reader,{...action,postId:duel,side:'second',quote:priceQuote(duelPost.contender)});
  const projection=(await state(reader)).posts.find(post=>post.id===duel);
  assert.equal(projection.contender.priceChecks.count,1);
  assert.equal(projection.priceChecks,undefined);
  for(const date of ['2025-02-30','2099-01-01']) {
    await act(author,{type:'question',question:{...base,priceInfo:{seenOn:date}}},400);
  }
});

test('device push sends only opted-in events, preserves old-price watches, and revokes on logout',async t=>{
  const sent=[];
  const service=await listen(':memory:',false,true,{
    pushTransport:{send:async message=>{sent.push(message);return {status:'ok'};}},pushInterval:15,
  });
  t.after(()=>service.close());
  const act=(who,payload)=>service.request('/action',{method:'POST',token:who.token,payload});
  const member=async name=>{
    const guest=await acceptedSession(service);
    return act(guest,{type:'account',op:'register',name,email:name+'@example.test',password:'example1234'});
  };
  const [author,priceReader,commentReader]=await Promise.all([member('priceauthor'),member('pricereader'),member('commentreader')]);
  const question={product:'Mini X',brand:'Örnek',price:1000,category:'Elektronik',subcategory:'Telefon',
    question:'Fiyatı nasıl?',details:'Karşılaştırıyorum.'};
  const {createdId:postId}=await act(author,{type:'question',question});
  const subscribe=(who,price,comment,token,language='en')=>act(who,{type:'pushDevice',token,price,comment,language});
  const priceToken='ExpoPushToken[price_reader_0123]';
  const commentToken='ExpoPushToken[comment_reader_0123]';
  assert.deepEqual((await subscribe(priceReader,true,false,priceToken)).state.me.pushPreferences,{price:true,comment:false});
  assert.deepEqual((await subscribe(commentReader,false,true,commentToken,'tr')).state.me.pushPreferences,{price:false,comment:true});
  for(const reader of [priceReader,commentReader]) {
    await act(reader,{type:'follow',postId,enabled:true});
    await act(reader,{type:'priceWatch',product:question,threshold:800});
  }
  await act(author,{type:'question',question:{...question,price:790,priceInfo:{seenOn:'2024-01-01'}}});
  const old=(await service.request('/state',{token:priceReader.token})).state;
  assert.equal(old.me.watches.length,1);
  await act(author,{type:'entry',postId,entry:{text:'Yanıt içeriği bildirimde gizlenir.'}});
  await act(author,{type:'reprice',postId,round:0,price:780,priceInfo:{seenOn:marketDay()}});
  for(let i=0;i<80&&sent.length<2;i++)await delay(15);
  assert.equal(sent.length,2);
  const byDevice=new Map(sent.map(item=>[item.to,item]));
  assert.equal(byDevice.get(priceToken).body,'Örnek Mini X reached your target price.');
  assert.equal(byDevice.get(commentToken).body,'Örnek Mini X · Takip ettiğin soruya yeni yorum geldi.');
  assert.equal(byDevice.get(commentToken).data.postId,postId);
  assert.equal(byDevice.get(commentToken).data.owner,commentReader.state.me.id);
  await act(commentReader,{type:'account',op:'logout'});
  await act(author,{type:'entry',postId,entry:{text:'Sonraki yanıt'}});
  await delay(60);
  assert.equal(sent.length,2);
});

test('timed consultations close voting, preserve feedback and deliver a result once after restart',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'alinir-consultation-'));
  const path=join(directory,'test.sqlite');
  const sent=[];
  const options={pushTransport:{send:async message=>{sent.push(message);return {status:'ok'};}},pushInterval:15};
  let service=await listen(path,false,true,options);
  t.after(async()=>{await service.close();await rm(directory,{recursive:true,force:true});});
  const act=(token,payload,expected=200)=>service.request('/action',{method:'POST',token,payload,expected});
  async function member(name) {
    const guest=await acceptedSession(service);
    return (await act(guest.token,{type:'account',op:'register',name,email:name+'@example.test',password:'example1234'})).token;
  }
  const owner=await member('consultationowner'), reader=await member('consultationreader');
  const device='ExpoPushToken[consultation_0123]';
  await act(owner,{type:'pushDevice',token:device,price:false,comment:false,consultation:true,language:'en'});
  const question={product:'Mini X',price:1000,category:'Elektronik',subcategory:'Telefon',question:'Hangisini alsam?',details:'Günlük kullanım.'};
  await act(owner,{type:'question',question:{...question,consultationHours:3}},400);
  const timed=await act(owner,{type:'question',question:{...question,consultationHours:1}});
  const postId=timed.createdId;
  const post=timed.state.posts.find(item=>item.id===postId);
  assert.equal(post.consultation.endsAt-post.createdAt,3_600_000);
  const duel=(await act(owner,{type:'question',question:{...question,contender:{product:'Mini Z',price:1200},consultationHours:4}})).createdId;
  const ordinary=(await act(owner,{type:'question',question})).createdId;
  await act(reader,{type:'vote',postId,choice:'skip'});
  await act(reader,{type:'target',postId,value:800});
  await act(reader,{type:'ballot',postId:duel,side:'second',reason:'Daha uzun garanti'});
  await service.close();
  const db=new DatabaseSync(path);
  const expire=db.prepare("UPDATE posts SET data=json_set(data,'$.consultation.endsAt',?) WHERE id=?");
  for(const id of [postId,duel])expire.run(Date.now()-1,id);
  db.close();
  service=await listen(path,false,true,options);
  const voteId=(await service.request('/state',{token:reader})).state.me.id;
  await act(reader,{type:'vote',postId,choice:null},409);
  await act(reader,{type:'voteReason',postId,choice:'skip',reason:null},409);
  await act(reader,{type:'target',postId,value:700},409);
  await act(reader,{type:'ballot',postId:duel,side:null},409);
  await act(reader,{type:'entry',postId,entry:{text:'Kapanıştan sonra da yazılabilir.'}});
  await act(reader,{type:'vote',postId:ordinary,choice:'buy'});
  const getNotices=async()=>(await service.request('/state',{token:owner})).state.me.notices.filter(n=>n.kind==='consultation');
  const notices=await getNotices();
  assert.equal(notices.length,2);
  assert.deepEqual(notices.find(n=>n.postId===postId).result,{first:0,second:1,comparison:false});
  assert.deepEqual(notices.find(n=>n.postId===duel).result,{first:0,second:1,comparison:true});
  for(let i=0;i<80&&sent.length<2;i++)await delay(15);
  assert.equal(sent.length,2);
  assert.ok(sent.every(message=>message.to===device&&message.body==='Mini X · Your timed poll results are ready.'));
  await service.close();
  service=await listen(path,false,true,options);
  assert.deepEqual(await getNotices(),notices);
  const repriced=await act(owner,{type:'reprice',postId,round:0,price:900});
  const next=repriced.state.posts.find(item=>item.id===postId);
  assert.equal(next.rounds[0].votes[voteId],undefined);
  assert.equal(next.rounds[0].voteSummary.targetMedian,800);
  assert.ok(next.consultation.endsAt>Date.now());
  await act(reader,{type:'vote',postId,round:1,choice:'buy'});
  assert.equal(sent.length,2);
});

test('photo edits replace source pixels and discard everything outside the crop',()=>{
  const source={width:100,height:100,data:new Uint8Array(100*100*4)};
  source.data.fill(255);
  source.data.set([224,35,19,255],(30*100+30)*4);
  source.data.set([3,7,11,255],(60*100+60)*4);
  const edited=editPixels(source,{x:.2,y:.2,width:.6,height:.6},[
    {x:.25,y:.25,width:.18,height:.18,solid:true},
    {x:.54,y:.54,width:.2,height:.2,solid:false},
  ]);
  assert.equal(edited.width,60);
  assert.equal(edited.height,60);
  const pixel=(x,y)=>Array.from(edited.data.slice((y*edited.width+x)*4,(y*edited.width+x)*4+4));
  assert.deepEqual(pixel(10,10),[24,24,24,255]);
  assert.deepEqual(pixel(0,0),[255,255,255,255]);
  assert.deepEqual(pixel(40,40),pixel(37,37));
  assert.notDeepEqual(pixel(40,40),[3,7,11,255]);
});

test('shortlists retain up to three distinct models and updates are idempotent and private',async t=>{
  const {reader,third,act,base,state}=await pollScenario(t);
  const change=(product,enabled,expected=200)=>act(reader,{type:'shortlist',product:{...base,product},enabled},expected);
  for(const name of ['Alpha','Beta','Gamma','ALPHA']) await change(name,true);
  await change('Delta',true,400);
  assert.deepEqual((await state(reader)).me.shortlist.map(p=>p.product),['Alpha','Beta','Gamma']);
  assert.equal((await state(third)).me.shortlist,undefined);
  await change('beta',false); await change('Delta',true);
  assert.deepEqual((await state(reader)).me.shortlist.map(p=>p.product),['Alpha','Gamma','Delta']);
});

test('skip prices, opinion changes and independently versioned price rounds', async t => {
  const { author, reader, third, ask, act, state } = await pollScenario(t);
  const postId = await ask();
  const target = (who, value, expected = 200) => act(who, { type:'target', postId, round:0, value }, expected);
  const vote = (who, choice, round = 0, expected = 200) => act(who, { type:'vote', postId, choice, round }, expected);
  const latest = async () => (await state(reader)).posts[0];
  await target(reader, 700, 403);
  await vote(reader, 'skip'); await target(reader, 1000, 400); await target(reader, -1, 400);
  await target(reader, 700); await vote(third, 'skip'); await target(third, 800);
  const snap1 = await latest();
  assert.deepEqual(targetSummary(snap1.votes, snap1.voteSummary), { count:2, median:750 });
  await target(reader, null);
  const snap2 = await latest();
  assert.equal(targetSummary(snap2.votes, snap2.voteSummary).count,1);
  await target(reader, 650); await vote(reader, 'buy');
  const snap3 = await latest();
  assert.equal(targetSummary(snap3.votes, snap3.voteSummary).median,800);
  await vote(reader, 'skip'); await target(reader, 700); await vote(reader, null);
  const snap4 = await latest();
  assert.equal(targetSummary(snap4.votes, snap4.voteSummary).count,1);
  await act(third, { type:'reprice', postId, round:0, price:900 },403);
  await act(author, { type:'reprice', postId, round:0, price:1000 },400);
  await act(author, { type:'reprice', postId, round:0, price:900 });
  const post = await latest();
  assert.equal(post.price,900); assert.deepEqual(post.votes,{});
  assert.equal(post.rounds[0].price,1000); assert.equal(targetSummary(post.rounds[0].votes, post.rounds[0].voteSummary).median,800);
  assert.ok((await state(third)).me.notices.some(n => n.postId === postId));
  await vote(third, 'buy',0,409); await target(third,650,409);
  await act(author, { type:'reprice', postId, round:0, price:850 },409);
  await vote(third,'buy',1); assert.equal(voteTotals(await latest()).buy,1);
});

test('two-product polls keep one editable choice and reason and respect the audience', async t => {
  const { author, reader, third, ask, act, base, state } = await pollScenario(t);
  const contender = { product:'Max X', brand:'Örnek', price:1350 };
  await act(author,{type:'question',question:{...base,contender:{...contender,product:'mini x'}}},400);
  const postId = await ask({ contender, audience: { interest:'Elektronik' } });
  const ballot = (who,side,reason,expected = 200) => act(who,{type:'ballot',postId,side,reason},expected);
  await ballot(author,'first','',403); await ballot(third,'second','',403);
  await act(reader,{type:'profile',profile:{name:'Okur',interests:['Elektronik']}});
  await ballot(reader,'first','Hafif.'); await ballot(reader,'second','Daha uzun pil.');
  let post = (await state(author)).posts[0];
  assert.deepEqual(Object.keys(post.ballots),[reader.state.me.id]);
  assert.equal(post.ballots[reader.state.me.id].reason,'Daha uzun pil.');
  await act(reader,{type:'vote',postId,choice:'skip'},400);
  await ballot(reader,null,''); assert.deepEqual((await state(reader)).posts[0].ballots,{});
  await act(author,{type:'decision',postId,decision:{kind:'second'}});
  post = (await state(author)).posts[0]; assert.equal(post.decision.kind,'second');
});

test('owners receive matching questions about either model once and can opt out', async t => {
  const { author, reader, third, act, state, ask, base } = await pollScenario(t);
  const owned = {category:base.category,subcategory:base.subcategory,brand:'ÖRNEK',product:'  mini x '};
  for (const who of [author,reader,third,reader]) await act(who,{type:'owned',product:owned,enabled:true});
  assert.equal((await state(reader)).me.owned.length,1);
  await ask({brand:'Başka'}); await ask({audience:{gender:'Erkek'}});
  assert.equal((await state(reader)).me.notices?.length ?? 0,0);
  const id = await ask({product:'Başka model',contender:{product:base.product,brand:base.brand,price:2000}});
  assert.deepEqual((await state(reader)).me.notices.map(n=>n.postId),[id]);
  assert.equal((await state(author)).me.notices?.length ?? 0,0);
  await act(reader,{type:'owned',product:owned,enabled:false}); await ask();
  assert.equal((await state(reader)).me.notices.length,1);
  assert.equal((await state(third)).me.notices.length,2);
});

test('account deletion also removes target prices in past rounds and public poll reasons', async t => {
  const { author, reader, act, ask, state } = await pollScenario(t);
  const account = await act(reader, { type:'account', op:'register', name:'Deniz', email:'deniz@example.test', password:'Gecici-1234' });
  const postId = await ask(), duelId = await ask({contender:{product:'Max',price:1200}});
  await act(account,{type:'vote',postId,choice:'skip',round:0});
  await act(account,{type:'target',postId,round:0,value:700});
  await act(author,{type:'reprice',postId,round:0,price:900});
  await act(account,{type:'ballot',postId:duelId,side:'second',reason:'Daha hafif'});
  await act(account,{type:'account',op:'delete',code:'SİL'});
  const { posts } = await state(author);
  assert.deepEqual(posts.find(p=>p.id===duelId).ballots,{});
  assert.deepEqual(posts.find(p=>p.id===postId).rounds[0].votes,{});
});

test('buying advice is shared between sessions, respects audience filters, and survives restart', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'alinir-mi-test-'));
  const path = join(folder, 'app.sqlite');
  let service = await listen(path);
  try {
    const start = () => acceptedSession(service);
    const act = (token, payload, expected = 200) => service.request('/action', { method: 'POST', token, payload, expected });
    const author = await start();
    const reader = await start();
    const { createdId } = await act(author.token, {
      type: 'question',
      question: {
        product: 'Laptop Pro', category: 'Elektronik', subcategory: 'Bilgisayar',
        price: 20199.99, question: 'Bu bilgisayarı alayım mı?', details: 'Ofiste kullanacağım.',
        audience: { gender: 'Kadın', age: '25–34', interest: 'Elektronik' },
      },
    });
    const readerId = reader.state.me.id;
    const id = createdId;
    const vote = choice => ({ type: 'vote', postId: id, choice });
    const comment = { type: 'entry', postId: id, entry: { text: 'Klavyesi rahat.', owns: true } };
    const rating = { type: 'rating', postId: id, scores: { Performans: 8 } };
    const get = async token => (await service.request('/state', { token })).state;
    const current = state => state.posts.find(post => post.id === id);

    assert.equal(current(await get(reader.token)).price, 20199.99);
    await act(author.token, vote('buy'), 403);
    await act(reader.token, vote('buy'), 403);
    await act(reader.token, comment, 403);
    await act(reader.token, rating, 403);
    await act(reader.token, {
      type: 'profile', profile: { name: 'Ekin', gender: 'Kadın', age: '25–34', interests: ['Elektronik'] },
    });
    await act(reader.token, vote('buy'));
    await act(reader.token, vote('buy'));
    assert.equal(voteTotals(current(await get(author.token))).total, 1);
    await act(reader.token, vote('skip'));
    assert.equal(voteTotals(current(await get(author.token))).skip, 1);
    await act(reader.token, vote(null));
    assert.equal(voteTotals(current(await get(author.token))).total, 0);

    await act(reader.token, rating);
    await act(reader.token, comment);
    const alt = await act(reader.token, {
      type: 'entry', postId: id, entry: { text: 'Daha hafif.', product: 'Laptop Air', price: 19250, owns: false },
    });
    const entryId = current(alt.state).entries.find(entry => entry.product === 'Laptop Air').id;
    await act(reader.token, { type: 'decision', postId: id, decision: { kind: 'bought' } }, 403);
    await act(author.token, { type: 'decision', postId: id, decision: { kind: 'alternative', entryId } });
    await act(author.token, { type: 'helpful', postId: id, entryId });
    await act(author.token, { type: 'save', postId: id });
    assert.equal((await get(author.token)).people[readerId].helpful, 1);
    assert.equal((await get(author.token)).people[readerId].gender, undefined);
    assert.equal((await get(author.token)).people[readerId].age, undefined);

    await service.close();
    service = await listen(path);
    const snapshot = await get(author.token);
    assert.equal(snapshot.posts.length, 7, 'seed examples are inserted only once');
    assert.deepEqual(snapshot.me.saved, [id]);
    assert.deepEqual(current(snapshot).decision, { kind: 'alternative', entryId });
    assert.equal(current(snapshot).entries.length, 2);
    assert.equal(current(snapshot).ratings[readerId], undefined);
    assert.deepEqual(current(snapshot).ratingSummary.byCriterion.Performans, { sum: 8, count: 1 });
  } finally {
    await service.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test('accounts retain guest activity, rotate recovery keys, invalidate sessions and erase profile content', async () => {
  const service = await listen(':memory:');
  try {
    const guest = () => acceptedSession(service);
    const act = (token,payload,expected=200) => service.request('/action',{ method:'POST', token,payload,expected });
    const a = await guest(), b = await guest(), c = await guest();
    const email = 'ekin@example.test', password = 'bisiklet-2026';
    const postId = 'studio-anc';
    await act(a.token,{type:'follow',postId,enabled:true});
    await act(a.token,{type:'vote',postId,choice:'buy'});
    const joined = await act(a.token,{type:'account',op:'register',email,password,name:'Ekin'});
    assert.equal(joined.state.me.id,a.state.me.id);
    assert.ok(joined.recovery);
    await service.request('/state',{token:a.token,expected:401});
    await act(b.token,{type:'entry',postId,entry:{product:'Daha hafif',price:2299,text:'Deneyimim iyi.'}});
    const updated = (await service.request('/state',{token:joined.token})).state;
    assert.equal(updated.me.notices.length,1);
    assert.equal(updated.me.notices[0].read,false);
    assert.equal(updated.people[a.state.me.id].email,undefined);
    await act(joined.token,{type:'readNotices'});
    await act(c.token,{type:'save',postId});
    const login = await act(c.token,{type:'account',op:'login',email,password});
    assert.equal(login.state.me.id, a.state.me.id);
    assert.ok(login.state.me.saved.includes(postId));
    const loggedOut = await act(login.token,{type:'account',op:'logout'});
    await service.request('/state',{token:login.token,expected:401});
    await act(loggedOut.token,{type:'account',op:'reset',email,password,code:'wrong'},400);
    const reset = await act(loggedOut.token,{type:'account',op:'reset',email,password:'yeni-anahtar',code:joined.recovery});
    assert.notEqual(reset.recovery,joined.recovery);
    await service.request('/state',{token:joined.token,expected:401});
    const q = await act(reset.token,{type:'question',question:{product:'Test ekran',category:'Elektronik',subcategory:'Monitör',
      price:3000,question:'Alınır mı?',details:'Tasarım için.'}});
    await act(b.token,{type:'follow',postId:q.createdId,enabled:true});
    await act(reset.token,{type:'decision',postId:q.createdId,decision:{kind:'bought'}});
    await act(reset.token,{type:'experience',postId:q.createdId,text:'Renkler çok iyi.'});
    await act(b.token,{type:'experience',postId:q.createdId,text:'Hayır'},403);
    await act(reset.token,{type:'account',op:'delete',code:'yanlış'},400);
    const deleted = await act(reset.token,{type:'account',op:'delete',code:'SİL'});
    assert.notEqual(deleted.state.me.id,a.state.me.id);
    assert.ok(!deleted.state.posts.some(p=>p.id===q.createdId));
    assert.ok(!deleted.state.posts.find(p=>p.id===postId).votes[a.state.me.id]);
    const other=(await service.request('/state',{token:b.token})).state;
    assert.deepEqual(other.me.following,[]);
    assert.deepEqual(other.me.notices,[]);
  } finally { await service.close(); }
});

test('legacy guest sessions retain their profile and bookmarks after registration', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'alinir-mi-migration-'));
  const path = join(folder, 'app.sqlite');
  const old = new DatabaseSync(path);
  const token = '8'.repeat(64);
  old.exec('CREATE TABLE profiles (id TEXT PRIMARY KEY, token TEXT UNIQUE, data TEXT NOT NULL)');
  old.prepare('INSERT INTO profiles VALUES (?,?,?)').run('existing', token,
    JSON.stringify({id:'existing',name:'Deniz',interests:[],saved:['studio-anc']}));
  old.close();
  const service = await listen(path, true, true);
  try {
    await service.request('/action',{method:'POST',token,payload:{type:'acceptTerms',version:policyVersion,language:'tr'}});
    const {state} = await service.request('/state',{token});
    assert.equal(state.me.name,'Deniz');
    assert.deepEqual(state.posts, []);
    const joined = await service.request('/action',{method:'POST',token,payload:{
      type:'account',op:'register',email:'migration@example.test',name:'Deniz',password:'migration123',
    }});
    assert.equal(joined.state.me.id,'existing');
    assert.deepEqual(joined.state.me.saved,['studio-anc']);
    await service.request('/state',{token,expected:401});
  } finally {
    await service.close();
    await rm(path);
    const { rmdir } = await import('node:fs/promises');
    await rmdir(folder);
  }
});

test('an account is required to read the feed, publish and access uploaded photos', async () => {
  const service = await listen(':memory:', false, true);
  try {
    const anonymous = await acceptedSession(service);
    const pending = await acceptedSession(service);
    const act = (token, payload, expected=200) => service.request('/action',{method:'POST',token,payload,expected});
    const author = await act(pending.token,{type:'account',op:'register',email:'member@example.test',name:'Deniz',password:'example123'});
    const photo = (await sharp({create:{width:24,height:24,channels:3,background:'#12666A'}}).png().toBuffer()).toString('base64');
    const question = {product:'Deneme Çanta',category:'Giyim ve Aksesuar',subcategory:'Çanta',price:800,question:'Alınır mı?',details:'Gezi için',photo};
    await act(anonymous.token,{type:'question',question},403);
    const published = await act(author.token,{type:'question',question});
    const post = published.state.posts[0];
    const { state } = await service.request('/state',{token:anonymous.token});
    assert.deepEqual(state.posts,[]);
    assert.deepEqual(state.people,{});
    await act(anonymous.token,{type:'vote',postId:post.id,choice:'buy'},403);
    assert.equal((await fetch(service.base+post.image)).status,401);
    assert.equal((await fetch(service.base+post.image,{headers:{Authorization:'Bearer '+anonymous.token}})).status,403);
    const loggedIn = await act(anonymous.token,{type:'account',op:'login',email:'member@example.test',password:'example123'});
    const memberImage = await fetch(service.base+post.image,{headers:{Authorization:'Bearer '+loggedIn.token}});
    assert.equal(memberImage.headers.get('content-type'),'image/jpeg');
    const signedOut = await act(loggedIn.token,{type:'account',op:'logout'});
    assert.deepEqual(signedOut.state.posts,[]);
    await service.request('/state',{token:loggedIn.token,expected:401});
    assert.equal((await fetch(service.base+'/legal/support')).status,200);
  } finally {
    await service.close();
  }
});

test('Google callback completion belongs to the initiating session', async t => {
  const settings = { GOOGLE_CLIENT_ID:'unit-test',GOOGLE_CLIENT_SECRET:'unit-test',GOOGLE_REDIRECT_URI:'http://localhost/auth/google/callback' };
  const original = Object.fromEntries(Object.keys(settings).map(k => [k,process.env[k]]));
  Object.assign(process.env,settings);
  t.mock.method(OAuth2Client.prototype,'getToken',async () => ({tokens:{id_token:'test-only'}}));
  t.mock.method(OAuth2Client.prototype,'verifyIdToken',async ({audience}) => {
    assert.equal(audience,'unit-test');
    return {getPayload:()=>({sub:'test-identity',email:'google@example.test',name:'Gül',email_verified:true})};
  });
  const service = await listen(':memory:', true, true);
  try {
    const guest = () => acceptedSession(service);
    const owner = await guest(), other = await guest();
    const auth = (token,op,code,expected=200) => service.request('/action',{method:'POST',token,expected,payload:{type:'account',op,code}});
    async function authorize(token) {
      const start = await auth(token,'googleStart');
      const state = new URL(start.googleUrl).searchParams.get('state');
      const message = await service.request('/auth/google/callback?code=provider-code&state='+state);
      await service.request('/auth/google/callback?code=used&state='+state,{expected:400});
      return message.split(' ').at(-1);
    }
    const code = await authorize(owner.token);
    await auth(other.token,'googleFinish',code,400);
    const registered = await auth(owner.token,'googleFinish',code);
    assert.equal(registered.state.me.account.provider,'google');
    assert.ok(registered.state.posts.length > 0);
    const login = await auth(other.token,'googleFinish',await authorize(other.token));
    assert.equal(login.state.me.id,registered.state.me.id);
  } finally {
    await service.close();
    for (const [k,v] of Object.entries(original)) {
      if(v===undefined) delete process.env[k];
      else process.env[k]=v;
    }
  }
});

test('Apple sign-in verifies the initiating session, reopens the same account and revokes deleted accounts', { timeout: 10_000 }, async t => {
  const clientId = 'com.alinirmi.app';
  const clientKey = generateKeyPairSync('ec', { namedCurve:'prime256v1' }).privateKey;
  const appleKeys = generateKeyPairSync('rsa', { modulusLength:2048 });
  const jwk = { ...appleKeys.publicKey.export({format:'jwk'}), kid:'apple-test', alg:'RS256' };
  const settings = {
    APPLE_CLIENT_ID:clientId,
    APPLE_TEAM_ID:'TEAMTEST',
    APPLE_KEY_ID:'KEYTEST',
    APPLE_PRIVATE_KEY:clientKey.export({type:'pkcs8',format:'pem'}),
    APPLE_TOKEN_ENCRYPTION_KEY:randomBytes(32).toString('base64'),
  };
  const original = Object.fromEntries(Object.keys(settings).map(key => [key,process.env[key]]));
  const dir = await mkdtemp(join(tmpdir(),'alinir-apple-'));
  const path = join(dir,'test.sqlite');
  const providerCodes = new Map();
  const originalFetch = globalThis.fetch;
  let tokenExchanges = 0;
  let revokeStatus = 503;
  let onRevoke;
  const revoked = () => new Promise(resolve => { onRevoke = resolve; });
  const jsonPart = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  Object.assign(process.env,settings);
  t.mock.method(globalThis,'fetch',async (url,options) => {
    const { hostname, pathname } = new URL(url);
    if (hostname !== 'appleid.apple.com') return originalFetch(url,options);
    if (pathname === '/auth/keys') return Response.json({keys:[jwk]});
    assert.equal(options.body.get('client_id'),clientId);
    assert.ok(options.body.get('client_secret'));
    if (pathname === '/auth/revoke') {
      assert.equal(options.body.get('token_type_hint'),'refresh_token');
      assert.equal(options.body.get('token'),'apple-test-refresh');
      onRevoke?.();
      return new Response(null,{status:revokeStatus});
    }
    assert.equal(pathname,'/auth/token');
    assert.equal(options.body.get('grant_type'),'authorization_code');
    tokenExchanges++;
    const challenge = providerCodes.get(options.body.get('code'));
    const iat = Math.floor(Date.now()/1000);
    const signed = jsonPart({alg:'RS256',kid:jwk.kid})+'.'+jsonPart({
      iss:'https://appleid.apple.com',aud:clientId,sub:'apple-test-member',nonce:challenge,
      iat,exp:iat+300,email:'relay@privaterelay.appleid.com',email_verified:'true',
    });
    return Response.json({
      id_token:signed+'.'+sign('sha256',Buffer.from(signed),appleKeys.privateKey).toString('base64url'),
      refresh_token:'apple-test-refresh',
    });
  });
  let service;
  try {
    service = await listen(path,false,true);
    const act = (token,payload,expected=200) => service.request('/action',{method:'POST',token,expected,payload:{type:'account',...payload}});
    const anonymous = await service.request('/session',{method:'POST',expected:201});
    await act(anonymous.token,{op:'appleStart'},428);
    const owner = await acceptedSession(service), other = await acceptedSession(service);
    assert.equal(owner.state.me.appleReady,true);
    const {appleChallenge:wrongNonce} = await act(owner.token,{op:'appleStart'});
    await act(owner.token,{op:'appleFinish',challenge:wrongNonce,code:'unexpected-nonce'},400);

    const {appleChallenge} = await act(owner.token,{op:'appleStart'});
    providerCodes.set('apple-first-code',appleChallenge);
    const proof = {op:'appleFinish',challenge:appleChallenge,code:'apple-first-code',name:'Deneme'};
    await act(other.token,proof,400);
    assert.equal(tokenExchanges,1);
    const account = await act(owner.token,proof);
    assert.equal(account.state.me.name,'Deneme');
    assert.deepEqual(account.state.me.account,{email:'relay@privaterelay.appleid.com',provider:'apple'});
    await act(owner.token,proof,401);

    const {appleChallenge:nextChallenge} = await act(other.token,{op:'appleStart'});
    providerCodes.set('apple-next-code',nextChallenge);
    const existing = await act(other.token,{op:'appleFinish',challenge:nextChallenge,code:'apple-next-code'});
    assert.equal(existing.state.me.id,account.state.me.id);
    const firstRevocation = revoked();
    const afterDelete = await act(existing.token,{op:'delete',code:'SİL'});
    assert.equal(afterDelete.state.me.account,undefined);
    await firstRevocation;
    await service.request('/state',{token:existing.token,expected:401});
    await service.close();
    service = undefined;

    const db = new DatabaseSync(path);
    try {
      const row = db.prepare('SELECT grant FROM apple_revocations').get();
      assert.ok(row?.grant && !row.grant.includes('apple-test-refresh'));
      assert.equal(db.prepare('SELECT count(*) AS count FROM apple_accounts').get().count,0);
      db.exec('UPDATE apple_revocations SET retry_at=0');
    } finally { db.close(); }

    revokeStatus = 200;
    const retry = revoked();
    service = await listen(path,false,true);
    await retry;
    const afterRetry = new DatabaseSync(path);
    try { assert.equal(afterRetry.prepare('SELECT count(*) AS count FROM apple_revocations').get().count,0); }
    finally { afterRetry.close(); }
  } finally {
    await service?.close();
    await rm(dir,{recursive:true,force:true});
    for (const [key,value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('live feed starts empty and shares only committed photos across sessions', async () => {
  const service = await listen(':memory:', false);
  try {
    const guest = () => acceptedSession(service);
    const owner = await guest(), member = await guest();
    assert.deepEqual(owner.state.posts, []);
    assert.equal((await fetch(service.base+'/demo-photo/studio-anc')).ok,false);
    const act = (token, payload, expected=200) => service.request('/action',{method:'POST',token,payload,expected});
    const raw = await sharp({create:{width:64,height:32,channels:3,background:'#12666A'}}).png().toBuffer();
    const photo = raw.toString('base64');
    const question = {product:'GX',brand:'Özel Marka',category:'Hobi ve Müzik',subcategory:'Gitar',
      price:5500,question:'İlk gitarım için uygun mu?',details:'Evde çalışacağım.'};
    await act(owner.token,{type:'question',question:{...question,photo:'invalid'}},400);
    const result = await act(owner.token,{type:'question',question:{...question,photo}});
    const post = result.state.posts[0];
    assert.equal(post.brand,'Özel Marka');
    assert.equal(post.photo,undefined);
    const reply = await act(member.token,{type:'entry',postId:post.id,entry:{text:'Sap detayı',photo}});
    const entry = reply.state.posts[0].entries[0];
    for(const path of [post.image,entry.image]){
      const response=await fetch(service.base+path);
      assert.equal(response.headers.get('content-type'),'image/jpeg');
      const meta=await sharp(Buffer.from(await response.arrayBuffer())).metadata();
      assert.equal(meta.width,64);
      assert.equal(meta.exif,undefined);
    }
    await act(member.token,{type:'account',op:'delete',code:'SİL'});
    assert.equal((await fetch(service.base+entry.image)).status,404);
    assert.equal((await fetch(service.base+post.image)).status,200);
    await act(owner.token,{type:'account',op:'delete',code:'SİL'});
    assert.equal((await fetch(service.base+post.image)).status,404);
  } finally { await service.close(); }
});

test('ranking deduplicates products and raters and requires three people per criterion and time window', () => {
  const base = { product: 'IŞIK A', category: 'Elektronik', subcategory: 'Telefon', createdAt: 100, votes: {} };
  const entries = [
    { ...base, ratings: { a: { at: 110, scores: { Pil: 1 } }, b: { at: 110, scores: { Pil: 6 } } } },
    { ...base, product: 'ışık  a', createdAt: 120, ratings: {
      a: { at: 130, scores: { Pil: 9 } }, c: { at: 130, scores: { Pil: 6 } }, d: { at: 130, scores: { Kamera: 6 } },
    } },
  ];
  assert.equal(rankProducts(entries, 105, 'Pil')[0].average, 7);
  assert.equal(rankProducts(entries, 105, 'Pil')[0].count, 3);
  assert.equal(rankProducts(entries, 115, 'Pil').length, 0);
  assert.equal(rankProducts(entries, 105, 'Kamera').length, 0);
  assert.equal(parsePrice('4.299,90'), 4299.9);
  assert.equal(parsePrice('4299.90'), 4299.9);
  assert.ok(Number.isNaN(parsePrice('4,299,90')));
});
