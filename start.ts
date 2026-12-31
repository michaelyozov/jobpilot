/** Opens Workterm on this computer: builds the website when it changed, then runs the engine and the website together. */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, globSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './server/config.ts';

const here = import.meta.dirname,
  next = join(here, 'node_modules/next/dist/bin/next'),
  stamp = join(here, 'web/.next/BUILD_ID'),
  url = `http://localhost:${config.webPort}`;
const newest = Math.max(
  ...globSync(['web/{app,lib,parts,theme}/**/*.{ts,tsx,css}', 'web/*.ts', 'server/**/*.ts'], { cwd: here }).map(
    (f) => statSync(join(here, f)).mtimeMs,
  ),
);
if (!existsSync(stamp) || statSync(stamp).mtimeMs < newest) {
  console.log('Building the website. This takes a few seconds.');
  const b = spawnSync(process.execPath, [next, 'build', 'web'], { cwd: here, encoding: 'utf8' });
  if (b.status) {
    console.error(b.stdout, b.stderr);
    process.exit(1);
  }
}
const up = async (at: string) => {
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(at).then(
        (r) => r.ok,
        () => false,
      )
    )
      return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};
const run = (args: string[]) => spawn(process.execPath, args, { cwd: here, stdio: 'inherit', env: process.env }),
  both = [run(['server/main.ts'])];
let closing = false;
const watch = (p: (typeof both)[number]) => p.on('exit', (code) => stop(code ?? 0));
const stop = (code = 0) => {
  if (closing) return;
  closing = true;
  for (const p of both) p.kill('SIGTERM');
  setTimeout(() => process.exit(code), 4000).unref();
  void Promise.all(both.map((p) => (p.exitCode !== null ? null : new Promise((r) => p.once('exit', r))))).then(() =>
    process.exit(code),
  );
};
watch(both[0]!);
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
await up(`http://127.0.0.1:${config.apiPort}/api/sources`);
if (!closing) {
  const web = run([next, 'start', 'web', '-p', String(config.webPort), '-H', '127.0.0.1']);
  both.push(web);
  watch(web);
  if (await up(url)) console.log(`\nWorkterm is open at ${url}\nPress Control and C to stop it.`);
}
