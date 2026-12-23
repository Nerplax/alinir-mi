import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { parsePrice, validPrice } from '../../shared/model.ts';
import { ApiError } from '../accounts.mjs';

const MAX_BYTES = 256 * 1024;
const TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;

const KNOWN_STORES = {
  'trendyol.com': 'Trendyol',
  'hepsiburada.com': 'Hepsiburada',
  'amazon.com.tr': 'Amazon TR',
  'amazon.com': 'Amazon',
  'n11.com': 'N11',
  'mediamarkt.com.tr': 'MediaMarkt',
  'teknosa.com': 'Teknosa',
  'vatanbilgisayar.com': 'Vatan Bilgisayar',
  'decathlon.com.tr': 'Decathlon',
  'ikea.com.tr': 'IKEA',
  'boyner.com.tr': 'Boyner',
  'zara.com': 'Zara',
  'hm.com': 'H&M',
  'mango.com': 'Mango',
  'ciceksepeti.com': 'Çiçeksepeti',
  'pazarama.com': 'Pazarama',
  'pttavm.com': 'PttAVM',
  'akakce.com': 'Akakçe',
  'cimri.com': 'Cimri',
  'apple.com': 'Apple',
  'samsung.com': 'Samsung',
};

export function isPrivateIp(address) {
  const ip = address.toLowerCase();
  if (ip.startsWith('::ffff:')) return isPrivateIp(ip.slice(7));
  if (isIP(ip) === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (isIP(ip) === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // Link-local
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }
  return true;
}

export async function assertPublicUrl(rawUrl, resolver = lookup) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ApiError('Ürün bağlantısı https:// veya http:// ile başlamalı.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ApiError('Ürün bağlantısı https:// veya http:// ile başlamalı.');
  }
  if (parsed.username || parsed.password) {
    throw new ApiError('Geçerli bir ürün bağlantısı gir.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    throw new ApiError('Bu bağlantı güvenlik nedeniyle okunamıyor.');
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new ApiError('Bu bağlantı güvenlik nedeniyle okunamıyor.');
    return parsed;
  }
  let records;
  try {
    records = await resolver(host, { all: true });
  } catch {
    throw new ApiError('Bağlantıdaki adres çözümlenemedi.');
  }
  if (!records?.length || records.some(entry => isPrivateIp(entry.address))) {
    throw new ApiError('Bu bağlantı güvenlik nedeniyle okunamıyor.');
  }
  return parsed;
}

function decodeHtml(text) {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMeta(html, names) {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const target of names) {
    const lower = target.toLowerCase();
    for (const tag of tags) {
      const prop = /\b(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
      const key = (prop?.[1] ?? prop?.[2] ?? prop?.[3] ?? '').toLowerCase();
      if (key !== lower) continue;
      const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
      const value = content?.[1] ?? content?.[2] ?? content?.[3];
      if (value && value.trim()) return decodeHtml(value);
    }
  }
  return '';
}

function extractJsonLdProduct(html) {
  const matches = html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of matches) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const queue = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length) {
        const node = queue.shift();
        if (!node || typeof node !== 'object') continue;
        if (Array.isArray(node['@graph'])) queue.push(...node['@graph']);
        const type = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (type.some(t => typeof t === 'string' && t.toLowerCase() === 'product')) {
          const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
          const nestedOffer = Array.isArray(offers?.offers) ? offers.offers[0] : offers?.offers;
          const priceSpec = Array.isArray(offers?.priceSpecification)
            ? offers.priceSpecification[0]
            : offers?.priceSpecification;
          const rawPrice =
            offers?.price ??
            offers?.lowPrice ??
            nestedOffer?.price ??
            nestedOffer?.lowPrice ??
            priceSpec?.price ??
            node.price;
          const brandName = typeof node.brand === 'string' ? node.brand : node.brand?.name;
          const image = Array.isArray(node.image)
            ? typeof node.image[0] === 'object'
              ? node.image[0]?.url
              : node.image[0]
            : typeof node.image === 'object'
              ? node.image?.url
              : node.image;
          return {
            title: typeof node.name === 'string' ? decodeHtml(node.name) : '',
            brand: typeof brandName === 'string' ? decodeHtml(brandName) : '',
            price: rawPrice !== undefined ? Number(String(rawPrice).replace(',', '.')) : undefined,
            image: typeof image === 'string' ? image.trim() : '',
            description: typeof node.description === 'string' ? decodeHtml(node.description) : '',
          };
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

function extractMicrodata(html, prop) {
  const re = new RegExp(
    `<(?:meta|span|div|p|strong|b|h1)\\b[^>]*itemprop\\s*=\\s*["']${prop}["'][^>]*(?:content\\s*=\\s*["']([^"']+)["']|>([^<]+)<)`,
    'i',
  );
  const match = re.exec(html);
  const value = match?.[1] ?? match?.[2];
  return value ? decodeHtml(value) : '';
}

function extractInlineStorePrice(html) {
  const match =
    /"(?:discountedPrice|sellingPrice|priceAmount|currentPrice|salePrice)"\s*:\s*(?:"?(\d+(?:[.,]\d{1,2})?)"?|\{\s*"value"\s*:\s*(\d+(?:[.,]\d{1,2})?))/i.exec(
      html,
    );
  const raw = match?.[1] ?? match?.[2];
  return raw ? parsePrice(raw) : NaN;
}

export function extractLinkFromInput(rawInput) {
  const trimmed = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!trimmed) return '';
  const embedded = /https?:\/\/[^\s"'<>]+/i.exec(trimmed);
  if (embedded) return embedded[0].replace(/[),.;]+$/, '');
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?$/i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function inferStore(hostname, siteName) {
  const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
  for (const [domain, label] of Object.entries(KNOWN_STORES)) {
    if (cleanHost === domain || cleanHost.endsWith('.' + domain)) return label;
  }
  if (siteName && siteName.length <= 40) return siteName;
  const primary = cleanHost.split('.')[0] ?? '';
  return primary ? primary.charAt(0).toUpperCase() + primary.slice(1) : '';
}

function cleanProductTitle(rawTitle, store) {
  let title = rawTitle.trim();
  if (!title) return '';
  if (store) {
    const escaped = store.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title
      .replace(new RegExp(`\\s*[-|–—:]\\s*${escaped}.*$`, 'i'), '')
      .replace(new RegExp(`^${escaped}\\s*[-|–—:]\\s*`, 'i'), '');
  }
  title = title
    .replace(/\s*[-|–—]\s*(?:fiyatı|fiyati|yorumları|yorumlari|satın al|satin al).*$/i, '')
    .trim();
  return title.slice(0, 80);
}

function safeHttpsImage(rawImage, baseUrl) {
  if (!rawImage) return undefined;
  try {
    const resolved = new URL(rawImage, baseUrl);
    if (resolved.protocol === 'https:' && resolved.href.length <= 600) return resolved.href;
  } catch {}
  return undefined;
}

export function parseProductHtml(html, finalUrl) {
  const ld = extractJsonLdProduct(html);
  const ogTitle = extractMeta(html, ['og:title', 'twitter:title']);
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const siteName = extractMeta(html, ['og:site_name', 'application-name']);
  const store = inferStore(finalUrl.hostname, siteName).slice(0, 80);
  const microTitle = extractMicrodata(html, 'name');
  const rawTitle = ld?.title || ogTitle || microTitle || (titleTag ? decodeHtml(titleTag) : '');
  const product = cleanProductTitle(rawTitle, store);
  const brand = (ld?.brand || extractMeta(html, ['product:brand', 'og:brand']) || extractMicrodata(html, 'brand')).slice(0, 80);
  const rawPriceText =
    extractMeta(html, ['product:price:amount', 'og:price:amount', 'twitter:data1']) || extractMicrodata(html, 'price');
  const candidatePrice =
    ld?.price ??
    (rawPriceText ? parsePrice(rawPriceText.replace(/[^\d.,]/g, '')) : NaN) ??
    NaN;
  const finalCandidate = validPrice(candidatePrice) ? candidatePrice : extractInlineStorePrice(html);
  const parsedPrice = validPrice(finalCandidate) ? Math.round(finalCandidate * 100) / 100 : undefined;
  const description = (ld?.description || extractMeta(html, ['og:description', 'description', 'twitter:description'])).slice(0, 240);
  const image = safeHttpsImage(ld?.image || extractMeta(html, ['og:image', 'twitter:image']), finalUrl);
  const seenOn = new Date().toISOString().slice(0, 10);
  return {
    product,
    brand: brand || undefined,
    price: parsedPrice,
    store: store || undefined,
    seenOn,
    image,
    specs: description && description !== product ? description : undefined,
    url: finalUrl.href,
  };
}

export async function fetchLinkPreview(rawUrl, { fetcher = fetch, resolver = lookup } = {}) {
  const extracted = extractLinkFromInput(rawUrl);
  let current = await assertPublicUrl(extracted, resolver);
  let response;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      response = await fetcher(current.href, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
          'Cache-Control': 'no-cache',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        },
      });
    } catch {
      throw new ApiError('Ürün sayfasına ulaşılamadı. Bilgileri elle girebilirsin.');
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new ApiError('Bağlantı çok fazla yönlendirme içeriyor.');
      }
      current = await assertPublicUrl(new URL(location, current).href, resolver);
      continue;
    }
    break;
  }

  const detectedStore = inferStore(current.hostname, '');
  if (response && [403, 429, 503].includes(response.status)) {
    return {
      product: '',
      store: detectedStore || undefined,
      seenOn: new Date().toISOString().slice(0, 10),
      url: current.href,
      blocked: true,
    };
  }
  if (!response?.ok) {
    throw new ApiError('Ürün sayfası okunamadı. Bilgileri elle girebilirsin.');
  }
  const type = (response.headers.get('content-type') ?? '').toLowerCase();
  if (type && !type.includes('text/html') && !type.includes('application/xhtml')) {
    throw new ApiError('Bu bağlantı bir ürün sayfası gibi görünmüyor.');
  }

  let html = '';
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (total >= MAX_BYTES) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    html += decoder.decode();
  } else {
    html = (await response.text()).slice(0, MAX_BYTES);
  }

  if (/<title[^>]*>\s*(?:just a moment|attention required|access denied|robot check)/i.test(html)) {
    return {
      product: '',
      store: detectedStore || undefined,
      seenOn: new Date().toISOString().slice(0, 10),
      url: current.href,
      blocked: true,
    };
  }

  const preview = parseProductHtml(html, current);
  if (!preview.product && !preview.price && !preview.image && !preview.store) {
    throw new ApiError('Bu sayfadan ürün bilgisi okunamadı. Elle girebilirsin.');
  }
  return preview;
}
