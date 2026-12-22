// Shared feed snapshot model. Snapshots are produced server-side (build or
// scheduled job) by scripts/refresh-feeds.mjs and read statically by pages.
// No secret ever enters a snapshot.

export type FeedState = 'disconnected' | 'live' | 'stale' | 'error';

export interface FeedSnapshot<T> {
  source: 'google-calendar' | 'instagram';
  state: FeedState;
  items: T[];
  /** ISO time of the most recent refresh attempt, successful or not. */
  lastAttempt: string | null;
  /** ISO time of the most recent successful refresh. */
  lastSuccess: string | null;
  /** Human-readable status, safe to render. */
  message: string;
}

export function emptySnapshot<T>(source: FeedSnapshot<T>['source'], message: string): FeedSnapshot<T> {
  return { source, state: 'disconnected', items: [], lastAttempt: null, lastSuccess: null, message };
}

/**
 * Combine a refresh outcome with the previous snapshot.
 * - success: live with fresh items
 * - failure with earlier success: keep old items, mark stale (graceful degrade)
 * - failure with no earlier success: error, no items
 */
export function mergeOutcome<T>(
  prev: FeedSnapshot<T> | null,
  outcome: { ok: true; items: T[] } | { ok: false; error: string },
  source: FeedSnapshot<T>['source'],
  now: Date = new Date(),
): FeedSnapshot<T> {
  const at = now.toISOString();
  if (outcome.ok) {
    return { source, state: 'live', items: outcome.items, lastAttempt: at, lastSuccess: at, message: 'Live data.' };
  }
  if (prev && prev.lastSuccess && prev.items.length) {
    return {
      source,
      state: 'stale',
      items: prev.items,
      lastAttempt: at,
      lastSuccess: prev.lastSuccess,
      message: `Latest refresh failed (${outcome.error}); showing the last successful update.`,
    };
  }
  return { source, state: 'error', items: [], lastAttempt: at, lastSuccess: prev?.lastSuccess ?? null, message: `Refresh failed: ${outcome.error}` };
}

/** Effective state at view time: a live snapshot older than maxAgeHours reads as stale. */
export function effectiveState<T>(snap: FeedSnapshot<T>, now: Date = new Date(), maxAgeHours = 48): FeedState {
  if (snap.state === 'live' && snap.lastSuccess) {
    const age = (now.getTime() - Date.parse(snap.lastSuccess)) / 36e5;
    if (age > maxAgeHours) return 'stale';
  }
  return snap.state;
}

/** Strip anything that looks like a credential from an error string before it is stored or rendered. */
export function scrubSecrets(text: string): string {
  return text
    .replace(/(access_token|key|token)=([^&\s"']+)/gi, '$1=[redacted]')
    .replace(/IG[A-Za-z0-9_-]{20,}/g, '[redacted]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]')
    .slice(0, 240);
}
