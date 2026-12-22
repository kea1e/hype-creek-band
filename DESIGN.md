# Design

Proposed first-pass system for the Hype Creek review demo. It is documented from the built page and is not yet an approved brand system.

## World

One continuous night with the band. The scroll-expanding performance hero sets the rhythm: the doors open, the stage widens, and the house lights come up on the booking invitation. Every section uses the same ground, type, frame, and motion grammar. Tempo changes between sections; identity does not.

## Color (Committed, dark scene)

People browse this at night, on phones, often after a show, so the house stays dark.

| Token | Value | Role |
|---|---|---|
| `--night` / `-2` / `-3` | #0c0709 / #140a0f / #1d1016 | ground, raised, deep |
| `--ink` / `-2` / `-3` | #f7f1f3 / #d3c5cb / #ab9aa2 | text tiers (all ≥4.5:1 on night) |
| `--light` | #ff2d8a | the stage light, the only accent: GO buttons, separators, active tab, finale drench |
| `--light-ink` | #ff6aa9 | accent as text on night |
| `--warm` | #ffb547 | live/status signal and focus ring only |

Booking is the single drenched field: `--light` ground with `--night` type.

## Type

- **Display:** Big Shoulders Display (variable, self-hosted), 800 weight, uppercase, line-height 0.9, max 6rem. The finale title is the one deliberate exception.
- **Text:** Archivo (variable). Body is 1.0625rem/1.6, measure under 68ch.
- **Labels:** Archivo 650, uppercase, 0.09em tracking. Used for captions, status, and nav.

## Components

- **Frame:** square corners, 1px `--line` inset outline, and a caption strip of labels. Only two aspect ratios: 16:9 and 4:5, plus the wide hero and strip plates.
- **Buttons:** one language. `.btn` is solid light; `.btn--ghost` is an outline; `.btn--night` is used on the drench. All are condensed caps with square corners and a 3rem minimum height.
- **Running order:** a hairline-ruled list with a light-ink label column. Used for event points and show listings.
- **Status chip:** a dot plus label. Live is a filled warm dot, stale a warm ring, pending or error a gray ring, curated a light dot.
- **Tabs (event rooms):** display-type tabs with a 3px light underline. Arrow, Home, and End keys work.

## Motion

- **Signature:** the hero frame expands from about 44vw at 16:9 (desktop) or 62vw at 3:4 (phone) to the full stage below the header, driven by normal scroll position with a quadratic ease-out. The title halves part by 62vw and the room photo fades.
- **Echo:** every frame opens once from a 9% horizontal inset clip as it enters (900ms, expo-out).
- **Reduced motion:** no clips, no scrub, no autoplay.

## Rhythm

Section padding is clamp(5rem, 11vw, 9.5rem). The container is 82rem with a gutter of clamp(1.25rem, 4vw, 3rem). Headings get more space above than below.
