import {
  categories,
  consultationIsOver,
  criteria,
  normalize,
  productKey,
  rankProducts,
  summarizeRatings,
  summarizeVotes,
  validPrice,
  type Action,
  type AppState,
  type Category,
  type Entry,
  type GalleryPhoto,
  type Post,
  type Profile,
  type PublicProfile,
  type SearchFilters,
} from '../../shared/model';
import {
  hasEarnedFeaturedBadge,
  resolveCategoryTier,
  TRUST_BADGE_TARGETS,
  type BadgeProgress,
  type CategoryTier,
  type TrustBadgeId,
} from '../../shared/badges';
import { weeklyHelpfulAnswers } from '../../shared/community';
import { modelIndex } from '../../shared/products';
import { filteredModels, inCategory, searchKey, type ModelOrder } from '../../shared/recommendations';
import { searchQuestions } from '../../shared/search';
import { policyVersion } from '../../shared/policy';
import { slugifyUsernameBase, validateUsername } from '../../shared/username';

const STORAGE_KEY = 'alinir-mi.demo-store.v1';
const DEMO_TOKEN = 'demo-session-token';
const DEMO_REVIEWER_ID = 'demo-reviewer';

const DEMO_ABUSE_RE =
  /(?<![\p{L}\p{N}_])(?:orospu(?:\s+çocu(?:ğ|g)u)?|amına\s*koy(?:ay[ıi]m|im|du[ğg]um)?|amk|aq|siktir(?:\s*git)?|sikik|sikeyim|sikerim|yarrak|yarak|piç(?:\s+kurusu)?|götveren|pezevenk|kahpe|motherfucker|fuck\s+you|nigger|faggot)(?![\p{L}\p{N}_])/iu;

function assertCleanText(...texts: (string | undefined)[]) {
  for (const text of texts) {
    if (text && DEMO_ABUSE_RE.test(text)) {
      throw new Error('Paylaşımın topluluk kurallarına aykırı ifadeler içeriyor. Lütfen düzenleyip tekrar dene.');
    }
  }
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizePhotoInput(raw?: string): string | undefined {
  if (!raw) return undefined;
  if (raw.startsWith('data:') || raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return `data:image/jpeg;base64,${raw}`;
}

function collectPhotos(single?: string, list?: string[], keep?: string[]): string[] | undefined {
  const merged: string[] = [];
  for (const item of keep ?? []) if (item && !merged.includes(item)) merged.push(item);
  for (const item of list ?? (single ? [single] : [])) {
    const uri = normalizePhotoInput(item);
    if (uri && !merged.includes(uri)) merged.push(uri);
  }
  return merged.length ? merged.slice(0, 6) : undefined;
}

type StoredAccount = {
  id: string;
  email: string;
  password: string;
};

type DemoStore = {
  accepted: boolean;
  activeId: string;
  profiles: Record<string, Profile>;
  accounts: StoredAccount[];
  posts: Post[];
  photos: GalleryPhoto[];
};

const SEED_PRODUCT_PHOTOS: Record<string, { image: string; contenderImage?: string }> = {
  'studio-anc': { image: '/demo-products/studio-anc.jpg' },
  'sony-vs-bose': {
    image: '/demo-products/sony-xm5.jpg',
    contenderImage: '/demo-products/bose-qc-ultra.jpg',
  },
  'metro-backpack': { image: '/demo-products/metro-backpack.jpg' },
  'brew-mini': { image: '/demo-products/brew-mini.jpg' },
  'ink-line': { image: '/demo-products/ink-line.jpg' },
  'vista-14': { image: '/demo-products/vista-14.jpg' },
  'trail-2': { image: '/demo-products/trail-2.jpg' },
};

function applySeedPhotos(posts: Post[]) {
  let changed = false;
  for (const post of posts) {
    const spec = SEED_PRODUCT_PHOTOS[post.id];
    if (!spec) continue;
    if (!post.image) {
      post.image = spec.image;
      post.images = [spec.image];
      changed = true;
    }
    if (spec.contenderImage && post.contender && !post.contender.image) {
      post.contender.image = spec.contenderImage;
      post.contender.images = [spec.contenderImage];
      changed = true;
    }
  }
  return changed;
}

function createSeedStore(now = Date.now()): DemoStore {
  const communityMembers: [string, string, string, Category[]][] = [
    ['deniz', 'Deniz K.', 'deniz_k', ['Elektronik', 'Spor ve Outdoor']],
    ['ece', 'Ece A.', 'ece_a', ['Elektronik', 'Giyim ve Aksesuar']],
    ['berk', 'Berk S.', 'berk_s', ['Elektronik']],
    ['nil', 'Nil D.', 'nil_d', ['Kozmetik ve Bakım', 'Giyim ve Aksesuar']],
    ['arda', 'Arda Y.', 'arda_y', ['Spor ve Outdoor', 'Elektronik']],
    ['selin', 'Selin T.', 'selin_t', ['Ev ve Mutfak']],
    ['mert', 'Mert E.', 'mert_e', ['Giyim ve Aksesuar', 'Ev ve Mutfak']],
    ['asli', 'Aslı G.', 'asli_g', ['Elektronik', 'Ev ve Mutfak']],
  ];

  const profiles: Record<string, Profile> = {};
  for (const [id, name, username, interests] of communityMembers) {
    profiles[id] = {
      id,
      name,
      username,
      pioneer: true,
      featuredBadge: id === 'ece' ? { kind: 'category', category: 'Elektronik' } : id === 'berk' ? { kind: 'trust', id: 'alternative' } : { kind: 'trust', id: 'pioneer' },
      interests,
      saved: [],
      following: [],
      owned: [],
      shortlist: [],
      notices: [],
    };
  }

  profiles[DEMO_REVIEWER_ID] = {
    id: DEMO_REVIEWER_ID,
    name: 'İnceleyici',
    username: 'inceleyici',
    pioneer: true,
    featuredBadge: { kind: 'trust', id: 'pioneer' },
    interests: ['Elektronik', 'Ev ve Mutfak'],
    saved: ['studio-anc'],
    following: ['studio-anc'],
    owned: [{ category: 'Elektronik', subcategory: 'Kulaklık', product: 'Studio ANC 2' }],
    shortlist: [],
    notices: [
      {
        id: 'welcome-notice',
        postId: 'studio-anc',
        text: 'Ece A. Studio ANC 2 sorusuna yeni bir deneyim yorumu ekledi.',
        read: false,
        actor: 'ece',
        createdAt: now - 45 * 60_000,
      },
    ],
    account: {
      email: 'demo@alinirmi.app',
      provider: 'password',
      emailVerified: true,
    },
    guestBrowseReady: true,
    terms: { version: policyVersion, at: now, language: 'tr' },
  };

  const authorIds = communityMembers.map(([id]) => id);
  const scoreGrid = (cat: Category, sub: string, base: number, voterIds: string[], at: number) =>
    Object.fromEntries(
      voterIds.map((uid, pos) => [
        uid,
        {
          at,
          scores: Object.fromEntries(
            criteria(cat, sub).map((label, col) => [
              label,
              Math.max(5, Math.min(10, Math.round(base + (((pos + col) % 4) - 1.5) * 0.65))),
            ]),
          ),
        },
      ]),
    );

  const makeSingle = (cfg: {
    id: string;
    authorId: string;
    product: string;
    brand?: string;
    artwork?: 'headphones';
    category: Category;
    subcategory: string;
    price: number;
    question: string;
    details: string;
    specs: string;
    hours: number;
    base: number;
    buyCount: number;
    voterCount: number;
    audience?: Post['audience'];
    targetPrice?: number;
    entries?: Entry[];
    decision?: Post['decision'];
    experience?: string;
    purchasedAt?: number;
    monthReview?: Post['monthReview'];
  }): Post => {
    const createdAt = now - cfg.hours * 3_600_000;
    const voters = authorIds.filter(uid => uid !== cfg.authorId).slice(0, cfg.voterCount);
    const voteTime = createdAt + 900_000;
    const votes = Object.fromEntries(
      voters.map((uid, pos) => {
        const buy = pos < cfg.buyCount;
        return [
          uid,
          {
            choice: (buy ? 'buy' : 'skip') as 'buy' | 'skip',
            at: voteTime + pos * 120_000,
            ...(buy
              ? { reason: pos % 2 === 0 ? ('İhtiyacı karşılıyor' as const) : ('Fiyatı iyi' as const) }
              : {
                  reason: pos % 2 === 0 ? ('Pahalı' as const) : ('Daha iyi muadili var' as const),
                  ...(cfg.targetPrice ? { target: cfg.targetPrice + (pos - cfg.buyCount) * 100 } : {}),
                }),
          },
        ];
      }),
    );
    const ratings = scoreGrid(cfg.category, cfg.subcategory, cfg.base, voters.slice(0, Math.min(5, voters.length)), voteTime);
    return {
      id: cfg.id,
      authorId: cfg.authorId,
      product: cfg.product,
      ...(cfg.brand ? { brand: cfg.brand } : {}),
      ...(cfg.artwork ? { artwork: cfg.artwork } : {}),
      category: cfg.category,
      subcategory: cfg.subcategory,
      price: cfg.price,
      question: cfg.question,
      details: cfg.details,
      specs: cfg.specs,
      audience: cfg.audience ?? {},
      createdAt,
      votes,
      voteSummary: summarizeVotes(votes),
      ratings,
      ratingSummary: summarizeRatings(ratings),
      entries: cfg.entries ?? [],
      ...(cfg.decision ? { decision: cfg.decision } : {}),
      ...(cfg.experience ? { experience: cfg.experience } : {}),
      ...(cfg.purchasedAt ? { purchasedAt: cfg.purchasedAt } : {}),
      ...(cfg.monthReview ? { monthReview: cfg.monthReview } : {}),
    };
  };

  const studioCreated = now - 2 * 3_600_000;
  const metroCreated = now - 5 * 3_600_000;
  const brewCreated = now - 11 * 3_600_000;
  const vistaCreated = now - 36 * 86_400_000;

  const comparisonPost: Post = {
    id: 'sony-vs-bose',
    authorId: 'arda',
    product: 'WH-1000XM5',
    brand: 'Sony',
    category: 'Elektronik',
    subcategory: 'Kulaklık',
    price: 11490,
    question: 'Ofis ve uzun uçuşlar için Sony XM5 mi, Bose QC Ultra mı?',
    details: 'Günde 5-6 saat takılı kalacak. Mikrofon netliği, konfor ve aktif gürültü engelleme arasında hangisi daha dengeli?',
    specs: 'Aktif gürültü engelleme · 30 saat pil · Çoklu cihaz',
    contender: {
      product: 'QuietComfort Ultra',
      brand: 'Bose',
      price: 13490,
      specs: 'Uzamsal ses · 24 saat pil · Katlanabilir gövde',
    },
    audience: {},
    createdAt: now - 3 * 3_600_000,
    votes: {},
    ballots: {
      ece: {
        side: 'first',
        reason: 'Toplantılarda mikrofon kalitesi çok daha temiz, pil süresi de uzun yolculukta fark yaratıyor.',
        at: now - 2.5 * 3_600_000,
      },
      berk: {
        side: 'first',
        reason: 'Aradaki 2.000 TL farka göre Sony fiyat/performansta önde.',
        at: now - 2.2 * 3_600_000,
      },
      selin: {
        side: 'second',
        reason: 'Gözlükle uzun süre takınca Bose pedleri başı hiç sıkmıyor, konfor öncelikse Bose.',
        at: now - 2.0 * 3_600_000,
      },
      deniz: {
        side: 'first',
        reason: 'Çoklu cihaz geçişi ofiste bilgisayardan telefona geçerken çok pratik.',
        at: now - 1.5 * 3_600_000,
      },
    },
    ratings: {},
    entries: [
      {
        id: 'sony-bose-c1',
        createdAt: now - 90 * 60_000,
        authorId: 'ece',
        text: 'İkisini de mağazada denedim; katlanıp küçük çantaya girmesi önemliyse Bose, pil ve mikrofon öncelikse Sony daha mantıklı.',
        owns: true,
        helpful: ['arda', 'deniz', 'mert'],
      },
    ],
  };

  const posts: Post[] = [
    makeSingle({
      id: 'studio-anc',
      authorId: 'deniz',
      product: 'Studio ANC 2',
      artwork: 'headphones',
      category: 'Elektronik',
      subcategory: 'Kulaklık',
      price: 4299,
      question: 'Bu kulaklık 4.299 TL’ye alınır mı?',
      details:
        'Günde 2 saat toplu taşıma kullanıyorum. Gürültü engelleme ve rahatlık benim için önemli. Bu bütçede daha iyi bir seçenek var mı?',
      specs: 'Kablosuz · Aktif gürültü engelleme · Kulak üstü',
      hours: 2,
      base: 8.7,
      buyCount: 5,
      voterCount: 7,
      targetPrice: 3800,
      entries: [
        {
          id: 'studio-comment',
          createdAt: studioCreated + 25 * 60_000,
          authorId: 'ece',
          text: 'İki aydır kullanıyorum. Metroda gürültüyü iyi kesiyor. Gözlükle 2 saat civarında hafif baskı hissettim ama genel olarak memnunum.',
          owns: true,
          helpful: ['arda', 'berk', 'nil'],
        },
        {
          id: 'studio-alt-1',
          createdAt: studioCreated + 42 * 60_000,
          authorId: 'berk',
          product: 'Sound Form 3',
          price: 3799,
          text: 'Biraz daha hafif ve katlanabiliyor. Uzun yolculukta rahatlık öncelikse ben bunu seçerdim.',
          owns: true,
          helpful: ['ece', 'mert', 'deniz'],
        },
        {
          id: 'studio-alt-2',
          createdAt: studioCreated + 68 * 60_000,
          authorId: 'asli',
          product: 'Quiet Loop',
          price: 4499,
          text: 'Daha güçlü gürültü engelleme arıyorsan bu seçeneğe de göz atabilirsin.',
          owns: false,
          helpful: ['selin', 'arda'],
        },
      ],
    }),
    comparisonPost,
    makeSingle({
      id: 'metro-backpack',
      authorId: 'ece',
      product: 'Metro 18 L',
      category: 'Giyim ve Aksesuar',
      subcategory: 'Çanta',
      price: 1699,
      question: 'Bu sırt çantası günlük okul ve ofis kullanımı için iyi mi?',
      details: '14 inç bilgisayar ve spor kıyafeti taşıyacağım. Omuz askılarının rahat ve yağmura dayanıklı olması önemli.',
      specs: '18 litre · Dizüstü bölmesi · Su itici kumaş',
      hours: 5,
      base: 8.0,
      buyCount: 4,
      voterCount: 5,
      targetPrice: 1400,
      entries: [
        {
          id: 'metro-alt-1',
          createdAt: metroCreated + 30 * 60_000,
          authorId: 'nil',
          product: 'Daily Pack 16',
          price: 1399,
          text: '14 inç bilgisayar tam sığıyor. Omuz askıları kalın ve yan matara gözü çok kullanışlı.',
          owns: true,
          helpful: ['asli', 'ece'],
        },
        {
          id: 'metro-alt-2',
          createdAt: metroCreated + 55 * 60_000,
          authorId: 'mert',
          product: 'City Rolltop 20',
          price: 1799,
          text: 'Spor kıyafeti de taşıyacaksan açılır üst kısmı ekstra hacim sağlıyor.',
          owns: false,
          helpful: ['berk'],
        },
      ],
    }),
    makeSingle({
      id: 'brew-mini',
      authorId: 'selin',
      product: 'Brew Mini',
      category: 'Ev ve Mutfak',
      subcategory: 'Kahve Makinesi',
      price: 5890,
      question: 'Evde ilk espresso makinem olarak Brew Mini alınır mı?',
      details: 'Sabahları iki fincan kahve yapıyorum. Tezgahta az yer kaplamasını ve kolay temizlenmesini istiyorum.',
      specs: '15 bar · Manuel espresso · Süt köpürtücü',
      hours: 11,
      base: 8.5,
      buyCount: 4,
      voterCount: 5,
      targetPrice: 5200,
      entries: [
        {
          id: 'brew-c1',
          createdAt: brewCreated + 40 * 60_000,
          authorId: 'asli',
          text: 'İlk makine için gayet pratik, 1 dakikada ısınıyor. İyi bir öğütücüyle kreması şaşırtıcı derecede güzel oluyor.',
          owns: true,
          helpful: ['selin', 'deniz', 'mert'],
        },
      ],
    }),
    makeSingle({
      id: 'ink-line',
      authorId: 'nil',
      product: 'Ink Line',
      category: 'Kozmetik ve Bakım',
      subcategory: 'Makyaj',
      price: 389.9,
      question: 'Bu eyeliner gün boyu dağılmadan kalıyor mu?',
      details: 'Yağlı göz kapağında deneyen var mı? İnce uçlu ve mat bitişli bir ürün arıyorum.',
      specs: 'Keçe uç · Mat siyah · Suya dayanıklı',
      hours: 29,
      base: 7.6,
      buyCount: 3,
      voterCount: 5,
      targetPrice: 320,
      audience: { ownersPreferred: true },
      entries: [
        {
          id: 'ink-c1',
          createdAt: now - 24 * 3_600_000,
          authorId: 'ece',
          text: 'Baz ile kullandığında 8 saate kadar akma yapmıyor, ucu da ince çizgi için oldukça kontrollü.',
          owns: true,
          helpful: ['nil', 'asli'],
        },
      ],
    }),
    makeSingle({
      id: 'vista-14',
      authorId: 'berk',
      product: 'Vista 14',
      category: 'Elektronik',
      subcategory: 'Bilgisayar',
      price: 24990,
      question: 'Üniversite ve yazılım geliştirme için 14 inç yeterli mi?',
      details: 'Her gün kampüse taşıyacağım. Pil ömrü, sessiz çalışması ve klavye hissi önceliğim.',
      specs: '14 inç · 16 GB RAM · 512 GB SSD · 1,35 kg',
      hours: 36 * 24,
      base: 8.6,
      buyCount: 5,
      voterCount: 6,
      decision: { kind: 'bought' },
      purchasedAt: vistaCreated + 2 * 86_400_000,
      experience: 'Aldım, çantada ağırlığı neredeyse hissedilmiyor. Kod derlerken fan sesi oldukça düşük.',
      monthReview: {
        again: true,
        text: 'Bir aydır günlük derste ve projelerde kullanıyorum. Tek şarjla 9-10 saat rahat gidiyor, yine olsa alırdım.',
        at: now - 3 * 86_400_000,
      },
      entries: [
        {
          id: 'vista-c1',
          createdAt: vistaCreated + 4 * 3_600_000,
          authorId: 'ece',
          text: '14 inç ekran IDE kullanırken yeterli, evde harici monitöre bağlayınca hem taşınabilirlik hem rahatlık bir arada oluyor.',
          owns: true,
          helpful: ['berk', 'deniz', 'arda'],
        },
      ],
    }),
    makeSingle({
      id: 'trail-2',
      authorId: 'arda',
      product: 'Trail Duo 2',
      category: 'Spor ve Outdoor',
      subcategory: 'Kamp',
      price: 3190,
      question: 'Hafta sonu kampı için bu 2 kişilik çadır alınır mı?',
      details: 'İki kişi kullanacağız. Kurulum kolaylığı ve yağmurlu havada su geçirmezlik önceliğim.',
      specs: '2 kişilik · Çift katlı · 3000 mm su geçirmezlik',
      hours: 72,
      base: 8.1,
      buyCount: 4,
      voterCount: 5,
      targetPrice: 2800,
      entries: [
        {
          id: 'trail-c1',
          createdAt: now - 60 * 3_600_000,
          authorId: 'mert',
          text: 'Kurulumu tek kişiyle 5 dakika sürüyor. Sonbahar yağmurunda içeri hiç su almadı.',
          owns: true,
          helpful: ['arda', 'deniz'],
        },
      ],
    }),
  ];

  applySeedPhotos(posts);

  return {
    accepted: false,
    activeId: DEMO_REVIEWER_ID,
    profiles,
    accounts: [{ id: DEMO_REVIEWER_ID, email: 'demo@alinirmi.app', password: 'demo1234' }],
    posts,
    photos: [],
  };
}

function loadStore(): DemoStore {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoStore;
      if (parsed && parsed.profiles && Array.isArray(parsed.posts) && parsed.profiles[parsed.activeId]) {
        if (applySeedPhotos(parsed.posts)) saveStore(parsed);
        return parsed;
      }
    }
  } catch {
    /* Fall back to fresh seed store */
  }
  return createSeedStore();
}

function saveStore(store: DemoStore) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* Ignore quota limits in demo storage */
  }
}

function buildPublicPeople(store: DemoStore): Record<string, PublicProfile> {
  const people: Record<string, PublicProfile> = {};
  const stats = new Map<
    string,
    {
      helpful: number;
      byCat: Partial<Record<Category, { answers: number; reactions: number; people: Set<string> }>>;
      experience: number;
      alternative: number;
      price: number;
      helperPosts: Set<string>;
    }
  >();

  const ensure = (id: string) => {
    let s = stats.get(id);
    if (!s) {
      s = { helpful: 0, byCat: {}, experience: 0, alternative: 0, price: 0, helperPosts: new Set() };
      stats.set(id, s);
    }
    return s;
  };

  for (const post of store.posts) {
    if (post.experience || post.monthReview) {
      ensure(post.authorId).experience++;
    }
    for (const [uid] of Object.entries(post.votes)) {
      if (uid !== post.authorId) ensure(uid).helperPosts.add(post.id);
    }
    for (const [uid] of Object.entries(post.ballots ?? {})) {
      if (uid !== post.authorId) ensure(uid).helperPosts.add(post.id);
    }
    for (const entry of post.entries) {
      const s = ensure(entry.authorId);
      if (entry.authorId !== post.authorId) s.helperPosts.add(post.id);
      const validVoters = entry.helpful.filter(id => id !== entry.authorId);
      if (validVoters.length > 0) {
        s.helpful += validVoters.length;
        const cat = (s.byCat[post.category] ??= { answers: 0, reactions: 0, people: new Set() });
        cat.answers++;
        cat.reactions += validVoters.length;
        for (const v of validVoters) cat.people.add(v);
        if (entry.product) s.alternative++;
      }
      if (post.decision?.kind === 'alternative' && post.decision.entryId === entry.id) {
        s.alternative = Math.max(s.alternative, TRUST_BADGE_TARGETS.alternative);
      }
    }
  }

  for (const profile of Object.values(store.profiles)) {
    const s = stats.get(profile.id);
    const helpfulByCategory: PublicProfile['helpfulByCategory'] = {};
    const categoryBadges: Partial<Record<Category, CategoryTier>> = {};
    const categoryPeople: Partial<Record<Category, number>> = {};
    const helpfulBadges: Category[] = [];

    if (s) {
      for (const cat of categories) {
        const entry = s.byCat[cat];
        if (!entry) continue;
        helpfulByCategory[cat] = { answers: entry.answers, reactions: entry.reactions };
        categoryPeople[cat] = entry.people.size;
        const tier = resolveCategoryTier(entry.answers, entry.people.size);
        if (tier) {
          categoryBadges[cat] = tier;
          helpfulBadges.push(cat);
        }
      }
    }

    const counts: Record<TrustBadgeId, number> = {
      experience: s?.experience ?? 0,
      alternative: s?.alternative ?? 0,
      price: s?.price ?? 0,
      helper: s?.helperPosts.size ?? 0,
      pioneer: profile.pioneer ? 1 : 0,
    };

    const trustBadges: TrustBadgeId[] = [];
    const badgeProgress: Partial<Record<TrustBadgeId, BadgeProgress>> = {};
    for (const id of Object.keys(TRUST_BADGE_TARGETS) as TrustBadgeId[]) {
      const target = TRUST_BADGE_TARGETS[id];
      const current = counts[id];
      const earned = current >= target;
      badgeProgress[id] = { current: Math.min(current, target), target, earned };
      if (earned) trustBadges.push(id);
    }

    const person: PublicProfile = {
      name: profile.name,
      ...(profile.username ? { username: profile.username } : {}),
      helpful: s?.helpful ?? 0,
      helpfulByCategory,
      helpfulBadges,
      categoryBadges,
      categoryPeople,
      trustBadges,
      badgeProgress,
      ...(profile.avatar ? { avatar: profile.avatar } : {}),
      ...(profile.shareDemographics && profile.gender ? { gender: profile.gender } : {}),
      ...(profile.shareDemographics && profile.age ? { age: profile.age } : {}),
    };
    if (hasEarnedFeaturedBadge(person, profile.featuredBadge)) {
      person.featuredBadge = profile.featuredBadge;
    }
    people[profile.id] = person;
  }

  return people;
}

function makeAppState(store: DemoStore): AppState {
  const me = store.profiles[store.activeId];
  const blocked = new Set(me.blocked ?? []);
  const visiblePosts = store.posts
    .filter(p => !blocked.has(p.authorId))
    .map(p => ({
      ...p,
      voteSummary: p.contender ? undefined : summarizeVotes(p.votes),
      ratingSummary: Object.keys(p.ratings).length ? summarizeRatings(p.ratings) : undefined,
      entries: p.entries.filter(e => !blocked.has(e.authorId)),
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
  return {
    me: { ...me, guestBrowseReady: true },
    posts: visiblePosts,
    photos: store.photos,
    people: buildPublicPeople(store),
  };
}

let cachedStore: DemoStore | undefined;
function getStore() {
  cachedStore ??= loadStore();
  return cachedStore;
}

export function demoNeedsWelcome() {
  return !getStore().accepted;
}

export function demoConnect(accepted: boolean): { token: string; state: AppState } | null {
  const store = getStore();
  if (!store.accepted && !accepted) return null;
  if (accepted) {
    store.accepted = true;
    const me = store.profiles[store.activeId];
    me.terms = { version: policyVersion, at: Date.now(), language: 'tr' };
    saveStore(store);
  }
  return { token: DEMO_TOKEN, state: makeAppState(store) };
}

export function demoReadFeed(view: 'all' | 'interests', cursor: string | null, kind?: 'poll' | 'comparison') {
  const state = makeAppState(getStore());
  if (cursor) return { posts: [], nextCursor: null, people: state.people };
  const interests = new Set(state.me.interests);
  const posts = state.posts.filter(p => {
    if (view === 'interests' && interests.size && !interests.has(p.category)) return false;
    if (kind === 'poll' && p.contender) return false;
    if (kind === 'comparison' && !p.contender) return false;
    return true;
  });
  return { posts, nextCursor: null, people: state.people };
}

export function demoCheckUsername(raw: string) {
  const store = getStore();
  const check = validateUsername(raw);
  if (!check.ok) return { available: false, normalized: check.normalized, reason: check.message };
  const taken = Object.values(store.profiles).some(
    p => p.id !== store.activeId && p.username?.toLowerCase() === check.normalized,
  );
  return taken
    ? { available: false, normalized: check.normalized, reason: 'Bu kullanıcı adı kullanılıyor.' }
    : { available: true, normalized: check.normalized };
}

export function demoFetchSearch(params: {
  q?: string;
  request?: string;
  category?: Category;
  sub?: string;
  brand?: string;
  minPrice?: number;
  budget?: number;
  minScore?: number;
  minRatings?: number;
  withPhotos?: boolean;
  features?: string[];
  kind?: 'poll' | 'comparison';
  order?: string;
  limit?: number;
}) {
  const state = makeAppState(getStore());
  const modelsMap = modelIndex({ posts: state.posts, photos: state.photos });
  const filters: SearchFilters = {
    keywords: params.q,
    request: params.request,
    category: params.category,
    sub: params.sub,
    brand: params.brand,
    minPrice: params.minPrice,
    budget: params.budget,
    minScore: params.minScore,
    minRatings: params.minRatings,
    withPhotos: params.withPhotos,
    features: params.features,
  };
  const models = filteredModels(modelsMap.values(), filters, (params.order as ModelOrder) || 'Önerilen');
  let posts = searchQuestions(state.posts, params.q ?? '', params.category, params.sub ?? '');
  if (params.kind === 'poll') posts = posts.filter(p => !p.contender);
  if (params.kind === 'comparison') posts = posts.filter(p => !!p.contender);
  const limit = params.limit ?? 40;
  return {
    models: models.slice(0, limit),
    posts: posts.slice(0, limit),
    photos: state.photos,
    people: state.people,
    totalModels: models.length,
    totalPosts: posts.length,
  };
}

export function demoFetchRankings(params: {
  days?: number;
  category?: Category;
  sub?: string;
  criterion?: string;
  brand?: string;
  sort?: string;
  minPrice?: number;
  budget?: number;
  minScore?: number;
  minRatings?: number;
  withPhotos?: boolean;
  onlyBuy?: boolean;
}) {
  const state = makeAppState(getStore());
  const since = params.days ? Date.now() - params.days * 86_400_000 : 0;
  let entries = rankProducts(state.posts, since, params.criterion || undefined).filter(({ post, count, average, buyShare }) => {
    if (!inCategory(post, params.category, params.sub ?? '')) return false;
    if (params.brand && normalize(post.brand ?? '') !== normalize(params.brand)) return false;
    if (params.minPrice !== undefined && post.price < params.minPrice) return false;
    if (params.budget !== undefined && post.price > params.budget) return false;
    if (params.minScore !== undefined && average < params.minScore) return false;
    if (params.minRatings !== undefined && count < params.minRatings) return false;
    if (params.onlyBuy && buyShare < 0.5) return false;
    return true;
  });
  if (params.sort === 'Al oranı') entries.sort((a, b) => b.buyShare - a.buyShare || b.rank - a.rank);
  else if (params.sort === 'Değerlendirme') entries.sort((a, b) => b.count - a.count || b.rank - a.rank);
  else entries.sort((a, b) => b.rank - a.rank);

  const weekly = weeklyHelpfulAnswers(state);
  return {
    entries,
    weeklyAnswers: weekly,
    weeklyPosts: weekly.map(w => w.post),
    people: state.people,
  };
}

export function demoFetchCollection(kind: 'authored' | 'saved') {
  const state = makeAppState(getStore());
  const posts =
    kind === 'authored'
      ? state.posts.filter(p => p.authorId === state.me.id)
      : state.me.saved.flatMap(id => {
          const found = state.posts.find(p => p.id === id);
          return found ? [found] : [];
        });
  return { posts, people: state.people };
}

export function demoFetchPost(postId: string) {
  const state = makeAppState(getStore());
  const post = state.posts.find(p => p.id === postId);
  return post ? { post, people: state.people } : null;
}

export function demoFetchMember(memberId: string) {
  const state = makeAppState(getStore());
  const person = state.people[memberId];
  if (!person) return null;
  const posts = state.posts.filter(p => p.authorId === memberId);
  return { person, posts, people: state.people };
}

export function demoFetchProductDetail(key: string) {
  const state = makeAppState(getStore());
  const page = modelIndex({ posts: state.posts, photos: state.photos }).get(key) ?? null;
  return {
    page,
    photos: (state.photos ?? []).filter(ph => productKey(ph.item) === key),
    people: state.people,
  };
}

export function demoPerform(action: Action): {
  mode: 'bootstrap';
  state: AppState;
  me: Profile;
  post?: Post;
  deletedPostId?: string;
  createdId?: string;
  token?: string;
  recovery?: string;
} {
  const store = getStore();
  let me = store.profiles[store.activeId];
  let createdId: string | undefined;
  let deletedPostId: string | undefined;
  let touchedPost: Post | undefined;
  let recovery: string | undefined;

  const findPost = (id: string) => {
    const post = store.posts.find(p => p.id === id);
    if (!post) throw new Error('Soru bulunamadı.');
    return post;
  };

  switch (action.type) {
    case 'acceptTerms': {
      store.accepted = true;
      me.terms = { version: action.version || policyVersion, at: Date.now(), language: action.language };
      break;
    }

    case 'account': {
      if (action.op === 'logout') {
        const guestId = makeId('guest');
        store.profiles[guestId] = {
          id: guestId,
          name: 'Misafir',
          interests: [],
          saved: [],
          guestBrowseReady: true,
          terms: { version: policyVersion, at: Date.now(), language: action.language ?? 'tr' },
        };
        store.activeId = guestId;
        me = store.profiles[guestId];
      } else if (action.op === 'login') {
        const email = (action.email ?? '').trim().toLowerCase();
        const acc = store.accounts.find(a => a.email === email && a.password === (action.password ?? ''));
        if (!acc || !store.profiles[acc.id]) {
          throw new Error('E-posta veya şifre hatalı. Demo hesap: demo@alinirmi.app / demo1234');
        }
        store.activeId = acc.id;
        me = store.profiles[acc.id];
      } else if (action.op === 'register') {
        const email = (action.email ?? '').trim().toLowerCase();
        const password = action.password ?? '';
        const name = (action.name ?? '').trim() || 'Yeni Üye';
        if (!email.includes('@')) throw new Error('Geçerli bir e-posta adresi gir.');
        if (password.length < 8) throw new Error('Şifre en az 8 karakter olmalı.');
        if (store.accounts.some(a => a.email === email)) throw new Error('Bu e-posta zaten kayıtlı.');
        assertCleanText(name, action.username);
        const desired = action.username ? validateUsername(action.username) : null;
        if (desired && !desired.ok) throw new Error(desired.message || 'Geçersiz kullanıcı adı.');
        const username = desired?.ok
          ? desired.normalized
          : slugifyUsernameBase(name) + '_' + Math.random().toString(36).slice(2, 5);
        if (Object.values(store.profiles).some(p => p.username?.toLowerCase() === username)) {
          throw new Error('Bu kullanıcı adı kullanılıyor.');
        }
        const id = makeId('member');
        store.profiles[id] = {
          id,
          name,
          username,
          pioneer: true,
          featuredBadge: { kind: 'trust', id: 'pioneer' },
          interests: me.interests ?? [],
          saved: me.saved ?? [],
          following: me.following ?? [],
          owned: me.owned ?? [],
          shortlist: me.shortlist ?? [],
          notices: [],
          account: { email, provider: 'password', emailVerified: true },
          guestBrowseReady: true,
          terms: { version: policyVersion, at: Date.now(), language: action.language ?? 'tr' },
        };
        store.accounts.push({ id, email, password });
        store.activeId = id;
        me = store.profiles[id];
        recovery = 'DEMO-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      } else if (action.op === 'changePassword') {
        const acc = store.accounts.find(a => a.id === me.id);
        if (!acc || acc.password !== action.currentPassword) throw new Error('Mevcut şifre doğrulanamadı.');
        if (!action.password || action.password.length < 8) throw new Error('Yeni şifre en az 8 karakter olmalı.');
        acc.password = action.password;
      } else if (action.op === 'delete') {
        store.accounts = store.accounts.filter(a => a.id !== me.id);
        store.posts = store.posts.filter(p => p.authorId !== me.id);
        delete store.profiles[me.id];
        const fresh = createSeedStore();
        store.activeId = fresh.activeId;
        store.profiles[fresh.activeId] = fresh.profiles[fresh.activeId];
        if (!store.accounts.some(a => a.id === fresh.activeId)) store.accounts.push(fresh.accounts[0]);
        me = store.profiles[store.activeId];
      }
      break;
    }

    case 'question': {
      const q = action.question;
      assertCleanText(q.product, q.brand, q.question, q.details, q.specs, q.contender?.product, q.contender?.brand);
      if (!q.product.trim() || !q.question.trim()) throw new Error('Ürün adı ve soru gerekli.');
      if (!validPrice(q.price)) throw new Error('Geçerli bir fiyat gir.');
      const photos = collectPhotos(q.photo, q.photos);
      const contenderPhotos = q.contender ? collectPhotos(q.contenderPhoto, q.contenderPhotos) : undefined;
      const post: Post = {
        id: makeId('post'),
        authorId: me.id,
        product: q.product.trim(),
        ...(q.brand?.trim() ? { brand: q.brand.trim() } : {}),
        category: q.category,
        subcategory: q.subcategory,
        price: q.price,
        ...(q.priceInfo ? { priceInfo: q.priceInfo } : {}),
        question: q.question.trim(),
        details: (q.details ?? '').trim(),
        specs: (q.specs ?? '').trim(),
        ...(q.url?.trim() ? { url: q.url.trim() } : {}),
        ...(photos ? { image: photos[0], images: photos } : {}),
        ...(q.contender
          ? {
              contender: {
                ...q.contender,
                ...(contenderPhotos ? { image: contenderPhotos[0], images: contenderPhotos } : {}),
              },
              ballots: {},
            }
          : {}),
        ...(q.consultationHours
          ? { consultation: { hours: q.consultationHours, endsAt: Date.now() + q.consultationHours * 3_600_000 } }
          : {}),
        audience: q.audience ?? {},
        createdAt: Date.now(),
        votes: {},
        entries: [],
        ratings: {},
      };
      store.posts.unshift(post);
      createdId = post.id;
      touchedPost = post;
      break;
    }

    case 'editQuestion': {
      const post = findPost(action.postId);
      if (post.authorId !== me.id) throw new Error('Yalnızca kendi sorunu düzenleyebilirsin.');
      const q = action.question;
      assertCleanText(q.product, q.brand, q.question, q.details, q.specs);
      post.product = q.product.trim();
      post.brand = q.brand?.trim() || undefined;
      post.category = q.category;
      post.subcategory = q.subcategory;
      post.price = q.price;
      post.question = q.question.trim();
      post.details = (q.details ?? '').trim();
      post.specs = (q.specs ?? '').trim();
      post.url = q.url?.trim() || undefined;
      post.audience = q.audience ?? {};
      const nextPhotos = collectPhotos(q.photo, q.photos, q.keepPhotos);
      post.image = nextPhotos?.[0];
      post.images = nextPhotos;
      touchedPost = post;
      break;
    }

    case 'deleteQuestion': {
      const post = findPost(action.postId);
      if (post.authorId !== me.id) throw new Error('Yalnızca kendi sorunu silebilirsin.');
      store.posts = store.posts.filter(p => p.id !== post.id);
      deletedPostId = post.id;
      break;
    }

    case 'vote': {
      const post = findPost(action.postId);
      if (post.contender || consultationIsOver(post)) throw new Error('Bu soruda şu an oy kullanılamaz.');
      if (action.choice === null) delete post.votes[me.id];
      else post.votes[me.id] = { choice: action.choice, at: Date.now() };
      post.voteSummary = summarizeVotes(post.votes);
      touchedPost = post;
      break;
    }

    case 'voteReason': {
      const post = findPost(action.postId);
      const current = post.votes[me.id];
      if (!current || current.choice !== action.choice) throw new Error('Önce oyunu seç.');
      if (action.reason === null) delete current.reason;
      else current.reason = action.reason;
      post.voteSummary = summarizeVotes(post.votes);
      touchedPost = post;
      break;
    }

    case 'target': {
      const post = findPost(action.postId);
      const current = post.votes[me.id];
      if (!current || current.choice !== 'skip') throw new Error('Hedef fiyat için önce Alma oyu ver.');
      if (action.value === null) delete current.target;
      else current.target = action.value;
      post.voteSummary = summarizeVotes(post.votes);
      touchedPost = post;
      break;
    }

    case 'defer': {
      const post = findPost(action.postId);
      const current = post.votes[me.id];
      if (!current || current.choice !== 'skip') throw new Error('Önce Alma oyu ver.');
      assertCleanText(action.note ?? undefined);
      if (action.note === null) delete current.deferred;
      else current.deferred = { at: Date.now(), price: post.price, note: action.note.trim() };
      touchedPost = post;
      break;
    }

    case 'ballot': {
      const post = findPost(action.postId);
      if (!post.contender) throw new Error('Bu soru bir karşılaştırma değil.');
      assertCleanText(action.reason);
      post.ballots ??= {};
      if (action.side === null) delete post.ballots[me.id];
      else {
        const photos = collectPhotos(action.photo, action.photos);
        post.ballots[me.id] = {
          side: action.side,
          reason: (action.reason ?? '').trim(),
          at: Date.now(),
          ...(photos ? { image: photos[0], images: photos } : {}),
        };
      }
      touchedPost = post;
      break;
    }

    case 'entry': {
      const post = findPost(action.postId);
      const e = action.entry;
      assertCleanText(e.text, e.product, e.brand);
      if (!e.text.trim()) throw new Error('Yorum metni boş olamaz.');
      const photos = collectPhotos(e.photo, e.photos);
      const entry: Entry = {
        id: makeId('entry'),
        createdAt: Date.now(),
        authorId: me.id,
        text: e.text.trim(),
        owns: Boolean(e.owns),
        helpful: [],
        unhelpful: [],
        ...(e.parentId ? { parentId: e.parentId } : {}),
        ...(e.product?.trim() ? { product: e.product.trim() } : {}),
        ...(e.brand?.trim() ? { brand: e.brand.trim() } : {}),
        ...(e.price !== undefined && validPrice(e.price) ? { price: e.price } : {}),
        ...(e.url?.trim() ? { url: e.url.trim() } : {}),
        ...(photos ? { image: photos[0], images: photos } : {}),
      };
      post.entries.push(entry);
      touchedPost = post;
      break;
    }

    case 'helpful':
    case 'entryReaction': {
      const post = findPost(action.postId);
      const entry = post.entries.find(item => item.id === action.entryId);
      if (!entry) throw new Error('Yanıt bulunamadı.');
      const reaction =
        action.type === 'helpful' ? (entry.helpful.includes(me.id) ? null : 'helpful') : action.reaction;
      entry.helpful = entry.helpful.filter(id => id !== me.id);
      entry.unhelpful = (entry.unhelpful ?? []).filter(id => id !== me.id);
      if (reaction === 'helpful') entry.helpful.push(me.id);
      if (reaction === 'unhelpful') entry.unhelpful.push(me.id);
      touchedPost = post;
      break;
    }

    case 'rating': {
      const post = findPost(action.postId);
      post.ratings[me.id] = { scores: action.scores, at: Date.now() };
      post.ratingSummary = summarizeRatings(post.ratings);
      touchedPost = post;
      break;
    }

    case 'save': {
      me.saved = me.saved.includes(action.postId)
        ? me.saved.filter(id => id !== action.postId)
        : [action.postId, ...me.saved];
      break;
    }

    case 'follow': {
      const list = me.following ?? [];
      me.following = action.enabled
        ? list.includes(action.postId)
          ? list
          : [...list, action.postId]
        : list.filter(id => id !== action.postId);
      break;
    }

    case 'shortlist': {
      const key = productKey(action.product);
      const list = me.shortlist ?? [];
      if (!action.enabled) me.shortlist = list.filter(item => productKey(item) !== key);
      else if (!list.some(item => productKey(item) === key) && list.length < 3) {
        me.shortlist = [...list, action.product];
      }
      break;
    }

    case 'owned': {
      const key = productKey(action.product);
      const list = me.owned ?? [];
      if (!action.enabled) me.owned = list.filter(item => productKey(item) !== key);
      else if (!list.some(item => productKey(item) === key)) me.owned = [...list, action.product];
      break;
    }

    case 'priceWatch': {
      const key = productKey(action.product);
      const list = (me.watches ?? []).filter(w => productKey(w.item) !== key);
      if (action.threshold !== null && validPrice(action.threshold)) {
        list.push({ item: action.product, threshold: action.threshold });
      }
      me.watches = list;
      break;
    }

    case 'followSearch': {
      const key = searchKey(action.filters);
      const list = (me.searches ?? []).filter(s => s.key !== key);
      if (action.enabled) list.push({ key, filters: action.filters });
      me.searches = list;
      break;
    }

    case 'decision': {
      const post = findPost(action.postId);
      post.decision = action.decision;
      if (action.decision.kind !== 'passed' && !post.purchasedAt) post.purchasedAt = Date.now();
      touchedPost = post;
      break;
    }

    case 'experience': {
      const post = findPost(action.postId);
      assertCleanText(action.text);
      post.experience = action.text.trim();
      const photos = collectPhotos(action.photo, action.photos);
      if (photos) {
        post.experienceImage = photos[0];
        post.experienceImages = photos;
      }
      touchedPost = post;
      break;
    }

    case 'monthReview': {
      const post = findPost(action.postId);
      assertCleanText(action.text);
      const photos = collectPhotos(action.photo, action.photos);
      post.purchasedAt = action.purchasedAt;
      post.monthReview = {
        again: action.again,
        text: action.text.trim(),
        at: Date.now(),
        ...(photos ? { image: photos[0], images: photos } : {}),
      };
      touchedPost = post;
      break;
    }

    case 'reprice': {
      const post = findPost(action.postId);
      if (!validPrice(action.price)) throw new Error('Geçerli bir fiyat gir.');
      post.rounds ??= [];
      post.rounds.push({ price: post.price, closedAt: Date.now(), votes: post.votes, voteSummary: summarizeVotes(post.votes), priceInfo: post.priceInfo });
      post.price = action.price;
      post.priceInfo = action.priceInfo;
      post.votes = {};
      post.voteSummary = summarizeVotes({});
      touchedPost = post;
      break;
    }

    case 'confirmPrice': {
      const post = findPost(action.postId);
      const target = action.side === 'second' && post.contender ? post.contender : post;
      const prev = target.priceChecks ?? { count: 0, mine: false };
      if (action.enabled && !prev.mine) {
        target.priceChecks = { count: prev.count + 1, latest: Date.now(), mine: true };
      } else if (!action.enabled && prev.mine) {
        target.priceChecks = { count: Math.max(0, prev.count - 1), latest: prev.latest, mine: false };
      }
      touchedPost = post;
      break;
    }

    case 'profile': {
      assertCleanText(action.profile.name, action.profile.username);
      const name = action.profile.name.trim();
      if (!name) throw new Error('İsim boş bırakılamaz.');
      if (action.profile.username !== undefined && action.profile.username !== me.username) {
        const res = demoCheckUsername(action.profile.username);
        if (!res.available) throw new Error(res.reason || 'Geçersiz kullanıcı adı.');
        me.username = res.normalized;
        me.usernameChangedAt = Date.now();
      }
      me.name = name;
      me.gender = action.profile.gender;
      me.age = action.profile.age;
      me.interests = action.profile.interests;
      me.shareDemographics = action.profile.shareDemographics;
      if (action.removePhoto) delete me.avatar;
      else if (action.photo) me.avatar = normalizePhotoInput(action.photo);
      break;
    }

    case 'featuredBadge': {
      me.featuredBadge = action.badge ?? undefined;
      break;
    }

    case 'readNotices': {
      me.notices = me.notices?.map(n =>
        action.noticeId === undefined || n.id === action.noticeId ? { ...n, read: true } : n,
      );
      me.reportHistory = me.reportHistory?.map(r =>
        action.noticeId === undefined || r.id === action.noticeId ? { ...r, read: true } : r,
      );
      break;
    }

    case 'block': {
      const list = new Set(me.blocked ?? []);
      if (action.enabled) list.add(action.subject);
      else list.delete(action.subject);
      me.blocked = [...list];
      break;
    }

    case 'report': {
      me.reportHistory ??= [];
      me.reportHistory.unshift({
        id: makeId('rep'),
        reason: action.reason,
        created: Date.now(),
        status: 'pending',
        read: true,
      });
      break;
    }

    case 'gallery': {
      const photos = collectPhotos(action.photo, action.photos) ?? [];
      for (const image of photos) {
        store.photos.push({ item: action.product, image, authorId: me.id });
      }
      break;
    }

    case 'removeGallery': {
      store.photos = store.photos.filter(p => !(p.image === action.image && p.authorId === me.id));
      break;
    }

    case 'diagnosticsPreference': {
      me.diagnosticsOptIn = action.enabled;
      break;
    }

    case 'pushDevice': {
      me.pushPreferences = {
        price: action.price,
        comment: action.comment,
        consultation: action.consultation,
      };
      break;
    }

    case 'bugReport':
    case 'crashDiagnostic': {
      break;
    }
  }

  saveStore(store);
  const state = makeAppState(store);
  return {
    mode: 'bootstrap',
    state,
    me: state.me,
    ...(touchedPost ? { post: state.posts.find(p => p.id === touchedPost.id) } : {}),
    ...(deletedPostId ? { deletedPostId } : {}),
    ...(createdId ? { createdId } : {}),
    ...(action.type === 'account' ? { token: DEMO_TOKEN } : {}),
    ...(recovery ? { recovery } : {}),
  };
}
