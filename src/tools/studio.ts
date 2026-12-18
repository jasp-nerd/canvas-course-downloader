// Canvas Studio. Its player shows a recording from one answer, with a download
// address per quality and the captions.
import { parseJson } from './page';
import { captionCues, captionsOf, type RecordingService } from './recording';
import { SITES } from './sites';

const GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

interface Embed {
  media?: {
    title?: string;
    captions?: { url?: string; srclang?: string; status?: string; kind?: string }[];
    sources?: {
      mime_type?: string;
      url?: string;
      download_url?: string;
      metadata?: { size?: number };
    }[];
  };
}

export const studio: RecordingService = {
  name: 'Canvas Studio',
  ours: SITES.studio,
  shown(url) {
    const id = GUID.exec(
      url.searchParams.get('custom_arc_media_id') ??
        /\/embed\/([^/]+)/.exec(url.pathname)?.[1] ??
        '',
    )?.[0];
    return id ? { recording: id.toLowerCase() } : null;
  },
  async read(page, id) {
    const media = parseJson<Embed>(await page.get(`/api/media_management/embed/${id}`))?.media;
    if (!media) return null;
    const captions = await Promise.all(
      (media.captions ?? [])
        .filter((c) => c.url && c.status === 'published')
        .map(async (c) => ({
          language: c.srclang ?? '',
          cues: captionCues(await page.get(c.url!)),
        })),
    );
    // Best first. A YouTube video that Studio only shows has no file. Without a
    // download address, the file its player plays, when that is one.
    const file =
      media.sources?.find((s) => s.download_url) ??
      media.sources
        ?.filter((s) => s.mime_type === 'video/mp4' && s.url)
        .map((s) => ({ ...s, download_url: s.url }))[0];
    return {
      title: media.title?.trim() || 'Recording',
      captions: captionsOf(captions),
      ...(file
        ? {
            video: {
              url: file.download_url!,
              contentType: 'video/mp4',
              // For a stream this is the size of its index, not of the video.
              size: file.mime_type === 'video/mp4' ? (file.metadata?.size ?? 0) : 0,
              route: { via: 'anyone' },
            },
          }
        : {}),
    };
  },
};
