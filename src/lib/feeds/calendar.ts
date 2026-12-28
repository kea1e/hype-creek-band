// Google Calendar adapter: read-only, dedicated PUBLIC shows calendar only.
// API: Calendar API v3 events.list (developers.google.com/workspace/calendar/api/v3/reference/events/list,
// read 2026-12-28), called server-side with an API key restricted to the Calendar API. Works only
// for a calendar the band has explicitly shared publicly, so only events placed
// on that dedicated calendar can ever appear. The band's primary calendar,
// private ICS addresses and OAuth tokens are refused by design.
//
// Query semantics used here, as documented on that page:
// - timeMin is an exclusive lower bound on an event's END time (events still running are included)
// - timeMax is an exclusive upper bound on an event's START time
// - maxResults is a page size (default 250, never above 2500); a page may hold fewer events
//   even when more match, and more pages are signalled by a non-empty nextPageToken.

import { scrubSecrets, FETCH_HORIZON_HOURS, DISPLAY_WINDOW_DAYS } from './types.ts';

/** Shows are listed in the band's home time zone. All-day dates are read as local days here. */
export const SHOW_TIME_ZONE = 'America/Chicago';
export const CALENDAR_PAGE_SIZE = 250;
/** Hard cap on pages read per refresh. A shows calendar will not come close; if it ever does we say so. */
export const CALENDAR_MAX_PAGES = 4;

export interface ShowEvent {
  id: string;
  title: string;
  start: string; // ISO date (all-day) or dateTime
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

/** The fetch window for a refresh at `now`: [now, now + 38 days). */
export function fetchWindow(now: Date): { start: string; end: string } {
  return { start: now.toISOString(), end: new Date(now.getTime() + FETCH_HORIZON_HOURS * 36e5).toISOString() };
}

export function buildEventsUrl(
  cfg: Required<Pick<CalendarConfig, 'calendarId' | 'apiKey'>> & CalendarConfig,
  now: Date,
  pageToken?: string,
): string {
  const w = fetchWindow(now);
  const u = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cfg.calendarId)}/events`);
  u.searchParams.set('key', cfg.apiKey);
  u.searchParams.set('singleEvents', 'true');
  u.searchParams.set('orderBy', 'startTime');
  u.searchParams.set('timeMin', w.start);
  u.searchParams.set('timeMax', w.end);
  u.searchParams.set('maxResults', String(cfg.maxResults ?? CALENDAR_PAGE_SIZE));
  // Only fetch the fields the site renders; attendees, creator, descriptions never leave Google.
  u.searchParams.set('fields', 'nextPageToken,items(id,status,visibility,summary,location,start,end)');
  if (pageToken) u.searchParams.set('pageToken', pageToken);
  return u.toString();
}

// ---- Time helpers (shared with the browser, which filters at view time) ----

/** Offset (ms) of `tz` from UTC at instant `ms`. */
function tzOffsetMs(ms: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - Math.floor(ms / 1000) * 1000;
}

/** Midnight at the start of a calendar date (YYYY-MM-DD) in `tz`, as epoch ms. DST-safe. */
export function zonedMidnight(date: string, tz: string = SHOW_TIME_ZONE): number {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - tzOffsetMs(guess, tz);
  const again = guess - tzOffsetMs(t, tz);
  if (again !== t) t = again;
  return t;
}

const nextDate = (date: string) => new Date(Date.parse(date + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);

/**
 * Real-time bounds of an event. All-day events use the calendar's exclusive end date
 * (a one-day show on the 14th ends at local midnight starting the 15th).
 */
export function eventBounds(ev: Pick<ShowEvent, 'start' | 'end' | 'allDay'>, tz: string = SHOW_TIME_ZONE): { start: number; end: number } {
  if (ev.allDay) {
    const start = zonedMidnight(ev.start.slice(0, 10), tz);
    const end = zonedMidnight((ev.end || nextDate(ev.start.slice(0, 10))).slice(0, 10), tz);
    return { start, end: Math.max(end, start) };
  }
  const start = Date.parse(ev.start);
  const end = ev.end ? Date.parse(ev.end) : start;
  return { start, end: Math.max(end, start) };
}

/** Shown at view time when it has not ended yet and starts within the next `days` days. */
export function inDisplayWindow(
  ev: Pick<ShowEvent, 'start' | 'end' | 'allDay'>,
  now: Date,
  days: number = DISPLAY_WINDOW_DAYS,
  tz: string = SHOW_TIME_ZONE,
): boolean {
  const b = eventBounds(ev, tz);
  return b.end > now.getTime() && b.start < now.getTime() + days * 864e5;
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
    .filter((e) => eventBounds(e).end > now.getTime());
}

export async function fetchPublicShows(
  cfg: CalendarConfig,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<
  | { ok: true; items: ShowEvent[]; window: { start: string; end: string }; truncated: boolean }
  | { ok: false; error: string; disconnected?: boolean }
> {
  const check = checkCalendarConfig(cfg);
  if (!check.ok) return { ok: false, error: check.reason, disconnected: true };
  try {
    const raw: RawEvent[] = [];
    let pageToken: string | undefined;
    let pages = 0;
    do {
      const res = await fetchImpl(buildEventsUrl(cfg as Required<CalendarConfig>, now, pageToken), { headers: { accept: 'application/json' } });
      if (!res.ok) return { ok: false, error: `Calendar API HTTP ${res.status}` };
      const j = (await res.json()) as { items?: RawEvent[]; nextPageToken?: string };
      raw.push(...(j.items || []));
      pageToken = j.nextPageToken || undefined;
      pages++;
    } while (pageToken && pages < CALENDAR_MAX_PAGES);
    const items = normalizeEvents({ items: raw }, now);
    const seen = new Set<string>();
    const unique = items.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
    return { ok: true, items: unique, window: fetchWindow(now), truncated: Boolean(pageToken) };
  } catch (err) {
    return { ok: false, error: scrubSecrets(String((err as Error).message || err)) };
  }
}
