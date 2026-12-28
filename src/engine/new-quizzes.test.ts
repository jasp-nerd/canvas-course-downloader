import { expect, it } from 'vitest';
import { createCanvasClient } from '../canvas/client';
import { createNewQuizReader } from '../canvas/new-quizzes';
import { newCourseExport } from './context';
import { renderNewQuizAttempts } from './new-quiz';
import { exportOptionsFrom } from './options';
import { exportNewQuizzes } from './sections/new-quizzes';

const ORIGIN = 'https://canvas.school.edu';
const LTI = 'https://school.quiz-lti.instructure.com';
const API = 'https://school.quiz-api.instructure.com';

/** Every kind of question as Canvas sends it, each with one wrong and one right answer where it can. */
const kinds: [slug: string, data: object, value: unknown, correct?: boolean][] = [
  [
    'choice',
    {
      choices: [
        { id: 'a', position: 1, item_body: '<p>Paris</p>' },
        { id: 'b', position: 2, item_body: '<p>Lyon</p>' },
      ],
    },
    {
      a: { result_score: 1, user_responded: false },
      b: { result_score: 0, user_responded: true },
    },
    false,
  ],
  [
    'true-false',
    { true_choice: 'True', false_choice: 'False' },
    { true: { result_score: 1, user_responded: true } },
    true,
  ],
  ['numeric', {}, { user_response: '40', correct_answer: '42', result_score: 0 }, false],
  [
    'ordering',
    { choices: { r: { id: 'r', item_body: 'Rome' }, m: { id: 'm', item_body: 'Moon landing' } } },
    [
      { id: 0, user_responded: 'm', value: 'r', result_score: 0 },
      { id: 1, user_responded: 'm', value: 'm', result_score: 1 },
    ],
    false,
  ],
  [
    'matching',
    { answers: ['Paris', 'Tokyo'], questions: [{ id: '1', item_body: 'France' }] },
    [{ id: '1', user_responded: 'Tokyo', value: 'Paris', result_score: 0 }],
    false,
  ],
  [
    'categorization',
    {
      categories: { v: { id: 'v', item_body: 'Vegetable' } },
      distractors: { s: { id: 's', item_body: 'Stone' }, c: { id: 'c', item_body: 'Carrot' } },
      category_order: ['v'],
    },
    {
      v: {
        value: {
          s: { result_score: 0, user_responded: true },
          c: { result_score: 1, user_responded: false },
        },
      },
    },
    false,
  ],
  [
    'rich-fill-blank',
    { blanks: [{ id: 'x', answer_type: 'openEntry' }] },
    { x: { correct: false, correct_answer: ['red', 'crimson'], user_response: 'blue' } },
    false,
  ],
  // Correctness hidden by the teacher: only what was answered, even when the scoring came along.
  [
    'choice',
    { choices: [{ id: 'a', position: 1, item_body: 'Maybe' }] },
    { a: { user_responded: true, result_score: 1 } },
  ],
  ['numeric', {}, { user_response: '40', correct_answer: '42', result_score: 0 }],
  ['hot-spot', {}, {}],
];

function quizServers(page: string) {
  const asked: string[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    asked.push(`${init?.method ?? 'GET'} ${url.origin}${url.pathname}`);
    const json = (body: unknown) => Promise.resolve(Response.json(body));
    switch (url.origin + url.pathname) {
      case `${ORIGIN}/courses/1/assignments/7`:
        return Promise.resolve(new Response(page, { headers: { 'content-type': 'text/html' } }));
      case `${ORIGIN}/api/v1/courses/1/assignments/7/submissions/self`:
        return json({ workflow_state: 'graded', submitted_at: '2026-05-01T10:00:00Z' });
      case `${ORIGIN}/api/v1/courses/1/assignments/8/submissions/self`:
        return json({ workflow_state: 'unsubmitted', submitted_at: null });
      case `${ORIGIN}/courses/1`:
        return Promise.resolve(
          new Response('<input type="hidden" name="authenticity_token" value="csrf">'),
        );
      case `${ORIGIN}/api/v1/jwts`:
        return new Headers(init?.headers).get('X-CSRF-Token') === 'csrf'
          ? json({ token: 'pass' })
          : Promise.resolve(new Response('{}', { status: 422 }));
      case `${LTI}/api/native/launch`:
        return json({ access_token: 't', entry_path: { workflow: 'taking', resourceId: 70 } });
      case `${LTI}/api/participant_sessions/70/results`:
        return json({
          host: API,
          token: 'signed',
          quiz_api_quiz_session_id: 90,
          attempt_history: [{ id: 70 }],
          participant_session: { can_see_results_page: true, can_see_results_items: true },
        });
      case `${API}/api/quiz_sessions/90`:
        return json({ attempt: 1, authoritative_result: { id: 5, score: 2, points_possible: 9 } });
      case `${API}/api/quiz_sessions/90/session_items`:
        return json(
          kinds.map(([slug, interaction_data], i) => ({
            position: i + 1,
            item: {
              id: String(i),
              item_body: '<p>Roses are <span id="blank_x"></span></p>',
              interaction_type: { slug },
              interaction_data,
            },
          })),
        );
      case `${API}/api/quiz_sessions/90/results/5/session_item_results`:
        return json(
          kinds.map(([, , value, correct], i) => ({
            item_id: String(i),
            score: 0,
            points_possible: 1,
            scored_data: { value, ...(correct === undefined ? {} : { correct }) },
          })),
        );
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  };
  const canvas = createCanvasClient({ origin: ORIGIN, fetch, sleep: () => Promise.resolve() });
  return {
    asked,
    canvas,
    reader: createNewQuizReader({ canvas, origin: ORIGIN, fetch }),
  };
}

const page = (server: string) =>
  `<script>ENV = {"ACCOUNT_ID":"3","NEW_QUIZZES":{"params":{"backend_url":"${server}","title":"a } in \\"text\\""},"signature":"s"}};</script>`;

it("saves a student's New Quiz with what they answered and what was right", async () => {
  const { reader } = quizServers(page(LTI));
  const html = renderNewQuizAttempts((await reader.attempts('1', 7))!);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const questions = [...doc.querySelectorAll('.quiz-question')].map((q) =>
    [...q.querySelectorAll('li, em')].map((e) => e.textContent),
  );
  expect(doc.body.textContent).toContain('Score: 2 / 9');
  expect(doc.body.textContent).toContain('Roses are [blue]');
  expect(questions).toEqual([
    ['◇ Paris', '✗ Lyon'],
    ['✓ True', 'False'],
    ['✗ 40 (correct: 42)', '(correct: 42)'],
    ['✗ Moon landing (correct: Rome)', '(correct: Rome)', '✓ Moon landing'],
    ['✗ France → Tokyo (correct: Paris)', '(correct: Paris)'],
    ['✗ Stone', '◇ Carrot'],
    ['✗ blue (correct: red or crimson)', '(correct: red or crimson)'],
    ['• Maybe'],
    ['40'],
    ['The answer to this kind of question is only in Canvas.'],
  ]);
});

it('opens only quizzes that were handed in, and gives the pass to nobody but Instructure', async () => {
  const run = async (server: string, id: number) => {
    const { asked, canvas, reader } = quizServers(page(server));
    const ctx = newCourseExport({
      origin: ORIGIN,
      courseId: '1',
      courseName: 'Botany',
      isTeacher: false,
      studentWork: true,
      options: exportOptionsFrom({}, 'test'),
      canvas,
      newQuizzes: reader,
    });
    const quiz = { id, name: 'Quiz', is_quiz_lti_assignment: true };
    const outcome = (await exportNewQuizzes(ctx, [quiz])).get(String(id));
    return [outcome, asked.filter((a) => a.startsWith('POST')).length];
  };
  expect(await run(LTI, 7)).toEqual(['saved', 2]);
  expect(await run(LTI, 8)).toEqual(['not-taken', 0]);
  expect(await run('https://instructure.com.example.org', 7)).toEqual(['missed', 0]);
});
