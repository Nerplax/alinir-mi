const HOUR = 3_600_000;
const MINUTE = 60_000;
const MAX_TRACKED_KEYS = 20_000;

export const DEFAULT_ACTION_LIMITS = {
  question: { max: 8, windowMs: HOUR },
  entry: { max: 15, windowMs: MINUTE },
  interactive: { max: 60, windowMs: MINUTE },
  report: { max: 10, windowMs: HOUR },
  mutation: { max: 25, windowMs: MINUTE },
  readHeavy: { max: 45, windowMs: MINUTE },
  readLight: { max: 180, windowMs: MINUTE },
};

const INTERACTIVE_ACTIONS = new Set([
  'vote',
  'voteReason',
  'target',
  'defer',
  'ballot',
  'rating',
  'save',
  'follow',
  'helpful',
  'entryReaction',
  'priceCheck',
  'shortlist',
  'priceWatch',
  'featuredBadge',
]);

const REPORT_ACTIONS = new Set(['report', 'bugReport']);

const EXEMPT_ACTIONS = new Set([
  'account',
  'acceptTerms',
  'readNotices',
  'pushDevice',
  'diagnosticsPreference',
  'crashDiagnostic',
]);

export function actionRateBucket(actionType) {
  if (!actionType || EXEMPT_ACTIONS.has(actionType)) return null;
  if (actionType === 'readHeavy' || actionType === 'readLight') return actionType;
  if (actionType === 'question') return 'question';
  if (actionType === 'entry') return 'entry';
  if (INTERACTIVE_ACTIONS.has(actionType)) return 'interactive';
  if (REPORT_ACTIONS.has(actionType)) return 'report';
  return 'mutation';
}

/**
 * Sliding-window per-member rate limiter with periodic stale-entry pruning
 * and a hard memory cap to prevent unbounded growth under abusive traffic.
 * Returns { allowed: true } or { allowed: false, retryAfterSeconds }.
 */
export function createActionRateLimiter(config = true) {
  if (config === false) {
    return {
      check: () => ({ allowed: true, retryAfterSeconds: 0 }),
    };
  }
  const rules =
    typeof config === 'object' && config !== null
      ? { ...DEFAULT_ACTION_LIMITS, ...config }
      : DEFAULT_ACTION_LIMITS;

  const hits = new Map();
  let nextPruneAt = Date.now() + 5 * MINUTE;

  function prune(now) {
    const maxWindow = Math.max(...Object.values(rules).map(r => r.windowMs));
    for (const [key, timestamps] of hits) {
      const fresh = timestamps.filter(ts => now - ts < maxWindow);
      if (fresh.length) hits.set(key, fresh);
      else hits.delete(key);
    }
    if (hits.size > MAX_TRACKED_KEYS) {
      const excess = hits.size - MAX_TRACKED_KEYS;
      let removed = 0;
      for (const key of hits.keys()) {
        hits.delete(key);
        if (++removed >= excess) break;
      }
    }
    nextPruneAt = now + 5 * MINUTE;
  }

  function check(memberId, actionType, now = Date.now()) {
    const bucket = actionRateBucket(actionType);
    if (!bucket) return { allowed: true, retryAfterSeconds: 0 };
    const rule = rules[bucket];
    if (!rule || rule.max <= 0) return { allowed: true, retryAfterSeconds: 0 };

    if (now >= nextPruneAt || hits.size > MAX_TRACKED_KEYS) prune(now);

    const key = `${memberId}:${bucket}`;
    const cutoff = now - rule.windowMs;
    const recent = (hits.get(key) ?? []).filter(ts => ts > cutoff);
    if (recent.length >= rule.max) {
      hits.set(key, recent);
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(now);
    hits.set(key, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return { check };
}
