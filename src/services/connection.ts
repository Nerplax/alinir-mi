import { toByteArray } from 'base64-js';
import { policyVersion } from '../../shared/policy';
import { currentLanguage, updateCountry } from '../i18n/locale';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { AppState as DeviceState, Platform } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action, AppState, Category, DiagnosticDevice, GalleryPhoto, Post, Profile, PublicProfile } from '../../shared/model';
import { deleteQuestionDraft } from '../features/questions/questionDraft';
import { questionIdFromPath } from '../../shared/questionLinks';
import { isOptimisticAction, replayOptimisticActions } from './optimistic';
import { applyDeltaReply, mergeBootstrapState, mergePartialData } from './stateMerge';
import {
  demoCheckUsername,
  demoConnect,
  demoFetchCollection,
  demoFetchMember,
  demoFetchPost,
  demoFetchProductDetail,
  demoFetchRankings,
  demoFetchSearch,
  demoPerform,
  demoReadFeed,
} from './demoBackend';

export const isStandaloneDemoMode = process.env.EXPO_PUBLIC_DEMO_MODE === '1';

const tokenKey = 'alinir-mi.session';
const draftOwnerKey = 'alinir-mi.draft-owner';
const hostname =
  Platform.OS === 'web'
    ? globalThis.location?.hostname
    : Constants.expoConfig?.hostUri?.replace(/^https?:\/\//, '').match(/^(\[[^\]]+\]|[^:/]+)/)?.[0];
const sharedWebOrigin =
  Platform.OS === 'web' && globalThis.location && questionIdFromPath(globalThis.location.pathname)
    ? globalThis.location.origin
    : undefined;
const api =
  process.env.EXPO_PUBLIC_API_URL ||
  (isStandaloneDemoMode && Platform.OS === 'web' && globalThis.location?.origin) ||
  sharedWebOrigin ||
  `http://${hostname || (Platform.OS === 'android' ? '10.0.2.2' : 'localhost')}:${process.env.EXPO_PUBLIC_API_PORT || '4311'}`;

export const apiAddress = api;
export function imageAddress(path: string) {
  return path.startsWith('/media/') || path.startsWith('/demo-photo/') ? api + path : path;
}

export type LinkPreview = {
  product: string;
  brand?: string;
  price?: number;
  store?: string;
  seenOn?: string;
  image?: string;
  specs?: string;
  url: string;
  blocked?: boolean;
};

export type SearchResponse = {
  models: { posts?: Post[]; [key: string]: unknown }[];
  posts: Post[];
  photos?: GalleryPhoto[];
  people: Record<string, PublicProfile>;
  totalModels: number;
  totalPosts: number;
};

export type RankingsResponse = {
  entries: { post: Post; count: number; average: number; rank: number; buyShare: number }[];
  weeklyAnswers: unknown[];
  weeklyPosts?: Post[];
  people: Record<string, PublicProfile>;
};

export type ProductDetailResponse = {
  page: { posts: Post[]; [key: string]: unknown } | null;
  photos: GalleryPhoto[];
  people: Record<string, PublicProfile>;
};

export type MemberProfileResponse = {
  person: PublicProfile;
  posts: Post[];
  people: Record<string, PublicProfile>;
};

export type CollectionResponse = {
  posts: Post[];
  people: Record<string, PublicProfile>;
};

export type UsernameAvailability = {
  available: boolean;
  normalized: string;
  reason?: string;
};
export type CheckUsername = (raw: string, signal?: AbortSignal) => Promise<UsernameAvailability>;

type Reply = {
  mode?: 'delta' | 'bootstrap';
  revision?: string;
  state?: AppState;
  me?: Profile;
  post?: Post;
  deletedPostId?: string;
  people?: Record<string, PublicProfile>;
  photos?: GalleryPhoto[];
  nextCursor?: string | null;
  token?: string;
  createdId?: string;
  recovery?: string;
  googleUrl?: string;
  appleChallenge?: string;
};

export type FeedPage = { posts: Post[]; nextCursor: string | null; people?: Record<string, PublicProfile> };
export type ReadFeed = (
  view: 'all' | 'interests',
  cursor: string | null,
  signal: AbortSignal,
  kind?: 'poll' | 'comparison',
) => Promise<FeedPage>;
export type FetchLinkPreview = (rawUrl: string) => Promise<LinkPreview>;
export type FetchSearch = (
  params: {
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
    questionOrder?: string;
    limit?: number;
  },
  signal?: AbortSignal,
) => Promise<SearchResponse | null>;
export type FetchRankings = (
  params: {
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
  },
  signal?: AbortSignal,
) => Promise<RankingsResponse | null>;
export type FetchCollection = (
  kind: 'authored' | 'saved',
  signal?: AbortSignal,
) => Promise<CollectionResponse | null>;

class RequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function rawRequest<T>(
  path: string,
  {
    method,
    token,
    body,
    etag,
    headers: extraHeaders,
    signal,
  }: {
    method?: 'GET' | 'POST';
    token?: string;
    body?: unknown;
    etag?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {},
): Promise<{ data: T | null; etag?: string }> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const result = await fetch(api + path, {
      method: method ?? (body !== undefined || path === '/session' ? 'POST' : 'GET'),
      headers: {
        ...(etag && { 'If-None-Match': etag }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...extraHeaders,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (etag && result.status === 304) return { data: null, etag };
    const parsed = await result.json();
    const nextEtag = result.headers.get('etag') ?? undefined;
    if (!result.ok) throw new RequestError(parsed.message, result.status);
    if (parsed?.country) updateCountry(parsed.country);
    return { data: parsed as T, etag: nextEtag };
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('Sunucuya bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

async function uploadBinaryPhoto(token: string, raw: string): Promise<string> {
  if (!raw || raw.startsWith('upload:')) return raw;
  try {
    const bytes = toByteArray(raw);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch(api + '/media/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
        },
        body: bytes as unknown as BodyInit,
        signal: controller.signal,
      });
      if (!response.ok) return raw;
      const parsed = (await response.json()) as { uploadId?: string };
      return parsed?.uploadId || raw;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return raw;
  }
}

async function uploadPhotoArray(token: string, list?: string[]): Promise<string[] | undefined> {
  if (!list?.length) return list;
  const out: string[] = [];
  for (const item of list) out.push(await uploadBinaryPhoto(token, item));
  return out;
}

async function prepareActionForBinaryUpload(token: string, action: Action): Promise<Action> {
  if (action.type === 'question' || action.type === 'editQuestion') {
    const q = action.question;
    const has = Boolean(q.photo || q.photos?.length || q.contenderPhoto || q.contenderPhotos?.length);
    if (!has) return action;
    return {
      ...action,
      question: {
        ...q,
        ...(q.photo ? { photo: await uploadBinaryPhoto(token, q.photo) } : {}),
        ...(q.photos?.length ? { photos: await uploadPhotoArray(token, q.photos) } : {}),
        ...(q.contenderPhoto ? { contenderPhoto: await uploadBinaryPhoto(token, q.contenderPhoto) } : {}),
        ...(q.contenderPhotos?.length ? { contenderPhotos: await uploadPhotoArray(token, q.contenderPhotos) } : {}),
      },
    };
  }
  if (action.type === 'entry') {
    const e = action.entry;
    if (!e.photo && !e.photos?.length) return action;
    return {
      ...action,
      entry: {
        ...e,
        ...(e.photo ? { photo: await uploadBinaryPhoto(token, e.photo) } : {}),
        ...(e.photos?.length ? { photos: await uploadPhotoArray(token, e.photos) } : {}),
      },
    };
  }
  if (action.type === 'profile') {
    if (!action.photo) return action;
    return {
      ...action,
      photo: await uploadBinaryPhoto(token, action.photo),
    };
  }
  if (
    action.type === 'ballot' ||
    action.type === 'monthReview' ||
    action.type === 'experience' ||
    action.type === 'gallery'
  ) {
    if (!action.photo && !action.photos?.length) return action;
    return {
      ...action,
      ...(action.photo ? { photo: await uploadBinaryPhoto(token, action.photo) } : {}),
      ...(action.photos?.length ? { photos: await uploadPhotoArray(token, action.photos) } : {}),
    };
  }
  return action;
}

async function request(
  path: string,
  token?: string,
  payload?: Action,
  previous?: string,
  signal?: AbortSignal,
  headers?: Record<string, string>,
): Promise<Reply | null> {
  const { data, etag } = await rawRequest<Reply>(path, {
    token,
    body: payload,
    etag: previous,
    headers,
    signal,
  });
  if (data === null) return null;
  if (etag) data.revision = etag;
  return data;
}

async function loadToken() {
  if (Platform.OS === 'web') return globalThis.localStorage.getItem(tokenKey);
  return SecureStore.getItemAsync(tokenKey);
}

export async function sendCrashDiagnostic(
  owner: string,
  source: 'render' | 'runtime',
  errorName: string,
  device: DiagnosticDevice,
) {
  try {
    const token = await loadToken();
    if (token) {
      await request('/action', token, { type: 'crashDiagnostic', owner, source, errorName, device }, undefined, undefined, {
        'X-Alinir-Mode': 'delta',
      });
    }
  } catch {
    /* The app can recover even when diagnostics are offline. */
  }
}

async function saveToken(token: string) {
  if (Platform.OS === 'web') globalThis.localStorage.setItem(tokenKey, token);
  else await SecureStore.setItemAsync(tokenKey, token);
}

async function rememberDraftOwner(token: string, me?: Profile) {
  const record = me?.account ? JSON.stringify({ id: me.id, session: token.slice(-12) }) : '';
  try {
    if (Platform.OS === 'web') localStorage.setItem(draftOwnerKey, record);
    else await SecureStore.setItemAsync(draftOwnerKey, record);
  } catch {
    /* Drafts still work when the account can be loaded from the server. */
  }
}

async function offlineOwner(token: string): Promise<string | undefined> {
  try {
    const record =
      Platform.OS === 'web' ? localStorage.getItem(draftOwnerKey) : await SecureStore.getItemAsync(draftOwnerKey);
    const value = record && JSON.parse(record);
    if (value && value.session === token.slice(-12) && /^[a-z0-9-]+$/i.test(value.id)) return value.id;
  } catch {
    /* No account is available for offline access. */
  }
}

export type Perform = (action: Action) => Promise<Reply | null>;

type PendingOptimistic = { id: number; action: Action };

const MIN_SYNC_MS = 15_000;
const MAX_SYNC_MS = 60_000;
const BACKGROUND_FEED_REFRESH_COOLDOWN_MS = 60_000;

export function useConnection() {
  const [welcome, setWelcome] = useState(false);
  const [draftOwner, setDraftOwner] = useState<string>();
  const [state, setState] = useState<AppState>();
  const [recovery, setRecovery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const session = useRef('');
  const [mediaToken, setMediaToken] = useState('');
  const confirmedState = useRef<AppState | undefined>(undefined);
  const optimisticQueue = useRef<PendingOptimistic[]>([]);
  const nextOptimisticId = useRef(1);
  const actionChain = useRef<Promise<unknown>>(Promise.resolve());
  const blockingCount = useRef(0);
  const connecting = useRef(false);
  const identityEpoch = useRef(0);
  const [syncRequired, setSyncRequired] = useState(false);
  const refreshId = useRef(0);
  const revision = useRef('');
  const reading = useRef(false);
  const unchangedStreak = useRef(0);
  const lastSyncMeta = useRef<{ memberRev?: number; unread?: number; lastBootstrapAt: number }>({
    lastBootstrapAt: 0,
  });

  const publishState = useCallback((authoritative: AppState | undefined) => {
    confirmedState.current = authoritative;
    if (!authoritative) {
      setState(undefined);
      return;
    }
    setState(replayOptimisticActions(authoritative, optimisticQueue.current.map(entry => entry.action)));
  }, []);

  const mergeSlice = useCallback(
    (slice: { posts?: Post[]; people?: Record<string, PublicProfile>; photos?: GalleryPhoto[] }) => {
      const next = mergePartialData(confirmedState.current, slice);
      if (next && next !== confirmedState.current) publishState(next);
    },
    [publishState],
  );

  const connect = useCallback(
    async (accepted = false) => {
      if (connecting.current) return;
      connecting.current = true;
      refreshId.current++;
      setRecovery('');
      revision.current = '';
      optimisticQueue.current = [];
      unchangedStreak.current = 0;
      lastSyncMeta.current = { lastBootstrapAt: 0 };
      const epoch = identityEpoch.current;
      blockingCount.current++;
      setBusy(true);
      setError('');
      let stored: string | null = null;
      try {
        if (isStandaloneDemoMode) {
          const demo = demoConnect(accepted);
          if (epoch !== identityEpoch.current) return;
          if (!demo) {
            setWelcome(true);
            return;
          }
          session.current = demo.token;
          setMediaToken(demo.token);
          setWelcome(false);
          setDraftOwner(undefined);
          publishState(demo.state);
          return;
        }
        stored = await loadToken();
        if (stored) {
          try {
            const reply = await request('/bootstrap', stored);
            if (epoch !== identityEpoch.current || !reply?.state) return;
            revision.current = reply.revision ?? '';
            session.current = stored;
            setMediaToken(stored);
            await rememberDraftOwner(stored, reply.state.me);
            if (epoch !== identityEpoch.current) return;
            setDraftOwner(undefined);
            publishState(reply.state);
            return;
          } catch (err) {
            if (!(err instanceof RequestError) || err.status !== 401) throw err;
            if (epoch !== identityEpoch.current) return;
            session.current = '';
            setMediaToken('');
            publishState(undefined);
            setRecovery('');
            setDraftOwner(undefined);
          }
        }
        if (!accepted) {
          setWelcome(true);
          return;
        }
        const reply = await request('/session');
        if (epoch !== identityEpoch.current) return;
        if (!reply?.token) throw new Error('Oturum oluşturulamadı.');
        await saveToken(reply.token);
        session.current = reply.token;
        setMediaToken(reply.token);
        const acceptedReply = await request(
          '/action',
          reply.token,
          { type: 'acceptTerms', version: policyVersion, language: currentLanguage() },
          undefined,
          undefined,
          { 'X-Alinir-Mode': 'delta' },
        );
        if (epoch !== identityEpoch.current) return;
        setWelcome(false);
        if (acceptedReply?.state) publishState(acceptedReply.state);
      } catch (err) {
        const owner = stored && err instanceof RequestError && !err.status ? await offlineOwner(stored) : undefined;
        if (epoch !== identityEpoch.current) return;
        setDraftOwner(owner || undefined);
        setError(err instanceof RequestError ? err.message : 'Oturum açılamadı. Tekrar dene.');
      } finally {
        connecting.current = false;
        blockingCount.current = Math.max(0, blockingCount.current - 1);
        setBusy(blockingCount.current > 0);
      }
    },
    [publishState],
  );

  const perform: Perform = useCallback(
    action => {
      if (!session.current) return Promise.resolve(null);
      const epoch = identityEpoch.current;
      const optimistic = isOptimisticAction(action) && !!confirmedState.current;
      let optId: number | undefined;

      if (optimistic && confirmedState.current) {
        optId = nextOptimisticId.current++;
        optimisticQueue.current = [...optimisticQueue.current, { id: optId, action }];
        setState(replayOptimisticActions(confirmedState.current, optimisticQueue.current.map(entry => entry.action)));
      } else {
        blockingCount.current++;
        setBusy(true);
      }
      setError('');
      unchangedStreak.current = 0;

      const task = actionChain.current
        .catch(() => undefined)
        .then(async (): Promise<Reply | null> => {
          if (epoch !== identityEpoch.current || !session.current) return null;
          refreshId.current++;
          try {
            if (isStandaloneDemoMode) {
              const reply = demoPerform(action);
              if (epoch !== identityEpoch.current) return null;
              if (optId !== undefined) {
                optimisticQueue.current = optimisticQueue.current.filter(entry => entry.id !== optId);
              }
              if (reply.token) {
                session.current = reply.token;
                setMediaToken(reply.token);
                setRecovery(reply.recovery ?? '');
              }
              publishState(reply.state);
              return reply;
            }
            const previousOwner =
              action.type === 'account' && action.op === 'delete'
                ? await offlineOwner(session.current)
                : undefined;
            const preparedAction = await prepareActionForBinaryUpload(session.current, action);
            const reply = await request('/action', session.current, preparedAction, undefined, undefined, {
              'X-Alinir-Mode': 'delta',
            });
            revision.current = '';
            if (epoch !== identityEpoch.current || !reply) return null;
            if (optId !== undefined) {
              optimisticQueue.current = optimisticQueue.current.filter(entry => entry.id !== optId);
            }
            const nextState = applyDeltaReply(confirmedState.current, reply);
            if (reply.token) {
              await saveToken(reply.token);
              await rememberDraftOwner(reply.token, nextState?.me ?? reply.me);
              if (previousOwner) await deleteQuestionDraft(previousOwner);
              session.current = reply.token;
              setMediaToken(reply.token);
              setRecovery(reply.recovery ?? '');
            }
            if (nextState) publishState(nextState);
            return reply;
          } catch (err) {
            if (optId !== undefined) {
              optimisticQueue.current = optimisticQueue.current.filter(entry => entry.id !== optId);
              if (confirmedState.current && epoch === identityEpoch.current) {
                setState(
                  replayOptimisticActions(confirmedState.current, optimisticQueue.current.map(entry => entry.action)),
                );
              }
            }
            if (epoch === identityEpoch.current) {
              setError(err instanceof Error ? err.message : 'İşlem tamamlanamadı.');
            }
            return null;
          } finally {
            if (!optimistic) {
              blockingCount.current = Math.max(0, blockingCount.current - 1);
              setBusy(blockingCount.current > 0);
            }
          }
        });

      actionChain.current = task;
      return task;
    },
    [publishState],
  );

  const refresh = useCallback(
    async (forceFull = false) => {
      if (
        !session.current ||
        connecting.current ||
        reading.current ||
        blockingCount.current > 0 ||
        optimisticQueue.current.length > 0
      ) {
        return;
      }
      reading.current = true;
      const id = ++refreshId.current;
      try {
        if (isStandaloneDemoMode) {
          const demo = demoConnect(false);
          if (id === refreshId.current && demo?.state) publishState(demo.state);
          return;
        }
        if (Platform.OS === 'web' && (await loadToken()) !== session.current) {
          await connect();
          return;
        }
        // Lightweight /sync probe avoids any payload transfer when nothing changed.
        if (!forceFull && revision.current) {
          const sync = await rawRequest<{
            revision: string;
            feedRev?: number;
            memberRev?: number;
            unread: number;
          }>('/sync', {
            token: session.current,
            etag: revision.current,
          });
          if (id !== refreshId.current) return;
          if (sync.data === null) {
            unchangedStreak.current = Math.min(unchangedStreak.current + 1, 3);
            return;
          }
          const personalChanged =
            sync.data.memberRev === undefined ||
            sync.data.memberRev !== lastSyncMeta.current.memberRev ||
            sync.data.unread !== lastSyncMeta.current.unread;
          const cooledDown = Date.now() - lastSyncMeta.current.lastBootstrapAt >= BACKGROUND_FEED_REFRESH_COOLDOWN_MS;
          if (!personalChanged && !cooledDown) {
            unchangedStreak.current = Math.min(unchangedStreak.current + 1, 3);
            return;
          }
          lastSyncMeta.current = {
            memberRev: sync.data.memberRev,
            unread: sync.data.unread,
            lastBootstrapAt: Date.now(),
          };
        }
        const reply = await request('/bootstrap', session.current, undefined, forceFull ? '' : revision.current);
        if (id === refreshId.current && reply?.state) {
          revision.current = reply.revision ?? '';
          lastSyncMeta.current.lastBootstrapAt = Date.now();
          unchangedStreak.current = 0;
          publishState(mergeBootstrapState(confirmedState.current, reply.state, forceFull));
        }
      } catch (err) {
        if (err instanceof RequestError && err.status === 401 && id === refreshId.current && !connecting.current) {
          await connect();
        }
      } finally {
        reading.current = false;
      }
    },
    [connect, publishState],
  );

  const readFeed: ReadFeed = useCallback(
    async (view, cursor, signal, kind) => {
      if (isStandaloneDemoMode) {
        const page = demoReadFeed(view, cursor, kind);
        mergeSlice({ posts: page.posts, people: page.people });
        return page;
      }
      const query = new URLSearchParams({ view, includePeople: '1' });
      if (cursor) query.set('cursor', cursor);
      if (kind) query.set('kind', kind);
      const { data } = await rawRequest<FeedPage>(`/feed?${query}`, { token: session.current, signal });
      const page: FeedPage = data ?? { posts: [], nextCursor: null };
      if (page.posts.length || page.people) {
        mergeSlice({ posts: page.posts, people: page.people });
      }
      return page;
    },
    [mergeSlice],
  );

  const checkUsername: CheckUsername = useCallback(async (raw, signal) => {
    if (isStandaloneDemoMode) return demoCheckUsername(raw);
    if (!session.current) return { available: false, normalized: '', reason: 'Oturum bulunamadı.' };
    const { data } = await rawRequest<UsernameAvailability>(
      `/username-available?u=${encodeURIComponent(raw)}`,
      { token: session.current, signal },
    );
    return data ?? { available: false, normalized: '' };
  }, []);

  const fetchLinkPreview: FetchLinkPreview = useCallback(async rawUrl => {
    if (isStandaloneDemoMode) {
      throw new RequestError('Web önizleme modunda linkten otomatik okuma kapalı; ürün adını elle girebilirsin.');
    }
    if (!session.current) throw new RequestError('Oturum bulunamadı.', 401);
    const { data } = await rawRequest<{ preview: LinkPreview }>('/link-preview', {
      method: 'POST',
      token: session.current,
      body: { url: rawUrl },
    });
    if (!data?.preview) throw new RequestError('Bu sayfadan ürün bilgisi okunamadı. Elle girebilirsin.');
    return data.preview;
  }, []);

  const fetchSearch: FetchSearch = useCallback(
    async (params, signal) => {
      if (isStandaloneDemoMode) {
        const data = demoFetchSearch(params);
        const modelPosts = (data.models ?? []).flatMap(m => (Array.isArray(m?.posts) ? m.posts : []));
        mergeSlice({ posts: [...data.posts, ...modelPosts], photos: data.photos, people: data.people });
        return data;
      }
      if (!session.current) return null;
      const query = new URLSearchParams();
      if (params.q) query.set('q', params.q);
      if (params.request) query.set('request', params.request);
      if (params.category) query.set('category', params.category);
      if (params.sub) query.set('sub', params.sub);
      if (params.brand) query.set('brand', params.brand);
      if (params.minPrice !== undefined) query.set('minPrice', String(params.minPrice));
      if (params.budget !== undefined) query.set('budget', String(params.budget));
      if (params.minScore !== undefined) query.set('minScore', String(params.minScore));
      if (params.minRatings !== undefined) query.set('minRatings', String(params.minRatings));
      if (params.withPhotos) query.set('withPhotos', '1');
      for (const f of params.features ?? []) query.append('feature', f);
      if (params.kind) query.set('kind', params.kind);
      if (params.order) query.set('order', params.order);
      if (params.questionOrder) query.set('questionOrder', params.questionOrder);
      if (params.limit) query.set('limit', String(params.limit));
      const { data } = await rawRequest<SearchResponse>(`/search?${query}`, { token: session.current, signal });
      if (data) {
        const modelPosts = (data.models ?? []).flatMap(m => (Array.isArray(m?.posts) ? m.posts : []));
        mergeSlice({ posts: [...data.posts, ...modelPosts], photos: data.photos, people: data.people });
      }
      return data;
    },
    [mergeSlice],
  );

  const fetchRankings: FetchRankings = useCallback(
    async (params, signal) => {
      if (isStandaloneDemoMode) {
        const data = demoFetchRankings(params);
        mergeSlice({
          posts: [...data.entries.map(item => item.post), ...(data.weeklyPosts ?? [])],
          people: data.people,
        });
        return data;
      }
      if (!session.current) return null;
      const query = new URLSearchParams();
      if (params.days) query.set('days', String(params.days));
      if (params.category) query.set('category', params.category);
      if (params.sub) query.set('sub', params.sub);
      if (params.criterion) query.set('criterion', params.criterion);
      if (params.brand) query.set('brand', params.brand);
      if (params.sort) query.set('sort', params.sort);
      if (params.minPrice !== undefined) query.set('minPrice', String(params.minPrice));
      if (params.budget !== undefined) query.set('budget', String(params.budget));
      if (params.minScore !== undefined) query.set('minScore', String(params.minScore));
      if (params.minRatings !== undefined) query.set('minRatings', String(params.minRatings));
      if (params.withPhotos) query.set('withPhotos', '1');
      if (params.onlyBuy) query.set('onlyBuy', '1');
      const { data } = await rawRequest<RankingsResponse>(`/rankings?${query}`, { token: session.current, signal });
      if (data) {
        mergeSlice({
          posts: [...data.entries.map(item => item.post), ...(data.weeklyPosts ?? [])],
          people: data.people,
        });
      }
      return data;
    },
    [mergeSlice],
  );

  const fetchCollection: FetchCollection = useCallback(
    async (kind, signal) => {
      if (isStandaloneDemoMode) {
        const data = demoFetchCollection(kind);
        mergeSlice({ posts: data.posts, people: data.people });
        return data;
      }
      if (!session.current) return null;
      const { data } = await rawRequest<CollectionResponse>(
        `/me/posts?kind=${encodeURIComponent(kind)}`,
        { token: session.current, signal },
      );
      if (data) mergeSlice({ posts: data.posts, people: data.people });
      return data;
    },
    [mergeSlice],
  );

  const fetchPost = useCallback(
    async (postId: string, signal?: AbortSignal) => {
      if (isStandaloneDemoMode) {
        const data = demoFetchPost(postId);
        if (data?.post) mergeSlice({ posts: [data.post], people: data.people });
        return data;
      }
      if (!session.current) return null;
      const { data } = await rawRequest<{ post: Post; people: Record<string, PublicProfile> }>(
        `/posts/${encodeURIComponent(postId)}`,
        { token: session.current, signal },
      );
      if (data?.post) mergeSlice({ posts: [data.post], people: data.people });
      return data;
    },
    [mergeSlice],
  );

  const fetchMember = useCallback(
    async (memberId: string, signal?: AbortSignal) => {
      if (isStandaloneDemoMode) {
        const data = demoFetchMember(memberId);
        if (data) mergeSlice({ posts: data.posts, people: data.people });
        return data;
      }
      if (!session.current) return null;
      const { data } = await rawRequest<MemberProfileResponse>(
        `/members/${encodeURIComponent(memberId)}`,
        { token: session.current, signal },
      );
      if (data) mergeSlice({ posts: data.posts, people: data.people });
      return data;
    },
    [mergeSlice],
  );

  const fetchProductDetail = useCallback(
    async (key: string, signal?: AbortSignal) => {
      if (isStandaloneDemoMode) {
        const data = demoFetchProductDetail(key);
        mergeSlice({ posts: data.page?.posts, photos: data.photos, people: data.people });
        return data;
      }
      if (!session.current) return null;
      const { data } = await rawRequest<ProductDetailResponse>(
        `/products/detail?key=${encodeURIComponent(key)}`,
        { token: session.current, signal },
      );
      if (data) {
        mergeSlice({
          posts: data.page?.posts,
          photos: data.photos,
          people: data.people,
        });
      }
      return data;
    },
    [mergeSlice],
  );

  useEffect(() => {
    if (syncRequired && !busy) {
      setSyncRequired(false);
      void connect();
    }
  }, [busy, syncRequired, connect]);

  useEffect(() => {
    void connect();
    const storageChanged = (event: StorageEvent) => {
      if (event.key !== tokenKey && event.key !== null) return;
      identityEpoch.current++;
      refreshId.current++;
      optimisticQueue.current = [];
      publishState(undefined);
      setMediaToken('');
      setRecovery('');
      setDraftOwner(undefined);
      setSyncRequired(true);
    };
    if (Platform.OS === 'web') window.addEventListener('storage', storageChanged);

    const active = () =>
      Platform.OS === 'web' ? document.visibilityState === 'visible' : DeviceState.currentState === 'active';

    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const scheduleNext = () => {
      if (disposed) return;
      const delay = Math.min(MAX_SYNC_MS, MIN_SYNC_MS + unchangedStreak.current * 15_000);
      timer = setTimeout(async () => {
        if (active()) await refresh(false);
        scheduleNext();
      }, delay);
    };

    const onWake = () => {
      if (!active()) return;
      unchangedStreak.current = 0;
      lastSyncMeta.current.lastBootstrapAt = 0;
      void refresh(false);
    };

    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onWake);
    const subscription = Platform.OS === 'web' ? undefined : DeviceState.addEventListener('change', onWake);
    scheduleNext();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      subscription?.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onWake);
      if (Platform.OS === 'web') window.removeEventListener('storage', storageChanged);
      refreshId.current++;
    };
  }, [connect, refresh, publishState]);

  return {
    welcome,
    state,
    error,
    busy,
    connect,
    perform,
    refresh: () => refresh(true),
    readFeed,
    checkUsername,
    fetchLinkPreview,
    fetchSearch,
    fetchRankings,
    fetchPost,
    fetchMember,
    fetchCollection,
    fetchProductDetail,
    recovery,
    mediaToken,
    draftOwner,
    dismissRecovery: () => setRecovery(''),
    clearError: () => setError(''),
  };
}
