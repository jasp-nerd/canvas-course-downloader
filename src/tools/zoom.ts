// Zoom cloud recordings. The player plays MP4 files on a server of Zoom's that
// only Zoom's pages may fetch from, in a few views; we take the speaker with what
// they share. A link with a passcode nobody put in it stays closed.
import { parseJson } from './page';
import { captionCues, captionsOf, type RecordingService } from './recording';
import { SITES } from './sites';

interface Info {
  result?: {
    meet?: { topic?: string };
    fileStartTime?: number;
    transcriptUrl?: string;
    ccUrl?: string;
    viewMp4WithshareUrl?: string;
    gallaryMp4WithshareUrl?: string;
    viewMp4Url?: string;
    shareMp4Url?: string;
    mp4Url?: string;
  };
}

export const zoom: RecordingService = {
  name: 'Zoom',
  ours: SITES.zoom,
  shown(url) {
    // The player moves on to an address of its own, with the one people share inside it.
    const shared = url.searchParams.get('originRequestUrl');
    const at = shared && URL.canParse(shared) ? new URL(shared) : url;
    const id = /^\/rec\/(?:share|play)\/([\w.-]{20,})/.exec(at.pathname)?.[1];
    return id ? { recording: id } : null;
  },
  async read(page, id) {
    const there = this.shown(page.url);
    if (!there || !('recording' in there) || there.recording !== id) return null;
    const address = await page.fetched(/\/nws\/recording\/[^?]*\/play\/info\//);
    const info = parseJson<Info>(address && (await page.get(address)))?.result;
    if (!info) return null;
    const file = info.transcriptUrl || info.ccUrl;
    const day = info.fileStartTime ? new Date(info.fileStartTime).toISOString().slice(0, 10) : '';
    const mp4 =
      info.viewMp4WithshareUrl ||
      info.gallaryMp4WithshareUrl ||
      info.viewMp4Url ||
      info.shareMp4Url ||
      info.mp4Url;
    const size = mp4 ? await page.size(mp4) : 0;
    return {
      // Every lecture of a course has the same name in Zoom.
      title: [info.meet?.topic?.trim() || 'Zoom recording', day].filter(Boolean).join(' '),
      captions: captionsOf([{ cues: captionCues(file ? await page.get(file) : null) }]),
      // Any page of the site under /rec/ will do to fetch it through, even a missing one.
      ...(mp4 && size
        ? {
            video: {
              url: mp4,
              contentType: 'video/mp4',
              size,
              route: { via: `${page.url.origin}/rec/robots.txt` },
            },
          }
        : {}),
    };
  },
};
