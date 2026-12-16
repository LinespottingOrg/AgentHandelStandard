-- spec_version is the major.minor the customer paid for (for example 1.3 or 1.4).
-- A yearly renewal does not change it. A one-time upgrade payment sets it to the
-- current spec version and leaves paid_until unchanged. New purchases write the
-- current version from the application. This file does not change the yearly price.
--
-- Backfill rule:
-- No column and no log stored a spec version at issue time.
--   certificates had no spec_version column before this migration.
--   processed_events stores provider event ids only, not a spec version.
--   verification_intents stores shop_name, shop_url, email, and created only.
-- The VERSION file git history is the record of the spec that was current:
--   1.3.0-draft from commit eb7a0e5 (2026-12-05 00:26:15Z), when VERSION was added.
--   1.4.0-draft from commit 092f3ea (2026-12-10 01:07:13Z) through the current draft.
-- certificates.issued is a UTC calendar date (YYYY-MM-DD) with no clock time.
--   issued < '2026-12-10'  -> 1.3
--   issued >= '2026-12-10' -> 1.4
-- Dates before VERSION existed also get 1.3, which is the version that file
-- recorded when it was introduced. issued cannot be split at 01:07:13Z on
-- 2026-12-10, so that date is 1.4: VERSION recorded 1.4 for the rest of that UTC day.
-- A row that already has spec_version is left as stored. Nothing here rewrites
-- paid_until, status, or the yearly subscription.

ALTER TABLE certificates ADD COLUMN spec_version TEXT;

UPDATE certificates
SET spec_version = CASE
  WHEN issued < '2026-12-10' THEN '1.3'
  ELSE '1.4'
END
WHERE spec_version IS NULL OR spec_version = '';

-- One row per confirmed upgrade payment. Webhooks and return handlers key on payment_id.
-- A repeat of the same payment id is a no-op. spec_version is the version that payment applied.
CREATE TABLE IF NOT EXISTS upgrade_payments (
  payment_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  certificate_id TEXT NOT NULL,
  spec_version TEXT NOT NULL,
  received TEXT NOT NULL
);
