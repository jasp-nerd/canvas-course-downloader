// The course model an export builds before anything is written: every file to
// fetch, every document to render, and everything that couldn't be captured.

import type { FileRoute } from '../canvas/client';

export const CONTENT_TYPES = [
  'files',
  'pages',
  'assignments',
  'submissions',
  'discussions',
  'announcements',
  'modules',
  'syllabus',
  'grades',
  'quizzes',
  'linkedFiles',
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export interface ExportOptions {
  contentTypes: Record<ContentType, boolean>;
  format: 'html' | 'markdown';
  excludeVideos: boolean;
  /** 0 means no limit. */
  maxFileSizeMB: number;
  /** In courses the user teaches: also save students' submissions, grades and names. */
  includeStudentWork: boolean;
  extensionVersion: string;
}

/** The Canvas page a file was found on, so people can go there when it can't be saved. */
export interface FoundIn {
  /** e.g. "Page: Week 3" or "Discussion reply: Questions, by Sam". */
  label: string;
  url: string;
}

interface EntryBase {
  /** Folder from the course root, "" or ending in "/", e.g. "Files/Lectures/". */
  folder: string;
  /** File name; documents get their extension when the export is finalized. */
  name: string;
}

/** A file body fetched from Canvas or its CDN. */
export interface RemoteEntry extends EntryBase {
  kind: 'remote';
  url: string;
  /** Bytes as reported by Canvas, 0 when unknown. */
  size: number;
  contentType: string;
  modifiedAt: string;
  /** Canvas's updated_at, which v2 recorded; only for comparing with v2's records. */
  canvasUpdatedAt?: string;
  /** Canvas's id, or a name for a video that isn't a file there. */
  canvasId?: string;
  /** Set when the file was linked from another course. */
  sourceCourseId?: string;
  /** Set for files linked or embedded in course text. */
  foundIn?: FoundIn;
  /** Every Canvas URL spelling of a media embed that should link to this file. */
  mediaKeys?: string[];
  /** For a recording from another tool: the Canvas pages and module items that show it. */
  shownOn?: string[];
  /** For a recording from another tool: how its file is fetched. */
  route?: FileRoute;
}

/** A page we generate from Canvas content (HTML or Markdown at the end). */
export interface DocumentEntry extends EntryBase {
  kind: 'document';
  title: string;
  bodyHtml: string;
  /** Canvas URLs that should link to this document in other documents. */
  canvasUrls: string[];
  /** For a transcript: the addresses of its video, which get a link to it in other documents. */
  transcriptOf?: string[];
  /** For assignments and quizzes: the due date and points, used by study packs. */
  dueAt?: string;
  points?: number;
  /** When Canvas made it and last changed it, for saying what's new in an update. */
  createdAt?: string;
  changedAt?: string;
}

/** Generated text such as CSVs, captions, the stylesheet and manifest.json. */
export interface TextEntry extends EntryBase {
  kind: 'text';
  content: string;
  /** For transcripts of recordings: the same words to read, about a minute each. */
  spoken?: { time: string; text: string }[];
  /** The extension wrote them down itself, so they can be wrong. */
  automatic?: boolean;
  /** For a recording in another tool: the Canvas pages and module items that show it. */
  shownOn?: string[];
}

export type Entry = RemoteEntry | DocumentEntry | TextEntry;

/** Something we found but couldn't save, reported in _inaccessible_links.csv. */
export interface NotCaptured {
  source: string;
  text: string;
  url: string;
  status: string;
  sourceCourseId?: string;
  /** The Canvas page that links to it. */
  page?: string;
}

export interface ExportCounts {
  discussionReplies: number;
  studentSubmissions: number;
  gradebookStudents: number;
  quizzes: number;
  pages: number;
}

/** A finished plan: every output path with where its bytes come from. */
export interface PlannedFile {
  /** Path from the course root, e.g. "Files/Lectures/Week 1.pdf". */
  path: string;
  /** In an update: new since the last export, or changed since. Left out for the rest. */
  news?: 'new' | 'updated';
  /** A document's title, for listing what's new: its file name may be a URL slug. */
  title?: string;
  source:
    | {
        kind: 'remote';
        url: string;
        size: number;
        contentType: string;
        canvasId?: string;
        modifiedAt: string;
        /** Saved before, but changed on Canvas since. */
        changed?: boolean;
        foundIn?: FoundIn;
        route?: FileRoute;
      }
    | {
        kind: 'text';
        content: string;
        /**
         * Written last, once every other file's outcome is known (the overview
         * page lists what failed). Overrides `content`.
         */
        render?: (failed: { path: string; reason: string }[]) => string;
      };
}

export interface ExportPlan {
  courseId: string;
  courseName: string;
  files: PlannedFile[];
  notCaptured: NotCaptured[];
  filteredOut: number;
  /** Files left out because they were saved before and haven't changed. */
  skippedUnchanged: number;
  /**
   * Whether the user teaches the course, and whether students' work (the roster,
   * their submissions, grades, quiz attempts and discussion replies) was saved.
   * A student's own work counts as included.
   */
  studentWork: { teacher: boolean; included: boolean };
}

/** What earlier exports of this course saved, for exporting only what's new. */
export interface PreviousExport {
  /** By Canvas file id. */
  files: Record<
    string,
    { size: number; modifiedAt: string; path?: string; folder?: true; earlier?: string[] }
  >;
  /** v2's records, by "<folder><name>": { m: modified, s: size }, or a bare timestamp. */
  legacy: Record<string, { m?: string; s?: number } | number>;
  /**
   * New files go into the folder with the earlier ones, so pages can link to those too.
   * Changed files go next to their old versions, with this date in their name.
   */
  inPlace?: { date: string };
  /** When it was last exported (ms); 0 or left out when unknown, as for v2. */
  savedAt?: number;
}
