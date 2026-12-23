import type { AppState, GalleryPhoto, Post, Profile, PublicProfile } from '../../shared/model.ts';

export type DeltaReplyPayload = {
  mode?: 'delta' | 'bootstrap';
  state?: AppState;
  me?: Profile;
  post?: Post;
  deletedPostId?: string;
  people?: Record<string, PublicProfile>;
  photos?: GalleryPhoto[];
};

const MAX_CACHED_POSTS = 240;

export function prunePosts(posts: Post[], me?: Profile): Post[] {
  if (posts.length <= MAX_CACHED_POSTS) return posts;
  const pinned = new Set<string>([
    ...(me?.saved ?? []),
    ...(me?.following ?? []),
    ...(me?.notices ?? []).map(n => n.postId).filter(Boolean),
  ]);
  const kept: Post[] = [];
  const rest: Post[] = [];
  for (const post of posts) {
    if (post.authorId === me?.id || pinned.has(post.id)) kept.push(post);
    else rest.push(post);
  }
  const allowance = Math.max(0, MAX_CACHED_POSTS - kept.length);
  if (kept.length >= MAX_CACHED_POSTS) return kept.slice(0, MAX_CACHED_POSTS);
  return [...kept, ...rest.slice(0, allowance)].sort(
    (a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
}

export function mergePosts(existing: Post[], incoming: Post[], deletedId?: string, me?: Profile): Post[] {
  const byId = new Map<string, Post>();
  for (const post of existing) {
    if (post.id !== deletedId) byId.set(post.id, post);
  }
  for (const post of incoming) {
    if (post.id !== deletedId) byId.set(post.id, post);
  }
  const sorted = [...byId.values()].sort(
    (a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
  return prunePosts(sorted, me);
}

export function mergePeople(
  existing: Record<string, PublicProfile>,
  incoming?: Record<string, PublicProfile>,
): Record<string, PublicProfile> {
  if (!incoming) return existing;
  const keys = Object.keys(incoming);
  if (!keys.length) return existing;
  return { ...existing, ...incoming };
}

export function mergePhotos(
  existing: GalleryPhoto[] | undefined,
  incoming: GalleryPhoto[] | undefined,
): GalleryPhoto[] {
  if (!incoming) return existing ?? [];
  const seen = new Set<string>();
  const out: GalleryPhoto[] = [];
  for (const item of [...incoming, ...(existing ?? [])]) {
    const key = `${item.authorId}:${item.image}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Applies either a full/bootstrap AppState snapshot or a lightweight delta response
 * from POST /action (X-Alinir-Mode: delta) onto the current confirmed AppState.
 */
export function applyDeltaReply(current: AppState | undefined, reply: DeltaReplyPayload): AppState | undefined {
  if (reply.state) return reply.state;
  if (reply.mode !== 'delta' || !current) return current;
  const nextMe = reply.me ?? current.me;
  return {
    me: nextMe,
    posts:
      reply.post || reply.deletedPostId
        ? mergePosts(current.posts, reply.post ? [reply.post] : [], reply.deletedPostId, nextMe)
        : current.posts,
    people: mergePeople(current.people, reply.people),
    photos: reply.photos !== undefined ? reply.photos : current.photos,
  };
}

/**
 * Merges a refreshed GET /bootstrap snapshot into existing client state while
 * keeping deeper paginated posts intact unless a hard replace or account switch occurs.
 */
export function mergeBootstrapState(
  current: AppState | undefined,
  boot: AppState,
  replace = false,
): AppState {
  if (replace || !current || current.me.id !== boot.me.id || (!boot.me.account && !boot.posts.length)) {
    return boot;
  }
  return {
    me: boot.me,
    posts: mergePosts(current.posts, boot.posts, undefined, boot.me),
    people: mergePeople(current.people, boot.people),
    photos: mergePhotos(current.photos, boot.photos),
  };
}

/**
 * Merges on-demand server slices (feed page, /posts/:id, /members/:id, /search, /rankings, /products/detail)
 * into the client's normalized AppState cache.
 */
export function mergePartialData(
  current: AppState | undefined,
  slice: { posts?: Post[]; people?: Record<string, PublicProfile>; photos?: GalleryPhoto[] },
): AppState | undefined {
  if (!current) return current;
  const hasPosts = Boolean(slice.posts?.length);
  const hasPeople = Boolean(slice.people && Object.keys(slice.people).length);
  const hasPhotos = Boolean(slice.photos?.length);
  if (!hasPosts && !hasPeople && !hasPhotos) return current;
  return {
    ...current,
    posts: hasPosts ? mergePosts(current.posts, slice.posts!, undefined, current.me) : current.posts,
    people: hasPeople ? mergePeople(current.people, slice.people) : current.people,
    photos: hasPhotos ? mergePhotos(current.photos, slice.photos) : current.photos,
  };
}
