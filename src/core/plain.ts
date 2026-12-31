/** Turn an error into something a student can act on. Messages already written for people pass through. */
export function plain(raw: string): string {
  const status = /HTTP (\d{3})/.exec(raw)?.[1];
  if (status === '404' || status === '410') return 'That page is gone. It may have moved.';
  if (status) return 'The site didn’t answer properly. Workterm will try again later.';
  if (/^Claude: .*(limit|quota|usage)/i.test(raw))
    return 'Your Claude plan has reached its limit for now. Try again later.';
  if (/^Claude: .*(log ?in|auth|credential)/i.test(raw))
    return 'Claude Code needs you to sign in again. Open a terminal and run: claude';
  if (/^Claude( returned|:)/.test(raw)) return 'Claude couldn’t do this just now. Try again in a few minutes.';
  if (/fetch failed|ENOTFOUND|ECONN|EAI_AGAIN|ETIMEDOUT|timeout|aborted|network/i.test(raw))
    return 'Couldn’t reach the site. Check your internet connection.';
  if (/rate limited/.test(raw)) return 'The site asked Workterm to slow down. It will try again later.';
  if (/^No readable|^Ashby returned|^Workday returned|not allow automated/.test(raw))
    return 'Workterm can’t read this page by itself.';
  return /[.!?]$/.test(raw) ? raw : `${raw}.`;
}
