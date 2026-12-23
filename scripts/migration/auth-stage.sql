-- Additive isolated identity mapping and single-use OAuth state/grants.
CREATE TABLE IF NOT EXISTS migration_firebase_links (
  firebase_uid TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES auth_users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider='google'),
  subject TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS migration_discord_states (
  state_hash TEXT PRIMARY KEY,
  browser_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS migration_discord_grants (
  grant_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS migration_discord_states_expiry ON migration_discord_states(expires_at);
CREATE INDEX IF NOT EXISTS migration_discord_grants_expiry ON migration_discord_grants(expires_at);
