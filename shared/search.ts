import { english } from './catalog-en.ts';
import { catalog } from './catalog.ts';
import { categories, normalize } from './model.ts';
import type { Category, Post } from './model.ts';

function words(value: string) {
  return normalize(value).match(/[\p{L}\p{N}]+/gu) ?? [];
}

function matches(terms: string[], candidates: string[]) {
  return terms.every(term => candidates.some(word => word.startsWith(term)));
}

export function featureWords(input:string) {
  return normalize(input).replace(/\bwireless\b/g,'kablosuz').replace(/\bwired\b/g,'kablolu')
    .replace(/\bover[- ]ear\b/g,'kulak ustu').replace(/\bin[- ]ear\b/g,'kulak ici')
    .replace(/\bblack\b/g,'siyah').replace(/\bwhite\b/g,'beyaz');
}

export function bilingualPath(category:Category,sub:string) {
  const path=categoryPath(category,sub);
  return path+' '+(sub==='Ayakkabı' || path.includes(' › Ayakkabı › ') ? 'shoes ' : '')+path.split(' › ').map(s=>english[s] ?? s).join(' ');
}

export function matchesCatalogQuery(query: string, category: Category, sub: string) {
  return matches(words(query), words(bilingualPath(category, sub)));
}

export function categoryPath(category: Category, sub: string) {
  const parent = catalog[category].find(group => group.items.includes(sub))?.parent;
  return [category, parent === sub ? undefined : parent, sub].filter(Boolean).join(' › ');
}

const paths = categories.filter(category => category !== 'Diğer').flatMap(category => {
  const items = ['', ...catalog[category].flatMap(group => group.items)];
  return items.map(sub => {
    const label = categoryPath(category, sub);
    const name = normalize(sub || category);
    return { category, sub, label, name, tokens: words(bilingualPath(category,sub)), nameTokens: words(name+' '+(english[sub || category] ?? '')) };
  });
});

export function categorySuggestions(query: string) {
  const terms = words(query);
  if (!terms.length) return [];
  const exact = terms.join(' ');
  const rank = (path: typeof paths[number]) =>
    path.name === exact ? 0 : matches(terms, path.nameTokens) ? 1 : 2;
  return paths.filter(path => matches(terms, path.tokens))
    .sort((a, b) => rank(a) - rank(b) || a.label.length - b.label.length)
    .slice(0, 6);
}

export function searchQuestions(posts: Post[], query: string, category?: Category, sub = '') {
  const terms = words(query);
  return posts.filter(post => {
    if (category && post.category !== category) return false;
    if (sub && post.subcategory !== sub) {
      const group = catalog[post.category].find(item => item.items.includes(post.subcategory));
      if (group?.parent !== sub) return false;
    }
    if (!terms.length) return true;
    const fields = [post.product, post.question, bilingualPath(post.category, post.subcategory),
      post.brand, post.contender?.product, post.contender?.brand, post.details, post.specs];
    return matches(terms, words(fields.join(' ')));
  });
}
