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
