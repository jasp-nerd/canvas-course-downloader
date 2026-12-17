// Kaltura and its MediaSpace. A video comes in several sizes ("flavors"), each a
// file that anyone given its address may fetch; we take the largest that isn't the
// upload itself, which can be in any format.
import { pageHtml, parseJson, type ToolPage } from './page';
import { captionCues, captionsOf, type RecordingService } from './recording';
import { SITES } from './sites';

const API = 'https://cdnapisec.kaltura.com/api_v3/service';
const ENTRY = /(?:entry_?id[=/]|\/media\/(?:[^?#]*\/)?)([01]_[a-z0-9]{8})\b/i;

interface Captions {
  objects?: { id: string; languageCode?: string; isDefault?: boolean }[];
}

interface Flavors {
  /** `size` in KB; status 2 is ready. */
  objects?: {
    id: string;
    status?: number;
    fileExt?: string;
    size?: number;
    width?: number;
    isOriginal?: boolean;
  }[];
}

async function videoOf(page: ToolPage, ks: string, entryId: string) {
  const list = await call<Flavors>(page, 'flavorAsset/action/list', {
    ks,
    'filter:entryIdEqual': entryId,
  });
  const ready = (list?.objects ?? []).filter(
    (f) => f.status === 2 && f.fileExt === 'mp4' && f.size,
  );
  const best =
    ready.filter((f) => !f.isOriginal).sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0] ??
    ready[0];
  if (!best) return undefined;
  const url = await call<string>(page, 'flavorAsset/action/getUrl', { ks, id: best.id });
  if (typeof url !== 'string' || !URL.canParse(url)) return undefined;
  return { url, contentType: 'video/mp4', size: best.size! * 1024, route: { via: 'anyone' } };
}

/** Kaltura counts people by school ("partner"), which its pages mention in many ways. */
const partnerIn = (text: string) =>
  /(?:\/p\/|\/\/|partner_?id["']?[=/:]\s*["']?)(\d{5,})\b/i.exec(text)?.[1];

async function call<T>(page: ToolPage, action: string, fields: Record<string, string>) {
  return parseJson<T>(
    await page.get({
      path: `${API}/${action}`,
      body: new URLSearchParams({ format: '1', ...fields }),
    }),
  );
}

export const kaltura: RecordingService = {
  name: 'Kaltura',
  ours: SITES.kaltura,
  shown(url) {
    const recording = ENTRY.exec(url.href)?.[1];
    if (recording) return { recording };
    return /^\/(channel|category|playlist)\//.test(url.pathname) ? { folder: url.href } : null;
  },
  async read(page, id) {
    const html = await pageHtml(page);
    const partner = partnerIn(page.url.href) ?? partnerIn(html);
    // What the page itself may see, or else what anyone may.
    const keys = [...html.matchAll(/"ks":"([^"]{20,})"/g)].map((m) => m[1]!);
    if (partner) {
      const anyone = await call<{ ks?: string }>(page, 'session/action/startWidgetSession', {
        widgetId: `_${partner}`,
      });
      if (anyone?.ks) keys.push(anyone.ks);
    }
    for (const ks of new Set(keys)) {
      const entry = await call<{ id?: string; name?: string }>(page, 'baseEntry/action/get', {
        ks,
        entryId: id,
      });
      if (!entry?.id) continue;
      const list = await call<Captions>(page, 'caption_captionasset/action/list', {
        ks,
        'filter:entryIdEqual': id,
      });
      const files = [...(list?.objects ?? [])].sort(
        (a, b) => Number(b.isDefault ?? false) - Number(a.isDefault ?? false),
      );
      const captions = [];
      for (const { id: file, languageCode } of files) {
        const text = await page.get({
          path: `${API}/caption_captionasset/action/serve`,
          body: new URLSearchParams({ captionAssetId: file, ks }),
        });
        captions.push({ language: languageCode ?? '', cues: captionCues(text) });
      }
      const video = await videoOf(page, ks, id);
      return {
        title: entry.name?.trim() || 'Recording',
        captions: captionsOf(captions),
        ...(video ? { video } : {}),
      };
    }
    return null;
  },
  async list(page, folder) {
    // Only what it links to: its logo is an entry too.
    const links = (await pageHtml(page, folder)).matchAll(/href="([^"]*)"/g);
    const ids = [...links].flatMap((m) => ENTRY.exec(m[1]!)?.[1] ?? []);
    return [...new Set(ids)].map((id) => ({
      id,
      url: `${page.url.origin}/media/t/${id}`,
    }));
  },
};
