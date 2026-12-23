CREATE TABLE IF NOT EXISTS migration_mobile_grants (
  flow_hash TEXT PRIMARY KEY,
  verifier_hash TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('google','discord')),
  expires_at INTEGER NOT NULL,
  user_id TEXT REFERENCES auth_users(id) ON DELETE CASCADE,
  firebase_uid TEXT,
  subject TEXT
);
CREATE INDEX IF NOT EXISTS migration_mobile_grants_expiry ON migration_mobile_grants(expires_at);
