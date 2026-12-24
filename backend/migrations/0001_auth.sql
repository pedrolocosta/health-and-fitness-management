-- Infrastructure only: never include real token values in migrations or Git.
CREATE TABLE IF NOT EXISTS strava_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  athlete_id INTEGER NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  refresh_lock TEXT,
  refresh_lock_until INTEGER NOT NULL DEFAULT 0
);
