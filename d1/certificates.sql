CREATE TABLE IF NOT EXISTS certificates (
  id TEXT PRIMARY KEY,
  stripe_session_id TEXT NOT NULL UNIQUE,
  shop_name TEXT NOT NULL,
  shop_url TEXT NOT NULL,
  issued TEXT NOT NULL,
  status TEXT NOT NULL,
  domain TEXT,
  stripe_subscription_id TEXT,
  stripe_customer_id TEXT,
  amount_paid INTEGER,
  currency TEXT,
  paid_until TEXT,
  subscription_status TEXT,
  provider TEXT,
  provider_subscription_id TEXT,
  provider_payment_id TEXT,
  test INTEGER,
  vat_amount INTEGER,
  spec_version TEXT
);

CREATE INDEX IF NOT EXISTS certificates_domain ON certificates(domain);
CREATE INDEX IF NOT EXISTS certificates_stripe_subscription_id ON certificates(stripe_subscription_id);
CREATE INDEX IF NOT EXISTS certificates_provider_subscription_id ON certificates(provider_subscription_id);

CREATE TABLE IF NOT EXISTS processed_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS verification_intents (
  id TEXT PRIMARY KEY,
  shop_name TEXT NOT NULL,
  shop_url TEXT NOT NULL,
  email TEXT,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS paypal_plans (
  mode TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  updated TEXT NOT NULL
);

-- One row per confirmed upgrade payment. A repeat of the same payment id is a no-op.
-- spec_version here is the version that payment moved the certificate to.
CREATE TABLE IF NOT EXISTS upgrade_payments (
  payment_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  certificate_id TEXT NOT NULL,
  spec_version TEXT NOT NULL,
  received TEXT NOT NULL
);
