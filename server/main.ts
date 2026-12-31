import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { makeApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';
import { Desk } from './desk.ts';
import { chooseModel } from './model.ts';
import { Worker } from './worker.ts';

const db = await openDb(config.data),
  logos = join(config.data, 'logos'),
  origins = ['localhost', '127.0.0.1'].map((h) => `http://${h}:${config.webPort}`);
const desk = new Desk({ db, model: chooseModel(config.ai), now: () => new Date() });
await desk.recover();
const worker = new Worker({ db, logos, log: (s) => console.log(s) });
const server = serve(
  {
    fetch: new Hono().route('/api', makeApp({ db, logos, now: () => new Date(), webOrigins: origins, desk })).fetch,
    port: config.apiPort,
    hostname: '127.0.0.1',
  },
  () => console.log(`Engine ready on port ${config.apiPort}`),
);
if (!process.env.WORKTERM_OFFLINE) await worker.start();
let closing = false;
for (const s of ['SIGINT', 'SIGTERM'] as const)
  process.on(s, () => {
    if (closing) return;
    closing = true;
    server.close();
    void worker
      .stop()
      .then(() => desk.recover())
      .then(() => db.close())
      .finally(() => process.exit(0));
  });
