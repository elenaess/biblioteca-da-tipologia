-- Preserve any migrated Serafina chats. Never drop or overwrite the snapshot.
CREATE TABLE IF NOT EXISTS serafina_chats (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  messages TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
-- Persistent preview usage cap; no message text or IP stored here.
CREATE TABLE IF NOT EXISTS migration_serafina_usage (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  request_count INTEGER NOT NULL CHECK (request_count BETWEEN 1 AND 8),
  PRIMARY KEY (day,user_id)
);
