import Link from 'next/link';
export default function Missing() {
  return (
    <main className="page narrow">
      <h1>That page isn’t here</h1>
      <p className="muted">The job may have been taken down, or the link is wrong.</p>
      <Link className="button main-action" href="/jobs">
        See open jobs
      </Link>
    </main>
  );
}
