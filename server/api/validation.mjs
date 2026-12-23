import { randomUUID } from 'node:crypto';
import {
  ageGroups,
  categories,
  consultationHours,
  genders,
  productKey,
  subcategories,
  validPrice,
} from '../../shared/model.ts';
import { validSeenOn } from '../../shared/priceFreshness.ts';
import { searchLabel } from '../../shared/recommendations.ts';
import { ApiError } from '../accounts.mjs';

export function cleanText(value, name, max, required = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((required && !text) || text.length > max) {
    throw new ApiError(`${name} alanını kontrol et (en fazla ${max} karakter).`);
  }
  return text;
}

export function option(value, choices, message) {
  if (value === undefined || value === null || value === '') return undefined;
  if (!choices.includes(value)) throw new ApiError(message);
  return value;
}

export function price(value) {
  if (!validPrice(value)) throw new ApiError('Geçerli bir fiyat gir.');
  return value;
}

export function priceInfo(value) {
  if (value == null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError('Fiyat kaynağını kontrol et.');
  }
  const store = cleanText(value.store, 'Mağaza', 80);
  const seenOn = cleanText(value.seenOn, 'Görülme tarihi', 10);
  if (seenOn && !validSeenOn(seenOn)) {
    throw new ApiError('Görülme tarihi geçerli ve bugün veya öncesi olmalı.');
  }
  return store || seenOn ? { store: store || undefined, seenOn: seenOn || undefined } : undefined;
}

export function url(value, photo = false) {
  const text = cleanText(value, photo ? 'Fotoğraf bağlantısı' : 'Ürün bağlantısı', 600);
  if (!text) return undefined;
  try {
    const link = new URL(text);
    if (link.protocol === 'https:' || (!photo && link.protocol === 'http:')) return link.href;
  } catch {}
  throw new ApiError(
    photo
      ? 'Fotoğraf bağlantısı https:// ile başlamalı.'
      : 'Ürün bağlantısı https:// veya http:// ile başlamalı.',
  );
}

export function searchFilters(input) {
  if (!input || typeof input !== 'object') throw new ApiError('Arama filtrelerini kontrol et.');
  const category = option(input.category, categories, 'Kategori bulunamadı.');
  const sub = cleanText(input.sub, 'Alt kategori', 100);
  if (sub && (!category || !subcategories(category).includes(sub))) {
    throw new ApiError('Alt kategori geçersiz.');
  }
  if (input.features !== undefined && !Array.isArray(input.features)) {
    throw new ApiError('Özellikler geçersiz.');
  }
  const features = [...new Set((input.features ?? []).map(f => cleanText(f, 'Özellik', 100, true)))];
  const filters = {
    category,
    sub,
    keywords: cleanText(input.keywords, 'Arama', 300),
    request: cleanText(input.request, 'Tercih', 300),
    brand: cleanText(input.brand, 'Marka', 80),
    features,
  };
  for (const key of ['minPrice', 'budget']) {
    if (input[key] != null) filters[key] = price(input[key]);
  }
  if (filters.minPrice > filters.budget) throw new ApiError('Fiyat aralığını kontrol et.');
  if (input.minScore != null) {
    if (!Number.isFinite(input.minScore) || input.minScore < 1 || input.minScore > 10) {
      throw new ApiError('Puan geçersiz.');
    }
    filters.minScore = input.minScore;
  }
  if (input.minRatings != null) {
    if (!Number.isInteger(input.minRatings) || input.minRatings < 1 || input.minRatings > 1000) {
      throw new ApiError('Değerlendirme sayısını kontrol et.');
    }
    filters.minRatings = input.minRatings;
  }
  if (input.withPhotos === true) filters.withPhotos = true;
  if (!searchLabel(filters)) throw new ApiError('Takip etmek için bir arama veya filtre seç.');
  return filters;
}

export function question(input, authorId) {
  if (!input || !categories.includes(input.category) || !subcategories(input.category).includes(input.subcategory)) {
    throw new ApiError('Kategori ve alt kategori seç.');
  }
  const audience = input.audience ?? {};
  const hours = option(input.consultationHours, consultationHours, 'Geçerli bir danışma süresi seç.');
  const createdAt = Date.now();
  const product = cleanText(input.product, 'Ürün adı', 80, true);
  const brand = cleanText(input.brand, 'Marka', 80);
  let contender;
  if (input.contender != null) {
    contender = {
      product: cleanText(input.contender.product, 'İkinci ürün', 80, true),
      brand: cleanText(input.contender.brand, 'İkinci marka', 80),
      price: price(input.contender.price),
      specs: cleanText(input.contender.specs, 'Ürün özellikleri', 500),
      priceInfo: priceInfo(input.contender.priceInfo),
    };
    if (productKey({ ...input, ...contender }) === productKey({ ...input, product, brand })) {
      throw new ApiError('İki farklı ürün seç.');
    }
  }
  return {
    id: randomUUID(),
    authorId,
    createdAt,
    votes: {},
    entries: [],
    ratings: {},
    ...(hours && { consultation: { hours, endsAt: createdAt + hours * 3_600_000 } }),
    product,
    category: input.category,
    subcategory: input.subcategory,
    price: price(input.price),
    priceInfo: priceInfo(input.priceInfo),
    ...(contender && { contender, ballots: {} }),
    brand,
    question: cleanText(input.question, 'Soru', 120, true),
    details: cleanText(input.details, 'Kullanım amacı', 1000),
    specs: cleanText(input.specs, 'Ürün özellikleri', 500),
    url: url(input.url),
    image: url(input.image, true),
    audience: {
      gender: option(audience.gender, genders, 'Geçerli bir cinsiyet seç.'),
      age: option(audience.age, ageGroups, 'Geçerli bir yaş aralığı seç.'),
      interest: option(audience.interest, categories, 'Geçerli bir ilgi alanı seç.'),
      ownersPreferred: audience.ownersPreferred === true,
    },
  };
}

export async function readBody(
  request,
  {
    maxBytes = 32 * 1024 * 1024,
    softLimitBytes,
    allowLargeStream,
    validateLargeBody,
  } = {},
) {
  const declared = Number(request.headers['content-length']);
  if (declared > maxBytes) {
    throw new ApiError('Fotoğrafların toplam boyutu çok büyük. Daha küçük fotoğraflar seç.', 413);
  }
  const chunks = [];
  let length = 0;
  let largeAllowed;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBytes) {
      throw new ApiError('Fotoğrafların toplam boyutu çok büyük. Daha küçük fotoğraflar seç.', 413);
    }
    chunks.push(chunk);
    if (softLimitBytes && length > softLimitBytes && largeAllowed === undefined) {
      const prefix = Buffer.concat(chunks).toString('utf8', 0, Math.min(length, 4096));
      largeAllowed = allowLargeStream ? allowLargeStream(prefix) : false;
      if (!largeAllowed) {
        throw new ApiError('İstek boyutu izin verilen sınırı aşıyor.', 413);
      }
    }
  }
  let body;
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed;
  } catch {}
  if (!body) throw new ApiError('İstek okunamadı.');
  if (softLimitBytes && length > softLimitBytes && validateLargeBody && !validateLargeBody(body)) {
    throw new ApiError('İstek boyutu izin verilen sınırı aşıyor.', 413);
  }
  return body;
}
