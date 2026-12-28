// Instagram adapter: official "Instagram API with Instagram Login" only.
// Docs: developers.facebook.com/docs/instagram-platform (instagram-api-with-instagram-login,
// reference/instagram-media, reference/refresh_access_token). Requires the band's
// Instagram professional account, the instagram_business_basic permission and a
// long-lived token held server-side. No scraping, no logged-in session reuse.

//
// Read 2026-12-28 on developers.facebook.com (IG Media reference, Refresh Access Token reference):
// - media_type is CAROUSEL_ALBUM, IMAGE or VIDEO; thumbnail_url exists only on VIDEO media.
// - media_url may be omitted for video with copyrighted or licensed audio; treat it as optional and
//   fall back to thumbnail_url or the permalink. Image media and carousel containers are not affected.
// - A long-lived token can be refreshed once it is at least 24 h old and unexpired; refreshed tokens
//   are valid for 60 days. Nothing here stores a refreshed token (see README "Weekly refresh").
// Not stated on the IG User Media reference page: the `limit` query parameter. It is the Graph API's
// standard cursor-paging size; the code also follows `paging.next` and trims to nine, so it does not
// depend on `limit` being honored.

import { scrubSecrets, INSTAGRAM_POST_COUNT } from './types.ts';

export const IG_API_VERSION_DEFAULT = 'v27.0';
export const IG_MAX_PAGES = 3;

export interface IgPost {
  id: string;
  permalink: string;
  caption: string;
  type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  timestamp: string;
  /** Remote Instagram CDN URL (expires) — replaced by `localImage` when cached. */
  remoteImage: string | null;
  /** Site-relative cached copy written by the refresh job, e.g. feeds/instagram/123.jpg */
  localImage: string | null;
}

export interface IgConfig {
  accessToken?: string;
  apiVersion?: string;
  limit?: number;
}

export function buildMediaUrl(cfg: IgConfig): string {
  const v = cfg.apiVersion || IG_API_VERSION_DEFAULT;
  const u = new URL(`https://graph.instagram.com/${v}/me/media`);
  u.searchParams.set('fields', 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp');
  u.searchParams.set('limit', String(cfg.limit ?? INSTAGRAM_POST_COUNT));
  u.searchParams.set('access_token', cfg.accessToken || '');
  return u.toString();
}

export function buildRefreshUrl(token: string): string {
  const u = new URL('https://graph.instagram.com/refresh_access_token');
  u.searchParams.set('grant_type', 'ig_refresh_token');
  u.searchParams.set('access_token', token);
  return u.toString();
}

interface RawMedia {
  id?: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
}

export function normalizeMedia(raw: { data?: RawMedia[] }): IgPost[] {
  return (raw.data || [])
    .filter((m) => m.id && m.permalink && /^https:\/\/(www\.)?instagram\.com\//.test(m.permalink))
    .map((m) => {
      const type = (['IMAGE', 'VIDEO', 'CAROUSEL_ALBUM'].includes(String(m.media_type)) ? m.media_type : 'IMAGE') as IgPost['type'];
      // media_url is optional (omitted e.g. for licensed audio); videos use thumbnail_url.
      const remoteImage = type === 'VIDEO' ? m.thumbnail_url || null : m.media_url || m.thumbnail_url || null;
      const caption = (m.caption || '').replace(/\s+/g, ' ').trim();
      return {
        id: String(m.id),
        permalink: String(m.permalink),
        caption: caption.length > 160 ? caption.slice(0, 157).trimEnd() + '…' : caption,
        type,
        timestamp: String(m.timestamp || ''),
        remoteImage,
        localImage: null,
      };
    });
}

export async function fetchLatestPosts(
  cfg: IgConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; items: IgPost[] } | { ok: false; error: string; disconnected?: boolean }> {
  if (!cfg.accessToken) return { ok: false, error: 'Not connected: no Instagram professional-account token configured.', disconnected: true };
  const want = cfg.limit ?? INSTAGRAM_POST_COUNT;
  try {
    const items: IgPost[] = [];
    let url: string | null = buildMediaUrl(cfg);
    let pages = 0;
    while (url && items.length < want && pages < IG_MAX_PAGES) {
      const res = await fetchImpl(url, { headers: { accept: 'application/json' } });
      if (!res.ok) {
        let detail = '';
        try {
          const j = await res.json();
          detail = j?.error?.message ? `: ${j.error.message}` : '';
        } catch {}
        return { ok: false, error: scrubSecrets(`Instagram API HTTP ${res.status}${detail}`) };
      }
      const j = (await res.json()) as { data?: RawMedia[]; paging?: { next?: string } };
      items.push(...normalizeMedia(j));
      pages++;
      // Only ever follow cursors back to the official host.
      const next = j.paging?.next;
      url = next && /^https:\/\/graph\.instagram\.com\//.test(next) ? next : null;
    }
    return { ok: true, items: items.slice(0, want) };
  } catch (err) {
    return { ok: false, error: scrubSecrets(String((err as Error).message || err)) };
  }
}

/** Refresh a long-lived token (must be ≥24h old, unexpired). Caller stores the result in its secret store; never in the repo. */
export async function refreshToken(token: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: true; token: string; expiresInDays: number } | { ok: false; error: string }> {
  try {
    const res = await fetchImpl(buildRefreshUrl(token));
    if (!res.ok) return { ok: false, error: `refresh HTTP ${res.status}` };
    const j = await res.json();
    return { ok: true, token: j.access_token, expiresInDays: Math.floor(Number(j.expires_in || 0) / 86400) };
  } catch (err) {
    return { ok: false, error: scrubSecrets(String((err as Error).message || err)) };
  }
}
