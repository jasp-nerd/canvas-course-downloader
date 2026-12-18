// Our script on another tool's page (a reading list, a recording): hands the
// Download tab what it asks for from this site, and the files its pages may fetch.
import { browser, type Browser } from 'wxt/browser';
import { onMessage } from '../../messaging';
import { FILE_PORT, type FilePart } from '../../tools/page';

/** Messages carry text, so a file goes over in pieces; one this size is quick and small in memory. */
const PIECE_BYTES = 3 * 1024 * 1024;

const onThisSite = (address: string) => {
  const url = new URL(address, location.origin);
  return url.origin === location.origin ? url : null;
};
/** Sites keep recordings on servers of their own, which let only their pages fetch them. */
const fileAt = (address: string) => {
  const url = new URL(address, location.origin);
  return url.origin === location.origin || url.protocol === 'https:' ? url : null;
};

export function answerForTool() {
  onMessage('toolPage', () => location.href);
  onMessage('toolFetch', async ({ data: { path, body, form, headers } }) => {
    const url = fileAt(path);
    if (!url) return null;
    // Sites send their own token back with a question, as this page does too.
    const token =
      url.origin === location.origin && /(?:^|; )XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1];
    const type = form ? 'application/x-www-form-urlencoded' : 'application/json';
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json, text/plain, */*',
        ...(body ? { 'Content-Type': type } : {}),
        ...(body && token ? { 'X-XSRF-TOKEN': decodeURIComponent(token) } : {}),
        ...headers,
      },
      ...(body ? { method: 'POST', body } : {}),
    }).catch(() => null); // Another server that won't answer this page.
    return response?.ok ? await response.text() : null;
  });
  onMessage('toolHeader', async ({ data: { path, name } }) => {
    const url = onThisSite(path);
    return url && (await fetch(url, { credentials: 'same-origin' })).headers.get(name);
  });
  onMessage('toolFetched', () => performance.getEntriesByType('resource').map((r) => r.name));
  onMessage('toolFileSize', async ({ data }) => {
    const url = fileAt(data);
    if (!url) return 0;
    const response = await fetch(url, { method: 'HEAD', credentials: 'include' }).catch(() => null);
    return response?.ok ? Number(response.headers.get('content-length')) || 0 : 0;
  });
  browser.runtime.onConnect.addListener((port) => {
    if (port.name === FILE_PORT) void sendFile(port);
  });
}

/** Sends the file the other side names, waiting after each piece until it asks for the next. */
async function sendFile(port: Browser.runtime.Port) {
  const stop = new AbortController();
  port.onDisconnect.addListener(() => stop.abort());
  /** The other side's next message: first an address, then one for every piece it wants. */
  let wanted: ((message: string) => void) | undefined;
  const asked: string[] = [];
  port.onMessage.addListener((message: unknown) => {
    if (wanted) wanted(String(message));
    else asked.push(String(message));
    wanted = undefined;
  });
  const next = () =>
    asked.length
      ? Promise.resolve(asked.shift()!)
      : new Promise<string>((resolve) => (wanted = resolve));
  const send = (part: FilePart) => port.postMessage(part);
  try {
    const url = fileAt(await next());
    if (!url) return port.disconnect();
    // The file itself is often on another server, which lets this site's pages read it.
    const response = await fetch(url, { credentials: 'include', signal: stop.signal });
    const type = response.headers.get('content-type') ?? '';
    send({ status: response.status, type });
    if (!response.ok || !response.body) return port.disconnect();
    const reader = response.body.getReader();
    for (let last = false; !last;) {
      await next();
      const piece: Uint8Array<ArrayBuffer>[] = [];
      for (let bytes = 0; bytes < PIECE_BYTES;) {
        const { done, value } = await reader.read();
        if (done) {
          last = true;
          break;
        }
        piece.push(value);
        bytes += value.byteLength;
      }
      send({ data: await base64(new Blob(piece)), last });
    }
  } catch {
    if (!stop.signal.aborted) port.disconnect(); // The other side sees the file break off.
  }
}

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'));
    reader.readAsDataURL(blob);
  });
