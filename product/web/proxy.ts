import { NextResponse, type NextRequest } from 'next/server';

/** The browser only ever talks to the website, which passes API calls on to the engine. */
export function proxy(request: NextRequest) {
  return NextResponse.rewrite(
    new URL(request.nextUrl.pathname + request.nextUrl.search, `http://127.0.0.1:${process.env.API_PORT ?? 4401}`),
  );
}
export const config = { matcher: '/api/:path*' };
