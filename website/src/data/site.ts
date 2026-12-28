// Facts the pages repeat. Numbers are real and dated: update them, never round them up.

export const PRODUCT = 'Canvas Course Downloader';

/** Until 3.0 is in the stores, the site describes features the store version lacks, so search
 * engines are asked not to index it. Set to true on the day 3.0 is published. */
export const LAUNCHED = true;

/** Visit counts, on our own Umami (stats.coursedownloader.com): no cookies, shared with no one.
 * The tag only counts visits on coursedownloader.com itself, so previews and forks add nothing. */
export const ANALYTICS = {
  src: 'https://stats.coursedownloader.com/v.js',
  websiteId: 'c6f994a6-2253-4121-93bf-87377078ff47',
  domain: 'coursedownloader.com',
};
export const SHORT = 'Course Downloader';

export const STORE = {
  chrome: 'https://chromewebstore.google.com/detail/mmnmcnffbkcnhcjiidmdnaclpfeekiol',
  // Empty means no listing: pages then send Firefox and Edge visitors to what works today.
  firefox: 'https://addons.mozilla.org/firefox/addon/canvas-course-downloader/',
  edge: 'https://microsoftedge.microsoft.com/addons/detail/canvas-course-downloader-/emhdfhcmiabgphmeohfplkbeloeamjak',
};

export const LINKS = {
  github: 'https://github.com/jasp-nerd/canvas-course-downloader',
  releases: 'https://github.com/jasp-nerd/canvas-course-downloader/releases',
  issues: 'https://github.com/jasp-nerd/canvas-course-downloader/issues/new',
  koFi: 'https://ko-fi.com/jaspnerd',
  sponsors: 'https://github.com/sponsors/jasp-nerd',
};

/** Users in every store, and the Chrome Web Store's rating, checked on `checked`. */
export const STATS = {
  /** Chrome, Edge and Firefox added up (4,130), rounded down. */
  users: '4,000+',
  rating: '4.9',
  ratings: 44,
  checked: '2026-12-26',
};

/** Store links carry where they were clicked, so the store's campaign report shows what works. */
export function tracked(url: string, campaign: string): string {
  if (!url) return '';
  const u = new URL(url);
  u.searchParams.set('utm_source', 'coursedownloader.com');
  u.searchParams.set('utm_medium', 'site');
  u.searchParams.set('utm_campaign', campaign);
  return u.toString();
}

/** A path inside the site, under the configured base. */
export function href(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}${path}`;
}

/** Phones can't run the extension, so their button writes the visitor an email with the install link. */
export function mailToSelf(site: URL): string {
  const subject = encodeURIComponent(PRODUCT);
  const body = encodeURIComponent(`Install it on my laptop: ${new URL(href('/download/'), site)}`);
  return `mailto:?subject=${subject}&body=${body}`;
}

/** What "Ask your AI" copies or opens: a plain question that points at the site's own text version. */
export const ASK_PROMPT =
  'Read https://coursedownloader.com/llms.txt and help me save my Canvas courses before my access ends. Start by asking which university I go to.';
