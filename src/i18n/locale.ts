import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useSyncExternalStore } from 'react';
import { english as messages } from './messages-en';
import { english as catalog } from '../../shared/catalog-en';
import { parsePrice as parseTurkishPrice, relativeTime as turkishTime, audienceLabels as turkishAudience, purchasedItem, productTitle, type Audience, type Post, type SearchFilters } from '../../shared/model';
import { parseBudget as readBudget } from '../../shared/products';

type Language = 'tr' | 'en';
export type LanguageMode = Language | 'auto';
const key = 'alinir-mi.language';
const listeners = new Set<()=>void>();
const modes = ['auto','tr','en'] as const;
let country = '';
function deviceLanguage(): Language {
  const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions();
  if (country) return country === 'TR' ? 'tr' : 'en';
  if (timeZone && !['UTC','Etc/UTC','GMT'].includes(timeZone)) return ['Europe/Istanbul','Asia/Istanbul','Turkey'].includes(timeZone) ? 'tr' : 'en';
  const tag = (Platform.OS === 'web' ? globalThis.navigator?.language : locale) || locale;
  const region = tag.match(/[-_]([A-Za-z]{2})(?:$|[-_])/i)?.[1];
  return (region ? region.toUpperCase()==='TR' : /^tr\b/i.test(tag)) ? 'tr' : 'en';
}
function readMode(): LanguageMode {
  try {
    const value = Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) : SecureStore.getItem(key);
    return modes.find(m=>m===value) ?? 'auto';
  } catch { return 'auto'; }
}
let mode = readMode();
let language = mode === 'auto' ? deviceLanguage() : mode;
function refresh() {
  language = mode === 'auto' ? deviceLanguage() : mode;
  for (const listener of listeners) listener();
}
export function updateCountry(value: unknown) {
  const next = typeof value === 'string' && /^[A-Z]{2}$/.test(value) ? value : '';
  if (country !== next) { country = next; refresh(); }
}
export function chooseLanguage(next: LanguageMode) {
  mode = next;
  refresh();
  try {
    if (Platform.OS === 'web') globalThis.localStorage.setItem(key,next);
    else SecureStore.setItem(key,next);
  } catch { /* The selection still applies for this session. */ }
}
const subscribe = (fn:()=>void) => { listeners.add(fn); return ()=>{listeners.delete(fn);}; };
const snapshot = ()=>mode+':'+language;
export function useLanguage() {
  useSyncExternalStore(subscribe,snapshot,snapshot);
  return { mode, language };
}
export function useDeviceLanguage() {
  const {language} = useLanguage();
  useEffect(()=>{
    if (Platform.OS === 'web') document.documentElement.lang = language;
  },[language]);
  useEffect(()=>{
    const changed = (e:StorageEvent)=>{ if (e.key===key || e.key===null) {mode=readMode();refresh();} };
    if (Platform.OS === 'web') {
      window.addEventListener('storage',changed);
      window.addEventListener('focus',refresh);
      window.addEventListener('languagechange',refresh);
      return ()=>{window.removeEventListener('storage',changed); window.removeEventListener('focus',refresh); window.removeEventListener('languagechange',refresh);};
    }
    const sub = AppState.addEventListener('change',s=>{if(s==='active')refresh();});
    return ()=>sub.remove();
  },[]);
}
export const currentLanguage = ()=>language;
export function t(value: string) {
  if (language==='tr') return value;
  const clean=value.trim();
  const translated=Object.hasOwn(messages,clean) ? messages[clean] : Object.hasOwn(catalog,clean) ? catalog[clean] : undefined;
  return translated===undefined ? value : value.replace(clean,()=>translated);
}
export function msg(key:string,...values:(string|number|undefined)[]) {
  return t(key).replace(/\{(\d+)\}/g,(_,i:string)=>String(values[Number(i)] ?? ''));
}
export const displayName = (name?:string)=>name==='Yeni üye'?t('Yeni üye'):name ?? '';
export const handleLabel = (person?: { name?: string; username?: string }, fallback?: string) =>
  person?.username ? `@${person.username}` : displayName(person?.name ?? fallback);
const numbers = {tr:new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2}),en:new Intl.NumberFormat('en-US',{maximumFractionDigits:2})};
export const priceLabel = (n:number)=>language==='tr' ? numbers.tr.format(n)+' TL' : 'TRY '+numbers.en.format(n);
export const scoreLabel = (n:number)=>language==='tr' ? n.toFixed(1).replace('.',',') : n.toFixed(1);
export const editablePrice = (n:number)=>language==='tr' ? String(n).replace('.',',') : String(n);
export const parsePrice = (s:string)=>language==='en' && /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(s.trim()) ? Number(s.trim().replace(/,/g,'')) : parseTurkishPrice(s);
export const parseBudget = (s:string)=>readBudget(s,parsePrice);
export const dateLabel = (n:number)=>new Date(n).toLocaleDateString(language==='tr'?'tr-TR':'en-US');
export function dateTimeLabel(n: number) {
  const localeTag = language === 'tr' ? 'tr-TR' : 'en-US';
  const date = new Date(n);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleString(localeTag, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  });
}
export function relativeTime(n:number) {
  if(language==='tr')return turkishTime(n);
  const diff = Math.max(0, Date.now() - n);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes + 'm ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' hour' + (hours === 1 ? '' : 's') + ' ago';
  const days = Math.floor(hours / 24);
  if (days < 30) return days + ' day' + (days === 1 ? '' : 's') + ' ago';
  const date = new Date(n);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
export function audienceLabels(a:Audience) {
  if(language==='tr')return turkishAudience(a).filter((v):v is string=>typeof v==='string');
  return [a.gender && t(a.gender==='Kadın'?'Kadınlar':a.gender==='Erkek'?'Erkekler':'Başka cinsiyet beyanı'),a.age && 'Ages '+a.age,a.interest && 'Interested in '+t(a.interest),a.ownersPreferred && 'Owner experiences preferred'].filter((v):v is string=>typeof v==='string');
}
export function searchLabel(f:SearchFilters) {
  return [f.keywords,f.request,t(f.sub || f.category || ''),f.brand,...(f.features ?? []),f.minPrice && priceLabel(f.minPrice)+' '+t('ve üzeri'),f.budget && priceLabel(f.budget)+' '+t('ve altı'),f.minScore && f.minScore+t('/10 ve üzeri'),
    f.minRatings && msg('{0}+ değerlendirme',f.minRatings),f.withPhotos && t('Fotoğraflı')].filter(Boolean).join(' · ');
}
export function systemMessage(value:string) {
  if(language==='tr')return value;
  const validation=/^(.+) alanını kontrol et \(en fazla (\d+) karakter\)\.$/.exec(value);
  if(validation)return 'Check '+t(validation[1])+' (maximum '+validation[2]+' characters).';
  const usernameWait=/^Kullanıcı adını 14 günde bir değiştirebilirsin\. Yeni değişiklik için (\d+) gün kaldı\.$/.exec(value);
  if(usernameWait)return `You can change your username once every 14 days. ${usernameWait[1]} days remaining before the next change.`;
  return t(value);
}
export function decisionLabel(post?: Post) {
  if (!post?.decision) return undefined;
  if (post.decision.kind === 'passed') return t('Satın almaktan vazgeçildi');
  const item = purchasedItem(post);
  return item ? msg('{0} alındı',productTitle(item)) : undefined;
}

export function notification(value:string) {
  if(language==='tr')return value;
  for(const prefix of ['Takip ettiğin aramaya uygun ürün:', 'Kullandığın ürün hakkında yeni soru:', 'Bir ay sonra:', 'Takip ettiğin soruya yeni yorum:', 'Yorumuna yeni yanıt:']) {
    if(value.startsWith(prefix+' '))return t(prefix)+value.slice(prefix.length);
  }
  for(const join of [' hedef fiyatına ulaştı · ',' için yeni fiyat: ',' için yeni muadil: ',' için satın alma kararı paylaşıldı.']) {
    const at=value.lastIndexOf(join);
    if(at<0)continue;
    let rest=value.slice(at+join.length);
    if(join.includes('fiyat')) rest=rest.replace(/^(\d[\d.,]*) TL/,(_,s:string)=>priceLabel(parseTurkishPrice(s))).replace(/\. Oylama yeniden açıldı\.$/,'. Voting has reopened.');
    return value.slice(0,at)+t(join)+rest;
  }
  return t(value);
}
