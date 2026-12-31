import type { Profile } from './api.ts';

/** An invented student, for the front page only. */
export const SAM: Profile = {
  contact: { name: 'Sam Rivera', email: '', phone: '', location: '', links: [] },
  summary: '',
  education: [
    {
      id: 'd1',
      degree: 'BSc in Computer Science',
      school: 'Lakeside University',
      dates: 'Sept 2025 to Apr 2029',
      details: [],
    },
  ],
  skills: [{ group: 'Tools', items: ['Git', 'Excel'] }],
  projects: [
    {
      id: 'p1',
      title: 'Bus Tracker',
      org: '',
      dates: '2026',
      note: '',
      bullets: [
        { id: 'f1', text: 'Built a web app in Python and Flask that shows live bus times for 3 routes' },
        { id: 'f2', text: 'Stored trip history in PostgreSQL and wrote the SQL that finds late buses' },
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
      bullets: [{ id: 'f3', text: 'Tracked weekly stock counts in Excel' }],
    },
  ],
};
