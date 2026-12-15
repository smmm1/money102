-- Visitor upload limit for public upload links (additive; the table is also created on demand).
CREATE TABLE IF NOT EXISTS public_upload_limits (
  key_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
