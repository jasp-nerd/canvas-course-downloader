// Writes down what's said in a video or audio file, on the user's own computer.
// The sound is read in stretches of a few minutes, cut at quiet moments, and
// shared between a few workers that run the speech model.
import { browser } from 'wxt/browser';
import { readAudioTrack } from './mp4-audio';

export interface SpokenWord {
  word: string;
  /** Seconds from the start of the recording. */
  start: number;
  end: number;
  probability: number;
}

export interface SpeechRequest {
  id: number;
  sound: Float32Array<ArrayBuffer>;
  /** "en", "de", …; empty lets the model decide. */
  language: string;
}
export interface SpeechAnswer {
  id: number;
  language?: string;
  words?: SpokenWord[];
  error?: string;
}

export interface Transcript {
  language: string;
  words: SpokenWord[];
}

/** What the model listens to. */
const RATE = 16000;
/** The model takes up to half a minute at a time. */
const MIN_CUT = 18 * RATE;
const MAX_CUT = 28 * RATE;
/** Sound is read this many seconds at a time, so a long lecture doesn't fill the memory. */
const STRETCH = 240;
/** MP3s are cut by size: a few minutes at common bit rates. */
const MP3_BYTES = 5 * 1024 * 1024;
/** Other kinds of sound can only be decoded whole, which takes far more memory than the file. */
const WHOLE_MAX_BYTES = 60 * 1024 * 1024;
/** Enough to tell the language, and whether this is speech the model understands. */
const TRIAL_PIECES = 6;
/**
 * How sure the model has to be of its words, on average. Clear speech in a
 * language it knows gives 0.93 and up, a noisy classroom about 0.77, and other
 * languages or music below 0.74: no transcript is better than a made-up one.
 */
const SURE = 0.75;
/** Fewer words than this isn't a lecture. */
const MIN_WORDS = 12;
/** A piece takes seconds; a worker that stays silent this long has stopped. */
const DEADLINE = 5 * 60 * 1000;

/** The speech model failed, not one recording: the next recording will likely fail too. */
export class SpeechModelError extends Error {}

const certainty = (words: SpokenWord[]) =>
  words.reduce((sum, w) => sum + w.probability, 0) / (words.length || 1);

const decode = (data: ArrayBuffer) =>
  new OfflineAudioContext(1, 1, RATE).decodeAudioData(data).then((sound) => {
    const mono = new Float32Array(sound.getChannelData(0));
    for (let c = 1; c < sound.numberOfChannels; c++) {
      const other = sound.getChannelData(c);
      for (let i = 0; i < mono.length; i++) mono[i]! += other[i]!;
    }
    if (sound.numberOfChannels > 1)
      for (let i = 0; i < mono.length; i++) mono[i]! /= sound.numberOfChannels;
    return mono;
  });

/** Where to cut sound between `from` and its end: the middle of the quietest moment. */
function quietestCut(sound: Float32Array, from: number, moment: number): number {
  const step = moment >> 2;
  let best = sound.length;
  let lowest = Infinity;
  for (let at = from; at + moment <= sound.length; at += step) {
    let loud = 0;
    for (let i = at; i < at + moment; i += 4) loud += Math.abs(sound[i]!);
    if (loud < lowest) {
      lowest = loud;
      best = at + (moment >> 1);
    }
  }
  return best;
}

interface Stretch {
  sound: Float32Array<ArrayBuffer>;
  /** How far into the recording this stretch ends, from 0 to 1. */
  progress: number;
}

/** The recording's sound from start to end, or nothing when it can't be read. */
async function* readSound(file: Blob, name: string): AsyncGenerator<Stretch> {
  if (/\.(mp4|m4a|m4v|mov)$/i.test(name) || /\/(mp4|quicktime|x-m4a|x-m4v)/.test(file.type)) {
    const track = await readAudioTrack(file);
    if (!track) return;
    for (let from = 0; from < track.seconds; from += STRETCH) {
      const to = Math.min(track.seconds, from + STRETCH);
      const piece = await track.piece(from, to);
      if (!piece) return;
      const sound = await decode(piece.data);
      // Cut to exactly this stretch, so the times stay right through a long lecture.
      const start = Math.round((from - piece.start) * RATE);
      yield {
        sound: sound.slice(start, start + Math.round((to - from) * RATE)),
        progress: to / track.seconds,
      };
    }
    return;
  }
  if (/\.mp3$/i.test(name) || file.type === 'audio/mpeg') {
    for (let at = 0; at < file.size; at += MP3_BYTES) {
      yield {
        sound: await decode(await file.slice(at, at + MP3_BYTES).arrayBuffer()),
        progress: Math.min(1, (at + MP3_BYTES) / file.size),
      };
    }
    return;
  }
  if (file.size <= WHOLE_MAX_BYTES)
    yield { sound: await decode(await file.arrayBuffer()), progress: 1 };
}

export interface Transcriber {
  /** Null when there's no speech in it the model can write down reliably. */
  transcribe(
    file: Blob,
    name: string,
    options: { signal: AbortSignal; onProgress?: (done: number) => void },
  ): Promise<Transcript | null>;
  close(): void;
}

/** Starts the speech model on first use; close() gives its memory back. */
export function createTranscriber(): Transcriber {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  // The browser and the download need some of the computer too.
  const size = memory < 4 ? 1 : Math.min(3, Math.max(1, navigator.hardwareConcurrency >> 1));
  const workers: Worker[] = [];
  const free: Worker[] = [];
  const waiting: { resolve: (worker: Worker) => void; reject: (error: Error) => void }[] = [];
  /** Requests the workers are on, ended when the model is closed. */
  const asked = new Set<(error: Error) => void>();
  let lastId = 0;

  const start = () => {
    const worker = new Worker(browser.runtime.getURL('/speech-worker.js'));
    workers.push(worker);
    return worker;
  };
  const take = (): Promise<Worker> => {
    const idle = free.pop();
    if (idle) return Promise.resolve(idle);
    if (workers.length < size) return Promise.resolve(start());
    return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
  };
  // A worker that stopped is let go of, and whoever waits gets a new one.
  const giveBack = (worker: Worker, stopped: boolean) => {
    if (!workers.includes(worker)) return; // Closed in the meantime.
    if (stopped) {
      worker.terminate();
      workers.splice(workers.indexOf(worker), 1);
    }
    const next = waiting.shift();
    if (next) next.resolve(stopped ? start() : worker);
    else if (!stopped) free.push(worker);
  };

  async function listen(sound: Float32Array<ArrayBuffer>, language: string): Promise<Transcript> {
    const worker = await take();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let end: ((error: Error) => void) | undefined;
    try {
      return await new Promise<Transcript>((resolve, reject) => {
        const id = ++lastId;
        end = reject;
        asked.add(reject);
        const stop = (message: string) => {
          stopped = true;
          reject(new SpeechModelError(message));
        };
        timer = setTimeout(() => stop('The speech worker stopped answering'), DEADLINE);
        worker.onmessage = (event: MessageEvent<SpeechAnswer>) => {
          if (event.data.id !== id) return;
          const { error, language = '', words = [] } = event.data;
          if (error) reject(new SpeechModelError(error));
          else resolve({ language, words });
        };
        worker.onerror = (event) => stop(event.message || 'The speech worker stopped');
        worker.postMessage({ id, sound, language } satisfies SpeechRequest, [sound.buffer]);
      });
    } finally {
      clearTimeout(timer);
      if (end) asked.delete(end);
      giveBack(worker, stopped);
    }
  }

  return {
    async transcribe(file, name, { signal, onProgress }) {
      const heard: SpokenWord[][] = [];
      const going = new Set<Promise<void>>();
      let language = '';
      let pieces = 0;
      let position = 0;
      let failure: unknown;

      const send = async (sound: Float32Array<ArrayBuffer>) => {
        const index = pieces++;
        const from = position / RATE;
        position += sound.length;
        // Wait for a worker before cutting more, so sound doesn't pile up.
        while (going.size >= size) await Promise.race(going);
        if (stopped()) return;
        const work: Promise<void> = listen(sound, language)
          .then((found) => {
            heard[index] = found.words.map((w) => ({
              ...w,
              start: w.start + from,
              end: w.end + from,
            }));
            if (index < TRIAL_PIECES) trial.push(found);
          })
          .catch((error: unknown) => {
            failure ??= error;
          })
          .finally(() => going.delete(work));
        going.add(work);
      };
      const trial: Transcript[] = [];
      const stopped = () => signal.aborted || failure !== undefined;

      let rest = new Float32Array(0);
      let before = 0;
      for await (const { sound, progress } of readSound(file, name)) {
        const joined = new Float32Array(rest.length + sound.length);
        joined.set(rest);
        joined.set(sound, rest.length);
        let at = 0;
        while (joined.length - at > MAX_CUT && !stopped()) {
          const cut = at + quietestCut(joined.subarray(at, at + MAX_CUT), MIN_CUT, RATE / 5);
          await send(joined.slice(at, cut));
          at = cut;
          onProgress?.(before + (progress - before) * (at / joined.length));
          if (pieces === TRIAL_PIECES) {
            await Promise.all(going);
            const words = trial.flatMap((t) => t.words);
            if (words.length >= MIN_WORDS && certainty(words) < SURE - 0.05) return null;
            language = mostCommon(trial.filter((t) => t.words.length).map((t) => t.language));
          }
        }
        if (stopped()) break;
        rest = joined.slice(at);
        before = progress;
      }
      if (!stopped() && rest.length > RATE / 2) await send(rest);
      await Promise.all(going);
      if (failure !== undefined) throw failure as Error;
      if (signal.aborted) return null;
      onProgress?.(1);
      const words = heard.flat();
      if (words.length < MIN_WORDS || certainty(words) < SURE) return null;
      return { language: language || mostCommon(trial.map((t) => t.language)), words };
    },
    close() {
      for (const worker of workers) worker.terminate();
      workers.length = free.length = 0;
      const closed = new SpeechModelError('The speech model was closed');
      for (const end of asked) end(closed);
      for (const { reject } of waiting.splice(0)) reject(closed);
    },
  };
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}
