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
        <li>Searches you saved, and your answers to interview questions about your resume.</li>
      </ul>
      <h2>What goes to the AI</h2>
      <p>
        When you add a resume, its text goes to Claude, an AI made by Anthropic, to be sorted into lines. That includes
        anything written on it. When you ask for a resume or letter, your lines and the job post go to Claude. The name,
        email, phone and place at the top of your resume are left out of that. If you start from questions instead of a
        resume, your answers go to Claude to be shortened, without sentences that hold contact details. Your citizenship
        or permit answer never goes to it.
      </p>
      <h2>What others can see</h2>
      <p>
        Nothing, unless you turn on a proof page. That page shows your name and only the lines you picked. It looks for
        emails, phone numbers, street addresses and postal codes and hides them. It can miss one, so read the page
        before you share it. It asks search engines to stay away, and doesn’t record who opened it.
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
