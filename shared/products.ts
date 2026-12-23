import {
  mergeRatingSummaries,
  mergeVoteSummaries,
  normalize,
  parsePrice,
  participation,
  photoPaths,
  productKey,
  productTitle,
  productsOf,
  purchasedItem,
  summarizeRatings,
  summarizeVotes,
  validPrice,
  voteTotals,
} from './model.ts';
import { bilingualPath, featureWords } from './search.ts';
import type { AppState, GalleryPhoto, Post, ProductRef, Rating, RatingSummary, Side, Vote, VoteSummary } from './model.ts';

export type ModelPage = {
  item: ProductRef; key: string; price?: number; priceAt: number;
  pricePost?: {post:Post; side:Side};
  photos: string[]; coverPhoto?:string; specs: string[]; posts: Post[]; purchases: Post[];
  votes: Record<string, Vote>; ratings: Record<string, Rating>;
  voteSummary?: VoteSummary;
  ratingSummary?: RatingSummary;
  reasons: { postId: string; text: string; authorId: string }[];
  duelWins: number; duelVotes: number;
  byPrice: Map<number, Record<string, Vote>>;
  byPriceSummary?: Map<number, VoteSummary>;
};

export function suggestedModels(models:Iterable<ModelPage>, query:string, current?:ProductRef, category?:ProductRef['category'], sub?:string) {
  const compact=(value:string)=>normalize(value).replace(/[^\p{L}\p{N}]/gu,'');
  const term=compact(query);
  if(term.length<3)return [];
  const selected=current&&productKey(current);
  return [...models].flatMap(model=>{
    const item=model.item;
    if(model.key===selected || (category&&item.category!==category) || (sub&&item.subcategory!==sub))return [];
    const names=[compact(item.product),compact(productTitle(item))];
    const rank=names.includes(term)?0:names.some(name=>name.startsWith(term))?1:names.some(name=>name.includes(term))?2:3;
    return rank<3?[{model,rank}]:[];
  }).sort((a,b)=>a.rank-b.rank || b.model.posts.length-a.model.posts.length || b.model.priceAt-a.model.priceAt)
    .slice(0,3).map(match=>match.model);
}

export function modelIndex(state: Pick<AppState, 'posts' | 'photos'>) {
  const models = new Map<string, ModelPage>();
  const covers = new Map<string,{score:number;at:number}>();
  const compactVotes = new Map<string, VoteSummary[]>();
  const compactRatings = new Map<string, RatingSummary[]>();
  const compactByPrice = new Map<string, Map<number, VoteSummary[]>>();
  function model(item: ProductRef) {
    const key = productKey(item);
    let page = models.get(key);
    if (!page) {
      page = { item, key, priceAt: 0, photos: [], specs: [], posts: [], purchases: [], votes: {}, ratings: {}, reasons: [], duelWins: 0, duelVotes: 0, byPrice: new Map() };
      models.set(key, page);
    }
    return page;
  }
  function photo(page: ModelPage, image?: string) {
    if (image && !page.photos.includes(image)) page.photos.push(image);
  }
  function mention(page: ModelPage, post: Post, price: number, at: number, images: string[], side?:Side) {
    if (!page.posts.includes(post)) page.posts.push(post);
    if (at >= page.priceAt) { page.price = price; page.priceAt = at; page.pricePost=side ? {post,side} : undefined; }
    for (const image of images) photo(page,image);
  }
  function cover(page: ModelPage, post: Post, image?:string) {
    if (!image) return;
    const voters = post.contender
      ? participation(post)
      : post.voteSummary
        ? post.voteSummary.buy + post.voteSummary.skip + (post.rounds ?? []).reduce((s, r) => s + (r.voteSummary ? r.voteSummary.buy + r.voteSummary.skip : Object.keys(r.votes).length), 0)
        : new Set([
            ...Object.keys(post.votes), ...(post.rounds ?? []).flatMap(round => Object.keys(round.votes)),
          ]).size;
    const ratingCount = post.ratingSummary?.count ?? Object.keys(post.ratings).length;
    const score = voters+ratingCount+post.entries.length+post.entries.reduce((sum,entry)=>sum+entry.helpful.length,0);
    const current = covers.get(page.key);
    if (!current || score > current.score || (score === current.score && post.createdAt > current.at)) {
      page.coverPhoto = image;
      covers.set(page.key,{score,at:post.createdAt});
    }
  }
  for (const post of state.posts) {
    const refs = productsOf(post);
    const primary = model(refs[0]);
    mention(primary, post, post.price, post.rounds?.at(-1)?.closedAt ?? post.createdAt, photoPaths(post),'first');
    cover(primary,post,photoPaths(post)[0]);
    if (post.specs && !primary.specs.includes(post.specs)) primary.specs.push(post.specs);
    if (post.contender) {
      const other = model(refs[1]);
      mention(other, post, post.contender.price, post.createdAt, photoPaths(post.contender),'second');
      cover(other,post,photoPaths(post.contender)[0]);
      if (post.contender.specs && !other.specs.includes(post.contender.specs)) other.specs.push(post.contender.specs);
      for (const [id, ballot] of Object.entries(post.ballots ?? {})) {
        const chosen = ballot.side === 'first' ? primary : other;
        primary.duelVotes++; other.duelVotes++; chosen.duelWins++;
        for (const image of photoPaths(ballot)) photo(chosen,image);
        if (ballot.reason) chosen.reasons.push({ postId: post.id, text: ballot.reason, authorId: id });
      }
    } else {
      for (const round of [...(post.rounds ?? []), post]) {
        const votes = primary.byPrice.get(round.price) ?? {};
        for (const [id,v] of Object.entries(round.votes)) if (!votes[id] || v.at > votes[id].at) votes[id] = v;
        primary.byPrice.set(round.price, votes);
        if (round.voteSummary) {
          let priceMap = compactByPrice.get(primary.key);
          if (!priceMap) { priceMap = new Map(); compactByPrice.set(primary.key, priceMap); }
          const arr = priceMap.get(round.price) ?? [];
          arr.push(round.voteSummary);
          priceMap.set(round.price, arr);
        }
      }
      for (const [id,v] of Object.entries(post.votes)) if (!primary.votes[id] || v.at > primary.votes[id].at) primary.votes[id] = v;
      for (const [id,r] of Object.entries(post.ratings)) if (!primary.ratings[id] || r.at > primary.ratings[id].at) primary.ratings[id] = r;
      if (post.voteSummary) {
        const arr = compactVotes.get(primary.key) ?? [];
        arr.push(post.voteSummary);
        compactVotes.set(primary.key, arr);
      }
      if (post.ratingSummary) {
        const arr = compactRatings.get(primary.key) ?? [];
        arr.push(post.ratingSummary);
        compactRatings.set(primary.key, arr);
      }
    }
    for (const e of post.entries) {
      if (!e.product && post.contender) continue; // A comparison comment can refer to either model.
      const page = e.product ? model({ ...refs[0], product: e.product, brand: e.brand }) : primary;
      if (e.product && e.price !== undefined) mention(page, post, e.price, e.createdAt ?? post.createdAt, photoPaths(e));
      else for (const image of photoPaths(e)) photo(page,image);
      if (e.text) page.reasons.push({ postId: post.id, authorId: e.authorId, text: e.text });
    }
    const bought = purchasedItem(post);
    if (bought) {
      const page = model(bought);
      page.purchases.push(post);
      for (const image of [...photoPaths({image:post.experienceImage,images:post.experienceImages}),...photoPaths(post.monthReview)]) photo(page,image);
    }
  }
  for (const p of state.photos ?? []) photo(model(p.item), p.image);
  for (const page of models.values()) {
    if (page.coverPhoto) page.photos = [page.coverPhoto, ...page.photos.filter(path => path !== page.coverPhoto)];
    const vList = compactVotes.get(page.key);
    if (vList?.length) page.voteSummary = mergeVoteSummaries(vList);
    else if (Object.keys(page.votes).length) page.voteSummary = summarizeVotes(page.votes);
    const rList = compactRatings.get(page.key);
    if (rList?.length) page.ratingSummary = mergeRatingSummaries(rList);
    else if (Object.keys(page.ratings).length) page.ratingSummary = summarizeRatings(page.ratings);
    const bpMap = compactByPrice.get(page.key);
    if (bpMap?.size) {
      page.byPriceSummary = new Map([...bpMap.entries()].map(([price, list]) => [price, mergeVoteSummaries(list)]));
    }
  }
  return models;
}

export function parseBudget(query: string, amount: (s:string)=>number = parsePrice) {
  const normalized = normalize(query);
  const english = /(?:^|\s)(?:(?:under|up to|at most|budget(?: is)?(?: of)?|maximum)\s+(?:try\s*|₺\s*)?|(?:try|₺)\s*)(\d[\d.,]*)(?:\s*(k|thousand)\b)?(?:\s*(?:try|tl|liras?)\b)?/i.exec(normalized)
    ?? /(?:^|\s)(\d[\d.,]*)(?:\s*(k|thousand)\b)?\s*(?:try\b|(?:tl|liras?)\s+(?:or less|or below)|or less)/i.exec(normalized);
  if(english) {
    const max=amount(english[1].replace(/[.,]$/,''))*(english[2]?1000:1);
    if(validPrice(max))return {max,term:(normalized.slice(0,english.index)+' '+normalized.slice(english.index+english[0].length)).trim()};
  }
  const match = /(?:^|\s)(\d[\d.,]*)\s*(bin|k)?\s*(?:₺|tl|lira)(?:['’]?ye|['’]?ya|lik)?(?:\s*(?:ve alti|altinda|altina|alti|kadar))?/i.exec(normalized)
    ?? /(?:^|\s)(\d[\d.,]*)\s*(bin|k)?\s*(?:ve alti|altinda|altina|alti|kadar)/i.exec(normalized)
    ?? /\bbutcem\s*[:=]?\s*(\d[\d.,]*)\s*(bin|k)?\b/i.exec(normalized);
  if (!match) return undefined;
  const max = amount(match[1]) * (match[2] ? 1000 : 1);
  if (!validPrice(max)) return undefined;
  const before = normalized.slice(0,match.index).replace(/\ben fazla\s*$/,'');
  const term = (before+' '+normalized.slice(match.index+match[0].length)).replace(/\b(?:butceyle|butceye|butcem|butce|onerileri|onerisi|oner|ariyorum|icin)\b/g, ' ').trim();
  return { max, term };
}

export function featurePhrases(p: ModelPage) {
  return p.specs.flatMap(s => s.split(/[·;\n|]|,(?!\d)/)).map(s => s.trim()).filter(Boolean);
}

export function positivePhrase(value: string) {
  return !/\b(yok|degil|desteklemez|bulunmuyor|without|no|not)\b/.test(normalize(value));
}

export function budgetModels(models: Iterable<ModelPage>, max: number, term: string) {
  const words = featureWords(term).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  function support(p: ModelPage) {
    const totals = voteTotals(p);
    const reviews = p.purchases.filter(x => x.monthReview);
    const positive = totals.buy + p.duelWins + reviews.filter(x => x.monthReview?.again).length;
    return (positive + 1) / (totals.total + p.duelVotes + reviews.length + 2);
  }
  return [...models].filter(p => {
    if (Number.isFinite(max) && (p.price === undefined || p.price > max)) return false;
    if (!words.length) return true;
    const searchable = [p.item.brand, p.item.product, bilingualPath(p.item.category,p.item.subcategory), ...featurePhrases(p).filter(positivePhrase)];
    const parts = featureWords(searchable.join(' ')).split(/[^\p{L}\p{N}]+/u);
    return words.every(w => parts.some(x => x.startsWith(w)));
  }).sort((a,b) => support(b) - support(a) || (a.price ?? Infinity) - (b.price ?? Infinity) || a.key.localeCompare(b.key));
}

export function modelPhotos(photos: GalleryPhoto[] | undefined, key: string) {
  return (photos ?? []).filter(p => productKey(p.item) === key);
}
