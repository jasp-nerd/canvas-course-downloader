// Course content every role can see: files, pages, assignments, modules and the
// syllabus. Announcements and discussions are in discussions.ts.
import { CanvasError } from '../../canvas/client';
import { formatDate } from '../../export/format';
import { cleanCanvasHtml } from '../../export/html';
import { toolName } from '../../export/tools';
import {
  addCanvasFile,
  addDocument,
  courseUrl,
  failureStatus,
  noteNotCaptured,
  type CanvasFile,
  type CourseExport,
  type ModuleOutline,
} from '../context';
import { extractLinkedFiles } from '../linked';
import type { FoundIn } from '../types';
import { isReadingListTool, isReadingListUrl } from '../../tools/read-list';
import { recordingAt } from '../../tools/read-recording';
import { isNewQuiz, newQuizUrl, type NewQuizOutcome } from './new-quizzes';
import { escapeHtml, renderRubricDefinition, type RubricCriterion } from '../render';

export interface Assignment {
  id: string | number;
  name: string;
  description?: string;
  due_at?: string;
  points_possible?: number;
  submission_types?: string[];
  allowed_extensions?: string[] | null;
  /** -1 for no limit. */
  allowed_attempts?: number;
  grading_type?: string;
  unlock_at?: string | null;
  lock_at?: string | null;
  group_category_id?: string | number | null;
  peer_reviews?: boolean;
  omit_from_final_grade?: boolean;
  rubric?: RubricCriterion[];
  created_at?: string;
  updated_at?: string;
  is_quiz_lti_assignment?: boolean;
  external_tool_tag_attributes?: { url?: string };
}

/** Saves the files linked in `html`; `path` is the course page the text is on. */
const linked = async (ctx: CourseExport, html: string | undefined, label: string, path: string) => {
  if (ctx.options.contentTypes.linkedFiles && html)
    await extractLinkedFiles(ctx, html, { label, url: courseUrl(ctx, path) });
};

/** Returns how many files the Files list had, saved or not. */
export async function exportFiles(ctx: CourseExport): Promise<number> {
  const folders = await ctx.canvas.list<{ id: string | number; full_name?: string; name?: string }>(
    `/courses/${ctx.courseId}/folders`,
  );
  const pathById = new Map(folders.map((f) => [String(f.id), f.full_name || f.name || '']));
  const files = await ctx.canvas.list<CanvasFile>(`/courses/${ctx.courseId}/files`);
  for (const file of files) {
    let folder = pathById.get(String(file.folder_id)) ?? '';
    if (folder.startsWith('course files')) folder = folder.slice('course files'.length);
    folder = folder.replace(/^\//, '');
    if (folder && !folder.endsWith('/')) folder += '/';
    // Locked files are listed without a url; report them instead of saving a Canvas page.
    if (!file.url) {
      ctx.inaccessibleFileIds.add(String(file.id));
      noteNotCaptured(ctx, {
        source: 'Files',
        text: file.display_name ?? '',
        url: courseUrl(ctx, `files/${file.id}`),
        status: file.locked_for_user ? 'locked' : 'no-url',
      });
      continue;
    }
    addCanvasFile(ctx, file, `Files/${folder}`, file.display_name ?? `file_${file.id}`);
  }
  return files.length;
}

/** Slugs from the Pages list. Module-only pages are added while exporting modules. */
export async function listPageSlugs(ctx: CourseExport, slugs: Set<string>): Promise<void> {
  const pages = await ctx.canvas.list<{ url?: string }>(`/courses/${ctx.courseId}/pages`);
  for (const p of pages) if (p.url) slugs.add(p.url);
}

/** Canvas's own address that opens a tool at some place in it, signed in. */
const toolLaunch = (ctx: CourseExport, address: string) =>
  `${courseUrl(ctx, 'external_tools/retrieve')}?display=borderless&url=${encodeURIComponent(address)}`;

const HAND_IN: Record<string, string> = {
  online_text_entry: 'text typed in Canvas',
  online_url: 'a link',
  online_upload: 'a file',
  media_recording: 'a recording',
  student_annotation: 'notes on a file',
  discussion_topic: 'posts in a discussion',
  online_quiz: 'a quiz',
  on_paper: 'on paper',
};

/** What Canvas shows above an assignment besides its due date: points, what to hand in, when it's open. */
function assignmentFacts(a: Assignment): string {
  // Canvas always says how many attempts there are, so without that there's nothing to tell.
  if (a.allowed_attempts === undefined) return '';
  const types = (a.submission_types ?? []).flatMap((t) => HAND_IN[t] ?? []);
  const facts: [string, string][] = [];
  if (a.points_possible && a.grading_type !== 'not_graded')
    facts.push(['Points', String(a.points_possible)]);
  if (types.length) {
    const extensions = a.allowed_extensions?.length
      ? ` (file types: ${a.allowed_extensions.join(', ')})`
      : '';
    facts.push(['Hand in', types.join(' or ') + extensions]);
  }
  if (a.allowed_attempts > 0) facts.push(['Attempts allowed', String(a.allowed_attempts)]);
  const open = [
    a.unlock_at && `from ${formatDate(a.unlock_at)}`,
    a.lock_at && `until ${formatDate(a.lock_at)}`,
  ].filter(Boolean);
  if (open.length) facts.push(['Available', open.join(' ')]);
  const notes = [
    a.group_category_id && 'This is a group assignment.',
    a.peer_reviews && 'Students review each other’s work.',
    a.omit_from_final_grade && 'It doesn’t count towards the final grade.',
  ].filter(Boolean);
  return [
    facts.length &&
      `<p>${facts.map(([name, value]) => `<strong>${name}:</strong> ${escapeHtml(value)}`).join('<br>')}</p>`,
    notes.length && `<p>${notes.join(' ')}</p>`,
  ]
    .filter(Boolean)
    .join('');
}

export async function exportAssignmentDocs(
  ctx: CourseExport,
  assignments: Assignment[],
  quizzes: Map<string, NewQuizOutcome>,
): Promise<void> {
  for (const a of assignments) {
    let body = '';
    if (a.due_at) body += `<p><strong>Due:</strong> ${formatDate(a.due_at)}</p>`;
    body += assignmentFacts(a);
    if (a.description) {
      body += `<div>${cleanCanvasHtml(a.description)}</div>`;
      await linked(ctx, a.description, `Assignment: ${a.name}`, `assignments/${a.id}`);
    }
    if (isNewQuiz(a)) {
      const outcome = quizzes.get(String(a.id));
      if (outcome === 'saved')
        body += `<p><a href="${newQuizUrl(ctx, a)}">${ctx.isTeacher ? 'Questions and answer key' : 'Your answers and score'}</a></p>`;
      else if (outcome === 'missed')
        body += `<p><em>The questions and answers of this quiz couldn't be saved. While the course is running you can <a href="${courseUrl(ctx, `assignments/${a.id}`)}">open it in Canvas</a> and print your results.</em></p>`;
    } else if (a.submission_types?.includes('external_tool')) {
      const url = courseUrl(ctx, `assignments/${a.id}`);
      const tool = toolName(a.external_tool_tag_attributes?.url) || 'another tool';
      body += `<p><em>This assignment is done in ${escapeHtml(tool)}, so your work there isn't part of this copy: <a href="${url}">open it in Canvas</a>.</em></p>`;
      noteNotCaptured(ctx, { source: 'Assignments', text: a.name, url, status: 'other-tool' });
    }
    body += renderRubricDefinition(a.rubric);
    addDocument(ctx, {
      title: a.name,
      bodyHtml: body,
      stem: a.name,
      folder: 'Assignments/',
      canvasUrls: [courseUrl(ctx, `assignments/${a.id}`)],
      ...(a.due_at ? { dueAt: a.due_at } : {}),
      ...(a.points_possible != null ? { points: a.points_possible } : {}),
      ...(a.created_at ? { createdAt: a.created_at } : {}),
      ...(a.updated_at ? { changedAt: a.updated_at } : {}),
    });
  }
}

interface ModuleItem {
  id?: string | number;
  title: string;
  type: string;
  html_url?: string;
  url?: string;
  page_url?: string;
  content_id?: string | number;
  external_url?: string;
  indent?: number;
}

/** Modules.html, module-only File items, and the slugs of pages that only appear in modules. */
export async function exportModules(ctx: CourseExport, pageSlugs: Set<string>): Promise<number> {
  const modules = await ctx.canvas.list<{ id: string | number; name: string }>(
    `/courses/${ctx.courseId}/modules`,
  );
  const resourcePath: Record<string, string> = {
    Assignment: 'assignments',
    Discussion: 'discussion_topics',
    File: 'files',
    Quiz: 'quizzes',
  };
  let body = '';
  for (const mod of modules) {
    body += `<h2>${mod.name}</h2><ul>`;
    const items = await ctx.canvas.list<ModuleItem>(
      `/courses/${ctx.courseId}/modules/${mod.id}/items`,
    );
    const outlineItems: ModuleOutline['items'] = [];
    ctx.outline.push({ name: mod.name, items: outlineItems });
    for (const item of items) {
      // Canvas's own link to a website passes through Canvas, and dies with your access to it.
      const href = (item.type === 'ExternalUrl' && item.external_url) || item.html_url;
      body += `<li>${href ? `<a href="${escapeHtml(href)}">${item.title}</a>` : item.title} (${item.type})</li>`;
      const target =
        item.type === 'Page' && item.page_url
          ? courseUrl(ctx, `pages/${item.page_url}`)
          : item.type === 'ExternalUrl'
            ? item.external_url
            : item.content_id && resourcePath[item.type]
              ? courseUrl(ctx, `${resourcePath[item.type]}/${item.content_id}`)
              : item.type === 'ExternalTool'
                ? item.html_url
                : undefined;
      outlineItems.push({
        title: item.title,
        type: item.type,
        ...(target ? { url: target } : {}),
        ...(item.indent ? { indent: item.indent } : {}),
      });

      const address = item.external_url ?? '';
      if (item.type === 'ExternalUrl' && isReadingListUrl(address))
        ctx.readingLists.push({ name: item.title, url: address, launch: address });
      if (item.type === 'ExternalTool' && item.html_url && isReadingListTool(address)) {
        ctx.readingLists.push({
          name: item.title,
          url: item.html_url,
          launch: toolLaunch(ctx, address),
        });
      }

      if (/^External(Url|Tool)$/.test(item.type) && target && recordingAt(address)) {
        ctx.recordings.push({
          name: item.title,
          launch: item.type === 'ExternalUrl' ? address : toolLaunch(ctx, address),
          links: [],
          item: target,
          page: courseUrl(ctx, 'modules'),
          label: `Module: ${mod.name}`,
        });
      }

      // A link to the module item should open what the item shows.
      if (item.id) {
        const itemUrl = courseUrl(ctx, `modules/items/${item.id}`);
        if (item.type === 'Page' && item.page_url)
          ctx.aliases.set(itemUrl, courseUrl(ctx, `pages/${item.page_url}`));
        else if (item.content_id && resourcePath[item.type]) {
          ctx.aliases.set(itemUrl, courseUrl(ctx, `${resourcePath[item.type]}/${item.content_id}`));
        }
      }

      if (item.type === 'Page') {
        // Some instances leave page_url out of module items; the slug is in the URLs too.
        const slug =
          item.page_url ||
          [item.url, item.html_url]
            .map((u) => /\/pages\/([^/?#]+)/.exec(u ?? '')?.[1])
            .map((s) => (s ? decodeURIComponent(s) : undefined))
            .find(Boolean);
        if (slug) pageSlugs.add(slug);
      }

      if (item.type === 'File' && item.url) {
        try {
          const data = await ctx.canvas.get<CanvasFile>(item.url);
          if (!data.url) {
            ctx.inaccessibleFileIds.add(String(data.id));
            noteNotCaptured(ctx, {
              source: `Module: ${mod.name}`,
              text: item.title,
              url: item.html_url ?? item.url,
              status: data.locked_for_user ? 'locked' : 'no-url',
            });
            continue;
          }
          addCanvasFile(ctx, data, `Modules/${mod.name}/`, data.display_name || item.title);
        } catch (error) {
          if (
            error instanceof CanvasError &&
            (error.kind === 'session' || error.kind === 'aborted')
          )
            throw error;
        }
      }
    }
    body += '</ul>';
  }
  addDocument(ctx, {
    title: 'Modules',
    bodyHtml: body,
    stem: 'Modules',
    folder: '',
    canvasUrls: [
      courseUrl(ctx, 'modules'),
      ...modules.map((m) => courseUrl(ctx, `modules/${m.id}`)),
    ],
  });
  return modules.length;
}

/**
 * Page bodies for every slug, from the Pages list and from modules. Bodies are
 * fetched even with Pages off, because the slides linked inside module pages
 * are what make an export useful; the page documents need Pages on.
 */
export async function exportPages(
  ctx: CourseExport,
  slugs: Iterable<string>,
  /** Where each page was linked, for pages found through a link. */
  foundIn?: Map<string, FoundIn>,
): Promise<void> {
  for (const slug of slugs) {
    if (ctx.pagesRead.has(slug)) continue;
    ctx.pagesRead.add(slug);
    let page: {
      url: string;
      title: string;
      body?: string;
      created_at?: string;
      updated_at?: string;
    };
    try {
      page = await ctx.canvas.get(`/courses/${ctx.courseId}/pages/${encodeURIComponent(slug)}`);
    } catch (error) {
      if (error instanceof CanvasError && (error.kind === 'session' || error.kind === 'aborted'))
        throw error;
      const from = foundIn?.get(slug);
      const status = failureStatus(error);
      // A 404 for a listed page comes with the Pages tab turned off; for a link it's a lost page.
      if (!from && status === '404') continue;
      noteNotCaptured(ctx, {
        source: from?.label ?? 'Pages',
        ...(from ? { page: from.url } : {}),
        text: slug.replace(/-/g, ' '),
        url: courseUrl(ctx, `pages/${slug}`),
        status,
      });
      continue;
    }
    // A renamed page still answers to its old address, which other pages may link to.
    if (page.url !== slug) {
      ctx.aliases.set(courseUrl(ctx, `pages/${slug}`), courseUrl(ctx, `pages/${page.url}`));
      if (ctx.pagesRead.has(page.url)) continue;
      ctx.pagesRead.add(page.url);
    }
    if (ctx.options.contentTypes.pages) {
      addDocument(ctx, {
        title: page.title,
        bodyHtml: cleanCanvasHtml(page.body ?? ''),
        stem: page.url,
        folder: 'Pages/',
        canvasUrls: [courseUrl(ctx, `pages/${page.url}`)],
        ...(page.created_at ? { createdAt: page.created_at } : {}),
        ...(page.updated_at ? { changedAt: page.updated_at } : {}),
      });
      ctx.counts.pages++;
    }
    await linked(ctx, page.body, `Page: ${page.title}`, `pages/${page.url}`);
  }
}

/**
 * The page students land on. A teacher can hide the Pages tab, which also hides
 * the list of pages from Canvas's API, and still have this one as the home page.
 */
export async function frontPageSlug(ctx: CourseExport): Promise<string | undefined> {
  try {
    return (await ctx.canvas.get<{ url?: string }>(`/courses/${ctx.courseId}/front_page`)).url;
  } catch (error) {
    if (error instanceof CanvasError && (error.kind === 'session' || error.kind === 'aborted'))
      throw error;
    return undefined; // Most courses have none.
  }
}

/**
 * Pages that saved text links to and that aren't in the Pages list or a module:
 * with the Pages tab hidden, a link is the only way to them.
 */
export async function exportLinkedPages(ctx: CourseExport): Promise<void> {
  const address = new RegExp(
    `^(?:${ctx.origin.replaceAll('.', '\\.')})?(/courses/${ctx.courseId}/(?:pages|wiki)/([^/?#]+))`,
  );
  for (let read = 0; read < ctx.entries.length;) {
    const found = new Map<string, FoundIn>();
    // Pages saved in this round are read in the next one.
    const upTo = ctx.entries.length;
    for (const entry of ctx.entries.slice(read, upTo)) {
      if (entry.kind !== 'document') continue;
      for (const [, ref] of entry.bodyHtml.matchAll(/href="([^"]+)"/g)) {
        const [, path, raw] = address.exec(ref!) ?? [];
        if (!path || !raw) continue;
        let slug = raw;
        try {
          slug = decodeURIComponent(raw);
        } catch {
          // Not encoded: it is what it is.
        }
        if (`${ctx.origin}${path}` !== courseUrl(ctx, `pages/${slug}`))
          ctx.aliases.set(`${ctx.origin}${path}`, courseUrl(ctx, `pages/${slug}`));
        if (!ctx.pagesRead.has(slug) && !found.has(slug))
          found.set(slug, { label: entry.title, url: entry.canvasUrls[0] ?? courseUrl(ctx, '') });
      }
    }
    read = upTo;
    await exportPages(ctx, found.keys(), found);
  }
}

export async function exportSyllabus(
  ctx: CourseExport,
  syllabusBody: string | undefined,
): Promise<void> {
  if (!syllabusBody) return;
  await linked(ctx, syllabusBody, 'Syllabus', 'assignments/syllabus');
  addDocument(ctx, {
    title: `Syllabus — ${ctx.courseName}`,
    bodyHtml: cleanCanvasHtml(syllabusBody),
    stem: 'Syllabus',
    folder: '',
    canvasUrls: [courseUrl(ctx, 'assignments/syllabus')],
  });
}

/**
 * The course menu's tabs that open another tool: reading lists, recordings, chat.
 * What's in them can't be read here, so the overview names them.
 */
export async function listMenuTools(ctx: CourseExport): Promise<void> {
  try {
    const tabs = await ctx.canvas.list<{
      id?: string;
      label?: string;
      type?: string;
      html_url?: string;
      hidden?: boolean;
    }>(`/courses/${ctx.courseId}/tabs`);
    ctx.menuTools = tabs.flatMap((t) =>
      t.type === 'external' && !t.hidden && t.label && t.html_url
        ? [{ name: t.label, url: new URL(t.html_url, ctx.origin).href }]
        : [],
    );
    // With the Grades page off, Canvas shows no total, and the one it calculates can be off.
    if (!tabs.some((t) => t.id === 'grades' && !t.hidden)) delete ctx.grades?.total;
  } catch (error) {
    if (error instanceof CanvasError && (error.kind === 'session' || error.kind === 'aborted'))
      throw error;
    // Only a pointer to other places: the copy itself is complete without it.
  }
}
