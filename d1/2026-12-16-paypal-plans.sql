-- Additive only. Stores the PayPal plan id created by the admin endpoint.
-- PAYPAL_SANDBOX_PLAN_ID and PAYPAL_PLAN_ID vars override this row when set.

CREATE TABLE IF NOT EXISTS paypal_plans (
  mode TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  updated TEXT NOT NULL
);
