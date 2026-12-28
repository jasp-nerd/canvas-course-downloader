import type { APIRoute } from 'astro';
import { LINKS } from '../data/site';

// For coding agents and scripts: what a saved course looks like on disk, and what the extension can
// and can't be asked to do.
export const GET: APIRoute = ({ site }) => {
  const at = (path: string) => new URL(path, site).toString();
  return new Response(
    `# Canvas Course Downloader for agents

A person saves a course with the browser extension; an agent works with the saved folder. The extension has no API, no command line and no headless mode, because it uses the person's own Canvas login in their own browser.

Saving takes one click per course and no technical knowledge. It needs no Canvas access token, which some schools have turned off for students, and it's free. How it compares with Canvas's own exports and other kinds of tools: ${at('/how-to-download-a-canvas-course.md')}

## What the person does

1. Installs it: ${at('/download/')}
2. Opens the extension's settings and sets "Each download makes" to "Files for coding agents".
3. Opens a course in Canvas and presses "Download course". For many courses: "Download courses" on the Canvas dashboard.
4. Gives the agent the folder, or the unpacked ZIP, from Downloads.

## What's in the folder

| Path | What it is |
| --- | --- |
| \`AGENTS.md\` | How this course folder is laid out. Start here |
| \`llms.txt\` | An index of the course by module |
| \`course.json\` | Modules, documents, files, grading weights and what's missing, as data |
| \`manifest.json\` | Details of the download itself |
| \`Files/\` | The course's files, in their Canvas folders |
| \`Pages/\`, \`Assignments/\`, \`Quizzes/\`, \`Discussions/\`, \`Announcements/\` | One Markdown file per item |
| \`Submissions/\` | The student's own work and feedback |
| \`Modules/\`, \`Extracted_Files/\`, \`Media/\` | Files found only in modules, linked inside pages, and Canvas videos with captions (.srt) |
| \`Recordings/\`, \`Reading lists/\` | Lecture recordings with captions (.srt) and a transcript, and library reading lists. Betas: only there when the person turned them on |
| \`Groups/\` | Pages, files, discussions and announcements of the groups the student is in |
| \`Grades.csv\` | Scores, with the class statistics Canvas shows |
| \`Deadlines.ics\` | Every due date, as a calendar |
| \`_download_errors.csv\`, \`_inaccessible_links.csv\` | What couldn't be saved, and why. Only there when something is missing |

Folders exist only when the course has something to put in them. Every Markdown page starts with front matter: type, title, module, due date, points and the Canvas link.

## Limits

- Recordings and reading lists in other tools are a beta the person turns on in the settings, under Advanced. Without it they're listed as missing. Videos in Zoom and Vimeo are never saved, only what's said in them.
- Locked and hidden files aren't saved.
- A teacher's copy holds students' work only when the teacher turned that on. It is then personal data.

## Universities' access rules as data

- JSON: ${at('/canvas-access-rules.json')}
- CSV: ${at('/canvas-access-rules.csv')}

Fields: university, country, state, access_ends, login_lasts, after_course_ends, after_graduating_or_leaving, sources. Quotes come from the linked pages.

## More

- This site as text: ${at('/llms.txt')}
- Every setting and the full folder layout: ${LINKS.github}/blob/main/docs/what-it-saves.md
- Source code (MIT): ${LINKS.github}
`,
    { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } },
  );
};
