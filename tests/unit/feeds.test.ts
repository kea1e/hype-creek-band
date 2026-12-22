import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeOutcome, effectiveState, emptySnapshot, scrubSecrets } from '../../src/lib/feeds/types.ts';
import { checkCalendarConfig, buildEventsUrl, normalizeEvents, fetchPublicShows } from '../../src/lib/feeds/calendar.ts';
import { normalizeMedia, fetchLatestPosts, buildMediaUrl, refreshToken } from '../../src/lib/feeds/instagram.ts';

const NOW = new Date('2026-12-21T12:00:00Z');
const PUBLIC_ID = 'abc123@group.calendar.google.com';
const json = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

test('calendar config: refuses missing, primary, and private ICS inputs', () => {
  assert.equal(checkCalendarConfig({}).ok, false);
  assert.match((checkCalendarConfig({ calendarId: 'hypecreek@gmail.com', apiKey: 'k' }) as any).reason, /primary/);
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

test('effective state ages live snapshots into stale', () => {
  const live = mergeOutcome(null, { ok: true, items: [1] }, 'google-calendar', NOW);
  assert.equal(effectiveState(live, new Date(NOW.getTime() + 2 * 36e5)), 'live');
  assert.equal(effectiveState(live, new Date(NOW.getTime() + 72 * 36e5)), 'stale');
});

test('scrubSecrets removes tokens and keys', () => {
  const s = scrubSecrets('GET ...?key=AIzaSyABCDEFGHIJKLMNOPQRSTUVWX&access_token=IGQWRabcdefghijklmnopqrstuvwxyz');
  assert.doesNotMatch(s, /AIza|IGQWR/);
});
