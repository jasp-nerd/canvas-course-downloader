// After the build: every page's <main> as Markdown next to it (/about/ is also /about.md), all of
// them together in /llms-full.txt, and the notes marked data-agent-only taken out of the HTML, so
// no page carries hidden text. Reads only our own build output, so the parser can be small.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const VOID = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'col', 'source', 'wbr']);
const RAW = new Set(['script', 'style']);
const SKIP = new Set(['script', 'style', 'svg', 'button', 'input', 'img', 'canvas', 'template', 'colgroup']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? all),
  );

/** A tree of { tag, attrs, children, start, end }; text nodes are strings. */
function parse(html) {
  const root = { tag: '', attrs: {}, children: [], start: 0, end: html.length };
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let at = 0;
  let m;
  while ((m = token.exec(html))) {
    const top = stack.at(-1);
    if (m.index > at) top.children.push(decode(html.slice(at, m.index)));
    at = token.lastIndex;
    if (m[1]) {
      const i = stack.findLastIndex((n) => n.tag === m[1].toLowerCase());
      if (i > 0) for (const n of stack.splice(i)) n.end = at;
    } else if (m[2]) {
      const attrs = {};
      for (const a of m[3].matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
      const node = { tag: m[2].toLowerCase(), attrs, children: [], start: m.index, end: at };
      top.children.push(node);
      if (VOID.has(node.tag) || m[4]) continue;
      if (RAW.has(node.tag)) {
        const close = html.indexOf(`</${node.tag}`, at);
        at = token.lastIndex = html.indexOf('>', close) + 1;
        node.end = at;
      } else stack.push(node);
    }
  }
  return root;
}
const find = (node, test) => {
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    if (test(c)) return c;
    const inside = find(c, test);
    if (inside) return inside;
  }
};
const findAll = (node, test) => node.children.flatMap((c) => (typeof c === 'string' ? [] : test(c) ? [c] : findAll(c, test)));
const hidden = (n) => SKIP.has(n.tag) || n.attrs['data-md'] === 'skip' || 'hidden' in n.attrs || n.attrs['aria-hidden'] === 'true' || n.attrs.role === 'tablist';

function toMarkdown(main, url) {
  const link = (href) => (href.startsWith('#') ? url + href : new URL(href, url).toString());
  const inline = (n) => {
    if (typeof n === 'string') return n.replace(/\s+/g, ' ');
    if (hidden(n)) return '';
    const text = n.children.map(inline).join('');
    const t = text.trim();
    if (n.tag === 'br') return ' ';
    if (!t) return text;
    const pad = (s) => (/^\s/.test(text) ? ' ' : '') + s + (/\s$/.test(text) ? ' ' : '');
    if (n.tag === 'strong' || n.tag === 'b' || n.tag === 'dt') return pad(`**${t}**`);
    if (n.tag === 'code') return pad(`\`${t}\``);
    if (n.tag === 'a' && n.attrs.href) return pad(`[${t}](${link(n.attrs.href)})`);
    // Blocks inside a line (a link's name and note, a table cell's paragraphs) keep a space between.
    return ['p', 'div', 'span', 'h2', 'h3', 'li', 'small', 'em'].includes(n.tag) ? ` ${t} ` : pad(t);
  };
  const line = (n) => (typeof n === 'string' ? n : n.children.map(inline).join('')).replace(/\s+/g, ' ').replace(/ ([.,;:!?)])(?!\w)/g, '$1').trim();
  const out = [];
  const push = (s) => s && out.push(s);
  const items = (n, depth = 0) =>
    n.children
      .filter((c) => c.tag === 'li' && !hidden(c))
      .map((li, i) => {
        const nested = li.children.filter((c) => c.tag === 'ul' || c.tag === 'ol');
        const own = line({ children: li.children.filter((c) => !nested.includes(c)) });
        return [`${'  '.repeat(depth)}${n.tag === 'ol' ? `${i + 1}.` : '-'} ${own}`, ...nested.map((l) => items(l, depth + 1)).filter(Boolean)].join('\n');
      })
      .join('\n');
  const walk = (n) => {
    let run = [];
    const flush = () => {
      push(line({ children: run }));
      run = [];
    };
    for (const c of n.children) {
      if (typeof c === 'string') {
        if (c.trim()) run.push(c);
        continue;
      }
      if (hidden(c)) continue;
      const h = /^h([1-6])$/.exec(c.tag);
      if (h) flush(), push(`${'#'.repeat(Number(h[1]))} ${line(c)}`);
      else if (c.tag === 'p') flush(), push(line(c));
      else if (c.tag === 'summary') flush(), push(`### ${line(c)}`);
      else if (c.tag === 'ul' || c.tag === 'ol') flush(), push(items(c));
      else if (c.tag === 'blockquote') flush(), push(`> ${line(c)}`);
      else if (c.tag === 'dl') {
        flush();
        push(findAll(c, (d) => d.tag === 'dt').map((dt, i) => `- **${line(dt)}**: ${line(findAll(c, (d) => d.tag === 'dd')[i] ?? '')}`).join('\n'));
      } else if (c.tag === 'table') {
        flush();
        const rows = findAll(c, (r) => r.tag === 'tr').map((r) => findAll(r, (d) => d.tag === 'td' || d.tag === 'th').map((d) => line(d).replaceAll('|', '\\|')));
        push([rows[0], rows[0].map(() => '---'), ...rows.slice(1)].map((r) => `| ${r.join(' | ')} |`).join('\n'));
      } else if (['a', 'span', 'strong', 'b', 'em', 'code', 'small', 'br', 'label'].includes(c.tag)) {
        // Two links side by side are spaced by the stylesheet on the page.
        if (c.tag === 'a' && run.length) run.push(' ');
        run.push(c);
      }
      else flush(), walk(c);
    }
    flush();
  };
  walk(main);
  return `${out.join('\n\n')}\n`;
}

/** In llms-full.txt, in this order. The rules table and the changelog are long and have their own files. */
const FULL = ['index', 'download', 'how-to-download-a-canvas-course', 'study-with-ai', 'for-teachers', 'privacy', 'about'];

export default function markdown() {
  let site = '';
  return {
    name: 'markdown-copies',
    hooks: {
      'astro:config:done': ({ config }) => {
        site = new URL(config.base, config.site).toString().replace(/\/?$/, '/');
      },
      'astro:build:done': async ({ dir, logger }) => {
        const dist = fileURLToPath(dir);
        const pages = (await readdir(dist, { recursive: true })).filter((f) => /(^|[\\/])index\.html$/.test(f) && !f.startsWith('sample'));
        const made = new Map();
        for (const file of pages) {
          const html = await readFile(path.join(dist, file), 'utf8');
          const tree = parse(html);
          const main = find(tree, (n) => n.tag === 'main');
          if (!main || !find(tree, (n) => n.tag === 'link' && n.attrs.type === 'text/markdown')) continue;
          const slug = path.dirname(file) === '.' ? 'index' : path.dirname(file);
          const url = site + (slug === 'index' ? '' : `${slug}/`);
          const description = find(tree, (n) => n.tag === 'meta' && n.attrs.name === 'description')?.attrs.content;
          const text = `<!-- ${url} -->\n${description ? `<!-- ${description} -->\n` : ''}\n${toMarkdown(main, url)}`;
          await writeFile(path.join(dist, `${slug}.md`), text);
          made.set(slug, text);
          const notes = findAll(tree, (n) => 'data-agent-only' in n.attrs);
          if (!notes.length) continue;
          let clean = html;
          for (const n of notes.reverse()) clean = clean.slice(0, n.start) + clean.slice(n.end);
          await writeFile(path.join(dist, file), clean);
        }
        const missing = FULL.filter((s) => !made.has(s));
        if (missing.length) throw new Error(`No Markdown copy of: ${missing.join(', ')}`);
        const intro = `# Canvas Course Downloader: every page\n\nThe index is ${site}llms.txt. The rules of each university are in ${site}canvas-access-after-graduation.md.\n`;
        await writeFile(path.join(dist, 'llms-full.txt'), [intro, ...FULL.map((s) => made.get(s))].join('\n---\n\n'));
        logger.info(`${made.size} Markdown copies and llms-full.txt`);
      },
    },
  };
}
