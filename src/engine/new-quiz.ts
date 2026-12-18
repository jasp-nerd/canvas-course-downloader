// New Quizzes as a document: a student's attempts, or a teacher's answer key.
// Every kind of question has its own shape for what there was to choose from,
// what was answered and what was right. A kind we don't know keeps its question
// and score, and says that the rest is in Canvas.
import type { NewQuizAttempt, NewQuizItem, NewQuizItemResult } from '../canvas/new-quizzes';
import { formatDate } from '../export/format';
import { cleanCanvasHtml } from '../export/html';
import { inline, renderLines, type Line } from './quiz-review';
import { escapeHtml, fmtPoints } from './render';

type Dict = Record<string, unknown>;
const dict = (value: unknown): Dict =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : {};
const list = (value: unknown): Dict[] => (Array.isArray(value) ? value.map(dict) : []);
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : '';
const points = (value: number | null | undefined) =>
  value == null ? '–' : fmtPoints(Math.round(value * 100) / 100);
const blank = '<em>left blank</em>';
const right = (html: string) => ` <em>(correct: ${html})</em>`;
const ul = (items: string[]) =>
  items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '';

/** Every id in a question with the text it stands for. */
function labelsOf(data: Dict): Map<string, string> {
  const labels = new Map<string, string>();
  const add = (entry: Dict) => {
    if (entry.id != null) labels.set(text(entry.id), inline(text(entry.item_body)));
  };
  const group = (value: unknown) =>
    (Array.isArray(value) ? list(value) : Object.values(dict(value)).map(dict)).forEach(add);
  for (const key of ['choices', 'questions', 'categories', 'distractors', 'word_bank_choices'])
    group(data[key]);
  for (const b of list(data.blanks)) group(b.choices);
  if (data.true_choice != null) labels.set('true', escapeHtml(text(data.true_choice)));
  if (data.false_choice != null) labels.set('false', escapeHtml(text(data.false_choice)));
  return labels;
}

/** Options in the order the student saw them. */
function optionIds(data: Dict): string[] {
  if (data.true_choice != null) return ['true', 'false'];
  return list(data.choices)
    .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
    .map((c) => text(c.id));
}

/** The question itself, with words in its blanks and numbers for its variables. */
function questionBody(item: NewQuizItem, fill: (blankId: string) => string | undefined): string {
  const doc = new DOMParser().parseFromString(item.item_body ?? '', 'text/html');
  for (const el of doc.querySelectorAll('[id^="blank_"]'))
    el.replaceWith(`[${fill(el.id.slice('blank_'.length)) || '…'}]`);
  let html = doc.body.innerHTML;
  for (const v of list(item.interaction_data?.variables))
    if (v.value != null) html = html.replaceAll(`\`${text(v.name)}\``, escapeHtml(text(v.value)));
  return cleanCanvasHtml(html);
}

/** `{ id: { user_responded, result_score } }`, how Canvas marks options. */
const marked = (value: unknown, ids: string[], labels: Map<string, string>): Line[] =>
  ids.map((id) => {
    const mark = dict(dict(value)[id]);
    return {
      html: labels.get(id) || escapeHtml(id),
      selected: mark.user_responded === true,
      correct: Number(mark.result_score ?? 0) > 0,
    };
  });

/** One answer next to the right one, for a pair, a place in an order or a blank. */
function compared(own: string, correct: string, isRight: boolean | undefined, before = ''): string {
  const line = `${before}${own || blank}${correct && correct !== own ? right(correct) : ''}`;
  if (isRight === undefined) return line;
  return isRight
    ? `<span style="color:#16a34a;font-weight:600">✓ ${before}${own || blank}</span>`
    : `<span style="color:#dc2626;font-weight:600">✗ ${line}</span>`;
}

const isRight = (mark: Dict): boolean | undefined =>
  typeof mark.correct === 'boolean'
    ? mark.correct
    : mark.result_score == null
      ? undefined
      : Number(mark.result_score) > 0;

const accepted = (value: unknown, labels: Map<string, string>): string =>
  (Array.isArray(value) ? value : [value])
    .map((v) => labels.get(text(v)) ?? escapeHtml(text(v)))
    .filter(Boolean)
    .join(' or ');

/** A blank's answer and the right one; dropdowns mark their options, the rest is typed. */
function blankAnswer(mark: Dict, labels: Map<string, string>) {
  if (mark.value === undefined)
    return {
      own: accepted(mark.user_response, labels),
      correct: accepted(mark.correct_answer, labels),
    };
  const options = Object.entries(dict(mark.value));
  const find = (test: (m: Dict) => boolean) =>
    options.filter(([, m]) => test(dict(m))).map(([id]) => id);
  return {
    own: accepted(
      find((m) => m.user_responded === true),
      labels,
    ),
    correct: accepted(
      find((m) => Number(m.result_score ?? 0) > 0),
      labels,
    ),
  };
}

function studentAnswer(item: NewQuizItem, result: NewQuizItemResult | undefined): string {
  const data = dict(item.interaction_data);
  const labels = labelsOf(data);
  const scored = result?.scored_data;
  const value = scored?.value;
  const shows = typeof scored?.correct === 'boolean';
  // Only what was answered when the teacher hides what was right.
  const against = (own: string, correct: string, mark: Dict, before = '') =>
    shows ? compared(own, correct, isRight(mark), before) : `${before}${own || blank}`;
  switch (item.interaction_type?.slug) {
    case 'choice':
    case 'multi-answer':
    case 'true-false':
      return renderLines(marked(value, optionIds(data), labels), shows);
    case 'numeric':
    case 'formula': {
      const own = dict(value);
      const range =
        own.start != null && own.end != null ? `${text(own.start)} to ${text(own.end)}` : '';
      return ul([
        against(
          escapeHtml(text(own.user_response)),
          escapeHtml(text(own.correct_answer) || range),
          own,
        ),
      ]);
    }
    case 'ordering': {
      // The teacher can name both ends, e.g. "Oldest" and "Newest".
      const { top_label: top, bottom_label: bottom } = item.properties ?? {};
      const end = (label?: string | null) => (label ? `<p>${escapeHtml(label)}</p>` : '');
      return `${end(top)}<ol>${list(value)
        .map(
          (v) =>
            `<li>${against(labels.get(text(v.user_responded)) ?? '', labels.get(text(v.value)) ?? '', v)}</li>`,
        )
        .join('')}</ol>${end(bottom)}`;
    }
    case 'matching':
      return ul(
        list(value).map((v) =>
          against(
            inline(text(v.user_responded)),
            inline(text(v.value)),
            v,
            `${labels.get(text(v.id)) ?? ''} → `,
          ),
        ),
      );
    case 'categorization': {
      const given = dict(value);
      const order = Array.isArray(data.category_order)
        ? data.category_order.map(text)
        : Object.keys(dict(data.categories));
      return order
        .map((id) => {
          const items = dict(dict(given[id]).value);
          const lines = renderLines(marked(items, Object.keys(items), labels), shows);
          return `<p>${labels.get(id) ?? ''}</p>${lines || `<ul><li>${blank}</li></ul>`}`;
        })
        .join('');
    }
    case 'rich-fill-blank':
      return ul(
        list(data.blanks).map((b) => {
          const mark = dict(dict(value)[text(b.id)]);
          const { own, correct } = blankAnswer(mark, labels);
          return against(own, correct, mark);
        }),
      );
    case 'essay':
      return `<p><strong>Your answer:</strong></p><div>${cleanCanvasHtml(text(value)) || blank}</div>`;
    case 'file-upload': {
      const files = list(value).map((f) => escapeHtml(text(f.name)));
      return `<p><strong>Your files:</strong> ${files.join(', ') || blank}${files.length ? ' <em>(only in Canvas)</em>' : ''}</p>`;
    }
    default:
      return '<p><em>The answer to this kind of question is only in Canvas.</em></p>';
  }
}

/** Every text in a feedback object: Canvas sends only what applies to this answer. */
function feedbackTexts(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() ? [inline(value)] : [];
  return value && typeof value === 'object' ? Object.values(value).flatMap(feedbackTexts) : [];
}

const heading = (n: number, label: string) =>
  `<p><strong>Q${n}${label ? ` (${label})` : ''}</strong></p>`;

/** The score, questions and answers of each attempt. */
export function renderNewQuizAttempts(attempts: NewQuizAttempt[]): string {
  const instructions = attempts.find((a) => a.instructions)?.instructions;
  let html = instructions ? `<div>${cleanCanvasHtml(instructions)}</div>` : '';
  html += '<h3>Your result</h3>';
  for (const attempt of attempts) {
    const score = `${points(attempt.score)} / ${points(attempt.points)}`;
    html +=
      attempts.length > 1
        ? `<h4>Attempt ${attempt.number ?? ''}: ${score}</h4>`
        : `<p><strong>Score:</strong> ${score}</p>`;
    if (attempt.submittedAt) html += `<p>Finished ${formatDate(attempt.submittedAt)}</p>`;
    if (!attempt.questions.length)
      html += '<p><em>Your teacher has hidden the questions and answers.</em></p>';
    let stimulus: string | undefined;
    attempt.questions.forEach(({ item, result, stimulus: shared, ...q }, i) => {
      const about = shared ? JSON.stringify(shared) : undefined;
      if (shared && about !== stimulus)
        html += `<h5>${escapeHtml(shared.title ?? '')}</h5>${[shared.instructions, shared.body]
          .filter(Boolean)
          .map((part) => `<div>${cleanCanvasHtml(part)}</div>`)
          .join('')}`;
      stimulus = about;
      const waiting = result?.scored_data?.grade_status === 'waiting';
      const outOf = points(result?.points_possible ?? q.points);
      const marks = dict(result?.scored_data?.value);
      const labels = labelsOf(dict(item.interaction_data));
      html += `<div class="quiz-question">${heading(i + 1, waiting ? `not graded yet, out of ${outOf}` : `${points(result?.score)} / ${outOf}`)}<div>${questionBody(item, (id) => inline(blankAnswer(dict(marks[id]), labels).own).replace(/<[^>]+>/g, ''))}</div>`;
      html += studentAnswer(item, result);
      const comments = new Set([
        ...feedbackTexts(result?.answer_feedback),
        ...feedbackTexts(result?.feedback),
      ]);
      for (const comment of comments) html += `<p><strong>Comment:</strong> ${comment}</p>`;
      html += '</div>';
    });
  }
  return html;
}

/** An item as a teacher gets it, with what counts as right. */
export interface NewQuizKeyItem {
  entry_type?: string;
  points_possible?: number;
  position?: number;
  entry?: NewQuizItem & {
    /** The teachers' API has the kind of question here, the students' pages in `interaction_type`. */
    interaction_type_slug?: string;
    title?: string;
    body?: string;
    instructions?: string;
    scoring_data?: Dict;
    feedback?: { neutral?: string; correct?: string; incorrect?: string };
    answer_feedback?: Record<string, string>;
    /** An entry from an item bank wraps the question. */
    entry?: NewQuizKeyItem['entry'];
  };
}

const green = (html: string) => `<span style="color:#16a34a;font-weight:600">✓ ${html}</span>`;

function numericRule(rule: Dict): string {
  if (rule.start != null && rule.end != null) return `${text(rule.start)} to ${text(rule.end)}`;
  const margin = text(rule.margin);
  const precision = text(rule.precision);
  return `${text(rule.value)}${margin && margin !== '0' ? ` (give or take ${margin}${rule.margin_type === 'percent' ? '%' : ''})` : ''}${precision ? ` (${precision} ${rule.precision_type === 'decimals' ? 'decimals' : 'significant digits'})` : ''}`;
}

function keyAnswer(entry: NonNullable<NewQuizKeyItem['entry']>): string {
  const data = dict(entry.interaction_data);
  const labels = labelsOf(data);
  const scoring = dict(entry.scoring_data);
  const value = scoring.value;
  switch (entry.interaction_type_slug) {
    case 'choice':
    case 'multi-answer':
    case 'true-false': {
      const answers = new Set((Array.isArray(value) ? value : [value]).map(text));
      return ul(
        optionIds(data).map((id) => {
          const label = labels.get(id) || escapeHtml(id);
          const comment = inline(entry.answer_feedback?.[id] ?? '');
          return `${answers.has(id) ? green(label) : label}${comment ? `<br><em>${comment}</em>` : ''}`;
        }),
      );
    }
    case 'numeric':
      return ul(list(value).map((rule) => green(escapeHtml(numericRule(rule)))));
    case 'formula':
      return ul([green(escapeHtml(text(dict(value).formula)))]);
    case 'ordering':
      return `<ol>${(Array.isArray(value) ? value : []).map((id) => `<li>${labels.get(text(id)) ?? ''}</li>`).join('')}</ol>`;
    case 'matching': {
      const extra = dict(scoring.edit_data).distractors;
      return (
        ul(
          list(data.questions).map(
            (q) => `${labels.get(text(q.id)) ?? ''} → ${inline(text(dict(value)[text(q.id)]))}`,
          ),
        ) +
        (Array.isArray(extra) && extra.length
          ? `<p>Other options: ${extra.map((e) => inline(text(e))).join(', ')}</p>`
          : '')
      );
    }
    case 'categorization':
      return list(value)
        .map((category) => {
          const items = dict(category.scoring_data).value;
          return `<p>${labels.get(text(category.id)) ?? ''}</p>${ul((Array.isArray(items) ? items : []).map((id) => labels.get(text(id)) ?? ''))}`;
        })
        .join('');
    case 'rich-fill-blank':
      return ul(
        list(value).map((b) => {
          const options = list(list(data.blanks).find((x) => x.id === b.id)?.choices);
          const correct = accepted(dict(b.scoring_data).value, labels);
          const others = options
            .map((o) => labels.get(text(o.id)) ?? '')
            .filter((o) => o !== correct);
          return `${green(correct)}${others.length ? `, not ${others.join(', ')}` : ''}`;
        }),
      );
    case 'essay':
      return text(value)
        ? `<p><strong>Grading notes:</strong></p><div>${cleanCanvasHtml(text(value))}</div>`
        : '';
    case 'file-upload':
      return '<p><em>Students hand in a file.</em></p>';
    default:
      return '<p><em>The answer to this kind of question is only in Canvas.</em></p>';
  }
}

/** Every question with its right answer and feedback. */
export function renderNewQuizKey(
  instructions: string | undefined,
  items: NewQuizKeyItem[],
): string {
  let html = instructions ? `<div>${cleanCanvasHtml(instructions)}</div>` : '';
  if (items.length) html += '<h3>Questions &amp; answer key</h3>';
  let n = 0;
  for (const item of [...items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
    const entry = item.entry?.entry ?? item.entry;
    if (!entry) continue;
    if (!entry.interaction_type_slug) {
      // A text that several questions are about, or questions drawn from an item bank.
      const parts = [entry.instructions, entry.body].filter(Boolean);
      html += `<h4>${escapeHtml(entry.title ?? '')}</h4>${
        item.entry_type === 'Bank'
          ? '<p><em>Canvas draws questions from this item bank for each student. They are only in Canvas.</em></p>'
          : parts.map((part) => `<div>${cleanCanvasHtml(part)}</div>`).join('')
      }`;
      continue;
    }
    const words = new Map(
      list(dict(entry.scoring_data).value).map((b) => [
        text(b.id),
        text(dict(b.scoring_data).blank_text),
      ]),
    );
    html += `<div class="quiz-question">${heading(++n, `${points(item.points_possible)} ${item.points_possible === 1 ? 'point' : 'points'}`)}<div>${questionBody(entry, (id) => words.get(id))}</div>${keyAnswer(entry)}`;
    const { correct, incorrect, neutral } = entry.feedback ?? {};
    for (const [label, comment] of [
      ['When correct', correct],
      ['When wrong', incorrect],
      ['Always shown', neutral],
    ])
      if (comment && inline(comment)) html += `<p><em>${label}: ${inline(comment)}</em></p>`;
    html += '</div>';
  }
  return html;
}
