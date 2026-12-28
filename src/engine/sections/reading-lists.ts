// Reading lists from the library, which open from Canvas in another system.
// Each becomes a page in "Reading lists/", with a file for Zotero and the like.
import { isFatal } from '../../canvas/client';
import { sanitizeFilename } from '../../export/filenames';
import {
  countReadings,
  type Reading,
  type ReadingList,
  type ReadingSection,
} from '../../tools/reading-list';
import { isReadingListTool, readReadingList } from '../../tools/read-list';
import type { VisitTool } from '../../tools/page';
import { addDocument, addText, inTurns, MAX_VISITORS, type CourseExport } from '../context';
import { cleanCanvasHtml } from '../../export/html';
import { escapeHtml } from '../render';

/** What reading lists are called in course menus, for libraries with an address of their own. */
const NAMED_LIKE_ONE =
  /\b(reading|resource|book|library|course) ?lists?\b|\breadings\b|leganto|talis|keylinks|leeslijst|literatuurlijst|leseliste|literaturliste|litteraturlista|læseliste|leseliste|lista de lecturas|lecturas|liste de lecture|bibliografi/i;
export const isReadingListName = (name: string) => NAMED_LIKE_ONE.test(name);
/** More than this in one course is a course that links single readings, not lists. */
const MAX_LISTS = 8;

export async function exportReadingLists(ctx: CourseExport, visit: VisitTool): Promise<void> {
  const tools = new Map(ctx.readingLists.map((l) => [l.launch, l]));
  for (const t of ctx.menuTools)
    if (isReadingListName(t.name) || isReadingListTool(t.address))
      tools.set(`${t.url}?display=borderless`, { ...t, launch: `${t.url}?display=borderless` });

  const toOpen = [...tools.values()].slice(0, MAX_LISTS);
  const lists = new Map<string, ReadingList>();
  await inTurns(toOpen, MAX_VISITORS, async ({ launch }) => {
    try {
      const list = await visit(launch, readReadingList);
      if (list) lists.set(launch, list);
    } catch (error) {
      if (isFatal(error)) throw error;
      // The overview still names the tool and links to it.
    }
  });

  const saved = new Map<string, string[]>();
  for (const tool of toOpen) {
    const list = lists.get(tool.launch);
    if (!list || !countReadings(list)) continue;
    const bodyHtml = sectionHtml(list, 2);
    // The same list can be in the menu and in a module.
    const twin = saved.get(bodyHtml);
    if (twin) {
      twin.push(tool.url);
      continue;
    }
    const canvasUrls = [tool.url];
    saved.set(bodyHtml, canvasUrls);
    const title = list.name || tool.name;
    const stem = sanitizeFilename(title, 'file');
    addDocument(ctx, { folder: 'Reading lists/', stem, title, bodyHtml, canvasUrls });
    if (list.ris) addText(ctx, 'Reading lists/', `${stem}.ris`, list.ris);
  }
}

const link = (url: string | undefined, text: string) =>
  url && /^https?:\/\//i.test(url)
    ? `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`
    : escapeHtml(text);

function readingHtml(r: Reading): string {
  const about = [r.authors?.join('; '), ...(r.details ?? []), r.type].filter(Boolean).join(', ');
  return [
    `<li><strong>${link(r.url, r.title)}</strong>`,
    about && `<br>${escapeHtml(about)}`,
    r.importance && `<br>${escapeHtml(r.importance)}`,
    r.note && `<br><em>${escapeHtml(r.note)}</em>`,
    r.noteHtml && `<div>${cleanCanvasHtml(r.noteHtml)}</div>`,
    '</li>',
  ]
    .filter(Boolean)
    .join('');
}

/** A section in the teacher's order, with readings that follow each other in one list. */
function sectionHtml(section: ReadingSection, level: number): string {
  const tag = `h${Math.min(level, 6)}`;
  const out: string[] = [];
  let readings: string[] = [];
  const endList = () => {
    if (readings.length) out.push(`<ul>${readings.join('\n')}</ul>`);
    readings = [];
  };
  for (const block of section.contents) {
    if ('reading' in block) {
      readings.push(readingHtml(block.reading));
      continue;
    }
    endList();
    out.push(
      'noteHtml' in block
        ? cleanCanvasHtml(block.noteHtml)
        : `<${tag}>${escapeHtml(block.section.name)}</${tag}>\n${sectionHtml(block.section, level + 1)}`,
    );
  }
  endList();
  return out.join('\n');
}
