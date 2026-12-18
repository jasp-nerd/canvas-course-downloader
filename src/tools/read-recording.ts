// Recordings in the tools we know, whichever way Canvas links to them.
import { echo360 } from './echo360';
import { kaltura } from './kaltura';
import { panopto } from './panopto';
import type { RecordingService } from './recording';
import { studio } from './studio';
import { vimeo } from './vimeo';
import { yuja } from './yuja';
import { zoom } from './zoom';

const SERVICES: RecordingService[] = [panopto, studio, kaltura, yuja, echo360, zoom, vimeo];

/**
 * The service behind an address, the site it's on, what opens it, and the
 * recording when the address names one. Canvas opens a tool through its own
 * address, with the tool's inside it: that counts only on `canvas`, Canvas's origin.
 */
export function recordingAt(address: string, canvas?: string) {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  const launcher =
    url.protocol === 'https:' &&
    url.origin === canvas &&
    /\/external_tools\/retrieve$/.test(url.pathname);
  const inside = launcher && url.searchParams.get('url');
  const at = inside && URL.canParse(inside) ? new URL(inside) : url;
  const service = /^https:$/.test(at.protocol) && SERVICES.find((s) => s.ours(at));
  if (!service) return null;
  const shown = service.shown(at);
  const own = !inside && shown && 'recording' in shown && service.address?.(shown.recording);
  const launch = own || address;
  return {
    service,
    launch,
    site: new URL(own || at).hostname,
    ...(shown ? { shown } : {}),
  };
}
