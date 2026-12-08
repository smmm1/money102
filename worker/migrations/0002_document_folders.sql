-- Backupmilky folder organization. Existing document rows and blobs are untouched.
CREATE TABLE IF NOT EXISTS document_folders (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#D69A36',
  icon TEXT NOT NULL DEFAULT 'folder',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_document_folders_owner
  ON document_folders(owner_id, name COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS document_folder_items (
  document_id TEXT PRIMARY KEY,
  folder_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_document_folder_items_folder
  ON document_folder_items(owner_id, folder_id);
