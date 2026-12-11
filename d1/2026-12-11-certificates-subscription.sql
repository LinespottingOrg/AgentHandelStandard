-- Additive only. Safe to run once on a certificates table that already has rows.
-- New columns are NULL on existing rows. A NULL paid_until stays a legacy one-time certificate.

ALTER TABLE certificates ADD COLUMN domain TEXT;
ALTER TABLE certificates ADD COLUMN stripe_subscription_id TEXT;
ALTER TABLE certificates ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE certificates ADD COLUMN amount_paid INTEGER;
ALTER TABLE certificates ADD COLUMN currency TEXT;
ALTER TABLE certificates ADD COLUMN paid_until TEXT;
ALTER TABLE certificates ADD COLUMN subscription_status TEXT;

CREATE INDEX IF NOT EXISTS certificates_domain ON certificates(domain);
CREATE INDEX IF NOT EXISTS certificates_stripe_subscription_id ON certificates(stripe_subscription_id);
