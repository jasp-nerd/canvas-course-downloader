import { afterEach, expect, it } from 'vitest';
import { blobCollector, zipSink } from './zip';

const iterate = Object.getOwnPropertyDescriptor(ReadableStream.prototype, Symbol.asyncIterator)!;
afterEach(
  () => void Object.defineProperty(ReadableStream.prototype, Symbol.asyncIterator, iterate),
);

// Chrome before 124 (old laptops, managed school computers): every ZIP failed there in 3.0.1.
it('writes a ZIP in browsers where streams are not iterable', async () => {
  Reflect.deleteProperty(ReadableStream.prototype, Symbol.asyncIterator);
  const { stream, blob } = blobCollector();
  const sink = zipSink(stream);
  await sink.write('a.txt', new TextEncoder().encode('hello'), {});
  await sink.write('b.txt', new Response('streamed').body!, {});
  await sink.close();
  const bytes = new Uint8Array(await (await blob).arrayBuffer());
  const text = new TextDecoder('latin1').decode(bytes);
  expect(text.startsWith('PK')).toBe(true);
  expect(text).toContain('a.txt');
  expect(text).toContain('streamed');
});

it('keeps the ZIP whole when a file breaks off partway, and reports that file', async () => {
  const { stream, blob } = blobCollector();
  const sink = zipSink(stream);
  let reads = 0;
  const breaking = new ReadableStream<Uint8Array>({
    pull(c) {
      if (reads++) throw new TypeError('network error');
      c.enqueue(new TextEncoder().encode('first part'));
    },
  });
  await sink.write('lecture.mp4', breaking, {});
  await sink.write('after.txt', new TextEncoder().encode('still here'), {});
  expect(await sink.close()).toEqual([{ path: 'lecture.mp4', reason: 'FILE_TOO_SHORT' }]);
  const text = new TextDecoder('latin1').decode(await (await blob).arrayBuffer());
  expect(text).toContain('first part');
  expect(text).toContain('still here');
});

it('stops taking files when the disk is full, instead of waiting forever', async () => {
  const full = new WritableStream<Uint8Array>({
    write: () => Promise.reject(new DOMException('No space left', 'QuotaExceededError')),
  });
  const sink = zipSink(full);
  // One after another, as the runner writes: the first is taken before the disk says no.
  const outcomes = [];
  for (const name of ['a.mp4', 'b.mp4', 'c.mp4'])
    outcomes.push(
      await sink.write(name, new Response('x'.repeat(100_000)).body!, {}).then(
        () => 'taken',
        () => 'refused',
      ),
    );
  expect(outcomes.slice(1)).toEqual(['refused', 'refused']);
  await sink.abort(new Error('stopped'));
}, 2000);
