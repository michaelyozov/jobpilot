/** Applied in order, once each. Never edit one that has shipped: add another. */
export const MIGRATIONS: string[] = [
  `
CREATE TABLE companies (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, key text UNIQUE NOT NULL, name text NOT NULL, site text,
  logo text, hue int CHECK (hue BETWEEN 0 AND 359), logo_checked timestamptz
);
CREATE TABLE jobs (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, key text UNIQUE NOT NULL, posting text UNIQUE, company_id int NOT NULL REFERENCES companies, company text NOT NULL,
  title text NOT NULL, url text NOT NULL, locations text[] NOT NULL DEFAULT '{}', areas text[] NOT NULL DEFAULT '{}', category text,
  terms text[] NOT NULL DEFAULT '{}', lengths int[] NOT NULL DEFAULT '{}', listed_work text, description text NOT NULL DEFAULT '', facts jsonb NOT NULL, skills text[] NOT NULL DEFAULT '{}',
  term text, work text, deadline date, months int[] NOT NULL DEFAULT '{}', paid boolean NOT NULL DEFAULT false,
  posted_at timestamptz, first_seen timestamptz NOT NULL, last_seen timestamptz NOT NULL, closed_at timestamptz,
  detail text NOT NULL DEFAULT 'waiting' CHECK (detail IN ('waiting', 'read', 'blocked', 'failed')), detail_at timestamptz,
  search tsvector NOT NULL DEFAULT ''
);
CREATE INDEX jobs_search ON jobs USING gin (search); CREATE INDEX jobs_skills ON jobs USING gin (skills); CREATE INDEX jobs_open ON jobs (first_seen DESC) WHERE closed_at IS NULL;
CREATE TABLE postings (
  source text NOT NULL, url text NOT NULL, job_id int NOT NULL REFERENCES jobs ON DELETE CASCADE, first_seen timestamptz NOT NULL, last_seen timestamptz NOT NULL, misses int NOT NULL DEFAULT 0,
  PRIMARY KEY (source, url)
);
CREATE INDEX postings_job ON postings (job_id);
CREATE TABLE changes (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, job_id int NOT NULL REFERENCES jobs ON DELETE CASCADE, at timestamptz NOT NULL, what text NOT NULL, was text, now text);
CREATE TABLE sources (id text PRIMARY KEY, name text NOT NULL, tried_at timestamptz, checked_at timestamptz, problem text, found int NOT NULL DEFAULT 0);
CREATE TABLE tasks (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text NOT NULL, ref text NOT NULL, lane text NOT NULL, run_at timestamptz NOT NULL, tries int NOT NULL DEFAULT 0, problem text, UNIQUE (kind, ref)
);
CREATE INDEX tasks_due ON tasks (run_at);

CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, password text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE sessions (token text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, expires_at timestamptz NOT NULL);
CREATE TABLE profiles (user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE, profile jsonb NOT NULL, version int NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, job_id int NOT NULL REFERENCES jobs,
  draft jsonb NOT NULL, profile jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (user_id, job_id)
);
CREATE TABLE letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, job_id int NOT NULL REFERENCES jobs,
  letter jsonb NOT NULL, profile jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (user_id, job_id)
);
CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, job_id int NOT NULL REFERENCES jobs,
  stage text NOT NULL CHECK (stage IN ('saved', 'applied', 'test', 'interview', 'offer', 'closed')), applied_on date, next_step text NOT NULL DEFAULT '', next_on date, notes text NOT NULL DEFAULT '', seen_count int CHECK (seen_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (user_id, job_id)
);
CREATE TABLE usage (user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, day date NOT NULL, kind text NOT NULL, n int NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day, kind));

-- One person, one set of rows. The engine becomes this role before touching anything personal.
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'person') THEN CREATE ROLE person NOLOGIN; END IF; END $$;
GRANT SELECT ON companies, jobs, postings, changes, sources TO person;
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['profiles', 'resumes', 'letters', 'applications', 'usage'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY own ON %I TO person USING (user_id = nullif(current_setting(''app.person'', true), '''')::uuid) WITH CHECK (user_id = nullif(current_setting(''app.person'', true), '''')::uuid)', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO person', t);
END LOOP; END $$;
`,
  `
-- Slow things the AI does for one person. They finish even if the page is closed.
CREATE TABLE work (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, kind text NOT NULL CHECK (kind IN ('upload', 'resume', 'letter')), ref int NOT NULL DEFAULT 0,
  state text NOT NULL CHECK (state IN ('running', 'done', 'failed')), result jsonb, problem text, started_at timestamptz NOT NULL, PRIMARY KEY (user_id, kind, ref)
);
ALTER TABLE work ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON work TO person USING (user_id = nullif(current_setting('app.person', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.person', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON work TO person;
-- AI requests by everyone together. Nothing personal, so deleting an account doesn't give requests back.
CREATE TABLE spend (day date PRIMARY KEY, n int NOT NULL);
`,
  `
-- What a person said about themselves, once. Never guessed, never sent to the AI.
CREATE TABLE setups (user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE, setup jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
-- The post as it was on the day someone applied. Posts often disappear before the interview.
CREATE TABLE kept_posts (
  user_id uuid NOT NULL, job_id int NOT NULL, title text NOT NULL, company text NOT NULL, description text NOT NULL, facts jsonb NOT NULL, kept_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, job_id), FOREIGN KEY (user_id, job_id) REFERENCES applications (user_id, job_id) ON DELETE CASCADE
);
-- What happened with an application, in order.
CREATE TABLE events (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL, job_id int NOT NULL, at timestamptz NOT NULL, what text NOT NULL, detail text NOT NULL DEFAULT '',
  FOREIGN KEY (user_id, job_id) REFERENCES applications (user_id, job_id) ON DELETE CASCADE
);
CREATE INDEX events_of ON events (user_id, job_id, at);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['setups', 'kept_posts', 'events'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY own ON %I TO person USING (user_id = nullif(current_setting(''app.person'', true), '''')::uuid) WITH CHECK (user_id = nullif(current_setting(''app.person'', true), '''')::uuid)', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO person', t);
END LOOP; END $$;
-- Every wording a post had before it changed. Finding reposts later needs months of this.
CREATE TABLE versions (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, job_id int NOT NULL REFERENCES jobs ON DELETE CASCADE, at timestamptz NOT NULL, title text NOT NULL, description text NOT NULL);
CREATE INDEX versions_job ON versions (job_id, at);
`,
  `
-- Searches a person kept, and when they last opened each, so new jobs can be counted.
CREATE TABLE searches (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, name text NOT NULL, query text NOT NULL, seen_at timestamptz NOT NULL, UNIQUE (user_id, query)
);
ALTER TABLE searches ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON searches TO person USING (user_id = nullif(current_setting('app.person', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.person', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON searches TO person;
`,
  `
-- A job taken off the list waits an hour before it's really gone, so undo can bring back its notes, post and timeline.
ALTER TABLE applications ADD COLUMN removed_at timestamptz;
`,
  `
-- The last real interview. In Ontario many employers then have 45 days to say if a decision was made.
ALTER TABLE applications ADD COLUMN interview_on date;
-- Someone said a post looks wrong. It doesn't record who, and it stays after the job closes.
CREATE TABLE reports (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, job_id int REFERENCES jobs ON DELETE SET NULL, title text NOT NULL, company text NOT NULL, url text NOT NULL,
  why text NOT NULL, note text NOT NULL, at timestamptz NOT NULL, handled_at timestamptz, outcome text NOT NULL DEFAULT ''
);
`,
  `
-- Proof a person attached to a line of their resume, and the pages where they chose to show it.
CREATE TABLE proofs (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, fact text NOT NULL, kind text NOT NULL, label text NOT NULL, url text,
  created_at timestamptz NOT NULL, checked_at timestamptz, misses int NOT NULL DEFAULT 0
);
CREATE TABLE shares (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, job_id int NOT NULL REFERENCES jobs ON DELETE CASCADE, token text UNIQUE NOT NULL, is_on boolean NOT NULL DEFAULT false, proofs int[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (user_id, job_id)
);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['proofs', 'shares'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY own ON %I TO person USING (user_id = nullif(current_setting(''app.person'', true), '''')::uuid) WITH CHECK (user_id = nullif(current_setting(''app.person'', true), '''')::uuid)', t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO person', t);
END LOOP; END $$;
`,
  `
-- What a person said when asked to back up a line of a resume. Kept as notes for the interview. No answer means they skipped it.
CREATE TABLE notes (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, job_id int NOT NULL REFERENCES jobs ON DELETE CASCADE,
  key text NOT NULL, line text NOT NULL, question text NOT NULL, answer text, at timestamptz NOT NULL, UNIQUE (user_id, job_id, key)
);
ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON notes TO person USING (user_id = nullif(current_setting('app.person', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.person', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON notes TO person;
-- Shortening someone's first lines is one more thing the AI does, with its own daily limit.
ALTER TABLE work DROP CONSTRAINT work_kind_check;
ALTER TABLE work ADD CONSTRAINT work_kind_check CHECK (kind IN ('upload', 'resume', 'letter', 'starter'));
`,
  `
-- The words a proof was attached to. Ids of lines start again with a new resume, so an id alone could put it under the wrong line.
ALTER TABLE proofs ADD COLUMN said text NOT NULL DEFAULT '';
`,
  `
-- Workterm can read three more kinds of career sites now, so the posts it couldn't read there are tried again once.
UPDATE tasks t SET run_at = now(), tries = 0 FROM jobs j
WHERE t.kind = 'detail' AND t.ref = j.id::text AND j.detail = 'failed' AND j.closed_at IS NULL
  AND j.url ~* '^https://([^/]+[.]oraclecloud[.]com|recruiting[0-9]*[.]ultipro[.](com|ca)|jobs[.]dayforcehcm[.]com)/';
`,
  `
-- Job pages of employers that were found in a job link, or added by a student. Public facts, so nobody is recorded.
CREATE TABLE boards (
  provider text NOT NULL CHECK (provider IN ('greenhouse', 'lever', 'ashby', 'bamboohr')), board text NOT NULL, company text NOT NULL, added boolean NOT NULL, at timestamptz NOT NULL, PRIMARY KEY (provider, board)
);
`,
];
