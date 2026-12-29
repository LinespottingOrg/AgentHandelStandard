-- Separate D1 database for moderated SACP notes.
-- Bind it as REVIEWS. Do not run this against CERTIFICATES.
-- Do not store these photos in the PLUGINS bucket.

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  rating INTEGER NOT NULL,
  display_name TEXT NOT NULL,
  organisation TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  photo_jpeg TEXT,
  ip_hash TEXT NOT NULL,
  consent INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS reviews_status_created ON reviews (status, created_at);
