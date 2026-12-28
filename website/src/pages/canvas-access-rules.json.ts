import type { APIRoute } from 'astro';
import { CHECKED, NO_RULE, RULES } from '../data/rules';

export const GET: APIRoute = ({ site }) =>
  new Response(
    JSON.stringify(
      {
        about: "When universities end access to Canvas, quoted from each university's own pages. login_lasts is empty when a rule names no length of time.",
        page: new URL('/canvas-access-after-graduation/', site).toString(),
        checked: CHECKED,
        license: 'MIT',
        universities: RULES,
        on_canvas_without_a_written_rule: NO_RULE,
      },
      null,
      1,
    ),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
