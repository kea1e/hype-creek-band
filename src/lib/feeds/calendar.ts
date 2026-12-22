// Google Calendar adapter: read-only, dedicated PUBLIC shows calendar only.
// API: Calendar API v3 events.list (developers.google.com/workspace/calendar/api/v3/reference/events/list),
// called server-side with an API key restricted to the Calendar API. Works only
// for a calendar the band has explicitly shared publicly, so only events placed
// on that dedicated calendar can ever appear. The band's primary calendar,
// private ICS addresses and OAuth tokens are refused by design.

import { scrubSecrets } from './types.ts';

export interface ShowEvent {
  id: string;
  title: string;
  start: string; // ISO date or dateTime
  end: string | null;
  allDay: boolean;
  venue: string | null;
}

export interface CalendarConfig {
  calendarId?: string;
  apiKey?: string;
  maxResults?: number;
}

export type ConfigCheck = { ok: true } | { ok: false; reason: string };

export function checkCalendarConfig(cfg: CalendarConfig): ConfigCheck {
  const id = (cfg.calendarId || '').trim();
  if (!id || !cfg.apiKey) return { ok: false, reason: 'Not connected: no public shows calendar ID and API key configured.' };
  if (/private-|\/ical\/|\.ics(\?|$)|basic\.ics/i.test(id))
    return { ok: false, reason: 'Refused: looks like a private ICS address. Use the public calendar ID instead.' };
  if (/@(gmail|googlemail)\.com$/i.test(id) || id === 'primary')
    return { ok: false, reason: 'Refused: that is a primary account calendar. Create a dedicated public shows calendar.' };
  if (!/@group\.calendar\.google\.com$/i.test(id))
    return { ok: false, reason: 'Refused: expected a dedicated calendar ID ending in @group.calendar.google.com.' };
  return { ok: true };
}

export function buildEventsUrl(cfg: Required<Pick<CalendarConfig, 'calendarId' | 'apiKey'>> & CalendarConfig, now: Date): string {
  const u = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cfg.calendarId)}/events`);
  u.searchParams.set('key', cfg.apiKey);
  u.searchParams.set('singleEvents', 'true');
  u.searchParams.set('orderBy', 'startTime');
  u.searchParams.set('timeMin', now.toISOString());
  u.searchParams.set('maxResults', String(cfg.maxResults ?? 12));
  // Only fetch the fields the site renders; attendees, creator, descriptions never leave Google.
  u.searchParams.set('fields', 'items(id,status,visibility,summary,location,start,end)');
  return u.toString();
}

interface RawEvent {
  id?: string;
  status?: string;
  visibility?: string;
  summary?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

export function normalizeEvents(raw: { items?: RawEvent[] }, now: Date): ShowEvent[] {
  return (raw.items || [])
    .filter((e) => e.status !== 'cancelled')
    .filter((e) => e.visibility !== 'private' && e.visibility !== 'confidential')
    .filter((e) => e.summary && (e.start?.dateTime || e.start?.date))
    .map((e) => ({
      id: String(e.id),
      title: String(e.summary).slice(0, 120),
      start: (e.start!.dateTime || e.start!.date) as string,
      end: e.end?.dateTime || e.end?.date || null,
      allDay: !e.start!.dateTime,
      // Venue name only: first line/segment of the location, no street-level detail.
      venue: e.location ? e.location.split(/\n|,/)[0].trim().slice(0, 80) : null,
    }))
    .filter((e) => Date.parse(e.end || e.start) >= now.getTime() - 6 * 36e5);
}

export async function fetchPublicShows(
  cfg: CalendarConfig,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<{ ok: true; items: ShowEvent[] } | { ok: false; error: string; disconnected?: boolean }> {
  const check = checkCalendarConfig(cfg);
  if (!check.ok) return { ok: false, error: check.reason, disconnected: true };
  try {
    const res = await fetchImpl(buildEventsUrl(cfg as Required<CalendarConfig>, now), { headers: { accept: 'application/json' } });
    if (!res.ok) return { ok: false, error: `Calendar API HTTP ${res.status}` };
    return { ok: true, items: normalizeEvents(await res.json(), now) };
  } catch (err) {
    return { ok: false, error: scrubSecrets(String((err as Error).message || err)) };
  }
}
