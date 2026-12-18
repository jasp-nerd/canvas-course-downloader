import { expect, it } from 'vitest';
import type { ToolPage } from './page';
import { readReadingList } from './read-list';
import { countReadings, type ReadingList, type ReadingSection } from './reading-list';

/** A tool's page that answers from a table, by path without its query. */
function page(address: string, answers: Record<string, unknown>): ToolPage {
  const self: ToolPage = {
    url: new URL(address),
    until: (found) => Promise.resolve(found(self.url)),
    go(next) {
      self.url = new URL(next);
      return Promise.resolve();
    },
    size: () => Promise.resolve(0),
    header: () => Promise.resolve(null),
    fetched: () => Promise.resolve(null),
    get(request) {
      const path = typeof request === 'string' ? request : request.path;
      const answer = answers[path.split('?')[0]!];
      return Promise.resolve(
        answer === undefined ? null : typeof answer === 'string' ? answer : JSON.stringify(answer),
      );
    },
  };
  return self;
}

/** A section's contents in order: readings, notes, and how many readings a subsection has. */
const lines = (s: ReadingSection) =>
  s.contents.map((b) =>
    'reading' in b
      ? [b.reading.title, b.reading.type, b.reading.authors?.join('; ')]
          .concat(
            b.reading.details?.join(', '),
            b.reading.note ?? b.reading.noteHtml,
            b.reading.url,
          )
          .filter(Boolean)
          .join(' | ')
      : 'section' in b
        ? `> ${b.section.name}: ${countReadings(b.section)}`
        : `note: ${b.noteHtml}`,
  );
const outline = (list: ReadingList | null) =>
  list && {
    name: list.name,
    sections: list.contents.flatMap((b) =>
      'section' in b ? [[b.section.name, ...lines(b.section)]] : [],
    ),
  };

const ID = '00000000-1111-2222-3333-444444444444';
const ORDER = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#_';
const NAME = 'http://rdfs.org/sioc/spec/name';
const about = (kind: string, id: string, name: string, parts: string[]) => ({
  [`http://lists.example.ac.uk/${kind}/${id}`]: {
    [NAME]: [{ value: name }],
    ...Object.fromEntries(
      parts.map((p, i) => [`${ORDER}${i + 1}`, [{ value: `http://lists.example.ac.uk/${p}` }]]),
    ),
  },
});

it('reads a Talis list from its three exports', async () => {
  const list = await readReadingList(
    page(`https://rl.talis.com/3/example/lists/${ID}.html?lti=1`, {
      [`/lists/${ID}.json`]: about('lists', ID, 'Logic', ['sections/S-2', 'sections/S-1']),
      '/sections/S-2.json': about('sections', 'S-2', 'Week 1', ['items/B', 'items/A']),
      '/sections/S-1.json': about('sections', 'S-1', 'Week 2', []),
      [`/lists/${ID}.csv`]: `"Date Added",Title,Type,"Item Link",DOI,Importance,"Note for Student","Part of"
x,"Sets, and ""more""",Book,http://lists.example.ac.uk/items/a.html,,Essential,"Chapter 1",
x,"Sets, and ""more""",Book,http://lists.example.ac.uk/items/b.html,,Essential,"Chapter 2",`,
      [`/lists/${ID}.ris`]: `TY  - BOOK
TI  - Sets, and "more"
N1  - Chapter 2
AU  - Doe, Jane
PB  - Sons &amp; Co
UR  - https://books.example/2
ER  -

TY  - BOOK
TI  - Sets, and "more"
N1  - Chapter 1
UR  - https://books.example/1
ER  - `,
    }),
  );
  expect(outline(list)).toEqual({
    name: 'Logic',
    sections: [
      [
        'Week 1',
        'Sets, and "more" | Book | Doe, Jane | Sons & Co | Chapter 2 | https://books.example/2',
        'Sets, and "more" | Book | Chapter 1 | https://books.example/1',
      ],
      ['Week 2'],
    ],
  });
});

it('reads a Leganto list, with notes to students and without hidden readings', async () => {
  const list = await readReadingList(
    page('https://example.alma.exlibrisgroup.com/leganto/nui/lists/123?auth=SAML', {
      '/leganto/rl/main/lists/123': {
        object: {
          name: 'Logic',
          sections: [
            { name: 'Extra', order: 1, indentation: 1, citations: [{ dc: { title: 'C' } }] },
            {
              name: 'Week 1',
              order: 0,
              citations: [
                { order: 2, hide: true, dc: { title: 'Not for students' } },
                {
                  id: '9',
                  order: 1,
                  secondaryType: 'CR',
                  dc: { title: 'On sets /', creator: 'Doe, Jane,', doi: '10.1000/1', date: '2020' },
                },
                // A teacher's note between two readings stays between them.
                { order: 3, secondaryType: 'NOTE', dc: { rlterms_note: '<p>Then this.</p>' } },
                { order: 4, dc: { title: 'On sums' } },
              ],
            },
          ],
        },
      },
      '/leganto/rl/main/lists/123/additionalinfo': {
        citations: { 9: { socialStatistics: { publicNote: '<p>Only page 3</p>' } } },
      },
    }),
  );
  expect(outline(list)).toEqual({
    name: 'Logic',
    sections: [
      [
        'Week 1',
        'On sets | Article | Doe, Jane | 2020 | <p>Only page 3</p> | https://doi.org/10.1000/1',
        'note: <p>Then this.</p>',
        'On sums',
        '> Extra: 1',
      ],
    ],
  });
});

it('reads a Keylinks list without the note for staff', async () => {
  const list = await readReadingList(
    page('https://lists.example.edu/new-ui/hierarchy/list/12', {
      '/api2/lists/12': {
        name: 'Logic',
        private_note: 'for staff',
        sections: [
          {
            title: 'Week 1',
            materials: [
              {
                note: 'Chapter 4',
                web_link: 'https://books.example/4',
                metadata: {
                  type: 'article-journal',
                  title: 'On sets',
                  author: [{ literal: 'J Doe' }],
                },
              },
            ],
            subsections: [{ title: 'More' }],
          },
        ],
      },
    }),
  );
  expect(outline(list)).toEqual({
    name: 'Logic',
    sections: [
      ['Week 1', 'On sets | Article | J Doe | Chapter 4 | https://books.example/4', '> More: 0'],
    ],
  });
  expect(JSON.stringify(list)).not.toContain('staff');
});
