'use client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, take } from '../lib/api.ts';
import { Brand } from './Bar.tsx';

/** `next` is where they were going. Someone new who wasn't going anywhere starts with their resume. */
export function SignIn({ next, fresh }: { next: string | null; fresh: boolean }) {
  const [isNew, setNew] = useState(fresh),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState('');
  // A full page load, so nothing from before signing in is left on screen.
  const go = useMutation({
    mutationFn: async () => {
      await (isNew
        ? take(api.account.$post({ json: { email, password } }))
        : take(api.session.$post({ json: { email, password } })));
    },
    onSuccess: () => location.assign(next ?? (isNew ? '/setup?new=1' : '/today')),
  });
  return (
    <main className="door">
      <Brand />
      <form
        className="stack door-leaf"
        onSubmit={(e) => {
          e.preventDefault();
          go.mutate();
        }}
      >
        <h1>{isNew ? 'Make an account' : 'Sign in'}</h1>
        {isNew && <p className="muted">Only you can see what you add, and you can delete it all in one step.</p>}
        <label className="field">
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            autoComplete={isNew ? 'new-password' : 'current-password'}
            required
            minLength={isNew ? 10 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={isNew ? 'rule' : undefined}
          />
        </label>
        {isNew && (
          <p id="rule" className="small muted">
            10 characters or more. A few random words work well.
          </p>
        )}
        {go.isError && (
          <p className="problem" role="alert">
            {go.error.message}
          </p>
        )}
        <button className="button big main-action" disabled={go.isPending || go.isSuccess}>
          {isNew ? 'Make my account' : 'Sign in'}
        </button>
        <p className="muted">
          {isNew ? 'Already have one?' : 'New here?'}{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              setNew(!isNew);
              go.reset();
            }}
          >
            {isNew ? 'Sign in' : 'Make an account'}
          </button>
        </p>
      </form>
    </main>
  );
}
