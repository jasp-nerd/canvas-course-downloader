// The overview page at the root of every export ("Open me - <Course>.html" and
// index.html): the course by module, everything else by kind, and what
// couldn't be saved and why. Plain HTML that works from a double-click, with
// no scripts at all.
import type { CourseExport, ModuleOutline } from '../engine/context';
import type { FoundIn, NotCaptured } from '../engine/types';
import { formatDate } from './format';

export interface CourseIndexInput {
  courseName: string;
  sourceUrl: string;
  savedAt: Date;
  version: string;
  outline: ModuleOutline[];
  /** Canvas URL → local path from the course root. */
  localPaths: Map<string, string>;
  /** Every path in the export, from the course root. */
  paths: string[];
  notCaptured: NotCaptured[];
  /** The Canvas page each linked file was on, by its path. */
  foundIn?: Map<string, FoundIn>;
  /** Files that were planned but couldn't be downloaded. */
  failed: { path: string; reason: string }[];
  /** A student's own grades. */
  grades?: CourseExport['grades'];
  /** Canvas URL of the page the course opens on, when that's a page. */
  home?: string;
  /** Tabs of the course menu that open another tool. */
  tools?: { name: string; url: string }[];
  /** Titles of generated pages by path, shown instead of file names. */
  titles?: Map<string, string>;
}

/** Why something wasn't saved, in plain words; the raw code stays in brackets. */
export function reasonText(reason: string): string {
  const words: Record<string, string> = {
    '401': 'No access',
    '403': 'No access',
    '404': 'Not found in Canvas',
    '500': 'Canvas had an error',
    '502': 'Canvas had an error',
    '503': 'Canvas was busy',
    locked: 'Locked for you in Canvas',
    'no-url': 'Canvas offers no download',
    replies: 'Canvas only shows these on its own page',
    'other-tool': "It's in another tool: open it there",
    'no-download': "This recording can't be downloaded: open it there",
    'only-transcript': "The video can't be downloaded: open it there. What's said in it is saved",
    archived: 'The tool has archived it: ask your teacher to restore it there',
    deleted: 'It was deleted there',
    'too-much-video': 'Too much video for one download: open it there',
    'new-quiz':
      "Canvas didn't give us this quiz. Open it in Canvas, which only works while the course is running",
    'no-media-sources': 'The video is still processing, or Canvas offers no download',
    transient: 'Connection problem',
    throttled: 'Canvas kept asking us to slow down',
    USER_CANCELED: 'The save window was closed',
    SKIPPED_AFTER_CANCEL: 'Not saved after a save window was closed',
    HELD_BY_BROWSER: 'Held by your browser until you allow it',
    NOT_A_FILE: 'Canvas sent a web page instead of the file. You may have been logged out',
    DOWNLOAD_STUCK: "Your browser didn't start the download",
    // The browser's own codes, when it downloads a file itself (saving as folders).
    SERVER_BAD_CONTENT: 'Not found in Canvas',
    SERVER_FORBIDDEN: 'No access',
    SERVER_UNAUTHORIZED: 'No access',
    SERVER_UNREACHABLE: 'Connection problem',
    SERVER_CONTENT_LENGTH_MISMATCH: 'The download was cut off',
    SERVER_NO_RANGE: 'The download was cut off',
    FILE_TOO_SHORT: 'The download was cut off',
    FILE_NO_SPACE: 'Your disk is full',
    FILE_TOO_LARGE: 'Too large for your disk',
    FILE_NAME_TOO_LONG: 'The file name or folder path is too long',
    FILE_ACCESS_DENIED: "Your computer didn't allow saving it there",
    FILE_VIRUS_INFECTED: 'Blocked by your antivirus',
    FILE_BLOCKED: 'Blocked by a policy on this computer',
    FILE_SECURITY_CHECK_FAILED: "Failed your browser's security check",
    USER_SHUTDOWN: 'Your browser closed during the download',
    CRASH: 'Your browser closed during the download',
    interrupted: 'The download was interrupted',
    // Any other code the browser has now or adds later.
    SERVER_: 'Canvas had an error',
    NETWORK_: 'Connection problem',
    FILE_: "Couldn't be written to your computer",
  };
  const code = /\d{3}/.exec(reason)?.[0];
  const family = /^(?:SERVER|NETWORK|FILE)_/.exec(reason)?.[0];
  const plain =
    (code ? words[code] : undefined) ?? words[reason] ?? (family ? words[family] : undefined);
  return plain ? `${plain} (${reason})` : reason;
}

/** Why a section, file or video isn't in the copy. */
export function whyNotSaved(n: Pick<NotCaptured, 'source' | 'text' | 'status'>): string {
  // A whole section that Canvas refuses is a menu item the teacher turned off.
  if (n.source === n.text && /^(401|403|404)$/.test(n.status))
    return `Turned off for students in this course. What other pages link to is saved (${n.status})`;
  return reasonText(n.status);
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const href = (path: string) => path.split('/').map(encodeURIComponent).join('/');
const link = (path: string, text: string) => `<a href="${href(path)}">${esc(text)}</a>`;
const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const stem = (name: string) => name.replace(/\.[^.]+$/, '');
const isPage = (path: string) => /\.(html|md)$/.test(path);
const HIDDEN = new Set(['index.html', 'styles.css', 'manifest.json']);

const SECTIONS: [folder: string, title: string, nested: boolean][] = [
  ['Pages/', 'Pages', false],
  ['Assignments/', 'Assignments', false],
  ['Announcements/', 'Announcements', false],
  ['Discussions/', 'Discussions', true],
  ['Quizzes/', 'Quizzes', true],
  ['Submissions/', 'Submissions', true],
  ['Groups/', 'Your groups', true],
  ['Files/', 'Files', true],
  ['Modules/', 'Files from modules', true],
  ['Extracted_Files/', 'Files linked in pages', true],
  ['Media/', 'Videos and audio', true],
  ['Recordings/', 'Lecture recordings', true],
  ['Reading lists/', 'Reading lists', false],
];

export function renderCourseIndex(input: CourseIndexInput): string {
  const titles = input.titles ?? new Map<string, string>();
  const label = (p: string) => titles.get(p) ?? (isPage(p) ? stem(fileName(p)) : fileName(p));
  const items = (paths: string[]) =>
    [...paths]
      .sort()
      .map((p) => `<li>${link(p, label(p))}</li>`)
      .join('');
  const list = (paths: string[]) => `<ul>${items(paths)}</ul>`;

  /** Files under `prefix` as nested lists by folder. */
  const tree = (paths: string[], prefix: string): string => {
    const below = paths.filter((p) => p.startsWith(prefix));
    const here = below.filter((p) => !p.slice(prefix.length).includes('/'));
    const folders = [
      ...new Set(
        below.filter((p) => !here.includes(p)).map((p) => p.slice(prefix.length).split('/')[0]!),
      ),
    ].sort();
    const nested = folders
      .map((f) => `<li class="folder">${esc(f)}${tree(below, `${prefix}${f}/`)}</li>`)
      .join('');
    return `<ul>${nested}${items(here)}</ul>`;
  };

  const failed = new Set(input.failed.map((f) => f.path));
  const saved = input.paths.filter((p) => !failed.has(p));
  const missing = input.notCaptured.length + input.failed.length;
  let body = `<h1>${esc(input.courseName)}</h1>
<p class="meta">Saved from <a href="${esc(input.sourceUrl)}">${esc(input.sourceUrl)}</a> on ${formatDate(input.savedAt.toISOString()).slice(0, 10)} with Canvas Course Downloader ${esc(input.version)}. Changes made in Canvas after that are not included.</p>`;
  if (missing) {
    body += `<p class="warn"><a href="#not-saved">${missing} ${missing === 1 ? 'item' : 'items'} could not be saved</a>. The list at the bottom says why.</p>`;
  }

  const home = input.home ? input.localPaths.get(input.home) : undefined;
  if (home) body += `<p><strong>${link(home, 'Course home page')}</strong></p>`;

  if (input.outline.length) {
    body += '<h2>Modules</h2>';
    for (const mod of input.outline) {
      body += `<h3>${esc(mod.name)}</h3><ul>`;
      for (const item of mod.items) {
        const local = item.url ? input.localPaths.get(item.url) : undefined;
        const at = item.indent ? ` style="margin-left:${item.indent * 1.5}em"` : '';
        if (item.type === 'SubHeader') body += `<li class="sub"${at}>${esc(item.title)}</li>`;
        else if (local && !failed.has(local)) {
          body += `<li${at}>${link(local, item.title)} <span class="kind">${esc(item.type)}</span></li>`;
        } else if (item.url) {
          body += `<li${at}><a href="${esc(item.url)}">${esc(item.title)}</a> <span class="kind">${item.type === 'ExternalUrl' ? 'link' : 'only in Canvas'}</span></li>`;
        } else
          body += `<li${at}>${esc(item.title)} <span class="kind">${esc(item.type)}</span></li>`;
      }
      body += '</ul>';
    }
  }

  const course = saved.filter(
    (p) => !p.includes('/') && !HIDDEN.has(p) && !p.startsWith('Open me - '),
  );
  if (course.length) body += `<h2>Course</h2>${list(course)}`;
  for (const [folder, title, nested] of SECTIONS) {
    // A recording's captions are for its video; the transcript page has the same words.
    const inSection = saved.filter((p) => p.startsWith(folder) && !/^Recordings\/.*\.srt$/.test(p));
    if (inSection.length)
      body += `<h2>${title}</h2>${nested ? tree(inSection, folder) : list(inSection)}`;
  }

  if (input.grades?.rows.length) {
    const round = (n: number) => String(Math.round(n * 100) / 100);
    const { total, rows } = input.grades;
    body += `<h2>Grades</h2>${total != null ? `<p>Total so far: <strong>${round(total)}%</strong></p>` : ''}<table><thead><tr><th>Assignment</th><th>Score</th><th></th></tr></thead><tbody>`;
    for (const row of rows) {
      const local = input.localPaths.get(row.url);
      const points = `${row.score != null ? round(row.score) : '–'}${row.points != null ? ` / ${round(row.points)}` : ''}`;
      // A pass/fail assignment is often worth 0 points: "0 / 0" would read as a failed one.
      let score = points;
      if (row.grade === 'complete') score = 'Complete';
      else if (row.grade === 'incomplete') score = 'Incomplete';
      else if (row.grade) score = `${row.grade} (${points})`;
      else if (row.score == null && !row.points) score = '–';
      const work = input.localPaths.get(`${row.url}/submissions/self`);
      body += `<tr><td>${local ? link(local, row.name) : esc(row.name)}</td><td>${work ? link(work, score) : esc(score)}</td><td>${esc(row.state)}</td></tr>`;
    }
    body += '</tbody></table>';
  }

  const tools = (input.tools ?? []).filter((t) => !input.localPaths.has(t.url));
  if (tools.length) {
    body += `<h2>In other tools</h2><p>These open from the course menu in Canvas. What's in them isn't part of this copy, so look through them while you still can.</p><ul>${tools.map((t) => `<li><a href="${esc(t.url)}">${esc(t.name)}</a></li>`).join('')}</ul>`;
  }

  if (missing) {
    body +=
      '<h2 id="not-saved">Not saved</h2><table><thead><tr><th>Where</th><th>What</th><th>Why</th></tr></thead><tbody>';
    for (const n of input.notCaptured) {
      body += `<tr><td>${n.page ? `<a href="${esc(n.page)}">${esc(n.source)}</a>` : esc(n.source)}</td><td><a href="${esc(n.url)}">${esc(n.text || n.url)}</a></td><td>${esc(whyNotSaved(n))}${n.sourceCourseId ? ` (linked from course ${esc(n.sourceCourseId)})` : ''}</td></tr>`;
    }
    for (const f of input.failed) {
      const on = input.foundIn?.get(f.path);
      body += `<tr><td>${on ? `<a href="${esc(on.url)}">${esc(on.label)}</a>` : 'Download'}</td><td>${esc(f.path)}</td><td>${esc(reasonText(f.reason))}</td></tr>`;
    }
    body += '</tbody></table>';
  }

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(input.courseName)}</title><link rel="stylesheet" href="styles.css">
<style>.meta{color:#556270}.warn{background:#fff4e5;border:1px solid #f0c37a;border-radius:6px;padding:8px 12px}.kind{color:#556270;font-size:.85em}.sub{list-style:none;font-weight:600;margin-top:.6em}.folder{list-style:none;font-weight:600}.folder ul{font-weight:400}</style>
</head><body>${body}</body></html>`;
}
