// A student's groups in the course: each has its own announcements, discussions,
// pages and files, which the course itself never lists.
import { CanvasError } from '../../canvas/client';
import { cleanCanvasHtml } from '../../export/html';
import {
  addCanvasFile,
  addDocument,
  failureStatus,
  noteNotCaptured,
  type CanvasFile,
  type CourseExport,
  type Space,
} from '../context';
import { extractLinkedFiles } from '../linked';
import { exportAnnouncements, exportDiscussions } from './discussions';

interface Group {
  id: string | number;
  name?: string;
  course_id?: string | number;
}

export async function exportOwnGroups(ctx: CourseExport): Promise<void> {
  const groups = (await ctx.canvas.list<Group>('/users/self/groups')).filter(
    (g) => String(g.course_id) === ctx.courseId,
  );
  const { contentTypes } = ctx.options;
  for (const group of groups) {
    const name = group.name || `Group ${group.id}`;
    const space: Space = {
      api: `/groups/${group.id}`,
      url: (path) => `${ctx.origin}/groups/${group.id}/${path}`,
      folder: `Groups/${name.replaceAll('/', '-')}/`,
    };
    const part = async (title: string, path: string, run: () => Promise<unknown>) => {
      try {
        await run();
      } catch (error) {
        if (error instanceof CanvasError && (error.kind === 'session' || error.kind === 'aborted'))
          throw error;
        // Canvas answers 404 for a part this group doesn't have.
        if (error instanceof CanvasError && error.status === 404) return;
        noteNotCaptured(ctx, {
          source: `Group: ${name}`,
          text: title,
          url: space.url(path),
          status: failureStatus(error),
        });
      }
    };
    if (contentTypes.announcements)
      await part('Announcements', 'announcements', () => exportAnnouncements(ctx, space));
    if (contentTypes.discussions)
      await part('Discussions', 'discussion_topics', () => exportDiscussions(ctx, space));
    if (contentTypes.pages) await part('Pages', 'pages', () => exportGroupPages(ctx, space, name));
    if (contentTypes.files) await part('Files', 'files', () => exportGroupFiles(ctx, space));
  }
}

async function exportGroupPages(ctx: CourseExport, space: Space, name: string): Promise<void> {
  const pages = await ctx.canvas.list<{ url?: string }>(`${space.api}/pages`);
  for (const { url } of pages) {
    if (!url) continue;
    const page = await ctx.canvas.get<{
      url: string;
      title: string;
      body?: string;
      created_at?: string;
      updated_at?: string;
    }>(`${space.api}/pages/${encodeURIComponent(url)}`);
    const canvasUrl = space.url(`pages/${page.url}`);
    addDocument(ctx, {
      title: page.title,
      bodyHtml: cleanCanvasHtml(page.body),
      stem: page.url,
      folder: `${space.folder}Pages/`,
      canvasUrls: [canvasUrl],
      ...(page.created_at ? { createdAt: page.created_at } : {}),
      ...(page.updated_at ? { changedAt: page.updated_at } : {}),
    });
    if (ctx.options.contentTypes.linkedFiles && page.body)
      await extractLinkedFiles(ctx, page.body, {
        label: `Group page: ${page.title} (${name})`,
        url: canvasUrl,
      });
  }
}

/** Files already saved elsewhere, like the group's submissions, aren't saved again. */
async function exportGroupFiles(ctx: CourseExport, space: Space): Promise<void> {
  const folders = await ctx.canvas.list<{ id: string | number; full_name?: string }>(
    `${space.api}/folders`,
  );
  const pathById = new Map(
    folders.map((f) => [String(f.id), (f.full_name ?? '').replace(/^files\/?/, '')]),
  );
  for (const file of await ctx.canvas.list<CanvasFile>(`${space.api}/files`)) {
    const folder = pathById.get(String(file.folder_id));
    addCanvasFile(
      ctx,
      file,
      `${space.folder}Files/${folder ? `${folder}/` : ''}`,
      file.display_name ?? `file_${file.id}`,
    );
  }
}
