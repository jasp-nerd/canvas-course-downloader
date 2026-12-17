// How each tool we read is told apart by its address. Our script runs on every
// page, so this is all it takes along to know where to answer.

type Site = (url: { hostname: string; pathname: string; hash: string }) => boolean;

/** A Kaltura entry in an address: "/media/Lecture+1/1_a1b2c3d4", "/entryid/1_a1b2c3d4/". */
const KALTURA_PATH = /\/(media|entryid)\/(?:[^?#]*\/)?[01]_[a-z0-9]{8}\b/i;

export const SITES = {
  talis: (u) => /(^|\.)rl\.talis\.com$/.test(u.hostname),
  leganto: (u) => u.hostname.endsWith('.exlibrisgroup.com'),
  // Keylinks, Panopto and Kaltura also run on schools' own addresses; their pages are easy to tell.
  keylinks: (u) =>
    u.hostname.endsWith('.keylinks.org') ||
    /^\/new-ui\/.*list|#\/(ltilink\?|list\/\d)/.test(u.pathname + u.hash),
  panopto: (u) => /\.panopto\.(com|eu)$/.test(u.hostname) || /^\/Panopto\//i.test(u.pathname),
  studio: (u) => u.hostname.endsWith('.instructuremedia.com'),
  kaltura: (u) =>
    /(\.kaltura\.com$|^(mediaspace|kaf)\.)/.test(u.hostname) || KALTURA_PATH.test(u.pathname),
  yuja: (u) => u.hostname.endsWith('.yuja.com'),
  echo360: (u) => /(^|\.)echo360\.(org|net|ca|org\.uk|org\.au|net\.au)$/.test(u.hostname),
  zoom: (u) => /(^|\.)zoom\.(us|com)$/.test(u.hostname) && u.pathname.startsWith('/rec/'),
  vimeo: (u) => u.hostname === 'player.vimeo.com' && u.pathname.startsWith('/video/'),
} satisfies Record<string, Site>;
