<p align="center">
  <img src="media/brand/logo.svg" width="88" alt="">
</p>

<h1 align="center">Canvas Course Downloader</h1>

<p align="center">
  Save your Canvas courses to your computer: every file, page, assignment and grade, in one click.<br>
  <a href="https://coursedownloader.com">coursedownloader.com</a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/mmnmcnffbkcnhcjiidmdnaclpfeekiol"><img src="https://img.shields.io/chrome-web-store/users/mmnmcnffbkcnhcjiidmdnaclpfeekiol?label=Chrome%20Web%20Store&color=d82828" alt="Chrome Web Store users"></a>
  <a href="https://chromewebstore.google.com/detail/mmnmcnffbkcnhcjiidmdnaclpfeekiol/reviews"><img src="https://img.shields.io/chrome-web-store/rating/mmnmcnffbkcnhcjiidmdnaclpfeekiol?color=ffc43d&label=rating" alt="Rating on the Chrome Web Store"></a>
</p>

<p align="center">
  <img src="media/readme/demo.gif" width="720" alt="A course page in Canvas: pressing Download course opens a tab where the logo's ring of dots fills as 54 files are saved">
</p>

Free and open source. No account, no API token and no tracking: it talks only to your Canvas, plus GitHub once a day for this project's star count.

## Install

<table align="center">
  <tr>
    <td align="center" width="230">
      <a href="https://chromewebstore.google.com/detail/mmnmcnffbkcnhcjiidmdnaclpfeekiol"><img src="media/readme/chrome.svg" width="48" height="48" alt=""><br><b>Chrome Web Store</b></a><br>
      <sub>Chrome, Brave and other Chromium</sub>
    </td>
    <td align="center" width="230">
      <a href="https://microsoftedge.microsoft.com/addons/detail/canvas-course-downloader-/emhdfhcmiabgphmeohfplkbeloeamjak"><img src="media/readme/edge.svg" width="48" height="48" alt=""><br><b>Edge Add-ons</b></a><br>
      <sub>Microsoft Edge</sub>
    </td>
    <td align="center" width="230">
      <a href="https://addons.mozilla.org/firefox/addon/canvas-course-downloader/"><img src="media/readme/firefox.svg" width="48" height="48" alt=""><br><b>Firefox Add-ons</b></a><br>
      <sub>Firefox 140 or later</sub>
    </td>
  </tr>
</table>

Every [release](https://github.com/jasp-nerd/canvas-course-downloader/releases/latest) also has a zip per browser to load by hand. That copy doesn't update itself, so use a store if you can.

## Why

Canvas courses close after a term, and your account goes when you graduate, sometimes on the same day. Downloading a course file by file takes an evening. This saves the whole course in one click, using the Canvas you're already logged in to, on any school's Canvas address.

## What you get

- A **Download course** button on every course page, and a picker on your dashboard for many courses at once, current or past.
- Each course as one ZIP or as folders, in Downloads or in a folder you choose (Chrome and Edge).
- An overview page in every copy that opens without internet: the course by module, and anything that couldn't be saved, with the reason.
- **Only what's new:** later downloads skip files you already have, and your dashboard shows which courses have new files.
- **A study pack for AI:** a course guide with deadlines and grading, one file per module, and the slides and PDFs, sized for NotebookLM, ChatGPT or Claude.
- **Files for coding tools:** the course in Markdown with `AGENTS.md`, `llms.txt` and `course.json`.
- `Deadlines.ics` with every due date, for your calendar.
- Your grades as a CSV.
- **For teachers:** an archive of the courses you teach. Students' work stays out unless you include it; then it holds every submission, the gradebook and quiz results. Optionally, the course package Canvas makes for importing a course again.

The full list, every setting and the folder layout: [docs/what-it-saves.md](docs/what-it-saves.md). For teachers, with a note for IT and privacy staff: [coursedownloader.com/for-teachers](https://coursedownloader.com/for-teachers/).

## How to use it

1. Open a course in Canvas and press **Download course** next to its name.
2. A tab shows the course saving. You can keep using Canvas, or close it.
3. Press **Show in folder** on the receipt, and open the `Open me` page.

For several courses, press **Download courses** on your Canvas dashboard.

| On a course page | On your dashboard | When it's done |
| --- | --- | --- |
| <img src="media/readme/course-button.png" alt="The Download course button next to the course name, in the school's own colour"> | <img src="media/readme/picker.png" alt="The course picker with three courses ticked and a Download 3 courses button"> | <img src="media/readme/receipt.png" alt="A receipt that lists one lecture that couldn't be downloaded and why"> |

## Privacy and permissions

Nothing about you or your courses is sent to the developer or anyone else. The content script runs on every HTTPS page because schools run Canvas on their own addresses, like `canvas.university.edu`; it stops at once on pages that aren't Canvas or a reading list or recording from your course. Host access is limited to `*.instructure.com`, and Canvas's file server is only reached after you allow it in the settings. The [privacy policy](PRIVACY.md) explains every permission.

## Known limitations

- From recordings in other tools (Panopto, Canvas Studio, Kaltura, YuJa, Echo360, Zoom, Vimeo) you get the video and what's said in them, but from Vimeo only what's said. Microsoft Stream and Mediasite aren't supported.
- You need to be logged in to Canvas. There's no API-token mode.
- Saved pages are clean copies of the content, not pixel copies of Canvas.
- Choosing your own folder needs Chrome or Edge.

Something missing from a download? The `Open me` page lists what couldn't be saved and why. Still stuck: [report a problem](https://github.com/jasp-nerd/canvas-course-downloader/issues/new/choose).

## Contributing

The extension is TypeScript and Svelte, built with [WXT](https://wxt.dev). `pnpm install`, then `pnpm dev`, and `pnpm verify` before a change is done. See [CONTRIBUTING.md](CONTRIBUTING.md). Store reviewers: [SOURCE_CODE_REVIEW.md](SOURCE_CODE_REVIEW.md) builds the exact release from source.

The website lives in [`website/`](website/) and the release film in [`video/`](video/), each as its own small project.

## Support

It's free, without ads, and it stays that way. If it saved you an afternoon, you can buy me a coffee or [sponsor it on GitHub](https://github.com/sponsors/jasp-nerd). A star or a store review helps other students find it.

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/jaspnerd)

## License

[MIT](LICENSE). Canvas is a trademark of Instructure, Inc. This is an independent project, not affiliated with or endorsed by Instructure.
