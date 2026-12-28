// The access rules as open data: /canvas-access-rules.json and .csv, for people and AI tools.
import { CHECKED, ON_CANVAS, POLICIES } from './policies';
import { windowOf, WINDOWS } from './windows';

const label = (name: string) => WINDOWS.find((w) => w.id === windowOf(name))?.label ?? '';

export const RULES = POLICIES.map((p) => ({
  university: p.name,
  country: p.country,
  state: p.state ?? '',
  access_ends: p.ends,
  login_lasts: label(p.name),
  after_course_ends: p.course,
  after_graduating_or_leaving: p.account,
  sources: p.sources,
}));
export const NO_RULE = ON_CANVAS.map((s) => ({ university: s.name, country: s.country, state: s.state ?? '', canvas_page: s.source }));
export { CHECKED };
