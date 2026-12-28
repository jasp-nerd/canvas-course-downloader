// What a saved course opens in. `with` is the part of the copy that goes there.
export interface Tool {
  name: string;
  logo: string;
  /** Near-black marks, inverted on the dark page. */
  ink?: boolean;
  text: string;
}

export const TOOLS: Tool[] = [
  { name: 'NotebookLM', logo: 'notebooklm', ink: true, text: 'The study pack fits one notebook: a course guide, a file per module, and the slides and PDFs.' },
  { name: 'ChatGPT', logo: 'chatgpt', ink: true, text: 'Add the study pack to a project and ask about any week of the course.' },
  { name: 'Claude', logo: 'claude', text: 'Put the study pack in a project, and every chat in it knows the course.' },
  { name: 'Gemini', logo: 'gemini', text: 'Upload files from the study pack and ask it to quiz you on them.' },
  { name: 'PowerPoint', logo: 'powerpoint', text: 'Lecture slides stay the files your teacher uploaded, in the same folders.' },
  { name: 'Word', logo: 'word', text: 'Your own submissions and every document come along as they are.' },
  { name: 'Excel', logo: 'excel', text: 'Grades.csv has every score, with the class statistics Canvas shows.' },
  { name: 'Google Sheets', logo: 'google-sheets', text: 'Import Grades.csv and work out what you need on the final.' },
  { name: 'Google Calendar', logo: 'google-calendar', text: 'Deadlines.ics puts every due date of the course in your calendar.' },
  { name: 'Obsidian', logo: 'obsidian', text: 'Save the course as Markdown and open the folder as a vault.' },
  { name: 'Notion', logo: 'notion', text: 'Save the course as Markdown and import the pages.' },
  { name: 'your browser', logo: 'chrome', text: 'Open me.html is the whole course by module. It works without internet.' },
];

/** The AI tools the study section explains, each with its own three steps. */
export const AI_TOOLS: { id: string; name: string; logo: string; steps: [string, string][] }[] = [
  {
    id: 'notebooklm',
    name: 'NotebookLM',
    logo: 'notebooklm',
    steps: [
      ['Pick “A study pack for AI”', 'In the extension’s settings, with NotebookLM as the tool.'],
      ['Download the course', 'You get one flat folder of at most 50 files, which is what a free notebook takes.'],
      ['Add all files as sources', 'Drag them into a new notebook and ask away.'],
    ],
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    logo: 'chatgpt',
    steps: [
      ['Pick “A study pack for AI”', 'In the extension’s settings, with ChatGPT as the tool.'],
      ['Download the course', 'You get one flat folder of at most 25 files, with a course guide first.'],
      ['Add the files to a project', 'Every chat in that project can use them.'],
    ],
  },
  {
    id: 'claude',
    name: 'Claude',
    logo: 'claude',
    steps: [
      ['Pick “A study pack for AI”', 'In the extension’s settings, with Claude as the tool.'],
      ['Download the course', 'A course guide, one file per module, and the PDFs.'],
      ['Add the files to a project', 'Then ask about a week, a reading or a deadline.'],
    ],
  },
  {
    id: 'agents',
    name: 'Claude Code or Cursor',
    logo: 'claude-code',
    steps: [
      ['Pick “Files for coding agents”', 'The whole course in Markdown, as a normal folder tree.'],
      ['Open the folder', 'AGENTS.md tells the agent how the course is laid out.'],
      ['Ask', 'course.json has modules, due dates and grading as data.'],
    ],
  },
];
