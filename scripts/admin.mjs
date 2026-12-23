import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from '../server/api.mjs';

const args=process.argv.slice(2);
const preview=join(tmpdir(),'alinirmi-013-local-preview.sqlite');
const local=fileURLToPath(new URL('../.data/alinir-mi.sqlite',import.meta.url));
const path=args.find(arg=>!arg.startsWith('--'))??process.env.ALINIR_DB_PATH??(args.includes('--preview')&&existsSync(preview)?preview:local);
if(!existsSync(path))throw Error('Mevcut veritabanı dosyasının yolunu ver.');
const port=4389;
const origin='http://127.0.0.1:'+port;
const sessionDir=process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'AlinirMi');
const sessionFile=sessionDir&&join(sessionDir,'operator-session.txt');
const openPanel=()=>{
  if(args.includes('--open')&&process.platform==='win32'){
    execFile('rundll32.exe',['url.dll,FileProtocolHandler',origin+'/admin'],{windowsHide:true},()=>{});
  }
};
const show=(password)=>{
  console.log(origin+'/admin');
  console.log('Kullanıcı adı   operator');
  console.log('Bu oturumun parolası   '+password);
};
function savedKey() {
  try {
    const value=sessionFile&&readFileSync(sessionFile,'utf8').trim();
    return value&&/^[a-f0-9]{64}$/.test(value)?value:undefined;
  }catch {return undefined;}
}
const existing=savedKey();
if(existing) {
  const response=await fetch(origin+'/admin',{
    headers:{Authorization:'Basic '+Buffer.from('operator:'+existing).toString('base64')},signal:AbortSignal.timeout(1_500),
  }).catch(()=>undefined);
  if(response?.ok) {
    await response.body?.cancel();
    if(args.includes('--session-file')) console.log(origin+'/admin');
    else show(existing);
    openPanel();
    process.exit(0);
  }
}
const key=randomBytes(32).toString('hex');
const api=createApi(path,{admin:{key,origin},pushTransport:null,mailTransport:null});
api.listen(port,'127.0.0.1',()=>{
  if(args.includes('--session-file')&&sessionDir&&sessionFile) {
    mkdirSync(sessionDir,{recursive:true,mode:0o700});
    writeFileSync(sessionFile,key+'\n',{mode:0o600});
    process.once('exit',()=>{
      if(savedKey()===key)unlinkSync(sessionFile);
    });
    console.log(origin+'/admin');
  } else {
    show(key);
  }
  openPanel();
});
