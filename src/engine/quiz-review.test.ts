import { expect, it } from 'vitest';
import { renderQuizReviewPage } from './quiz-review';

// Canvas's markup per question type, cut down from its review pages and templates.
const answer = (classes: string, html: string) => `<div class="answer ${classes}">${html}</div>`;
const match = (left: string, choice: string) =>
  `<div class="select_answer" style="display:none;"><div class="answer_text">${left}</div></div>
   <div class="answer_match"><div class="answer_match_left">${left}</div><div class="answer_match_left_html" style="display:none;"></div>
   <div class="answer_match_right"><select class="question_input"><option value="" selected>${choice}</option></select></div></div>`;
const typed = (value: string) =>
  `<div class="form-control"><input type="text" class="question_input" value="${value}"></div>`;
const accepted = (value: string) =>
  `<div class="select_answer" style="display:none;"><div class="answer_text">${value}</div></div>
   <div class="short_answer"><input name="answer_text" value="${value}"></div>`;

it.each([
  [
    'matching_question',
    answer('selected_answer correct_answer', match('Moon landing', '1969')) +
      '<div class="clear"></div>' +
      answer('wrong_answer selected_answer', match('Sputnik', '1961')) +
      answer(
        'full-opacity',
        '<div class="answer_match_right"><div class="answer correct_answer"><div class="answer_text">1957</div></div></div>',
      ),
    ['✓ Moon landing → 1969', '✗ Sputnik → 1961 (correct: 1957)'],
  ],
  [
    'short_answer_question',
    answer('selected_answer wrong_answer', typed('Lyon')) +
      answer('correct_answer', accepted('Paris')),
    ['✗ Lyon', '◇ Paris'],
  ],
  [
    'numerical_question',
    answer('selected_answer wrong_answer', typed('3')) +
      answer(
        'correct_answer',
        '<div class="numerical_exact_answer answer_type"><span class="answer_exact">4</span> (with margin: <span>0</span>)</div><div class="numerical_range_answer answer_type" style="display: none;">Between 0 and 0</div>',
      ),
    ['✗ 3', '◇ 4 (with margin: 0)'],
  ],
  [
    'fill_in_multiple_blanks_question',
    `<div class="answer_group"><b class="answer-group-heading">Answer 1:</b>${answer('selected_answer correct_answer', 'red<div class="quiz_comment">Nice</div>')}${answer('skipped correct_answer', accepted('red'))}</div>`,
    ['✓ red'],
  ],
  [
    'file_upload_question',
    answer('selected_answer', '<div class="form-control"><a href="/files/1">essay.pdf</a></div>'),
    ['• essay.pdf'],
  ],
  // Nothing on the page says what was right: a chosen answer isn't called wrong.
  [
    'multiple_choice_question',
    answer('selected_answer unspecified_answer', '<div class="answer_text">Four</div>'),
    ['• Four'],
  ],
])('shows what the student answered: %s', (type, answers, expected) => {
  const html = renderQuizReviewPage(
    `<div id="questions"><div class="display_question question ${type}"><div class="question_text">Q</div><div class="answers">${answers}</div></div></div>`,
  );
  const page = new DOMParser().parseFromString(html ?? '', 'text/html');
  expect([...page.querySelectorAll('li')].map((li) => li.textContent)).toEqual(expected);
});
