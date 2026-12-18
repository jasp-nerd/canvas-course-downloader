import { expect, it } from 'vitest';
import { joinTracks } from './join-tracks';

const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u64 = (n: number) => [...u32(Math.floor(n / 2 ** 32)), ...u32(n >>> 0)];
const box = (type: string, ...parts: number[][]) => {
  const body = parts.flat();
  return [...u32(8 + body.length), ...[...type].map((c) => c.charCodeAt(0)), ...body];
};
const full = (type: string, version: number, flags: number, ...parts: number[][]) =>
  box(type, [version, ...u32(flags).slice(1)], ...parts);
const zeros = (n: number) => Array<number>(n).fill(0);

/** A fragmented MP4 of one track, as Echo360 streams it, with pieces starting at these times. */
function file(id: number, timescale: number, starts: number[], mark: number) {
  const moov = box(
    'moov',
    full('mvhd', 0, 0, zeros(92), u32(id + 1)),
    box(
      'trak',
      full('tkhd', 0, 3, zeros(8), u32(id), zeros(68)),
      box('mdia', full('mdhd', 0, 0, zeros(8), u32(timescale), zeros(8))),
    ),
    box('mvex', full('trex', 0, 0, u32(id), zeros(16))),
  );
  const pieces = starts.flatMap((start, i) => [
    ...box(
      'moof',
      full('mfhd', 0, 0, u32(i + 1)),
      box('traf', full('tfhd', 0, 0x020000, u32(id)), full('tfdt', 1, 0, u64(start))),
    ),
    ...box('mdat', [mark, i]),
  ]);
  const bytes = new Uint8Array([...box('ftyp', [105, 115, 111, 109]), ...moov, ...pieces]);
  // In uneven pieces, as a download comes in.
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (let at = 0; at < bytes.length; at += 7) c.enqueue(bytes.slice(at, at + 7));
      c.close();
    },
  });
}

/** Top-level boxes, and inside the ones these tests look into. */
function walk(
  bytes: Uint8Array,
  at = 0,
  end = bytes.length,
): { type: string; at: number; size: number }[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  const out = [];
  while (at < end) {
    const size = v.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    out.push({ type, at, size });
    if (['moov', 'trak', 'mdia', 'mvex', 'moof', 'traf'].includes(type))
      out.push(...walk(bytes, at + 8, at + size));
    at += size;
  }
  return out;
}

it('joins a video and its sound into one file, the pieces in order of time', async () => {
  // Video in milliseconds, a piece every 2 s; sound at 48 kHz, a piece every second.
  const joined = joinTracks(
    file(1, 1000, [0, 2000, 4000], 86),
    file(1, 48000, [0, 48000, 96000, 144000], 65),
  );
  const bytes = new Uint8Array(await new Response(joined).arrayBuffer());
  const v = new DataView(bytes.buffer);
  const boxes = walk(bytes);
  const all = (type: string) => boxes.filter((b) => b.type === type);
  const field = (type: string, offset: number) => all(type).map((b) => v.getUint32(b.at + offset));

  const top = walk(bytes).filter((b) => !boxes.some((o) => o.at < b.at && b.at < o.at + o.size));
  expect(top.map((b) => b.type).slice(0, 4)).toEqual(['ftyp', 'moov', 'moof', 'mdat']);
  // One header with both tracks; the sound gets a number of its own.
  expect(field('tkhd', 20)).toEqual([1, 2]);
  expect(field('trex', 12)).toEqual([1, 2]);
  expect(field('mvhd', 12 + 92)).toEqual([3]);
  // Pieces by time (the video first when both start together), numbered anew.
  expect(all('mdat').map((b) => String.fromCharCode(bytes[b.at + 8]!) + bytes[b.at + 9])).toEqual([
    'V0',
    'A0',
    'A1',
    'V1',
    'A2',
    'A3',
    'V2',
  ]);
  expect(field('tfhd', 12)).toEqual([1, 2, 2, 1, 2, 2, 1]);
  expect(field('mfhd', 12)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

it('stops with an error on a file that is not one fragmented track', async () => {
  const broken = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new Uint8Array(box('ftyp', [1, 2, 3, 4])));
      c.close();
    },
  });
  await expect(
    new Response(joinTracks(broken, file(1, 1000, [0], 65))).arrayBuffer(),
  ).rejects.toThrow();
});
