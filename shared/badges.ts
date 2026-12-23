import type { Category, PublicProfile } from './model.ts';

export type CategoryTier = 'bronze' | 'silver' | 'gold';
export type TrustBadgeId = 'experience' | 'alternative' | 'price' | 'helper' | 'pioneer';

export type FeaturedBadge =
  | { kind: 'category'; category: Category }
  | { kind: 'trust'; id: TrustBadgeId };

export type BadgeProgress = {
  current: number;
  target: number;
  earned: boolean;
};

export type ResolvedCardBadge =
  | { kind: 'category'; category: Category; tier: CategoryTier }
  | { kind: 'trust'; id: TrustBadgeId };

export type CategoryTierSpec = {
  tier: CategoryTier;
  label: string;
  role: string;
  answers: number;
  people: number;
};

export const CATEGORY_TIERS: readonly CategoryTierSpec[] = [
  { tier: 'bronze', label: 'Bronz', role: 'Rehber', answers: 3, people: 3 },
  { tier: 'silver', label: 'Gümüş', role: 'Uzman', answers: 10, people: 8 },
  { tier: 'gold', label: 'Altın', role: 'Usta', answers: 25, people: 20 },
] as const;

export const CATEGORY_TIER_BY_ID: Record<CategoryTier, CategoryTierSpec> = {
  bronze: CATEGORY_TIERS[0],
  silver: CATEGORY_TIERS[1],
  gold: CATEGORY_TIERS[2],
};

export const CATEGORY_TIER_RANK: Record<CategoryTier, number> = {
  bronze: 1,
  silver: 2,
  gold: 3,
};

export const TRUST_BADGE_IDS: readonly TrustBadgeId[] = [
  'experience',
  'alternative',
  'price',
  'helper',
  'pioneer',
] as const;

export const TRUST_BADGE_TARGETS: Record<TrustBadgeId, number> = {
  experience: 1,
  alternative: 3,
  price: 5,
  helper: 5,
  pioneer: 1,
};

export const TRUST_BADGE_META: Record<
  TrustBadgeId,
  {
    id: TrustBadgeId;
    title: string;
    howToEarn: string;
    shortSummary: string;
  }
> = {
  experience: {
    id: 'experience',
    title: 'Gerçek Deneyimci',
    howToEarn: 'Satın alma sonrası deneyim notu veya 30 günlük değerlendirme paylaş.',
    shortSummary: 'Gerçek kullanım deneyimi paylaştı',
  },
  alternative: {
    id: 'alternative',
    title: 'Muadil Avcısı',
    howToEarn: 'Önerdiğin muadil soru sahibince seçilsin veya 3 faydalı muadil öner.',
    shortSummary: 'Topluluğa güçlü muadil önerdi',
  },
  price: {
    id: 'price',
    title: 'Fiyat Dedektifi',
    howToEarn: 'En az 5 farklı üründe topluluk fiyat doğrulaması yap.',
    shortSummary: '5+ üründe fiyat doğruladı',
  },
  helper: {
    id: 'helper',
    title: 'Kararsız Dostu',
    howToEarn: 'En az 5 farklı soruya erken oy veya yorumla yol göster.',
    shortSummary: '5+ soruda ilk yol gösterenlerden oldu',
  },
  pioneer: {
    id: 'pioneer',
    title: 'Erken Katılımcı',
    howToEarn: 'Alfa ve beta döneminde Alınır mı? topluluğuna katıl.',
    shortSummary: 'Alfa / Beta dönemi kurucu üyesi',
  },
};

export function resolveCategoryTier(answers: number, distinctPeople: number): CategoryTier | null {
  if (answers >= 25 && distinctPeople >= 20) return 'gold';
  if (answers >= 10 && distinctPeople >= 8) return 'silver';
  if (answers >= 3 && distinctPeople >= 3) return 'bronze';
  return null;
}

export function nextCategoryTier(tier: CategoryTier | null): CategoryTierSpec | null {
  if (!tier) return CATEGORY_TIERS[0];
  if (tier === 'bronze') return CATEGORY_TIERS[1];
  if (tier === 'silver') return CATEGORY_TIERS[2];
  return null;
}

export function isValidTrustBadgeId(value: unknown): value is TrustBadgeId {
  return typeof value === 'string' && (TRUST_BADGE_IDS as readonly string[]).includes(value);
}

export function hasEarnedFeaturedBadge(
  person: Pick<PublicProfile, 'categoryBadges' | 'trustBadges'> | undefined,
  badge: FeaturedBadge | null | undefined,
): boolean {
  if (!person || !badge) return false;
  if (badge.kind === 'category') return Boolean(person.categoryBadges?.[badge.category]);
  if (badge.kind === 'trust') return Boolean(person.trustBadges?.includes(badge.id));
  return false;
}

export function sameFeaturedBadge(
  a: FeaturedBadge | null | undefined,
  b: FeaturedBadge | null | undefined,
): boolean {
  if (!a || !b) return false;
  if (a.kind !== b.kind) return false;
  return a.kind === 'category'
    ? b.kind === 'category' && a.category === b.category
    : b.kind === 'trust' && a.id === b.id;
}

/**
 * Picks at most one clean badge to display on a comment or alternative card:
 * 1. Category expertise badge matching the post's category (Bronze / Silver / Gold)
 * 2. Otherwise the member's selected featured badge (if currently earned)
 * 3. Otherwise null (no visual clutter)
 */
export function resolveCardBadge(
  person: Pick<PublicProfile, 'categoryBadges' | 'trustBadges' | 'featuredBadge'> | undefined,
  postCategory?: Category,
): ResolvedCardBadge | null {
  if (!person) return null;
  if (postCategory) {
    const tier = person.categoryBadges?.[postCategory];
    if (tier) return { kind: 'category', category: postCategory, tier };
  }
  const featured = person.featuredBadge;
  if (!featured || !hasEarnedFeaturedBadge(person, featured)) return null;
  if (featured.kind === 'category') {
    const tier = person.categoryBadges?.[featured.category];
    return tier ? { kind: 'category', category: featured.category, tier } : null;
  }
  return { kind: 'trust', id: featured.id };
}
