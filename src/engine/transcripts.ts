// Transcripts for videos and recordings that came without captions, written by
// the speech model in the extension. Made before files get their names, so a
// study pack can put what's said in a lecture with the rest of its module.
import { renderSrt, transcriptParagraphs } from '../export/transcript';
import type { Transcript } from '../speech/transcribe';
import { addDocument, courseUrl, type CourseExport } from './context';
import { keepsFile } from './options';
import { escapeHtml } from './render';
import type { PreviousExport, RemoteEntry } from './types';
import { fileChanged } from '../storage/inventory';

/** Fetches a file and writes down what's said in it; null when that isn't possible. */
export type WriteTranscript = (
  file: { url: string; name: string },
  place: { course: string; number: number; of: number },
) => Promise<Transcript | null>;

const SPOKEN = /\.(mp4|m4v|mov|m4a|mp3|wav|webm|ogg)$/i;
/** What teachers share. Recordings in submissions, discussions and groups are students' own. */
const COURSE_FOLDERS =
  /^(Files|Media|Recordings|Extracted_Files|Modules|Assignments|Announcements)\//;
/** Bigger recordings take too long to fetch twice and too much room to work on. */
const MAX_BYTES = 2 * 1024 ** 3;

/** A transcript as a page: paragraphs with the time they start. */
export const transcriptHtml = (spoken: { time: string; text: string }[]) =>
  spoken.map((p) => `<p><strong>${p.time}</strong> ${escapeHtml(p.text)}</p>`).join('\n');

export async function addTranscripts(
  ctx: CourseExport,
  write: WriteTranscript,
  { pages, onlyNew }: { pages: boolean; onlyNew?: PreviousExport | undefined },
): Promise<void> {
  const stem = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');
  const captions = ctx.entries.filter((e) => e.kind === 'text' && e.name.endsWith('.srt'));
  const hasCaptions = (video: RemoteEntry) =>
    captions.some((c) => c.folder === video.folder && c.name.startsWith(`${stem(video.name)}.`));
  const savedBefore = (video: RemoteEntry) => {
    const saved = video.canvasId ? onlyNew?.files[video.canvasId] : undefined;
    return saved !== undefined && !fileChanged(saved, video);
  };
  const videos = ctx.entries.filter(
    (e): e is RemoteEntry =>
      e.kind === 'remote' &&
      SPOKEN.test(e.name) &&
      COURSE_FOLDERS.test(e.folder) &&
      e.size <= MAX_BYTES &&
      keepsFile(ctx.options, e) &&
      !hasCaptions(e) &&
      !savedBefore(e),
  );
  for (const [i, video] of videos.entries()) {
    const transcript = await write(video, {
      course: ctx.courseName,
      number: i + 1,
      of: videos.length,
    });
    if (!transcript) continue;
    const name = stem(video.name);
    const spoken = transcriptParagraphs(transcript.words);
    ctx.entries.push({
      kind: 'text',
      folder: video.folder,
      name: `${name}.${transcript.language || 'und'}.srt`,
      content: renderSrt(transcript.words),
      spoken,
      automatic: true,
      shownOn: video.shownOn ?? (video.foundIn ? [video.foundIn.url] : []),
    });
    if (!pages) continue;
    addDocument(ctx, {
      folder: video.folder,
      stem: `${name} (transcript)`,
      title: `${name} (transcript)`,
      transcriptOf: [
        ...(video.mediaKeys ?? []),
        ...(video.canvasId ? [courseUrl(ctx, `files/${video.canvasId}`)] : []),
      ],
      bodyHtml: `<p><em>Written down automatically from the recording, so names and technical terms can be wrong.</em></p>\n${transcriptHtml(spoken)}`,
    });
  }
}
