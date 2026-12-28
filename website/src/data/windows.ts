// How long the login lasts after graduating or leaving, for the schools in policies.ts that state a
// length. Read by hand from each school's own words (`account` there, `course` never counts), so a
// school with no length ("shortly after") or a fixed calendar date is left out, not guessed.
import { POLICIES } from './policies';

export const WINDOWS = [
  {
    id: 'month',
    label: 'Within a month',
    schools: [
      'Colorado State University Global', 'UC Davis', 'UC Santa Barbara', 'University of North Carolina at Chapel Hill',
      'University of Pittsburgh', 'Brown University', 'University of Tennessee, Knoxville', 'Texas A&M University',
      'James Madison University', 'Temple University', 'RMIT University', 'University of Twente', 'University of Auckland',
      'Swansea University', 'Keio University (K-LMS = Canvas)', 'National Taiwan University (NTU COOL = Canvas)',
    ],
  },
  {
    id: 'half-year',
    label: '1 to 6 months',
    schools: [
      'Pepperdine University', 'Stanford University', 'Johns Hopkins University', 'Tufts University', 'Boston College',
      'Dartmouth College', 'Stevens Institute of Technology', 'Case Western Reserve University', 'Carnegie Mellon University',
      'University of Virginia', 'Penn State University', 'Western Washington University', 'University of Iowa',
      'Plymouth State University', 'Keene State College', 'University of New Hampshire',
      'Hong Kong University of Science and Technology (HKUST)', 'University of Galway',
      'Eindhoven University of Technology (TU/e)', 'Erasmus University Rotterdam', 'University of Amsterdam (UvA)',
      'Vrije Universiteit Amsterdam', 'Liverpool John Moores University', 'Queen’s University Belfast', 'University of Oslo',
    ],
  },
  {
    id: 'year',
    label: '7 to 12 months',
    schools: [
      'University of Alaska Fairbanks', 'San Diego State University', 'San José State University', 'Yale University',
      'University of Illinois Urbana-Champaign', 'University of Kansas', 'University of Kentucky', 'Tulane University',
      'University of Maryland (Smith School of Business)', 'University of Massachusetts Dartmouth',
      'Missouri University of Science and Technology', 'University of Missouri', 'University of Missouri-Kansas City',
      'University of Missouri-St. Louis', 'University of Nebraska-Lincoln', 'University of North Carolina at Charlotte',
      'Miami University', 'Oregon State University', 'Portland State University', 'University of Oregon', 'Rice University',
      'University of Northern Colorado', 'University of Melbourne', 'University College Cork', 'Karolinska Institutet',
      'University of Gothenburg', 'Uppsala University (Studium = Canvas)', 'Lund University', 'Newcastle University',
    ],
  },
  {
    id: 'longer',
    label: 'More than a year',
    schools: [
      'Cal Poly San Luis Obispo', 'Kansas State University', 'Morgan State University', 'University of Massachusetts Boston',
      'University of Massachusetts Lowell', 'Ohio State University', 'Metropolitan State University of Denver',
      'Cornell University', 'University of Washington (Seattle)', 'Georgetown University',
      'Queensland University of Technology', 'Umeå University', 'University of Sussex',
    ],
  },
  {
    id: 'open',
    label: 'No end date',
    schools: [
      'UC Irvine', 'Brigham Young University-Idaho', 'University of Chicago', 'New Jersey Institute of Technology',
      'Rutgers University', 'Washington University in St. Louis', 'Southern Methodist University (SMU)',
      'University of Pennsylvania', 'University of Wisconsin–Madison', 'University of Technology Sydney',
    ],
  },
] as const;

export type WindowId = (typeof WINDOWS)[number]['id'];

const all = WINDOWS.flatMap((w) => [...w.schools] as string[]);
for (const name of all) {
  if (!POLICIES.some((p) => p.name === name)) throw new Error(`windows.ts names an unknown school: ${name}`);
}
if (new Set(all).size !== all.length) throw new Error('windows.ts lists a school twice');

export const STATED = all.length;
const count = (...ids: WindowId[]) => WINDOWS.filter((w) => ids.includes(w.id)).reduce((n, w) => n + w.schools.length, 0);
export const WITHIN_YEAR = count('month', 'half-year', 'year');
export const WITHIN_HALF_YEAR = count('month', 'half-year');
export const WITHIN_MONTH = count('month');
// The same count for the United States only.
const us = (...ids: WindowId[]) =>
  WINDOWS.filter((w) => ids.includes(w.id))
    .flatMap((w) => [...w.schools] as string[])
    .filter((n) => POLICIES.find((p) => p.name === n)!.country === 'United States').length;
export const US_STATED = us('month', 'half-year', 'year', 'longer', 'open');
export const US_WITHIN_YEAR = us('month', 'half-year', 'year');
export const US_WITHIN_HALF_YEAR = us('month', 'half-year');
export const US_WITHIN_MONTH = us('month');
export const windowOf = (name: string): WindowId | '' =>
  WINDOWS.find((w) => (w.schools as readonly string[]).includes(name))?.id ?? '';
