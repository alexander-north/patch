-- This ledger is also the search cache. Keep old rows because every reservation
-- counts toward the installation's lifetime limit, including failed attempts.
CREATE TABLE lookup_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  day TEXT NOT NULL,
  model_hash TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  results TEXT
);
CREATE INDEX lookup_user_day ON lookup_attempts (user_id, day);
CREATE INDEX lookup_model ON lookup_attempts (model_hash, started_at);

