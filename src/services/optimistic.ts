import { canRespond, consultationIsOver, productKey } from '../../shared/model.ts';
import type { Action, AppState } from '../../shared/model.ts';

export const OPTIMISTIC_ACTION_TYPES = new Set<Action['type']>([
  'vote',
  'voteReason',
  'ballot',
  'save',
  'follow',
  'shortlist',
  'helpful',
  'entryReaction',
  'readNotices',
]);

export function isOptimisticAction(action: Action): boolean {
  if (action.type === 'ballot') {
    // Only apply instant optimistic toggle when there are no photo uploads to process on the server.
    return !action.photo && !action.photos?.length;
  }
  return OPTIMISTIC_ACTION_TYPES.has(action.type);
}

/**
 * Pure optimistic reducer for instant UI feedback on common interactive actions.
 * Returns a new AppState if the action can be optimistically applied, or null otherwise.
 */
export function applyOptimisticAction(state: AppState, action: Action): AppState | null {
  const { me } = state;

  switch (action.type) {
    case 'save': {
      const saved = me.saved.includes(action.postId)
        ? me.saved.filter(id => id !== action.postId)
        : [action.postId, ...me.saved];
      return { ...state, me: { ...me, saved } };
    }

    case 'follow': {
      const current = me.following ?? [];
      const following = action.enabled
        ? current.includes(action.postId)
          ? current
          : [...current, action.postId]
        : current.filter(id => id !== action.postId);
      return { ...state, me: { ...me, following } };
    }

    case 'shortlist': {
      const key = productKey(action.product);
      const list = me.shortlist ?? [];
      if (!action.enabled) {
        return { ...state, me: { ...me, shortlist: list.filter(item => productKey(item) !== key) } };
      }
      if (list.some(item => productKey(item) === key)) return state;
      if (list.length >= 3) return null;
      return { ...state, me: { ...me, shortlist: [...list, action.product] } };
    }

    case 'readNotices': {
      const notices = me.notices?.map(notice =>
        action.noticeId === undefined || notice.id === action.noticeId ? { ...notice, read: true } : notice,
      );
      const reportHistory = me.reportHistory?.map(receipt =>
        action.noticeId === undefined || receipt.id === action.noticeId ? { ...receipt, read: true } : receipt,
      );
      return { ...state, me: { ...me, notices, reportHistory } };
    }

    case 'vote': {
      const index = state.posts.findIndex(p => p.id === action.postId);
      if (index < 0) return null;
      const post = state.posts[index];
      if (post.contender || consultationIsOver(post)) return null;
      if ((action.round ?? 0) !== (post.rounds?.length ?? 0)) return null;
      if (action.choice !== null && (post.authorId === me.id || !canRespond(post, me))) return null;

      const prevVote = post.votes[me.id];
      const votes = { ...post.votes };
      if (action.choice === null) {
        delete votes[me.id];
      } else if (votes[me.id]?.choice !== action.choice) {
        votes[me.id] = { choice: action.choice, at: Date.now() };
      }
      let voteSummary = post.voteSummary;
      if (voteSummary && prevVote?.choice !== action.choice) {
        const nextReasons = voteSummary.reasons ? { ...voteSummary.reasons } : undefined;
        if (prevVote?.reason && nextReasons && nextReasons[prevVote.reason]) {
          nextReasons[prevVote.reason] = Math.max(0, (nextReasons[prevVote.reason] ?? 1) - 1);
          if (!nextReasons[prevVote.reason]) delete nextReasons[prevVote.reason];
        }
        voteSummary = {
          ...voteSummary,
          buy: Math.max(0, voteSummary.buy - (prevVote?.choice === 'buy' ? 1 : 0) + (action.choice === 'buy' ? 1 : 0)),
          skip: Math.max(0, voteSummary.skip - (prevVote?.choice === 'skip' ? 1 : 0) + (action.choice === 'skip' ? 1 : 0)),
          ...(nextReasons ? { reasons: nextReasons } : {}),
        };
      }
      const posts = [...state.posts];
      posts[index] = { ...post, votes, ...(voteSummary ? { voteSummary } : {}) };
      return { ...state, posts };
    }

    case 'voteReason': {
      const index = state.posts.findIndex(p => p.id === action.postId);
      if (index < 0) return null;
      const post = state.posts[index];
      const existing = post.votes[me.id];
      if (!existing || existing.choice !== action.choice) return null;

      const updatedVote = { ...existing };
      if (action.reason === null) delete updatedVote.reason;
      else updatedVote.reason = action.reason;

      let voteSummary = post.voteSummary;
      if (voteSummary && existing.reason !== (action.reason ?? undefined)) {
        const nextReasons = { ...(voteSummary.reasons ?? {}) };
        if (existing.reason && nextReasons[existing.reason]) {
          nextReasons[existing.reason] = Math.max(0, (nextReasons[existing.reason] ?? 1) - 1);
          if (!nextReasons[existing.reason]) delete nextReasons[existing.reason];
        }
        if (action.reason) {
          nextReasons[action.reason] = (nextReasons[action.reason] ?? 0) + 1;
        }
        voteSummary = { ...voteSummary, reasons: nextReasons };
      }

      const posts = [...state.posts];
      posts[index] = {
        ...post,
        votes: { ...post.votes, [me.id]: updatedVote },
        ...(voteSummary ? { voteSummary } : {}),
      };
      return { ...state, posts };
    }

    case 'ballot': {
      if (action.photo || action.photos?.length) return null;
      const index = state.posts.findIndex(p => p.id === action.postId);
      if (index < 0) return null;
      const post = state.posts[index];
      if (!post.contender || consultationIsOver(post)) return null;
      if (action.side !== null && (post.authorId === me.id || !canRespond(post, me))) return null;

      const ballots = { ...(post.ballots ?? {}) };
      if (action.side === null) {
        delete ballots[me.id];
      } else {
        const prev = ballots[me.id];
        ballots[me.id] = {
          side: action.side,
          reason: action.reason !== undefined ? action.reason : prev?.side === action.side ? prev.reason : '',
          at: Date.now(),
          ...(prev && prev.side === action.side && !action.removePhoto ? { image: prev.image, images: prev.images } : {}),
        };
      }
      const posts = [...state.posts];
      posts[index] = { ...post, ballots };
      return { ...state, posts };
    }

    case 'helpful':
    case 'entryReaction': {
      const index = state.posts.findIndex(p => p.id === action.postId);
      if (index < 0) return null;
      const post = state.posts[index];
      const entryIndex = post.entries.findIndex(e => e.id === action.entryId);
      if (entryIndex < 0) return null;
      const entry = post.entries[entryIndex];
      if (entry.authorId === me.id) return null;

      const reaction =
        action.type === 'helpful' ? (entry.helpful.includes(me.id) ? null : 'helpful') : action.reaction;
      const helpful = entry.helpful.filter(id => id !== me.id);
      const unhelpful = (entry.unhelpful ?? []).filter(id => id !== me.id);
      if (reaction === 'helpful') helpful.push(me.id);
      else if (reaction === 'unhelpful') unhelpful.push(me.id);

      const entries = [...post.entries];
      entries[entryIndex] = { ...entry, helpful, unhelpful };
      const posts = [...state.posts];
      posts[index] = { ...post, entries };
      return { ...state, posts };
    }

    default:
      return null;
  }
}

export function replayOptimisticActions(base: AppState, pending: readonly Action[]): AppState {
  let next = base;
  for (const action of pending) {
    next = applyOptimisticAction(next, action) ?? next;
  }
  return next;
}
