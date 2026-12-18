import { makeZip } from 'client-zip';
import type { FileSink, SinkFailure } from './types';

interface ZipInput {
  name: string;
  input: ReadableStream<Uint8Array> | Uint8Array;
  lastModified?: Date;
}

/**
 * The stream's chunks one by one. client-zip would iterate the stream itself, but
 * Chrome only made streams iterable in 124: before that every ZIP failed with
 * "... is not a function", and old laptops and school computers do run older versions.
 */
async function* chunksOf<T>(reader: ReadableStreamDefaultReader<T>): AsyncGenerator<T, void> {
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

/** Stops a file the archive is reading, which also stops its download. */
type Stop = (reason: unknown) => void;

/**
 * A file's stream that ends where it breaks off, as an error would break the whole
 * ZIP. While it's being read it's in `reading`, to be stopped from outside.
 */
function untilBroken(
  stream: ReadableStream<Uint8Array>,
  onBreak: () => void,
  reading: Set<Stop>,
): ReadableStream<Uint8Array> {
  const reader = stream.getReader();
  const stop: Stop = (reason) => {
    reading.delete(stop);
    void reader.cancel(reason).catch(() => {});
  };
  reading.add(stop);
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (!done) return controller.enqueue(value);
      } catch {
        onBreak();
      }
      reading.delete(stop);
      controller.close();
    },
    cancel: (reason) => stop(reason),
  });
}

/**
 * A streaming ZIP written to `destination` (a file on disk, or a collector for a
 * Blob). Nothing is buffered between the runner and client-zip, so a write
 * resolves only when the archive takes the entry: the runner can't run ahead
 * of the disk. A file that breaks off is kept as far as it came, and reported.
 */
export function zipSink(destination: WritableStream<Uint8Array>): FileSink {
  const entries = new TransformStream<ZipInput, ZipInput>(
    undefined,
    { highWaterMark: 0 },
    { highWaterMark: 0 },
  );
  const writer = entries.writable.getWriter();
  const reader = entries.readable.getReader();
  const failures: SinkFailure[] = [];
  const reading = new Set<Stop>();

  // A destination that fails (a full disk) stops everything at once. Waiting for the
  // archive to notice would wait for its next entry, which waits for the archive.
  let fail!: (error: unknown) => void;
  const broken = new Promise<never>((_, reject) => (fail = reject));
  broken.catch(() => {});
  const out = destination.getWriter();
  const watched = new WritableStream<Uint8Array>({
    write: (chunk) =>
      out.write(chunk).catch((error: unknown) => {
        fail(error);
        void reader.cancel(error).catch(() => {});
        for (const stop of reading) stop(error);
        throw error;
      }),
    close: () => out.close(),
    abort: (reason) => out.abort(reason),
  });
  const ended = Promise.race([
    makeZip(chunksOf(reader), { buffersAreUTF8: true }).pipeTo(watched),
    broken,
  ]);
  // An archive that stopped takes no more entries: writes fail instead of waiting.
  const stopped = ended.then(() => Promise.reject(new Error('The ZIP is closed')));
  stopped.catch(() => {});

  return {
    ordered: true,
    write: (name, body, info) => {
      const input = ArrayBuffer.isView(body)
        ? body
        : untilBroken(body, () => failures.push({ path: name, reason: 'FILE_TOO_SHORT' }), reading);
      return Promise.race([
        writer.write({ name, input, lastModified: info.lastModified }),
        stopped,
      ]).catch((error: unknown) => {
        // Not taken, so not read: its download stops too.
        if (!ArrayBuffer.isView(input)) void input.cancel(error).catch(() => {});
        throw error;
      });
    },
    // A file breaks off while the archive reads it, which can be after its write.
    settle: () => Promise.resolve(failures.splice(0)),
    async close() {
      await writer.close();
      await ended;
      return failures.splice(0);
    },
    async abort(reason) {
      await writer.abort(reason).catch(() => {});
      await ended.catch(() => {});
    },
  };
}

const PART_BYTES = 32 * 1024 * 1024;

/** A WritableStream that collects everything and hands back one Blob. */
export function blobCollector(type = 'application/zip'): {
  stream: WritableStream<Uint8Array>;
  blob: Promise<Blob>;
} {
  const parts: Blob[] = [];
  let chunks: Uint8Array[] = [];
  let bytes = 0;
  // Browsers keep big Blobs on disk, but loose chunks in memory, and lectures are big.
  const pack = () => {
    parts.push(new Blob(chunks as BlobPart[]));
    chunks = [];
    bytes = 0;
  };
  let resolveBlob!: (b: Blob) => void;
  const blob = new Promise<Blob>((r) => (resolveBlob = r));
  const stream = new WritableStream<Uint8Array>({
    write(chunk) {
      chunks.push(chunk);
      bytes += chunk.byteLength;
      if (bytes > PART_BYTES) pack();
    },
    close() {
      pack();
      resolveBlob(new Blob(parts, { type }));
    },
  });
  return { stream, blob };
}
