import type { APIRoute } from 'astro';
import { RULES } from '../data/rules';

// A leading = + - or @ would run as a formula in a spreadsheet, so those cells get a quote mark first.
const cell = (v: string) => `"${v.replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`;

export const GET: APIRoute = () => {
  const head = Object.keys(RULES[0]!);
  const rows = RULES.map((r) => Object.values(r).map((v) => cell(Array.isArray(v) ? v.join(' ') : v)).join(','));
  return new Response(`\uFEFF${[head.join(','), ...rows].join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
};
