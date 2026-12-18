// Kortext Keylinks reading lists, used inside Canvas by Maastricht among others.
import type { ToolPage } from './page';
import type { Reading, ReadingList, ReadingSection } from './reading-list';

interface Material {
  rank?: number;
  note?: string;
  web_link?: string;
  fulltext_link?: string;
  lms_link?: string;
  tags_local?: { text?: string }[];
  metadata?: {
    type?: string;
    title?: string;
    author?: { literal?: string; family?: string; given?: string }[];
    issued?: { raw?: string; literal?: string };
    'container-title'?: string;
    publisher?: string;
    edition?: string;
    volume?: string;
    issue?: string;
    page?: string;
    URL?: string[];
  };
}
interface Section {
  title?: string;
  rank?: number;
  public_note?: string;
  materials?: Material[];
  subsections?: Section[];
}
export interface KeylinksList extends Section {
  name?: string;
  sections?: Section[];
}

/**
 * `https://<library>/new-ui/hierarchy/list/<id>`, or `/#/list/<id>` before the new
 * design; libraries use addresses of their own.
 */
export const keylinksList = (url: URL): string | null =>
  (/^\/new-ui\/(?:[\w-]+\/)*list\/(\d+)/.exec(url.pathname) ??
    /^#\/list\/(\d+)/.exec(url.hash))?.[1] ?? null;

export async function readKeylinksList(page: ToolPage): Promise<ReadingList | null> {
  const id = keylinksList(page.url);
  const answer =
    id &&
    (await page.get(
      `/api2/lists/${id}?relations=sections.materials.(tags_global,tags_local)&expand=sections,materials,tags_global,tags_local&add_fields=summary,public_note,material_count`,
    ));
  return answer ? keylinksReadingList(JSON.parse(answer) as KeylinksList) : null;
}

const byRank = <T extends { rank?: number }>(things: T[] | undefined) =>
  [...(things ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));

export function keylinksReadingList(list: KeylinksList): ReadingList | null {
  if (!list.sections) return null;
  const section = (s: Section): ReadingSection => ({
    name: s.title?.trim() ?? '',
    contents: [
      ...(s.public_note ? [{ noteHtml: s.public_note }] : []),
      ...byRank(s.materials).map((m) => ({ reading: reading(m) })),
      ...byRank(s.subsections).map((inside) => ({ section: section(inside) })),
    ],
  });
  return {
    ...section({
      title: list.name ?? '',
      subsections: list.sections,
      // The list also has a private note, for staff only: that stays there.
      ...(list.public_note ? { public_note: list.public_note } : {}),
    }),
  };
}

function reading(m: Material): Reading {
  const meta = m.metadata ?? {};
  const type = (meta.type ?? '').replace(/-.*/, '').replace(/^webpage$/, 'website');
  const container = meta['container-title']?.replace(/[,.]$/, '');
  return {
    title: meta.title?.trim() || 'Untitled',
    type: type && type[0]!.toUpperCase() + type.slice(1),
    authors: (meta.author ?? []).flatMap(
      (a) => a.literal || [a.family, a.given].filter(Boolean).join(', ') || [],
    ),
    details: [
      container !== meta.title?.replace(/[,.]$/, '') && container,
      meta.publisher,
      meta.issued?.raw?.slice(0, 4),
      meta.edition,
      meta.volume && `volume ${meta.volume}`,
      meta.issue && `issue ${meta.issue}`,
      meta.page && `p. ${meta.page}`,
    ].filter((d): d is string => Boolean(d)),
    importance: (m.tags_local ?? []).flatMap((t) => t.text ?? []).join(', '),
    note: m.note ?? '',
    url: m.fulltext_link || m.web_link || meta.URL?.[0] || m.lms_link || '',
  };
}
