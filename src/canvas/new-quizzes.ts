// New Quizzes, Canvas's newer quiz tool, lives on servers of its own and isn't in
// the Canvas API for students. Its page gets in with a pass: Canvas signs the
// launch, the quiz server answers with a token, and the rest is reading. This
// does the same for quizzes the student has handed in. It never starts, resumes
// or submits one. Canvas closes New Quizzes when a course ends, so a copy made
// in time is the only way to keep the answers.
import { CanvasError, type CanvasClient } from './client';

/** A question as New Quizzes describes it: the kind of answer, and what there was to choose from. */
export interface NewQuizItem {
  id?: string | number;
  item_body?: string;
  interaction_type?: { slug?: string };
  interaction_data?: Record<string, unknown>;
  properties?: { top_label?: string | null; bottom_label?: string | null };
}

export interface NewQuizItemResult {
  item_id?: string | number;
  score?: number | null;
  points_possible?: number;
  /** What the student answered and, when the teacher shows it, what was right. */
  scored_data?: { correct?: boolean; value?: unknown; grade_status?: string };
  /** Feedback on the chosen answer. */
  answer_feedback?: unknown;
  /** Feedback on the question, and the grader's own. */
  feedback?: unknown;
}

export interface NewQuizAttempt {
  number?: number;
  score?: number;
  points?: number;
  submittedAt?: string;
  instructions?: string;
  /** Empty when the teacher hides the questions. */
  questions: {
    item: NewQuizItem;
    points?: number;
    stimulus?: { title?: string; body?: string; instructions?: string };
    result?: NewQuizItemResult;
  }[];
}

export interface NewQuizReader {
  /** The student's attempts, newest first; null when Canvas no longer shows the quiz. */
  attempts(courseId: string, assignmentId: string | number): Promise<NewQuizAttempt[] | null>;
}

interface Session {
  host?: string;
  token?: string;
  quiz_api_quiz_session_id?: string | number;
  attempt_history?: { id: string | number }[];
  participant_session?: { can_see_results_page?: boolean; can_see_results_items?: boolean };
}

/** The passes only ever go to Instructure's own servers, whatever the page says. */
const trusted = (url: string | undefined): url is string => {
  try {
    const { protocol, hostname } = new URL(url ?? '');
    return protocol === 'https:' && hostname.endsWith('.instructure.com');
  } catch {
    return false;
  }
};

/** One of the settings Canvas writes into its pages as `ENV = {...}`. */
export function pageSetting(html: string, key: string): unknown {
  const env = html.search(/\bENV\s*=\s*\{/);
  const at = env < 0 ? -1 : html.indexOf(`"${key}":`, env);
  if (at < 0) return undefined;
  const rest = html.slice(at + key.length + 3);
  let end = /^("(?:[^"\\]|\\.)*"|[\w.-]+)/.exec(rest)?.[0].length ?? 0;
  // An object or a list: up to where its own brackets close, skipping strings.
  if (!end) {
    let depth = 0;
    for (const m of rest.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]]/g)) {
      if (m[0] === '{' || m[0] === '[') depth++;
      else if ((m[0] === '}' || m[0] === ']') && --depth === 0) {
        end = m.index + 1;
        break;
      }
    }
  }
  try {
    return JSON.parse(rest.slice(0, end));
  } catch {
    return undefined;
  }
}

export function createNewQuizReader(input: {
  canvas: CanvasClient;
  origin: string;
  /** Canvas's security token from the page; it asks for the pass. */
  csrfToken: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}): NewQuizReader {
  const doFetch = input.fetch ?? fetch.bind(globalThis);
  const { signal } = input;

  async function json<T>(url: string, init: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(url, { ...init, ...(signal ? { signal } : {}) });
    } catch {
      throw new CanvasError(signal?.aborted ? 'aborted' : 'transient', url);
    }
    if (!res.ok) throw new CanvasError('permanent', url, res.status);
    return JSON.parse((await res.text()).replace(/^while\(1\);/, '')) as T;
  }

  return {
    async attempts(courseId, assignmentId) {
      const html = await input.canvas.getHtml(`/courses/${courseId}/assignments/${assignmentId}`);
      const launch = pageSetting(html, 'NEW_QUIZZES') as
        | {
            params?: { backend_url?: string; tool_consumer_instance_guid?: string };
            signature?: string;
          }
        | undefined;
      const quizServer = launch?.params?.backend_url;
      // A course that has ended shows a message instead of the quiz.
      if (!launch?.signature || !trusted(quizServer)) return null;

      const account = pageSetting(html, 'ACCOUNT_ID') as string | number | undefined;
      const pass = await json<{ token: string }>(
        `${input.origin}/api/v1/jwts?canvas_audience=false&workflows[]=new_quizzes_native_launch&context_type=account&context_id=${encodeURIComponent(account ?? '')}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json', 'X-CSRF-Token': input.csrfToken },
        },
      );
      const launched = await json<{
        access_token: string;
        entry_path?: { workflow?: string; resourceId?: string | number };
      }>(`${quizServer}/api/native/launch`, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${pass.token}`,
          'X-Domain': (launch.params?.tool_consumer_instance_guid ?? '').split(':')[0]!,
        },
        body: JSON.stringify({ params: launch.params, signature: launch.signature }),
      });
      const id = launched.entry_path?.resourceId;
      if (launched.entry_path?.workflow !== 'taking' || id == null) return null;

      const session = (of: string | number) =>
        json<Session>(`${quizServer}/api/participant_sessions/${of}/results`, {
          credentials: 'omit',
          headers: { Accept: 'application/json', Authorization: `Bearer ${launched.access_token}` },
        });
      const first = await session(id);
      const attempts: NewQuizAttempt[] = [];
      for (const entry of first.attempt_history ?? [{ id }]) {
        const own = String(entry.id) === String(id) ? first : await session(entry.id);
        const quiz = own.quiz_api_quiz_session_id;
        if (quiz == null || !trusted(own.host)) continue;
        const read = <T>(path: string) =>
          json<T>(`${own.host}/api/quiz_sessions/${quiz}${path}`, {
            credentials: 'omit',
            headers: {
              Accept: 'application/json',
              Authorization: own.token ?? '',
              AuthType: 'Signature',
            },
          });
        const info = await read<{
          attempt?: number;
          submitted_at?: string;
          quiz?: { instructions?: string };
          authoritative_result?: { id?: string; score?: number; points_possible?: number };
        }>('');
        const result = info.authoritative_result;
        const attempt: NewQuizAttempt = {
          ...(info.attempt ? { number: info.attempt } : {}),
          ...(result?.score != null ? { score: result.score } : {}),
          ...(result?.points_possible != null ? { points: result.points_possible } : {}),
          ...(info.submitted_at ? { submittedAt: info.submitted_at } : {}),
          ...(info.quiz?.instructions ? { instructions: info.quiz.instructions } : {}),
          questions: [],
        };
        // The same two switches New Quizzes' own results page follows.
        const shown = own.participant_session;
        if (shown?.can_see_results_page && shown.can_see_results_items && result?.id) {
          const items = await read<
            {
              item?: NewQuizItem;
              points_possible?: number;
              position?: number;
              stimulus?: { title?: string; body?: string; instructions?: string } | null;
            }[]
          >('/session_items');
          const results = await read<NewQuizItemResult[]>(
            `/results/${result.id}/session_item_results`,
          );
          const byItem = new Map(results.map((r) => [String(r.item_id), r]));
          attempt.questions = items
            .filter((i) => i.item)
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
            .map((i) => {
              const found = byItem.get(String(i.item!.id));
              return {
                item: i.item!,
                ...(i.points_possible != null ? { points: i.points_possible } : {}),
                ...(i.stimulus ? { stimulus: i.stimulus } : {}),
                ...(found ? { result: found } : {}),
              };
            });
        }
        attempts.push(attempt);
      }
      return attempts.sort((a, b) => (b.number ?? 0) - (a.number ?? 0));
    },
  };
}
