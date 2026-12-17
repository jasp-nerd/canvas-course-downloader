import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startMockCanvas, type MockCanvas } from '../../e2e/mock-canvas/server';
import { mockFetch } from '../../tests/support/mock-fetch';
import { createCanvasClient } from '../canvas/client';
import { exportOptionsFrom } from './options';
import { planCourseExport } from './plan';

const ORIGIN = 'https://school.instructure.com';
let mock: MockCanvas;
beforeAll(async () => {
  mock = await startMockCanvas();
});
afterEach(() => {
  mock.state.faults = [];
});
afterAll(() => mock.close());

const plan = () =>
  planCourseExport({
    canvas: createCanvasClient({
      origin: ORIGIN,
      fetch: mockFetch(mock),
      sleep: () => Promise.resolve(),
    }),
    origin: ORIGIN,
    courseId: '101',
    options: exportOptionsFrom({}, 'test'),
  });

describe('a part of the course Canvas refuses', () => {
  it('is not reported when Canvas says it does not exist: the course has that tab turned off', async () => {
    mock.addFault({ path: '^/api/v1/courses/101/pages', status: 404 });
    mock.addFault({ path: '^/api/v1/courses/101/quizzes', status: 404 });
    const result = await plan();
    expect(result.notCaptured).toEqual([]);
    expect(result.files.map((f) => f.path)).not.toContain('_inaccessible_links.csv');
  });

  it('is reported when Canvas refuses access, so people know it is missing', async () => {
    mock.addFault({ path: '^/api/v1/courses/101/files', status: 403 });
    const result = await plan();
    expect(result.notCaptured).toEqual([
      expect.objectContaining({ source: 'Files', status: '403' }),
    ]);
  });
});

it('saves files attached to an announcement, which its text does not link to', async () => {
  const fetchMock = mockFetch(mock);
  const file = {
    id: 88,
    display_name: 'Session.pdf',
    url: `${ORIGIN}/files/88/download?verifier=x`,
    size: 5,
    'content-type': 'application/pdf',
  };
  const result = await planCourseExport({
    canvas: createCanvasClient({
      origin: ORIGIN,
      fetch: async (input, init) =>
        (input instanceof Request ? input.url : input.toString()).includes('only_announcements')
          ? Response.json([
              { id: 5, title: 'Recording', message: '<p>Hi</p>', attachments: [file] },
            ])
          : fetchMock(input, init),
      sleep: () => Promise.resolve(),
    }),
    origin: ORIGIN,
    courseId: '101',
    options: exportOptionsFrom({}, 'test'),
  });
  expect(result.files.map((f) => f.path)).toContain('Announcements/Recording/Session.pdf');
  const page = result.files.find((f) => f.path === 'Announcements/Recording.html');
  expect(page?.source.kind === 'text' && page.source.content).toContain('Recording/Session.pdf');
});

it("saves a student's quiz answers from the review page, and says what a New Quiz leaves in Canvas", async () => {
  const fetchMock = mockFetch(mock);
  const json = (body: unknown) => Promise.resolve(Response.json(body));
  const review = `<div id="questions"><div class="question"><div class="question_text">2 + 2?</div>
    <div class="answer selected_answer correct_answer"><div class="answer_text">Four</div></div></div></div>`;
  const result = await planCourseExport({
    canvas: createCanvasClient({
      origin: ORIGIN,
      fetch: (input, init) => {
        const { pathname } = new URL(input instanceof Request ? input.url : String(input));
        if (pathname.endsWith('/history'))
          return Promise.resolve(
            new Response(review, { headers: { 'content-type': 'text/html' } }),
          );
        if (/quizzes\/\d+\/submissions$/.test(pathname))
          return json({ quiz_submissions: [{ id: 9, kept_score: 1, attempt: 1 }] });
        if (pathname.endsWith('/courses/101/assignments'))
          return json([
            {
              id: 7,
              name: 'Unit test',
              submission_types: ['external_tool'],
              is_quiz_lti_assignment: true,
            },
          ]);
        if (pathname.endsWith('/assignments/7/submissions/self'))
          return json({
            submitted_at: '2026-10-01T10:00:00Z',
            score: 8,
            grade: '8',
            workflow_state: 'graded',
            attempt: 1,
            // Canvas leaves the grade out of the history when grades are posted by hand.
            submission_history: [{ attempt: 1, submitted_at: '2026-10-01T10:00:00Z', score: null }],
            submission_comments: [
              {
                author_name: 'Dr. Vos',
                comment: 'See attached',
                attachments: [{ id: 88, url: 'https://cdn.example/88', display_name: 'notes.pdf' }],
              },
            ],
          });
        return fetchMock(input, init);
      },
      sleep: () => Promise.resolve(),
    }),
    origin: ORIGIN,
    courseId: '101',
    options: exportOptionsFrom({}, 'test'),
  });
  const text = (path: string) => {
    const source = result.files.find((f) => f.path === path)?.source;
    return source?.kind === 'text' ? source.content : undefined;
  };
  expect(text('Quizzes/Week 3 quiz/Week 3 quiz.html')).toMatch(
    /Your result[\s\S]*2 \+ 2\?[\s\S]*✓ Four/,
  );
  expect(text('Submissions/Unit test/You.html')).toContain('<strong>Grade:</strong> 8 (8 /');
  expect(text('Submissions/Unit test/You.html')).toMatch(
    /href="[^"]*Comment - Dr. Vos - notes.pdf"/,
  );
  expect(result.notCaptured).toContainEqual(
    expect.objectContaining({ text: 'Unit test', status: 'new-quiz' }),
  );
});

it('saves every reply it can read, and says where the others are', async () => {
  const fetchMock = mockFetch(mock);
  const topic = (id: number, title: string, more = {}) => ({
    id,
    title,
    message: '<p>Hi</p>',
    ...more,
  });
  const picture =
    '<p>See <img src="https://school.instructure.com/users/7/files/70/preview?verifier=x"></p>';
  const answers: Record<string, unknown> = {
    '/api/v1/courses/101/discussion_topics': [
      topic(1, 'Anonymous questions', { discussion_subentry_count: 2 }),
      topic(2, 'Group work #1', {
        group_topic_children: [
          { id: 21, group_id: 5 },
          { id: 22, group_id: 6 },
        ],
      }),
    ],
    '/api/v1/users/self/groups': [{ id: 5, name: 'Team A' }],
    '/api/v1/groups/5/discussion_topics/21': topic(21, 'Group work #1', {
      discussion_subentry_count: 2,
    }),
    '/api/v1/groups/5/discussion_topics/21/view': {
      participants: [{ id: 7, display_name: 'Kim' }],
      view: [{ id: 1, user_id: 7, message: picture }],
      new_entries: [{ id: 2, parent_id: 1, user_id: 7, message: '<p>Just now</p>' }],
    },
    '/api/v1/files/70': {
      id: 70,
      url: 'https://cdn.example/70',
      display_name: 'shot.png',
      size: 3,
    },
  };
  const result = await planCourseExport({
    canvas: createCanvasClient({
      origin: ORIGIN,
      fetch: (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input.toString());
        if (url.searchParams.has('only_announcements'))
          return Promise.resolve(
            Response.json([topic(3, 'Exam', { discussion_subentry_count: 1 })]),
          );
        if (url.pathname.endsWith('/discussion_topics/3/view'))
          return Promise.resolve(
            Response.json({ view: [{ id: 9, user_id: 1, message: 'Which room?' }] }),
          );
        if (url.pathname.endsWith('/discussion_topics/1/view'))
          return Promise.resolve(new Response('{}', { status: 404 }));
        const answer = answers[url.pathname];
        return answer ? Promise.resolve(Response.json(answer)) : fetchMock(input, init);
      },
      sleep: () => Promise.resolve(),
    }),
    origin: ORIGIN,
    courseId: '101',
    options: exportOptionsFrom({}, 'test'),
  });
  const text = (path: string) => {
    const source = result.files.find((f) => f.path === path)?.source;
    return source?.kind === 'text' ? source.content : undefined;
  };
  expect(text('Announcements/Exam.html')).toContain('Which room?');
  expect(text('Discussions/Anonymous questions.html')).toContain('2 replies are only in Canvas');
  const group = text('Discussions/Group work #1.html');
  expect(group).toMatch(/Replies in Team A[\s\S]*Just now/);
  // The pasted picture opens offline.
  expect(group).toContain('src="../Extracted_Files/shot.png"');
  expect(result.notCaptured.filter((n) => n.status === 'replies')).toHaveLength(1);
});

it('follows links to pages when the Pages tab is hidden, the home page included', async () => {
  const fetchMock = mockFetch(mock);
  const page = (url: string, body: string) => ({ url, title: url, body });
  const link = (slug: string) => `<a href="${ORIGIN}/courses/101/pages/${slug}">x</a>`;
  const pages: Record<string, unknown> = {
    front_page: page('home', ''),
    'pages/home': page('home', link('schedule') + link('gone')),
    // Renamed in Canvas since it was linked.
    'pages/schedule': page('week-plan', link('home') + link('week%201')),
    'pages/week%201': page('week 1', 'Read this'),
  };
  const result = await planCourseExport({
    canvas: createCanvasClient({
      origin: ORIGIN,
      fetch: (input, init) => {
        const { pathname } = new URL(input instanceof Request ? input.url : input.toString());
        const path = pathname.replace('/api/v1/courses/101/', '');
        if (path in pages) return Promise.resolve(Response.json(pages[path]));
        if (/^pages/.test(path)) return Promise.resolve(new Response('{}', { status: 404 }));
        return fetchMock(input, init);
      },
      sleep: () => Promise.resolve(),
    }),
    origin: ORIGIN,
    courseId: '101',
    options: exportOptionsFrom({}, 'test'),
  });
  const saved = result.files.filter((f) => f.path.startsWith('Pages/'));
  expect(saved.map((f) => f.path).sort()).toEqual([
    'Pages/home.html',
    'Pages/week 1.html',
    'Pages/week-plan.html',
  ]);
  const home = saved.find((f) => f.path === 'Pages/home.html')!.source;
  expect(home.kind === 'text' && home.content).toContain('href="../Pages/week-plan.html"');
  expect(result.notCaptured).toContainEqual(
    expect.objectContaining({ source: 'home', text: 'gone', status: '404' }),
  );
});
