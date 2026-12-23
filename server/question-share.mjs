import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { priceLabel } from '../shared/model.ts';
import { questionAppLink, questionIdFromPath, questionPath } from '../shared/questionLinks.ts';

const webRoot = new URL('../public-web/', import.meta.url);
const index = new URL('index.html', webRoot);
const mimeTypes = {
  ico: 'image/x-icon', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2', ttf: 'font/ttf',
};
const assetPath = /^\/(?:_expo\/static\/js\/web\/|assets\/(?:[a-z0-9_][a-z0-9_.-]*\/)*)(?:[a-z0-9_][a-z0-9_.-]*)$/i;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncate(value, max) {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const styles = `
  :root{color-scheme:light dark;--bg:#f5f7f8;--card:#ffffff;--ink:#0f172a;--muted:#526071;--line:#e2e8f0;--chip:#f1f5f9;--brand:#0f766e;--brand-ink:#ffffff;--buy:#10b981;--skip:#f43f5e;--first:#2563eb;--second:#7c3aed}
  @media (prefers-color-scheme:dark){:root{--bg:#0b0f14;--card:#121821;--ink:#f1f5f9;--muted:#94a3b8;--line:#233041;--chip:#1a2432;--brand:#14b8a6;--brand-ink:#042f2e;--buy:#34d399;--skip:#fb7185;--first:#60a5fa;--second:#a78bfa}}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
  main{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:24px;box-shadow:0 12px 32px rgba(15,23,42,.08)}
  .top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
  .brand{font-weight:800;font-size:15px;letter-spacing:-.02em;color:var(--brand)}
  .tag{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--chip);color:var(--muted)}
  .crumb{margin:0 0 6px;font-size:13px;color:var(--muted)}
  h1{margin:0;font-size:22px;line-height:1.25;letter-spacing:-.02em}
  .price{display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;background:var(--chip);font-size:13px;font-weight:700;color:var(--ink)}
  .question{margin:14px 0 0;font-size:16px;font-weight:600;color:var(--ink)}
  .intro{margin:10px 0 0;font-size:14px;color:var(--muted)}
  .pulse{margin-top:18px;padding:14px;border-radius:14px;background:var(--chip)}
  .pulse-row{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:13px;font-weight:700}
  .pulse-left{color:var(--buy)}.pulse-right{color:var(--skip)}
  .pulse.compare .pulse-left{color:var(--first)}.pulse.compare .pulse-right{color:var(--second)}
  .bar{display:flex;height:8px;border-radius:999px;overflow:hidden;background:var(--line);margin:8px 0 6px;gap:2px}
  .bar-a{background:var(--buy);border-radius:999px 0 0 999px}.bar-b{background:var(--skip);border-radius:0 999px 999px 0}
  .pulse.compare .bar-a{background:var(--first)}.pulse.compare .bar-b{background:var(--second)}
  .pulse-sub{font-size:12px;color:var(--muted);margin:0}
  .actions{margin-top:20px;display:grid;gap:10px}
  a.btn{display:block;text-align:center;padding:13px 16px;border-radius:12px;background:var(--brand);color:var(--brand-ink);font-weight:700;font-size:15px;text-decoration:none}
  a.btn.secondary{background:transparent;color:var(--ink);border:1px solid var(--line)}
  .foot{margin:14px 0 0;font-size:12px;color:var(--muted);text-align:center}
`.trim();

function buildPreview(preview, english) {
  if (!preview) {
    const title = english ? 'Shared question' : 'Paylaşılan soru';
    const intro = english
      ? 'Sign in to see the question, vote or leave a comment.'
      : 'Soruyu görmek, oy vermek veya yorum yazmak için giriş yap.';
    return {
      pageTitle: `${title} · Alınır mı?`,
      ogTitle: `${title} · Alınır mı?`,
      ogDescription: intro,
      body: `<div class="top"><span class="brand">Alınır mı?</span></div><h1>${escapeHtml(title)}</h1><p class="intro">${escapeHtml(intro)}</p>`,
      foot: '',
    };
  }

  const total = preview.firstVotes + preview.secondVotes;
  const firstPct = total ? Math.round((preview.firstVotes / total) * 100) : 0;
  const secondPct = total ? 100 - firstPct : 0;
  const heading = preview.comparison && preview.secondTitle
    ? `${preview.firstTitle} vs ${preview.secondTitle}`
    : preview.firstTitle;
  const priceText = preview.comparison && preview.secondPrice !== undefined
    ? `${priceLabel(preview.price)} · ${priceLabel(preview.secondPrice)}`
    : priceLabel(preview.price);
  const kindTag = preview.comparison
    ? (english ? 'Comparison' : 'Karşılaştırma')
    : (english ? 'Buy or skip' : 'Al / Alma');
  const votesText = total
    ? (english ? `${total} votes` : `${total} oy`)
    : (english ? 'No votes yet' : 'Henüz oy yok');

  const ogSummary = preview.comparison
    ? (total
      ? `${firstPct}% ${truncate(preview.firstTitle, 24)} · ${secondPct}% ${truncate(preview.secondTitle ?? '', 24)} (${votesText})`
      : (english ? 'No votes yet · Cast the first vote' : 'Henüz oy yok · İlk oyu sen ver'))
    : (total
      ? (english ? `${firstPct}% Buy · ${votesText}` : `%${firstPct} Al · ${votesText}`)
      : (english ? 'No votes yet · Cast the first vote' : 'Henüz oy yok · İlk oyu sen ver'));

  const foot = english
    ? 'Open in the app to read details, comments and cast your vote.'
    : 'Detayları ve yorumları görmek, oy vermek için uygulamada aç.';
  const ogTitle = `${truncate(heading, 56)} · ${truncate(preview.question, 72)} — Alınır mı?`;
  const ogDescription = `${priceText} · ${ogSummary}. ${foot}`;

  const leftLabel = preview.comparison
    ? `%${firstPct} ${escapeHtml(truncate(preview.firstTitle, 22))}`
    : (english ? `${firstPct}% Buy` : `%${firstPct} Al`);
  const rightLabel = preview.comparison
    ? `%${secondPct} ${escapeHtml(truncate(preview.secondTitle ?? '', 22))}`
    : (english ? `${secondPct}% Skip` : `%${secondPct} Alma`);

  const pulseHtml = total
    ? `<div class="pulse${preview.comparison ? ' compare' : ''}">
        <div class="pulse-row"><span class="pulse-left">${leftLabel}</span><span class="pulse-right">${rightLabel}</span></div>
        <div class="bar"><div class="bar-a" style="width:${firstPct}%"></div><div class="bar-b" style="width:${secondPct}%"></div></div>
        <p class="pulse-sub">${escapeHtml(english ? `Community vote · ${votesText}` : `Topluluk oyu · ${votesText}`)}</p>
      </div>`
    : `<div class="pulse"><p class="pulse-sub">${escapeHtml(
        english ? 'No votes yet — open in the app to cast the first vote.' : 'Henüz oy yok — ilk oyu vermek için uygulamada aç.',
      )}</p></div>`;

  const crumb = [preview.category, preview.subcategory].filter(Boolean).join(' · ');
  const body = `
    <div class="top"><span class="brand">Alınır mı?</span><span class="tag">${escapeHtml(kindTag)}</span></div>
    ${crumb ? `<p class="crumb">${escapeHtml(crumb)}</p>` : ''}
    <h1>${escapeHtml(heading)}</h1>
    <span class="price">${escapeHtml(priceText)}</span>
    <p class="question">${escapeHtml(preview.question)}</p>
    ${pulseHtml}
  `;

  return {
    pageTitle: `${truncate(heading, 60)} · Alınır mı?`,
    ogTitle,
    ogDescription,
    body,
    foot: `<p class="foot">${escapeHtml(foot)}</p>`,
  };
}

export function questionLinks(lookupPost) {
  const hasWeb = existsSync(index);
  return async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return false;
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    const id = questionIdFromPath(path);
    const asset = hasWeb && (path === '/favicon.ico' || assetPath.test(path));
    if (!id && !path.startsWith('/q/') && !asset) return false;
    function send(code, body, type, cache = 'no-store') {
      response.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': cache,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
      return true;
    }
    if (!id) {
      const mime = mimeTypes[path.split('.').at(-1)];
      if (!asset || !mime) return send(404, 'Not found', 'text/plain; charset=utf-8');
      try {
        const bytes = await readFile(new URL(path.slice(1), webRoot));
        return send(200, bytes, mime, path === '/favicon.ico' ? 'no-cache' : 'public, max-age=31536000, immutable');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return send(404, 'Not found', 'text/plain; charset=utf-8');
      }
    }
    const pageType = 'text/html; charset=utf-8';
    if (hasWeb && url.searchParams.get('web') === '1') {
      return send(200, await readFile(index), pageType);
    }
    const english = url.searchParams.get('lang') === 'en'
      || (!url.searchParams.has('lang') && /^en\b/i.test(request.headers['accept-language'] ?? ''));
    const native = english ? 'Open in the app' : 'Uygulamada aç';
    const browser = english ? 'Continue in browser' : 'Tarayıcıda devam et';
    const preview = typeof lookupPost === 'function' ? lookupPost(id) : null;
    const view = buildPreview(preview, english);
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    return send(200, `<!doctype html><html lang="${english ? 'en' : 'tr'}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(view.pageTitle)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Alınır mı?">
<meta property="og:title" content="${escapeHtml(view.ogTitle)}">
<meta property="og:description" content="${escapeHtml(view.ogDescription)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${escapeHtml(view.ogTitle)}">
<meta name="twitter:description" content="${escapeHtml(view.ogDescription)}">
<style>${styles}</style>
<main>${view.body}
<div class="actions">
<a class="btn" href="${escapeHtml(questionAppLink(id))}">${escapeHtml(native)}</a>
${hasWeb ? `<a class="btn secondary" href="${escapeHtml(questionPath(id))}?web=1">${escapeHtml(browser)}</a>` : ''}
</div>${view.foot}</main></html>`, pageType);
  };
}
