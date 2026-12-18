// State shared by the parts of one course export.
import { CanvasError, isFatal, type CanvasClient } from '../canvas/client';
import type { NewQuizReader } from '../canvas/new-quizzes';
import type {
  DocumentEntry,
  Entry,
  ExportCounts,
  ExportOptions,
  NotCaptured,
  RemoteEntry,
} from './types';

export interface Student {
  id: string;
  name?: string;
  sortable_name?: string;
  login_id?: string;
  sis_user_id?: string;
  email?: string;
}

/** A module as Canvas shows it, for overviews: items in order, each pointing at its Canvas URL. */
export interface ModuleOutline {
  name: string;
  items: {
    title: string;
    /** Canvas item type: Page, Assignment, File, Discussion, Quiz, ExternalUrl, SubHeader, ... */
    type: string;
    /** The Canvas URL of what the item shows; matches the local link targets. */
    url?: string;
    /** How far the teacher indented it. */
    indent?: number;
  }[];
}

export interface CourseExport {
  origin: string;
  courseId: string;
  courseName: string;
  isTeacher: boolean;
  /** Teachers get students' grades and work, except in study packs, which never contain them. */
  studentWork: boolean;
  /** Who teaches the course, as Canvas user ids. */
  teacherIds: Set<string>;
  options: ExportOptions;
  canvas: CanvasClient;
  /** Reads a student's own New Quizzes; missing in tests that don't need it. */
  newQuizzes?: NewQuizReader;
  entries: Entry[];
  notCaptured: NotCaptured[];
  /** Canvas file ids already queued, so a file linked in five places is saved once. */
  seenFileIds: Set<string>;
  inaccessibleFileIds: Set<string>;
  /** Extra Canvas URLs (e.g. module items) and the resource URL they stand for. */
  aliases: Map<string, string>;
  counts: ExportCounts;
  students: Student[];
  sectionByUserId: Map<string, string>;
  nameByUserId: Map<string, string>;
  /** Media already queued, by Canvas media id, and by every ref that resolved (or failed). */
  mediaById: Map<string, RemoteEntry>;
  /** Media whose captions have been asked for. */
  captionedMedia: Set<string>;
  mediaByRef: Map<string, RemoteEntry | null>;
  /** Modules in Canvas order, when modules were exported. */
  outline: ModuleOutline[];
  /** Assignment groups and their weights, when grades were exported. */
  gradingWeights: { name: string; weight: number }[];
  /** A student's own grades, as Canvas's Grades page shows them. */
  grades?: {
    /** Percentage so far, when the teacher shows it. */
    total?: number;
    rows: {
      name: string;
      url: string;
      score?: number;
      points?: number;
      /** What Canvas shows instead of points: "complete", "B+", "85%". */
      grade?: string;
      state: string;
    }[];
  };
  /** Canvas URL of the page the course opens on. */
  home?: string;
  /** Slugs of pages already read. */
  pagesRead: Set<string>;
  /** Tabs of the course menu that open another tool, and where that is. */
  menuTools: { name: string; url: string; address?: string }[];
  /** Tools in course text that Canvas opens without saying which one it is. */
  unnamedTools: { name: string; url: string; links: string[]; page: string; label: string }[];
  /** Reading lists that modules link to: the Canvas page, and the address that opens the list itself. */
  readingLists: { name: string; url: string; launch: string }[];
  /** Recordings in other tools that course text and modules show or link to. */
  recordings: {
    name: string;
    /** The address that opens it, signed in when Canvas has one for it. */
    launch: string;
    /** Where that goes, when the address doesn't say. */
    address?: string;
    /** Its addresses as course text spells them. */
    links: string[];
    /** The module item that is this recording. */
    item?: string;
    /** The Canvas page it's on. */
    page: string;
    label: string;
  }[];
}

export function newCourseExport(init: {
  origin: string;
  courseId: string;
  courseName: string;
  isTeacher: boolean;
  studentWork: boolean;
  options: ExportOptions;
  canvas: CanvasClient;
  newQuizzes?: NewQuizReader;
  teacherIds?: string[];
}): CourseExport {
  return {
    ...init,
    teacherIds: new Set(init.teacherIds),
    entries: [],
    notCaptured: [],
    seenFileIds: new Set(),
    inaccessibleFileIds: new Set(),
    aliases: new Map(),
    counts: {
      discussionReplies: 0,
      studentSubmissions: 0,
      gradebookStudents: 0,
      quizzes: 0,
      pages: 0,
    },
    students: [],
    sectionByUserId: new Map(),
    nameByUserId: new Map(),
    mediaById: new Map(),
    captionedMedia: new Set(),
    mediaByRef: new Map(),
    outline: [],
    gradingWeights: [],
    pagesRead: new Set(),
    menuTools: [],
    unnamedTools: [],
    readingLists: [],
    recordings: [],
  };
}

/** Where announcements, discussions and pages live: the course, or one of its groups. */
export interface Space {
  /** API path, "/courses/101" or "/groups/5". */
  api: string;
  /** Canvas URL of something in it. */
  url: (path: string) => string;
  /** Folder in the export, "" for the course. */
  folder: string;
}

export const courseSpace = (ctx: CourseExport): Space => ({
  api: `/courses/${ctx.courseId}`,
  url: (path) => courseUrl(ctx, path),
  folder: '',
});

/** `https://school.instructure.com/courses/101/<path>` */
export const courseUrl = (ctx: CourseExport, path: string) =>
  `${ctx.origin}/courses/${ctx.courseId}/${path}`;

export function addDocument(
  ctx: CourseExport,
  doc: {
    title: string;
    bodyHtml: string;
    stem: string;
    folder: string;
    canvasUrls?: string[];
    transcriptOf?: string[];
    dueAt?: string;
    points?: number;
    createdAt?: string;
    changedAt?: string;
  },
): void {
  const entry: DocumentEntry = {
    kind: 'document',
    title: doc.title,
    bodyHtml: doc.bodyHtml,
    folder: doc.folder,
    name: `${doc.stem}.${ctx.options.format === 'markdown' ? 'md' : 'html'}`,
    canvasUrls: doc.canvasUrls ?? [],
    ...(doc.transcriptOf ? { transcriptOf: doc.transcriptOf } : {}),
    ...(doc.dueAt ? { dueAt: doc.dueAt } : {}),
    ...(doc.points != null ? { points: doc.points } : {}),
    ...(doc.createdAt ? { createdAt: doc.createdAt } : {}),
    ...(doc.changedAt ? { changedAt: doc.changedAt } : {}),
  };
  ctx.entries.push(entry);
}

export function addText(ctx: CourseExport, folder: string, name: string, content: string): void {
  ctx.entries.push({ kind: 'text', folder, name, content });
}

export interface CanvasFile {
  id: string | number;
  url?: string;
  display_name?: string;
  filename?: string;
  size?: number;
  'content-type'?: string;
  updated_at?: string;
  modified_at?: string;
  locked_for_user?: boolean;
  folder_id?: string | number;
  /** The Canvas media object made from this file, when it's a video or audio. */
  media_entry_id?: string;
}

/** Queues a Canvas file once per file id. Returns false if it was already queued. */
export function addCanvasFile(
  ctx: CourseExport,
  file: CanvasFile,
  folder: string,
  name: string,
  extra: Partial<RemoteEntry> = {},
): boolean {
  const id = String(file.id);
  if (!file.url || ctx.seenFileIds.has(id)) return false;
  ctx.seenFileIds.add(id);
  const entry: RemoteEntry = {
    kind: 'remote',
    url: file.url,
    folder,
    name,
    size: file.size ?? 0,
    contentType: file['content-type'] ?? '',
    // modified_at moves only when the content changes; updated_at also on renames and publishing.
    modifiedAt: file.modified_at ?? file.updated_at ?? '',
    canvasUpdatedAt: file.updated_at ?? '',
    canvasId: id,
    ...extra,
  };
  ctx.entries.push(entry);
  // Pages play an uploaded video through the media object Canvas made from it:
  // embeds of that object then link to this file instead of a second copy.
  if (file.media_entry_id && !ctx.mediaById.has(file.media_entry_id)) {
    entry.mediaKeys ??= [];
    ctx.mediaById.set(file.media_entry_id, entry);
  }
  return true;
}

export function noteNotCaptured(ctx: CourseExport, item: NotCaptured): void {
  ctx.notCaptured.push({ ...item, text: item.text.trim() });
}

/** Other tools opened at once: quicker than one by one, without a row of tabs appearing. */
export const MAX_TABS = 3;

/** Does something for every item, `many` at a time. */
export async function inTurns<T>(items: T[], many: number, run: (item: T) => Promise<void>) {
  const left = [...items];
  const turn = async () => {
    for (let item = left.shift(); item !== undefined; item = left.shift()) await run(item);
  };
  await Promise.all(Array.from({ length: many }, turn));
}

/** The status we report for a failed request: the HTTP status, or "error". */
export const failureStatus = (error: unknown) =>
  error instanceof CanvasError && error.status ? String(error.status) : 'error';

/**
 * Runs one part of the export. If Canvas refuses it (a hidden tab, a 404), the
 * part is reported as not captured and the export goes on. A lost session or a
 * cancel stops the whole export.
 */
export async function attempt(
  ctx: CourseExport,
  source: string,
  url: string,
  run: () => Promise<void>,
): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (isFatal(error)) throw error;
    // Canvas answers 404 for a part the course has turned off (its Pages or
    // Quizzes tab, say). Nothing is missing then, so nothing is reported.
    if (error instanceof CanvasError && error.status === 404) return;
    noteNotCaptured(ctx, { source, text: source, url, status: failureStatus(error) });
  }
}
