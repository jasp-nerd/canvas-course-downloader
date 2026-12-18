import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { files as mockFiles, findCourse, LINKING_COURSE } from '../../e2e/mock-canvas/data';
import { startMockCanvas, type MockCanvas } from '../../e2e/mock-canvas/server';
import { mockFetch } from '../../tests/support/mock-fetch';
import { createCanvasClient } from '../canvas/client';
import { exportOptionsFrom } from './options';
import { planCourseExport } from './plan';
import type { ExportPlan, PreviousExport } from './types';

const ORIGIN = 'https://school.instructure.com';
let mock: MockCanvas;
beforeAll(async () => {
  mock = await startMockCanvas();
});
afterAll(() => mock.close());

const plan = (onlyNew?: PreviousExport, courseId = '101') =>
  planCourseExport({
    canvas: createCanvasClient({
      origin: ORIGIN,
      fetch: mockFetch(mock),
      sleep: () => Promise.resolve(),
    }),
    origin: ORIGIN,
    courseId,
    options: exportOptionsFrom({}, 'test'),
    onlyNew,
  });

/** What an inventory would hold after saving every file in `p`. */
const savedFrom = (p: ExportPlan): PreviousExport['files'] =>
  Object.fromEntries(
    p.files.flatMap((f) =>
      f.source.kind === 'remote' && f.source.canvasId
        ? [
            [
              f.source.canvasId,
              { path: f.path, size: f.source.size, modifiedAt: f.source.modifiedAt },
            ],
          ]
        : [],
    ),
  );

const remote = (p: ExportPlan) => p.files.filter((f) => f.source.kind === 'remote');

describe('exporting only what is new', () => {
  it('skips every file saved before, but writes the documents again', async () => {
    const full = await plan();
    const again = await plan({ files: savedFrom(full), legacy: {} });
    expect(remote(full).length).toBe(24);
    expect(remote(again)).toEqual([]);
    expect(again.skippedUnchanged).toBe(24);
    expect(again.files.map((f) => f.path)).toContain('Pages/course-schedule.html');
    const manifest = JSON.parse(
      (again.files.find((f) => f.path === 'manifest.json')!.source as { content: string }).content,
    ) as {
      counts: { skippedIncremental: number };
    };
    expect(manifest.counts.skippedIncremental).toBe(24);
    // Nothing changed on Canvas: written again, but nothing to list as new.
    expect(again.files.filter((f) => f.news)).toEqual([]);
  });

  it('links pages to the files saved before when they share a folder, and to Canvas otherwise', async () => {
    const pages = (p: ExportPlan) =>
      p.files.flatMap((f) =>
        f.source.kind === 'text' && /^[A-Z]\w+\/.*\.html$/.test(f.path)
          ? [[f.path, f.source.content]]
          : [],
      );
    const linking = String(LINKING_COURSE);
    const full = await plan(undefined, linking);
    const files = savedFrom(full);
    for (const saved of Object.values(files)) saved.folder = true;
    expect(
      pages(await plan({ files, legacy: {}, inPlace: { date: '2026-12-18' } }, linking)),
    ).toEqual(pages(full));
    // Saved into a ZIP, or before 3.0.2, which didn't say where.
    for (const saved of Object.values(files)) delete saved.folder;
    expect(
      pages(await plan({ files, legacy: {}, inPlace: { date: '2026-12-18' } }, linking)),
    ).not.toEqual(pages(full));
  });

  it('never writes over a file saved into the folder before', async () => {
    const saved = savedFrom(await plan());
    for (const f of Object.values(saved)) f.folder = true;
    const lecture2 = saved['101003']!.path!;
    // Changed on Canvas; and a file whose first version a new file is named like.
    saved['101002'] = { ...saved['101002']!, size: 1 };
    saved['999'] = { ...saved['101003']!, path: 'Files/Lectures/x.pdf', earlier: [lecture2] };
    delete saved['101003'];
    const again = await plan({ files: saved, legacy: {}, inPlace: { date: '2026-12-18' } });
    expect(remote(again).map((f) => f.path)).toEqual([
      'Files/Lectures/Lecture 01 - What is psychology- (updated 2026-12-18).pdf',
      lecture2.replace('.pdf', ' (2).pdf'),
    ]);
  });

  it("flags what's new for the receipt: new and changed files, and documents Canvas changed since", async () => {
    const full = await plan();
    const saved = savedFrom(full);
    saved['101002'] = { ...saved['101002']!, size: 1 };
    delete saved['101003'];
    // Saved on 10 September: one announcement was posted after that.
    const again = await plan({ files: saved, legacy: {}, savedAt: Date.UTC(2026, 8, 10) });
    expect(again.files.filter((f) => f.news).map((f) => [f.path, f.news, f.title])).toEqual([
      ['Files/Lectures/Lecture 01 - What is psychology-.pdf', 'updated', undefined],
      ['Files/Lectures/Lecture 02 - Research methods.pdf', 'new', undefined],
      ['Announcements/Room change for Thursday.html', 'new', 'Room change for Thursday'],
    ]);
  });

  it('keeps a file that changed on Canvas and flags it', async () => {
    const full = await plan();
    const saved = savedFrom(full);
    saved['101002'] = { ...saved['101002']!, size: 1 };
    const again = await plan({ files: saved, legacy: {} });
    expect(
      remote(again).map((f) => [f.path, f.source.kind === 'remote' && f.source.changed]),
    ).toEqual([['Files/Lectures/Lecture 01 - What is psychology-.pdf', true]]);
  });

  it("recognises files v2 recorded by path, so updating to v3 doesn't download everything again", async () => {
    const full = await plan();
    const lecture = remote(full).find(
      (f) => f.path === 'Files/Lectures/Lecture 01 - What is psychology-.pdf',
    )!;
    // v2 stored Canvas's updated_at, which is later than modified_at on real Canvas.
    const canvasFile = mockFiles(findCourse(101)!, ORIGIN).find(
      (f) => f.display_name === 'Lecture 01 - What is psychology?.pdf',
    )!;
    const again = await plan({
      files: {},
      legacy: {
        // v2's key: the folder plus Canvas's display name, before any sanitizing.
        'Files/Lectures/Lecture 01 - What is psychology?.pdf': {
          m: String(canvasFile.updated_at),
          s: canvasFile.size,
        },
        'Files/Syllabus.pdf': 1_700_000_000_000,
      },
    });
    expect(remote(again).map((f) => f.path)).not.toContain(lecture.path);
    expect(remote(again).map((f) => f.path)).not.toContain('Files/Syllabus.pdf');
    expect(again.skippedUnchanged).toBe(2);
  });
});
