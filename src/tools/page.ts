// Reading lists and recordings live in other tools that open from Canvas. They
// only let their own page read them, so a download opens the tool in a quiet
// background tab, and our script on that page fetches what the export asks for.
import { SITES } from './sites';

/** Tools we can read. Our script answers on these pages and nowhere else outside Canvas. */
export const isToolPage = (at: { hostname: string; pathname: string; hash: string }) =>
  Object.values(SITES).some((ours) => ours(at));

export interface ToolRequest {
  /** On the tool's own site, as the page would ask it, or anywhere else as anyone could. */
  path: string;
  /** Sent along (JSON, or the fields of a form), for tools that take a question that way. */
  body?: string | URLSearchParams;
  headers?: Record<string, string>;
}

/** A tool's page, open in a background tab. */
export interface ToolPage {
  url: URL;
  /** Waits until the tab is on a page `found` knows, as some tools move on by themselves. */
  until<T>(found: (url: URL) => T | null): Promise<T | null>;
  /** Opens another address of the same tool in the tab. */
  go(url: string): Promise<void>;
  /** Fetches something as the page would; null when the answer is an error. */
  get(request: string | ToolRequest): Promise<string | null>;
  /** One header of an answer. */
  header(path: string, name: string): Promise<string | null>;
  /** The size of a file on the tool's site in bytes, 0 when it doesn't say. */
  size(url: string): Promise<number>;
  /**
   * Waits until the page has fetched an address that `pattern` matches, and gives
   * the last one: players ask for a recording by keys that only they can work out.
   */
  fetched(pattern: RegExp): Promise<string | null>;
}

/** Opens a tool from Canvas and reads it; null when it isn't one we know or doesn't open. */
export type VisitTool = <T>(
  url: string,
  read: (page: ToolPage) => Promise<T | null>,
) => Promise<T | null>;

/** The HTML a page of the tool is made from. */
export const pageHtml = async (page: ToolPage, url = page.url.href) =>
  (await page.get({ path: url, headers: { Accept: 'text/html' } })) ?? '';

/** JSON a tool answered, or null when it's something else, like a sign-in page. */
export function parseJson<T>(json: string | null): T | null {
  try {
    return json ? (JSON.parse(json) as T) : null;
  } catch {
    return null;
  }
}

/** The name of the connection a file comes over, in pieces, from a tool's page. */
export const FILE_PORT = 'tool-file';
/** First how the site answered, then the file in base64, as messages can't carry bytes. */
export type FilePart = { status: number; type: string } | { data: string; last: boolean };
