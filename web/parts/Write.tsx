'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api, take, type Job, type Me, type MyLetter, type MyResume, type Profile } from '../lib/api.ts';
import { Bar } from './Bar.tsx';
import { NotesPage } from './BackUp.tsx';
import { BackTo, deskColor, Tabs, type View } from './Desk.tsx';
import { LetterPage } from './LetterPage.tsx';
import type { MyProof } from './MyProof.tsx';
import { Wait } from './Resume.tsx';
import { ResumePage } from './ResumePage.tsx';
import { SharePage, type MyShare } from './SharePage.tsx';

/** One page for one job, edited on the page itself. */
export function Write({
  job,
  me,
  view,
  resume: r0,
  first,
  profile,
  today,
  proofs,
  share,
}: {
  job: Job;
  me: Me;
  view: View;
  resume: MyResume | null;
  first: MyLetter | null;
  profile: Profile;
  today: string;
  proofs?: MyProof[] | undefined;
  share?: MyShare | undefined;
}) {
  const client = useQueryClient(),
    isLetter = view === 'letter',
    id = String(job.id),
    key = [isLetter ? 'letter' : 'resume', id],
    what = isLetter ? 'cover letter' : 'resume';
  const q = useQuery<MyResume | MyLetter>({
      queryKey: key,
      queryFn: () =>
        isLetter
          ? take(api.jobs[':id'].letter.$get({ param: { id } }))
          : take(api.jobs[':id'].resume.$get({ param: { id } })),
      initialData: (isLetter ? first : r0)!,
      refetchInterval: (x) => (x.state.data?.work?.state === 'running' ? 1500 : false),
      refetchOnWindowFocus: false,
    }),
    d = q.data,
    running = d.work?.state === 'running';
  const make = useMutation({
    /** `drop` lets go of edits to the old page, once the new one is on its way. */
    mutationFn: async (drop: (() => void) | null) => {
      await (isLetter
        ? take(api.jobs[':id'].letter.$post({ param: { id } }))
        : take(api.jobs[':id'].resume.$post({ param: { id } })));
      drop?.();
    },
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const wrong = make.error?.message ?? (d.work?.state === 'failed' ? d.work.problem : null),
    problem = wrong && !running && (
      <p className="problem" role="alert">
        {wrong}
      </p>
    ),
    who = me?.email ?? '';
  const again = (s: { flush: () => Promise<unknown>; drop: () => void }): ReactNode => (
    <button
      className="button plain"
      disabled={make.isPending}
      onClick={() => {
        if (!confirm(`Write a new ${what}? Your edits to this one will be replaced.`)) return;
        // Edits still on their way are saved first, so they can't land on top of the new one.
        void s
          .flush()
          .catch(() => {})
          .then(() => make.mutate(s.drop));
      }}
    >
      Write it again
    </button>
  );
  const mine = 'resume' in d ? d.resume : d.letter,
    ready = !running && mine;
  return (
    <>
      <Bar me={me} />
      <main {...deskColor(job.hue)}>
        {view === 'notes' ? (
          <NotesPage job={job} profile={profile} />
        ) : ready ? (
          <>
            {problem}
            {view === 'proof' && 'resume' in d ? (
              <SharePage r={d.resume!} job={job} latest={profile} proofs={proofs} share={share} />
            ) : 'resume' in d ? (
              <ResumePage
                key={`r${d.work?.startedAt}`}
                r={d.resume!}
                job={job}
                who={who}
                profile={profile}
                proofs={proofs}
                again={again}
              />
            ) : (
              <LetterPage
                key={`l${d.work?.startedAt}`}
                l={d.letter!}
                version={d.version!}
                swap={d.swap}
                job={job}
                who={who}
                profile={profile}
                today={today}
                again={again}
              />
            )}
          </>
        ) : (
          <div className="desk-start">
            <BackTo job={job} />
            <Tabs id={job.id} on={view} />
            <div className="blank-page">
              <h1>{isLetter ? `A letter to ${job.company}` : `One page for ${job.company}`}</h1>
              {problem}
              {running ? (
                <Wait since={d.work!.startedAt}>Writing your {what}</Wait>
              ) : (
                <>
                  <p>
                    {view === 'proof'
                      ? 'The proof page shows lines from your resume, so write that first.'
                      : isLetter
                        ? 'Short, and every claim points to a line on your resume.'
                        : 'Made only from your own resume. Then change any word, right on the page.'}
                  </p>
                  <button
                    className="button main-action big"
                    disabled={make.isPending}
                    onClick={() => make.mutate(null)}
                  >
                    Write my {what}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
