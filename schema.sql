CREATE TABLE IF NOT EXISTS users (
  google_sub TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  avatar_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS creations (
  id TEXT PRIMARY KEY,
  owner_sub TEXT REFERENCES users(google_sub) ON DELETE CASCADE,
  title TEXT NOT NULL,
  recipe_json TEXT NOT NULL,
  actor_kind TEXT NOT NULL DEFAULT 'human',
  is_public INTEGER NOT NULL DEFAULT 0,
  parent_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_counters (
  day TEXT NOT NULL,
  actor_kind TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, actor_kind, event)
);
