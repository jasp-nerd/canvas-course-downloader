// Reads other tools a course opens, like a library's reading list or a lecture
// recording, without opening them: the Download tab fetches their pages itself,
// signed in the way Canvas signs people in.
import { CanvasError, type CanvasClient } from '../canvas/client';
import { joinTracks } from '../media/join-tracks';
import type { ToolPage, VisitTool } from '../tools/page';

/** What a tool is asked for can be big, or come from a slow library system. */
const ANSWER_MS = 45_000;
/** Canvas and a tool send people to each other two or three times to sign them in. */
const MAX_STEPS = 8;

/**
 * The next step a page takes by itself to sign someone in. Mostly a form nobody
 * has to fill in: every field is hidden. Forms of the page itself, like its
 * search or "Sign out", aren't one.
 */
export function signInStep(html: string, page: URL): { url: URL; body?: URLSearchParams } | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Talis first checks if cookies work, and then goes to this address of Canvas's.
  for (const { value } of doc.querySelectorAll<HTMLInputElement>('input[type="hidden"]'))
    if (/^https:\/\/[^/?#]+\/api\/lti\/authorize(_redirect)?\?/.test(value) && URL.canParse(value))
      return { url: new URL(value) };
  const sendsItself = /\.submit\(/.test(html);
  for (const form of doc.forms) {
    const action = form.getAttribute('action') ?? '';
    if (form.getAttribute('method')?.toLowerCase() !== 'post' || !URL.canParse(action, page.href))
      continue;
    const url = new URL(action, page);
    const elsewhere = url.origin !== page.origin;
    if (url.protocol !== 'https:' || url.pathname === page.pathname) continue;
    if (!elsewhere && !(sendsItself && doc.forms.length === 1)) continue;
    const fields = [...form.querySelectorAll<HTMLInputElement>('input, textarea, select')];
    if (fields.some((f) => f.type !== 'hidden' && f.type !== 'submit')) continue;
    const body = new URLSearchParams();
    for (const f of fields) if (f.name && f.type === 'hidden') body.append(f.name, f.value);
    return { url, body };
  }
  return null;
}

export function toolVisitor(signal: AbortSignal): VisitTool {
  /** Null when the site doesn't answer. Only the user stopping the download ends it all. */
  const ask = async (url: string | URL, init?: RequestInit) => {
    const response = await fetch(url, {
      credentials: 'include',
      ...init,
      signal: AbortSignal.any([signal, AbortSignal.timeout(ANSWER_MS)]),
    }).catch(() => null);
    if (signal.aborted) throw new CanvasError('aborted', String(url));
    return response;
  };

  /** Where an address ends up once every sign-in on the way is done. */
  async function open(address: string): Promise<URL | null> {
    const headers = { Accept: 'text/html' };
    let response = await ask(address, { headers });
    for (let steps = 0; response?.ok; steps++) {
      const at = new URL(response.url);
      const step = signInStep(await response.text(), at);
      if (!step || steps === MAX_STEPS) {
        // An answer doesn't say what came after "#", which is where some tools name a list.
        if (!at.hash) at.hash = new URL(address).hash;
        return at;
      }
      response = await ask(step.url, {
        ...(step.body ? { method: 'POST', body: step.body } : {}),
        headers,
      });
    }
    return null;
  }

  return async (address, read) => {
    const url = await open(address);
    if (!url) return null;
    const page: ToolPage = {
      url,
      async go(next) {
        page.url = (await open(next)) ?? page.url;
      },
      async get(request) {
        const { path, body, headers } = typeof request === 'string' ? { path: request } : request;
        const response = await ask(new URL(path, page.url), {
          headers: {
            Accept: 'application/json, text/plain, */*',
            ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}),
            ...headers,
          },
          ...(body ? { method: 'POST', body } : {}),
        });
        return response?.ok ? await response.text() : null;
      },
      async header(path, name) {
        return (await ask(new URL(path, page.url)))?.headers.get(name) ?? null;
      },
      async size(file) {
        const response = await ask(new URL(file, page.url), { method: 'HEAD' });
        return Number(response?.ok && response.headers.get('content-length')) || 0;
      },
    };
    try {
      return await read(page);
    } catch (error) {
      if (error instanceof CanvasError) throw error;
      return null;
    }
  };
}

/** The client to fetch files with, which also fetches recordings from other tools. */
export function withToolFiles(canvas: CanvasClient, signal: AbortSignal): CanvasClient {
  async function fetchFile(url: string): Promise<Response> {
    const response = await fetch(url, { credentials: 'include', signal }).catch(() => null);
    if (!response) throw new CanvasError(signal.aborted ? 'aborted' : 'transient', url);
    if (!response.ok) throw new CanvasError('permanent', url, response.status);
    return response;
  }

  return {
    ...canvas,
    async download(url, tool) {
      if (!tool) return canvas.download(url);
      if (!tool.sound) return fetchFile(url);
      const files = await Promise.allSettled([fetchFile(url), fetchFile(tool.sound)]);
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
