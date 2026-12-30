import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { App } from './core/app.ts';
import { PoliteHttp } from './core/http.ts';
import { ClaudeCli } from './core/model.ts';
import { keychain, openGmail } from './email/mailbox.ts';
import { listingSources } from './sources/index.ts';
import { createApi } from './server.ts';

const port = Number(process.env.PORT ?? 4317);
/** The text goes in as an argument, never as script. */
const notify = (text: string) => { if (process.platform === 'darwin') spawn('osascript', ['-e', 'on run argv', '-e', 'display notification (item 1 of argv) with title "JobPilot"', '-e', 'end run', text], { stdio: 'ignore' }).on('error', () => {}); };
const app = new App({ mail: openGmail, secrets: keychain, notify, dir: process.env.JOBPILOT_DATA ?? join(import.meta.dirname, '../data'), http: new PoliteHttp(), sources: listingSources, model: new ClaudeCli() });
const { server } = createApi(app);
const stop = new AbortController();

server.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EADDRINUSE' && process.platform === 'darwin' && !process.env.NO_OPEN) spawn('open', [`http://localhost:${port}`]);
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. JobPilot may already be running at http://localhost:${port}` : e.message); process.exit(1); });
server.listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}`;
  console.log(`JobPilot is running at ${url} (Ctrl+C to stop)`);
  if (process.platform === 'darwin' && !process.env.NO_OPEN) spawn('open', [url]);
  setInterval(() => app.tick(), 60_000); app.tick();
  app.worker.run(stop.signal).catch((e) => { console.error(e); process.exit(1); });
});
// Unfinished work is stored, so stopping at any point is safe.
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stop.abort(); process.exit(0); });
