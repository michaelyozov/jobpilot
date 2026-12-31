import type { Metadata } from 'next';
import { Paper } from '../../parts/Paper.tsx';
import { NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Privacy · ${NAME}` };
export default function PrivacyPage() {
  return (
    <Paper at="/privacy" title="What Workterm knows about you">
      <p>You can look at every job without an account. If you make one, this is what it keeps.</p>
      <h2>What’s kept</h2>
      <ul>
        <li>Your email, and a scrambled form of your password that can’t be turned back.</li>
        <li>Your resume lines, and the answers you gave in setup. Every answer is optional.</li>
        <li>The resumes and letters you made, the jobs you saved, your notes, and the posts you applied to.</li>
        <li>Proof you attached, and which of it you chose to show.</li>
      </ul>
      <h2>What goes to the AI</h2>
      <p>
        When you add a resume, its text goes to Claude, an AI made by Anthropic, to be sorted into lines. That includes
        anything written on it. When you ask for a resume or letter, your lines and the job post go to Claude. Your
        name, email, phone and address are left out of that. Your citizenship or permit answer never goes to it.
      </p>
      <h2>What others can see</h2>
      <p>
        Nothing, unless you turn on a proof page. That page shows your name and only the lines you picked. It hides
        emails, phone numbers and postal codes, asks search engines to stay away, and doesn’t record who opened it.
      </p>
      <h2>Cookies</h2>
      <p>
        One keeps you signed in for 30 days. Others remember your colours and which jobs you’ve seen. There are no ads
        and no tracking.
      </p>
      <h2>Getting it back, or deleting it</h2>
      <p>
        Settings lets you download everything or delete your account. Deleting takes it out of the live database right
        away.
      </p>
      <h2>Still to be decided</h2>
      <ul>
        <li>Who to write to with a privacy question.</li>
        <li>Where the servers are, and how long backups last.</li>
        <li>How long an account nobody uses is kept.</li>
      </ul>
    </Paper>
  );
}
