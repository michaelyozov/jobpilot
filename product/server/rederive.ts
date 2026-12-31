/** Reads the facts of every saved job again after the rules improve. Close Workterm first, then: node server/rederive.ts */
import { config } from './config.ts';
import { openDb } from './db.ts';
import { rederive } from './store.ts';
const db = await openDb(config.data);
console.log(`${await rederive(db)} jobs read again.`);
await db.close();
