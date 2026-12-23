import { catalog } from './catalog.ts';
import { english } from './catalog-en.ts';
import { categories, normalize } from './model.ts';
import type { Category } from './model.ts';

export type CategorySuggestion = {
  category: Category;
  subcategory: string;
  brand?: string;
  score: number;
};

type KeywordRule = {
  pattern: RegExp;
  category: Category;
  subcategory: string;
  brand?: string;
  weight?: number;
};

const KEYWORD_RULES: KeywordRule[] = [
  { pattern: /\b(airpods|earbuds|galaxy buds|freebuds|wh-?1000|wf-?1000|kulaklik|headphone|headset|earphone|tws|anc)\b/, category: 'Elektronik', subcategory: 'Kulaklık', weight: 10 },
  { pattern: /\b(iphone|galaxy [samz]\d|redmi|poco|pixel \d|oneplus|akilli telefon|smartphone|cep telefonu)\b/, category: 'Elektronik', subcategory: 'Telefon', weight: 10 },
  { pattern: /\b(macbook|thinkpad|ideapad|zenbook|vivobook|matebook|inspiron|latitude|xps|pavilion|victus|legion|rog|tulpar|abra|laptop|notebook|dizustu)\b/, category: 'Elektronik', subcategory: 'Bilgisayar', weight: 10 },
  { pattern: /\b(ipad|galaxy tab|matepad|tablet)\b/, category: 'Elektronik', subcategory: 'Tablet', weight: 10 },
  { pattern: /\b(apple watch|galaxy watch|watch gt|mi band|smartwatch|akilli saat)\b/, category: 'Elektronik', subcategory: 'Akıllı Saat', weight: 9 },
  { pattern: /\b(kindle|kobo|pocketbook|e-?kitap)\b/, category: 'Elektronik', subcategory: 'E-kitap Okuyucu', weight: 10 },
  { pattern: /\b(soundbar|hoparlor|speaker|bluetooth hoparlor|flip \d|charge \d)\b/, category: 'Elektronik', subcategory: 'Hoparlör', weight: 9 },
  { pattern: /\b(oled tv|qled|smart tv|televizyon|\btv\b)\b/, category: 'Elektronik', subcategory: 'Televizyon', weight: 8 },
  { pattern: /\b(monitor|ultrawide|oled monitor|\d+hz)\b/, category: 'Elektronik', subcategory: 'Monitör', weight: 8 },
  { pattern: /\b(gopro|insta360|osmo action|aksiyon kamerasi)\b/, category: 'Elektronik', subcategory: 'Aksiyon Kamerası', weight: 10 },
  { pattern: /\b(rtx ?\d{3,4}|gtx ?\d{3,4}|rx ?\d{3,4}|ekran karti|gpu)\b/, category: 'Bilgisayar Bileşenleri', subcategory: 'Ekran Kartı', weight: 10 },
  { pattern: /\b(ryzen|core i[3579]|core ultra|islemci|cpu)\b/, category: 'Bilgisayar Bileşenleri', subcategory: 'İşlemci', weight: 10 },
  { pattern: /\b(nvme|m\.?2|ssd|ddr[45])\b/, category: 'Bilgisayar Bileşenleri', subcategory: 'SSD', weight: 8 },
  { pattern: /\b(klavye|keyboard|mekanik klavye)\b/, category: 'Telefon ve PC Aksesuarları', subcategory: 'Klavye', weight: 9 },
  { pattern: /\b(mouse|fare|mx master|superlight|viper)\b/, category: 'Telefon ve PC Aksesuarları', subcategory: 'Fare', weight: 9 },
  { pattern: /\b(powerbank|tasinabilir sarj|magsafe)\b/, category: 'Telefon ve PC Aksesuarları', subcategory: 'Powerbank', weight: 9 },
  { pattern: /\b(adaptor|gan sarj|hizli sarj|sarj cihazi|charger)\b/, category: 'Telefon ve PC Aksesuarları', subcategory: 'Şarj Cihazı', weight: 8 },
  { pattern: /\b(playstation|ps5|xbox|nintendo switch|steam deck|rog ally|konsol)\b/, category: 'Oyun', subcategory: 'Oyun Konsolu', weight: 10 },
  { pattern: /\b(airfryer|air fryer|fritoz)\b/, category: 'Ev ve Mutfak', subcategory: 'Airfryer', weight: 10 },
  { pattern: /\b(dyson|supurge|robot supurge|roborock|dreame|s7|s8|q revo|v1[0-5])\b/, category: 'Ev ve Mutfak', subcategory: 'Süpürge', weight: 9 },
  { pattern: /\b(roborock|robot supurge|roomba|dreame l\d)\b/, category: 'Ev ve Mutfak', subcategory: 'Robot Süpürge', weight: 11 },
  { pattern: /\b(espresso|kahve makinesi|nespresso|delonghi|barista|mokapot|filtre kahve)\b/, category: 'Ev ve Mutfak', subcategory: 'Kahve Makinesi', weight: 10 },
  { pattern: /\b(blender|mikser|mutfak robotu)\b/, category: 'Ev ve Mutfak', subcategory: 'Blender', weight: 9 },
  { pattern: /\b(buzdolabi|camasir makinesi|bulasik makinesi|kurutma makinesi)\b/, category: 'Beyaz Eşya ve İklim', subcategory: 'Buzdolabı', weight: 8 },
  { pattern: /\b(camasir makinesi)\b/, category: 'Beyaz Eşya ve İklim', subcategory: 'Çamaşır Makinesi', weight: 10 },
  { pattern: /\b(bulasik makinesi)\b/, category: 'Beyaz Eşya ve İklim', subcategory: 'Bulaşık Makinesi', weight: 10 },
  { pattern: /\b(klima|hava temizleyici|vantilator)\b/, category: 'Beyaz Eşya ve İklim', subcategory: 'Klima', weight: 9 },
  { pattern: /\b(stanley|quencher|termos|matara)\b/, category: 'Spor ve Outdoor', subcategory: 'Termos', weight: 10 },
  { pattern: /\b(cadir|uyku tulumu|kamp sandalyesi|kamp)\b/, category: 'Spor ve Outdoor', subcategory: 'Kamp', weight: 9 },
  { pattern: /\b(sneaker|kosu ayakkabisi|spor ayakkabi|air force|air max|ultraboost|pegasus|gel-?kayano|530|574|9060)\b/, category: 'Giyim ve Aksesuar', subcategory: 'Spor Ayakkabı', weight: 10 },
  { pattern: /\b(timberland|bot|cizme|chelsea)\b/, category: 'Giyim ve Aksesuar', subcategory: 'Bot', weight: 9 },
  { pattern: /\b(sirt cantasi|backpack|canta|cuzdan)\b/, category: 'Giyim ve Aksesuar', subcategory: 'Çanta', weight: 9 },
  { pattern: /\b(mont|ceket|kaban|trenckot|sweatshirt|hoodie|jean|pantolon)\b/, category: 'Giyim ve Aksesuar', subcategory: 'Mont', weight: 8 },
  { pattern: /\b(gunes gozlugu|wayfarer|aviator|ray-?ban)\b/, category: 'Giyim ve Aksesuar', subcategory: 'Güneş Gözlüğü', weight: 10 },
  { pattern: /\b(kol saati|g-?shock|seiko|tissot|otomatik saat)\b/, category: 'Giyim ve Aksesuar', subcategory: 'Kol Saati', weight: 9 },
  { pattern: /\b(gunes kremi|spf ?\d+|nemlendirici|serum|retinol|niacinamide|hyaluronik|temizleme jeli)\b/, category: 'Kozmetik ve Bakım', subcategory: 'Cilt Bakımı', weight: 10 },
  { pattern: /\b(parfum|edp|edt|cologne)\b/, category: 'Kozmetik ve Bakım', subcategory: 'Parfüm', weight: 10 },
  { pattern: /\b(sampuan|sac kremi|sac maskesi)\b/, category: 'Kozmetik ve Bakım', subcategory: 'Saç Bakımı', weight: 9 },
  { pattern: /\b(airwrap|sac kurutma|fon makinesi|duzlestirici)\b/, category: 'Kişisel Bakım Cihazları', subcategory: 'Saç Kurutma Makinesi', weight: 10 },
  { pattern: /\b(tiras makinesi|epilator|oneblade)\b/, category: 'Kişisel Bakım Cihazları', subcategory: 'Tıraş Makinesi', weight: 10 },
  { pattern: /\b(dis fircasi|oral-?b|sonicare|agiz dusu)\b/, category: 'Kişisel Bakım Cihazları', subcategory: 'Elektrikli Diş Fırçası', weight: 10 },
  { pattern: /\b(scooter|elektrikli scooter|bisiklet)\b/, category: 'Bisiklet ve Ulaşım', subcategory: 'Elektrikli Scooter', weight: 9 },
  { pattern: /\b(arac kamerasi|dashcam|70mai)\b/, category: 'Otomotiv', subcategory: 'Araç Kamerası', weight: 10 },
  { pattern: /\b(bebek arabasi|oto koltugu|mama sandalyesi|biberon)\b/, category: 'Anne ve Bebek', subcategory: 'Bebek Arabası', weight: 9 },
  { pattern: /\b(kedi mamasi|kopek mamasi|kedi kumu)\b/, category: 'Evcil Hayvan', subcategory: 'Kedi Maması', weight: 9 },
  { pattern: /\b(gitar|ukulele|piyano|org|midi)\b/, category: 'Hobi ve Müzik', subcategory: 'Gitar', weight: 9 },
];

type CatalogEntry = {
  category: Category;
  subcategory: string;
  normalizedSub: string;
  englishSub: string;
  tokens: string[];
  brands: { original: string; normalized: string }[];
};

const catalogEntries: CatalogEntry[] = categories
  .filter(category => category !== 'Diğer')
  .flatMap(category =>
    catalog[category].flatMap(group =>
      group.items.map(subcategory => {
        const normalizedSub = normalize(subcategory);
        const englishSub = normalize(english[subcategory] ?? '');
        const tokens = [...new Set([...normalizedSub.split(/\s+/), ...englishSub.split(/\s+/)])].filter(t => t.length >= 2);
        return {
          category,
          subcategory,
          normalizedSub,
          englishSub,
          tokens,
          brands: group.brands.map(original => ({ original, normalized: normalize(original) })),
        };
      }),
    ),
  );

const allKnownBrands: { original: string; normalized: string }[] = (() => {
  const seen = new Map<string, string>();
  for (const entry of catalogEntries) {
    for (const b of entry.brands) {
      if (b.normalized.length >= 2 && !seen.has(b.normalized)) seen.set(b.normalized, b.original);
    }
  }
  // Prefer longer brand names first so "New Balance" matches before shorter tokens.
  return [...seen.entries()]
    .map(([normalized, original]) => ({ normalized, original }))
    .sort((a, b) => b.normalized.length - a.normalized.length);
})();

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWord(haystack: string, needle: string) {
  if (!needle) return false;
  return new RegExp(`(?:^|\\s)${escapeRegex(needle)}(?:$|\\s)`).test(haystack);
}

/**
 * Infers top matching catalog (category, subcategory, brand) pairs from a product
 * title, optional brand, or description text. Works in both Turkish and English.
 */
export function suggestCategoriesForText(rawText: string, limit = 3): CategorySuggestion[] {
  const text = normalize(rawText).replace(/[^\p{L}\p{N}\s.-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (text.length < 3) return [];
  const words = text.split(' ').filter(w => w.length >= 2);
  if (!words.length) return [];

  const scores = new Map<string, CategorySuggestion>();

  function addScore(category: Category, subcategory: string, delta: number, brand?: string) {
    const key = `${category}::${subcategory}`;
    const existing = scores.get(key);
    if (existing) {
      existing.score += delta;
      if (!existing.brand && brand) existing.brand = brand;
    } else {
      scores.set(key, { category, subcategory, brand, score: delta });
    }
  }

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(text)) {
      addScore(rule.category, rule.subcategory, rule.weight ?? 8, rule.brand);
    }
  }

  for (const entry of catalogEntries) {
    let matchedBrand: string | undefined;
    let score = 0;

    if (entry.normalizedSub.length >= 3 && hasWord(text, entry.normalizedSub)) {
      score += 12;
    } else if (entry.englishSub.length >= 3 && hasWord(text, entry.englishSub)) {
      score += 10;
    } else {
      let tokenHits = 0;
      for (const token of entry.tokens) {
        if (token.length >= 3 && words.some(w => w === token || (w.length >= 4 && w.startsWith(token)))) {
          tokenHits++;
        }
      }
      if (tokenHits > 0 && tokenHits === entry.tokens.length) score += 9;
      else if (tokenHits > 0) score += tokenHits * 3;
    }

    for (const brand of entry.brands) {
      if (brand.normalized.length >= 2 && hasWord(text, brand.normalized)) {
        matchedBrand = brand.original;
        score += 5;
        break;
      }
    }

    if (score >= 5) {
      addScore(entry.category, entry.subcategory, score, matchedBrand);
    }
  }

  // Propagate matched brands from the subcategory first, then fall back to global known brands.
  for (const suggestion of scores.values()) {
    if (suggestion.brand) continue;
    const entry = catalogEntries.find(
      e => e.category === suggestion.category && e.subcategory === suggestion.subcategory,
    );
    if (entry) {
      for (const brand of entry.brands) {
        if (brand.normalized.length >= 2 && hasWord(text, brand.normalized)) {
          suggestion.brand = brand.original;
          break;
        }
      }
    }
    if (!suggestion.brand) {
      for (const brand of allKnownBrands) {
        if (hasWord(text, brand.normalized)) {
          suggestion.brand = brand.original;
          break;
        }
      }
    }
  }

  return [...scores.values()]
    .filter(item => item.score >= 5)
    .sort((a, b) => b.score - a.score || a.subcategory.localeCompare(b.subcategory, 'tr'))
    .slice(0, limit);
}
