-- VanCats D1 数据库结构（Cloudflare D1 / SQLite）
-- 执行迁移：npx wrangler d1 execute vancats-db --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS shortlinks (
  slug TEXT PRIMARY KEY,
  target TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  clicks INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  is_public INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_public_updated ON notes(is_public, updated_at DESC);

CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cloud_drops (
  code TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  burn_after_read INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drops_expires ON cloud_drops(expires_at);

CREATE TABLE IF NOT EXISTS telemetry_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  site TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT 'anon',
  path TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  stack TEXT NOT NULL DEFAULT '',
  vitals_json TEXT NOT NULL DEFAULT '',
  ok INTEGER,
  status INTEGER,
  latency_ms INTEGER,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tel_ts ON telemetry_events(ts DESC);
CREATE INDEX IF NOT EXISTS idx_tel_site_ts ON telemetry_events(site, ts DESC);

CREATE TABLE IF NOT EXISTS probe_cache (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  ok INTEGER NOT NULL,
  status INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  error TEXT NOT NULL DEFAULT '',
  checked_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS game_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game TEXT NOT NULL,
  nick TEXT NOT NULL,
  score INTEGER NOT NULL,
  combo INTEGER NOT NULL DEFAULT 0,
  meta_json TEXT NOT NULL DEFAULT '{}',
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scores_game ON game_scores(game, score DESC, ts ASC);

CREATE TABLE IF NOT EXISTS guestbook (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  ts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_rules (
  id TEXT PRIMARY KEY,
  site TEXT NOT NULL,
  metric TEXT NOT NULL,
  threshold REAL NOT NULL,
  channel TEXT NOT NULL,
  webhook TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
