// A transcript as files: captions a video player shows (.srt), and a page to read and search.
import type { SpokenWord } from '../speech/transcribe';

/** A word, or a line of captions, and when it's said. */
export type Said = Omit<SpokenWord, 'probability'>;

const pad = (n: number, length = 2) => String(n).padStart(length, '0');
const parts = (seconds: number) => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  return {
    h: Math.floor(ms / 3_600_000),
    m: Math.floor(ms / 60_000) % 60,
    s: Math.floor(ms / 1000) % 60,
    ms: ms % 1000,
  };
};
const srtTime = (seconds: number) => {
  const { h, m, s, ms } = parts(seconds);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
};
/** "4:05", or "1:04:05" after the first hour. */
const clock = (seconds: number) => {
  const { h, m, s } = parts(seconds);
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

const ENDS_SENTENCE = /[.?!]["')\]]?$/;

/** Groups words, starting a new group whenever `full` says the one so far is done. */
function group(words: Said[], full: (words: Said[], next: Said) => boolean): Said[][] {
  const groups: Said[][] = [];
  for (const word of words) {
    const last = groups.at(-1);
    if (!last || full(last, word)) groups.push([word]);
    else last.push(word);
  }
  return groups;
}
const textOf = (words: Said[]) => words.map((w) => w.word.trim()).join(' ');

/** Captions: one or two short lines, a few seconds each. */
export function renderSrt(words: Said[]): string {
  const cues = group(words, (cue, next) => {
    const length = textOf(cue).length;
    return (
      length + next.word.length > 80 ||
      next.end - cue[0]!.start > 6 ||
      next.start - cue.at(-1)!.end > 1.5 ||
      (length > 25 && ENDS_SENTENCE.test(cue.at(-1)!.word))
    );
  });
  return captionsSrt(
    cues.map((cue) => ({ word: textOf(cue), start: cue[0]!.start, end: cue.at(-1)!.end })),
  );
}

/** Captions that are in lines already. */
export const captionsSrt = (lines: Said[]) =>
  lines
    .map((l, i) => `${i + 1}\n${srtTime(l.start)} --> ${srtTime(l.end)}\n${l.word}\n`)
    .join('\n');

/** Paragraphs of about a minute, each with the time it starts. */
export function transcriptParagraphs(words: Said[]): { time: string; text: string }[] {
  return group(words, (paragraph, next) => {
    const seconds = next.start - paragraph[0]!.start;
    return seconds > 90 || (seconds > 45 && ENDS_SENTENCE.test(paragraph.at(-1)!.word));
  }).map((paragraph) => ({ time: clock(paragraph[0]!.start), text: textOf(paragraph) }));
}

/**
 * Whether captions belong to a video: "Lecture.srt", "Lecture.en.srt" and
 * "Lecture.en.captions.srt" do to "Lecture.mp4"; "Lecture.2.en.srt" doesn't.
 */
export function isCaptionFor(captions: string, video: string): boolean {
  const stem = video.replace(/\.[^.]+$/, '');
  return (
    captions.startsWith(`${stem}.`) &&
    /^(?:[a-z]{2,3}(?:-[a-z0-9]+)?\.)?(?:captions\.|descriptions\.)?srt$/i.test(
      captions.slice(stem.length + 1),
    )
  );
}
