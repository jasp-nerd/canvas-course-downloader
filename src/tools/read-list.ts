// Reads the reading list a tool's page shows, for the library systems we know.
import { keylinksList, readKeylinksList } from './keylinks';
import { legantoList, readLegantoList } from './leganto';
import type { ToolPage } from './page';
import type { ReadingList } from './reading-list';
import { readTalisList, talisList } from './talis';

const readerFor = (url: URL) => {
  if (talisList(url)) return readTalisList;
  if (legantoList(url)) return readLegantoList;
  if (keylinksList(url)) return readKeylinksList;
  return null;
};

/** Whether an address is a reading list itself, as teachers paste them. */
export function isReadingListUrl(url: string | undefined): boolean {
  return Boolean(url?.startsWith('https://') && URL.canParse(url) && readerFor(new URL(url)));
}

/** Whether a tool link in a module goes to a reading list system. */
export const isReadingListTool = (url: string | undefined) =>
  /^https:\/\/[^/]*(\.talis\.com|\.keylinks\.org|\.exlibrisgroup\.com\/(leganto|lti))/.test(
    url ?? '',
  );

export async function readReadingList(page: ToolPage): Promise<ReadingList | null> {
  const read = await page.until(readerFor);
  return read && read(page);
}
