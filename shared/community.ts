import { canRespond, participation, productKey, productsOf } from './model.ts';
import type { AppState, Post } from './model.ts';
import { CATEGORY_TIERS } from './badges.ts';

export const contributionBadge = { answers: CATEGORY_TIERS[0].answers, people: CATEGORY_TIERS[0].people };

export function advisedOn(post: Post, memberId: string) {
  return Object.hasOwn(post.votes, memberId)
    || Object.hasOwn(post.ballots ?? {}, memberId)
    || !!post.rounds?.some(round => Object.hasOwn(round.votes, memberId))
    || post.entries.some(entry => entry.authorId === memberId);
}

export function adviserIds(post: Post): string[] {
  return [
    ...new Set([
      ...Object.keys(post.votes),
      ...Object.keys(post.ballots ?? {}),
      ...(post.rounds ?? []).flatMap(round => Object.keys(round.votes)),
      ...post.entries.map(entry => entry.authorId),
    ]),
  ];
}

export function questionsToHelp({posts,me}: AppState, offered?: ReadonlySet<string>) {
  const interests = new Set(me.interests);
  return posts.filter(post => !offered?.has(post.id) && post.authorId !== me.id && !post.decision && canRespond(post,me)
      && (participation(post) < 3 || !post.entries.length) && !advisedOn(post,me.id))
    .sort((a,b) => Number(interests.has(b.category)) - Number(interests.has(a.category))
      || participation(a) - participation(b)
      || a.entries.length - b.entries.length
      || b.createdAt - a.createdAt)
    .slice(0,3);
}

export function questionsForOwners({posts,me}: AppState) {
  const keys = new Set(me.owned?.map(productKey));
  if (!keys.size) return [];
  return posts.filter(post => post.authorId !== me.id && !post.decision && canRespond(post,me)
    && !post.entries.some(entry => entry.authorId === me.id)
    && productsOf(post).some(item => keys.has(productKey(item))));
}

export function weeklyHelpfulAnswers({posts,people}: AppState, now = Date.now()) {
  const since = now - 7 * 86_400_000;
  const candidates = posts.flatMap(post => post.entries.flatMap(entry => {
    if (!entry.createdAt || entry.createdAt < since || entry.createdAt > now || !people[entry.authorId]) return [];
    const reactions = new Set(entry.helpful.filter(id => id !== entry.authorId && Object.hasOwn(people,id))).size;
    return reactions >= 2 ? [{post,entry,reactions,createdAt:entry.createdAt}] : [];
  })).sort((a,b) => b.reactions - a.reactions || b.createdAt - a.createdAt);
  const authors = new Set<string>();
  return candidates.filter(({entry}) => {
    if (authors.has(entry.authorId) || authors.size >= 3) return false;
    authors.add(entry.authorId);
    return true;
  });
}
