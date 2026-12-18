// YuJa. Its player plays one MP4 file, which anyone given its address may fetch.
import { parseJson } from './page';
import { captionCues, captionsOf, type RecordingService } from './recording';
import { SITES } from './sites';

interface Video {
  video?: { videoTitle?: string; captionFileLink?: string; videoLinkMp4?: string };
  contentToken?: string;
}

/** "13395384_English.srt" */
const LANGUAGES: Record<string, string> = {
  english: 'en',
  spanish: 'es',
  french: 'fr',
  german: 'de',
  dutch: 'nl',
  italian: 'it',
  portuguese: 'pt',
  chinese: 'zh',
  arabic: 'ar',
};

export const yuja: RecordingService = {
  name: 'YuJa',
  ours: SITES.yuja,
  shown(url) {
    const part = (name: string) => url.searchParams.get(name) ?? '';
    return /\/(Video|Watch)\b/.test(url.pathname) && part('v')
      ? { recording: [part('v'), part('node'), part('a')].join('/') }
      : null;
  },
  async read(page, id) {
    const [video = '', node = '', a = ''] = id.split('/');
    const answer = parseJson<Video>(
      await page.get({
        path: '/P/Data/VideoJSON',
        body: new URLSearchParams({
          video,
          node,
          a,
          getPlayerType: 'true',
          list: '-1',
          domain: page.url.hostname,
        }),
      }),
    );
    if (!answer?.video) return null;
    const file = answer.video.captionFileLink;
    const captions = file
      ? await page.get(`${file}?contentToken=${encodeURIComponent(answer.contentToken ?? '')}`)
      : null;
    const language = /_([a-z]+)[^_]*\.srt/i.exec(file ?? '')?.[1]?.toLowerCase() ?? '';
    const mp4 = answer.video.videoLinkMp4;
    const size = mp4 ? await page.size(mp4) : 0;
    return {
      title: answer.video.videoTitle?.trim() || 'Recording',
      captions: captionsOf([{ language: LANGUAGES[language] ?? '', cues: captionCues(captions) }]),
      ...(mp4 && size
        ? { video: { url: mp4, contentType: 'video/mp4', size, route: { via: 'anyone' } } }
        : {}),
    };
  },
};
