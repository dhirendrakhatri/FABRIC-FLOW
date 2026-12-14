CREATE TABLE job_work_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL CHECK (revision >= 0)
);
--> statement-breakpoint
INSERT INTO job_work_revision VALUES (1, 0);
--> statement-breakpoint
CREATE TABLE job_work_records (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  details TEXT NOT NULL,
  PRIMARY KEY (kind, id)
);
CREATE TABLE auth (email TEXT PRIMARY KEY, digest TEXT NOT NULL, salt TEXT, expires INTEGER);
CREATE TABLE sessions (token TEXT PRIMARY KEY,email TEXT,expires INTEGER);
CREATE TABLE attempts (ip TEXT PRIMARY KEY,n INTEGER,until INTEGER);
