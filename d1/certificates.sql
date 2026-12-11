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
  subscription_status TEXT
);

CREATE INDEX IF NOT EXISTS certificates_domain ON certificates(domain);
CREATE INDEX IF NOT EXISTS certificates_stripe_subscription_id ON certificates(stripe_subscription_id);
