// Talis Aspire reading lists. A list can be exported in three public formats
// that each miss something: JSON has the order and the sections, CSV the type
// and the teacher's note of every reading, RIS the authors and links.
import type { ToolPage } from './page';
import type { Reading, ReadingList, ReadingSection } from './reading-list';

/** Sections and loose notes each take a request; no real list has this many. */
const MAX_PARTS = 150;

const ORDER = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#_';
const NAME = 'http://rdfs.org/sioc/spec/name';
const DESCRIPTION = 'http://purl.org/vocab/resourcelist/schema#description';
const NOTE = 'http://rdfs.org/sioc/spec/note';

type Rdf = Record<string, Record<string, { value: string }[]>>;

/** `https://rl.talis.com/3/<library>/lists/<id>.html`, where Canvas's link ends up. */
export function talisList(url: URL): { library: string; id: string } | null {
  const now = /^\/3\/([\w-]+)\/lists\/([\w-]{30,})/.exec(url.pathname);
  if (url.hostname === 'rl.talis.com') return now && { library: now[1]!, id: now[2]! };
  const library = /^([\w-]+)\.rl\.talis\.com$/.exec(url.hostname)?.[1];
  const id = /^\/lists\/([\w-]{30,})/.exec(url.pathname)?.[1];
  return library && id ? { library, id } : null;
}

export async function readTalisList(page: ToolPage): Promise<ReadingList | null> {
  const list = talisList(page.url);
  if (!list) return null;
  // The exports are on the library's own address, which has a page for anyone.
  await page.go(`https://${list.library}.rl.talis.com/index.html`);
  const [csv, ris, root] = await Promise.all([
    page.get(`/lists/${list.id}.csv`),
    page.get(`/lists/${list.id}.ris`),
    page.get(`/lists/${list.id}.json`),
  ]);
  if (!root || !csv) return null;
  let parts = 0;
  const part = async (kind: string, id: string) =>
    parts++ < MAX_PARTS ? page.get(`/${kind}/${id}.json`) : null;
  return talisReadingList({ csv, ris: ris ?? '', root, part });
}

/** The thing a JSON export is about; it also describes what that belongs to. */
function subject(json: string | null, id: string) {
  if (!json) return undefined;
  try {
    const all = JSON.parse(json) as Rdf;
    return Object.entries(all).find(([uri]) => uri.endsWith(`/${id}`))?.[1];
  } catch {
    return undefined;
  }
}

export async function talisReadingList(input: {
  csv: string;
  ris: string;
  root: string;
  part: (kind: 'sections' | 'items', id: string) => Promise<string | null>;
}): Promise<ReadingList | null> {
  const readings = readingsById(input.csv, input.ris);

  async function section(about: Rdf[string]): Promise<ReadingSection> {
    const out: ReadingSection = {
      name: about[NAME]?.[0]?.value.trim() ?? '',
      readings: [],
      sections: [],
    };
    const inOrder = Object.entries(about)
      .filter(([key]) => key.startsWith(ORDER))
      .sort(([a], [b]) => Number(a.slice(ORDER.length)) - Number(b.slice(ORDER.length)))
      .flatMap(([, value]) => {
        const found = /\/(sections|items)\/([\w-]+)$/.exec(value[0]?.value ?? '');
        return found ? [{ kind: found[1] as 'sections' | 'items', id: found[2]! }] : [];
      });
    const parts = await Promise.all(
      inOrder.map(async ({ kind, id }) => {
        const reading = kind === 'items' ? readings.get(id.toLowerCase()) : undefined;
        if (reading) return { reading };
        // Not in the CSV: a section, or a paragraph between the readings.
        const inside = subject(await input.part(kind, id), id);
        if (!inside) return {};
        return kind === 'sections'
          ? { section: await section(inside) }
          : { note: inside[NOTE]?.[0]?.value };
      }),
    );
    out.readings = parts.flatMap((p) => p.reading ?? []);
    out.sections = parts.flatMap((p) => p.section ?? []);
    const notes = [about[DESCRIPTION]?.[0]?.value, ...parts.map((p) => p.note)];
    const noteHtml = notes.filter(Boolean).join('\n');
    return noteHtml ? { ...out, noteHtml } : out;
  }

  const root = Object.entries(JSON.parse(input.root) as Rdf).find(([uri]) =>
    uri.includes('/lists/'),
  )?.[1];
  if (!root) return null;
  return { ...(await section(root)), ...(input.ris.trim() ? { ris: input.ris } : {}) };
}

function readingsById(csv: string, ris: string): Map<string, Reading> {
  const [head = [], ...rows] = parseCsv(csv);
  const column = (row: string[], name: string) => row[head.indexOf(name)]?.trim() ?? '';
  const references = parseRis(ris);
  const byId = new Map<string, Reading>();
  for (const row of rows) {
    const id = /\/items\/([\w-]+)/.exec(column(row, 'Item Link'))?.[1];
    const title = column(row, 'Title');
    if (!id || !title) continue;
    const note = column(row, 'Note for Student');
    // The same book can be on a list twice, for different chapters.
    const same = references.filter((r) => r.get('TI')?.[0] === title);
    const ref = same.find((r) => (r.get('N1')?.[0] ?? '') === note) ?? same[0];
    const one = (tag: string) => ref?.get(tag)?.[0] ?? '';
    const pages = [one('SP'), one('EP')].filter(Boolean).join('–');
    const doi = [column(row, 'DOI'), one('DO')].find((d) => /^10\.\d+\/[\w.()/:;-]+$/.test(d));
    byId.set(id.toLowerCase(), {
      title,
      type: column(row, 'Type'),
      authors: ref?.get('AU') ?? [],
      details: [
        one('JF') || column(row, 'Part of'),
        one('PB'),
        one('PY').slice(0, 10),
        one('ET'),
        one('VL') && `volume ${one('VL')}`,
        pages && `p. ${pages}`,
      ].filter(Boolean),
      importance: column(row, 'Importance'),
      note,
      url: one('UR') || (doi ? `https://doi.org/${doi}` : ''),
    });
  }
  return byId;
}

/** Records of "XX  - value" lines; a value can go on over the next lines. */
export function parseRis(ris: string): Map<string, string[]>[] {
  const records: Map<string, string[]>[] = [];
  let record = new Map<string, string[]>();
  let last: string[] | undefined;
  for (const line of ris.split(/\r?\n/)) {
    const found = /^([A-Z][A-Z0-9]) {2}- ?(.*)$/.exec(line);
    if (!found) {
      if (last?.length && line.trim()) last[last.length - 1] += ` ${line.trim()}`;
      continue;
    }
    const [, tag, value] = found as unknown as [string, string, string];
    if (tag === 'ER') {
      records.push(record);
      record = new Map();
      last = undefined;
      continue;
    }
    last = record.get(tag) ?? [];
    // Some libraries' values are HTML, and some links were copied out of a PDF reader.
    last.push(
      value
        .trim()
        .replace(/&amp;/g, '&')
        .replace(/^chrome-extension:\/\/\w+\//, ''),
    );
    record.set(tag, last);
  }
  return records;
}

export function parseCsv(csv: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const end = () => {
    rows.at(-1)!.push(cell);
    cell = '';
  };
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (csv[i + 1] === '"') cell += csv[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') end();
    else if (c === '\n') {
      end();
      rows.push([]);
    } else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1)!.length) end();
  return rows.filter((r) => r.length);
}
