import { expect, it } from 'vitest';
import type { SpokenWord } from '../speech/transcribe';
import { newCourseExport } from './context';
import { exportOptionsFrom } from './options';
import { addTranscripts } from './transcripts';
import type { RemoteEntry } from './types';

const video = (canvasId: string, name: string, folder = 'Files/'): RemoteEntry => ({
  kind: 'remote',
  url: `https://canvas.test/files/${canvasId}`,
  folder,
  name,
  size: 10,
  contentType: 'video/mp4',
  modifiedAt: '2026-01-01T00:00:00Z',
  canvasId,
});
const said = (text: string, from: number): SpokenWord[] =>
  text
    .split(' ')
    .map((word, i) => ({ word, start: from + i / 2, end: from + i / 2 + 0.4, probability: 1 }));

it('writes down videos without captions, and leaves the rest alone', async () => {
  const ctx = newCourseExport({
    origin: 'https://canvas.test',
    courseId: '1',
    courseName: 'Course',
    isTeacher: false,
    studentWork: true,
    options: exportOptionsFrom({}, '3.0.0'),
    canvas: {} as never,
  });
  ctx.entries.push(
    video('1', 'Week 1.mp4'),
    // Another video's, which only starts with the same name.
    { kind: 'text', folder: 'Files/', name: 'Week 1.part 2.en.srt', content: 'by a person' },
    video('2', 'Week 2.mp4'),
    { kind: 'text', folder: 'Files/', name: 'Week 2.en.srt', content: 'by a person' },
    video('3', 'Week 3.mp4'),
    video('4', 'My pitch.mp4', 'Submissions/Pitch/'),
  );
  const asked: string[] = [];
  await addTranscripts(
    ctx,
    (file) => {
      asked.push(file.name);
      const words = [...said('Welcome to <b> the course.', 0), ...said('Bye now.', 3661)];
      return Promise.resolve({ language: 'en', words });
    },
    {
      pages: true,
      onlyNew: { files: { 3: { size: 10, modifiedAt: '2026-01-01T00:00:00Z' } }, legacy: {} },
    },
  );
  expect(asked).toEqual(['Week 1.mp4']);
  const [captions, page] = ctx.entries.slice(6);
  expect(captions).toMatchObject({
    name: 'Week 1.en.srt',
    content:
      '1\n00:00:00,000 --> 00:00:02,400\nWelcome to <b> the course.\n\n2\n01:01:01,000 --> 01:01:01,900\nBye now.\n',
  });
  expect(page).toMatchObject({ name: 'Week 1 (transcript).html' });
  expect(page?.kind === 'document' && page.bodyHtml).toContain('<strong>1:01:01</strong> Bye now.');
  expect(page?.kind === 'document' && page.bodyHtml).toContain('&lt;b&gt;');
});
