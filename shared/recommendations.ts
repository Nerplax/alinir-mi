import type { Category, ProductRef, SearchFilters } from './model.ts';
import { normalize, priceLabel, ratingSummaryOf, validPrice } from './model.ts';
import { budgetModels, featurePhrases, positivePhrase, type ModelPage } from './products.ts';
import { bilingualPath, categoryPath, featureWords } from './search.ts';

export type Preferences = { budget: number; category?: Category; sub: string; request: string; features: string[] };

export function inCategory(item: ProductRef, category?: Category, sub = '') {
  if (!category) return true;
  return item.category === category && (!sub || categoryPath(category,item.subcategory).split(' › ').includes(sub));
}

export function featureChoices(models: Iterable<ModelPage>, category?: Category, sub = '') {
  const choices = new Set<string>();
  for (const p of models) if (inCategory(p.item,category,sub)) {
    for (const label of featurePhrases(p)) if (label.length <= 55) choices.add(label);
  }
  return [...choices].sort((a,b) => a.localeCompare(b,'tr')).slice(0,12);
}

function canonical(s: string) {
  return featureWords(s).replace(/\bactive noise cancel(?:l)?(?:ing|ation)\b/g,'aktif gurultu engelleme')
    .replace(/\bat least\b/g,'en az').replace(/\bat most\b/g,'en fazla').replace(/(\d),(\d)/g,'$1.$2')
    .replace(/(\d)\s*(gb|tb|mb|mah|hz|inc|inch)\b/g,'$1 $2')
    .replace(/\b(ram|ssd|depolama|bellek)\s*:\s*(\d+(?:\.\d+)?)\s*(gb|tb|mb)\b/g,'$2 $3 $1')
    .replace(/\bbluetooth\s+(?:destekli|baglantili)\b/g,'bluetooth')
    .replace(/\banc\b/g,'aktif gurultu engelleme')
    .replace(/\bbluetoothlu\b/g,'bluetooth').replace(/\bwi[ -]?fi\b/g,'wifi')
    .replace(/\bkulakustu\b/g,'kulak ustu').replace(/\bkulakici\b/g,'kulak ici')
    .replace(/\b(gurultu engelleyici|gurultu onleme)\b/g,'gurultu engelleme');
}

const fillers = new Set('bir ve ile olan olarak olsun sahip istiyorum ariyorum oner onerir misin bana icin tarz tarzda tarzinda ozellikli ozellikleri ozelliklere ozelliklerine kategoride kategorisinde urun urunu model modeli butcem butce kadar ben almak istedigim var renk renkli renginde civari olmasini aradigim tercihim a an the i my is of for to me please want looking with and product products recommend would like some that has are'.split(' '));

function evidenceMatches(page: ModelPage, request: string) {
  const evidence = [page.item.brand ?? '', page.item.product, bilingualPath(page.item.category,page.item.subcategory), ...featurePhrases(page)]
    .filter(positivePhrase).map(canonical);
  const tokens = evidence.flatMap(s => s.match(/[a-z0-9]+(?:\.\d+)?/g) ?? []);
  // Keep the amount, unit and component together so SSD capacity cannot satisfy a RAM request.
  let valid = true;
  const remainder = canonical(request).replace(/\b(?:(en az|en fazla)\s+)?(\d+(?:\.\d+)?)\s+(gb|mb|tb|mah|hz|inc|inch)\b(?:\s+(ram|ssd|depolama|bellek))?/g,
    (_, bound:string | undefined, raw:string, unit:string, component:string | undefined) => {
      const values = evidence.flatMap(s => [...s.matchAll(/\b(\d+(?:\.\d+)?)\s+(gb|mb|tb|mah|hz|inc|inch)\b(?:\s+(ram|ssd|depolama|bellek))?/g)]);
      const ok = values.some(m => m[2] === unit && (!component || component === m[3])
        && (bound === 'en az' ? Number(m[1]) >= Number(raw) : bound === 'en fazla' ? Number(m[1]) <= Number(raw) : Number(m[1]) === Number(raw)));
      valid &&= ok;
      return ' ';
    });
  const wanted = (remainder.match(/[a-z0-9]+(?:\.\d+)?/g) ?? []).filter(w => !fillers.has(w));
  return valid && wanted.every(word => tokens.includes(word));
}

export const sortOptions = ['Önerilen', 'Fiyat artan', 'Fiyat azalan', 'En yüksek puan', 'En yeni fiyat', 'En çok değerlendirme', 'En çok konuşulan'] as const;
export type ModelOrder = typeof sortOptions[number];

export function searchKey(f: SearchFilters) {
  const key=[normalize(f.keywords ?? ''), normalize(f.request ?? ''), f.category ?? '', f.sub ?? '',
    normalize(f.brand ?? ''), f.minPrice ?? null, f.budget ?? null, f.minScore ?? null,
    [...new Set((f.features ?? []).map(normalize))].sort()];
  return JSON.stringify(f.withPhotos||f.minRatings ? [...key,!!f.withPhotos,f.minRatings ?? null] : key);
}

export function searchLabel(f: SearchFilters) {
  return [f.keywords, f.request, f.sub || f.category, f.brand, ...(f.features ?? []),
    f.minPrice && priceLabel(f.minPrice)+' ve üzeri', f.budget && priceLabel(f.budget)+' ve altı',
    f.minScore && f.minScore+'/10 ve üzeri',f.minRatings && f.minRatings+'+ değerlendirme', f.withPhotos && 'Fotoğraflı'].filter(Boolean).join(' · ');
}

export function modelScore(p: ModelPage) {
  return ratingSummaryOf(p).average ?? 0;
}

export function filteredModels(models: Iterable<ModelPage>, f: SearchFilters, order: ModelOrder = 'Önerilen') {
  const pages = budgetModels(models, f.budget ?? Infinity, f.keywords ?? '').filter(p =>
    inCategory(p.item,f.category,f.sub) && (!f.brand || normalize(p.item.brand ?? '') === normalize(f.brand))
    && (!f.minPrice || (p.price !== undefined && p.price >= f.minPrice))
    && (!f.minScore || modelScore(p) >= f.minScore)
    && (!f.minRatings || ratingSummaryOf(p).count >= f.minRatings)
    && (!f.withPhotos || p.photos.length > 0)
    && (!f.request || evidenceMatches(p,f.request))
    && (f.features ?? []).every(label => featurePhrases(p).some(s => canonical(s) === canonical(label)) || evidenceMatches(p,label)));
  if (order === 'Fiyat artan' || order === 'Fiyat azalan') {
    const direction = order === 'Fiyat artan' ? 1 : -1;
    pages.sort((a,b)=>a.price === undefined ? Number(b.price !== undefined) : b.price === undefined ? -1 : direction*(a.price-b.price));
  } else if (order === 'En yüksek puan') pages.sort((a,b)=>modelScore(b)-modelScore(a));
  else if (order === 'En yeni fiyat') pages.sort((a,b)=>b.priceAt-a.priceAt);
  else if (order === 'En çok değerlendirme') pages.sort((a,b)=>ratingSummaryOf(b).count-ratingSummaryOf(a).count||modelScore(b)-modelScore(a));
  else if (order === 'En çok konuşulan') pages.sort((a,b)=>b.reasons.length-a.reasons.length||b.posts.length-a.posts.length);
  return pages;
}

export function recommendModels(models: Iterable<ModelPage>, prefs: Preferences) {
  if (!validPrice(prefs.budget)) return [];
  return filteredModels(models,prefs);
}
