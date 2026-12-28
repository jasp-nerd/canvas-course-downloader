// A course's reading list, whatever library system it comes from.
export interface Reading {
  title: string;
  /** "Book", "Article", … as the library calls it. */
  type?: string;
  authors?: string[];
  /** Journal, publisher, year, edition and pages, in reading order. */
  details?: string[];
  /** "Essential", "Recommended", … */
  importance?: string;
  /** What the teacher wrote with it, e.g. "Chapter 3". */
  note?: string;
  /** The same as HTML from the tool: sanitize before use. */
  noteHtml?: string;
  url?: string;
}

/** One thing in a section, in the teacher's order. */
export type ReadingBlock =
  | { reading: Reading }
  /** Text between the readings, as HTML from the tool: sanitize before use. */
  | { noteHtml: string }
  | { section: ReadingSection };

export interface ReadingSection {
  name: string;
  contents: ReadingBlock[];
}

export interface ReadingList extends ReadingSection {
  /** The list as a file for reference managers (Zotero, Mendeley, EndNote). */
  ris?: string;
}

export const countReadings = (section: ReadingSection): number =>
  section.contents.reduce(
    (n, b) => n + ('reading' in b ? 1 : 'section' in b ? countReadings(b.section) : 0),
    0,
  );
