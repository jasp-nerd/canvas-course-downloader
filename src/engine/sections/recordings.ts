// Lecture recordings in other tools, like Panopto: the ones in course text and
// modules, and the course's own folder there. Saves the video, as anyone who
// may watch it can, and the tool's captions.
import { isFatal } from '../../canvas/client';
import { sanitizeFilename } from '../../export/filenames';
import { captionsSrt, transcriptParagraphs } from '../../export/transcript';
import type { ToolPage, VisitTool } from '../../tools/page';
import type { Recording, RecordingService } from '../../tools/recording';
import { recordingAt } from '../../tools/read-recording';
import { borderless } from '../tool-links';
import { savedBefore } from '../../storage/inventory';
import { addDocument, inTurns, MAX_VISITORS, noteNotCaptured, type CourseExport } from '../context';
import { keepsFile } from '../options';
import { escapeHtml } from '../render';
import { TRANSCRIBE_MAX_BYTES, transcriptHtml } from '../transcripts';
import type { PreviousExport, RemoteEntry } from '../types';

/** What tabs with recordings are called in course menus, for schools with an address of their own. */
const NAMED_LIKE_ONE =
  /panopto|\brecordings?\b|\blecture (capture|videos?)\b|\bvideos?\b|opnames?\b|videocolleges?|aufzeichnung|grabaci|enregistrement/i;
/** Pages opened for one course: one shows many recordings, unless each has its own key. */
const MAX_VISITS = 40;
/** A tool that doesn't open twice won't open at all, and every try takes a while. */
const MAX_CLOSED = 2;
/** All videos together. A ZIP larger than this doesn't fit in many browsers. */
const MAX_BYTES = 10 * 1024 ** 3;

interface Found {
  name: string;
  /** Where it was found, for the list of what isn't saved. */
  label: string;
  /** What opens it, signed in. */
  launch: string;
  id?: string;
  /** Where people watch it. */
  url: string;
  /** Its addresses in course text. */
  links: Set<string>;
  /** The module items that are this recording. */
  items: Set<string>;
  /** The Canvas pages that show it. */
  pages: Set<string>;
  service?: RecordingService;
  recording?: Recording;
}

export async function exportRecordings(
  ctx: CourseExport,
  visit: VisitTool,
  options: { pages: boolean; transcribe?: boolean; onlyNew?: PreviousExport | undefined },
): Promise<void> {
  const bySite = new Map<string, Found[]>();
  /** `address` is where it goes, when `open` is one of Canvas's that doesn't say. */
  const add = (open: string, name: string, label: string, page: string, address = open) => {
    const at = recordingAt(address, ctx.origin);
    const site = at?.site ?? address;
    const launch = address === open ? (at?.launch ?? open) : open;
    const known = bySite.get(site) ?? [];
    bySite.set(site, known);
    const id = at?.shown && 'recording' in at.shown ? at.shown.recording : undefined;
    let one = id ? known.find((f) => f.id && sameRecording(f.id, id)) : undefined;
    if (!one) {
      one = { ...empty(name, label, launch), url: open, ...(id ? { id } : {}) };
      known.push(one);
    }
    // Canvas's own address signs in; a bare link may not.
    if (onCanvas(ctx, launch)) one.launch = launch;
    one.pages.add(page);
    return one;
  };
  for (const r of ctx.recordings) {
    const one = add(r.launch, r.name, r.label, r.page, r.address);
    for (const link of r.links) one.links.add(link);
    if (r.item) one.items.add(r.item);
  }
  for (const tab of ctx.menuTools)
    // Tabs of the other services show people's own videos, not the course's.
    if (NAMED_LIKE_ONE.test(tab.name) || recordingAt(tab.address ?? '', ctx.origin)?.service.list)
      add(borderless(tab.url), tab.name, tab.name, tab.url, tab.address);

  const sites = [...bySite.values()];
  await inTurns(sites, MAX_VISITORS, (found) => readSite(ctx, visit, found));
  save(ctx, sites.flat(), options);
}

/** What was noted when its page was read is now answered. */
const dropOtherTool = (ctx: CourseExport, links: Set<string>) =>
  (ctx.notCaptured = ctx.notCaptured.filter((n) => n.status !== 'other-tool' || !links.has(n.url)));

const onCanvas = (ctx: CourseExport, url: string) =>
  URL.canParse(url) && new URL(url).origin === ctx.origin;

/** "123/ab12" is recording "123" with what it takes to open it. */
const sameRecording = (a: string, b: string) => a.split('/')[0] === b.split('/')[0];

const empty = (name: string, label: string, launch: string): Found => ({
  name,
  label,
  launch,
  url: launch,
  links: new Set(),
  items: new Set(),
  pages: new Set(),
});

/** Opens a site and reads everything it lets us, and opens what's left by itself. */
async function readSite(ctx: CourseExport, visit: VisitTool, found: Found[]) {
  let closed = 0;
  const tried = new Set<Found>();
  // Canvas's addresses first: they sign in, and then the rest often opens too.
  const inCanvas = (f: Found) => Number(onCanvas(ctx, f.launch));
  const next = () =>
    [...found].sort((a, b) => inCanvas(b) - inCanvas(a)).find((f) => !f.recording && !tried.has(f));
  for (let one = next(); one && closed < MAX_CLOSED && tried.size < MAX_VISITS; one = next()) {
    const opened = one;
    tried.add(opened);
    const read = await visit(opened.launch, (page) => readPage(page, opened, found)).catch(
      (error) => {
        if (isFatal(error)) throw error;
        return null;
      },
    );
    closed = read ? 0 : closed + 1;
  }
}

/** Reads what a page can see; null when that isn't even what it was opened for. */
async function readPage(page: ToolPage, opened: Found, found: Found[]): Promise<true | null> {
  const at = recordingAt(page.url.href);
  if (!at) return null;
  let shown = at.shown;
  // A course's own tab.
  const course = /\/courses\/(\d+)\/external_tools\/\d+(?:\?|$)/.exec(opened.launch)?.[1];
  if (!shown && !opened.id && course) {
    const folder = await at.service.courseFolder?.(page, course);
    if (folder) shown = { folder };
  }
  if (!shown && !opened.id) return null;
  if (shown && 'recording' in shown) {
    // A copied course links to the original, and the tool then shows the course's own copy.
    const id = shown.recording;
    if (!opened.id || !sameRecording(opened.id, id)) opened.id = id;
    // Only now it can be clear that this is one we already have, from another place.
    const twin = found.find((f) => f !== opened && f.id && sameRecording(f.id, id));
    if (twin) {
      for (const key of ['links', 'items', 'pages'] as const)
        for (const address of opened[key]) twin[key].add(address);
      found.splice(found.indexOf(opened), 1);
      if (twin.recording) return true;
      opened = twin;
    }
  }
  if (shown && 'folder' in shown && at.service.list) {
    for (const { id, url } of await at.service.list(page, shown.folder)) {
      if (found.some((f) => f.id === id)) continue;
      const one = { ...empty(opened.name, opened.label, url), id };
      for (const address of [...opened.items, ...opened.pages]) one.pages.add(address);
      found.push(one);
    }
  }
  for (const f of found) {
    if (f.recording || !f.id) continue;
    const recording = await at.service.read(page, f.id);
    if (recording) Object.assign(f, { recording, service: at.service });
  }
  return opened.recording || !opened.id ? true : null;
}

function save(
  ctx: CourseExport,
  found: Found[],
  { pages, transcribe, onlyNew }: Parameters<typeof exportRecordings>[2],
) {
  const stems = new Set<string>();
  let bytes = 0;
  for (const { recording, service, id, url, links, items, pages: shownOn, label, name } of found) {
    if (!recording || !service) continue;
    if (recording.gone) {
      dropOtherTool(ctx, links);
      const page = [...shownOn][0];
      noteNotCaptured(ctx, {
        source: label,
        text: name,
        url,
        status: recording.gone,
        ...(page ? { page } : {}),
      });
      continue;
    }
    const title = sanitizeFilename(recording.title, 'file');
    let stem = title;
    // Captions only show next to a video of the same name, so both get the number.
    for (let n = 2; stems.has(stem.toLowerCase()); n++) stem = `${title} (${n})`;
    stems.add(stem.toLowerCase());

    const entry: RemoteEntry | undefined = recording.video && {
      kind: 'remote',
      folder: 'Recordings/',
      name: `${stem}.mp4`,
      ...recording.video,
      modifiedAt: '',
      // Not Canvas's, but as good for knowing it was saved before.
      canvasId: `recording-${service.name.toLowerCase().replace(/ /g, '')}-${id?.split('/')[0]}`,
      mediaKeys: [...links, ...items],
      shownOn: [...shownOn, ...items],
      ...(shownOn.size ? { foundIn: { label, url: [...shownOn][0]! } } : {}),
    };
    // Only videos this export fetches count: not what the settings skip or an earlier one
    // saved. A study pack has no videos, and fetches one only to write down what's said.
    const kept = !!entry && keepsFile(ctx.options, entry);
    const transcribed =
      transcribe && !recording.captions.length && !!entry && entry.size <= TRANSCRIBE_MAX_BYTES;
    const fetched = kept && !savedBefore(onlyNew?.files, entry) && (pages || transcribed);
    const tooMuch = fetched && bytes + entry.size > MAX_BYTES;
    const video = tooMuch ? undefined : entry;
    if (video) {
      if (fetched) bytes += video.size;
      ctx.entries.push(video);
    }
    // A study pack needs the words once, not in every language.
    const captions = pages ? recording.captions : recording.captions.slice(0, 1);
    captions.forEach(({ language, cues }, i) => {
      const spoken = transcriptParagraphs(cues);
      ctx.entries.push({
        kind: 'text',
        folder: 'Recordings/',
        name: `${stem}${language ? `.${language}` : ''}.srt`,
        content: captionsSrt(cues),
        ...(i === 0 ? { spoken, shownOn: [...shownOn, ...items] } : {}),
      });
      if (i || !pages) return;
      const watch =
        video && kept
          ? ''
          : `<p><a href="${escapeHtml(url)}">Watch it in ${service.name}</a></p>\n`;
      addDocument(ctx, {
        folder: 'Recordings/',
        stem: `${stem} (transcript)`,
        title: `${recording.title} (transcript)`,
        bodyHtml: watch + transcriptHtml(spoken),
        canvasUrls: video ? [] : [...items],
        transcriptOf: [...links],
      });
    });

    dropOtherTool(ctx, links);
    if (video || service.open) continue;
    noteNotCaptured(ctx, {
      source: label,
      text: recording.title,
      url,
      status: tooMuch
        ? 'too-much-video'
        : recording.captions.length
          ? 'only-transcript'
          : 'no-download',
      ...(shownOn.size ? { page: [...shownOn][0]! } : {}),
    });
  }
}
