// Single source of truth for demo content and replaceable media.
// Every fact here traces to the band's own public pages (hypecreekband.com,
// official YouTube channel). Anything unconfirmed is left out, not guessed.

// Booking is form-only: no public email address or phone number ships on any route,
// in metadata or in client data. This is the "Book Now" target on the current hypecreekband.com pages.
export const contact = {
  bookingForm: 'https://forms.gle/7BTJm1ptHvGcbeki7',
};

// Song requests: the Requestin list linked from the band's own Linktree (captured Dec 2026).
// A plain link only. Nothing here detects or claims that the band is live.
export const songRequests = 'https://requestin.net/public/08F504A1-BB8B-4EA7-A278-1A68032576B0';

export const socials = [
  { name: 'Instagram', handle: '@hypecreekband', href: 'https://www.instagram.com/hypecreekband/' },
  { name: 'YouTube', handle: '@HypeCreekBand', href: 'https://www.youtube.com/@HypeCreekBand' },
  { name: 'TikTok', handle: '@hypecreekband', href: 'https://www.tiktok.com/@hypecreekband' },
  { name: 'Facebook', handle: 'Hype Creek', href: 'https://www.facebook.com/p/Hype-Creek-100090794110128/' },
];

/**
 * Background B-roll loop. Cut (muted, ~18s) from the band's own website reel:
 * https://hypecreekband.com/wp-content/uploads/2025/03/HCwebsitereel.mp4
 * Swap these paths when Simon supplies a preferred original clip.
 */
export const heroLoop = {
  desktop: 'media/reel-1280.mp4',
  mobile: 'media/reel-640.mp4',
  portrait: 'media/reel-portrait.mp4',
  posterDesktop: 'media/reel-poster-1280.webp',
  posterMobile: 'media/reel-poster-640.webp',
  posterPortrait: 'media/reel-poster-portrait.webp',
  label: 'Muted performance footage from the Hype Creek website reel',
};

/**
 * YouTube B-roll: official Hype Creek channel uploads, embedded with the
 * platform player (controls and branding intact). Replace or reorder IDs here;
 * all appear in the Watch section (the hero uses only the silent self-hosted loop).
 */
export const reels = [
  // Band-approved B-roll set (supplied by the band, Dec 2026).
  // embeddable:false = the uploader has disabled embedding (player error 150, checked Dec 2026);
  // those open on YouTube instead of pretending to play here.
  { id: 'rgfaOXI15xU', title: 'Hype Creek reel', embeddable: true },
  { id: '6gWCe1B_qwE', title: 'Classic Rock reel', embeddable: true },
  { id: '9UNndIRTuFo', title: 'Pop, Punk and Top 40 reel', embeddable: false },
  { id: '4mZ4tFKX8M8', title: 'Country reel', embeddable: false },
];

// Genres exactly as the official site lists them.
export const billing = [
  { name: 'Pop hits', size: 1 },
  { name: 'Pop-punk anthems', size: 1 },
  { name: 'Rock classics', size: 2 },
  { name: 'Country favorites', size: 2 },
  { name: 'R&B grooves', size: 3 },
  { name: 'Funky jams', size: 3 },
  { name: 'and everything in between', size: 4 },
];

export const rooms = [
  {
    id: 'weddings',
    name: 'Weddings',
    line: 'Your wedding, your soundtrack.',
    body: 'A curated set built with you, or hand the night to your guests with the Live Jukebox. Five, six or seven pieces, scaled to the room.',
    points: ['Curated set list or Live Jukebox', '5, 6 or 7 piece lineups', 'Packed dance floor, stress-free night'],
    image: 'wedding-stage',
    alt: 'Hype Creek performing in a chandeliered ballroom as wedding guests dance',
    credit: 'Photo: Noveli Photography',
  },
  {
    id: 'corporate',
    name: 'Corporate',
    line: 'Your corporate event, amplified.',
    body: 'Holiday parties, conferences and award nights, client appreciation, launches, galas and fundraisers. Sound, lighting and staging can come with the band.',
    points: ['Setlist tailored to your audience', 'Full-service sound, light and staging options', 'Planning to performance, handled'],
    image: 'stage-blue-wide',
    alt: 'Hype Creek in full flight under blue stage light: vocalist center with arms outstretched, guitarists and drummer behind',
    credit: null,
  },
  {
    id: 'bars',
    name: 'Bars & venues',
    line: 'Nashville honky-tonks to your stage.',
    body: 'A regular on the Nashville scene. Singalong-heavy sets that draw a crowd and keep it, with a setlist of over 1000 songs.',
    points: ['Draws and holds a crowd', 'Reliable and professional', 'Setlist with over 1000 songs'],
    image: 'crowd-screen',
    alt: 'A packed room facing the stage, HYPE CREEK on the screen behind the band',
    credit: null,
  },
] as const;

export const nav: { id?: string; href?: string; label: string }[] = [
  { id: 'show', label: 'The show' },
  { id: 'rooms', label: 'Events' },
  { id: 'watch', label: 'Watch' },
  { id: 'shows', label: 'Shows' },
  { id: 'latest', label: 'Latest' },
  { href: 'media/', label: 'Media' },
];

