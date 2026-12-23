import { AppState, Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import type { Audience, ConsultationHours, Post } from '../../../shared/model';
import { editablePrice } from '../../i18n/locale';
import type { PickedPhoto } from '../../components/PhotoField';

function questionDraft(existing?:Post) {
  return {
    product:existing?.product ?? '', brand:existing?.brand ?? '', priceText:existing ? editablePrice(existing.price) : '',
    category:existing?.category, subcategory:existing?.subcategory ?? '',
    duel:!!existing?.contender, secondName:existing?.contender?.product ?? '', secondBrand:existing?.contender?.brand ?? '',
    secondPrice:existing?.contender ? editablePrice(existing.contender.price) : '', secondSpecs:existing?.contender?.specs ?? '',
    question:existing?.question ?? '', details:existing?.details ?? '', specs:existing?.specs ?? '',
    priceInfo:existing?.priceInfo ?? {}, secondPriceInfo:existing?.contender?.priceInfo ?? {},
    url:existing?.url ?? '', image:existing?.image?.startsWith('https:') ? existing.image : '',
    audience:existing?.audience ?? {} as Audience, filter:false,
    consultationHours:undefined as ConsultationHours|undefined, showConsultation:false,
    extras:!!(existing?.specs || existing?.url || existing?.contender?.specs),
    photos:[] as PickedPhoto[], secondPhotos:[] as PickedPhoto[],
    step:(existing?'question':'product') as 'product'|'question',
    submissionId:'',
  };
}

type Draft = ReturnType<typeof questionDraft>;
type Snapshot = { version:1; draft:Draft|null };
const deletedOwners=new Set<string>();
const writes=new Map<string,Promise<void>>();

function storedPhotos(photos:PickedPhoto[]) {
  return photos.map(({data,mimeType})=>({data,mimeType,uri:''}));
}

function draftHasContent(draft:Draft) {
  return !!(draft.product || draft.priceText || draft.category || draft.secondName || draft.secondPrice ||
    draft.question || draft.details || draft.specs || draft.secondSpecs || draft.url || draft.image ||
    draft.photos.length || draft.secondPhotos.length || draft.duel || draft.consultationHours || Object.values(draft.audience).some(Boolean) ||
    Object.values(draft.priceInfo).some(Boolean)||Object.values(draft.secondPriceInfo).some(Boolean));
}

let browserDatabase:Promise<IDBDatabase>|undefined;
function browserStorage() {
  return browserDatabase ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('alinir-mi.question-drafts',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  }).catch(error=>{browserDatabase=undefined;throw error;});
}

async function read(owner:string):Promise<Snapshot|undefined> {
  await writes.get(owner)?.catch(()=>{});
  if(Platform.OS==='web') {
    const database=await browserStorage();
    return new Promise((resolve,reject)=>{
      const request=database.transaction('drafts').objectStore('drafts').get(owner);
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  }
  const directory=new Directory(Paths.document,'question-drafts');
  for(const file of [new File(directory,owner+'.json'),new File(directory,owner+'.previous')]) {
    if(!file.exists)continue;
    try { return JSON.parse(await file.text()); } catch { /* Try the last complete write. */ }
  }
}

async function write(owner:string,snapshot:Snapshot) {
  if(snapshot.draft&&deletedOwners.has(owner))return;
  if(Platform.OS==='web') {
    const database=await browserStorage();
    return new Promise<void>((resolve,reject)=>{
      const transaction=database.transaction('drafts','readwrite');
      const store=transaction.objectStore('drafts');
      if(snapshot.draft)store.put(snapshot,owner);
      else store.delete(owner);
      transaction.oncomplete=()=>resolve();
      transaction.onabort=()=>reject(transaction.error);
    });
  }
  const directory=new Directory(Paths.document,'question-drafts');
  directory.create({idempotent:true,intermediates:true});
  const file=new File(directory,owner+'.json');
  const backup=new File(directory,owner+'.previous');
  const next=new File(directory,owner+'.pending');
  if(!snapshot.draft) {
    for(const item of [next,backup,file]) if(item.exists)item.delete();
    return;
  }
  await next.write(JSON.stringify(snapshot));
  if(file.exists) {
    if(backup.exists)backup.delete();
    await file.move(backup);
  }
  await next.move(new File(directory,owner+'.json'));
  if(backup.exists)backup.delete();
}

function queueWrite(owner:string,snapshot:Snapshot) {
  const previous=writes.get(owner)??Promise.resolve();
  const pending=previous.catch(()=>{}).then(()=>write(owner,snapshot)).finally(()=>{
    if(writes.get(owner)===pending)writes.delete(owner);
  });
  writes.set(owner,pending);
  return pending;
}

export async function deleteQuestionDraft(owner:string) {
  deletedOwners.add(owner);
  try { await queueWrite(owner,{version:1,draft:null}); } catch { /* Account deletion already succeeded. */ }
}

function restorePhotos(photos:PickedPhoto[]) {
  return photos.map(photo=>({...photo,uri:'data:'+(photo.mimeType || 'image/jpeg')+';base64,'+photo.data}));
}

export function useQuestionDraft(owner:string|undefined, existing?:Post) {
  const [draft,setDraft]=useState(()=>questionDraft(existing));
  const [ready,setReady]=useState(!owner);
  const [status,setStatus]=useState<'saved'|'failed'|''>('');
  const [restored,setRestored]=useState(false);
  const current=useRef(draft);
  const timer=useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending=useRef<Promise<void>>(Promise.resolve());
  const version=useRef(0);

  function persist() {
    if(timer.current) {
      clearTimeout(timer.current);
      timer.current=undefined;
    }
    if(!owner)return Promise.resolve();
    const value=current.current;
    const revision=++version.current;
    pending.current=pending.current.then(async()=>{
      if(revision!==version.current)return;
      try {
        await queueWrite(owner,{version:1,draft:draftHasContent(value) ? {
          ...value,photos:storedPhotos(value.photos),secondPhotos:storedPhotos(value.secondPhotos),
        } : null});
        if(revision===version.current)setStatus(draftHasContent(value)?'saved':'');
      } catch {
        if(revision===version.current)setStatus('failed');
      }
    });
    return pending.current;
  }

  function update(patch:Partial<Draft>) {
    current.current={...current.current,...patch};
    setDraft(current.current);
    if(!owner)return;
    if(timer.current)clearTimeout(timer.current);
    if(patch.photos || patch.secondPhotos)void persist();
    else timer.current=setTimeout(()=>void persist(),350);
  }

  async function clear() {
    current.current=questionDraft(existing);
    setDraft(current.current);
    setRestored(false);
    await persist();
  }

  useEffect(()=>{
    if(!owner)return;
    let open=true;
    void read(owner).then(snapshot=>{
      if(!open || snapshot?.version!==1 || !snapshot.draft)return;
      const saved=snapshot.draft;
      current.current={...questionDraft(),...saved,photos:restorePhotos(saved.photos),secondPhotos:restorePhotos(saved.secondPhotos)};
      setDraft(current.current);
      setStatus('saved');
      setRestored(true);
    }).catch(()=>{if(open)setStatus('failed');}).finally(()=>{if(open)setReady(true);});
    const flush=()=>{if(timer.current)void persist();};
    const app=Platform.OS==='web' ? undefined : AppState.addEventListener('change',state=>{if(state!=='active')flush();});
    if(Platform.OS==='web') {
      document.addEventListener('visibilitychange',flush);
      window.addEventListener('pagehide',flush);
    }
    return ()=>{
      open=false;
      flush();
      app?.remove();
      if(Platform.OS==='web') {
        document.removeEventListener('visibilitychange',flush);
        window.removeEventListener('pagehide',flush);
      }
    };
  },[owner]);

  return {draft,ready,status,restored,update,clear,persist};
}
