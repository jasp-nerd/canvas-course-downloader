// Recordings and activities that live in another tool (Panopto, Kaltura,
// FeedbackFruits, ...). Canvas shows them in a frame that only works while
// signed in, so a copy of the page names them and links to them instead.

const TOOLS: [host: RegExp, name: string][] = [
  [/\bpanopto\./, 'Panopto'],
  [/\bkaltura\./, 'Kaltura'],
  [/\byuja\./, 'YuJa'],
  [/\bmediasite\b/, 'Mediasite'],
  [/\becho360\./, 'Echo360'],
  [/\binstructuremedia\./, 'Canvas Studio'],
  [/\bzoom\.us$/, 'Zoom'],
  [/\bturnitin\./, 'Turnitin'],
  [/\bfeedbackfruits\./, 'FeedbackFruits'],
  [/\bperusall\./, 'Perusall'],
  [/\bcodegrade\b/, 'CodeGrade'],
  [/\bgradescope\./, 'Gradescope'],
  [/\bpiazza\./, 'Piazza'],
  [/\btalis\./, 'Talis reading list'],
  [/\bexlibrisgroup\./, 'Leganto reading list'],
  [/\bh5p\./, 'H5P'],
];

const hostOf = (url: string | null | undefined) => {
  try {
    return new URL(url ?? '').hostname.toLowerCase();
  } catch {
    return '';
  }
};

/** The tool behind an address: its name when we know it, else its host. "" when there's no address. */
export function toolName(url: string | null | undefined): string {
  const host = hostOf(url);
  return TOOLS.find(([pattern]) => pattern.test(host))?.[1] ?? host;
}

const RECORDINGS = /^(Panopto|Kaltura|YuJa|Mediasite|Echo360|Canvas Studio)$/;

export interface ToolEmbed {
  url: string;
  title: string;
  tool: string;
}

/** A frame that shows another tool, or null for frames that work by themselves (YouTube, a website). */
export function toolEmbed(iframe: Element): ToolEmbed | null {
  const src = iframe.getAttribute('src') ?? '';
  let tool: string;
  if (/\/external_tools\/(?:retrieve|\d+)/.test(src)) {
    const launch = /[?&]url=([^&#]+)/.exec(src)?.[1];
    try {
      tool = toolName(launch && decodeURIComponent(launch));
    } catch {
      tool = ''; // Badly encoded: still a tool.
    }
  } else {
    tool = toolName(src);
    if (!RECORDINGS.test(tool)) return null;
  }
  const title = (iframe.getAttribute('title') ?? '').trim();
  return {
    url: src,
    tool: tool || 'another tool',
    title: /^(embedded content|iframe|)$/i.test(title)
      ? `${RECORDINGS.test(tool) ? 'Recording' : 'Activity'} in ${tool || 'another tool'}`
      : title,
  };
}
