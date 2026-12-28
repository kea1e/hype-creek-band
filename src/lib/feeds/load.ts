// Build-time snapshot loader. Normal builds read the committed snapshots in
// src/data/feeds/. A TEST build (FEED_FIXTURES=1, separate DIST_DIR) reads the
// clearly labeled fixtures in tests/fixtures/feeds/ instead, so the live, stale and
// populated states can be exercised without any demo data reaching a normal build.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FeedSnapshot } from './types';
import type { ShowEvent } from './calendar';
import type { IgPost } from './instagram';

export const fixtureMode = (): boolean => Boolean(process.env.FEED_FIXTURES);

const dir = (set?: string) =>
  fixtureMode()
    ? path.join(process.cwd(), 'tests/fixtures/feeds', set || 'default')
    : path.join(process.cwd(), 'src/data/feeds');

const read = <T>(file: string, set?: string): T => JSON.parse(readFileSync(path.join(dir(set), file), 'utf8')) as T;

export const loadCalendar = (set?: string) => read<FeedSnapshot<ShowEvent>>('calendar.json', set);
export const loadInstagram = (set?: string) => read<FeedSnapshot<IgPost>>('instagram.json', set);
export const loadCurated = () =>
  JSON.parse(readFileSync(path.join(process.cwd(), 'src/data/feeds/instagram-curated.json'), 'utf8')) as {
    items: { permalink: string; caption?: string; image?: string }[];
  };
