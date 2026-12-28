# Source code review

Notes for add-on store reviewers on how to build Canvas Course Downloader from this source package and get the same files as the uploaded extension.

## Requirements

- Node.js 22 or later (built with Node 24 LTS)
- pnpm 11.28.6, the version pinned in `package.json` (`packageManager`). Install it with `npm install -g pnpm@11.28.6`, or with `corepack enable` on Node versions that still include Corepack (Node 25 and later don't).
- macOS, Linux or Windows. No other tools are needed, and no git checkout: the package builds as unzipped.

## Build

```bash
pnpm install --frozen-lockfile
pnpm build:firefox     # Firefox: output in .output/firefox-mv3/
pnpm build             # Chrome and Edge: output in .output/chrome-mv3/
```

`pnpm install --frozen-lockfile` installs exactly the versions in `pnpm-lock.yaml`. `pnpm-workspace.yaml` lets only esbuild run an install script.

The build uses [WXT](https://wxt.dev) (Vite and Rolldown) to bundle TypeScript and Svelte from `src/` into plain JavaScript. Files in `public/` (icons, the network rule in `rules.json`, the fonts and the mascot images) are copied unchanged.

## What is generated

Everything in the output folder comes from this package:

| Output | Source |
|---|---|
| `background.js` | `src/entrypoints/background.ts` |
| `content-scripts/canvas.js` | `src/entrypoints/canvas.content/` |
| `popup.html`, `options.html`, `export.html`, `welcome.html` and `chunks/`, `assets/` | `src/entrypoints/popup/`, `options/`, `export/`, `welcome/` |
| `manifest.json` | `wxt.config.ts` |
| `speech-worker.js` | `src/entrypoints/speech-worker.ts` |
| `speech/` | `public/speech/`, third-party files, see below |
| `icons/`, `rules.json`, `fonts/`, `pip/` | `public/` |

The bundles are minified. The third-party code in them comes from npm packages listed in `package.json`, at the versions in `pnpm-lock.yaml`: Svelte, client-zip, DOMPurify, turndown, @joplin/turndown-plugin-gfm and @webext-core/messaging (exactly the `dependencies` in `package.json`). 

`public/speech/` holds a small speech model and the WebAssembly engine that runs it, unchanged as their makers publish them (Apache License 2.0; the source and checksums are in `public/speech/NOTICE.txt`). They write transcripts for videos without captions, in a worker on the user's own computer, which is why the manifest allows `'wasm-unsafe-eval'`. No sound leaves the computer.

Nothing is downloaded or evaluated at runtime, and the extension doesn't use `eval` or remote code.

## What the extension does

It reads a Canvas LMS course through the Canvas API of the site the user is logged into, with the user's own session, and saves it to their computer. It sends no data anywhere else. Reading lists and lecture recordings that the course links to (the sites in `src/tools/sites.ts`) are a beta that is off by default. With it on, they are fetched by the export page during a download the user starts, with the user's own session and by the sign-in forms Canvas uses for these tools (`src/app/visit-tool.ts`). Results of New Quizzes are read from Instructure's quiz servers with the short-lived pass Canvas's own quiz page uses (`src/canvas/new-quizzes.ts`). Besides that, it makes one request to a third party: the project's public star count from `api.github.com`, at most once a day and without cookies (`src/app/github.ts`). Reading New Quizzes takes a POST to get that pass, as Canvas's page does; it never starts, changes or hands in a quiz. Its only request that creates something is optional and off by default: a teacher who turns on "Also save Canvas's course package" makes the extension ask Canvas to build the course's own export (`POST /api/v1/courses/:id/content_exports`, `src/app/course-package.ts`), with the CSRF token the Canvas page itself provides. See `PRIVACY.md` in the repository (https://github.com/jasp-nerd/canvas-course-downloader) for details.
