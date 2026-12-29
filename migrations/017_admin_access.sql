ALTER TABLE admins ADD COLUMN IF NOT EXISTS password_ready INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS admin_login_events (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  ip TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS admin_login_events_admin_created
  ON admin_login_events (admin_id, created_at);
