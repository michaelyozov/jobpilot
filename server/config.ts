import { join } from 'node:path';
import type { BoardRef } from '../src/core/types.ts';

const env = process.env;
export const config = {
  webPort: Number(env.WEB_PORT ?? 4400),
  apiPort: Number(env.API_PORT ?? 4401),
  /** Everything this app saves on your computer. It never touches the older app's folder. */
  data: env.WORKTERM_DATA ?? join(import.meta.dirname, '../.data'),
  /** 'claude-code' uses your own login, for local testing only. 'api' uses a key and is what a public site must use. */
  ai: (env.WORKTERM_AI ?? 'claude-code') as 'claude-code' | 'api' | 'off',
  writer: env.WORKTERM_WRITER ?? 'claude-sonnet-5-6',
  /** The most AI requests everyone together can make in one day. */
  dailyRequests: Number(env.WORKTERM_DAILY_REQUESTS ?? 200),
  perPerson: { resume: 10, letter: 10, upload: 5, starter: 10 },
};
/** Employers whose own public job feeds are read directly. Each name was found in a posting, not guessed. */
const at = (provider: BoardRef['provider'], list: Record<string, string>): BoardRef[] =>
  Object.entries(list).map(([board, company]) => ({ provider, board, company }));
export const EMPLOYERS: BoardRef[] = [
  ...at('greenhouse', {
    asteraearlycareer2027: 'Astera Labs',
    waterloocoop: 'Sony Interactive Entertainment',
    tenstorrentuniversity: 'Tenstorrent',
    orennia: 'Orennia',
    brave: 'Brave',
    aon3d: 'AON3D',
    horizontradingsolutions: 'Horizon Trading Solutions',
    autotradercanada: 'AutoTrader.ca',
    doordashcanada: 'DoorDash',
  }),
  ...at('lever', {
    evr: 'Elk Valley Resources',
    shyftlabs: 'ShyftLabs',
    kepler: 'Kepler Communications',
    mirego: 'Mirego',
    bosonai: 'Boson AI',
    extremenetworks: 'Extreme Networks',
    waabi: 'Waabi',
  }),
  ...at('ashby', {
    'rivianvw.tech': 'Rivian and Volkswagen Group Technologies',
    georgian: 'Georgian',
    'veeda-ai': 'Veeda AI',
    NPX: 'Nuclear Promise X',
    steel: 'Steel',
    wayve: 'Wayve',
    opusclip: 'OpusClip',
    yotta: 'Yotta Labs',
  }),
];
