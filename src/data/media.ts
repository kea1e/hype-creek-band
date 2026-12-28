// Media page contents. Only media that already ships on the site (approved for the gallery,
// 2026-12-28). Adding anything else needs a per-item yes from the band; YouTube-derived stills
// and guest dance-floor shots stay out. Keys are entries in media-manifest.json.
export interface Photo {
  key: string;
  alt: string;
  shape: 'wide' | 'tall';
  credit?: string;
  position?: string;
}

export const photos: Photo[] = [
  { key: 'stage-blue-wide', shape: 'wide', alt: 'Hype Creek in full flight under blue stage light: vocalist center with arms outstretched, guitarists and drummer behind' },
  { key: 'crowd-screen', shape: 'wide', alt: 'A packed room facing the stage, HYPE CREEK on the screen behind the band' },
  { key: 'portrait-guitar', shape: 'tall', alt: 'Hype Creek guitarist playing under a spotlight, black and white' },
  { key: 'live-bass', shape: 'tall', alt: "Hype Creek's bassist raising his bass overhead under red and magenta festival lights", position: 'center 30%' },
  { key: 'stage-red', shape: 'tall', alt: 'Hype Creek vocalist mid-song under red and white stage light', position: '40% center' },
  { key: 'wedding-stage', shape: 'wide', alt: 'Hype Creek performing in a chandeliered ballroom as wedding guests dance', credit: 'Photo: Noveli Photography' },
  { key: 'live-drums', shape: 'wide', alt: "Hype Creek's drummer mid-fill, shot wide from behind the kit with stage lights flaring", position: '60% center' },
  { key: 'stage-mono', shape: 'wide', alt: 'Hype Creek on a big stage in black and white, the giant HYPE CREEK logo lit up behind the band' },
];
