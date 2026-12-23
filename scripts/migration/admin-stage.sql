-- Only dedicated migration D1. Staging rows are never exposed to public readers.
CREATE TABLE IF NOT EXISTS migration_reader_stages (
  id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  revision TEXT NOT NULL, base_revision TEXT, source_path TEXT, format TEXT NOT NULL,
  metadata TEXT NOT NULL, toc TEXT NOT NULL, chapters TEXT NOT NULL,
  expected INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'uploading',
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS migration_reader_stage_chapters (
  stage_id TEXT NOT NULL REFERENCES migration_reader_stages(id) ON DELETE CASCADE,
  id TEXT NOT NULL, title TEXT NOT NULL, "order" INTEGER NOT NULL,
  html TEXT NOT NULL, plain_text TEXT NOT NULL, text_length INTEGER NOT NULL, error INTEGER NOT NULL,
  PRIMARY KEY(stage_id,id), UNIQUE(stage_id,"order")
);
