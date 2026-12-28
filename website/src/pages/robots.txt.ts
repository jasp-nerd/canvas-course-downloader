import type { APIRoute } from 'astro';

// Everything may be crawled, by search engines and AI tools alike, except the sample export (a demo
// copy of an invented course). No bot is named, so none is left out.
export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL;
  return new Response(
    `# This site as text: ${new URL(`${base}llms.txt`, site)}\nUser-agent: *\nAllow: /\nDisallow: ${base}sample/\n\nSitemap: ${new URL(`${base}sitemap.xml`, site)}\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
};
