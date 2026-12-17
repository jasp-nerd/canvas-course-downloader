// Joins a video and its sound into one MP4 that any player plays. Some tools
// (Echo360) stream the two as separate files, each a fragmented MP4 of one track:
// a header ("moov"), then pieces ("moof" with its "mdat"). Nothing is re-encoded:
// the two headers become one, and the pieces go in by time.
import { boxAt } from './mp4-box';

type Bytes = Uint8Array<ArrayBuffer>;
interface Box {
  type: string;
  /** The whole box, header included. */
  bytes: Bytes;
}
type Reader = ReturnType<typeof boxReader>;
interface Piece {
  moof: Bytes;
  mdat: Bytes;
  /** When it starts, in seconds; NaN when the tool doesn't say. */
  second: number;
}

/** A piece is seconds of video; anything this large isn't a fragmented MP4. */
const MAX_BOX = 256 * 1024 * 1024;
/** Boxes that only hold other boxes, down to the ones we change. */
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'mvex', 'moof', 'traf']);

const view = (b: Bytes) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const headerOf = (b: Bytes) => {
  const box = boxAt(view(b), 0, b.byteLength);
  if (!box) throw new Error('broken box');
  return box;
};
/** Where a full box's own fields start: after its header, version and flags. */
const fields = (b: Bytes) => headerOf(b).header + 4;
const version = (b: Bytes) => b[headerOf(b).header]!;
const flags = (b: Bytes) => view(b).getUint32(headerOf(b).header) & 0xffffff;

/** The boxes inside a container box. */
function children(container: Bytes): Box[] {
  const found: Box[] = [];
  const v = view(container);
  for (let at = headerOf(container).header; at < container.byteLength; ) {
    const box = boxAt(v, at, container.byteLength);
    if (!box) throw new Error('broken box');
    found.push({ type: box.type, bytes: container.subarray(at, at + box.size) });
    at += box.size;
  }
  return found;
}

/** Every box of a type, at any depth inside container boxes. */
function find(container: Bytes, type: string): Bytes[] {
  return children(container).flatMap((c) =>
    c.type === type ? [c.bytes] : CONTAINERS.has(c.type) ? find(c.bytes, type) : [],
  );
}

function makeBox(type: string, parts: Bytes[]): Bytes {
  const size = 8 + parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(size);
  view(out).setUint32(0, size);
  out.set(new TextEncoder().encode(type), 4);
  let at = 8;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

/** Reads one top-level box after another from a stream. */
function boxReader(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let held = 0;
  /** Reads until at least `bytes` are held; false when the stream ends first. */
  const fill = async (bytes: number) => {
    while (held < bytes) {
      const { done, value } = await reader.read();
      if (done) return false;
      chunks.push(value);
      held += value.byteLength;
    }
    return true;
  };
  /** A copy of the first `bytes` held, which are let go of when `consume`. */
  const copy = (bytes: number, consume: boolean): Bytes => {
    const out = new Uint8Array(bytes);
    for (let at = 0, i = 0; at < bytes; ) {
      const chunk = consume ? chunks[0]! : chunks[i++]!;
      const part = chunk.subarray(0, bytes - at);
      out.set(part, at);
      at += part.byteLength;
      if (!consume) continue;
      if (part.byteLength < chunk.byteLength) chunks[0] = chunk.subarray(part.byteLength);
      else chunks.shift();
      held -= part.byteLength;
    }
    return out;
  };
  return {
    async next(): Promise<Box | null> {
      if (!(await fill(8))) {
        if (held) throw new Error('file broke off');
        return null;
      }
      // A larger box's length follows its type; the last box can be shorter than that.
      await fill(16);
      const head = copy(Math.min(held, 16), false);
      const box = boxAt(view(head), 0, Number.MAX_SAFE_INTEGER);
      // A box "to the end of the file" (length 0) can't be read as the file streams.
      if (!box || view(head).getUint32(0) === 0) throw new Error('broken box');
      if (box.size > MAX_BOX) throw new Error('box too large');
      if (!(await fill(box.size))) throw new Error('file broke off');
      return { type: box.type, bytes: copy(box.size, true) };
    },
    cancel: () => reader.cancel().catch(() => {}),
  };
}

/** A track's number and how many of its time units make a second. */
function trackOf(trak: Bytes) {
  const tkhd = find(trak, 'tkhd')[0];
  const mdhd = find(trak, 'mdhd')[0];
  if (!tkhd || !mdhd) throw new Error('no track');
  // Both start with two times, 32 bits each or 64 in version 1.
  const after = (b: Bytes) => fields(b) + (version(b) === 1 ? 16 : 8);
  return {
    id: view(tkhd).getUint32(after(tkhd)),
    timescale: view(mdhd).getUint32(after(mdhd)),
    renumber: (id: number) => view(tkhd).setUint32(after(tkhd), id),
  };
}

/** A file's opening boxes up to its header, and its one track. */
async function opening(file: Reader) {
  const before: Box[] = [];
  for (let next = await file.next(); next; next = await file.next()) {
    if (next.type !== 'moov') {
      before.push(next);
      continue;
    }
    const traks = find(next.bytes, 'trak');
    if (traks.length !== 1) throw new Error('not one track');
    return { before, moov: next.bytes, trak: traks[0]!, track: trackOf(traks[0]!) };
  }
  throw new Error('no header');
}

/** The next piece of a track, or null after the last one. */
async function nextPiece(file: Reader, timescale: number): Promise<Piece | null> {
  for (let next = await file.next(); next; next = await file.next()) {
    // Indexes ("sidx") point into the old file: they're left out.
    if (next.type !== 'moof') continue;
    const mdat = await file.next();
    if (mdat?.type !== 'mdat') throw new Error('no data');
    // Flag 1: where its data is, counted from the start of the old file.
    if (find(next.bytes, 'tfhd').some((tfhd) => flags(tfhd) & 1)) throw new Error('absolute');
    const tfdt = find(next.bytes, 'tfdt')[0];
    const start = !tfdt
      ? Number.NaN
      : version(tfdt) === 1
        ? Number(view(tfdt).getBigUint64(fields(tfdt)))
        : view(tfdt).getUint32(fields(tfdt));
    return { moof: next.bytes, mdat: mdat.bytes, second: start / timescale };
  }
  return null;
}

/**
 * One MP4 with the picture of `video` and the sound of `sound`. It errors partway
 * when a file isn't what tools stream, which saving reports as a broken-off file.
 */
export function joinTracks(
  video: ReadableStream<Uint8Array>,
  sound: ReadableStream<Uint8Array>,
): ReadableStream<Bytes> {
  const files = [boxReader(video), boxReader(sound)] as const;
  const timescales = [0, 0];
  const next: (Piece | null)[] = [null, null];
  let soundId = 0;
  let sequence = 0;
  const cancel = () => files.forEach((f) => void f.cancel());
  const failed = (controller: ReadableStreamDefaultController, error: unknown) => {
    cancel();
    controller.error(error);
  };

  return new ReadableStream<Bytes>({
    async start(controller) {
      try {
        const picture = await opening(files[0]);
        const audio = await opening(files[1]);
        soundId = picture.track.id + 1;
        audio.track.renumber(soundId);
        const trex = find(audio.moov, 'trex')[0];
        if (!trex) throw new Error('not fragmented');
        view(trex).setUint32(fields(trex), soundId);

        const moov = children(picture.moov).flatMap(({ type, bytes }) => {
          if (type === 'mvhd') {
            // The number a track added next would get, after the rate, volume and matrix.
            view(bytes).setUint32(fields(bytes) + (version(bytes) === 1 ? 104 : 92), soundId + 1);
          }
          if (type === 'trak') return [bytes, audio.trak];
          if (type === 'mvex') return [makeBox('mvex', [...children(bytes).map((c) => c.bytes), trex])];
          return [bytes];
        });
        for (const box of picture.before) if (box.type === 'ftyp') controller.enqueue(box.bytes);
        controller.enqueue(makeBox('moov', moov));

        timescales[0] = picture.track.timescale;
        timescales[1] = audio.track.timescale;
        next[0] = await nextPiece(files[0], timescales[0]);
        next[1] = await nextPiece(files[1], timescales[1]);
      } catch (error) {
        failed(controller, error);
      }
    },
    async pull(controller) {
      try {
        const [a, b] = next;
        if (!a && !b) return controller.close();
        // By time, the picture first when both start together. A tool that
        // leaves the times out gets one of each in turn.
        const timed = a && b && !Number.isNaN(a.second) && !Number.isNaN(b.second);
        const which = !b ? 0 : !a ? 1 : timed ? Number(b.second < a.second) : sequence % 2;
        const piece = next[which]!;
        if (which === 1)
          for (const tfhd of find(piece.moof, 'tfhd')) view(tfhd).setUint32(fields(tfhd), soundId);
        // Pieces are numbered in the order they come.
        const mfhd = find(piece.moof, 'mfhd')[0];
        if (mfhd) view(mfhd).setUint32(fields(mfhd), ++sequence);
        controller.enqueue(piece.moof);
        controller.enqueue(piece.mdat);
        next[which] = await nextPiece(files[which]!, timescales[which]!);
      } catch (error) {
        failed(controller, error);
      }
    },
    cancel,
  });
}
