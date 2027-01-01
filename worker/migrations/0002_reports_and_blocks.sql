-- Live D1: wrangler d1 execute critterboard --remote --file=migrations/0002_reports_and_blocks.sql
-- Run it before deploying the worker that reads these tables.
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id   TEXT NOT NULL,
  blocked_id   TEXT NOT NULL,
  blocked_name TEXT NOT NULL,            -- as it was then: all the blocker sees of them from now on
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON blocks(blocked_id);
-- One report per pair; the name is kept as it was, since the reported player can change it.
CREATE TABLE IF NOT EXISTS reports (
  reporter_id   TEXT NOT NULL,
  reported_id   TEXT NOT NULL,
  reason        TEXT NOT NULL,           -- 'name' | 'cheating' | 'other'
  reported_name TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (reporter_id, reported_id)
);
-- Filled by hand (docs/modules/backend-adapter.md): these players can't write anything any more.
CREATE TABLE IF NOT EXISTS banned (
  user_id TEXT PRIMARY KEY,
  at      INTEGER NOT NULL
);
