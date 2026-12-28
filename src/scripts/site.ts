// Page behaviors shared by every section. Content is visible without JS;
// this only layers navigation, reveal, tabs, YouTube facades and feed freshness.
import { effectiveState, FEED_MAX_AGE_HOURS, DISPLAY_WINDOW_DAYS } from '../lib/feeds/types';
import { inDisplayWindow } from '../lib/feeds/calendar';

const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// Header state
const onScroll = () => document.documentElement.classList.toggle('is-scrolled', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Mobile navigation
const menu = document.querySelector<HTMLButtonElement>('[data-menu]');
const navEl = document.querySelector<HTMLElement>('[data-nav]');
const menuLabel = document.querySelector<HTMLElement>('[data-menu-label]');
const setMenu = (open: boolean, focusBack = false) => {
  if (!menu || !navEl) return;
  menu.setAttribute('aria-expanded', String(open));
  navEl.classList.toggle('is-open', open);
  if (menuLabel) menuLabel.textContent = open ? 'Close menu' : 'Open menu';
  if (open) navEl.querySelector<HTMLAnchorElement>('a')?.focus();
  else if (focusBack) menu.focus();
};
menu?.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
navEl?.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') setMenu(false, true); });
matchMedia('(min-width: 52.01rem)').addEventListener('change', (m) => { if (m.matches) setMenu(false); });

// Current section in nav (same-page hash links only; the Media page link has no hash)
const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-nav-link]')].filter(
  (l) => l.hash && l.pathname === location.pathname && document.getElementById(l.hash.slice(1)),
);
const sections = links.map((l) => document.getElementById(l.hash.slice(1))!) as HTMLElement[];
const navIo = new IntersectionObserver((entries) => {
  for (const en of entries) if (en.isIntersecting) links.forEach((l) => l.setAttribute('aria-current', String(l.hash === `#${en.target.id}`)));
}, { rootMargin: '-45% 0px -50% 0px' });
sections.forEach((s) => navIo.observe(s));

// Frames widen into place once, echoing the hero (skipped for reduced motion)
const frames = document.querySelectorAll<HTMLElement>('.frame[data-reveal]');
if (reduce.matches || !('IntersectionObserver' in window)) frames.forEach((f) => f.classList.add('is-in'));
else {
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
  }, { rootMargin: '0px 0px -12% 0px' });
  frames.forEach((f) => io.observe(f));
}

// Rooms tabs (all panels render without JS)
document.querySelectorAll<HTMLElement>('[data-tabs]').forEach((root) => {
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panels = [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  root.classList.add('is-tabbed');
  const select = (i: number, focus = false) => {
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', String(i === j)); t.tabIndex = i === j ? 0 : -1; });
    panels.forEach((p, j) => { p.hidden = i !== j; if (i === j) p.querySelectorAll('.frame').forEach((f) => f.classList.add('is-in')); });
    if (focus) tabs[i].focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    t.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'Home' || k === 'End') {
        e.preventDefault();
        const n = k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        select(n, true);
      }
    });
  });
  select(0);
});

// YouTube facades: thumbnail link until clicked, then the official player (user-initiated)
document.querySelectorAll<HTMLAnchorElement>('[data-yt-facade]').forEach((a) => {
  a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const id = a.dataset.ytFacade!;
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
    f.title = a.dataset.title || 'Hype Creek on YouTube';
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.allowFullscreen = true;
    a.replaceWith(f);
    f.focus();
  });
});

// Feed freshness at view time: relative "updated" and live→stale aging
const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
document.querySelectorAll<HTMLTimeElement>('time[data-rel]').forEach((t) => {
  const mins = Math.round((Date.parse(t.dateTime) - Date.now()) / 60000);
  const abs = Math.abs(mins);
  t.textContent = abs < 60 ? rtf.format(mins, 'minute') : abs < 2880 ? rtf.format(Math.round(mins / 60), 'hour') : rtf.format(Math.round(mins / 1440), 'day');
  t.title = new Date(t.dateTime).toLocaleString();
});
document.querySelectorAll<HTMLElement>('[data-feed]').forEach((el) => {
  if (el.dataset.state !== 'live' || !el.dataset.lastSuccess) return;
  const state = effectiveState({ state: 'live', lastSuccess: el.dataset.lastSuccess });
  if (state === 'stale') {
    el.dataset.effectiveState = 'stale';
    const chip = el.querySelector<HTMLElement>('[data-feed-status]');
    if (chip) { chip.dataset.state = 'stale'; chip.textContent = `Last update is over ${FEED_MAX_AGE_HOURS / 24} days old`; }
  }
});

// Calendar: a rolling window from the moment of viewing. The snapshot can be up to
// FEED_MAX_AGE_HOURS old, so finished shows and shows beyond the window are hidden here.
document.querySelectorAll<HTMLElement>('[data-feed="calendar"]').forEach((cal) => {
  const now = new Date();
  const items = [...cal.querySelectorAll<HTMLElement>('[data-ev-start]')];
  let shown = 0;
  for (const li of items) {
    const ok = inDisplayWindow({ start: li.dataset.evStart!, end: li.dataset.evEnd || null, allDay: li.hasAttribute('data-all-day') }, now);
    li.hidden = !ok;
    if (ok) shown++;
  }
  const list = cal.querySelector<HTMLElement>('[data-cal-list]');
  if (list) list.hidden = shown === 0;
  const empty = cal.querySelector<HTMLElement>('[data-cal-empty]');
  if (empty && items.length) empty.hidden = shown > 0;
  cal.dataset.shown = String(shown);
  const coverage = cal.querySelector<HTMLElement>('[data-cal-coverage]');
  const end = Date.parse(cal.dataset.windowEnd || '');
  if (coverage && end) coverage.hidden = now.getTime() + DISPLAY_WINDOW_DAYS * 864e5 <= end;
});
