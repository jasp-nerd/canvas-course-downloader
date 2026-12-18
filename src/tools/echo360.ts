// Echo360. Its player streams the picture and the sound as two files, which we
// join into one video. Tried on links teachers share; lessons, as Canvas opens
// them, should answer the same way.
import { safeDecode } from '../export/paths';
import { pageHtml, parseJson, type ToolPage } from './page';
import { captionsOf, type Recording, type RecordingService } from './recording';
import { SITES } from './sites';

const ADDRESS = /^\/(?:public\/)?(media|lesson)\/([\w.:-]{30,})/;

interface Transcript {
  data?: { contentJSON?: { cues?: { startMs: number; endMs: number; content: string }[] } };
}

interface Player {
  data?: {
    mediaName?: string;
    playableAudioVideo?: { playableMedias?: { trackType?: string[]; uri?: string }[] };
    /** The keys that let the player fetch its files, by the addresses they're for. */
    sourceQueryStrings?: { queryStrings?: { uriPattern: string; queryString: string }[] };
  };
}

/** What a playlist's line says: `NAME="value"` or `NAME=value`. */
const attribute = (line: string, name: string) =>
  new RegExp(`[:,]${name}="?([^",]*)`).exec(line)?.[1];

/** The one file a playlist plays pieces of, or undefined when it plays many. */
function singleFile(playlist: string | null) {
  const files = new Set(
    (playlist ?? '')
      .split('\n')
      .map((line) => (line.startsWith('#EXT-X-MAP:') ? attribute(line, 'URI') : line.trim()))
      .filter((line) => line && !line.startsWith('#')),
  );
  return files.size === 1 ? [...files][0] : undefined;
}

/** The sharpest picture with the sound it goes with, both from the player's playlists. */
async function videoOf(page: ToolPage, player: Player['data']): Promise<Recording['video']> {
  const keys = player?.sourceQueryStrings?.queryStrings ?? [];
  const signed = (url: URL) => {
    const key = keys.find((k) => new RegExp(k.uriPattern).test(url.origin + url.pathname));
    if (key) url.search = key.queryString;
    return url;
  };
  const both = player?.playableAudioVideo?.playableMedias?.find(
    (m) => m.trackType?.includes('Audio') && m.trackType.includes('Video'),
  )?.uri;
  if (!both || !URL.canParse(both)) return undefined;
  const master = signed(new URL(both));
  const lines = ((await page.get(master.href)) ?? '').split('\n');
  let best: { bandwidth: number; picture: string; sound?: string } | undefined;
  lines.forEach((line, i) => {
    const bandwidth = Number(attribute(line, 'BANDWIDTH'));
    const picture = lines[i + 1]?.trim();
    if (!line.startsWith('#EXT-X-STREAM-INF:') || !picture || bandwidth <= (best?.bandwidth ?? 0))
      return;
    const group = attribute(line, 'AUDIO');
    const sound = lines.find(
      (l) => l.startsWith('#EXT-X-MEDIA:TYPE=AUDIO') && attribute(l, 'GROUP-ID') === group,
    );
    best = { bandwidth, picture, ...(sound ? { sound: attribute(sound, 'URI') } : {}) };
  });
  if (!best?.sound) return undefined;
  const fileOf = async (playlist: string) => {
    const at = signed(new URL(playlist, master));
    const file = singleFile(await page.get(at.href));
    return file && signed(new URL(file, at)).href;
  };
  const [picture, sound] = [await fileOf(best.picture), await fileOf(best.sound)];
  if (!picture || !sound) return undefined;
  return {
    url: picture,
    contentType: 'video/mp4',
    size: (await page.size(picture)) + (await page.size(sound)),
    // Any page of the site lets its script fetch them.
    route: { via: `${page.url.origin}/robots.txt`, sound },
  };
}

export const echo360: RecordingService = {
  name: 'Echo360',
  ours: SITES.echo360,
  shown(url) {
    const id = ADDRESS.exec(safeDecode(url.pathname))?.[2];
    return id ? { recording: id } : null;
  },
  async read(page, id) {
    const [, kind, there] = ADDRESS.exec(safeDecode(page.url.pathname)) ?? [];
    if (there !== id) return null;
    const lesson = kind === 'lesson';
    // Every load of the page comes with a session that gives its key once.
    const html = await pageHtml(page);
    const session = /sessionId[^0-9a-f]{1,12}([0-9a-f-]{36})/.exec(html)?.[1];
    const media = /mediaId[^0-9a-f]{1,12}([0-9a-f-]{36})/.exec(html)?.[1];
    const token = session && (await page.header(`/api/ui/sessions/${session}`, 'token'));
    if (!media || !token) return null;
    const ask = async <T>(path: string) =>
      parseJson<T>(
        await page.get({
          path: `/api/ui/echoplayer/${lesson ? 'lessons' : 'public-links'}/${id}/${path}`,
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
    const info = await ask<Player>(`media/${media}/player-properties`);
    const transcript = await ask<Transcript>(`medias/${media}/transcript`);
    if (!info?.data && !transcript) return null;
    const cues = transcript?.data?.contentJSON?.cues ?? [];
    const video = await videoOf(page, info?.data);
    return {
      ...(video ? { video } : {}),
      title: info?.data?.mediaName?.trim() || 'Recording',
      captions: captionsOf([
        {
          cues: cues.map((c) => ({
            word: c.content.trim(),
            start: c.startMs / 1000,
            end: c.endMs / 1000,
          })),
        },
      ]),
    };
  },
};
