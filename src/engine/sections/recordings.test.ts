import { expect, it } from 'vitest';
import type { CanvasClient } from '../../canvas/client';
import type { ToolPage } from '../../tools/page';
import { panopto } from '../../tools/panopto';
import { captionCues } from '../../tools/recording';
import { recordingAt } from '../../tools/read-recording';
import { newCourseExport } from '../context';
import { extractLinkedFiles } from '../linked';
import { exportOptionsFrom } from '../options';
import { lookUpTools } from '../tool-links';
import { exportRecordings } from './recordings';

const CANVAS = 'https://school.instructure.com';
const ID = 'aaaaaaaa-0000-0000-0000-00000000000';
const PANOPTO = 'https://school.hosted.panopto.com/Panopto/Pages';

it('knows what recording an address shows, also inside a Canvas launch', () => {
  const launch = (url: string) =>
    `${CANVAS}/courses/1/external_tools/retrieve?display=borderless&url=${encodeURIComponent(url)}`;
  const shown = (url: string) => {
    const at = recordingAt(url, CANVAS);
    return at && [at.service.name, ...Object.values(at.shown ?? {})];
  };
  expect(
    [
      `${PANOPTO}/Viewer.aspx?id=${ID}1`,
      launch(`https://school.cloud.panopto.eu/Panopto/LTI/LTI.aspx?custom_context_delivery=${ID}2`),
      `${PANOPTO}/Sessions/List.aspx?embedded=1#folderID=%22${ID}3%22`,
      `https://school.instructuremedia.com/embed/${ID}4`,
      'https://cdnapisec.kaltura.com/p/12345/embedPlaykitJs/uiconf_id/1?iframeembed=true&entry_id=1_ab12cd34',
      launch('https://12345.kaf.kaltura.com/browseandembed/index/media/entryid/0_ab12cd34/x/1'),
      'https://video.school.edu/media/t/1_ab12cd34',
      'https://school.yuja.com/V/Video?v=12&node=34&a=56',
      `https://echo360.org.uk/public/media/${ID}5`,
      `https://school.zoom.us/rec/share/${'x'.repeat(40)}.y`,
      'https://vimeo.com/123456789/ab12cd34ef',
    ].map(shown),
  ).toEqual([
    ['Panopto', `${ID}1`],
    ['Panopto', `${ID}2`],
    ['Panopto', `${ID}3`],
    ['Canvas Studio', `${ID}4`],
    ['Kaltura', '1_ab12cd34'],
    ['Kaltura', '0_ab12cd34'],
    ['Kaltura', '1_ab12cd34'],
    ['YuJa', '12/34/56'],
    ['Echo360', `${ID}5`],
    ['Zoom', `${'x'.repeat(40)}.y`],
    ['Vimeo', '123456789/ab12cd34ef'],
  ]);
  for (const other of [`${CANVAS}/courses/1/files/5`, 'https://www.youtube.com/watch?v=x', '#top'])
    expect(recordingAt(other)).toBeNull();
  // A link in course text that only looks like Canvas's launcher opens nothing.
  const lookalike = launch(`${PANOPTO}/Viewer.aspx?id=${ID}1`).replace(
    CANVAS,
    'https://elsewhere.example',
  );
  expect(recordingAt(lookalike, CANVAS)).toBeNull();
  expect(recordingAt(launch(`${PANOPTO}/Viewer.aspx?id=${ID}1`))).toBeNull();
  expect(recordingAt(launch(`${PANOPTO}/Viewer.aspx?id=${ID}1`), CANVAS)?.service.name).toBe(
    'Panopto',
  );
});

it('reads captions with and without hours, numbers and styles', () => {
  const srt =
    '1\r\n00:00:01,500 --> 00:00:03,000\r\n[Auto-generated transcript. x]\r\nHello <i>all</i>';
  const vtt =
    'WEBVTT\n\n01:02.000 --> 01:04.250 align:start\nSecond\nline\n\n01:00:00.000 --> 01:00:01.000\n';
  expect([...captionCues(srt), ...captionCues(vtt)]).toEqual([
    { word: 'Hello all', start: 1.5, end: 3 },
    { word: 'Second line', start: 62, end: 64.25 },
  ]);
});

it('saves captions always, and the video whenever Panopto has it as one file', async () => {
  const ctx = newCourseExport({
    origin: CANVAS,
    courseId: '1',
    courseName: 'Course',
    isTeacher: false,
    studentWork: true,
    options: exportOptionsFrom({}, 'test'),
    canvas: {} as CanvasClient,
  });
  const embed = (n: number) => `<iframe src="${PANOPTO}/Embed.aspx?id=${ID}${n}&amp;v=1"></iframe>`;
  await extractLinkedFiles(ctx, [1, 2, 3, 4].map(embed).join(''), {
    label: 'Page: Week 1',
    url: `${CANVAS}/courses/1/pages/week-1`,
  });

  // 1 and 2 share a name; 2 has no download button, but plays; 3 has nothing to save; 4 is closed.
  const visits: string[] = [];
  const page = {
    get url() {
      return new URL(visits.at(-1)!);
    },
    size: () => Promise.resolve(1000),
    get(request: string | { body: URLSearchParams }) {
      if (typeof request === 'string')
        return Promise.resolve('1\n00:00:00,000 --> 00:00:02,000\nWelcome\n');
      const n = request.body.get('deliveryId')!.at(-1)!;
      const delivery = {
        SessionName: n === '3' ? 'Lab' : 'Lecture',
        AvailableLanguages: n === '3' ? [] : [0],
        PodcastStreams: n === '2' ? [{}] : [],
      };
      const download = n === '1' ? 'https://school.hosted.panopto.com/Panopto/1.mp4' : null;
      return Promise.resolve(
        JSON.stringify(
          n === '4' ? { ErrorCode: 2 } : { DownloadUrl: download, Delivery: delivery },
        ),
      );
    },
  } as unknown as ToolPage;
  await exportRecordings(
    ctx,
    (url, read) => {
      visits.push(url);
      return read(page);
    },
    { pages: true },
  );

  expect(ctx.entries.map((e) => [e.kind, e.folder + e.name])).toEqual([
    ['remote', 'Recordings/Lecture.mp4'],
    ['text', 'Recordings/Lecture.en.srt'],
    ['document', 'Recordings/Lecture (transcript).html'],
    ['remote', 'Recordings/Lecture (2).mp4'],
    ['text', 'Recordings/Lecture (2).en.srt'],
    ['document', 'Recordings/Lecture (2) (transcript).html'],
  ]);
  const second = ctx.entries[3];
  expect(second?.kind === 'remote' && second.url).toBe(
    `https://school.hosted.panopto.com/Panopto/Podcast/Stream/${ID}2.mp4`,
  );
  expect(ctx.notCaptured.map((n) => [n.url.at(-5), n.status])).toEqual([
    ['4', 'other-tool'],
    ['3', 'no-download'],
  ]);
  // One visit reads all it can; only the closed one is tried by itself.
  expect(visits.length).toBe(2);
});

it('finds the recording behind a tool Canvas does not name, and saves one found twice once', async () => {
  // Canvas's launch page for an embed says which tool it opens, not which recording.
  const launchPage = `<title>Panopto Video</title><form action="https://school.cloud.panopto.eu/Panopto/lti/login"><input name="target_link_uri" value="https://school.cloud.panopto.eu/Panopto/LTI/LTI.aspx"></form>`;
  const ctx = newCourseExport({
    origin: CANVAS,
    courseId: '1',
    courseName: 'Course',
    isTeacher: false,
    studentWork: true,
    options: exportOptionsFrom({}, 'test'),
    canvas: { getHtml: () => Promise.resolve(launchPage) } as unknown as CanvasClient,
  });
  const embed = `${CANVAS}/courses/1/external_tools/retrieve?display=in_rce&resource_link_lookup_uuid=x`;
  // The module links the original, from the course this one was copied from.
  const copied = `${CANVAS}/courses/1/external_tools/retrieve?display=borderless&url=${encodeURIComponent(`https://school.cloud.panopto.eu/Panopto/LTI/LTI.aspx?custom_context_delivery=${ID}9`)}`;
  await extractLinkedFiles(ctx, `<iframe src="${embed}"></iframe><a href="${copied}">Week 1</a>`, {
    label: 'Page: Week 1',
    url: `${CANVAS}/courses/1/pages/week-1`,
  });
  await lookUpTools(ctx);

  // Both open the course's own copy, 1; the original, 9, isn't there for this course.
  const opened = new URL(`https://school.cloud.panopto.eu/Panopto/Pages/Embed.aspx?id=${ID}1`);
  const page = {
    url: opened,
    size: () => Promise.resolve(0),
    get(request: string | { body: URLSearchParams }) {
      if (typeof request === 'string')
        return Promise.resolve('1\n00:00:00,000 --> 00:00:02,000\nWelcome\n');
      const one = request.body.get('deliveryId')!.endsWith('1');
      return Promise.resolve(
        JSON.stringify(
          one
            ? { Delivery: { SessionName: 'Lecture', AvailableLanguages: [0] } }
            : { ErrorCode: 2 },
        ),
      );
    },
  } as unknown as ToolPage;
  await exportRecordings(ctx, (_, read) => read(page), { pages: true });

  expect(ctx.entries.map((e) => e.folder + e.name)).toEqual([
    'Recordings/Lecture.en.srt',
    'Recordings/Lecture (transcript).html',
  ]);
  expect(ctx.notCaptured.map((n) => n.status)).toEqual(['only-transcript']);
  // Both places in the course link to its transcript.
  const transcript = ctx.entries.find((e) => e.kind === 'document');
  expect(transcript?.kind === 'document' && transcript.transcriptOf).toEqual(
    expect.arrayContaining([copied, embed]),
  );
});

it("finds a course's own Panopto folder by the course's number", async () => {
  const folder = (n: number, course: string) =>
    `<a:FolderWithExternalContext><Id xmlns="p">${ID}${n}</Id><a:ExternalIds xmlns:b="s"><b:string>${course}</b:string></a:ExternalIds></a:FolderWithExternalContext>`;
  const find = (...folders: string[]) =>
    panopto.courseFolder!(
      {
        get: () => Promise.resolve(`<r xmlns:a="f">${folders.join('')}</r>`),
      } as unknown as ToolPage,
      '12',
    );
  expect(await find(folder(1, 'Canvas\\112'), folder(2, 'Canvas\\12'))).toBe(`${ID}2`);
  // Two Canvases that share a Panopto each have a course 12: a wrong one is worse than none.
  expect(await find(folder(1, 'Canvas\\12'), folder(2, 'Medicine\\12'))).toBeNull();
});
