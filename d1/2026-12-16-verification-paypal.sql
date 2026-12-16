-- Additive only. Safe to run once on the certificates database that already has rows.
-- New columns are NULL on existing rows. A NULL test flag is not a test certificate.
-- PayPal session ids are stored in stripe_session_id as paypal:<subscription id>.

ALTER TABLE certificates ADD COLUMN provider TEXT;
ALTER TABLE certificates ADD COLUMN provider_subscription_id TEXT;
ALTER TABLE certificates ADD COLUMN provider_payment_id TEXT;
ALTER TABLE certificates ADD COLUMN test INTEGER;
ALTER TABLE certificates ADD COLUMN vat_amount INTEGER;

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
