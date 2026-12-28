// On every page: install buttons that match the visitor's browser, the theme, menus, copy buttons,
// tabs, and the name in dots at the bottom.
import { BROWSERS, storeUrl, type BrowserId } from '../data/browsers';
import { href } from '../data/site';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const all = <T extends HTMLElement>(selector: string, root: ParentNode = document) => [...root.querySelectorAll<T>(selector)];

// The visitor's browser. Brave says it's Chrome, and tells the truth only when asked.
async function detect(): Promise<BrowserId> {
  const ua = navigator.userAgent;
  if (ua.includes('Firefox/')) return 'firefox';
  if (ua.includes('Edg/')) return 'edge';
  const brave = (navigator as Navigator & { brave?: { isBrave?: () => Promise<boolean> } }).brave;
  return (await brave?.isBrave?.().catch(() => false)) ? 'brave' : 'chrome';
}
void detect().then((id) => {
  const own = BROWSERS.find((b) => b.id === id)!;
  for (const a of all<HTMLAnchorElement>('[data-other]')) a.hidden = a.dataset.other === id;
  for (const a of all('[data-browser]')) a.classList.toggle('yours', a.dataset.browser === id);
  for (const el of all('[data-b-add]')) el.textContent = `Add to ${own.name}`;
  if (id === 'firefox') for (const el of all('[data-b-confirm]')) el.textContent = 'Add';
  if (id === 'chrome') return;
  for (const a of all<HTMLAnchorElement>('[data-install]')) {
    a.href = storeUrl(own, a.dataset.install!);
    a.querySelector('img')!.src = href(`/logos/${id}.svg`);
    a.querySelector('[data-label]')!.textContent = `Add to ${own.name}`;
  }
});

// Phones: the share sheet when there is one, else the email the link already is.
for (const a of all<HTMLAnchorElement>('[data-share]')) {
  a.addEventListener('click', (e) => {
    if (!navigator.share) return;
    e.preventDefault();
    navigator.share({ title: 'Canvas Course Downloader', url: new URL(href('/download/'), location.origin).toString() }).catch(() => {});
  });
}

// Theme: the device's, unless someone picks one.
const root = document.documentElement;
const deviceDark = matchMedia('(prefers-color-scheme: dark)');
let saved: string | null = null;
try {
  saved = localStorage.getItem('theme');
} catch {
  // Storage can be blocked; the choice then lasts for this page.
}
function paintTheme() {
  const dark = saved ? saved === 'dark' : deviceDark.matches;
  root.classList.toggle('dark', dark);
  // The phone's own bar takes the page's colour.
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = dark ? '#0b1017' : '#ffffff';
  for (const b of all('[data-theme-set]')) b.setAttribute('aria-pressed', String(b.dataset.themeSet === (saved ?? 'system')));
  drawName();
}
for (const b of all('[data-theme-set]')) {
  b.addEventListener('click', () => {
    saved = b.dataset.themeSet === 'system' ? null : b.dataset.themeSet!;
    try {
      if (saved) localStorage.setItem('theme', saved);
      else localStorage.removeItem('theme');
    } catch {
      // As above.
    }
    paintTheme();
  });
}
deviceDark.addEventListener('change', paintTheme);

// The name in halftone dots: the text drawn small off screen, then a dot for every inked cell.
function drawName() {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-dotmark]');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return;
  const W = 1080;
  const H = 150;
  const step = 6;
  const small = document.createElement('canvas');
  small.width = W;
  small.height = H;
  const t = small.getContext('2d', { willReadFrequently: true })!;
  const text = canvas.dataset.dotmark!;
  t.font = '800 100px Gabarito, sans-serif';
  const size = (100 * (W - 8)) / t.measureText(text).width;
  t.font = `800 ${size}px Gabarito, sans-serif`;
  t.textBaseline = 'alphabetic';
  t.fillText(text, 4, H * 0.76);
  const ink = t.getImageData(0, 0, W, H).data;
  const scale = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * scale;
  canvas.height = H * scale;
  g.scale(scale, scale);
  const style = getComputedStyle(root);
  g.fillStyle = style.getPropertyValue('--cross').trim();
  const red = style.getPropertyValue('--red').trim();
  for (let y = step / 2; y < H; y += step) {
    for (let x = step / 2; x < W; x += step) {
      if (ink[(Math.floor(y) * W + Math.floor(x)) * 4 + 3]! < 128) continue;
      g.fillStyle = x / W < 0.02 + (y / H) * 0.06 ? red : style.getPropertyValue('--cross').trim();
      g.beginPath();
      g.arc(x, y, 1.1 + 1.5 * (y / H), 0, 7);
      g.fill();
    }
  }
}
void document.fonts.load('800 100px Gabarito').then(paintTheme, paintTheme);

// Menus: a button and the list after it. Escape and a click outside close it.
for (const button of all<HTMLButtonElement>('[data-menu-button]')) {
  const menu = button.parentElement!.querySelector<HTMLElement>('[data-menu]')!;
  const set = (open: boolean) => {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => {
    set(!!menu.hidden);
    if (!menu.hidden) menu.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!button.parentElement!.contains(e.target as Node)) set(false);
  });
  button.parentElement!.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    set(false);
    button.focus();
  });
  button.parentElement!.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !button.parentElement!.contains(e.relatedTarget as Node)) set(false);
  });
}

// The phone menu: a sheet from the bottom. The browser gives it Escape, the focus and the back layer.
const sheet = document.querySelector<HTMLDialogElement>('[data-sheet]')!;
document.querySelector('[data-sheet-open]')!.addEventListener('click', () => sheet.showModal());
sheet.addEventListener('click', (e) => {
  if (e.target === sheet || (e.target as Element).closest('a, [data-sheet-close]')) sheet.close();
});
// Turned to landscape or made wider, the bar has its links back.
matchMedia('(min-width: 961px)').addEventListener('change', () => sheet.close());

// Copy buttons say so on the button itself.
for (const button of all<HTMLButtonElement>('[data-copy]')) {
  const label = button.querySelector<HTMLElement>('[data-label]')!;
  const before = label.textContent;
  label.setAttribute('aria-live', 'polite');
  let timer = 0;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy!);
      label.textContent = label.dataset.done ?? 'Copied';
    } catch {
      label.textContent = 'Could not copy';
    }
    clearTimeout(timer);
    timer = window.setTimeout(() => (label.textContent = before), 2200);
  });
}

// Tabs, by click and arrow keys. With data-auto they move on by themselves until someone picks one,
// and wait while the pointer or focus is on them, or while they're off screen.
for (const box of all('[data-tabs]')) {
  const tabs = all<HTMLButtonElement>('[role="tab"]', box);
  const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')!)!);
  const pick = (i: number) => {
    tabs.forEach((t, n) => {
      t.setAttribute('aria-selected', String(n === i));
      t.tabIndex = n === i ? 0 : -1;
      panels[n]!.classList.toggle('shown', n === i);
    });
  };
  const stop = () => {
    if (!box.classList.contains('running')) return;
    box.classList.remove('running');
    box.classList.add('stopped');
  };
  // Using what a tab shows counts as picking it.
  for (const p of panels) p.addEventListener('pointerdown', stop);
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => {
      stop();
      pick(i);
    });
    t.addEventListener('keydown', (e) => {
      const next = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      stop();
      const to = (next + tabs.length) % tabs.length;
      pick(to);
      tabs[to]!.focus();
    });
    // The bar under the open tab is the clock.
    t.addEventListener('animationend', (e) => {
      if (e.animationName === 'tab-progress') pick((i + 1) % tabs.length);
    });
  });
  if (!('auto' in box.dataset)) continue;
  if (reduced) box.classList.add('stopped');
  else {
    box.classList.add('running', 'offscreen');
    new IntersectionObserver(([e]) => box.classList.toggle('offscreen', !e!.isIntersecting), { threshold: 0.4 }).observe(box);
  }
}
