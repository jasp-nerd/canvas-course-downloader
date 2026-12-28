# Changelog

## 3.0.2 (unreleased)

### New

- **Beta: lecture recordings.** Recordings on Panopto, Canvas Studio, Kaltura, YuJa and Echo360 that are in your course are saved with the video and what's said in them, as captions and as a page you can search. If you can watch a recording there, it's saved, also when its download button is turned off. A course's whole Panopto folder is saved as well. From Zoom and Vimeo you get what's said, and a link to the video.
- **Beta: reading lists** from Talis, Leganto and Keylinks are saved with every title, link and note. From Talis you also get a file for Zotero or EndNote.
- **Beta: transcripts for videos without captions**, also in study packs for AI. They're written down on your own computer, nothing is uploaded. It works for English, Spanish, French, German, Italian, Dutch and Polish.
- The betas are off until you turn them on in the settings, under Advanced. There's a link there to tell me whether they work at your school.
- **New Quizzes.** Your questions, answers, scores and feedback are saved for as far as your teacher shows them. Teachers get the questions with the answer key.
- **Links back to Canvas for what couldn't be saved.** Files and videos that were linked in a page, assignment or discussion now say which one, with a link to it, on the results page and in the overview. For a discussion reply it opens the thread at that reply ([#24](https://github.com/jasp-nerd/canvas-course-downloader/issues/24)).
- The course picker shows who teaches each course and you can search by teacher, so two courses with the same name are easy to tell apart.
- **Your groups.** The announcements, discussions, pages and files of the groups you're in are saved with the course, in `Groups/`.
- **Your grades in the overview**, with your total and what's missing, late or excused, the course's home page at the top, and modules indented the way your teacher set them up.
- **Work in other tools is named.** Assignments and activities in other tools can't be copied, so the overview lists them with a link instead of leaving them out.

### Fixed

- **ZIPs work in older versions of Chrome and Edge.** Before version 124 every ZIP failed with "... is not a function".
- Files attached to an announcement or a discussion are saved, also when its text doesn't link to them ([#23](https://github.com/jasp-nerd/canvas-course-downloader/issues/23)).
- **Your quiz answers are complete.** Every attempt is saved with its own score, and matching, fill-in-the-blank, number and file-upload questions show what you answered, next to the right answer and the teacher's comments when you're allowed to see those. When a teacher hides the answers, you still get your score.
- Teachers' answer keys show the pairs of matching questions, the options per dropdown, accepted numbers and the feedback on each answer.
- **"Download new files automatically" no longer downloads the same thing every 15 minutes** when your settings skip videos or big files, or when Canvas refuses a file. The note on the Dashboard leaves out what your settings skip, too.
- Comments on announcements are saved, and the replies in group discussions. When Canvas doesn't hand over the replies, such as in an anonymous discussion, the copy says so instead of looking empty.
- **Grades and feedback that were left out of your submissions**, when a teacher posts grades by hand or only writes a comment. Files and pictures in a teacher's comments are saved as well.
- Pages are saved in courses that hide the Pages tab: the home page, and every page that's linked from something else.
- Assignment pages say how to hand in, how many attempts you get, when it opens and closes, and which group work it is.
- When you download only what's new, saved pages keep their links to files you already had, and videos in pages aren't downloaded again every time.
- Canvas videos that were copied from another course are saved.
- Equations and pictures show without internet, and Markdown copies have equations as LaTeX.
- **Study packs leave out other students' discussions and replies**, as they already did with their work and grades. Only what teachers posted goes to the AI. Teachers' copies without students do the same.
- Captions are saved for a video in your Files that a page also shows.
- "Open it in Canvas" on an assignment that's done in another tool opens Canvas, instead of the same page again.

### Changed

- Study packs for Claude are no longer split at 20 files: Claude projects have no file limit.

## 3.0.1 (2026-11-03)

- The receipt after a download fits more on a laptop screen: a lower band at the top, and the card to buy me a coffee or rate the extension at the top of the right column instead of below the fold.

## 3.0.0 (2026-11-02)

A rewrite of the whole extension. Your settings and the list of files you already downloaded carry over.

### New

- **Exports run in their own tab.** You can keep using Canvas, or close it, while a course downloads.
- **Faster.** Several requests run at once, adjusting to how much Canvas allows, instead of one at a time.
- **Firefox and Edge** are supported properly, next to Chrome.
- **Save into a folder you choose** (Chrome, Edge), for example one inside Google Drive, OneDrive or Dropbox. Large ZIPs are written straight to disk there.
- **An overview page in every export** (`Open me - <Course>.html`): the course by module, everything else by kind, and what couldn't be saved and why.
- **New files on your dashboard.** Courses you downloaded before get a short note on the Canvas Dashboard that names what's new, with a button to download only that. It updates while Canvas is open, without reloading. Hiding it keeps it away until something else comes in, and offers to stop showing it altogether. Optionally, new files download automatically instead.
- **Updates say what they brought.** Downloading only what's new ends with a list of the new and changed files, announcements, pages and assignments, and the notification after an automatic download names them too.
- **Study packs for AI.** A download can be a pack for NotebookLM, ChatGPT or Claude: a course guide with deadlines and grading, one Markdown file per module, and the slides and PDFs, split into several notebooks or projects when a course has too many files. It never contains other students' work.
- **Files for coding agents.** A Markdown copy with front matter on every page, plus `AGENTS.md`, `llms.txt` and `course.json`.
- **Teachers' copies leave students' work out** unless you turn on "Include students' work": no roster, submissions, gradebook, quiz attempts or named discussion replies in a copy you might share. Questions, rubrics and prompts are still saved.
- **Deadlines as a calendar file.** Every copy has `Deadlines.ics` with the course's due dates, linked back to Canvas. Import it again after a later download and the events update instead of doubling.
- **Canvas's own course package for teachers.** Optionally, a teacher's copy also brings the `.imscc` file Canvas builds for re-importing a course, next to the readable copy. Off by default.
- **More than new files.** The check for courses you saved before also counts new announcements and pages and assignments that changed since.
- **A short setup** for new users: what downloads should be and how to save them. Whoever skips it gets one question at the first download instead. People updating from 2.x aren't asked anything.
- **A new look** with its own colours, typefaces and a mascot (Pip, a red squirrel) on the extension's own pages. The button on Canvas keeps your school's colour and now carries our logo. The setup, course picker, popup and settings are redesigned.
- **A Download tab you can watch.** The logo's dots fill as files save, also on the browser tab and the toolbar button. It ends in a receipt: what's inside, what's missing and why, Show in folder, and the next step for a study pack or files for code.
- **Fewer surprises when saving.** If your browser asks where to save every file, a closed window stops the download instead of opening hundreds more, and you're told how to turn that off. Files the browser holds back as possibly harmful are listed with how to keep them.

### Fixed

- A ZIP no longer says "complete" when files are missing: an export ends as complete, partial (with the failed files listed) or failed.
- "Linked files only" now downloads the linked files.
- Quizzes are no longer skipped for settings saved before 2.7.
- When Canvas asks to slow down, downloads pause and retry instead of failing.
- "Only download what's new" no longer marks failed downloads as done.
- File names that Windows, macOS, Chrome or Firefox refuse are made safe.
- Links on other websites that merely contain `/files/<number>` are no longer mistaken for Canvas files.
- Course parts a course has turned off (such as Pages or Quizzes) are no longer reported as missing.
- Page titles and course content are escaped and sanitized more strictly.
- Saving as folders: a file that fails now gets a reason in plain words, and is listed on the overview page and in `_download_errors.csv`, as in a ZIP.
- A login page is no longer saved as if it were the file. When Canvas sends one, for example after you're logged out, that file is listed as not saved and the next download tries it again.
- A download the browser never starts no longer leaves the export stuck on "Saving".

### Changed

- With a folder name set, a ZIP is saved inside that folder (`Canvas/Course.zip`) instead of getting the folder name in its file name.
- Markdown tables are aligned.
- The download throttle setting is gone: speed now adapts to Canvas automatically.

For versions before 3.0, see the [GitHub releases](https://github.com/jasp-nerd/canvas-course-downloader/releases).
