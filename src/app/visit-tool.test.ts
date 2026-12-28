import { expect, it } from 'vitest';
import { signInStep } from './visit-tool';

const CANVAS = 'https://school.instructure.com/courses/1/external_tools/2';
const TOOL = 'https://school.panopto.com/Panopto/LTI/Login';
const hidden = '<input type="hidden" name="state" value="a&amp;b">';
const send = '<script>document.forms[0].submit()</script>';

it.each([
  [
    'Canvas sends you to the tool',
    CANVAS,
    `<form method="post" action="${TOOL}">${hidden}</form>`,
    TOOL,
  ],
  [
    'the tool sends you on, with a button for when scripts are off',
    TOOL,
    `<form method="POST" action="Done">${hidden}<noscript><input type="submit"></noscript></form>${send}`,
    'https://school.panopto.com/Panopto/LTI/Done',
  ],
  [
    'the tool checks cookies and goes to Canvas',
    TOOL,
    `<form><input type="hidden" value="https://canvas.instructure.com/api/lti/authorize_redirect?state=a"></form>`,
    'https://canvas.instructure.com/api/lti/authorize_redirect?state=a',
  ],
  [
    '"Sign out"',
    TOOL,
    `<form method="post" action="/logout">${hidden}<button>Sign out</button></form>`,
    null,
  ],
  [
    '"Sign out" next to a search',
    TOOL,
    `<form method="post" action="/logout">${hidden}</form><form></form>${send}`,
    null,
  ],
  [
    'a password to fill in',
    CANVAS,
    `<form method="post" action="${TOOL}"><input type="password" name="p"></form>`,
    null,
  ],
  [
    'a page that posts to itself',
    TOOL,
    `<form method="post" action="${TOOL}?a=1">${hidden}</form>${send}`,
    null,
  ],
  [
    'no https',
    CANVAS,
    `<form method="post" action="http://school.panopto.com/x">${hidden}</form>`,
    null,
  ],
])('takes the steps of a sign-in and no others: %s', (_, page, html, expected) => {
  const step = signInStep(html, new URL(page));
  expect(step?.url.href ?? null).toBe(expected);
  if (step?.body) expect([...step.body]).toEqual([['state', 'a&b']]);
});
