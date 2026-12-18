// Opens another tool from Canvas in a background tab, so it can be read while
// the user stays where they are, and closes the tab again.
import { browser } from 'wxt/browser';
import { CanvasError, type CanvasClient } from '../canvas/client';
import { sendMessage } from '../messaging';
import { joinTracks } from '../media/join-tracks';
import { FILE_PORT, type FilePart, type ToolPage, type VisitTool } from '../tools/page';

/** Signing in to a tool from Canvas takes a few redirects. */
const OPEN_MS = 25_000;
/** And then some take a moment to show the right page. */
const SETTLE_MS = 12_000;
/** A page that has loaded and still doesn't answer by then is one we don't know. */
const STRANGER_MS = 7000;
/** What a page is asked for can be big, or come from a slow library system. */
const ANSWER_MS = 45_000;
/** A piece of a file is 3 MB: a page that sends nothing for this long has stopped. */
const PIECE_MS = 120_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** An answer from a page. A page that moves on halfway never gives one: then it's undefined. */
async function answer<T>(question: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => (timer = setTimeout(resolve, ms, undefined)));
  try {
    return await Promise.race([question, late]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Opens a background tab, and asks it where it is until `found` likes the answer. */
async function openTab(url: string, signal: AbortSignal) {
  const { id } = await browser.tabs.create({ url, active: false });
  if (id === undefined) return null;
  return {
    id,
    /** Pages that aren't a tool don't answer. */
    async wait<T>(found: (url: URL) => T | null, ms: number): Promise<T | null> {
      let silentSince = Date.now();
      for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) {
        if (signal.aborted) throw new CanvasError('aborted', url);
        const at = await answer(sendMessage('toolPage', undefined, id), 3000);
        const there = at ? found(new URL(at)) : null;
        if (there) return there;
        const tab = await browser.tabs.get(id).catch(() => null);
        if (!tab) return null; // The user closed it.
        if (at || tab.status !== 'complete') silentSince = Date.now();
        else if (Date.now() - silentSince > STRANGER_MS) return null;
      }
      return null;
    },
    close: () => browser.tabs.remove(id).catch(() => {}), // The user may have closed it.
  };
}

export function toolVisitor(signal: AbortSignal): VisitTool {
  return async (url, read) => {
    const tab = await openTab(url, signal);
    if (!tab) return null;
    /** Asks again when the page moved on while it was answering, which can take a moment. */
    const ask = async <T>(question: () => Promise<T>): Promise<T | undefined> => {
      const end = Date.now() + ANSWER_MS;
      for (let turn = 0; turn < 4 && Date.now() < end && !signal.aborted; turn++) {
        if (turn) await sleep(700);
        if (turn && !(await tab.wait((at) => at, SETTLE_MS))) return undefined;
        const got = await answer(question(), ANSWER_MS);
        if (got !== undefined) return got;
      }
      return undefined;
    };
    try {
      const first = await tab.wait((at) => at, OPEN_MS);
      if (!first) return null;
      const page: ToolPage = {
        url: first,
        until: (found) =>
          tab.wait((at) => {
            page.url = at;
            return found(at);
          }, SETTLE_MS),
        async go(next) {
          const from = page.url.href;
          await browser.tabs.update(tab.id, { url: next });
          page.url = (await tab.wait((at) => (at.href === from ? null : at), OPEN_MS)) ?? page.url;
        },
        async get(request) {
          const { path, body, headers } = typeof request === 'string' ? { path: request } : request;
          const address = new URL(path, page.url);
          // Other sites answer what anyone may ask; in Firefox a page can be
          // forbidden to ask them, for our script too. What only the tool's pages
          // may read, like the playlists of its servers, the page asks for.
          if (address.origin !== page.url.origin) {
            const response = await fetch(address, {
              credentials: 'omit',
              signal: AbortSignal.timeout(ANSWER_MS),
              ...(headers ? { headers } : {}),
              ...(body ? { method: 'POST', body } : {}),
            }).catch(() => null);
            if (response?.ok) return await response.text();
            if (body) return null;
          }
          // By its full address: the page can move on to another site before it answers.
          const question = {
            path: address.href,
            ...(body ? { body: body.toString() } : {}),
            ...(body instanceof URLSearchParams ? { form: true } : {}),
            ...(headers ? { headers } : {}),
          };
          return (await ask(() => sendMessage('toolFetch', question, tab.id))) ?? null;
        },
        async header(path, name) {
          const question = { path: new URL(path, page.url).href, name };
          return (await ask(() => sendMessage('toolHeader', question, tab.id))) ?? null;
        },
        async fetched(pattern) {
          for (const end = Date.now() + SETTLE_MS; Date.now() < end; await sleep(300)) {
            if (signal.aborted) throw new CanvasError('aborted', url);
            const all = await answer(sendMessage('toolFetched', undefined, tab.id), 3000);
            const address = all?.findLast((a) => pattern.test(a));
            if (address) return address;
          }
          return null;
        },
        async size(file) {
          // A file anyone may fetch says its size to anyone; the rest only to the page.
          if (new URL(file, page.url).origin !== page.url.origin) {
            const response = await fetch(file, {
              method: 'HEAD',
              credentials: 'omit',
              signal: AbortSignal.timeout(ANSWER_MS),
            }).catch(() => null);
            const bytes = Number(response?.ok && response.headers.get('content-length'));
            if (bytes) return bytes;
          }
          return (await ask(() => sendMessage('toolFileSize', file, tab.id))) ?? 0;
        },
      };
      return await read(page);
    } catch (error) {
      if (error instanceof CanvasError) throw error;
      return null;
    } finally {
      await tab.close();
    }
  };
}

/**
 * The client to fetch files with: a recording from another tool comes the way
 * its route says, which for most is through a page of the tool in a background
 * tab. The tab stays open while files are coming.
 */
export function withToolFiles(canvas: CanvasClient, signal: AbortSignal): CanvasClient {
  const tabs = new Map<string, { tab: ReturnType<typeof openTab>; files: number }>();

  async function fetchThrough(url: string, page: string) {
    const site = new URL(page).origin;
    let open = tabs.get(site);
    if (!open) {
      open = { tab: openTab(page, signal), files: 0 };
      tabs.set(site, open);
    }
    const { tab } = open;
    open.files++;
    let ended = false;
    const end = async () => {
      if (ended) return;
      ended = true;
      open.files--;
      // The next file often follows at once.
      await sleep(2000);
      if (open.files || tabs.get(site) !== open) return;
      tabs.delete(site);
      await (await tab)?.close();
    };
    try {
      const at = await tab;
      if (!at || !(await at.wait((u) => u, OPEN_MS))) throw new CanvasError('transient', url);
      return await receiveFile(at.id, url, signal, () => void end());
    } catch (error) {
      void end();
      throw error;
    }
  }

  return {
    ...canvas,
    async download(url, route) {
      if (!route) return canvas.download(url);
      const { via, sound } = route;
      const fetchFile = (address: string) =>
        via === 'anyone' ? fetchOpen(address, signal) : fetchThrough(address, via);
      if (!sound) return fetchFile(url);
      const files = await Promise.allSettled([fetchFile(url), fetchFile(sound)]);
      const [picture, audio] = files.map((f) => (f.status === 'fulfilled' ? f.value.body : null));
      if (!picture || !audio) {
        // Lets go of the one that did come.
        for (const body of [picture, audio]) void body?.cancel().catch(() => {});
        const failed = files.find((f): f is PromiseRejectedResult => f.status === 'rejected');
        throw failed ? failed.reason : new CanvasError('transient', url);
      }
      return new Response(joinTracks(picture, audio), {
        headers: { 'content-type': 'video/mp4' },
      });
    },
  };
}

/** A file anyone with its address may fetch, on a site that wants no cookies with it. */
async function fetchOpen(url: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(url, { credentials: 'omit', signal }).catch(() => null);
  if (!response) throw new CanvasError(signal.aborted ? 'aborted' : 'transient', url);
  if (!response.ok) throw new CanvasError('permanent', url, response.status);
  return response;
}

/** Takes a file from a tool's page piece by piece, at the speed it's saved. */
async function receiveFile(
  tab: number,
  url: string,
  signal: AbortSignal,
  onEnd: () => void,
): Promise<Response> {
  const port = browser.tabs.connect(tab, { name: FILE_PORT });
  let settle: { resolve: (part: FilePart) => void; reject: (error: Error) => void } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  port.onMessage.addListener((part: FilePart) => {
    clearTimeout(timer);
    settle?.resolve(part);
  });
  // However it ends, it ends once: the page is let go of and whoever waits is told.
  let ended = false;
  const finish = (error?: CanvasError) => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    port.disconnect();
    settle?.reject(error ?? new CanvasError(signal.aborted ? 'aborted' : 'transient', url));
    onEnd();
  };
  const stop = () => finish();
  const fail = (kind: 'transient' | 'permanent', status?: number) => {
    const error = new CanvasError(kind, url, status);
    finish(error);
    return error;
  };
  port.onDisconnect.addListener(stop);
  signal.addEventListener('abort', stop, { once: true });
  const ask = (message: string) =>
    new Promise<FilePart>((resolve, reject) => {
      settle = { resolve, reject };
      clearTimeout(timer);
      timer = setTimeout(stop, PIECE_MS);
      port.postMessage(message);
    });

  const head = await ask(url);
  if (!('status' in head)) throw fail('transient');
  if (head.status >= 400) throw fail('permanent', head.status);
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>(
    {
      async pull(controller) {
        const part = await ask('next');
        if (!('data' in part)) throw fail('transient');
        if (part.data) {
          const bytes = await fetch(`data:application/octet-stream;base64,${part.data}`);
          controller.enqueue(new Uint8Array(await bytes.arrayBuffer()));
        }
        if (!part.last) return;
        controller.close();
        finish();
      },
      cancel: stop,
    },
    { highWaterMark: 1 },
  );
  return new Response(body, { headers: { 'content-type': head.type } });
}
