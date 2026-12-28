// The boxes an MP4 file is made of: each a length, a four-letter type and what
// it holds, which is often more boxes.

export interface BoxHeader {
  type: string;
  /** The whole box, header included. */
  size: number;
  /** The header's length, where what the box holds starts. */
  header: number;
}

export const fourcc = (view: DataView, at: number) =>
  String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3),
  );

/** The header of the box at `at`, which has to end by `end`; null when it doesn't. */
export function boxAt(view: DataView, at: number, end: number): BoxHeader | null {
  if (at + 8 > Math.min(end, view.byteLength)) return null;
  let size = view.getUint32(at);
  let header = 8;
  if (size === 1) {
    // Larger than 4 GB: the length follows the type.
    if (at + 16 > Math.min(end, view.byteLength)) return null;
    size = Number(view.getBigUint64(at + 8));
    header = 16;
  } else if (size === 0) size = end - at; // To the end of the file.
  if (size < header || at + size > end) return null;
  return { type: fourcc(view, at + 4), size, header };
}
