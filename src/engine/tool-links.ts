// What's behind the tools a course opens. Canvas's own address for one often
// says nothing about it ("external_tools/812"), but the page it answers with
// names the tool and where it goes, so nothing has to be opened to find out.
import { CanvasError } from '../canvas/client';
import { isReadingListTool } from '../tools/read-list';
import { recordingAt } from '../tools/read-recording';
import { inTurns, type CourseExport } from './context';

/** Canvas's address for a tool that doesn't say where it goes. */
export function isUnnamedTool(url: string, origin: string): boolean {
  if (!URL.canParse(url)) return false;
  const { origin: site, pathname, searchParams } = new URL(url);
  if (site !== origin) return false;
  return (
    /\/external_tools\/\d+$/.test(pathname) ||
    (/\/external_tools\/retrieve$/.test(pathname) &&
      !searchParams.has('url') &&
      searchParams.has('resource_link_lookup_uuid'))
  );
}

/** The tool without Canvas around it, the way our tab has to open it. */
export function borderless(url: string): string {
  const launch = new URL(url);
  launch.searchParams.set('display', 'borderless');
  return launch.href;
}

/** Where the page Canvas opens a tool with goes to, and what the tool is called. */
export function toolOnLaunchPage(html: string): { address: string; name: string } | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const form = doc.querySelector('form[action^="https://"]');
  if (!form) return null;
  // Newer tools sign in somewhere else first, and say here where they end up.
  const target = form.querySelector('input[name="target_link_uri"]')?.getAttribute('value') ?? '';
  return {
    address: target.startsWith('https://') ? target : form.getAttribute('action')!,
    name: doc.title.trim(),
  };
}

/** Looks up the tools in the menu and in course text, and adds the ones we can read. */
export async function lookUpTools(ctx: CourseExport): Promise<void> {
  const known = new Map<string, Awaited<ReturnType<typeof toolOnLaunchPage>>>();
  const urls = new Set([...ctx.menuTools, ...ctx.unnamedTools].map((t) => t.url));
  await inTurns([...urls], 4, async (url) => {
    try {
      known.set(url, toolOnLaunchPage(await ctx.canvas.getHtml(borderless(url))));
    } catch (error) {
      if (error instanceof CanvasError && (error.kind === 'session' || error.kind === 'aborted'))
        throw error;
      // Closed for this user: the overview still links to it.
    }
  });

  for (const tab of ctx.menuTools) {
    const address = known.get(tab.url)?.address;
    if (address) tab.address = address;
  }
  for (const { url, links, ...found } of ctx.unnamedTools) {
    const tool = known.get(url);
    if (!tool) continue;
    const launch = borderless(url);
    if (recordingAt(tool.address))
      ctx.recordings.push({ ...found, launch, address: tool.address, links });
    else if (isReadingListTool(tool.address))
      ctx.readingLists.push({ name: found.name, url, launch });
    else
      for (const n of ctx.notCaptured)
        if (n.url === url) n.text = n.text.replace(/ in another tool$/, ` in ${tool.name}`);
  }
}
