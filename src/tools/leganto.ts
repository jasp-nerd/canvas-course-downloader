// Ex Libris Leganto reading lists. The list's page gets everything as JSON from
// its own site, except the teacher's notes to students, which are asked apart.
import type { ToolPage } from './page';
import type { Reading, ReadingList, ReadingSection } from './reading-list';

interface Citation {
  id?: string;
  order?: number;
  type?: string;
  secondaryType?: string;
  /** Not shown to students. */
  hide?: boolean;
  dc?: Record<string, string | undefined>;
}
interface Section {
  id?: string;
  name?: string;
  description?: string;
  order?: number;
  /** 1 for a section inside the one before it. */
  indentation?: number;
  citations?: Citation[];
}
export interface LegantoList {
  object?: { name?: string; description?: string; sections?: Section[] };
}
export interface LegantoNotes {
  citations?: Record<string, { socialStatistics?: { publicNote?: string } } | undefined>;
}

const TYPES: Record<string, string> = {
  BK: 'Book',
  E_BK: 'Book',
  BK_C: 'Chapter',
  CR: 'Article',
  E_CR: 'Article',
  JR: 'Journal',
  VD: 'Video',
  AV: 'Audio or video',
  WS: 'Website',
  CONFERENCE: 'Conference paper',
  DISSERTATION: 'Dissertation',
};

/** `…/leganto/nui/lists/<id>`, where Canvas's link ends up, or a public list's address. */
export const legantoList = (url: URL): string | null =>
  /^\/leganto\/(?:nui|public\/[^/]+)\/lists\/(\d+)/.exec(url.pathname)?.[1] ?? null;

export async function readLegantoList(page: ToolPage): Promise<ReadingList | null> {
  const id = legantoList(page.url);
  const answer = id && (await page.get(`/leganto/rl/main/lists/${id}`));
  if (!answer) return null;
  const list = JSON.parse(answer) as LegantoList;
  const sections = list.object?.sections ?? [];
  const ask = {
    citations: sections.flatMap((s) => s.citations ?? []).flatMap((c) => c.id ?? []),
    sections: sections.flatMap((s) => s.id ?? []),
  };
  const notes = await page.get({
    path: `/leganto/rl/main/lists/${id}/additionalinfo`,
    body: JSON.stringify(ask),
  });
  return legantoReadingList(list, notes ? (JSON.parse(notes) as LegantoNotes) : {});
}

const inOrder = <T extends { order?: number }>(things: T[] | undefined) =>
  [...(things ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
/** Library records end their parts with punctuation: "Routledge,", "Politics /". */
const tidy = (value: string | undefined) => (value ?? '').trim().replace(/\s*[/:;,=]+$/, '');

export function legantoReadingList(list: LegantoList, notes: LegantoNotes): ReadingList | null {
  if (!list.object?.sections) return null;
  const root: ReadingList = {
    name: tidy(list.object.name),
    readings: [],
    sections: [],
    ...(list.object.description ? { noteHtml: list.object.description } : {}),
  };
  for (const s of inOrder(list.object.sections)) {
    const loose = [s.description];
    const section: ReadingSection = { name: tidy(s.name), readings: [], sections: [] };
    for (const c of inOrder(s.citations)) {
      const dc = c.dc ?? {};
      if (c.hide) continue;
      // Text a teacher put between the readings.
      if (c.secondaryType === 'NOTE') loose.push(dc.rlterms_note || dc.title);
      else section.readings.push(reading(c, notes.citations?.[c.id ?? '']));
    }
    const noteHtml = loose.filter(Boolean).join('\n');
    if (noteHtml) section.noteHtml = noteHtml;
    const parent = s.indentation ? root.sections.at(-1) : undefined;
    (parent ?? root).sections.push(section);
  }
  return root;
}

function reading(
  c: Citation,
  info: { socialStatistics?: { publicNote?: string } } | undefined,
): Reading {
  const dc = c.dc ?? {};
  const chapter = tidy(dc.rlterms_chapter_title);
  const title = tidy(dc.title);
  const pages = [dc.start_page, dc.end_page].filter(Boolean).join('–');
  const volume = dc.volume || dc.rlterms_volumePartNumber;
  const doi = dc.doi?.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
  const author = tidy((chapter && dc.rlterms_chapter_author) || dc.creator || dc.rlterms_editor);
  return {
    title: chapter || title || 'Untitled',
    type: TYPES[c.secondaryType ?? ''] ?? TYPES[c.type ?? ''] ?? '',
    authors: author ? [author] : [],
    details: [
      chapter && `in ${title}`,
      tidy(dc.rlterms_journalTitle),
      tidy(dc.publisher),
      tidy(dc.rlterms_year || dc.date),
      tidy(dc.rlterms_edition),
      volume && `volume ${volume}`,
      dc.rlterms_issue && `issue ${dc.rlterms_issue}`,
      pages && `p. ${pages}`,
    ].filter((d): d is string => Boolean(d)),
    noteHtml: info?.socialStatistics?.publicNote ?? '',
    url:
      [dc.source, dc.source1, dc.linkToPdf].find((u) => u?.startsWith('http')) ||
      (doi?.startsWith('10.') ? `https://doi.org/${doi}` : ''),
  };
}
