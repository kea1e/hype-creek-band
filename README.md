# Hype Creek website review demo

This is a one-page review build of the new Hype Creek site, made with Astro as static output. It is **not** the live hypecreekband.com site, and preview builds are `noindex`. The repository is public (owner-approved), so private material must stay git-ignored.

## Safety boundaries

- The production website, Bluehost, Cloudflare DNS and email stay unchanged.
- No credentials belong in this repository. Feed secrets live only in the build host's environment.
- Research captures, source originals, private email and iMessage material, and operational notes stay local and are never deployed.
- Calendar sync is not connected, and the UI says so. Pricing, current lineup, event dates and testimonials need owner checks before publication.

## Commands (tested)

```bash
npm install
npm run build        # astro build + postbuild (writes dist/_headers, dist/robots.txt)
npm test             # unit (feeds) + dist checks + Playwright e2e (desktop + phone)
npm run preview      # http://127.0.0.1:4325
npm run qa:screens   # desktop/phone screenshots (hero start/mid/end, full page, menu)
npm run feeds        # server-side refresh of calendar/Instagram snapshots (env secrets)
npm run assets       # regenerate public/media from local originals (needs Pillow + ffmpeg)
```

- **Base path:** the default build serves from the domain root (Cloudflare). For a project subpath, run `BASE_PATH=/hype-creek-band/ npm run build`, then `BASE_PATH=/hype-creek-band/ npm run test:dist`. The subpath build was checked locally: all 37 local references resolved under `/hype-creek-band/`.
- **Indexing:** off by default. The build sends `<meta name="robots" content="noindex, nofollow">` plus `X-Robots-Tag` in `dist/_headers` (Cloudflare Pages). `robots.txt` still allows crawling, so crawlers can see the noindex. GitHub Pages ignores `_headers`, but the meta tag still applies there. Only a deliberate production build may set `SITE_INDEXING=true` and `SITE_URL=https://<canonical-domain>`. That enables the canonical link and the index directive.
- **Test browser:** Playwright drives an isolated `chrome-headless-shell` from `~/Library/Caches/ms-playwright`, resolved by `scripts/headless-shell.mjs`. Override it with `PW_HEADLESS_SHELL`. E2E blocks all third-party network, so no test ever requests the Google booking form.

## Structure

- `src/components/ui/ScrollExpansionHero.astro`: the scroll-expanding performance-video hero (details below).
- `src/components/Frame.astro`: the single cinematic frame every photo uses. `ShowsCalendar.astro` and `InstagramFeed.astro` are the feed UIs.
- `src/data/site.ts`: all copy facts, contact details, and replaceable media (hero loop, YouTube IDs and their `embeddable` flag).
- `src/lib/feeds/*`: calendar and Instagram adapters, plus the snapshot model. Tests live in `tests/unit/`.
- `src/styles/system.css`: the shared tokens, type, buttons, frame, running-order list, and status chip.

## Hero (proposed interpretation)

The supplied React reference was incomplete. It cut off mid-file, with no JSX, styles, or export. The hero here is a framework-native Astro and TypeScript version of its intent: a small video frame widens to the full stage as you scroll, the HYPE / CREEK wordmark parts, and the room photo behind it fades.

I chose not to add React, framer-motion, or next/image for one effect. Instead the hero uses normal document scroll, a sticky stage, and a progress variable. The reference's wheel/touch `preventDefault` and `scrollTo(0,0)` trapping is deliberately dropped, so keyboard, anchors, and touch always reach the rest of the page (covered by e2e tests).

How the media works:
- **Silent loop only:** the hero plays a muted inline loop (MP4 or WebM, about 18 s) cut from the band's own website reel (media id 409). The files have no audio stream (ffprobe: video only), and the script re-mutes on every play/resume. The hero has no YouTube player and no native controls, so there is no unmute path.
- **"Watch the reel"** links to the Watch section, where all four official reels stay user-initiated (YouTube's own player; sound only on press).
- **Controls:** a pause/play toggle is always available (state remembered for the session). Without JavaScript the poster frame shows.
- **Reduced motion:** a static open stage with no autoplay.
- **Phone:** the 640 px loop and poster.

## Live feeds (adapter seams; credentials not connected)

Both feeds refresh server-side only (`npm run feeds`, then build). Snapshots in `src/data/feeds/*.json` never contain secrets. Status is labeled live, stale, curated, error, or pending. The UI shows the time of the last successful refresh, and any live snapshot older than 48 h is shown as stale when the page is viewed.

### Google Calendar

Source: Calendar API v3 `events.list` with an API key.
- **Env:** `GCAL_PUBLIC_CALENDAR_ID` and `GCAL_API_KEY`.
- **Connection gate (band account owner):** in the band's Google account, create a *dedicated* "Hype Creek Public Shows" calendar, share it publicly, and add only the shows meant to be public. Then create an API key restricted to the Calendar API.
- **Refused by code:**
  - primary calendar IDs (`@gmail.com`, `primary`)
  - private ICS addresses
  - any ID that is not `@group.calendar.google.com`
- **Data handling:** only title, start, end, and venue name are fetched. Private, confidential, and cancelled events are dropped.

### Instagram

Source: the official *Instagram API with Instagram Login*, `graph.instagram.com/v27.0/me/media`, permission `instagram_business_basic`.
- **Env:** `IG_ACCESS_TOKEN` (long-lived, valid 60 days) and optional `IG_API_VERSION`.
- **Connection gate:**
  1. The band's Instagram must be a professional account.
  2. A Meta app must exist.
  3. The account owner consents.
  4. A long-lived token is stored as a secret in the host's build environment.
- **Token refresh:** `refreshToken()` (a token can be refreshed once it is at least 24 h old). Persisting the refreshed token to the secret store is the operator's job.
- **Images:** media are cached into `public/feeds/instagram/` at refresh because CDN URLs expire. Instagram CDN URLs never ship.
- **Fallback:** curated posts go in `src/data/feeds/instagram-curated.json` and are labeled "Curated". The file is currently empty.

### Automated refresh

Not active. The proposal: a scheduled CI job (or a Cloudflare Pages deploy hook on a cron) runs `npm run feeds && npm run build` with the secrets above, once secrets exist.

## Production gates (not done here)

- **Original reel file:** the hero loop is a local cut of `HCwebsitereel.mp4`, served from this build, not hotlinked from Bluehost. Get the original file (or a preferred clip) from the band before migration.
- **YouTube embedding:** reels `9UNndIRTuFo` and `4mZ4tFKX8M8` have embedding disabled (player error 150), so they open on YouTube. Simon can enable embedding to show them in-page.
- **Legacy routes:** record redirects before launch. Suggested map:

  | Old URL | New target |
  |---|---|
  | `/events/` | `/#rooms` |
  | `/events/weddings/` | `/#rooms` (weddings tab) |
  | `/events/corporate-events/` | `/#rooms` |
  | `/events/bars/` | `/#rooms` |
  | `/contact/` | `/#book` |

  Keep or rebuild `/tips/` and `/posts/` separately. A fragment cannot carry tab state, so dedicated service pages would be better if search traffic matters.
- **Production indexing:** set `SITE_INDEXING=true` and `SITE_URL` deliberately at launch. No DNS changes were made.

See `MEDIA-PROVENANCE.md` for asset sources. See `PRODUCT.md` and `DESIGN.md` for product and design decisions.
