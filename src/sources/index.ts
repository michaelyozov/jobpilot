import type { DetailAdapter, ListingSource } from '../core/types.ts';
import { simplify } from './listings/simplify.ts';
import { coawp } from './listings/coawp.ts';
import { boards } from './listings/boards.ts';
import { workday } from './details/workday.ts';
import { greenhouse } from './details/greenhouse.ts';
import { lever } from './details/lever.ts';
import { ashby } from './details/ashby.ts';
import { smartrecruiters } from './details/smartrecruiters.ts';
import { bamboohr } from './details/bamboohr.ts';
import { dayforce } from './details/dayforce.ts';
import { oracle } from './details/oracle.ts';
import { ultipro } from './details/ultipro.ts';
import { jsonld } from './details/jsonld.ts';

export const listingSources: ListingSource[] = [simplify, coawp, boards];
const details: DetailAdapter[] = [
  workday,
  greenhouse,
  lever,
  ashby,
  smartrecruiters,
  bamboohr,
  dayforce,
  oracle,
  ultipro,
  jsonld,
];
export const detailAdapterFor = (url: URL): DetailAdapter => details.find((a) => a.matches(url))!;
