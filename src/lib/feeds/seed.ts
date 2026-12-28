// Last-good snapshot seeding for the (inactive) weekly refresh workflow.
// The deployed site publishes its public-safe snapshots at feeds/snapshot/*.json. Before a
// refresh, the job reads them back from the live site so a failed refresh degrades to
// "stale" instead of losing everything, without committing snapshots to the repo.
import type { FeedSnapshot } from './types.ts';

/** Only cached Instagram images written by our own refresh job may be seeded. */
export function safeImagePath(p: unknown): string | null {
  return typeof p === 'string' && /^feeds\/instagram\/[0-9A-Za-z_-]{1,64}\.jpg$/.test(p) ? p : null;
}

const STATES = new Set(['disconnected', 'live', 'stale', 'error']);

/** Accept a downloaded snapshot only if it has the expected shape and nothing credential-like. */
export function validSnapshot(x: unknown, source: FeedSnapshot<unknown>['source']): x is FeedSnapshot<unknown> {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  if (s.source !== source || !STATES.has(String(s.state)) || !Array.isArray(s.items)) return false;
  if (s.items.length > 500) return false;
  const text = JSON.stringify(s);
  if (/access_token|[?&]key=|pageToken|AIza|IGQ|IGAA|EAA[A-Za-z0-9]{10}|scontent|cdninstagram|fbcdn/.test(text)) return false;
  return true;
}
