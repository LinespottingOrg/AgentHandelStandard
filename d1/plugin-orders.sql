CREATE TABLE IF NOT EXISTS plugin_orders (
  id TEXT PRIMARY KEY,
  stripe_session_id TEXT NOT NULL UNIQUE,
  product TEXT NOT NULL,
  issued TEXT NOT NULL,
  status TEXT NOT NULL
);
