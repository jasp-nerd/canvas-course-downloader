// Zoom cloud recordings, by a link people share: what's said in them. The video
// stays there, because Zoom's servers give it to Zoom's own player only. A link
// with a passcode nobody put in it stays closed.
import { pageHtml, parseJson, type ToolPage } from './page';
import { captionCues, captionsOf, type RecordingService } from './recording';
import { SITES } from './sites';

interface Info {
  result?: {
    meet?: { topic?: string };
    fileStartTime?: number;
    transcriptUrl?: string;
    ccUrl?: string;
  };
}

const API = '/nws/recording/1.0/play';
/** A setting in the script on Zoom's pages: "fileId: 'ab12…'". */
const setting = (html: string, name: string) => new RegExp(`\\b${name}: '([^']+)'`).exec(html)?.[1];

/** The player's page names the file. The page of a shared link only says where that player is. */
async function fileId(page: ToolPage): Promise<string | undefined> {
  const html = await pageHtml(page);
  const meeting = setting(html, 'meetingId');
  if (setting(html, 'fileId') || !meeting) return setting(html, 'fileId');
  const shared = parseJson<{ result?: { redirectUrl?: string } }>(
    await page.get(`${API}/share-info/${meeting}`),
  );
  const player = shared?.result?.redirectUrl;
  return player && setting(await pageHtml(page, player), 'fileId');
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
    const file = await fileId(page);
    const info = parseJson<Info>(file ? await page.get(`${API}/info/${file}`) : null)?.result;
    if (!info) return null;
    const captions = info.transcriptUrl || info.ccUrl;
    const day = info.fileStartTime ? new Date(info.fileStartTime).toISOString().slice(0, 10) : '';
    return {
      // Every lecture of a course has the same name in Zoom.
      title: [info.meet?.topic?.trim() || 'Zoom recording', day].filter(Boolean).join(' '),
      captions: captionsOf([{ cues: captionCues(captions ? await page.get(captions) : null) }]),
    };
  },
};
