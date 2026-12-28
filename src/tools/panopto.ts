// Panopto recordings. Panopto's player gets everything about a recording in one
// answer. Its captions are files of their own. Whoever may watch a recording may
// also fetch the single-file version Panopto makes of it for phones and podcasts,
// also when its owner hid the download button; a download address comes first.
import { parseJson, type ToolPage } from './page';
import {
  captionCues,
  captionsOf,
  type Recording,
  type RecordingService,
  type Shown,
} from './recording';
import { SITES } from './sites';

const GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
/** More than this in one folder is a school's whole library, not a course. */
const MAX_LISTED = 300;
/** Of a thousand folders each: what someone can see is mostly their own courses. */
const MAX_FOLDER_PAGES = 5;

/** Panopto numbers its languages; these are the ones we've seen for sure. */
const LANGUAGES: Record<number, string> = { 0: 'en', 1: 'en', 5: 'fr' };

function shown(url: URL): Shown | null {
  if (!SITES.panopto(url)) return null;
  const id = (value: string | null) => GUID.exec(value ?? '')?.[0].toLowerCase();
  const recording =
    id(url.searchParams.get('custom_context_delivery')) ??
    (/\/(Viewer|Embed)\.aspx$/i.test(url.pathname) ? id(url.searchParams.get('id')) : undefined);
  if (recording) return { recording };
  // A course's own folder: ".../Sessions/List.aspx?embedded=1#folderID=%22<id>%22".
  const folder = id(/folderID=([^&]+)/i.exec(url.hash || url.search)?.[1] ?? null);
  return folder ? { folder } : null;
}

interface Delivery {
  ErrorCode?: number;
  DownloadUrl?: string | null;
  Delivery?: {
    SessionName?: string;
    AvailableLanguages?: (number | null)[];
    /** The single-file version: Panopto makes one of nearly every recording. */
    PodcastStreams?: unknown[] | null;
  };
}

async function read(page: ToolPage, id: string): Promise<Recording | null> {
  const info = parseJson<Delivery>(
    await page.get({
      path: '/Panopto/Pages/Viewer/DeliveryInfo.aspx',
      body: new URLSearchParams({ deliveryId: id, isEmbed: 'true', responseType: 'json' }),
    }),
  );
  // Panopto's own page then says it has to be restored first, or that it may have been deleted.
  if (info?.ErrorCode === 15) return { title: '', captions: [], gone: 'archived' };
  if (info?.ErrorCode === 6) return { title: '', captions: [], gone: 'deleted' };
  if (!info?.Delivery) return null;
  const captions = [];
  for (const language of info.Delivery.AvailableLanguages ?? []) {
    const srt = await page.get(
      `/Panopto/Pages/Transcription/GenerateSRT.ashx?id=${id}${language == null ? '' : `&language=${language}`}`,
    );
    captions.push({ language: LANGUAGES[language ?? -1] ?? '', cues: captionCues(srt) });
  }
  // Both addresses are on Panopto's own site, which sends them on to the file.
  const file =
    info.DownloadUrl ||
    (info.Delivery.PodcastStreams?.length
      ? `${page.url.origin}/Panopto/Podcast/Stream/${id}.mp4`
      : null);
  const size = file ? await page.size(file) : 0;
  return {
    title: info.Delivery.SessionName?.trim() || 'Recording',
    captions: captionsOf(captions),
    // Without a size, the single-file version isn't made (yet).
    ...(file && (size || info.DownloadUrl)
      ? { video: { url: file, contentType: 'video/mp4', size, tool: {} } }
      : {}),
  };
}

/**
 * Canvas opens a course's folder at "#folderID=…", and an answer doesn't tell us
 * what's after "#". Panopto's public API does say which course a folder is of:
 * "Canvas\123", with the name the school gave Canvas in front.
 */
async function courseFolder(page: ToolPage, course: string): Promise<string | null> {
  const request = 'http://schemas.datacontract.org/2004/07/Panopto.Server.Services.PublicAPI.V40';
  const operation = 'GetFoldersWithExternalContextList';
  for (let at = 0, seen = 0; at < MAX_FOLDER_PAGES; at++) {
    const answer = await page.get({
      path: '/Panopto/PublicAPI/4.6/SessionManagement.svc',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: `http://tempuri.org/ISessionManagement/${operation}`,
      },
      body: `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><${operation} xmlns="http://tempuri.org/"><auth/><request xmlns:a="${request}"><a:Pagination><a:MaxNumberResults>1000</a:MaxNumberResults><a:PageNumber>${at}</a:PageNumber></a:Pagination></request><searchQuery/></${operation}></s:Body></s:Envelope>`,
    });
    const xml = new DOMParser().parseFromString(answer ?? '', 'text/xml');
    const all = (inside: Document | Element, tag: string) => [
      ...inside.getElementsByTagNameNS('*', tag),
    ];
    const folders = all(xml, 'FolderWithExternalContext');
    const ofCourse = folders.filter((f) =>
      all(f, 'ExternalIds').some((ids) =>
        [...ids.children].some((id) => id.textContent.split('\\').pop() === course),
      ),
    );
    // Two are of two Canvases with a course of this number: we can't tell which is ours.
    if (ofCourse.length) return ofCourse.length > 1 ? null : folderId(all(ofCourse[0]!, 'Id'));
    seen += folders.length;
    if (!folders.length || seen >= Number(all(xml, 'TotalNumberResults')[0]?.textContent)) break;
  }
  return null;
}

const folderId = (ids: Element[]) => GUID.exec(ids[0]?.textContent ?? '')?.[0] ?? null;

interface Sessions {
  d?: { Results?: { DeliveryID?: string }[]; Subfolders?: { ID?: string }[] };
}

async function list(page: ToolPage, folder: string) {
  const ids: string[] = [];
  const folders = [folder];
  // The list grows with the folders inside: lectures are often sorted into weeks.
  for (const folderID of folders) {
    for (let at = 0; ids.length < MAX_LISTED; at++) {
      const queryParameters = {
        query: null,
        sortColumn: 1,
        sortAscending: true,
        maxResults: 50,
        page: at,
        startDate: null,
        endDate: null,
        folderID,
        bookmarked: false,
        getFolderData: true,
        isSharedWithMe: false,
        isSubscriptionsPage: false,
        includeArchived: true,
        includeArchivedStateCount: false,
        sessionListOnlyArchived: false,
        includePlaylists: false,
      };
      const answer = parseJson<Sessions>(
        await page.get({
          path: '/Panopto/Services/Data.svc/GetSessions',
          body: JSON.stringify({ queryParameters }),
        }),
      )?.d;
      const found = answer?.Results ?? [];
      ids.push(...found.flatMap((s) => (s.DeliveryID ? [s.DeliveryID.toLowerCase()] : [])));
      if (at === 0)
        for (const { ID } of answer?.Subfolders ?? [])
          if (ID && !folders.includes(ID) && folders.length < 50) folders.push(ID);
      if (found.length < 50) break;
    }
  }
  return [...new Set(ids)].slice(0, MAX_LISTED).map((id) => ({
    id,
    url: `${page.url.origin}/Panopto/Pages/Viewer.aspx?id=${id}`,
  }));
}

export const panopto: RecordingService = {
  name: 'Panopto',
  ours: SITES.panopto,
  shown,
  read,
  list,
  courseFolder,
};
