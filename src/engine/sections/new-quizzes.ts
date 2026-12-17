// New Quizzes: a student's attempts with questions and answers, or the answer key
// for teachers. To Canvas they are assignments, so the assignment's page links here.
import { CanvasError } from '../../canvas/client';
import { formatDate } from '../../export/format';
import {
  addCanvasFile,
  addDocument,
  courseUrl,
  noteNotCaptured,
  type CourseExport,
} from '../context';
import { extractLinkedFiles } from '../linked';
import { renderNewQuizAttempts, renderNewQuizKey, type NewQuizKeyItem } from '../new-quiz';
import { escapeHtml, fmtPoints } from '../render';
import type { Assignment } from './content';

/** A quiz made with New Quizzes: to Canvas's API it's an assignment in an external tool. */
export const isNewQuiz = (a: Assignment) =>
  a.is_quiz_lti_assignment === true ||
  /\bquiz-lti\b/.test(a.external_tool_tag_attributes?.url ?? '');

/** Where the quiz itself is in Canvas, apart from its assignment page. */
export const newQuizUrl = (ctx: CourseExport, a: Assignment) =>
  courseUrl(ctx, `assignments/${a.id}/taking`);

/** What an assignment's page says about its quiz. */
export type NewQuizOutcome = 'saved' | 'not-taken' | 'missed';

/** Pictures in questions have links that expire; Canvas keeps the file they came from in `data-old-link`. */
function savePictures(ctx: CourseExport, html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const img of doc.querySelectorAll<HTMLImageElement>('img[data-old-link]')) {
    const [path, id] = /^\/courses\/\d+\/files\/(\d+)/.exec(img.dataset.oldLink ?? '') ?? [];
    const url = img.getAttribute('src') ?? '';
    if (!path || !id || !url.startsWith('https://')) continue;
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || `picture-${id}`);
    addCanvasFile(ctx, { id, url, display_name: name }, 'Extracted_Files/', name);
    img.setAttribute('src', `${ctx.origin}${path}`);
  }
  return doc.body.innerHTML;
}

async function ownAttempts(
  ctx: CourseExport,
  a: Assignment,
): Promise<{ html: string } | 'not-taken' | 'missed'> {
  const submission = await ctx.canvas.get<{ workflow_state?: string; submitted_at?: string }>(
    `/courses/${ctx.courseId}/assignments/${a.id}/submissions/self`,
  );
  // Only what was handed in: opening a quiz for the first time is the student's to do.
  if (!submission.submitted_at) return 'not-taken';
  const attempts = await ctx.newQuizzes?.attempts(ctx.courseId, a.id);
  return attempts?.length ? { html: renderNewQuizAttempts(attempts) } : 'missed';
}

async function answerKey(ctx: CourseExport, a: Assignment): Promise<{ html: string }> {
  // New Quizzes has an API for teachers, next to Canvas's own.
  const api = `${ctx.origin}/api/quiz/v1/courses/${ctx.courseId}/quizzes/${a.id}`;
  const quiz = await ctx.canvas.get<{ instructions?: string }>(api);
  const items = await ctx.canvas.list<NewQuizKeyItem>(`${api}/items`);
  return { html: renderNewQuizKey(quiz.instructions, items) };
}

export async function exportNewQuizzes(
  ctx: CourseExport,
  assignments: Assignment[],
): Promise<Map<string, NewQuizOutcome>> {
  const outcomes = new Map<string, NewQuizOutcome>();
  for (const a of assignments.filter(isNewQuiz)) {
    let result: { html: string } | 'not-taken' | 'missed';
    try {
      result = ctx.isTeacher ? await answerKey(ctx, a) : await ownAttempts(ctx, a);
    } catch (error) {
      if (error instanceof CanvasError && (error.kind === 'session' || error.kind === 'aborted'))
        throw error;
      result = 'missed';
    }
    const url = courseUrl(ctx, `assignments/${a.id}`);
    if (result === 'not-taken' || result === 'missed') {
      outcomes.set(String(a.id), result);
      if (result === 'missed')
        noteNotCaptured(ctx, { source: 'New Quizzes', text: a.name, url, status: 'new-quiz' });
      continue;
    }
    outcomes.set(String(a.id), 'saved');
    let body = ctx.options.contentTypes.linkedFiles ? savePictures(ctx, result.html) : result.html;
    if (ctx.options.contentTypes.linkedFiles)
      await extractLinkedFiles(ctx, body, { label: `Quiz: ${a.name}`, url });
    const meta = [
      ...(a.points_possible != null
        ? [`<strong>Points:</strong> ${fmtPoints(a.points_possible)}`]
        : []),
      ...(a.due_at ? [`<strong>Due:</strong> ${escapeHtml(formatDate(a.due_at))}`] : []),
    ];
    if (meta.length) body = `<p>${meta.join(', ')}</p>${body}`;
    addDocument(ctx, {
      title: a.name,
      bodyHtml: body,
      stem: a.name,
      folder: `Quizzes/${a.name}/`,
      canvasUrls: [newQuizUrl(ctx, a)],
      ...(a.due_at ? { dueAt: a.due_at } : {}),
      ...(a.points_possible != null ? { points: a.points_possible } : {}),
    });
    ctx.counts.quizzes++;
  }
  return outcomes;
}
