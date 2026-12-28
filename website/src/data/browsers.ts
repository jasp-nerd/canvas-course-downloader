import { STORE, tracked } from './site';

export type BrowserId = 'chrome' | 'edge' | 'firefox' | 'brave';

/** Every browser the extension runs in, with its store. Brave installs from Chrome's. */
export const BROWSERS: { id: BrowserId; name: string; store: string; note: string; url: string }[] = [
  { id: 'chrome', name: 'Chrome', store: 'Chrome Web Store', note: 'Also Arc, Opera and Vivaldi', url: STORE.chrome },
  { id: 'edge', name: 'Edge', store: 'Edge Add-ons', note: 'From Edge Add-ons', url: STORE.edge },
  { id: 'firefox', name: 'Firefox', store: 'Firefox Add-ons', note: 'Version 140 or later', url: STORE.firefox },
  { id: 'brave', name: 'Brave', store: 'Chrome Web Store', note: 'From the Chrome Web Store', url: STORE.chrome },
];

/** A store link that says where on the site it was clicked. Only Chrome's store reports it. */
export const storeUrl = (b: (typeof BROWSERS)[number], campaign: string) =>
  b.url === STORE.chrome ? tracked(b.url, campaign) : b.url;
