CREATE TABLE IF NOT EXISTS location_snapshots (
  root_path TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS loose_homes (
  file_key TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
