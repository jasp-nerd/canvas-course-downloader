// The home page's questions. Answers may hold plain links and nothing else.
export const FAQ: [question: string, ...answer: string[]][] = [
  ['Is it free?', "Yes. No ads, no account, no paid version. It's open source under the MIT license."],
  [
    'Can my teacher see that I downloaded it?',
    'Possibly. Canvas keeps an access report that teachers can open for each student, with the pages and files viewed and when. The extension opens everything with your own login, so a download can show up there as many items viewed at once.',
    'The extension itself tells no one. <a href="https://kb.wisc.edu/103854">How access reports work</a>',
  ],
  ['Is it allowed?', "It saves only what you can already open in Canvas with your own login. The copy is for you; your school's rules on sharing course material still apply."],
  ['Can it change anything in Canvas?', "No. It only reads, at a pace Canvas allows. It never submits, posts or deletes anything. The one exception is for teachers who turn it on: Canvas then builds its course package, which adds an export file."],
  ['Does it save videos?', "Videos uploaded to Canvas, yes. Recordings on Panopto, Kaltura or Canvas Studio only if you turn on the beta for them in the settings. The receipt lists what wasn't saved, so you know."],
  ['Does it work with my school?', 'Yes, with any Canvas, also when your school runs it on its own web address.'],
  [
    "Why does Chrome say it can read all websites?",
    "Schools run Canvas on their own addresses, so the extension looks at a page to see whether it's Canvas. Everywhere else it stops at once and reads nothing. <a href=\"/download/#permissions\">Every permission, explained</a>",
  ],
];
