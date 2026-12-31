import type { Metadata } from 'next';
import { Paper } from '../../parts/Paper.tsx';
import { NAME } from '../../lib/brand.ts';

export const metadata: Metadata = { title: `Reporting a job · ${NAME}` };
export default function ReportsPage() {
  return (
    <Paper at="/reports" title="What happens when you report a job">
      <p>Every job has a “Report this job” link at the bottom. Anyone can use it, with or without an account.</p>
      <h2>What’s kept</h2>
      <p>
        The job, the reason you picked, what you wrote and the time. Workterm doesn’t save who sent it, so it can’t
        write back to you.
      </p>
      <h2>What happens next</h2>
      <p>
        Reports go on a list for a person to read. Nothing is taken down automatically, so nobody can remove a real job
        by reporting it.
      </p>
      <h2>If it’s a scam</h2>
      <p>
        Real employers don’t ask you to pay for a job, buy gift cards, or cash a cheque and send part of it back. If you
        lost money or shared your SIN, call your bank and your local police, and tell the{' '}
        <a href="https://antifraudcentre-centreantifraude.ca/" target="_blank" rel="noreferrer">
          Canadian Anti-Fraud Centre
        </a>
        . Workterm doesn’t do that for you.
      </p>
      <h2>Still to be decided</h2>
      <ul>
        <li>Who reads the list, and how quickly.</li>
        <li>How long reports are kept.</li>
      </ul>
    </Paper>
  );
}
