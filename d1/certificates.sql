CREATE TABLE IF NOT EXISTS certificates (
  id TEXT PRIMARY KEY,
  stripe_session_id TEXT NOT NULL UNIQUE,
  shop_name TEXT NOT NULL,
  shop_url TEXT NOT NULL,
  issued TEXT NOT NULL,
  status TEXT NOT NULL
);
