// Reads only the sound out of an MP4, M4A or MOV file. A lecture recording is
// mostly picture, and letting the browser decode a whole one takes gigabytes of
// memory, so this finds the AAC audio in the file and hands it over in pieces
// the browser can decode on their own.

import { boxAt, fourcc } from '../media/mp4-box';

export interface AudioTrack {
  seconds: number;
  /** The sound between two times as an .aac file, starting a moment before `from`. */
  piece(from: number, to: number): Promise<{ data: ArrayBuffer; start: number } | null>;
}

/** The index of a long recording is a few MB; more than this isn't one we can read. */
const MAX_INDEX = 128 * 1024 * 1024;
/** Four days of sound in AAC packets; a file claiming more is broken. */
const MAX_PACKETS = 2 ** 24;

interface Box {
  type: string;
  /** Where its contents start and end. */
  start: number;
  end: number;
}

/** The boxes inside a part of the index. */
function boxes(view: DataView, from: number, to: number): Box[] {
  const found: Box[] = [];
  for (let at = from, box = boxAt(view, at, to); box; box = boxAt(view, at, to)) {
    found.push({ type: box.type, start: at + box.header, end: at + box.size });
    at += box.size;
  }
  return found;
}

/** The file's index ("moov"), which can be at the start or the end. */
async function readIndex(file: Blob): Promise<DataView | null> {
  for (let at = 0; at + 8 <= file.size;) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const box = boxAt(head, 0, file.size - at);
    if (!box) return null;
    if (box.type === 'moov') {
      if (box.size > MAX_INDEX) return null;
      return new DataView(await file.slice(at + box.header, at + box.size).arrayBuffer());
    }
    at += box.size;
  }
  return null;
}

/** Profile, sample rate and channels, as an .aac header writes them. */
interface AacConfig {
  profile: number;
  rate: number;
  channels: number;
}

/** Finds the AAC settings inside the sample description; null for other kinds of sound. */
function aacConfig(view: DataView, stsd: Box): AacConfig | null {
  for (let at = stsd.start; at + 8 < stsd.end; at++) {
    if (fourcc(view, at) !== 'esds') continue;
    // Nested descriptors, each a tag and a length of up to four bytes. 5 holds the settings.
    let p = at + 8;
    const skip: Record<number, number> = { 3: 3, 4: 13 };
    while (p < stsd.end) {
      const tag = view.getUint8(p++);
      while (p < stsd.end && view.getUint8(p) & 0x80) p++;
      p++;
      if (tag === 5) {
        if (p + 2 > stsd.end) return null;
        const bits = view.getUint16(p);
        let type = bits >> 11;
        const rate = (bits >> 7) & 15;
        const channels = (bits >> 3) & 15;
        // High-efficiency AAC is ordinary AAC with extra data that decoders find themselves.
        if (type === 5 || type === 29) type = 2;
        if (type < 1 || type > 4 || rate > 12 || channels < 1 || channels > 7) return null;
        return { profile: type - 1, rate, channels };
      }
      if (!(tag in skip)) return null;
      p += skip[tag]!;
    }
  }
  return null;
}

/** The first AAC sound track of an MP4 file, or null when it has none we can read. */
export async function readAudioTrack(file: Blob): Promise<AudioTrack | null> {
  const view = await readIndex(file);
  if (!view) return null;
  const inside = (box: Box | undefined, type: string) =>
    box && boxes(view, box.start, box.end).find((b) => b.type === type);
  for (const trak of boxes(view, 0, view.byteLength).filter((b) => b.type === 'trak')) {
    const mdia = inside(trak, 'mdia');
    const hdlr = inside(mdia, 'hdlr');
    const mdhd = inside(mdia, 'mdhd');
    if (!hdlr || !mdhd || fourcc(view, hdlr.start + 8) !== 'soun') continue;
    const stbl = inside(inside(mdia, 'minf'), 'stbl');
    const [stsd, stts, stsc, stsz] = ['stsd', 'stts', 'stsc', 'stsz'].map((t) => inside(stbl, t));
    const stco = inside(stbl, 'stco');
    const chunkTable = stco ?? inside(stbl, 'co64');
    if (!stsd || !stts || !stsc || !stsz || !chunkTable) continue;
    const config = aacConfig(view, stsd);
    if (!config) continue;

    // The index says how much follows; none of it may reach past its own box or the file.
    const holds = (box: Box, from: number, entries: number, size: number) =>
      box.start + from + entries * size <= box.end;
    const v1 = view.getUint8(mdhd.start) === 1;
    if (!holds(mdhd, v1 ? 24 : 16, 1, 0) || !holds(stts, 16, 1, 0) || !holds(stsz, 12, 1, 0))
      continue;
    const timescale = view.getUint32(mdhd.start + (v1 ? 20 : 12));
    const count = view.getUint32(stsz.start + 8);
    // Every AAC packet lasts as long as the first one.
    const packet = view.getUint32(stts.start + 12) / timescale;
    // A live recording keeps its packets outside the index.
    if (!count || !timescale || !(packet > 0)) continue;
    const sameSize = view.getUint32(stsz.start + 4);
    const chunks = view.getUint32(chunkTable.start + 4);
    const runs = view.getUint32(stsc.start + 4);
    if (
      count > MAX_PACKETS ||
      (sameSize ? count * sameSize > file.size : !holds(stsz, 12, count, 4)) ||
      !holds(chunkTable, 8, chunks, stco ? 4 : 8) ||
      !runs ||
      !holds(stsc, 8, runs, 12)
    )
      continue;
    const sizeOf = (i: number) => sameSize || view.getUint32(stsz.start + 12 + i * 4);

    // Where each packet is: packets sit in chunks, with the picture in between.
    const offsets = new Float64Array(count);
    let packetIndex = 0;
    let run = 0;
    let broken = false;
    for (let chunk = 0; chunk < chunks && packetIndex < count && !broken; chunk++) {
      while (run + 1 < runs && view.getUint32(stsc.start + 8 + (run + 1) * 12) <= chunk + 1) run++;
      let offset = stco
        ? view.getUint32(chunkTable.start + 8 + chunk * 4)
        : Number(view.getBigUint64(chunkTable.start + 8 + chunk * 8));
      const inChunk = view.getUint32(stsc.start + 8 + run * 12 + 4);
      for (let i = 0; i < inChunk && packetIndex < count; i++) {
        const size = sizeOf(packetIndex);
        // An .aac header has 13 bits for the length, header included.
        if (size + 7 > 0x1fff || offset + size > file.size) {
          broken = true;
          break;
        }
        offsets[packetIndex++] = offset;
        offset += size;
      }
    }
    // Packets the index leaves out, or puts outside the file: we can't trust the rest.
    if (broken || packetIndex < count) continue;

    return {
      seconds: count * packet,
      async piece(from, to) {
        const first = Math.max(0, Math.floor(from / packet) - 2);
        const last = Math.min(count, Math.ceil(to / packet));
        if (first >= last) return null;
        // Neighbouring packets are read together, and only they are read.
        const parts: Blob[] = [];
        let bytes = 0;
        for (let i = first; i < last;) {
          const start = offsets[i]!;
          let end = start;
          while (i < last && offsets[i] === end) end += sizeOf(i++);
          if (end === start) return null;
          parts.push(file.slice(start, end));
          bytes += end - start;
        }
        const packets = new Uint8Array(await new Blob(parts).arrayBuffer());
        if (packets.length !== bytes) return null;
        const out = new Uint8Array(bytes + (last - first) * 7);
        let read = 0;
        let write = 0;
        for (let i = first; i < last; i++) {
          const size = sizeOf(i);
          const length = size + 7;
          out.set(
            [
              0xff,
              0xf1,
              (config.profile << 6) | (config.rate << 2) | (config.channels >> 2),
              ((config.channels & 3) << 6) | (length >> 11),
              (length >> 3) & 0xff,
              ((length & 7) << 5) | 0x1f,
              0xfc,
            ],
            write,
          );
          out.set(packets.subarray(read, read + size), write + 7);
          read += size;
          write += length;
        }
        return { data: out.buffer, start: first * packet };
      },
    };
  }
  return null;
}
