import type { Metadata } from 'next';
import { Paper } from '../../parts/Paper.tsx';
import { NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Terms · ${NAME}` };
export default function TermsPage() {
  return (
    <Paper at="/terms" title="The deal, in plain words">
      <h2>What Workterm does</h2>
      <p>
        It gathers public student jobs, compares them with what you’ve told it, and helps you write a resume and letter.
        It never applies for you and never messages anyone for you.
      </p>
      <h2>What it can’t promise</h2>
      <ul>
        <li>That a job is real, still open, or described correctly. Read the employer’s own post before you apply.</li>
        <li>That “You can apply” is right. It’s a reading of the post by a computer, and it makes mistakes.</li>
        <li>That you’ll get an interview or a job.</li>
        <li>Legal advice. The notes about Ontario’s rules are only pointers to the official page.</li>
      </ul>
      <h2>What you agree to</h2>
      <ul>
        <li>What you send to employers is true, and you’ve read it yourself.</li>
        <li>You only add proof that’s yours to share, and only name people who said yes.</li>
        <li>You don’t use Workterm to copy the job list in bulk, break in, or bother anyone.</li>
      </ul>
      <h2>Whose is it</h2>
      <p>
        Your resume and letters are yours. Job posts belong to the employers. The job list comes partly from coawp.com,
        shared under CC BY 4.0.
      </p>
      <h2>Still to be decided</h2>
      <ul>
        <li>Who runs Workterm in law, and which province’s rules apply.</li>
        <li>The youngest age allowed.</li>
        <li>What happens if someone breaks these rules.</li>
      </ul>
    </Paper>
  );
}
