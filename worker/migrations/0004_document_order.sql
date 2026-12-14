-- Backupmilky manual file order, synced per account. Additive only; existing rows are untouched.
CREATE TABLE IF NOT EXISTS document_order (
  owner_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY(owner_id, document_id)
);
