-- Archive intelligence: owner-scoped tags, activity, search metadata and expiring shares.
-- Additive only: existing documents, folders, sessions and object keys are untouched.
CREATE TABLE IF NOT EXISTS document_tags (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#78927B',
  created_at TEXT NOT NULL,
  UNIQUE(owner_id, name)
);
CREATE INDEX IF NOT EXISTS idx_document_tags_owner ON document_tags(owner_id, name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS document_tag_items (
  document_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(document_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_document_tag_items_tag ON document_tag_items(owner_id, tag_id);
CREATE INDEX IF NOT EXISTS idx_document_tag_items_document ON document_tag_items(owner_id, document_id);

CREATE TABLE IF NOT EXISTS document_activity (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  document_id TEXT,
  document_name TEXT NOT NULL,
  action TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_document_activity_owner_created ON document_activity(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_activity_document ON document_activity(owner_id, document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS document_search_index (
  document_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  extracted_text TEXT NOT NULL DEFAULT '',
  indexed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_document_search_owner ON document_search_index(owner_id);

CREATE TABLE IF NOT EXISTS document_shares (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  password_salt TEXT,
  password_hash TEXT,
  expires_at TEXT NOT NULL,
  allow_download INTEGER NOT NULL DEFAULT 0 CHECK(allow_download IN (0,1)),
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  access_count INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_document_shares_owner ON document_shares(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_shares_document ON document_shares(owner_id, document_id);
CREATE INDEX IF NOT EXISTS idx_document_shares_expiry ON document_shares(expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS document_share_access (
  token_hash TEXT PRIMARY KEY,
  share_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_document_share_access_expiry ON document_share_access(expires_at);

CREATE TABLE IF NOT EXISTS document_share_unlock_limits (
  key_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
