// Instagram adapter: official "Instagram API with Instagram Login" only.
// Docs: developers.facebook.com/docs/instagram-platform (instagram-api-with-instagram-login,
// reference/instagram-media, reference/refresh_access_token). Requires the band's
// Instagram professional account, the instagram_business_basic permission and a
// long-lived token held server-side. No scraping, no logged-in session reuse.

import { scrubSecrets } from './types.ts';

export const IG_API_VERSION_DEFAULT = 'v27.0';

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
  u.searchParams.set('limit', String(cfg.limit ?? 6));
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
  try {
    const res = await fetchImpl(buildMediaUrl(cfg), { headers: { accept: 'application/json' } });
    if (!res.ok) {
      let detail = '';
      try {
        const j = await res.json();
        detail = j?.error?.message ? `: ${j.error.message}` : '';
      } catch {}
      return { ok: false, error: scrubSecrets(`Instagram API HTTP ${res.status}${detail}`) };
    }
    return { ok: true, items: normalizeMedia(await res.json()) };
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
