export type JobKind = 'internship' | 'full_time' | 'unknown';

export type JobStatus =
  | 'discovered' | 'described' | 'scored' | 'tailored' | 'ready' | 'filling' | 'applied'
  | 'filtered' | 'needs_description' | 'closed' | 'skipped' | 'failed';

export interface Listing {
  source: string;
  company: string;
  title: string;
  url: string;
  locations: string[];
  kind: JobKind;
  terms: string[];
  degrees: string[];
  /** Work term length in months. Missing or empty means unknown. */
  lengths?: number[];
  category: string | null;
  postedAt: number | null;
  /** Present when the listing source already includes the full text. */
  description?: string;
}

export interface JobDetail { description: string; title?: string }

export interface Job extends Listing {
  id: number;
  key: string;
  status: JobStatus;
  statusReason: string | null;
  description: string | undefined;
}

export interface BoardRef { provider: 'greenhouse' | 'lever' | 'ashby'; board: string; company?: string }

export interface SearchConfig {
  kinds: JobKind[];
  terms: string[];
  places: string[];
  /** Country name for remote roles, or null to exclude roles that are only remote. */
  remoteCountry: string | null;
  /** Accepted work term lengths in months. Empty accepts any. */
  lengths: number[];
  categories: string[];
  degrees: string[];
  titleKeywords: string[];
  excludeCompanies: string[];
  excludeTitleWords: string[];
  boards: BoardRef[];
}

export interface HttpClient {
  text(url: string, init?: { accept?: string }): Promise<string>;
  json<T = unknown>(url: string): Promise<T>;
}

export interface ListingSource { id: string; list(http: HttpClient, config: SearchConfig, report?: (problem: string) => void): AsyncIterable<Listing> }
export interface DetailAdapter { id: string; matches(url: URL): boolean; fetch(url: URL, http: HttpClient): Promise<JobDetail> }
