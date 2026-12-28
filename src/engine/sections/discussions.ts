// Announcements and discussions: the post, the files attached to it, and the replies.
import { isFatal } from '../../canvas/client';
import { formatDate } from '../../export/format';
import { cleanCanvasHtml } from '../../export/html';
import {
  addCanvasFile,
  addDocument,
  addText,
  attempt,
  courseSpace,
  courseUrl,
  failureStatus,
  noteNotCaptured,
  type CanvasFile,
  type CourseExport,
  type Space,
} from '../context';
import { csvRow, escapeHtml } from '../render';
import { extractLinkedFiles } from '../linked';

interface Topic {
  id: string | number;
  title: string;
  message?: string;
  posted_at?: string;
  user_name?: string;
  author?: { id?: string | number };
  is_announcement?: boolean;
  assignment_id?: string | number;
  /** Files attached to the post itself; they aren't linked in its text. */
  attachments?: CanvasFile[];
  /** How many replies Canvas counts, deleted ones left out. */
  discussion_subentry_count?: number;
  /** A group discussion: the groups' own copies, where the replies are. */
  /** In a group: the course discussion this is the group's copy of. */
  root_topic_id?: string | number | null;
  group_topic_children?: { id: string | number; group_id: string | number }[];
}

/** A post or a reply: what its files and links are reported under, and where it is in Canvas. */
interface Place {
  label: string;
  url: string;
  space: Space;
  folder: string;
}

/** Saves the files linked in a post. */
const linked = async (ctx: CourseExport, html: string | undefined, { label, url }: Place) => {
  if (ctx.options.contentTypes.linkedFiles && html)
    await extractLinkedFiles(ctx, html, { label, url });
};

/** Saves the files attached to a post, and returns the list to put under its text. */
function attachedFiles(
  ctx: CourseExport,
  attachments: CanvasFile[] | undefined,
  { folder, label, space }: Place,
  heading = '<h3>Attached files</h3>',
): string {
  const names: string[] = [];
  for (const file of attachments ?? []) {
    const name = file.display_name || file.filename || `attachment_${file.id}`;
    const url = space.url(`files/${file.id}`);
    if (file.url) addCanvasFile(ctx, file, folder, name);
    else
      noteNotCaptured(ctx, {
        source: label,
        text: name,
        url,
        status: file.locked_for_user ? 'locked' : 'no-url',
      });
    names.push(`<li><a href="${url}">${escapeHtml(name)}</a></li>`);
  }
  return names.length ? `${heading}<ul>${names.join('')}</ul>` : '';
}

interface Reply {
  id?: string | number;
  parent_id?: string | number | null;
  user_id?: string | number;
  created_at?: string;
  message?: string;
  deleted?: boolean;
  attachment?: CanvasFile;
  attachments?: CanvasFile[];
  replies?: Reply[];
}

interface Thread {
  participants?: { id: string | number; display_name?: string; name?: string }[];
  view?: Reply[];
  /** Replies from the last moments, which Canvas hasn't put in `view` yet. */
  new_entries?: Reply[];
}

/** The whole thread: recent replies, and edits to older ones, go where they belong. */
function mergeRecent({ view = [], new_entries: recent = [] }: Thread): Reply[] {
  const byId = new Map<string, Reply>();
  const collect = (replies: Reply[]) => {
    for (const r of replies) {
      byId.set(String(r.id), r);
      collect(r.replies ?? []);
    }
  };
  collect(view);
  for (const r of recent) {
    const known = byId.get(String(r.id));
    if (known) {
      Object.assign(known, { ...r, replies: known.replies });
      continue;
    }
    const parent = r.parent_id ? byId.get(String(r.parent_id)) : undefined;
    if (parent) (parent.replies ??= []).push(r);
    else view.push(r);
    byId.set(String(r.id), r);
  }
  return view;
}

async function renderReplies(
  ctx: CourseExport,
  replies: Reply[],
  names: Map<string, string>,
  place: Place,
  depth = 0,
): Promise<{ html: string; count: number }> {
  if (!replies.length) return { html: '', count: 0 };
  let count = 0;
  let html = `<ul class="discussion-replies" style="list-style:none;margin:0;padding-left:${depth ? 24 : 0}px;border-left:${depth ? '2px solid #ddd' : 'none'}">`;
  for (const r of replies) {
    const author = names.get(String(r.user_id)) || 'Unknown user';
    const when = r.created_at ? formatDate(r.created_at) : '';
    const message = r.deleted ? '<em>[deleted]</em>' : cleanCanvasHtml(r.message ?? '');
    const here = {
      ...place,
      label: `${place.label}, by ${author}`,
      // Opens the thread at this reply, in both versions of Canvas's discussions.
      url: `${place.url}${r.id ? `?entry_id=${r.id}#entry-${r.id}` : ''}`,
    };
    await linked(ctx, r.message, here);
    const files = attachedFiles(
      ctx,
      r.attachments ?? (r.attachment ? [r.attachment] : []),
      here,
      '',
    );
    html += `<li style="margin:12px 0"><p style="margin:0 0 4px"><strong>${author}</strong>${when ? ` · <span style="color:#666">${when}</span>` : ''}</p><div>${message}</div>${files}`;
    ctx.counts.discussionReplies++;
    const below = await renderReplies(ctx, r.replies ?? [], names, place, depth + 1);
    count += below.count + (r.deleted ? 0 : 1);
    html += `${below.html}</li>`;
  }
  return { html: `${html}</ul>`, count };
}

/**
 * The replies under a post. Some can't be read (anonymous discussions, "post
 * before you see replies"): the post is saved without them, and says so.
 */
async function repliesOf(
  ctx: CourseExport,
  topic: Topic,
  place: Place,
  heading: string,
  api = `${place.space.api}/discussion_topics/${topic.id}`,
): Promise<string> {
  const expected = topic.discussion_subentry_count ?? 0;
  let status = 'replies';
  let html = '';
  let count = 0;
  try {
    const thread = await ctx.canvas.get<Thread>(`${api}/view`, { include_new_entries: '1' });
    const names = new Map(
      (thread.participants ?? []).map((p) => [String(p.id), p.display_name || p.name || '']),
    );
    ({ html, count } = await renderReplies(ctx, mergeRecent(thread), names, place));
  } catch (error) {
    if (isFatal(error)) throw error;
    // A 404 isn't "not found" here: Canvas answers that for anonymous discussions.
    if (failureStatus(error) === 'error') status = 'error';
  }
  let body = html ? `<hr><h3>${heading}</h3>${html}` : '';
  if (count < expected) {
    const url = place.url;
    const missing = expected - count;
    noteNotCaptured(ctx, {
      source: place.label,
      text: `${missing} ${missing === 1 ? 'reply' : 'replies'}`,
      url,
      status,
    });
    body += `<p><em>${count ? `${missing} more` : expected} ${missing === 1 ? 'reply is' : 'replies are'} only in Canvas: <a href="${url}">open the discussion</a>.</em></p>`;
  }
  return body;
}

/** The replies in a group discussion are in each group's own copy of it. */
async function groupReplies(
  ctx: CourseExport,
  topic: Topic,
  place: Place,
  groups: () => Promise<Map<string, string>>,
): Promise<string> {
  let body = '';
  for (const child of topic.group_topic_children ?? []) {
    const name = (await groups()).get(String(child.group_id));
    if (name === undefined) continue; // not the user's group
    const path = `/groups/${child.group_id}/discussion_topics/${child.id}`;
    try {
      const copy = await ctx.canvas.get<Topic>(path);
      body += await repliesOf(ctx, copy, place, `Replies in ${escapeHtml(name)}`, path);
    } catch (error) {
      if (isFatal(error)) throw error;
    }
  }
  return body;
}

/** Name by id of the groups whose discussions the user can read: their own, or all of them for a teacher. */
async function readableGroups(ctx: CourseExport): Promise<Map<string, string>> {
  try {
    const groups = await ctx.canvas.list<{ id: string | number; name?: string }>(
      ctx.isTeacher ? `/courses/${ctx.courseId}/groups` : '/users/self/groups',
    );
    return new Map(groups.map((g) => [String(g.id), g.name ?? 'your group']));
  } catch (error) {
    if (isFatal(error)) throw error;
    return new Map();
  }
}

/**
 * Without students' work, a topic a student wrote stays out. Students' topics always name
 * them; one copied from another course names nobody, and graded ones only teachers make.
 */
const postedForAll = (ctx: CourseExport, d: Topic) =>
  ctx.studentWork ||
  d.assignment_id != null ||
  d.author?.id == null ||
  ctx.teacherIds.has(String(d.author.id));

// Replies are students' words and names: study packs, and a teacher's copy without students,
// keep the post only.
const savesReplies = (ctx: CourseExport) => ctx.studentWork;

export async function exportAnnouncements(
  ctx: CourseExport,
  space = courseSpace(ctx),
): Promise<number> {
  const announcements = await ctx.canvas.list<Topic>(`${space.api}/discussion_topics`, {
    only_announcements: 'true',
  });
  for (const a of announcements) {
    const place: Place = {
      label: `Announcement: ${a.title}`,
      url: space.url(`discussion_topics/${a.id}`),
      space,
      folder: `${space.folder}Announcements/${a.title}/`,
    };
    let body = '';
    if (a.posted_at) body += `<p><strong>Posted:</strong> ${formatDate(a.posted_at)}</p>`;
    if (a.message) {
      body += `<div>${cleanCanvasHtml(a.message)}</div>`;
      await linked(ctx, a.message, place);
    }
    body += attachedFiles(ctx, a.attachments, place);
    if (a.discussion_subentry_count && savesReplies(ctx))
      body += await repliesOf(ctx, a, { ...place, label: `Comment on: ${a.title}` }, 'Comments');
    addDocument(ctx, {
      title: a.title,
      bodyHtml: body,
      stem: a.title,
      folder: `${space.folder}Announcements/`,
      canvasUrls: [space.url(`discussion_topics/${a.id}`), space.url(`announcements/${a.id}`)],
      ...(a.posted_at ? { createdAt: a.posted_at, changedAt: a.posted_at } : {}),
    });
  }
  return announcements.length;
}

export async function exportDiscussions(
  ctx: CourseExport,
  space = courseSpace(ctx),
): Promise<number> {
  const topics = (await ctx.canvas.list<Topic>(`${space.api}/discussion_topics`)).filter(
    // A group's copy of a course discussion is saved with that discussion.
    (d) => !d.is_announcement && !(space.folder && d.root_topic_id) && postedForAll(ctx, d),
  );
  let groups: Promise<Map<string, string>> | undefined;

  for (const d of topics) {
    const place: Place = {
      label: `Discussion: ${d.title}`,
      url: space.url(`discussion_topics/${d.id}`),
      space,
      folder: `${space.folder}Discussions/${d.title}/`,
    };
    let body = '';
    if (d.user_name) body += `<p><strong>Author:</strong> ${d.user_name}</p>`;
    if (d.posted_at) body += `<p><strong>Posted:</strong> ${formatDate(d.posted_at)}</p>`;
    if (d.message) {
      body += `<div>${cleanCanvasHtml(d.message)}</div>`;
      await linked(ctx, d.message, place);
    }
    body += attachedFiles(ctx, d.attachments, place);

    if (savesReplies(ctx)) {
      const reply = { ...place, label: `Discussion reply: ${d.title}` };
      body += await repliesOf(ctx, d, reply, 'Replies');
      body += await groupReplies(ctx, d, reply, () => (groups ??= readableGroups(ctx)));
    }

    if (ctx.isTeacher && ctx.studentWork && d.assignment_id) {
      await attempt(
        ctx,
        `Discussion grades: ${d.title}`,
        courseUrl(ctx, `assignments/${d.assignment_id}`),
        async () => {
          const subs = await ctx.canvas.list<{
            user_id?: string | number;
            user?: { sortable_name?: string; name?: string };
            score?: number;
            grade?: string;
            submitted_at?: string;
            workflow_state?: string;
          }>(`/courses/${ctx.courseId}/assignments/${d.assignment_id}/submissions`, {
            'include[]': 'user',
          });
          const graded = subs.filter(
            (s) => s.score != null || s.grade != null || s.workflow_state === 'graded',
          );
          if (!graded.length) return;
          const rows = [
            csvRow(['Student', 'Section', 'Score', 'Grade', 'Submitted At', 'Workflow State']),
          ];
          for (const s of graded) {
            rows.push(
              csvRow([
                s.user?.sortable_name || s.user?.name || `user_${s.user_id}`,
                ctx.sectionByUserId.get(String(s.user_id)) ?? '',
                s.score ?? '',
                s.grade ?? '',
                s.submitted_at ? formatDate(s.submitted_at) : '',
                s.workflow_state ?? '',
              ]),
            );
          }
          addText(ctx, `Discussions/${d.title}/`, '_grades.csv', rows.join('\n'));
          body += `<p><em>Graded discussion — per-student scores in <code>${escapeHtml(d.title)}/_grades.csv</code>.</em></p>`;
        },
      );
    }

    addDocument(ctx, {
      title: d.title,
      bodyHtml: body,
      stem: d.title,
      folder: `${space.folder}Discussions/`,
      canvasUrls: [space.url(`discussion_topics/${d.id}`), space.url(`discussions/${d.id}`)],
    });
  }
  return topics.length;
}
