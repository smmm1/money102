-- Phase 1: private document metadata. Apply only after review and after R2 is enabled.
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('PDF', 'Excel', 'Word', 'รูปภาพ', 'อื่นๆ')),
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 26214400),
  sha256 TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  purge_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_documents_owner_created
  ON documents(owner_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_documents_owner_kind
  ON documents(owner_id, kind, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_documents_owner_pinned
  ON documents(owner_id, pinned, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_documents_owner_trash
  ON documents(owner_id, deleted_at DESC)
  WHERE deleted_at IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_owner_hash_active
  ON documents(owner_id, sha256)
  WHERE deleted_at IS NULL;
