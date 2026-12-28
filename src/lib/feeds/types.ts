// Shared feed snapshot model. Snapshots are produced server-side (build or
// scheduled job) by scripts/refresh-feeds.mjs and read statically by pages.
// No secret ever enters a snapshot.

export type FeedState = 'disconnected' | 'live' | 'stale' | 'error';

// ---- Freshness contract (shared by the refresh job, the build and the browser) ----
/** Planned refresh cadence: weekly (Sunday job, see README "Weekly refresh"). */
export const REFRESH_INTERVAL_HOURS = 7 * 24;
/** Grace for a late or retried scheduled run. */
export const REFRESH_GRACE_HOURS = 24;
/** A live snapshot older than this reads as stale at view time (8 days). */
export const FEED_MAX_AGE_HOURS = REFRESH_INTERVAL_HOURS + REFRESH_GRACE_HOURS;
/** The calendar shows shows starting within this many days of the moment the page is viewed. */
export const DISPLAY_WINDOW_DAYS = 30;
/**
 * The calendar fetch reaches this far past the refresh time, so a snapshot that is
 * still healthy (up to FEED_MAX_AGE_HOURS old) covers the full rolling display window
 * without dropping the trailing days: 30 days + 8 days = 38 days.
 */
export const FETCH_HORIZON_HOURS = DISPLAY_WINDOW_DAYS * 24 + FEED_MAX_AGE_HOURS;
/** Instagram grid size: the latest nine posts, 3 x 3. */
export const INSTAGRAM_POST_COUNT = 9;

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
  /** Calendar only: the time range the last successful fetch covered (ISO). */
  window?: { start: string; end: string } | null;
  /** True when the source had more items than the paging cap allowed us to read. */
  truncated?: boolean;
}

export type RefreshOutcome<T> =
  | { ok: true; items: T[]; window?: { start: string; end: string }; truncated?: boolean }
  | { ok: false; error: string };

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
  outcome: RefreshOutcome<T>,
  source: FeedSnapshot<T>['source'],
  now: Date = new Date(),
): FeedSnapshot<T> {
  const at = now.toISOString();
  if (outcome.ok) {
    const snap: FeedSnapshot<T> = { source, state: 'live', items: outcome.items, lastAttempt: at, lastSuccess: at, message: 'Live data.' };
    if (outcome.window) snap.window = outcome.window;
    if (outcome.truncated) snap.truncated = true;
    return snap;
  }
  if (prev && prev.lastSuccess && prev.items.length) {
    const snap: FeedSnapshot<T> = {
      source,
      state: 'stale',
      items: prev.items,
      lastAttempt: at,
      lastSuccess: prev.lastSuccess,
      message: `Latest refresh failed (${outcome.error}); showing the last successful update.`,
    };
    if (prev.window) snap.window = prev.window;
    if (prev.truncated) snap.truncated = true;
    return snap;
  }
  return { source, state: 'error', items: [], lastAttempt: at, lastSuccess: prev?.lastSuccess ?? null, message: `Refresh failed: ${outcome.error}` };
}

/** Effective state at view time: a live snapshot older than maxAgeHours reads as stale. */
export function effectiveState<T>(snap: Pick<FeedSnapshot<T>, 'state' | 'lastSuccess'>, now: Date = new Date(), maxAgeHours = FEED_MAX_AGE_HOURS): FeedState {
  if (snap.state === 'live' && snap.lastSuccess) {
    const age = (now.getTime() - Date.parse(snap.lastSuccess)) / 36e5;
    if (age > maxAgeHours) return 'stale';
  }
  return snap.state;
}

/** Strip anything that looks like a credential from an error string before it is stored or rendered. */
export function scrubSecrets(text: string): string {
  return text
    .replace(/(access_token|key|token|pageToken)=([^&\s"']+)/gi, '$1=[redacted]')
    .replace(/IG[A-Za-z0-9_-]{20,}/g, '[redacted]')
    .replace(/EAA[A-Za-z0-9]{20,}/g, '[redacted]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]')
    .slice(0, 240);
}
