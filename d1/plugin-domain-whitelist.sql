-- Stored demo/partner domains for GET /api/plugins/license.
-- The Worker also reads KV key plugin_domain_whitelist when PLUGIN_WHITELIST is bound.
CREATE TABLE IF NOT EXISTS plugin_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated TEXT NOT NULL
);
