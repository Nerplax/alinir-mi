import { catalog } from './catalog.ts';
import type { BadgeProgress, CategoryTier, FeaturedBadge, TrustBadgeId } from './badges.ts';
import type { PriceChecks, PriceInfo } from './priceFreshness.ts';

const originalCriteria = {
  Elektronik: {
    Telefon: ['Pil', 'Kamera', 'Performans'],
    Bilgisayar: ['Performans', 'Ekran', 'Taşınabilirlik'],
    Tablet: ['Ekran', 'Pil', 'Kalem desteği'],
    Monitör: ['Görüntü kalitesi', 'Tepki süresi', 'Ergonomi'],
    Kamera: ['Görüntü kalitesi', 'Otomatik odak', 'Taşınabilirlik'],
    Kulaklık: ['Ses kalitesi', 'Konfor', 'Pil'],
  },
  'Giyim ve Aksesuar': {
    Çanta: ['Malzeme', 'Kullanışlılık', 'Tasarım'],
    Ayakkabı: ['Rahatlık', 'Dayanıklılık', 'Tasarım'],
    Giyim: ['Kumaş', 'Kalıp', 'Tasarım'],
  },
  'Kozmetik ve Bakım': {
    'Saç Bakımı': ['Doku', 'Bakım etkisi', 'Kullanım kolaylığı'],
    Makyaj: ['Kalıcılık', 'Uygulama kolaylığı', 'Görünüm'],
    'Cilt Bakımı': ['Doku', 'Kullanım kolaylığı', 'Ambalaj'],
  },
  'Ev ve Mutfak': {
    'Kahve Makinesi': ['Kahve kalitesi', 'Temizlik kolaylığı', 'Hız', 'Tasarım'],
    'Küçük Ev Aleti': ['Performans', 'Temizlik kolaylığı', 'Ses seviyesi'],
    Süpürge: ['Çekiş gücü', 'Ses seviyesi', 'Manevra kolaylığı'],
    Aydınlatma: ['Işık kalitesi', 'Enerji tüketimi', 'Tasarım'],
    Mobilya: ['Malzeme', 'Dayanıklılık', 'Tasarım'],
  },
  'Spor ve Outdoor': {
    'Spor Ekipmanı': ['Dayanıklılık', 'Kullanım kolaylığı', 'Tasarım'],
    Kamp: ['Dayanıklılık', 'Taşınabilirlik', 'Kullanım kolaylığı'],
  },
} as const;

export type Category = keyof typeof catalog;
export const categories = Object.keys(catalog) as Category[];
export const genders = ['Kadın', 'Erkek', 'Başka'] as const;
export const ageGroups = ['18–24', '25–34', '35–44', '45+'] as const;
export type Gender = typeof genders[number];
export type AgeGroup = typeof ageGroups[number];
export type VoteChoice = 'buy' | 'skip';
export const consultationHours = [1,4,24] as const;
export type ConsultationHours = typeof consultationHours[number];
export type ConsultationResult = { first:number; second:number; comparison:boolean };
export const voteReasons = {
  buy: ['Fiyatı iyi','İhtiyacı karşılıyor','Güvenilir seçenek'],
  skip: ['Pahalı','Daha iyi muadili var','Şimdilik beklerdim'],
} as const;
export type VoteReason = typeof voteReasons[VoteChoice][number];

export type Audience = {
  gender?: Gender;
  age?: AgeGroup;
  interest?: Category;
  ownersPreferred?: boolean;
};

export type SearchFilters = {
  keywords?: string; request?: string; category?: Category; sub?: string; brand?: string;
  minPrice?: number; budget?: number; minScore?: number; minRatings?: number; withPhotos?:boolean; features?: string[];
};
export type ReportReceipt = {id:string; reason:string; created:number; status:'pending'|'closed'|'restored'|'acted'; reviewed?:number; read:boolean};
export type DiagnosticDevice = {platform:'android'|'ios'|'web'; system?:string; app?:string; build?:string; model?:string};
export type Profile = {
  id: string;
  name: string;
  username?: string;
  usernameChangedAt?: number;
  pioneer?: boolean;
  featuredBadge?: FeaturedBadge;
  gender?: Gender;
  age?: AgeGroup;
  interests: Category[];
  onboardingPending?: boolean;
  shareDemographics?: boolean;
  saved: string[];
  following?: string[];
  owned?: ProductRef[];
  shortlist?: ProductRef[];
  searches?: { key: string; filters: SearchFilters }[];
  watches?: { item: ProductRef; threshold: number }[];
  avatar?: string;
  notices?: { id: string; postId: string; text: string; read: boolean; actor?:string; createdAt?:number; entryId?:string; product?: ProductRef; kind?: 'decision'|'consultation'; result?:ConsultationResult }[];
  reportHistory?: ReportReceipt[];
  account?: { email: string; provider: 'apple' | 'google' | 'password'; emailVerified?:boolean };
  emailRecoveryReady?: boolean;
  guestBrowseReady?: boolean;
  diagnosticsOptIn?: boolean;
  googleReady?: boolean;
  appleReady?: boolean;
  pushReady?: boolean;
  pushPreferences?: {price:boolean; comment:boolean; consultation?:boolean};
  terms?: { version:string; at:number; language:string };
  blocked?: string[];
};

export type Entry = {
  createdAt?: number;
  id: string;
  authorId: string;
  text: string;
  owns: boolean;
  helpful: string[];
  unhelpful?: string[];
  parentId?: string;
  image?: string;
  images?: string[];
  brand?: string;
  product?: string;
  price?: number;
  url?: string;
};

export type Rating = { scores: Record<string, number>; at: number };
export type Vote = { choice: VoteChoice; at: number; target?: number; reason?: VoteReason; deferred?:{at:number;price:number;note:string} };
export type VoteSummary = {
  buy: number;
  skip: number;
  targetCount: number;
  targetMedian: number | null;
  reasons?: Partial<Record<VoteReason, number>>;
};
export type RatingSummary = {
  count: number;
  average: number | null;
  byCriterion: Record<string, { sum: number; count: number }>;
};
export type ProductRef = { category: Category; subcategory: string; product: string; brand?: string };
export type PhotoSet = { image?: string; images?: string[] };
export const photoLimit = 6;
export function photoPaths(item?: PhotoSet): string[] {
  return item?.images?.length ? item.images : item?.image ? [item.image] : [];
}

export function productTitle({ product, brand }: { product: string; brand?: string }) {
  const name = normalize(product);
  const maker = normalize(brand ?? '');
  return brand && maker && name !== maker && !name.startsWith(maker + ' ') ? `${brand} ${product}` : product;
}

export type PricedProduct = PhotoSet & { product: string; brand?: string; price: number; specs?: string; priceInfo?:PriceInfo; priceChecks?:PriceChecks };
export type Side = 'first' | 'second';
export type Ballot = PhotoSet & { side: Side; reason: string; at: number };
export type PriceRound = { price: number; closedAt: number; votes: Record<string, Vote>; voteSummary?: VoteSummary; priceInfo?:PriceInfo };
export type Decision = { kind: 'bought' | 'passed' | 'alternative' | 'second'; entryId?: string };
export type Post = {
  id: string;
  authorId: string;
  product: string;
  category: Category;
  subcategory: string;
  price: number;
  priceInfo?: PriceInfo;
  priceChecks?: PriceChecks;
  question: string;
  details: string;
  specs: string;
  url?: string;
  image?: string;
  images?: string[];
  brand?: string;
  artwork?: 'headphones';
  contender?: PricedProduct;
  ballots?: Record<string, Ballot>;
  rounds?: PriceRound[];
  audience: Audience;
  createdAt: number;
  votes: Record<string, Vote>;
  voteSummary?: VoteSummary;
  consultation?: { hours:ConsultationHours; endsAt:number; notified?:true };
  entries: Entry[];
  ratings: Record<string, Rating>;
  ratingSummary?: RatingSummary;
  decision?: Decision;
  experience?: string;
  experienceImage?: string;
  experienceImages?: string[];
  purchasedAt?: number;
  monthReview?: PhotoSet & { again: boolean; text: string; at: number };
};

export type GalleryPhoto = { item: ProductRef; image: string; authorId: string };
export type PublicProfile = {
  name: string;
  username?: string;
  helpful: number;
  profileVisible?:false;
  helpfulByCategory?: Partial<Record<Category, { answers: number; reactions: number }>>;
  helpfulBadges?: Category[];
  categoryBadges?: Partial<Record<Category, CategoryTier>>;
  categoryPeople?: Partial<Record<Category, number>>;
  trustBadges?: TrustBadgeId[];
  badgeProgress?: Partial<Record<TrustBadgeId, BadgeProgress>>;
  featuredBadge?: FeaturedBadge;
  avatar?: string;
  gender?: Gender;
  age?: AgeGroup;
};
export type AppState = { photos?: GalleryPhoto[]; posts: Post[]; people: Record<string, PublicProfile>; me: Profile };
type Uploads = { photo?: string; photos?: string[]; removePhoto?: boolean };
export type QuestionInput = Pick<Post, 'product' | 'category' | 'subcategory' | 'price' | 'priceInfo' | 'question' | 'details' | 'specs' | 'url' | 'image' | 'brand' | 'audience' | 'contender'> & Uploads & { consultationHours?:ConsultationHours; contenderPhoto?: string; contenderPhotos?: string[]; keepPhotos?: string[]; keepContenderPhotos?: string[] };
export type EntryInput = Pick<Entry, 'text' | 'owns' | 'product' | 'price' | 'url' | 'brand' | 'parentId'> & Uploads;
export type AccountAction = { type: 'account'; language?: 'tr'|'en'; op: 'register' | 'login' | 'reset' | 'logout' | 'delete' | 'changePassword' | 'googleStart' | 'googleFinish' | 'appleStart' | 'appleFinish' | 'emailVerifyStart' | 'emailVerifyFinish' | 'emailResetStart' | 'emailResetFinish'; email?: string; password?: string; currentPassword?: string; code?: string; name?: string; username?: string; challenge?: string; redirectUri?: string; sendVerifyEmail?: boolean };
export type Action =
  | AccountAction
  | {type:"acceptTerms"; version:string; language:"tr"|"en"}
  | {type:"block"; subject:string; enabled:boolean}
  | {type:"report"; subject:string; reason:string; postId?:string; entryId?:string}
  | { type: 'follow'; postId: string; enabled: boolean }
  | ({ type: 'experience'; postId: string; text: string } & Uploads)
  | ({ type: 'monthReview'; postId: string; purchasedAt: number; again: boolean; text: string } & Uploads)
  | ({ type: 'gallery'; product: ProductRef } & Uploads)
  | { type: 'removeGallery'; image: string }
  | { type: 'readNotices'; noticeId?: string }
  | { type: 'diagnosticsPreference'; enabled:boolean }
  | { type: 'bugReport'; note:string; device?:DiagnosticDevice }
  | { type: 'crashDiagnostic'; owner:string; source:'render'|'runtime'; errorName:string; device:DiagnosticDevice }
  | { type: 'pushDevice'; token?:string; price:boolean; comment:boolean; consultation?:boolean; language:'tr'|'en' }
  | { type: 'question'; question: QuestionInput; submissionId?: string }
  | { type: 'editQuestion'; postId: string; question: QuestionInput }
  | { type: 'deleteQuestion'; postId: string }
  | { type: 'vote'; postId: string; choice: VoteChoice | null; round?: number }
  | { type: 'voteReason'; postId: string; round: number; choice: VoteChoice; reason: VoteReason | null }
  | { type: 'defer'; postId: string; round: number; note: string | null }
  | { type: 'target'; postId: string; round: number; value: number | null; watch?: boolean }
  | { type: 'followSearch'; filters: SearchFilters; enabled: boolean }
  | { type: 'priceWatch'; product: ProductRef; threshold: number | null }
  | { type: 'shortlist'; product: ProductRef; enabled: boolean }
  | { type: 'reprice'; postId: string; round: number; price: number; priceInfo?:PriceInfo }
  | { type: 'confirmPrice'; postId: string; round:number; side:Side; quote:string; enabled:boolean }
  | ({ type: 'ballot'; postId: string; side: Side | null; reason?: string } & Uploads)
  | ({ type: 'owned'; product: ProductRef; enabled: boolean } & Uploads)
  | { type: 'entry'; postId: string; entry: EntryInput }
  | { type: 'helpful'; postId: string; entryId: string }
  | { type: 'entryReaction'; postId: string; entryId: string; reaction: 'helpful' | 'unhelpful' | null }
  | { type: 'rating'; postId: string; scores: Record<string, number> }
  | { type: 'save'; postId: string }
  | { type: 'decision'; postId: string; decision: Decision }
  | { type: 'featuredBadge'; badge: FeaturedBadge | null }
  | { type: 'profile'; photo?:string; removePhoto?:boolean; profile: Pick<Profile, 'name' | 'username' | 'gender' | 'age' | 'interests' | 'shareDemographics'> };

export function subcategories(category: Category) {
  return [...catalog[category].flatMap(group => group.items), 'Diğer'];
}

export function brandsFor(category: Category, subcategory: string) {
  return catalog[category].find(group => group.items.includes(subcategory))?.brands ?? [];
}

export function criteria(category: Category, subcategory: string) {
  const legacy = originalCriteria[category as keyof typeof originalCriteria] as Record<string, readonly string[]> | undefined;
  const scores = legacy?.[subcategory] ?? catalog[category].find(g => g.items.includes(subcategory))?.scores ?? [];
  return ['Fiyat / performans', ...scores];
}

export function audienceLabels(audience: Audience) {
  return [
    audience.gender ? (audience.gender === 'Kadın' ? 'Kadınlar' : audience.gender === 'Erkek' ? 'Erkekler' : 'Başka cinsiyet beyanı') : undefined,
    audience.age ? `${audience.age} yaş` : undefined,
    audience.interest ? `${audience.interest} ilgisi` : undefined,
    audience.ownersPreferred ? 'Kullanıcı deneyimi tercih ediliyor' : undefined,
  ].filter(Boolean);
}

export function canRespond(post: Post, profile: Profile) {
  const { gender, age, interest } = post.audience;
  return post.authorId === profile.id || (
    (!gender || profile.gender === gender)
    && (!age || profile.age === age)
    && (!interest || profile.interests.includes(interest))
  );
}

export function productKey(item: ProductRef) {
  return JSON.stringify([item.category, item.subcategory, normalize(item.brand ?? ''), normalize(item.product)]);
}

export function productsOf(post: Post): ProductRef[] {
  const { category, subcategory, product, brand, contender } = post;
  const first = { category, subcategory, product, brand };
  return contender ? [first, { category, subcategory, product: contender.product, brand: contender.brand }] : [first];
}

export const monthDelay = 30 * 86_400_000;

export function purchasedItem(post: Post): ProductRef | undefined {
  const kind = post.decision?.kind;
  if (kind === 'bought') return productsOf(post)[0];
  if (kind === 'second') return productsOf(post)[1];
  if (kind === 'alternative') {
    const entry = post.entries.find(e => e.id === post.decision?.entryId);
    if (entry?.product) return { category: post.category, subcategory: post.subcategory, product: entry.product, brand: entry.brand };
  }
}

export function reviewDue(post: Post, now = Date.now()) {
  return !!post.purchasedAt && !!purchasedItem(post) && now >= post.purchasedAt + monthDelay;
}

export function summarizeVotes(votes: Record<string, Vote>): VoteSummary {
  const list = Object.values(votes ?? {});
  let buy = 0;
  let skip = 0;
  const targets: number[] = [];
  const reasons: Partial<Record<VoteReason, number>> = {};
  let hasReasons = false;
  for (const v of list) {
    if (v.choice === 'buy') buy++;
    else if (v.choice === 'skip') {
      skip++;
      if (v.target !== undefined) targets.push(v.target);
    }
    if (v.reason) {
      reasons[v.reason] = (reasons[v.reason] ?? 0) + 1;
      hasReasons = true;
    }
  }
  targets.sort((a, b) => a - b);
  const targetCount = targets.length;
  const targetMedian = targetCount ? (targets[Math.floor((targetCount - 1) / 2)] + targets[Math.floor(targetCount / 2)]) / 2 : null;
  return { buy, skip, targetCount, targetMedian, ...(hasReasons ? { reasons } : {}) };
}

export function mergeVoteSummaries(summaries: VoteSummary[]): VoteSummary {
  let buy = 0;
  let skip = 0;
  let targetCount = 0;
  const medians: number[] = [];
  const reasons: Partial<Record<VoteReason, number>> = {};
  let hasReasons = false;
  for (const s of summaries) {
    buy += s.buy;
    skip += s.skip;
    targetCount += s.targetCount;
    if (s.targetCount > 0 && s.targetMedian !== null) {
      for (let i = 0; i < Math.min(s.targetCount, 20); i++) medians.push(s.targetMedian);
    }
    if (s.reasons) {
      for (const [k, v] of Object.entries(s.reasons)) {
        if (!v) continue;
        const rk = k as VoteReason;
        reasons[rk] = (reasons[rk] ?? 0) + v;
        hasReasons = true;
      }
    }
  }
  medians.sort((a, b) => a - b);
  const targetMedian = medians.length
    ? (medians[Math.floor((medians.length - 1) / 2)] + medians[Math.floor(medians.length / 2)]) / 2
    : null;
  return { buy, skip, targetCount, targetMedian, ...(hasReasons ? { reasons } : {}) };
}

export function summarizeRatings(ratings: Record<string, Rating>): RatingSummary {
  const list = Object.values(ratings ?? {});
  const byCriterion: Record<string, { sum: number; count: number }> = {};
  let totalAvgSum = 0;
  for (const r of list) {
    totalAvgSum += ratingAverage(r);
    for (const [label, score] of Object.entries(r.scores)) {
      const entry = (byCriterion[label] ??= { sum: 0, count: 0 });
      entry.sum += score;
      entry.count++;
    }
  }
  return {
    count: list.length,
    average: list.length ? totalAvgSum / list.length : null,
    byCriterion,
  };
}

export function mergeRatingSummaries(summaries: RatingSummary[]): RatingSummary {
  const byCriterion: Record<string, { sum: number; count: number }> = {};
  let count = 0;
  let weightedSum = 0;
  for (const s of summaries) {
    if (!s.count) continue;
    count += s.count;
    if (s.average !== null) weightedSum += s.average * s.count;
    for (const [label, stats] of Object.entries(s.byCriterion)) {
      const entry = (byCriterion[label] ??= { sum: 0, count: 0 });
      entry.sum += stats.sum;
      entry.count += stats.count;
    }
  }
  return {
    count,
    average: count ? weightedSum / count : null,
    byCriterion,
  };
}

export function ratingSummaryOf(source?: { ratings?: Record<string, Rating>; ratingSummary?: RatingSummary }): RatingSummary {
  if (!source) return { count: 0, average: null, byCriterion: {} };
  if (source.ratingSummary) return source.ratingSummary;
  return summarizeRatings(source.ratings ?? {});
}

export function targetSummary(votes: Record<string, Vote>, summary?: VoteSummary) {
  if (summary) return { count: summary.targetCount, median: summary.targetMedian };
  const prices = Object.values(votes ?? {}).flatMap(v => v.choice === 'skip' && v.target !== undefined ? [v.target] : []).sort((a,b) => a-b);
  const count = prices.length;
  const median = count ? (prices[Math.floor((count-1)/2)] + prices[Math.floor(count/2)]) / 2 : null;
  return { count, median };
}

export function participation(post: Post) {
  if (post.contender) return Object.keys(post.ballots ?? {}).length;
  if (post.voteSummary) return post.voteSummary.buy + post.voteSummary.skip;
  return Object.keys(post.votes).length;
}

export function consultationIsOver(post: Pick<Post,'consultation'>, now = Date.now()) {
  return post.consultation !== undefined && post.consultation.endsAt <= now;
}

export function consultationResult(post: Post): ConsultationResult {
  if (post.contender) {
    const ballots = Object.values(post.ballots ?? {});
    const first = ballots.filter(ballot => ballot.side === 'first').length;
    return {first, second:ballots.length-first, comparison:true};
  }
  const {buy,skip} = voteTotals(post);
  return {first:buy, second:skip, comparison:false};
}

export function voteTotals(post: { votes?: Record<string, Vote>; voteSummary?: VoteSummary }) {
  if (post.voteSummary) {
    const { buy, skip } = post.voteSummary;
    const total = buy + skip;
    return { buy, skip, total, percent: total ? Math.round(buy / total * 100) : 0 };
  }
  const votes = Object.values(post.votes ?? {});
  const buy = votes.filter(vote => vote.choice === 'buy').length;
  const total = votes.length;
  return { buy, skip: total - buy, total, percent: total ? Math.round(buy / total * 100) : 0 };
}

const money = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
export function priceLabel(price: number) {
  return `${money.format(price)} TL`;
}

export function parsePrice(value: string) {
  const input = value.trim().replace(/\s/g, '');
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(input)) {
    return Number(input.replace(/\./g, '').replace(',', '.'));
  }
  if (/^\d+(?:[.,]\d{1,2})?$/.test(input)) {
    return Number(input.replace(',', '.'));
  }
  return NaN;
}

export function validPrice(price: number) {
  return Number.isFinite(price) && price >= 0.01 && price <= 100_000_000
    && Math.abs(price * 100 - Math.round(price * 100)) < 0.00001;
}

export function normalize(value: string) {
  return value.trim().toLocaleLowerCase('tr-TR').replace(/ı/g, 'i')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ');
}

export function relativeTime(timestamp: number) {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Az önce';
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} sa önce`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} gün önce`;
  const date = new Date(timestamp);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('tr-TR', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

export function scoreLabel(score: number) {
  return score.toFixed(1).replace('.', ',');
}

export function ratingAverage(rating: Rating) {
  const values = Object.values(rating.scores);
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function rankProducts(posts: Post[], since: number, criterion?: string) {
  const products = new Map<string, { post: Post; people: Map<string, Rating>; votes: Map<string, Vote> }>();
  for (const post of posts) {
    if (post.contender) continue;
    const key = productKey(post);
    const item = products.get(key) ?? { post, people: new Map<string, Rating>(), votes: new Map<string, Vote>() };
    if (post.createdAt > item.post.createdAt) item.post = post;
    for (const [user, rating] of Object.entries(post.ratings)) {
      if (rating.at >= since && (!criterion || rating.scores[criterion] !== undefined)
        && rating.at > (item.people.get(user)?.at ?? 0)) item.people.set(user, rating);
    }
    for (const [user, vote] of Object.entries(post.votes)) {
      if (vote.at >= since && vote.at > (item.votes.get(user)?.at ?? 0)) item.votes.set(user, vote);
    }
    products.set(key, item);
  }
  return [...products.values()].flatMap(({ post, people, votes }) => {
    if (people.size < 3) return [];
    const sum = [...people.values()].reduce((total, rating) => total + (
      criterion ? rating.scores[criterion] : ratingAverage(rating)
    ), 0);
    const buy = [...votes.values()].filter(vote => vote.choice === 'buy').length;
    return [{
      post,
      count: people.size,
      average: sum / people.size,
      rank: (sum + 3 * 7) / (people.size + 3),
      buyShare: votes.size ? (buy + 1) / (votes.size + 2) : 0,
    }];
  });
}
