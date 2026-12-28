// Companies and venues the band supplied for the "played for" showcase (Dec 2026).
// `supplied` is the exact text as given and is what the page prints or announces. Nothing here
// is an endorsement, and listing a name does not verify the relationship. Local preview only:
// public display of each name and mark needs the band's approval (publicApproved stays false).
// Official artwork establishes neither the relationship nor any right to reuse the mark.
//
// Marks: from the band's own old site (built by scripts/build-assets.py) or the brand's
// official site (scripts/build-logos-official.py; source URLs below and in MEDIA-PROVENANCE.md).
// Never recoloured or redrawn. Kenwood and Odies are unconfirmed identities and stay typeset.
// Combined entries stay ONE record with their exact supplied text; their nested marks sit
// side by side inside the same logo stage, and the supplied text is the caption.

export interface Mark {
  logo: string; // public/media path
  source: string; // official URL the untouched original came from
}
export interface Client {
  supplied: string;
  kind: 'company' | 'venue' | 'unknown';
  logo: string | null; // public/media path, single-mark entries
  source?: string; // official URL for an officially sourced single mark
  logoShowsName?: boolean; // the mark itself spells the supplied name legibly; otherwise a small caption is shown
  // Combined entries: nested parts in supplied order. A `text` part is a typeset stand-in
  // (decorative; the caption carries the accessible name) where no usable mark exists.
  group?: (Mark | { text: string })[];
  identityConfirmed: boolean;
  publicApproved: false;
  note?: string;
}

export const clients: Client[] = [
  { supplied: 'SpaceX', kind: 'company', logo: 'media/logos/spacex.webp', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  { supplied: 'Morgan Stanley', kind: 'company', logo: 'media/logos/morgan-stanley.webp', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  { supplied: 'Taco Bell', kind: 'company', logo: 'media/logos/taco-bell.webp', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  { supplied: 'BMW', kind: 'company', logo: 'media/logos/bmw.svg', source: 'https://www.bmwgroup.com/etc.clientlibs/grpw-web/clientlibs/grpw-base/resources/images/logo/BMW_dark.svg', identityConfirmed: true, publicApproved: false, note: 'Official dark-surface roundel; letters too small to read at carousel size, so captioned' },
  { supplied: 'Barstool Sports', kind: 'company', logo: 'media/logos/barstool-sports.webp', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  { supplied: 'Kenwood', kind: 'unknown', logo: null, identityConfirmed: false, publicApproved: false, note: 'Which Kenwood is meant is unconfirmed; old-site file not used' },
  { supplied: 'Stallion Express', kind: 'company', logo: 'media/logos/stallion-express.webp', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  {
    supplied: 'Moonshine Flats & Beach', kind: 'venue', logo: null, identityConfirmed: true, publicApproved: false,
    group: [
      { logo: 'media/logos/moonshine-flats.webp', source: 'https://www.moonshineflats.com/wp-content/uploads/2018/04/logo.png' },
      { logo: 'media/logos/moonshine-beach.webp', source: 'https://www.moonshineflats.com/wp-content/uploads/2018/04/moonshine-beach-footer.png' },
    ],
    note: 'Official sites list sister venues in San Diego; kept as one supplied entry until Simon confirms',
  },
  { supplied: 'Ergodyne', kind: 'company', logo: 'media/logos/ergodyne.webp', source: 'https://www.ergodyne.com/themes/custom/ergo/components/site-logo/Ergo14_Tenac_Logo_webHEX.png', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  { supplied: 'Odies', kind: 'unknown', logo: null, identityConfirmed: false, publicApproved: false, note: 'Identity unconfirmed' },
  { supplied: 'The Stage', kind: 'venue', logo: 'media/logos/the-stage.svg', source: 'https://wst-media.sfo2.digitaloceanspaces.com/TheStage/wp-content/uploads/2025/03/22174619/The-Stage_Logo.svg', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  { supplied: 'Category 10', kind: 'venue', logo: 'media/logos/category-10.webp', source: 'https://www.category10.com/nashville/wp-content/themes/cat_10/img/C10_LogoPrimary_Horizontal_Color.png', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  { supplied: "Dierks Bentley's Whiskey Row", kind: 'venue', logo: 'media/logos/dierks-bentley-whiskey-row.svg', source: 'https://dierkswhiskeyrow.com/wp-content/uploads/Dierks-Bentley-Whiskey-Row.svg', logoShowsName: true, identityConfirmed: true, publicApproved: false },
  {
    supplied: "Jason Aldeans/Postys/Luke Bryan's", kind: 'venue', logo: null, identityConfirmed: true, publicApproved: false,
    group: [
      { logo: 'media/logos/jason-aldeans-nashville.webp', source: 'https://jasonaldeansbar.com/wp-content/smush-webp/2021/07/JA-Nash-Regional-Logo-White.png.webp' },
      // The year-round Posty's mark is black at 50% alpha (unreadable on night) and the only
      // other one is seasonal, so this part stays typeset rather than recoloured.
      { text: 'Postys' },
      { logo: 'media/logos/lukes-32-bridge.webp', source: 'https://lukes32bridge.com/wp-content/uploads/2023/11/LUKES-32-Bridge-WHITE-logo-1-300x125.png' },
    ],
    note: 'Combined entry, possibly three Nashville venues; kept as supplied, not split',
  },
  { supplied: 'Jelly Rolls Goodnight Nashville', kind: 'venue', logo: 'media/logos/goodnight-nashville.webp', source: 'https://goodnightnashville.com/wp-content/uploads/sites/29/2024/12/GNN-yellow-white-logo.png', identityConfirmed: true, publicApproved: false, note: 'Badge spells only Goodnight Nashville, so the full supplied name is the caption' },
];
