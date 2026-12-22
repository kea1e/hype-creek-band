# Product

Hype Creek review demo: a new website for Hype Creek, a Nashville-based party and cover band (Hype Creek, LLC). The first build is a review demo that Simon Crawford, the band's cofounder, will look at. It is not the production site.

> Intake note: the user delegated implementation and said no clarification round was needed. Every fact below comes from the build contract or from the band's own public pages (research/raw/source-registry.json). Items marked *(inferred)* are reasonable demo choices that still need Simon's confirmation.

## Platform

web

## Stack

Astro, built as static output. The same `dist/` serves from the domain root (Cloudflare, later) or from a subpath via `BASE_PATH`. Playwright handles smoke and visual QA. There is no backend.

## Users

- Couples and wedding planners booking reception entertainment.
- Corporate event planners: holiday parties, conferences, galas, client appreciation nights, launches.
- Nashville bar, restaurant, and venue talent buyers.
- Fans who saw the band on Broadway and want to find it again *(inferred: secondary audience)*.

## Product Purpose

A first-time visitor should feel what a Hype Creek night is like, then reach a booking path with no friction.

## Positioning

The band's own pitch: a Nashville party band with a "Live Jukebox" format (curated set or guest requests on the spot), a repertoire the official site puts at over 1000 songs, and a range covering pop, pop-punk, rock, country, R&B, and funk. Ensembles scale from 5 to 7 pieces. Sound, lighting, and staging packages are available.

## Operating Context

Visitors mostly arrive on phones from social media, wedding marketplaces, or a shared link *(inferred)*. Planners compare bands quickly, so the booking path has to be visible on every viewport.

## Capabilities and Constraints

- Existing booking path: the band's Google booking form (forms.gle link on the current site), plus the email and phone listed on the public contact page. Never submit the form during QA.
- Calendar sync is not connected. Show it as pending. Never show fake or stale dates as upcoming.
- No prices. Package names and old EPK rates are historical and stay unpublished until Simon approves.
- No invented reviews, awards, roster, or endorsements. The client logos on the current site are the band's own claims, and the demo leaves them out pending permission.
- YouTube is B-roll: official channel videos embedded compliantly, never ripped. The true background loop is cut from the band's own website reel MP4.

## Brand Commitments

- Preserve the white outlined HYPE CREEK wordmark.
- Use real band photography only, credited where required (Noveli Photography for the Poinsett Club wedding set).
- The observed palette (black, burgundy, white, real magenta and red stage light) is evidence, not law. The first visual pass is a proposed direction.

## Evidence on Hand

25 images and logos from the band's own site in assets/source/, official YouTube reels (9UNndIRTuFo, 4mZ4tFKX8M8, 6gWCe1B_qwE, and more), the self-hosted website reel MP4 (media id 409), and public contact details.

## Product Principles

1. Show the room, don't describe it: footage and photos come first.
2. Booking is never more than one tap away.
3. Every claim traces to a band-owned public source. When unsure, leave it out and list it for Simon.

## Accessibility & Inclusion

WCAG 2.2 AA contrast. Every video is muted, has a pause control, and respects reduced motion. Full keyboard navigation with visible focus. No audible autoplay. Layouts hold from 320px up.
