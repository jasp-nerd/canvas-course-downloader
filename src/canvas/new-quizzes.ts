// New Quizzes, Canvas's newer quiz tool, lives on servers of its own and isn't in
// the Canvas API for students. Its page gets in with a pass: Canvas signs the
// launch, the quiz server answers with a token, and the rest is reading. This
// does the same for quizzes the student has handed in. It never starts, resumes
// or submits one. Canvas closes New Quizzes when a course ends, so a copy made
// in time is the only way to keep the answers.
import { CanvasError, isFatal, type CanvasClient } from './client';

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

/** The settings Canvas writes into its pages as `ENV = {...}`, or none when it can't be read. */
export function pageSettings(html: string): Record<string, unknown> {
  const env = html.search(/\bENV\s*=\s*\{/);
  if (env < 0) return {};
  const from = html.indexOf('{', env);
  let depth = 0;
  // Up to where its own brackets close, skipping strings.
  for (const m of html.slice(from).matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}' && --depth === 0) {
      try {
        return JSON.parse(html.slice(from, from + m.index + 1)) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
  }
  return {};
}

/** Canvas's security token, which Canvas writes into the forms of a course's home page. */
const formToken = (html: string) => /name="authenticity_token" value="([^"]+)"/.exec(html)?.[1];

/** Quiz servers say how busy they are the way Canvas does. */
const failure = (status: number) =>
  status === 429 ? 'throttled' : status >= 500 ? 'transient' : 'permanent';

export function createNewQuizReader(input: {
  canvas: CanvasClient;
  origin: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}): NewQuizReader {
  const doFetch = input.fetch ?? fetch.bind(globalThis);
  const { signal } = input;
  const tokens = new Map<string, Promise<string | undefined>>();
  const tokenFor = (courseId: string) => {
    let token = tokens.get(courseId);
    if (!token) {
      token = input.canvas.getHtml(`/courses/${courseId}`).then(formToken);
      token.catch(() => tokens.delete(courseId));
      tokens.set(courseId, token);
    }
    return token;
  };

  async function json<T>(url: string, init: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(url, { ...init, ...(signal ? { signal } : {}) });
    } catch {
      throw new CanvasError(signal?.aborted ? 'aborted' : 'transient', url);
    }
    if (!res.ok) throw new CanvasError(failure(res.status), url, res.status);
    return JSON.parse((await res.text()).replace(/^while\(1\);/, '')) as T;
  }

  /** One attempt, from the session the quiz server opened for it. */
  async function readAttempt(own: Session): Promise<NewQuizAttempt | null> {
    const quiz = own.quiz_api_quiz_session_id;
    if (quiz == null || !trusted(own.host)) return null;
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
    // The same two switches New Quizzes' own results page follows: no page, no score,
    // which may not be in the grades yet either.
    const shown = own.participant_session;
    const scored = shown?.can_see_results_page === true;
    const attempt: NewQuizAttempt = {
      ...(info.attempt ? { number: info.attempt } : {}),
      ...(scored && result?.score != null ? { score: result.score } : {}),
      ...(result?.points_possible != null ? { points: result.points_possible } : {}),
      ...(info.submitted_at ? { submittedAt: info.submitted_at } : {}),
      ...(info.quiz?.instructions ? { instructions: info.quiz.instructions } : {}),
      questions: [],
    };
    if (scored && shown.can_see_results_items && result?.id) {
      const items = await read<
        {
          item?: NewQuizItem;
          points_possible?: number;
          position?: number;
          stimulus?: { title?: string; body?: string; instructions?: string } | null;
        }[]
      >('/session_items');
      const results = await read<NewQuizItemResult[]>(`/results/${result.id}/session_item_results`);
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
    return attempt;
  }

  return {
    async attempts(courseId, assignmentId) {
      const html = await input.canvas.getHtml(`/courses/${courseId}/assignments/${assignmentId}`);
      const settings = pageSettings(html);
      const launch = settings.NEW_QUIZZES as
        | {
            params?: { backend_url?: string; tool_consumer_instance_guid?: string };
            signature?: string;
          }
        | undefined;
      const quizServer = launch?.params?.backend_url;
      // A course that has ended shows a message instead of the quiz.
      if (!launch?.signature || !trusted(quizServer)) return null;

      const account = settings.ACCOUNT_ID as string | number | undefined;
      const csrfToken = await tokenFor(courseId);
      if (!csrfToken) return null;
      const pass = await json<{ token: string }>(
        `${input.origin}/api/v1/jwts?canvas_audience=false&workflows[]=new_quizzes_native_launch&context_type=account&context_id=${encodeURIComponent(account ?? '')}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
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
      let lost: Error | undefined;
      // This attempt and the earlier ones, which the history may or may not include it in.
      const ids = new Set([id, ...(first.attempt_history ?? []).map((a) => a.id)].map(String));
      for (const of of ids) {
        try {
          const attempt = await readAttempt(of === String(id) ? first : await session(of));
          if (attempt) attempts.push(attempt);
        } catch (error) {
          // One attempt that won't open doesn't cost the others.
          if (isFatal(error)) throw error;
          lost = error as Error;
        }
      }
      if (!attempts.length && lost) throw lost;
      return attempts.sort((a, b) => (b.number ?? 0) - (a.number ?? 0));
    },
  };
}
