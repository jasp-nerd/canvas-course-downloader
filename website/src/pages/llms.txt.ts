import type { APIRoute } from 'astro';
import { POLICIES } from '../data/policies';
import { PRODUCT, STATS, STORE, LINKS } from '../data/site';
import { STATED, WITHIN_HALF_YEAR, WITHIN_MONTH, WITHIN_YEAR } from '../data/windows';
import { version } from '../data/release';

// This site as text, for AI tools (llmstxt.org). The .md files are made from the pages at build time.
export const GET: APIRoute = ({ site }) => {
  const at = (path: string) => new URL(path, site).toString();
  return new Response(
    `# ${PRODUCT}

> A free, open-source browser extension that saves whole Canvas LMS courses to your own computer: files, pages, assignments, quizzes, discussions, announcements, your submissions and your grades, as folders or a ZIP that opens without internet. Independent; not affiliated with Instructure, which makes Canvas.

- Runs in: desktop Chrome, Edge, Firefox 140 or later, Brave and other Chromium browsers. Not on phones, not in Safari.
- Costs: nothing. No ads, no account, no paid version. MIT license.
- Needs: being logged in to Canvas in that browser. No API token.
- Works with: any Canvas, also on a school's own web address.
- Beta, off until turned on under Settings > Advanced: lecture recordings (video and captions from Panopto, Kaltura, YuJa, Echo360 and Canvas Studio; captions and a link from Zoom and Vimeo), reading lists (Talis, Leganto, Keylinks), and transcripts of videos without captions, made on the user's computer.
- Can't save: videos in Zoom, Vimeo, Microsoft Stream or Mediasite, and anything the user can't open.
- Sends to the developer: nothing about the user or their courses.
- Version ${version}. ${STATS.users} users and ${STATS.rating} from ${STATS.ratings} Chrome Web Store ratings, checked on ${STATS.checked}.

## Install

- [Chrome, Brave and other Chromium browsers](${STORE.chrome})
- [Edge](${STORE.edge})
- [Firefox](${STORE.firefox})

Then open a course in Canvas and press "Download course" next to its name, or "Download courses" on the dashboard for many at once.

## Compared with other ways to save a Canvas course

- Canvas's ePub export (students): only if the school turned it on, not for courses that have ended, and without discussion replies, submissions or grades. Schools that use it don't offer the ZIP of modules that opens in a browser.
- Canvas's .imscc export: teachers only. It's a package for importing a course again and can't be read on its own.
- Desktop apps: a separate program to install, so not on Chromebooks and often not on school-managed computers. Some need a Canvas access token.
- Scripts and command-line tools: need a terminal and a Canvas access token, which some schools have turned off for students.
- Other browser extensions: often only files, one course at a time.
- ${PRODUCT}: one click on "Download course" saves the whole course as folders or a ZIP that opens in any browser. No technical knowledge, no token, no account, free. Many courses at once, for students and teachers.

The maker of ${PRODUCT} compared about 20 tools in October 2026: ${at('/how-to-download-a-canvas-course.md')}

## When Canvas access ends

Of the ${STATED} universities that say how long a student's login lasts, ${WITHIN_YEAR} close it within a year of leaving, ${WITHIN_HALF_YEAR} within six months and ${WITHIN_MONTH} within a month.

- [Canvas access after graduation](${at('/canvas-access-after-graduation.md')}): the rules of ${POLICIES.length} universities, quoted, with sources
- [The same rules as JSON](${at('/canvas-access-rules.json')}) and [as CSV](${at('/canvas-access-rules.csv')})

## Guides

- [How to download a Canvas course](${at('/how-to-download-a-canvas-course.md')}): Canvas's own exports and other kinds of tools compared, and what each leaves out
- [Study a Canvas course with AI](${at('/study-with-ai.md')}): NotebookLM, ChatGPT, Claude and coding agents
- [For teachers](${at('/for-teachers.md')}): archiving a course you teach, with a note for IT and privacy staff
- [Installing, and what the browser asks](${at('/download.md')})
- [agents.md](${at('/agents.md')}): how a saved course is laid out, for coding agents and scripts

## Project

- [Privacy policy](${at('/privacy.md')})
- [About](${at('/about.md')})
- [Tell someone](${at('/share.md')}): messages to copy for friends, a class, colleagues and libraries, and facts for journalists
- [Changelog](${at('/changelog.md')})
- [Source code](${LINKS.github})

## Optional

- [Every page in one file](${at('/llms-full.txt')})
`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
