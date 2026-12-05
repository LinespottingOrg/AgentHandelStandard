-- SACP verification database (D1 binding CERTIFICATES, database 2026-12-02-agenthandel-certificates).
-- Personal data lives only in organisations, orders (payer fields), acceptances and dsr_requests.
-- The public /verify output reads only stamps (org name, domain, version, levels, dates, status).
CREATE TABLE IF NOT EXISTS organisations (
  id TEXT PRIMARY KEY,                 -- ORG-xxxx
  legal_name TEXT NOT NULL,
  org_number TEXT,                     -- company registration number
  vat_number TEXT,                     -- EU VAT number as entered (normalised)
  vat_valid INTEGER NOT NULL DEFAULT 0,
  vat_check TEXT,                      -- JSON from VIES
  country TEXT NOT NULL,               -- ISO 3166-1 alpha-2
  address_line1 TEXT, address_line2 TEXT, postal_code TEXT, city TEXT, region TEXT,
  contact_name TEXT, contact_email TEXT, contact_phone TEXT,
  customer_type TEXT NOT NULL,         -- business | consumer
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  erased_at TEXT                       -- set when contact data was erased on request
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,                 -- VO-xxxx
  org_id TEXT NOT NULL REFERENCES organisations(id),
  domains TEXT NOT NULL,               -- JSON array of shop hostnames
  test_sku TEXT,                       -- 1 USD test product id
  access_hash TEXT NOT NULL,           -- sha256 of the customer's order key
  status TEXT NOT NULL,                -- awaiting_payment | paid | checking | passed | failed | refunded | cancelled
  net_cents INTEGER NOT NULL, vat_rate REAL NOT NULL, vat_cents INTEGER NOT NULL, total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL, vat_treatment TEXT NOT NULL, vat_note TEXT,
  payment_provider TEXT,               -- paypal | manual
  payment_id TEXT,                     -- PayPal order id or manual payment reference
  capture_id TEXT, payer_id TEXT, payer_email TEXT, paid_amount TEXT, paid_currency TEXT, paid_at TEXT,
  terms_version TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  ip TEXT, user_agent TEXT
);
CREATE TABLE IF NOT EXISTS acceptances (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  org_id TEXT NOT NULL,
  document TEXT NOT NULL,              -- terms | eula | privacy
  doc_version TEXT NOT NULL, doc_sha256 TEXT NOT NULL,
  accepted_at TEXT NOT NULL, ip TEXT, user_agent TEXT,
  acceptor_name TEXT, acceptor_email TEXT
);
CREATE TABLE IF NOT EXISTS check_runs (
  id TEXT PRIMARY KEY,                 -- CR-xxxx
  order_id TEXT NOT NULL, domain TEXT NOT NULL,
  spec_version TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
  result TEXT,                         -- pass | fail | error
  levels TEXT,                         -- JSON array of levels passed
  report TEXT,                         -- JSON test report
  jws TEXT                             -- signed record of the report
);
CREATE TABLE IF NOT EXISTS stamps (
  id TEXT PRIMARY KEY,                 -- SACP-xxxx-xxxx-xxxx
  order_id TEXT NOT NULL, org_id TEXT NOT NULL, check_run_id TEXT NOT NULL,
  org_name TEXT NOT NULL,              -- public
  domain TEXT NOT NULL,                -- public
  spec_version TEXT NOT NULL, levels TEXT NOT NULL,
  issued_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  status TEXT NOT NULL,                -- valid | revoked
  revoked_at TEXT, revocation_reason TEXT
);
CREATE INDEX IF NOT EXISTS stamps_domain ON stamps(domain);
CREATE INDEX IF NOT EXISTS orders_org ON orders(org_id);
CREATE TABLE IF NOT EXISTS dsr_requests (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT NOT NULL, name TEXT, message TEXT,
  created_at TEXT NOT NULL, status TEXT NOT NULL, closed_at TEXT, ip TEXT
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL,
  action TEXT NOT NULL, ref TEXT, detail TEXT
);
CREATE TABLE IF NOT EXISTS public_checks (
  id TEXT PRIMARY KEY,                 -- PC-xxxx, free basic discovery check (no personal data)
  domain TEXT NOT NULL, at TEXT NOT NULL, result TEXT NOT NULL, levels TEXT, report TEXT
);
CREATE INDEX IF NOT EXISTS public_checks_domain ON public_checks(domain, at);
CREATE TABLE IF NOT EXISTS payment_checks (
  id TEXT PRIMARY KEY,                 -- PAY-xxxx, evidence of the 1 USD card payment check
  order_id TEXT NOT NULL, domain TEXT NOT NULL, check_run_id TEXT,
  checkout_id TEXT, shop_order_id TEXT,
  method TEXT NOT NULL,                -- manual (operator completed the handoff) | test_mandate
  amount TEXT, currency TEXT, vat TEXT,
  status_from_api TEXT,                -- order/checkout status read back through SACP
  terms_hash_match INTEGER, agent_reference_match INTEGER, receipt_received INTEGER,
  receipt_ref TEXT,                    -- message id or subject of the receipt email, no card data
  evidence TEXT,                       -- JSON
  recorded_at TEXT NOT NULL, recorded_by TEXT NOT NULL, result TEXT NOT NULL, jws TEXT
);
