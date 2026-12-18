// Transcripts during a download: fetches a video, has it written down, and
// keeps the video for a moment so saving it doesn't fetch it again.
import { CanvasError, type CanvasClient, type FileRoute } from '../canvas/client';
import {
  createTranscriber,
  SpeechModelError,
  type Transcriber,
  type Transcript,
} from '../speech/transcribe';

/** Videos held for saving, all together. Browsers keep big ones on disk, not in memory. */
const KEEP_MAX_BYTES = 1024 ** 3;

/** `stop` ends the whole download, `skip` only the waiting for transcripts. */
export function createTranscripts(stop: AbortSignal, skip: AbortSignal | undefined) {
  const ended = new AbortController();
  for (const signal of [stop, skip]) {
    if (signal?.aborted) ended.abort();
    signal?.addEventListener('abort', () => ended.abort());
  }
  let transcriber: Transcriber | undefined;
  // Nothing more is written down after that, so pieces under way needn't be waited for.
  ended.signal.addEventListener('abort', () => transcriber?.close(), { once: true });
  let kept = new Map<string, Blob>();
  let keptBytes = 0;
  /** Of the speech model, in a row: one says little, two mean it doesn't work in this browser. */
  let failures = 0;

  return {
    async write(
      canvas: CanvasClient,
      file: { url: string; name: string; route?: FileRoute | undefined },
      onProgress: (done: number) => void,
    ): Promise<Transcript | null> {
      if (ended.signal.aborted || failures > 1) return null;
      let video: Blob;
      try {
        const response = await canvas.download(file.url, file.route);
        const type = response.headers.get('content-type') ?? '';
        if (!response.body || type.startsWith('text/html')) {
          void response.body?.cancel().catch(() => {});
          return null;
        }
        // Through a pipe, because only that can be stopped halfway.
        const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>(), {
          signal: ended.signal,
        });
        video = await new Response(body, { headers: { 'content-type': type } }).blob();
      } catch (error) {
        if (stop.aborted) throw new CanvasError('aborted', file.url);
        if (error instanceof CanvasError && error.kind === 'session') throw error;
        return null; // Saving it tries again, and says what's wrong.
      }
      if (keptBytes + video.size <= KEEP_MAX_BYTES) {
        kept.set(file.url, video);
        keptBytes += video.size;
      }
      try {
        transcriber ??= createTranscriber();
        const transcript = await transcriber.transcribe(video, file.name, {
          signal: ended.signal,
          onProgress,
        });
        failures = 0;
        return transcript;
      } catch (error) {
        // A video whose sound can't be read says nothing about the next one.
        if (error instanceof SpeechModelError) failures++;
        return null;
      }
    },
    /** The client to save files with: hands out a video once from here, the rest from Canvas. */
    reuse: (canvas: CanvasClient): CanvasClient => ({
      ...canvas,
      download(url, ...rest) {
        const video = kept.get(url);
        if (!video) return canvas.download(url, ...rest);
        kept.delete(url);
        keptBytes -= video.size;
        return Promise.resolve(new Response(video));
      },
    }),
    /** After a course: lets go of videos that weren't saved. */
    forget() {
      kept = new Map();
      keptBytes = 0;
    },
    close: () => transcriber?.close(),
  };
}
