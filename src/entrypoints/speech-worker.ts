// Runs the speech model (public/speech/) away from the page: gets a stretch of
// sound, answers with the words in it. Everything is in the extension itself;
// nothing is downloaded and no sound leaves the computer.
import { defineUnlistedScript } from '#imports';
import type { SpeechAnswer, SpeechRequest } from '../speech/transcribe';

interface Cactus {
  HEAPU8: Uint8Array;
  _malloc(size: number): number;
  _free(at: number): void;
  _cactus_load(model: number, size: bigint): number;
  _cactus_transcribe(
    sound: number,
    samples: number,
    language: number,
    keywords: number,
    wordTimes: number,
    out: number,
    outSize: number,
  ): number;
}

declare const createCactus: (options: { wasmBinary: ArrayBuffer }) => Promise<Cactus>;
declare function importScripts(...urls: string[]): void;

const OUT_SIZE = 256 * 1024;

export default defineUnlistedScript(() => {
  const start = async () => {
    importScripts('/speech/cactus.js');
    const load = (name: string) => fetch(`/speech/${name}`).then((r) => r.arrayBuffer());
    const [engine, model] = await Promise.all([
      load('cactus.wasm').then((wasmBinary) => createCactus({ wasmBinary })),
      load('whistle.cact'),
    ]);
    const at = engine._malloc(model.byteLength);
    engine.HEAPU8.set(new Uint8Array(model), at);
    const result = engine._cactus_load(at, BigInt(model.byteLength));
    engine._free(at);
    if (result < 0) throw new Error(`The speech model didn't load (${result})`);
    return { engine, out: engine._malloc(OUT_SIZE) };
  };
  const ready = start();
  // Reported with the first request instead of as an unhandled error.
  ready.catch(() => {});

  const text = (engine: Cactus, value: string) => {
    const bytes = new TextEncoder().encode(`${value}\0`);
    const at = engine._malloc(bytes.length);
    engine.HEAPU8.set(bytes, at);
    return at;
  };

  addEventListener('message', (event: MessageEvent<SpeechRequest>) => {
    const { id, sound, language } = event.data;
    const answer = (reply: SpeechAnswer) => postMessage(reply);
    void ready
      .then(({ engine, out }) => {
        const pcm = engine._malloc(sound.byteLength);
        engine.HEAPU8.set(new Uint8Array(sound.buffer, sound.byteOffset, sound.byteLength), pcm);
        const lang = text(engine, language);
        const none = text(engine, '');
        const result = engine._cactus_transcribe(pcm, sound.length, lang, none, 1, out, OUT_SIZE);
        for (const at of [pcm, lang, none]) engine._free(at);
        if (result < 0) throw new Error(`Speech recognition failed (${result})`);
        const end = engine.HEAPU8.indexOf(0, out);
        const json = new TextDecoder().decode(engine.HEAPU8.slice(out, end));
        const heard = JSON.parse(json) as Omit<SpeechAnswer, 'id'>;
        answer({ id, language: heard.language ?? '', words: heard.words ?? [] });
      })
      .catch((error: unknown) => answer({ id, error: String(error) }));
  });
});
