import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeOutcome, effectiveState, emptySnapshot, scrubSecrets, FEED_MAX_AGE_HOURS, FETCH_HORIZON_HOURS, DISPLAY_WINDOW_DAYS } from '../../src/lib/feeds/types.ts';
import { checkCalendarConfig, buildEventsUrl, normalizeEvents, fetchPublicShows, eventBounds, inDisplayWindow, zonedMidnight, CALENDAR_MAX_PAGES } from '../../src/lib/feeds/calendar.ts';
import { normalizeMedia, fetchLatestPosts, buildMediaUrl, refreshToken } from '../../src/lib/feeds/instagram.ts';

const NOW = new Date('2026-12-21T12:00:00Z');
const PUBLIC_ID = 'abc123@group.calendar.google.com';
const json = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

test('calendar config: refuses missing, primary, and private ICS inputs', () => {
  assert.equal(checkCalendarConfig({}).ok, false);
  assert.match((checkCalendarConfig({ calendarId: 'fixture.band@gmail.com' /* synthetic: exercises the primary-domain branch */, apiKey: 'k' }) as any).reason, /primary/);
  assert.match((checkCalendarConfig({ calendarId: 'primary', apiKey: 'k' }) as any).reason, /primary/);
  assert.match(
    (checkCalendarConfig({ calendarId: 'https://calendar.google.com/calendar/ical/x/private-abc/basic.ics', apiKey: 'k' }) as any).reason,
    /private ICS/,
  );
  assert.equal(checkCalendarConfig({ calendarId: PUBLIC_ID, apiKey: 'k' }).ok, true);
});

test('calendar URL is read-only events.list with minimal fields', () => {
  const u = new URL(buildEventsUrl({ calendarId: PUBLIC_ID, apiKey: 'k' }, NOW));
  assert.equal(u.hostname, 'www.googleapis.com');
  assert.ok(u.pathname.endsWith(`/calendars/${encodeURIComponent(PUBLIC_ID)}/events`));
  assert.equal(u.searchParams.get('singleEvents'), 'true');
  assert.equal(u.searchParams.get('orderBy'), 'startTime');
  assert.equal(u.searchParams.get('timeMin'), NOW.toISOString());
  assert.doesNotMatch(u.searchParams.get('fields')!, /attendees|description|creator|organizer/);
});

test('calendar normalize drops cancelled, private, past events and keeps venue name only', () => {
  const items = normalizeEvents(
    {
      items: [
        { id: '1', status: 'confirmed', summary: 'Hype Creek at Venue', location: 'Venue Name, 123 Street, Nashville', start: { dateTime: '2026-12-30T22:00:00-06:00' }, end: { dateTime: '2026-12-31T02:30:00-06:00' } },
        { id: '2', status: 'cancelled', summary: 'Cancelled', start: { date: '2026-12-29' } },
        { id: '3', status: 'confirmed', visibility: 'private', summary: 'Private booking', start: { date: '2026-12-29' } },
        { id: '4', status: 'confirmed', summary: 'Old show', start: { dateTime: '2026-11-01T22:00:00Z' }, end: { dateTime: '2026-11-02T02:00:00Z' } },
        { id: '5', status: 'confirmed', summary: 'All day fest', start: { date: '2027-01-10' }, end: { date: '2027-01-11' } },
      ],
    },
    NOW,
  );
  assert.deepEqual(items.map((i) => i.id), ['1', '5']);
  assert.equal(items[0].venue, 'Venue Name');
  assert.equal(items[1].allDay, true);
});

test('calendar fetch: disconnected without config, error on HTTP failure, items on success', async () => {
  const d = await fetchPublicShows({}, json({}), NOW);
  assert.equal(d.ok, false);
  assert.equal((d as any).disconnected, true);
  const e = await fetchPublicShows({ calendarId: PUBLIC_ID, apiKey: 'k' }, json({}, 403), NOW);
  assert.deepEqual(e, { ok: false, error: 'Calendar API HTTP 403' });
  const s = await fetchPublicShows({ calendarId: PUBLIC_ID, apiKey: 'k' }, json({ items: [{ id: 'x', status: 'confirmed', summary: 'Show', start: { date: '2027-02-01' } }] }), NOW);
  assert.equal(s.ok, true);
});

test('instagram normalize: permalink required, video uses thumbnail, missing media_url tolerated', () => {
  const posts = normalizeMedia({
    data: [
      { id: '1', media_type: 'IMAGE', media_url: 'https://cdn/1.jpg', permalink: 'https://www.instagram.com/p/AAA/', caption: 'Hi', timestamp: '2026-12-20T00:00:00+0000' },
      { id: '2', media_type: 'VIDEO', thumbnail_url: 'https://cdn/2.jpg', permalink: 'https://www.instagram.com/reel/BBB/', timestamp: '2026-12-19T00:00:00+0000' },
      { id: '3', media_type: 'IMAGE', permalink: 'https://www.instagram.com/p/CCC/' },
      { id: '4', media_type: 'IMAGE', media_url: 'https://cdn/4.jpg', permalink: 'https://evil.example/p/DDD/' },
    ],
  });
  assert.deepEqual(posts.map((p) => p.id), ['1', '2', '3']);
  assert.equal(posts[1].remoteImage, 'https://cdn/2.jpg');
  assert.equal(posts[2].remoteImage, null);
});

test('instagram fetch: disconnected without token; scrubbed error; official host', async () => {
  const d = await fetchLatestPosts({}, json({}));
  assert.equal((d as any).disconnected, true);
  const u = new URL(buildMediaUrl({ accessToken: 't' }));
  assert.equal(u.hostname, 'graph.instagram.com');
  assert.match(u.pathname, /^\/v\d+\.\d+\/me\/media$/);
  const e = await fetchLatestPosts({ accessToken: 'IGsecretsecretsecretsecretsecret' }, json({ error: { message: 'Invalid OAuth access_token=IGsecretsecretsecretsecretsecret' } }, 400));
  assert.equal(e.ok, false);
  assert.doesNotMatch((e as any).error, /IGsecret/);
});

test('instagram token refresh reports expiry days', async () => {
  const r = await refreshToken('t', json({ access_token: 'new', token_type: 'bearer', expires_in: 5184000 }));
  assert.deepEqual(r, { ok: true, token: 'new', expiresInDays: 60 });
});

test('snapshot merge: live, stale on failure after success, error with nothing to show', () => {
  const live = mergeOutcome(null, { ok: true, items: [1, 2] }, 'instagram', NOW);
  assert.equal(live.state, 'live');
  assert.equal(live.lastSuccess, NOW.toISOString());
  const later = new Date(NOW.getTime() + 36e5);
  const stale = mergeOutcome(live, { ok: false, error: 'HTTP 500' }, 'instagram', later);
  assert.equal(stale.state, 'stale');
  assert.deepEqual(stale.items, [1, 2]);
  assert.equal(stale.lastSuccess, NOW.toISOString());
  const err = mergeOutcome(emptySnapshot('instagram', 'x'), { ok: false, error: 'HTTP 500' }, 'instagram', later);
  assert.equal(err.state, 'error');
  assert.equal(err.items.length, 0);
});

test('effective state ages live snapshots into stale after 8 days (weekly cadence plus 24 h grace)', () => {
  assert.equal(FEED_MAX_AGE_HOURS, 192);
  const live = mergeOutcome(null, { ok: true, items: [1] }, 'google-calendar', NOW);
  assert.equal(effectiveState(live, new Date(NOW.getTime() + 2 * 36e5)), 'live');
  assert.equal(effectiveState(live, new Date(NOW.getTime() + 72 * 36e5)), 'live');
  assert.equal(effectiveState(live, new Date(NOW.getTime() + 191 * 36e5)), 'live');
  assert.equal(effectiveState(live, new Date(NOW.getTime() + 193 * 36e5)), 'stale');
});

test('scrubSecrets removes tokens and keys', () => {
  assert.doesNotMatch(scrubSecrets('next?access_token=IGAAabcdefghijklmnopqrstuvwxyz&pageToken=zzz'), /IGAA|zzz/);
  const s = scrubSecrets('GET ...?key=AIzaSyABCDEFGHIJKLMNOPQRSTUVWX&access_token=IGQWRabcdefghijklmnopqrstuvwxyz');
  assert.doesNotMatch(s, /AIza|IGQWR/);
});

// ---- Refinement 2026-12-28: rolling 30-day window, paging, latest nine ----

test('calendar URL bounds the fetch to now .. now + 38 days (30-day display + 8-day healthy age)', () => {
  assert.equal(FETCH_HORIZON_HOURS, DISPLAY_WINDOW_DAYS * 24 + FEED_MAX_AGE_HOURS);
  const u = new URL(buildEventsUrl({ calendarId: PUBLIC_ID, apiKey: 'k' }, NOW));
  const min = Date.parse(u.searchParams.get('timeMin')!);
  const max = Date.parse(u.searchParams.get('timeMax')!);
  assert.equal(min, NOW.getTime());
  assert.equal((max - min) / 864e5, 38);
  assert.equal(u.searchParams.get('maxResults'), '250');
  assert.match(u.searchParams.get('fields')!, /^nextPageToken,items\(/);
  assert.equal(u.searchParams.get('pageToken'), null);
  assert.equal(new URL(buildEventsUrl({ calendarId: PUBLIC_ID, apiKey: 'k' }, NOW, 'p2')).searchParams.get('pageToken'), 'p2');
});

test('a snapshot at the edge of healthy age still covers the whole display window', () => {
  const refreshedAt = NOW.getTime();
  const viewedAt = refreshedAt + FEED_MAX_AGE_HOURS * 36e5; // last moment before it reads stale
  const fetchEnd = refreshedAt + FETCH_HORIZON_HOURS * 36e5;
  assert.ok(viewedAt + DISPLAY_WINDOW_DAYS * 864e5 <= fetchEnd);
});

test('calendar paging follows nextPageToken, stops at the cap and says the list was truncated', async () => {
  let calls = 0;
  const pager = (async (url: string) => {
    calls++;
    const token = new URL(url).searchParams.get('pageToken');
    const n = token ? Number(token) : 0;
    return new Response(JSON.stringify({
      items: [{ id: `e${n}`, status: 'confirmed', summary: `Show ${n}`, start: { dateTime: `2026-12-2${2 + n}T20:00:00-06:00` }, end: { dateTime: `2026-12-2${2 + n}T23:00:00-06:00` } }],
      nextPageToken: String(n + 1),
    }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await fetchPublicShows({ calendarId: PUBLIC_ID, apiKey: 'k' }, pager, NOW);
  assert.equal(r.ok, true);
  assert.equal(calls, CALENDAR_MAX_PAGES);
  assert.equal((r as any).items.length, CALENDAR_MAX_PAGES);
  assert.equal((r as any).truncated, true);
  const one = await fetchPublicShows({ calendarId: PUBLIC_ID, apiKey: 'k' }, json({ items: [] }), NOW);
  assert.equal((one as any).truncated, false);
  assert.equal((one as any).window.end, new Date(NOW.getTime() + 38 * 864e5).toISOString());
});

test('all-day dates are local days in Nashville, DST-safe, with an exclusive end date', () => {
  // Central Standard Time (UTC-6) before 14 Mar 2027, Central Daylight Time (UTC-5) after.
  assert.equal(new Date(zonedMidnight('2027-03-01')).toISOString(), '2027-03-01T06:00:00.000Z');
  assert.equal(new Date(zonedMidnight('2027-03-20')).toISOString(), '2027-03-20T05:00:00.000Z');
  assert.equal(new Date(zonedMidnight('2027-03-14')).toISOString(), '2027-03-14T06:00:00.000Z');
  const b = eventBounds({ start: '2027-03-14', end: '2027-03-15', allDay: true });
  assert.equal(new Date(b.end).toISOString(), '2027-03-15T05:00:00.000Z');
  const noEnd = eventBounds({ start: '2027-01-10', end: null, allDay: true });
  assert.equal(noEnd.end - noEnd.start, 864e5);
});

test('display window: hides ended and beyond-30-day shows, keeps a show in progress and the last in-window day', () => {
  const now = new Date('2027-03-02T18:00:00Z'); // window end 2027-04-01T18:00Z
  const timed = (start: string, end: string) => ({ start, end, allDay: false });
  assert.equal(inDisplayWindow(timed('2027-03-01T22:00:00-06:00', '2027-03-02T01:30:00-06:00'), now), false, 'ended yesterday');
  assert.equal(inDisplayWindow(timed('2027-03-02T11:00:00-06:00', '2027-03-02T13:00:00-06:00'), now), true, 'in progress');
  assert.equal(inDisplayWindow(timed('2027-04-01T12:00:00-05:00', '2027-04-01T15:00:00-05:00'), now), true, '29 d 23 h out');
  assert.equal(inDisplayWindow(timed('2027-04-01T18:00:00Z', '2027-04-01T21:00:00Z'), now), false, 'exactly 30 days out is excluded');
  assert.equal(inDisplayWindow(timed('2027-04-02T20:00:00-05:00', '2027-04-02T23:00:00-05:00'), now), false, '31 days out');
  assert.equal(inDisplayWindow({ start: '2027-04-01', end: '2027-04-02', allDay: true }, now), true, 'all-day on day 30');
  assert.equal(inDisplayWindow({ start: '2027-04-02', end: '2027-04-03', allDay: true }, now), false, 'all-day on day 31');
});

test('instagram asks for nine posts and follows official-host cursors until it has nine', async () => {
  assert.equal(new URL(buildMediaUrl({ accessToken: 't' })).searchParams.get('limit'), '9');
  const urls: string[] = [];
  const page = (n: number, next?: string) => ({
    data: Array.from({ length: n }, (_, i) => ({ id: `${urls.length}-${i}`, media_type: 'IMAGE', media_url: 'https://cdn/x.jpg', permalink: `https://www.instagram.com/p/${urls.length}${i}/` })),
    paging: next ? { next } : {},
  });
  const pager = (async (url: string) => {
    urls.push(url);
    const body = urls.length === 1 ? page(4, 'https://graph.instagram.com/v27.0/me/media?after=a') : urls.length === 2 ? page(4, 'https://graph.instagram.com/v27.0/me/media?after=b') : page(4, 'https://graph.instagram.com/v27.0/me/media?after=c');
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await fetchLatestPosts({ accessToken: 't' }, pager);
  assert.equal(r.ok, true);
  assert.equal((r as any).items.length, 9);
  assert.equal(urls.length, 3);
  // never follows a cursor to another host
  const evil = (async () => new Response(JSON.stringify(page(2, 'https://evil.example/next')), { status: 200 })) as unknown as typeof fetch;
  const e = await fetchLatestPosts({ accessToken: 't' }, evil);
  assert.equal((e as any).items.length, 2);
});

test('instagram carousel uses its cover media_url; video without thumbnail has no image', () => {
  const posts = normalizeMedia({ data: [
    { id: 'c', media_type: 'CAROUSEL_ALBUM', media_url: 'https://cdn/cover.jpg', permalink: 'https://www.instagram.com/p/C/' },
    { id: 'v', media_type: 'VIDEO', media_url: 'https://cdn/v.mp4', permalink: 'https://www.instagram.com/reel/V/' },
  ] });
  assert.equal(posts[0].remoteImage, 'https://cdn/cover.jpg');
  assert.equal(posts[1].remoteImage, null);
});

test('snapshot merge keeps the fetch window and truncation flag on success and on stale fallback', () => {
  const window = { start: NOW.toISOString(), end: new Date(NOW.getTime() + 38 * 864e5).toISOString() };
  const live = mergeOutcome(null, { ok: true, items: [1], window, truncated: true }, 'google-calendar', NOW);
  assert.deepEqual(live.window, window);
  assert.equal(live.truncated, true);
  const stale = mergeOutcome(live, { ok: false, error: 'HTTP 500' }, 'google-calendar', new Date(NOW.getTime() + 36e5));
  assert.equal(stale.state, 'stale');
  assert.deepEqual(stale.window, window);
});

test('committed snapshots and fixtures carry no credentials or CDN URLs', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const f of ['src/data/feeds/calendar.json', 'src/data/feeds/instagram.json', 'src/data/feeds/instagram-curated.json',
    'tests/fixtures/feeds/default/calendar.json', 'tests/fixtures/feeds/default/instagram.json', 'tests/fixtures/feeds/few/instagram.json']) {
    const t = await readFile(f, 'utf8');
    assert.doesNotMatch(t, /access_token|[?&]key=|AIza|IGQ|IGAA|EAA[A-Za-z0-9]{10}|scontent|cdninstagram|fbcdn/, f);
    for (const it of JSON.parse(t).items) assert.ok(it.remoteImage == null, `${f}: remoteImage must be null`);
  }
});

test('fixtures are labeled and exercise the window edges', async () => {
  const { readFile } = await import('node:fs/promises');
  const cal = JSON.parse(await readFile('tests/fixtures/feeds/default/calendar.json', 'utf8'));
  const ig = JSON.parse(await readFile('tests/fixtures/feeds/default/instagram.json', 'utf8'));
  assert.match(cal.note, /TEST FIXTURE/);
  assert.ok(cal.items.every((e: any) => /^TEST FIXTURE/.test(e.title)));
  assert.equal(ig.items.length, 9);
  const now = new Date('2027-03-02T18:00:00Z');
  assert.deepEqual(cal.items.filter((e: any) => inDisplayWindow(e, now)).map((e: any) => e.id), ['fx-b', 'fx-c', 'fx-d', 'fx-g', 'fx-e']);
});
