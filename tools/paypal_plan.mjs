/**
 * Create the 10 USD per year PayPal plan, with no tax, if it does not exist yet.
 *
 * The Worker secrets stay on the Worker. Prefer
 * POST /api/admin/paypal/ensure-plan?env=sandbox
 * with Authorization: Bearer $ADMIN_TOKEN. That call stores the plan id in D1.
 * This script is the same PayPal calls for a shell that already has the secret.
 * Do not commit that secret.
 *
 * Sandbox:
 *   PAYPAL_MODE=sandbox \
 *   PAYPAL_SANDBOX_CLIENT_SECRET=... \
 *   node tools/paypal_plan.mjs
 * Then set the printed value as PAYPAL_SANDBOX_PLAN_ID.
 *
 * Live:
 *   PAYPAL_MODE=live \
 *   PAYPAL_CLIENT_SECRET=... \
 *   node tools/paypal_plan.mjs
 * Then set the printed value as PAYPAL_PLAN_ID.
 *
 * The client id is read from PAYPAL_SANDBOX_CLIENT_ID or PAYPAL_CLIENT_ID.
 * Re-running the script returns the existing plan id.
 */
import {
  PAYPAL_INTERVAL_UNIT,
  PRICE_AMOUNT,
  PRICE_CURRENCY,
  PRICE_EN,
  PRICE_VALUE,
} from "../pricing.mjs";

const PRODUCT_ID = "SACP-VERIFICATION-MARK";

function required(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) {
    console.error("Missing " + name);
    process.exit(1);
  }
  return value;
}

const mode = String(process.env.PAYPAL_MODE || "").trim().toLowerCase();
if (mode !== "sandbox" && mode !== "live") {
  console.error("Set PAYPAL_MODE to sandbox or live");
  process.exit(1);
}

const clientId = required(mode === "sandbox" ? "PAYPAL_SANDBOX_CLIENT_ID" : "PAYPAL_CLIENT_ID");
const secret = required(mode === "sandbox" ? "PAYPAL_SANDBOX_CLIENT_SECRET" : "PAYPAL_CLIENT_SECRET");
const base = mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
const planVar = mode === "sandbox" ? "PAYPAL_SANDBOX_PLAN_ID" : "PAYPAL_PLAN_ID";

async function paypal(path, token, body, form) {
  const response = await fetch(base + path, {
    method: body || form ? "POST" : "GET",
    headers: {
      authorization: token ? "Bearer " + token : "Basic " + Buffer.from(clientId + ":" + secret).toString("base64"),
      "content-type": form ? "application/x-www-form-urlencoded" : "application/json",
    },
    body: form ? "grant_type=client_credentials" : (body ? JSON.stringify(body) : undefined),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

function yearlyTen(plan) {
  const cycles = plan && Array.isArray(plan.billing_cycles) ? plan.billing_cycles : [];
  const tax = plan && plan.taxes && Number(plan.taxes.percentage);
  if (tax) return false;
  return cycles.some((cycle) => {
    const freq = cycle && cycle.frequency;
    const price = cycle && cycle.pricing_scheme && cycle.pricing_scheme.fixed_price;
    return freq && freq.interval_unit === PAYPAL_INTERVAL_UNIT && Number(freq.interval_count) === 1
      && price && price.currency_code === PRICE_CURRENCY && Number(price.value) === PRICE_AMOUNT;
  });
}

const tokenResponse = await paypal("/v1/oauth2/token", null, null, true);
const token = tokenResponse.json && tokenResponse.json.access_token;
if (!token) {
  console.error("PayPal did not return an access token (" + tokenResponse.status + ")");
  process.exit(1);
}

let product = await paypal("/v1/catalogs/products/" + PRODUCT_ID, token);
if (product.status === 404) {
  product = await paypal("/v1/catalogs/products", token, {
    id: PRODUCT_ID,
    name: "SACP Verification Mark",
    description: "Certificate issued only by standardagentcommerceprotocol.org",
    type: "SERVICE",
    category: "SOFTWARE",
  });
}
if (!product.json || product.json.id !== PRODUCT_ID) {
  console.error("PayPal product was not available (" + product.status + ")");
  process.exit(1);
}

const listed = await paypal("/v1/billing/plans?product_id=" + PRODUCT_ID + "&page_size=20&total_required=true", token);
const plans = listed.json && Array.isArray(listed.json.plans) ? listed.json.plans : [];
let plan = null;
for (const item of plans) {
  if (!item || item.status !== "ACTIVE" || !item.id) continue;
  const full = await paypal("/v1/billing/plans/" + encodeURIComponent(item.id), token);
  if (full.json && yearlyTen(full.json)) {
    plan = full.json;
    break;
  }
}
if (!plan) {
  const created = await paypal("/v1/billing/plans", token, {
    product_id: PRODUCT_ID,
    name: "SACP Verification Mark yearly",
    description: PRICE_EN,
    status: "ACTIVE",
    billing_cycles: [
      {
        frequency: { interval_unit: PAYPAL_INTERVAL_UNIT, interval_count: 1 },
        tenure_type: "REGULAR",
        sequence: 1,
        total_cycles: 0,
        pricing_scheme: { fixed_price: { value: PRICE_VALUE, currency_code: PRICE_CURRENCY } },
      },
    ],
    payment_preferences: {
      auto_bill_outstanding: true,
      setup_fee_failure_action: "CANCEL",
      payment_failure_threshold: 1,
    },
  });
  plan = created.json;
  if (!plan || !plan.id) {
    console.error("PayPal plan was not created (" + created.status + ")");
    process.exit(1);
  }
}

console.log(planVar + "=" + plan.id);
