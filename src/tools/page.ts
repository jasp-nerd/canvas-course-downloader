// Reading lists and recordings live in other tools that open from Canvas. A
// download goes there the way Canvas would send you, and asks the tool for what
// its own page shows. Nothing opens on screen.

export interface ToolRequest {
  /** On the tool's own site, or a full address anywhere else. */
  path: string;
  /** Sent along (JSON, or the fields of a form), for tools that take a question that way. */
  body?: string | URLSearchParams;
  headers?: Record<string, string>;
}

/** A tool, with the user signed in, at the page Canvas sends them to. */
export interface ToolPage {
  url: URL;
  /** Goes to another address of the same tool. */
  go(url: string): Promise<void>;
  /** What the tool answers; null when the answer is an error. */
  get(request: string | ToolRequest): Promise<string | null>;
  /** One header of an answer. */
  header(path: string, name: string): Promise<string | null>;
  /** The size of a file on the tool's site in bytes, 0 when it doesn't say. */
  size(url: string): Promise<number>;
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
