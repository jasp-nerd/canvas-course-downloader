// A student's attempt at a classic quiz, read from Canvas's own review page.
// The quiz API leaves out what the student chose, and concluded courses refuse
// it, so this page is the only complete source. Its markup differs per question
// type: Canvas's `_display_question` and `_display_answer` templates.
import { cleanCanvasHtml } from '../export/html';
import { escapeHtml } from './render';

const oneLine = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const hidden = (el: Element) => /display:\s*none/.test(el.getAttribute('style') ?? '');

/** Canvas HTML that has to fit on one line of a list. */
export const inline = (html: string) =>
  cleanCanvasHtml(html)
    .replace(/<\/?p[^>]*>/gi, ' ')
    .trim();

export interface Line {
  html: string;
  selected: boolean;
  correct: boolean;
}

/** Canvas fills an answer in as HTML or as text; the other one is empty. */
function richText(el: Element, html: string, text: string): string {
  const rich = el.querySelector(html)?.innerHTML.trim();
  return rich ? inline(rich) : escapeHtml(oneLine(el.querySelector(text)?.textContent));
}

const valueOf = (input: Element | null) => oneLine(input?.getAttribute('value'));

/** What one answer row says, for the question's type. */
function answerText(answer: Element, type: string): string {
  if (type === 'matching_question') {
    const choice = oneLine(answer.querySelector('.answer_match_right option')?.textContent);
    const left = richText(answer, '.answer_match_left_html', '.answer_match_left');
    // The right answer is in the row below, only when the student was wrong and may see it.
    const below = answer.nextElementSibling?.nextElementSibling ?? answer.nextElementSibling;
    const row = [answer.nextElementSibling, below].find((el) => el?.matches('.full-opacity'));
    const right = oneLine(row?.querySelector('.correct_answer')?.textContent);
    return `${left} → ${escapeHtml(choice) || '<em>left blank</em>'}${right ? ` <em>(correct: ${escapeHtml(right)})</em>` : ''}`;
  }
  // What the student typed, or the file they handed in.
  const own = answer.querySelector('.form-control');
  if (own) {
    const typed = valueOf(own.querySelector('input.question_input'));
    const file = oneLine(own.querySelector('a')?.textContent);
    return escapeHtml(typed || file) || '<em>left blank</em>';
  }
  if (/^(short_answer|fill_in_multiple_blanks)_question$/.test(type)) {
    const accepted = answer.querySelector('.short_answer input');
    if (accepted) return escapeHtml(valueOf(accepted));
  }
  if (/^(numerical|calculated)_question$/.test(type)) {
    const shown = [...answer.querySelectorAll('[class*="numerical_"].answer_type')].find(
      (el) => !hidden(el),
    );
    if (shown) {
      for (const el of shown.querySelectorAll('[style]')) if (hidden(el)) el.remove();
      return escapeHtml(oneLine(shown.textContent));
    }
  }
  if (answer.querySelector('.answer_html, .answer_text'))
    return richText(answer, '.answer_html', '.answer_text');
  // A filled-in blank is plain text in the row, next to the teacher's comment.
  const row = answer.cloneNode(true) as Element;
  for (const comment of row.querySelectorAll('.quiz_comment')) comment.remove();
  return escapeHtml(oneLine(row.textContent));
}

function answerLines(scope: Element, type: string): Line[] {
  const lines: Line[] = [];
  for (const answer of scope.querySelectorAll('.answer')) {
    // Rows inside rows and Canvas's "the right answer was" rows belong to the answer above;
    // "skipped" ones are hidden on the page too.
    if (answer.matches('.full-opacity, .full-opacity *, .skipped')) continue;
    const html = answerText(answer, type);
    if (!html) continue;
    lines.push({
      html,
      selected: answer.matches('.selected_answer'),
      correct: answer.matches('.correct_answer'),
    });
  }
  // Canvas lists the accepted answers under what was typed, also when that was right.
  const typed = /^(short_answer|numerical|calculated)_question$/.test(type);
  return typed && lines[0]?.selected && lines[0].correct ? lines.slice(0, 1) : lines;
}

/** What was chosen and what was right, marked the same way for every kind of quiz. */
export function renderLines(lines: Line[], showsCorrectness: boolean): string {
  if (!lines.length) return '';
  const items = lines.map(({ html, selected, correct: right }) => {
    // What was right stays unsaid when the teacher hides it, whatever else came along.
    const correct = showsCorrectness && right;
    if (selected && correct) return `<li style="color:#16a34a;font-weight:600">✓ ${html}</li>`;
    if (selected && showsCorrectness)
      return `<li style="color:#dc2626;font-weight:600">✗ ${html}</li>`;
    if (selected) return `<li style="font-weight:600">• ${html}</li>`;
    if (correct) return `<li style="color:#16a34a">◇ ${html}</li>`;
    return `<li>${html}</li>`;
  });
  return `<ul>${items.join('')}</ul>`;
}

/** The question, with the student's words in its blanks: the sanitizer drops form fields. */
function questionText(question: Element): string {
  const text = question.querySelector('.question_text');
  if (!text) return '';
  for (const field of text.querySelectorAll('input, select')) {
    const value =
      field.tagName === 'SELECT'
        ? oneLine(
            (field.querySelector('option[selected]') ?? field.querySelector('option'))?.textContent,
          )
        : valueOf(field);
    field.replaceWith(value ? `[${value}]` : '[…]');
  }
  return cleanCanvasHtml(text.innerHTML);
}

/** Comments on the question and on the chosen answer, the teacher's own feedback among them. */
function comments(question: Element): string {
  const seen = new Set<string>();
  for (const comment of question.querySelectorAll('.quiz_comment')) {
    if (hidden(comment)) continue;
    const rich = comment.querySelector('.answer_comment_html, .question_comment_html');
    const html = rich?.innerHTML.trim()
      ? inline(rich.innerHTML)
      : escapeHtml(oneLine(comment.textContent));
    if (html) seen.add(html);
  }
  return [...seen].map((html) => `<p><strong>Comment:</strong> ${html}</p>`).join('');
}

/** The score, the questions and the student's answers; null when the page doesn't show them. */
export function renderQuizReviewPage(pageHtml: string): string | null {
  const doc = new DOMParser().parseFromString(pageHtml, 'text/html');
  const questions = [...doc.querySelectorAll('#questions .question')];
  if (!questions.length) return null;
  const score = ['.quiz-submission-data', '.submission_details', '.quiz_score']
    .map((selector) => oneLine(doc.querySelector(selector)?.textContent))
    .find(Boolean);
  let html = score ? `<p>${escapeHtml(score)}</p>` : '';
  questions.forEach((question, i) => {
    const type = /\b(?!display_)\w+_question\b/.exec(question.className)?.[0] ?? '';
    const points = oneLine(question.querySelector('.user_points, .points_awarded')?.textContent);
    html += `<div class="quiz-question"><p><strong>Q${i + 1}${points ? ` · ${escapeHtml(points)}` : ''}.</strong> ${questionText(question)}</p>`;
    // Without any .correct_answer the instructor hid correctness, so a chosen
    // answer must not be shown as wrong. Canvas marks wrong ones when it isn't hidden.
    const shows = question.querySelector('.answer.correct_answer, .answer.wrong_answer') !== null;
    const blanks = [...question.querySelectorAll('.answer_group')];
    const response = question.querySelector('.quiz_response_text');
    if (blanks.length)
      for (const blank of blanks) {
        const heading = oneLine(blank.querySelector('.answer-group-heading')?.textContent);
        html += `${heading ? `<p>${escapeHtml(heading)}</p>` : ''}${renderLines(answerLines(blank, type), shows)}`;
      }
    else if (response)
      html += `<p><strong>Your answer:</strong> ${cleanCanvasHtml(response.innerHTML) || '<em>left blank</em>'}</p>`;
    else html += renderLines(answerLines(question, type), shows);
    html += comments(question) + '</div>';
  });
  return html;
}
