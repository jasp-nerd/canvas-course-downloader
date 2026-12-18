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
async function* chunksOf<T>(stream: ReadableStream<T>): AsyncGenerator<T, void> {
  const reader = stream.getReader();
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

/** A file's stream that ends where it breaks off, as an error would break the whole ZIP. */
function untilBroken(
  stream: ReadableStream<Uint8Array>,
  onBreak: () => void,
): ReadableStream<Uint8Array> {
  const reader = stream.getReader();
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch {
        onBreak();
        controller.close();
      }
    },
    cancel: (reason) => reader.cancel(reason),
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
  const failures: SinkFailure[] = [];
  const done = makeZip(chunksOf(entries.readable), { buffersAreUTF8: true }).pipeTo(destination);
  // An archive that stopped (a full disk) takes no more entries: writes fail instead of waiting.
  const stopped = done.then(() => Promise.reject(new Error('The ZIP is closed')));
  stopped.catch(() => {});

  return {
    ordered: true,
    write: (name, body, info) => {
      const input = ArrayBuffer.isView(body)
        ? body
        : untilBroken(body, () => failures.push({ path: name, reason: 'FILE_TOO_SHORT' }));
      return Promise.race([
        writer.write({ name, input, lastModified: info.lastModified }),
        stopped,
      ]);
    },
    // A file breaks off while the archive reads it, which can be after its write.
    settle: () => Promise.resolve(failures.splice(0)),
    async close() {
      await writer.close();
      await done;
      return failures.splice(0);
    },
    async abort(reason) {
      await writer.abort(reason).catch(() => {});
      await done.catch(() => {});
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
