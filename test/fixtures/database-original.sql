PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE jobs (
    id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, source TEXT NOT NULL, company TEXT NOT NULL, title TEXT NOT NULL,
    url TEXT NOT NULL, locations TEXT NOT NULL, kind TEXT NOT NULL, terms TEXT NOT NULL, degrees TEXT NOT NULL,
    category TEXT, posted_at INTEGER, description TEXT, status TEXT NOT NULL, status_reason TEXT,
    score INTEGER, assessment TEXT, resume TEXT, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, applied_at INTEGER
  , estimate INTEGER) STRICT;
INSERT INTO jobs VALUES(1,'jobs.lever.co/x/1','simplify','Acme','Software Intern 1','https://jobs.lever.co/x/1','["Toronto, ON"]','internship','["Summer 2027"]','[]','Software',1,NULL,'skipped',NULL,NULL,NULL,NULL,1790000000000,1790000000000,NULL,NULL);
INSERT INTO jobs VALUES(2,'jobs.lever.co/x/2','simplify','Birch & Co','Software Intern 2','https://jobs.lever.co/x/2','["Toronto, ON"]','internship','["Summer 2027"]','[]','Software',2,'Build apps. Application Deadline: 01/15/2027','scored',NULL,81,'{"score":81,"reasons":["Java"],"gaps":[],"keywords":[]}',NULL,1790000000000,1790000000000,NULL,NULL);
INSERT INTO jobs VALUES(3,'jobs.lever.co/x/3','simplify','Cedar “Québec”','Software Intern 3','https://jobs.lever.co/x/3','["Toronto, ON"]','internship','["Summer 2027"]','[]','Software',3,NULL,'applied',NULL,NULL,NULL,NULL,1790000000000,1790000000000,1790000000000,NULL);
CREATE TABLE tasks (
    id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, lane TEXT NOT NULL, job_id INTEGER REFERENCES jobs(id),
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','running','done','failed')),
    attempts INTEGER NOT NULL DEFAULT 0, run_at INTEGER NOT NULL, error TEXT
  ) STRICT;
INSERT INTO tasks VALUES(1,'describe:1','describe','web:lever',1,'pending',0,1790000000000,NULL);
CREATE TABLE events (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), status TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
INSERT INTO events VALUES(1,1,'skipped',1790000000000);
INSERT INTO events VALUES(2,3,'applied',1790000000000);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
INSERT INTO settings VALUES('settings','{"search":{"places":["GTA"]}}');
CREATE TABLE applications (job_id INTEGER PRIMARY KEY REFERENCES jobs(id), stage TEXT NOT NULL, applied_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, notes TEXT NOT NULL) STRICT;
INSERT INTO applications VALUES(3,'interview',1790000000000,1790000000000,'Call at 2');
CREATE TABLE stage_events (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), stage TEXT NOT NULL, at INTEGER NOT NULL, source TEXT NOT NULL) STRICT;
INSERT INTO stage_events VALUES(1,3,'applied',1790000000000,'you');
INSERT INTO stage_events VALUES(2,3,'interview',1790000000000,'you');
CREATE TABLE reminders (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), text TEXT NOT NULL, due_at INTEGER NOT NULL, auto INTEGER NOT NULL, notified_at INTEGER, done_at INTEGER) STRICT;
INSERT INTO reminders VALUES(1,3,'No reply yet? Send a short follow-up.',1790864000000,1,NULL,1790000000000);
INSERT INTO reminders VALUES(2,3,'Say thanks',1800000000000,0,NULL,NULL);
CREATE TABLE suggestions (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id), stage TEXT NOT NULL, summary TEXT NOT NULL, sender TEXT NOT NULL, subject TEXT NOT NULL, at INTEGER NOT NULL, sure INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'new') STRICT;
CREATE TABLE emails (id TEXT PRIMARY KEY, seen_at INTEGER NOT NULL) STRICT;
CREATE INDEX jobs_status ON jobs(status, score DESC);
CREATE INDEX tasks_due ON tasks(state, lane, run_at);
COMMIT;
PRAGMA user_version=3;
