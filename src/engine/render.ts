// Small HTML builders for exported documents: rubrics, quizzes and CSV cells.
// The markup matches v2's so exports stay the same.
import { cleanCanvasHtml } from '../export/html';

/** Values that print sensibly in an export; objects never should. */
export type Scalar = string | number | boolean | null | undefined;

export function escapeHtml(value: Scalar): string {
  return String(value ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );
}

/** A points value without a redundant ".0". */
export function fmtPoints(value: Scalar): string {
  if (value == null || value === '') return '';
  const n = Number(value);
  return Number.isNaN(n) ? String(value) : String(n);
}

/** One CSV cell, quoted. */
export const csvCell = (value: Scalar) => `"${String(value ?? '').replace(/"/g, '""')}"`;
export const csvRow = (values: Scalar[]) => values.map(csvCell).join(',');

export interface RubricCriterion {
  id?: string;
  description?: string;
  long_description?: string;
  points?: number;
  criterion_use_range?: boolean;
  ratings?: { points?: number; description?: string; long_description?: string }[];
}

/** "high to >low" for range criteria, where low is the next lower tier (exclusive). */
export function ratingPointsLabel(
  points: number | undefined,
  allPoints: (number | undefined)[],
  useRange: boolean,
): string {
  if (points == null) return '';
  const p = Number(points);
  if (!useRange || Number.isNaN(p)) return fmtPoints(points);
  const lowers = allPoints.filter((x) => x != null && Number(x) < p).map(Number);
  const low = lowers.length ? Math.max(...lowers) : 0;
  return `${fmtPoints(p)} to >${fmtPoints(low)}`;
}

export function renderRubricDefinition(rubric: RubricCriterion[] | undefined): string {
  if (!Array.isArray(rubric) || rubric.length === 0) return '';
  let html =
    '<h3>Rubric</h3><table><thead><tr><th>Criterion</th><th>Points</th><th>Rating tiers</th></tr></thead><tbody>';
  for (const crit of rubric) {
    const useRange = !!crit.criterion_use_range;
    const allPoints = (crit.ratings ?? []).map((r) => r.points);
    const tiers = (crit.ratings ?? [])
      .map(
        (r) =>
          `<div><strong>${escapeHtml(ratingPointsLabel(r.points, allPoints, useRange))}</strong>: ${escapeHtml(r.description ?? '')}${r.long_description ? ` — ${escapeHtml(r.long_description)}` : ''}</div>`,
      )
      .join('');
    html += `<tr><td><strong>${escapeHtml(crit.description ?? '')}</strong>${crit.long_description ? `<div>${escapeHtml(crit.long_description)}</div>` : ''}</td><td>${fmtPoints(crit.points)}</td><td>${tiers}</td></tr>`;
  }
  return html + '</tbody></table>';
}

export function renderRubricAssessment(
  rubric: RubricCriterion[] | undefined,
  assessment: Record<string, { points?: number; comments?: string }> | undefined,
): string {
  if (!assessment || !Array.isArray(rubric) || rubric.length === 0) return '';
  let html =
    '<h3>Rubric assessment</h3><table><thead><tr><th>Criterion</th><th>Points</th><th>Comments</th></tr></thead><tbody>';
  for (const crit of rubric) {
    const a = assessment[crit.id ?? ''] ?? {};
    const pts = a.points != null ? `${fmtPoints(a.points)} / ${fmtPoints(crit.points)}` : '—';
    html += `<tr><td>${escapeHtml(crit.description ?? '')}</td><td>${pts}</td><td>${escapeHtml(a.comments ?? '')}</td></tr>`;
  }
  return html + '</tbody></table>';
}

interface QuizAnswer {
  id?: unknown;
  weight?: number;
  html?: string;
  text?: string;
  correct?: boolean;
  /** The other half of a matching question's pair. */
  right?: string;
  /** Which blank or dropdown of the question this fills. */
  blank_id?: string;
  numerical_answer_type?: string;
  exact?: Scalar;
  margin?: Scalar;
  start?: Scalar;
  end?: Scalar;
  approximate?: Scalar;
  precision?: Scalar;
  comments?: string;
  comments_html?: string;
}

export interface QuizQuestion {
  question_type?: string;
  question_text?: string;
  points_possible?: number;
  answers?: QuizAnswer[];
  /** Wrong options of a matching question, one per line. */
  matching_answer_incorrect_matches?: string | null;
  correct_comments?: string;
  correct_comments_html?: string;
  incorrect_comments?: string;
  incorrect_comments_html?: string;
  neutral_comments?: string;
  neutral_comments_html?: string;
}

function keyAnswerText(ans: QuizAnswer): string {
  if (ans.numerical_answer_type === 'range_answer')
    return `between ${fmtPoints(ans.start)} and ${fmtPoints(ans.end)}`;
  if (ans.numerical_answer_type === 'precision_answer')
    return `${fmtPoints(ans.approximate)} (${fmtPoints(ans.precision)} digits)`;
  if (ans.numerical_answer_type)
    return `${fmtPoints(ans.exact)}${Number(ans.margin) ? ` ± ${fmtPoints(ans.margin)}` : ''}`;
  const text = ans.html ? cleanCanvasHtml(ans.html) : escapeHtml(ans.text ?? '');
  return ans.right ? `${text} → ${escapeHtml(ans.right)}` : text;
}

const feedback = (label: string, html: string | undefined, text: string | undefined) => {
  const said = html ? cleanCanvasHtml(html) : escapeHtml(text ?? '');
  if (!said) return '';
  // The label goes on the first line of what was said, not above it.
  return /^<p[ >]/.test(said)
    ? said.replace(/^<p[^>]*>/, (p) => `${p}<em>${label}</em> `)
    : `<div><em>${label}</em> ${said}</div>`;
};

/** Teacher view: the question bank with correct answers marked. */
export function renderQuizQuestions(questions: QuizQuestion[]): string {
  if (!Array.isArray(questions) || questions.length === 0) return '';
  let html = '<h3>Questions &amp; answer key</h3>';
  questions.forEach((q, i) => {
    html += `<div class="quiz-question"><p><strong>Q${i + 1}.</strong> (${fmtPoints(q.points_possible)} pts) ${cleanCanvasHtml(q.question_text ?? '')}</p>`;
    // Per blank or dropdown, in the question's own order: Canvas mixes them.
    const blanks = [...new Set((q.answers ?? []).map((ans) => ans.blank_id))];
    const answers = blanks.flatMap((b) => (q.answers ?? []).filter((ans) => ans.blank_id === b));
    if (answers.length) {
      html += '<ul>';
      for (const ans of answers) {
        // Pairs and numbers are all answers; Canvas gives some of them no weight.
        const correct = Number(ans.weight) > 0 || !!ans.right || !!ans.numerical_answer_type;
        const blank = ans.blank_id ? `[${escapeHtml(ans.blank_id)}] ` : '';
        html += `<li>${correct ? '<strong>✓ </strong>' : ''}${blank}${keyAnswerText(ans)}${correct ? ' <em>(correct)</em>' : ''}${feedback(ans.right ? 'When wrong:' : 'Feedback:', ans.comments_html, ans.comments)}</li>`;
      }
      html += '</ul>';
    }
    const wrong = (q.matching_answer_incorrect_matches ?? '').split('\n').filter((w) => w.trim());
    if (wrong.length) html += `<p>Other options: ${wrong.map(escapeHtml).join(', ')}</p>`;
    html += feedback('When correct:', q.correct_comments_html, q.correct_comments);
    html += feedback('When wrong:', q.incorrect_comments_html, q.incorrect_comments);
    html += feedback('Always shown:', q.neutral_comments_html, q.neutral_comments);
    html += '</div>';
  });
  return html;
}

/** Student view: their own answers, when the instructor allows it. */
export function renderOwnQuizAnswers(questions: QuizQuestion[]): string {
  if (!Array.isArray(questions) || questions.length === 0) return '';
  let html = '<h3>Your answers</h3>';
  questions.forEach((q, i) => {
    html += `<div class="quiz-question"><p><strong>Q${i + 1}.</strong> ${cleanCanvasHtml(q.question_text ?? '')}</p>`;
    const answers = (q.answers ?? []).filter((a) => a.id != null);
    if (answers.length) {
      html += '<ul>';
      for (const ans of answers) {
        const text = ans.html ? cleanCanvasHtml(ans.html) : escapeHtml(ans.text ?? '');
        const mark =
          ans.correct === true
            ? ' <em>(correct)</em>'
            : ans.correct === false
              ? ' <em>(incorrect)</em>'
              : '';
        html += `<li>${text}${mark}</li>`;
      }
      html += '</ul>';
    }
    html += '</div>';
  });
  return html;
}
