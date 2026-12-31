import type { Profile } from '../../src/resume/profile.ts';
/** Invented people. Nobody real is in any test. */
export const SAM: Profile = {
  contact: { name: 'Sam Rivera', email: 'sam.rivera@example.com', phone: '555-0142', location: 'London, ON', links: ['github.com/example-sam'] }, summary: '',
  education: [{ id: 'd1', degree: 'BSc in Computer Science', school: 'Lakeside University', dates: 'Sept 2025 to Apr 2029', details: ['Courses: Data Structures, Databases'] }],
  skills: [{ group: 'Languages', items: ['Python', 'Java', 'SQL'] }, { group: 'Tools', items: ['Git', 'Excel'] }],
  projects: [{ id: 'p1', title: 'Bus Tracker', org: '', dates: '2026', note: 'Python, Flask', bullets: [{ id: 'f1', text: 'Built a web app in Python and Flask that shows live bus times for 3 routes' }, { id: 'f2', text: 'Stored trip history in PostgreSQL and wrote unit tests for the parser' }] }],
  experience: [{ id: 'e1', title: 'Cashier', org: 'Corner Grocer', dates: 'June 2025 to present', note: '', bullets: [{ id: 'f3', text: 'Helped 100 customers a day and trained 2 new cashiers' }, { id: 'f4', text: 'Tracked weekly stock counts in Excel' }] }],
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
