// The sample downloads as they are on disk, for the file window. All three are real exports of
// invented courses, made with the version in the stores; to refresh one, export it again and
// replace its folder in public/sample/ (and the test server's address with canvas.yourschool.edu).
import { readdirSync } from 'node:fs';
import path from 'node:path';

export interface Entry {
  name: string;
  /** "folder", or the file's extension. */
  kind: string;
  /** Address on the site, for files. */
  url?: string;
  children?: Entry[];
}

const ROOT = path.resolve('public/sample');
// The order Finder and Explorer use: case ignored, and "Lecture 2" before "Lecture 10".
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;

export function listing(dir: string): Entry[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .filter((d) => !d.name.startsWith('.'))
    .map((d): Entry => {
      const at = `${dir}/${d.name}`;
      if (d.isDirectory()) return { name: d.name, kind: 'folder', children: listing(at) };
      return { name: d.name, kind: d.name.split('.').pop()!.toLowerCase(), url: `/sample/${at.split('/').map(encodeURIComponent).join('/')}` };
    })
    .sort((a, b) => byName(a.name, b.name));
}

export const countFiles = (entries: Entry[]): number => entries.reduce((n, e) => n + (e.children ? countFiles(e.children) : 1), 0);
