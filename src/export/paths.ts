/**
 * Relative link from a document in `fromFolder` (e.g. "Pages/", or "" for the
 * course root) to `toPath`, given from the course root.
 */
export function relativeHref(fromFolder: string, toPath: string): string {
  const depth = fromFolder.split('/').filter(Boolean).length;
  // Spaces work as they are; these three would end the path or be decoded.
  return '../'.repeat(depth) + toPath.replace(/[%#?]/g, encodeURIComponent);
}

/** A part of an address decoded, or as it is when it isn't valid encoding (a lone "%"). */
export function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
