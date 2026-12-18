// Vimeo videos in course pages. Captions only: its player has no download
// address. Videos that may only be shown on certain sites stay closed.
import { parseJson } from './page';
import { captionCues, captionsOf, type RecordingService } from './recording';

interface Config {
  video?: { title?: string };
  request?: { text_tracks?: { url?: string; lang?: string; default?: boolean }[] | null };
}

/** An unlisted video's address has a key besides its number: "123456/ab12cd34". */
const idOf = (url: URL) => {
  const [, number, key] = /^\/(?:video\/)?(\d{6,})(?:\/([0-9a-f]{8,}))?/.exec(url.pathname) ?? [];
  const h = url.searchParams.get('h') ?? key;
  return number && (h ? `${number}/${h}` : number);
};
const playerPath = (id: string, after = '') => {
  const [number, key] = id.split('/');
  return `/video/${number}${after}${key ? `?h=${key}` : ''}`;
};

export const vimeo: RecordingService = {
  name: 'Vimeo',
  open: true,
  ours: (url) => /^(www\.|player\.)?vimeo\.com$/.test(url.hostname) && Boolean(idOf(url)),
  shown: (url) => ({ recording: idOf(url)! }),
  // Not the player itself, which in a background tab can wait forever for its video.
  address: (id) => `https://player.vimeo.com${playerPath(id, '/captions')}`,
  async read(page, id) {
    const config = parseJson<Config>(await page.get(playerPath(id, '/config')));
    if (!config?.video) return null;
    const tracks = [...(config.request?.text_tracks ?? [])].sort(
      (a, b) => Number(b.default ?? false) - Number(a.default ?? false),
    );
    const captions = [];
    // Popular videos are translated into dozens of languages.
    for (const { url, lang } of tracks.slice(0, 5))
      if (url) captions.push({ language: lang ?? '', cues: captionCues(await page.get(url)) });
    return { title: config.video.title?.trim() || 'Video', captions: captionsOf(captions) };
  },
};
