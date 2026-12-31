import 'server-only';
import { cookies } from 'next/headers';
import { connect } from './api.ts';

/** The same API, called from the website's server with the visitor's own cookie. */
export async function engine() {
  const jar = await cookies(),
    token = jar.get('workterm')?.value;
  return connect(
    `http://127.0.0.1:${process.env.API_PORT ?? 4401}/api`,
    token ? { cookie: `workterm=${token}` } : undefined,
  );
}
