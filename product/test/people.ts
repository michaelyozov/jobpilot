import type { Model, ModelRequest } from '../../src/core/model.ts';
import type { Profile } from '../../src/resume/profile.ts';
/** Invented people. Nobody real is in any test. */
export const SAM: Profile = {
  contact: {
    name: 'Sam Rivera',
    email: 'sam.rivera@example.com',
    phone: '555-0142',
    location: 'London, ON',
    links: ['github.com/example-sam'],
  },
  summary: '',
  education: [
    {
      id: 'd1',
      degree: 'BSc in Computer Science',
      school: 'Lakeside University',
      dates: 'Sept 2025 to Apr 2029',
      details: ['Courses: Data Structures, Databases'],
    },
  ],
  skills: [
    { group: 'Languages', items: ['Python', 'Java', 'SQL'] },
    { group: 'Tools', items: ['Git', 'Excel'] },
  ],
  projects: [
    {
      id: 'p1',
      title: 'Bus Tracker',
      org: '',
      dates: '2026',
      note: 'Python, Flask',
      bullets: [
        { id: 'f1', text: 'Built a web app in Python and Flask that shows live bus times for 3 routes' },
        { id: 'f2', text: 'Stored trip history in PostgreSQL and wrote unit tests for the parser' },
      ],
    },
  ],
  experience: [
    {
      id: 'e1',
      title: 'Cashier',
      org: 'Corner Grocer',
      dates: 'June 2025 to present',
      note: '',
      bullets: [
        { id: 'f3', text: 'Helped 100 customers a day and trained 2 new cashiers' },
        { id: 'f4', text: 'Tracked weekly stock counts in Excel' },
      ],
    },
  ],
};
export const SAM_TEXT = `Sam Rivera
sam.rivera@example.com | 555-0142 | London, ON | github.com/example-sam
Education
BSc in Computer Science, Lakeside University, Sept 2025 to Apr 2029
Courses: Data Structures, Databases
Skills
Languages: Python, Java, SQL
Tools: Git, Excel
Projects
Bus Tracker, 2026 (Python, Flask)
- Built a web app in Python and Flask that shows live bus times for 3 routes
- Stored trip history in PostgreSQL and wrote unit tests for the parser
Experience
Cashier, Corner Grocer, June 2025 to present
- Helped 100 customers a day and trained 2 new cashiers
- Tracked weekly stock counts in Excel
`;
/** Stands in for Claude in tests: instant, free, and does what the test tells it. */
export class FakeModel implements Model {
  asked: ModelRequest[] = [];
  answers: Record<string, unknown> = {};
  fail: Error | null = null;
  hold: Promise<unknown> | null = null;
  async generate<T>(r: ModelRequest): Promise<T> {
    this.asked.push(r);
    if (this.hold) await this.hold;
    if (this.fail) throw this.fail;
    const p = (r.schema as { properties: object }).properties,
      kind = 'contact' in p ? 'upload' : 'greeting' in p || 'paragraphs' in p ? 'letter' : 'resume';
    const a = this.answers[kind] ?? (kind === 'upload' ? SAM_READ : null);
    if (!a) throw new Error(`No pretend answer for ${kind}`);
    return structuredClone(typeof a === 'function' ? a(r) : a) as T;
  }
}
/** What Claude returns for Sam's resume: the same facts, without ids. */
export const SAM_READ = {
  ...SAM,
  education: SAM.education.map(({ id: _, ...e }) => e),
  projects: SAM.projects.map(({ id: _, ...e }) => ({ ...e, bullets: e.bullets.map((b) => b.text) })),
  experience: SAM.experience.map(({ id: _, ...e }) => ({ ...e, bullets: e.bullets.map((b) => b.text) })),
};
export const SAM_DRAFT = {
  summary: '',
  skills: [{ group: 'Languages', items: ['Python', 'SQL'] }],
  projects: [
    {
      id: 'p1',
      bullets: [{ text: 'Built a Python and Flask web app that shows live bus times for 3 routes', sources: ['f1'] }],
    },
  ],
  experience: [{ id: 'e1', bullets: [{ text: 'Trained 2 new cashiers', sources: ['f3'] }] }],
};
export const SAM_LETTER = {
  paragraphs: [
    {
      sentences: [
        { text: 'I would like to join Company 1 as a Developer Intern 1.', about: 'them', sources: [] },
        {
          text: 'I built a web app in Python and Flask that shows live bus times for 3 routes.',
          about: 'me',
          sources: ['f1'],
        },
      ],
    },
    { sentences: [{ text: 'At Corner Grocer I helped 100 customers a day.', about: 'me', sources: ['f3'] }] },
  ],
};
