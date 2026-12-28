// What we read of a recording in another tool (Panopto and the like), and how
// each of those tools is told apart from its addresses.
import type { ToolFile } from '../canvas/client';
import type { Said } from '../export/transcript';
import type { ToolPage } from './page';

export interface Recording {
  title: string;
  /** Archived by the tool until someone restores it there, or deleted. */
  gone?: 'archived' | 'deleted';
  /** The tool's own captions, the spoken language first. */
  captions: { language: string; cues: Said[] }[];
  /** Left out when the tool has no file of it that people who may watch it may fetch. */
  video?: {
    url: string;
    contentType: string;
    size: number;
    tool: ToolFile;
  };
}

/**
 * What an address of a service shows. A recording is its id, then "/" and whatever
 * else it takes to open it, such as Vimeo's key: "123/ab12" is recording "123".
 */
export type Shown = { recording: string } | { folder: string };

export interface RecordingService {
  name: string;
  /** Whether an address is this service's. */
  ours(url: URL): boolean;
  /** The recording or folder an address shows; null when it doesn't say. */
  shown(url: URL): Shown | null;
  /** The address to open a recording at, when that isn't the one people link to. */
  address?(id: string): string;
  /** One recording, read from a page of the service; null when that page can't see it. */
  read(page: ToolPage, id: string): Promise<Recording | null>;
  /** The recordings in a folder and where each can be watched, in the order the service lists them. */
  list?(page: ToolPage, folder: string): Promise<{ id: string; url: string }[]>;
  /** The folder of a Canvas course, for when Canvas sends people there without saying which it is. */
  courseFolder?(page: ToolPage, course: string): Promise<string | null>;
  /** Plays for anyone, also in a saved page, so a video that stays there isn't missing. */
  open?: true;
}

const seconds = (time: string) =>
  time
    .replace(',', '.')
    .split(':')
    .reduce((total, part) => total * 60 + Number(part), 0);

/** The lines of an .srt or .vtt file with their times, without what captioning services add. */
export function captionCues(captions: string | null): Said[] {
  const cues: Said[] = [];
  for (const block of (captions ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.trim().split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [start = '', end = ''] = lines[at]!.split('-->').map((t) => t.trim().split(/\s/)[0]!);
    const word = lines
      .slice(at + 1)
      .filter((l) => !/^\[Auto-generated transcript\b.*\]$/.test(l.trim()))
      .join(' ')
      .replace(/<[^>]*>/g, '')
      .trim();
    if (word) cues.push({ word, start: seconds(start), end: seconds(end) });
  }
  return cues;
}

/** Captions in the languages a tool has, without empty ones and without doubles. */
export function captionsOf(all: { language?: string; cues: Said[] }[]): Recording['captions'] {
  const seen = new Set<string>();
  return all.flatMap(({ language = '', cues }) => {
    // "en-US" and "en": media players go by the first part.
    const short = language.toLowerCase().split(/[-_]/)[0]!;
    if (!cues.length || seen.has(short)) return [];
    seen.add(short);
    return [{ language: short, cues }];
  });
}
