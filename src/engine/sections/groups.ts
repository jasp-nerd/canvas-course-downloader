// A student's groups in the course: each has its own announcements, discussions,
// pages and files, which the course itself never lists.
import { CanvasError, isFatal } from '../../canvas/client';
import { cleanCanvasHtml } from '../../export/html';
import {
  addDocument,
  failureStatus,
  noteNotCaptured,
  type CourseExport,
  type Space,
} from '../context';
import { extractLinkedFiles } from '../linked';
import { exportFiles } from './content';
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
        if (isFatal(error)) throw error;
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
    if (contentTypes.files)
      await part('Files', 'files', () => exportFiles(ctx, space, `Group: ${name}`));
  }
}

async function exportGroupPages(ctx: CourseExport, space: Space, name: string): Promise<void> {
  const pages = await ctx.canvas.list<{ url?: string }>(`${space.api}/pages`);
  for (const { url } of pages) {
    if (!url) continue;
    let page: {
      url: string;
      title: string;
      body?: string;
      created_at?: string;
      updated_at?: string;
    };
    try {
      page = await ctx.canvas.get(`${space.api}/pages/${encodeURIComponent(url)}`);
    } catch (error) {
      if (isFatal(error)) throw error;
      noteNotCaptured(ctx, {
        source: `Group: ${name}`,
        text: url,
        url: space.url(`pages/${url}`),
        status: failureStatus(error),
      });
      continue;
    }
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
