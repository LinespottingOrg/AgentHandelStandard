-- Paid SACP registration and the public agent registry.
-- Safe to run more than once. Existing certificate rows are not changed.
-- access_token is the unguessable secret for /verification/status/<id>?token=<token>.

CREATE TABLE IF NOT EXISTS registrations (
  id TEXT PRIMARY KEY,
  certificate_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('paid', 'details', 'test_buy', 'refund', 'registered', 'failed')),
  shop_url TEXT,
  discovery_url TEXT,
  test_article_id TEXT NOT NULL DEFAULT 'SACP-TEST-USD-1',
  agent_id TEXT,
  jwks_url TEXT,
  kid TEXT,
  jwk_json TEXT,
  customer_email TEXT,
  payment_provider TEXT CHECK (payment_provider IS NULL OR payment_provider IN ('paypal', 'stripe')),
  payment_ref TEXT,
  failing_step TEXT,
  error_message TEXT,
  steps_json TEXT NOT NULL DEFAULT '[]',
  access_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  registered_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS registrations_certificate_id
  ON registrations(certificate_id) WHERE certificate_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_payment_ref ON registrations(payment_ref);

CREATE TABLE IF NOT EXISTS registered_agents (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  jwks_url TEXT,
  kid TEXT,
  jwk_json TEXT NOT NULL,
  shop_url TEXT,
  registration_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS registered_agents_agent_kid ON registered_agents(agent_id, kid);

-- Trusted partners already accepted by the shop. INSERT OR IGNORE keeps a re-run from duplicating them.
INSERT OR IGNORE INTO registered_agents (
  id, agent_id, jwks_url, kid, jwk_json, shop_url, registration_id, status, created_at, updated_at
) VALUES (
  'seed-invinoveritas-check',
  'agent:invinoveritas-check',
  'https://api.babyblueviper.com/.well-known/jwks.json',
  '0tfEHbFQNbUHAcel8QoXS9bNWHemopHoGiUabn56wH8',
  '{"kty":"OKP","crv":"Ed25519","x":"Hu2pMJrculEmebobrCsL39XprKljL1-HtDHn_P1CO7c","kid":"0tfEHbFQNbUHAcel8QoXS9bNWHemopHoGiUabn56wH8","use":"sig","alg":"EdDSA"}',
  NULL,
  NULL,
  'active',
  '2026-12-17T00:00:00.000Z',
  '2026-12-17T00:00:00.000Z'
);

INSERT OR IGNORE INTO registered_agents (
  id, agent_id, jwks_url, kid, jwk_json, shop_url, registration_id, status, created_at, updated_at
) VALUES (
  'seed-zecuri-buyer',
  'agent:zecuri-buyer',
  'https://ciscomeraki.systems/.well-known/zecuri-buyer-jwks.json',
  'yHmG7bQKFI8KhlGYAVxQreEB5J6VScJupkPJw2bbYts',
  '{"kty":"OKP","crv":"Ed25519","x":"jYIqaU3CIrK9jZGinugThQR_ooTzVLZoun1EaUR3mVc","kid":"yHmG7bQKFI8KhlGYAVxQreEB5J6VScJupkPJw2bbYts","use":"sig","alg":"EdDSA"}',
  NULL,
  NULL,
  'active',
  '2026-12-17T00:00:00.000Z',
  '2026-12-17T00:00:00.000Z'
);
