/**
 * Verification Mark subscription rules.
 * Run: node tools/test_subscription.mjs
 *
 * The Stripe key below is a placeholder. It is not a live secret.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const MARK_PNG = readFileSync(new URL("../zite_deployment/assets/mark/sacp-verification-mark-256.png", import.meta.url));

function assetsFetch(request) {
  const url = String((request && request.url) || "");
  if (url.includes("/assets/mark/") && url.includes(".png")) {
    return new Response(MARK_PNG, { status: 200, headers: { "content-type": "image/png" } });
  }
  return new Response("page", { status: 200 });
}
import {
  PAYPAL_INTERVAL_UNIT,
  PRICE_CENTS,
  PRICE_CURRENCY,
  PRICE_CURRENCY_LOWER,
  PRICE_EN,
  PRICE_EN_COPY,
  PRICE_PERIOD,
  PRICE_VALUE,
} from "../pricing.mjs";

const CANON = "https://standardagentcommerceprotocol.org";
const SECRET = "whsec_test_placeholder";

function cert(partial) {
  return {
    id: "AH-0123456789abcdef",
    stripe_session_id: "cs_stored",
    shop_name: "Example Shop",
    shop_url: "https://example.com",
    issued: "2026-12-01",
    status: "valid",
    domain: "example.com",
    stripe_subscription_id: null,
    stripe_customer_id: null,
    amount_paid: null,
    currency: null,
    paid_until: null,
    subscription_status: null,
    ...partial,
  };
}

function memoryDb(seed) {
  const rows = seed.map((row) => ({ ...row }));
  const intents = [];
  const events = [];
  const plans = [];
  const byId = (id) => rows.find((row) => row.id === id) || null;
  const bySession = (id) => rows.find((row) => row.stripe_session_id === id) || null;
  const bySubscription = (id) => rows.find((row) => row.stripe_subscription_id === id || row.provider_subscription_id === id) || null;
  return {
    rows,
    intents,
    events,
    plans,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("FROM paypal_plans")) {
                const plan = plans.find((item) => item.mode === args[0]);
                return plan ? { plan_id: plan.plan_id } : null;
              }
              if (sql.includes("FROM processed_events")) {
                return events.find((event) => event.id === args[0]) || null;
              }
              if (sql.includes("FROM verification_intents")) {
                return intents.find((intent) => intent.id === args[0]) || null;
              }
              if (sql.includes("provider_subscription_id = ?") && sql.startsWith("SELECT")) {
                const row = bySubscription(args[0]);
                return row ? { ...row } : null;
              }
              if (sql.includes("WHERE stripe_session_id = ?")) {
                const row = bySession(args[0]);
                return row ? { id: row.id } : null;
              }
              if (sql.includes("WHERE id = ?")) {
                const row = byId(args[0]);
                return row ? { ...row } : null;
              }
              throw new Error("unexpected SQL: " + sql);
            },
            async all() {
              if (!sql.includes("paid_until >= ?")) throw new Error("unexpected SQL: " + sql);
              const today = args[0];
              return {
                results: rows
                  .filter((row) => row.status === "valid" && row.paid_until && row.paid_until >= today)
                  .map((row) => ({ ...row })),
              };
            },
            async run() {
              if (sql.includes("INSERT INTO paypal_plans")) {
                const existing = plans.find((item) => item.mode === args[0]);
                if (existing) {
                  existing.plan_id = args[1];
                  existing.updated = args[2];
                } else {
                  plans.push({ mode: args[0], plan_id: args[1], updated: args[2] });
                }
                return { success: true };
              }
              if (sql.startsWith("INSERT INTO processed_events")) {
                if (events.some((event) => event.id === args[0])) {
                  throw new Error("UNIQUE constraint failed: processed_events.id");
                }
                events.push({ id: args[0], provider: args[1], event_type: args[2], received: args[3] });
                return { success: true };
              }
              if (sql.startsWith("DELETE FROM processed_events")) {
                const index = events.findIndex((event) => event.id === args[0]);
                if (index >= 0) events.splice(index, 1);
                return { success: true };
              }
              if (sql.startsWith("INSERT INTO verification_intents")) {
                intents.push({ id: args[0], shop_name: args[1], shop_url: args[2], email: args[3], created: args[4] });
                return { success: true };
              }
              const openRow = (id) => {
                const row = bySubscription(id);
                if (!row) return null;
                if (sql.includes("status != 'revoked'") && row.status === "revoked") return null;
                return row;
              };
              if (sql.includes("SET status = 'valid'")) {
                const row = bySubscription(args[0]);
                const today = args[2];
                if (
                  row &&
                  row.status === "revoked" &&
                  row.subscription_status !== "refunded" &&
                  row.paid_until &&
                  String(row.paid_until) >= String(today)
                ) {
                  row.status = "valid";
                }
                return { success: true };
              }
              if (sql.includes("SET status = 'revoked'")) {
                let changes = 0;
                for (const row of rows) {
                  if (row.stripe_subscription_id === args[1] || row.provider_subscription_id === args[1]) {
                    if (sql.includes("status != 'revoked'") && row.status === "revoked") continue;
                    row.status = "revoked";
                    row.subscription_status = args[0];
                    changes += 1;
                  }
                }
                return { success: true, meta: { changes } };
              }
              if (sql.includes("SET paid_until = ?") && sql.includes("provider_payment_id = ?") && sql.includes("WHERE id = ?")) {
                const row = byId(args[4]);
                if (row) {
                  row.paid_until = args[0];
                  row.provider_payment_id = args[1];
                  row.amount_paid = args[2];
                  row.currency = args[3];
                  row.subscription_status = "active";
                }
                return { success: true };
              }
              if (sql.includes("SET provider_payment_id = ?") && sql.includes("WHERE id = ?")) {
                const row = byId(args[3]);
                if (row) {
                  row.provider_payment_id = args[0];
                  row.amount_paid = args[1];
                  row.currency = args[2];
                }
                return { success: true };
              }
              if (sql.includes("SET amount_paid = ?, currency = ? WHERE id = ?")) {
                const row = byId(args[2]);
                if (row) {
                  row.amount_paid = args[0];
                  row.currency = args[1];
                }
                return { success: true };
              }
              if (sql.includes("SET paid_until = ?, amount_paid = ?, currency = ?, subscription_status = 'active'")) {
                const row = openRow(args[3]);
                if (row) {
                  row.paid_until = args[0];
                  row.amount_paid = args[1];
                  row.currency = args[2];
                  row.subscription_status = "active";
                }
                return { success: true };
              }
              if (sql.includes("SET paid_until = ?, subscription_status = 'active'")) {
                const row = openRow(args[1]);
                if (row) {
                  row.paid_until = args[0];
                  row.subscription_status = "active";
                }
                return { success: true };
              }
              if (sql.includes("SET subscription_status = ?, paid_until = ?")) {
                const row = openRow(args[2]);
                if (row) {
                  row.subscription_status = args[0];
                  row.paid_until = args[1];
                }
                return { success: true };
              }
              if (sql.includes("subscription_status = 'canceled'")) {
                const row = bySubscription(args[0]);
                if (row) row.subscription_status = "canceled";
                return { success: true };
              }
              if (sql.includes("subscription_status = 'past_due'")) {
                const row = bySubscription(args[0]);
                if (row && !(sql.includes("status != 'revoked'") && row.status === "revoked")) {
                  row.subscription_status = "past_due";
                }
                return { success: true };
              }
              if (sql.includes("SET subscription_status = ? WHERE")) {
                const row = openRow(args[1]);
                if (row) row.subscription_status = args[0];
                return { success: true };
              }
              if (sql.startsWith("INSERT INTO certificates") && sql.includes("domain")) {
                rows.push({
                  id: args[0],
                  stripe_session_id: args[1],
                  shop_name: args[2],
                  shop_url: args[3],
                  issued: args[4],
                  status: "valid",
                  domain: args[5],
                  stripe_subscription_id: args[6],
                  stripe_customer_id: args[7],
                  amount_paid: args[8],
                  currency: args[9],
                  paid_until: args[10],
                  subscription_status: args[11],
                  provider: args[12] || null,
                  provider_subscription_id: args[13] || null,
                  provider_payment_id: args[14] || null,
                  test: args[15] == null ? null : args[15],
                  vat_amount: args[16] == null ? null : args[16],
                  spec_version: args[17] || null,
                });
                return { success: true };
              }
              if (sql.startsWith("INSERT INTO certificates")) {
                rows.push({
                  id: args[0],
                  stripe_session_id: args[1],
                  shop_name: args[2],
                  shop_url: args[3],
                  issued: args[4],
                  status: "valid",
                  domain: null,
                  stripe_subscription_id: null,
                  stripe_customer_id: null,
                  amount_paid: null,
                  currency: null,
                  paid_until: null,
                  subscription_status: null,
                });
                return { success: true };
              }
              throw new Error("unexpected SQL: " + sql);
            },
          };
        },
      };
    },
  };
}

function envFor(db) {
  return {
    CERTIFICATES: db,
    STRIPE_SECRET_KEY: "sk_test_placeholder",
    STRIPE_WEBHOOK_SECRET: SECRET,
    ASSETS: { fetch: assetsFetch },
  };
}

function jsonResponse(body) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function installFetch(fn) {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const hit = { url: String(url), method: (init && init.method) || "GET", body: init && init.body };
    calls.push(hit);
    return fn(hit);
  };
  return {
    calls,
    restore() {
      globalThis.fetch = previous;
    },
  };
}

async function sign(payload) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + "." + payload));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return "t=" + timestamp + ",v1=" + hex;
}

async function postForm(env, path, fields) {
  return worker.fetch(new Request(CANON + path, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  }), env);
}

async function postWebhook(env, event) {
  const payload = JSON.stringify(event);
  return worker.fetch(new Request(CANON + "/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": await sign(payload), "content-type": "application/json" },
    body: payload,
  }), env);
}

function paypalEnv(db, mode = "sandbox") {
  return {
    ...envFor(db),
    PAYPAL_MODE: mode,
    PAYPAL_CLIENT_ID: "paypal-client-id",
    PAYPAL_CLIENT_SECRET: "paypal-client-secret",
    PAYPAL_PLAN_ID: "P-PLAN-FROM-ENV",
    PAYPAL_WEBHOOK_ID: "WH-FROM-ENV",
    PAYPAL_PAYEE_EMAIL: "payee@example.com",
  };
}

const PAYPAL_HEADERS = {
  "content-type": "application/json",
  "paypal-transmission-id": "tx-1",
  "paypal-transmission-time": "2026-12-16T10:00:00Z",
  "paypal-transmission-sig": "sig",
  "paypal-cert-url": "https://api.sandbox.paypal.com/cert.pem",
  "paypal-auth-algo": "SHA256withRSA",
};

function paypalFetch(mode, db) {
  const base = mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
  const web = mode === "live" ? "https://www.paypal.com/webapps/billing/subscriptions?ba_token=BA-1" : "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-1";
  return installFetch((hit) => {
    assert.ok(hit.url.startsWith(base), hit.url);
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/billing/subscriptions") && hit.body) {
      const body = JSON.parse(hit.body);
      assert.equal(body.plan_id, "P-PLAN-FROM-ENV");
      assert.equal(body.application_context.user_action, "SUBSCRIBE_NOW");
      const returnUrl = CANON + "/verify/paypal/return" + (mode === "sandbox" ? "?env=sandbox" : "");
      assert.equal(body.application_context.return_url, returnUrl);
      assert.equal(Object.prototype.hasOwnProperty.call(body, "plan"), false);
      return jsonResponse({
        id: "I-SUBSCRIPTION1",
        status: "APPROVAL_PENDING",
        links: [{ rel: "approve", href: web }],
      });
    }
    if (hit.url.includes("/v1/billing/subscriptions/I-SUBSCRIPTION1")) {
      const intent = db && db.intents[0];
      return jsonResponse({
        id: "I-SUBSCRIPTION1",
        status: "ACTIVE",
        plan_id: "P-PLAN-FROM-ENV",
        custom_id: intent ? intent.id : "",
        billing_info: {
          next_billing_time: "2099-12-16T00:00:00Z",
          last_payment: { amount: { value: "10.00", currency_code: "USD" } },
        },
      });
    }
    if (hit.url.endsWith("/v1/notifications/verify-webhook-signature")) {
      const body = JSON.parse(hit.body);
      if (body.webhook_id !== "WH-FROM-ENV") return jsonResponse({ verification_status: "FAILURE" });
      return jsonResponse({ verification_status: "SUCCESS" });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
}

async function postPaypalWebhook(env, event) {
  const live = String(env.PAYPAL_MODE || "") === "live";
  const path = live ? "/api/paypal/webhook" : "/api/paypal/webhook?env=sandbox";
  return worker.fetch(new Request(CANON + path, {
    method: "POST",
    headers: PAYPAL_HEADERS,
    body: JSON.stringify(event),
  }), env);
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

const legacyId = "AH-0123456789abcdef";
const subId = "AH-abcdef0123456789";
const lapsedId = "AH-0011223344556677";

await check("legacy 5 USD row shows 5.00 USD one-time", async () => {
  const db = memoryDb([cert({ amount_paid: 500, currency: "usd" })]);
  const env = envFor(db);
  const page = await worker.fetch(new Request(CANON + "/verify/" + legacyId), env);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Price paid: 5\.00 USD \(one-time\)/);
  assert.doesNotMatch(html, /Valid until:/);
  assert.doesNotMatch(html, /10\.00 USD/);
  const api = await worker.fetch(new Request(CANON + "/api/verify/" + legacyId), env);
  assert.equal(api.status, 200);
  const body = await api.json();
  assert.equal(body.valid, true);
  assert.deepEqual(body.price_paid, { amount: "5.00", currency: "USD" });
  assert.equal(body.price_usd, 5);
  assert.equal(body.billing, "one-time");
  assert.equal(body.valid_until, null);
});

await check("subscription row shows 10.00 USD per year and is valid", async () => {
  const db = memoryDb([cert({
    id: subId,
    stripe_session_id: "cs_sub_stored",
    amount_paid: 1000,
    currency: "usd",
    paid_until: "2099-01-01",
    stripe_subscription_id: "sub_year",
    stripe_customer_id: "cus_buyer",
    subscription_status: "active",
  })]);
  const env = envFor(db);
  const page = await worker.fetch(new Request(CANON + "/verify/" + subId), env);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Price paid: 10\.00 USD per year/);
  assert.match(html, /plus VAT/);
  assert.doesNotMatch(html, /no VAT/);
  assert.match(html, /Valid until: 2099-01-01/);
  const api = await worker.fetch(new Request(CANON + "/api/verify/" + subId), env);
  const body = await api.json();
  assert.equal(body.valid, true);
  assert.deepEqual(body.price_paid, { amount: "10.00", currency: "USD" });
  assert.equal(body.price_usd, 10);
  assert.equal(body.billing, "yearly subscription");
  assert.equal(body.valid_until, "2099-01-01");
  const mark = await worker.fetch(new Request(CANON + "/mark/" + subId + ".svg"), env);
  assert.equal(mark.status, 200);
  const svg = await mark.text();
  assert.match(svg, /Verified/);
  assert.match(svg, new RegExp(subId));
  assert.match(svg, /data:image\/png;base64,/);
});

await check("lapsed subscription is not valid", async () => {
  const db = memoryDb([cert({
    id: lapsedId,
    stripe_session_id: "cs_lapsed",
    amount_paid: 1000,
    currency: "usd",
    paid_until: "2000-01-01",
    stripe_subscription_id: "sub_lapsed",
    subscription_status: "canceled",
    shop_name: "Lapsed Shop",
  })]);
  const env = envFor(db);
  const stripe = installFetch(() => {
    throw new Error("a lapsed certificate must not call Stripe");
  });
  try {
    const api = await worker.fetch(new Request(CANON + "/api/verify/" + lapsedId), env);
    assert.equal(api.status, 404);
    const body = await api.json();
    assert.equal(body.valid, false);
    assert.equal(body.price_usd, undefined);
    const page = await worker.fetch(new Request(CANON + "/verify/" + lapsedId), env);
    assert.equal(page.status, 404);
    const mark = await worker.fetch(new Request(CANON + "/mark/" + lapsedId + ".svg"), env);
    assert.equal(mark.status, 404);
    const svg = await mark.text();
    assert.match(svg, /Not verified/);
    assert.match(svg, /data:image\/png;base64,/);
    assert.equal(stripe.calls.length, 0);
  } finally {
    stripe.restore();
  }
});

await check("legacy row with no stored amount reads the Stripe session and saves it", async () => {
  const db = memoryDb([cert({
    stripe_session_id: "cs_lookup500",
    amount_paid: null,
    currency: null,
  })]);
  const env = envFor(db);
  const stripe = installFetch((hit) => {
    assert.match(hit.url, /\/checkout\/sessions\/cs_lookup500$/);
    return jsonResponse({ id: "cs_lookup500", amount_total: 500, currency: "usd" });
  });
  try {
    const page = await worker.fetch(new Request(CANON + "/verify/" + legacyId), env);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Price paid: 5\.00 USD \(one-time\)/);
    assert.equal(db.rows[0].amount_paid, 500);
    assert.equal(db.rows[0].currency, "usd");
  } finally {
    stripe.restore();
  }
});

await check("legacy row shows the receipt line when Stripe is unreachable", async () => {
  const db = memoryDb([cert({ stripe_session_id: "cs_offline", amount_paid: null, currency: null })]);
  const env = envFor(db);
  const stripe = installFetch(() => {
    throw new Error("network down");
  });
  try {
    const page = await worker.fetch(new Request(CANON + "/verify/" + legacyId), env);
    const html = await page.text();
    assert.match(html, /Price paid: see your Stripe receipt/);
    assert.doesNotMatch(html, /10\.00 USD/);
    assert.doesNotMatch(html, /5\.00 USD/);
    assert.equal(db.rows[0].amount_paid, null);
  } finally {
    stripe.restore();
  }
});

await check("checkout opens a yearly subscription and does not charge an active domain again", async () => {
  const db = memoryDb([
    cert({
      id: subId,
      domain: "example.com",
      shop_url: "https://example.com",
      paid_until: "2099-01-01",
      stripe_subscription_id: "sub_year",
      subscription_status: "active",
      amount_paid: 1000,
      currency: "usd",
    }),
    cert({
      id: lapsedId,
      domain: "lapsed.example",
      shop_url: "https://lapsed.example",
      shop_name: "Lapsed Shop",
      paid_until: "2000-01-01",
      stripe_subscription_id: "sub_lapsed",
      subscription_status: "canceled",
      amount_paid: 1000,
      currency: "usd",
    }),
    cert({
      id: legacyId,
      domain: "once.example",
      shop_url: "https://once.example",
      shop_name: "Once Shop",
      paid_until: null,
      amount_paid: 500,
      currency: "usd",
    }),
  ]);
  const env = envFor(db);
  const blocked = installFetch(() => {
    throw new Error("stripe should not be called");
  });
  try {
    const again = await postForm(env, "/api/verification/checkout", {
      shop_name: "Example Shop",
      shop_url: "https://www.Example.com/path",
      email: "buyer@example.com",
    });
    assert.equal(again.status, 200);
    const html = await again.text();
    assert.match(html, /This domain already has an active mark\./);
    assert.match(html, new RegExp(CANON + "/verify/" + subId));
    assert.equal(blocked.calls.length, 0);
  } finally {
    blocked.restore();
  }

  const stripe = installFetch(() => jsonResponse({ id: "cs_new", url: "https://checkout.stripe.com/c/pay/cs_new" }));
  try {
    const fresh = await postForm(env, "/api/verification/checkout", {
      shop_name: "New Shop",
      shop_url: "https://new.example/shop",
      email: "buyer@example.com",
    });
    assert.equal(fresh.status, 303);
    assert.equal(fresh.headers.get("location"), "https://checkout.stripe.com/c/pay/cs_new");
    const params = new URLSearchParams(stripe.calls[0].body);
    assert.equal(params.get("mode"), "subscription");
    assert.equal(PRICE_CENTS, 1000);
    assert.equal(params.get("line_items[0][price_data][currency]"), PRICE_CURRENCY_LOWER);
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), String(PRICE_CENTS));
    assert.equal(params.get("line_items[0][price_data][recurring][interval]"), PRICE_PERIOD);
    assert.equal(params.get("line_items[0][price_data][product_data][name]"), "SACP Verification Mark");
    assert.equal(params.get("line_items[0][price_data][product_data][description]"), "Certificate issued only by standardagentcommerceprotocol.org");
    assert.equal(params.get("line_items[0][price_data][tax_behavior]"), "exclusive");
    assert.equal(params.get("allow_promotion_codes"), "true");
    assert.equal(params.get("payment_method_collection"), "if_required");
    assert.equal(params.get("automatic_tax[enabled]"), "false");
    assert.equal(params.get("billing_address_collection"), null);
    assert.equal(params.get("tax_id_collection[enabled]"), null);
    assert.equal(params.get("metadata[shop_name]"), "New Shop");
    assert.equal(params.get("metadata[shop_url]"), "https://new.example/shop");
    assert.equal(params.get("subscription_data[metadata][shop_name]"), "New Shop");
    assert.equal(params.get("subscription_data[metadata][shop_url]"), "https://new.example/shop");
    assert.equal(params.get("subscription_data[metadata][kind]"), "verification");
    assert.equal(params.get("customer_email"), "buyer@example.com");
    assert.equal(params.get("cancel_url"), CANON + "/verification/");
    assert.equal(params.get("success_url"), CANON + "/verify/complete?session_id={CHECKOUT_SESSION_ID}");

    const lapsed = await postForm(env, "/api/verification/checkout", {
      shop_name: "Lapsed Shop",
      shop_url: "https://www.lapsed.example",
    });
    assert.equal(lapsed.status, 303);
    const once = await postForm(env, "/api/verification/checkout", {
      shop_name: "Once Shop",
      shop_url: "https://once.example",
    });
    assert.equal(once.status, 303);
  } finally {
    stripe.restore();
  }
});

await check("plugin checkout charges the shared 10 USD price once", async () => {
  const env = envFor(memoryDb([]));
  const stripe = installFetch(() => jsonResponse({ id: "cs_plugin", url: "https://checkout.stripe.com/c/pay/cs_plugin" }));
  try {
    const response = await postForm(env, "/api/plugins/checkout", { product: "wordpress" });
    assert.equal(response.status, 303);
    const params = new URLSearchParams(stripe.calls[0].body);
    assert.equal(params.get("mode"), "payment");
    assert.equal(params.get("line_items[0][price_data][currency]"), PRICE_CURRENCY_LOWER);
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), String(PRICE_CENTS));
    assert.equal(params.get("metadata[kind]"), "plugin");
    assert.equal(params.get("line_items[0][price_data][recurring][interval]"), null);
    assert.equal(params.get("payment_method_collection"), null);
    assert.equal(params.get("automatic_tax[enabled]"), null);
  } finally {
    stripe.restore();
  }
});

await check("shop plugin checkout uses the same 10 USD price", async () => {
  const env = envFor(memoryDb([]));
  env.SHOP_CHECKOUT_TOKEN = "shop-token-placeholder-32chars!!";
  const stripe = installFetch(() => jsonResponse({
    id: "cs_shop_plugin",
    url: "https://checkout.stripe.com/c/pay/cs_shop_plugin",
    amount_total: PRICE_CENTS,
    currency: "usd",
  }));
  try {
    const response = await worker.fetch(new Request(CANON + "/api/shop/checkout", {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.SHOP_CHECKOUT_TOKEN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sku: "plugin-wordpress",
        success_url: "https://shop.linespotting.com/ok",
        cancel_url: "https://shop.linespotting.com/cancel",
      }),
    }), env);
    assert.equal(response.status, 200);
    const params = new URLSearchParams(stripe.calls[0].body);
    assert.equal(params.get("line_items[0][price_data][currency]"), PRICE_CURRENCY_LOWER);
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), String(PRICE_CENTS));
    assert.equal(params.get("mode"), "payment");
    assert.equal(params.get("payment_method_collection"), null);
    assert.equal(params.get("metadata[kind]"), "plugin");
    assert.equal(params.get("metadata[product]"), "wordpress");
  } finally {
    stripe.restore();
  }
});

await check("public verification copy states plus VAT", async () => {
  const response = await worker.fetch(new Request(CANON + "/verification/"), envFor(memoryDb([])));
  const html = await response.text();
  assert.match(html, /Pay with Stripe \(card\) — 10 USD per domain per year plus VAT/);
  assert.match(html, /Press Pay with Stripe \(card\)\./);
  assert.match(html, /The SACP Verification Mark costs 10 USD per domain per year plus VAT\./);
  assert.match(html, /Five steps\./);
  assert.doesNotMatch(html, /Four steps/);
  assert.match(html, /plus VAT/);
  assert.doesNotMatch(html, /no VAT/);
  assert.doesNotMatch(html, /Pay with PayPal/);
  assert.doesNotMatch(html, /PayPal/);
  assert.match(html, new RegExp("Each plugin costs " + PRICE_EN_COPY + " on the plugins page"));
  assert.match(html, /It is not an ISO certification/);
  assert.match(html, /The Verification Mark costs 10 USD per domain per year plus VAT\. SACP is an open draft\. It is not an ISO standard\./);
  assert.match(html, /id="visibility"/);
  assert.match(html, /Better visibility in AI answers and search/);
  assert.doesNotMatch(html, /id="synlighet"/);
  assert.doesNotMatch(html, /Bättre synlighet i AI-svar och sök/);
  assert.match(html, /Does verification improve SEO\/AEO\?/);
  assert.doesNotMatch(html, /Förbättrar verifiering SEO\/AEO\?/);
  assert.match(html, /Verification is designed to improve visibility in AI answers and search\./);
  assert.match(html, /That helps answer-engine optimization \(AEO\) and SEO\./);
  assert.match(html, /It does not promise a ranking, traffic, or any other result\./);
  assert.doesNotMatch(html, /Verifiering är utformad för att förbättra synligheten i AI-svar och sök\./);
  assert.match(html, /shown on this screen immediately after payment/);
  assert.match(html, /sent by email/);
  assert.match(html, /test_settlement/);
  assert.match(html, /Live refundable 1\.00 USD mode/);
  assert.match(html, /Verification helps AI assistants and search engines check that a certificate belongs to your domain\./);
  assert.doesNotMatch(html, /guaranteed|higher ranking|will rank|more traffic/i);
  const ld = html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema\.org","@type":"FAQPage".*?\})<\/script>/);
  assert.ok(ld, "verification page FAQ JSON-LD");
  const data = JSON.parse(ld[1]);
  assert.equal(data.mainEntity.length, 1);
  assert.equal(data.mainEntity[0].name, "Does verification improve SEO/AEO?");
  assert.match(data.mainEntity[0].acceptedAnswer.text, /does not promise a ranking/);
  assert.equal(
    (html.match(/Verification is designed to improve visibility in AI answers and search\./g) || []).length,
    3
  );
  assert.equal(
    (html.match(/Verifiering är utformad för att förbättra synligheten i AI-svar och sök\./g) || []).length,
    0
  );
  const swedish = await worker.fetch(new Request("https://agenthandelstandard.se/verification/"), envFor(memoryDb([])));
  const swedishHtml = await swedish.text();
  assert.match(swedishHtml, /lang="sv"/);
  assert.match(swedishHtml, /plus moms/);
  assert.doesNotMatch(swedishHtml, /ingen moms/);
  assert.match(swedishHtml, /Fem steg\./);
  assert.doesNotMatch(swedishHtml, /PayPal/);
  assert.doesNotMatch(swedishHtml, /Better visibility in AI answers and search/);
  assert.match(swedishHtml, /id="synlighet"/);
});

await check("a subscription session issues one certificate and a repeat is idempotent", async () => {
  const db = memoryDb([]);
  const env = envFor(db);
  const periodEnd = Date.parse("2099-06-01T12:00:00Z") / 1000;
  const session = {
    id: "cs_sub_new",
    mode: "subscription",
    status: "complete",
    payment_status: "paid",
    amount_total: 1000,
    currency: "usd",
    customer: "cus_buyer",
    subscription: "sub_newmark",
    metadata: { shop_name: "New Shop", shop_url: "https://www.New.Example/shop" },
  };
  const stripe = installFetch((hit) => {
    if (hit.url.includes("/checkout/sessions/")) return jsonResponse(session);
    if (hit.url.includes("/subscriptions/sub_newmark")) {
      assert.match(hit.url, /expand\[\]=latest_invoice/);
      return jsonResponse({
        id: "sub_newmark",
        customer: "cus_buyer",
        status: "active",
        items: { data: [{ current_period_end: periodEnd }] },
        latest_invoice: { id: "in_first", amount_paid: 1250, currency: "usd" },
      });
    }
    throw new Error("unexpected stripe url " + hit.url);
  });
  try {
    const done = await worker.fetch(new Request(CANON + "/verify/complete?session_id=cs_sub_new"), env);
    assert.equal(done.status, 303);
    assert.equal(db.rows.length, 1);
    const row = db.rows[0];
    assert.equal(done.headers.get("location"), CANON + "/verify/" + row.id);
    assert.equal(row.domain, "new.example");
    assert.equal(row.shop_url, "https://www.new.example/shop");
    assert.equal(row.stripe_subscription_id, "sub_newmark");
    assert.equal(row.stripe_customer_id, "cus_buyer");
    assert.equal(row.subscription_status, "active");
    assert.equal(row.paid_until, "2099-06-01");
    assert.equal(row.amount_paid, 1000);
    assert.equal(row.currency, "usd");
    assert.equal(row.status, "valid");
    const again = await worker.fetch(new Request(CANON + "/verify/complete?session_id=cs_sub_new"), env);
    assert.equal(again.status, 303);
    assert.equal(again.headers.get("location"), done.headers.get("location"));
    assert.equal(db.rows.length, 1);
    const page = await worker.fetch(new Request(CANON + "/verify/" + row.id), env);
    const text = await page.text();
    assert.match(text, /Price paid: 10\.00 USD per year/);
    assert.match(text, /plus VAT/);
    assert.doesNotMatch(text, /no VAT/);
  } finally {
    stripe.restore();
  }
});

await check("a legacy payment session still issues a one-time certificate", async () => {
  const db = memoryDb([]);
  const env = envFor(db);
  const stripe = installFetch((hit) => {
    assert.doesNotMatch(hit.url, /\/subscriptions\//);
    return jsonResponse({
      id: "cs_old_payment",
      mode: "payment",
      payment_status: "paid",
      amount_total: 500,
      currency: "usd",
      metadata: { shop_name: "Old Shop", shop_url: "https://old.example" },
    });
  });
  try {
    const done = await worker.fetch(new Request(CANON + "/verify/complete?session_id=cs_old_payment"), env);
    assert.equal(done.status, 303);
    assert.equal(db.rows.length, 1);
    assert.equal(db.rows[0].paid_until, null);
    assert.equal(db.rows[0].stripe_subscription_id, null);
    assert.equal(db.rows[0].amount_paid, 500);
    const api = await worker.fetch(new Request(CANON + "/api/verify/" + db.rows[0].id), env);
    const body = await api.json();
    assert.equal(body.billing, "one-time");
    assert.equal(body.price_paid.amount, "5.00");
    assert.equal(body.valid_until, null);
  } finally {
    stripe.restore();
  }
});

await check("webhooks renew, keep a scheduled cancel, and revoke when the subscription ends", async () => {
  const db = memoryDb([cert({
    id: subId,
    stripe_subscription_id: "sub_year",
    subscription_status: "active",
    amount_paid: 1000,
    currency: "usd",
    paid_until: "2000-01-01",
    status: "valid",
  })]);
  const env = envFor(db);
  const periodEnd = Date.parse("2099-06-01T12:00:00Z") / 1000;
  const laterEnd = Date.parse("2099-12-01T12:00:00Z") / 1000;

  let response = await postWebhook(env, { type: "customer.created", data: { object: { id: "cus_other" } } });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].paid_until, "2000-01-01");

  response = await postWebhook(env, {
    type: "invoice.paid",
    data: {
      object: {
        amount_paid: 1000,
        currency: "usd",
        parent: { subscription_details: { subscription: "sub_year" } },
        lines: { data: [{ period: { end: periodEnd } }] },
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].paid_until, "2099-06-01");
  assert.equal(db.rows[0].amount_paid, 1000);
  assert.equal(db.rows[0].currency, "usd");
  assert.equal(db.rows[0].subscription_status, "active");
  assert.equal(db.rows[0].status, "valid");
  const renewed = await worker.fetch(new Request(CANON + "/api/verify/" + subId), env);
  assert.equal(renewed.status, 200);

  response = await postWebhook(env, {
    type: "invoice.paid",
    data: {
      object: {
        subscription: "sub_missing",
        amount_paid: 1000,
        currency: "usd",
        lines: { data: [{ period: { end: laterEnd } }] },
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].paid_until, "2099-06-01");

  response = await postWebhook(env, {
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_year",
        status: "active",
        cancel_at_period_end: true,
        current_period_end: laterEnd,
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].subscription_status, "active");
  assert.equal(db.rows[0].paid_until, "2099-12-01");
  assert.equal(db.rows[0].status, "valid");
  const still = await worker.fetch(new Request(CANON + "/api/verify/" + subId), env);
  assert.equal((await still.json()).valid, true);

  response = await postWebhook(env, {
    type: "invoice.payment_failed",
    data: {
      object: {
        subscription: "sub_year",
        lines: { data: [{ period: { end: Date.parse("2100-01-01T12:00:00Z") / 1000 } }] },
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].subscription_status, "past_due");
  assert.equal(db.rows[0].paid_until, "2099-12-01");

  response = await postWebhook(env, {
    type: "customer.subscription.deleted",
    data: { object: { id: "sub_year", status: "canceled" } },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].subscription_status, "canceled");
  assert.equal(db.rows[0].paid_until, "2099-12-01");
  assert.equal(db.rows[0].status, "revoked");
  const untilEnd = await worker.fetch(new Request(CANON + "/api/verify/" + subId), env);
  assert.equal(untilEnd.status, 404);
});

await check("an unfinished subscription session issues nothing", async () => {
  const db = memoryDb([]);
  const env = envFor(db);
  const response = await postWebhook(env, {
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_open_sub",
        mode: "subscription",
        status: "open",
        payment_status: "unpaid",
        metadata: { shop_name: "New Shop", shop_url: "https://new.example" },
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows.length, 0);
});

await check("VAT_ENABLED turns Stripe Tax on and copy still states plus VAT", async () => {
  const env = envFor(memoryDb([]));
  env.VAT_ENABLED = "on";
  const stripe = installFetch(() => jsonResponse({ id: "cs_vat", url: "https://checkout.stripe.com/c/pay/cs_vat" }));
  try {
    const page = await worker.fetch(new Request(CANON + "/verification/"), env);
    assert.match(await page.text(), /10 USD per domain per year plus VAT/);
    const fresh = await postForm(env, "/api/verification/checkout", {
      shop_name: "Vat Shop",
      shop_url: "https://vat.example",
    });
    assert.equal(fresh.status, 303);
    const params = new URLSearchParams(stripe.calls[0].body);
    assert.equal(params.get("automatic_tax[enabled]"), "true");
    assert.equal(params.get("billing_address_collection"), "required");
    assert.equal(params.get("tax_id_collection[enabled]"), "true");
    assert.equal(params.get("allow_promotion_codes"), "true");
    assert.equal(params.get("payment_method_collection"), "if_required");
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), String(PRICE_CENTS));
  } finally {
    stripe.restore();
  }
});

await check("a 100 percent promotion still issues one test certificate", async () => {
  const db = memoryDb([]);
  const env = envFor(db);
  const periodEnd = Date.parse("2099-06-01T12:00:00Z") / 1000;
  const session = {
    id: "cs_free_sub",
    mode: "subscription",
    status: "complete",
    payment_status: "no_payment_required",
    amount_total: 0,
    currency: "usd",
    livemode: true,
    customer: "cus_free",
    subscription: "sub_free",
    metadata: { shop_name: "Free Shop", shop_url: "https://free.example", email: "free@example.com" },
  };
  const stripe = installFetch((hit) => {
    if (hit.url.includes("/subscriptions/sub_free")) {
      return jsonResponse({
        id: "sub_free",
        customer: "cus_free",
        status: "active",
        items: { data: [{ current_period_end: periodEnd }] },
        latest_invoice: { amount_paid: 0, currency: "usd" },
      });
    }
    throw new Error("unexpected stripe url " + hit.url);
  });
  try {
    const response = await postWebhook(env, {
      id: "evt_free_1",
      type: "checkout.session.completed",
      data: { object: session },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows.length, 1);
    assert.equal(db.rows[0].status, "valid");
    assert.equal(db.rows[0].test, 1);
    assert.equal(db.rows[0].paid_until, "2099-06-01");
    assert.equal(db.rows[0].amount_paid, 0);
    assert.equal(db.rows[0].provider, "stripe");
    assert.equal(db.rows[0].spec_version, "1.5");
    const again = await postWebhook(env, {
      id: "evt_free_1",
      type: "checkout.session.completed",
      data: { object: session },
    });
    assert.equal(again.status, 200);
    assert.equal(db.rows.length, 1);
    const api = await worker.fetch(new Request(CANON + "/api/verify/" + db.rows[0].id), env);
    assert.equal(api.status, 200);

    const laterEnd = Date.parse("2100-01-01T12:00:00Z") / 1000;
    const failed = await postWebhook(env, {
      id: "evt_free_fail",
      type: "invoice.payment_failed",
      data: {
        object: {
          subscription: "sub_free",
          lines: { data: [{ period: { end: laterEnd } }] },
        },
      },
    });
    assert.equal(failed.status, 200);
    assert.equal(db.rows[0].subscription_status, "past_due");
    assert.equal(db.rows[0].paid_until, "2099-06-01");
    assert.equal(db.rows[0].status, "valid");

    const stillDue = await postWebhook(env, {
      id: "evt_free_past_due",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_free",
          status: "past_due",
          items: { data: [{ current_period_end: laterEnd }] },
        },
      },
    });
    assert.equal(stillDue.status, 200);
    assert.equal(db.rows[0].subscription_status, "past_due");
    assert.equal(db.rows[0].paid_until, "2099-06-01");
    assert.equal(db.rows[0].status, "valid");

    const unpaid = await postWebhook(env, {
      id: "evt_free_unpaid",
      type: "customer.subscription.updated",
      data: { object: { id: "sub_free", status: "unpaid", current_period_end: laterEnd } },
    });
    assert.equal(unpaid.status, 200);
    assert.equal(db.rows[0].status, "revoked");
    assert.equal(db.rows[0].subscription_status, "unpaid");
    assert.equal(db.rows[0].paid_until, "2099-06-01");
    assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + db.rows[0].id), env)).status, 404);

    const deleted = await postWebhook(env, {
      id: "evt_free_deleted",
      type: "customer.subscription.deleted",
      data: { object: { id: "sub_free", status: "canceled" } },
    });
    assert.equal(deleted.status, 200);
    assert.equal(db.rows[0].status, "revoked");
    assert.equal(db.rows[0].subscription_status, "unpaid");
  } finally {
    stripe.restore();
  }
});

await check("a duplicate renewal event does not extend paid_until twice", async () => {
  const db = memoryDb([cert({
    id: subId,
    stripe_subscription_id: "sub_year",
    provider_subscription_id: "sub_year",
    subscription_status: "active",
    amount_paid: 1000,
    currency: "usd",
    paid_until: "2099-06-01",
    status: "valid",
  })]);
  const env = envFor(db);
  const firstEnd = Date.parse("2099-12-01T12:00:00Z") / 1000;
  const laterEnd = Date.parse("2100-06-01T12:00:00Z") / 1000;
  const event = {
    id: "evt_renew_1",
    type: "invoice.paid",
    data: {
      object: {
        amount_paid: 1000,
        currency: "usd",
        subscription: "sub_year",
        lines: { data: [{ period: { end: firstEnd } }] },
      },
    },
  };
  let response = await postWebhook(env, event);
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].paid_until, "2099-12-01");
  event.data.object.lines.data[0].period.end = laterEnd;
  response = await postWebhook(env, event);
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].paid_until, "2099-12-01");
  assert.equal(db.events.length, 1);
});

await check("a database write failure returns 500 and can be retried", async () => {
  const db = memoryDb([cert({
    id: subId,
    stripe_subscription_id: "sub_year",
    subscription_status: "active",
    paid_until: "2099-06-01",
    amount_paid: 1000,
    currency: "usd",
    status: "valid",
  })]);
  const original = db.prepare.bind(db);
  db.prepare = (sql) => {
    const statement = original(sql);
    return {
      bind(...args) {
        const bound = statement.bind(...args);
        return {
          first: () => bound.first(),
          all: () => bound.all(),
          run: async () => {
            if (sql.includes("paid_until = ?")) throw new Error("D1 write failed");
            return bound.run();
          },
        };
      },
    };
  };
  const env = envFor(db);
  const response = await postWebhook(env, {
    id: "evt_fail_1",
    type: "invoice.paid",
    data: {
      object: {
        amount_paid: 1000,
        currency: "usd",
        subscription: "sub_year",
        lines: { data: [{ period: { end: Date.parse("2099-12-01T12:00:00Z") / 1000 } }] },
      },
    },
  });
  assert.equal(response.status, 500);
  assert.equal(db.rows[0].paid_until, "2099-06-01");
  assert.equal(db.events.length, 0);
});

await check("a full refund and a dispute revoke the mark", async () => {
  const db = memoryDb([
    cert({
      id: subId,
      stripe_subscription_id: "sub_year",
      provider_subscription_id: "sub_year",
      subscription_status: "active",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "valid",
    }),
    cert({
      id: lapsedId,
      stripe_session_id: "cs_other",
      stripe_subscription_id: "sub_other",
      provider_subscription_id: "sub_other",
      shop_url: "https://other.example",
      domain: "other.example",
      subscription_status: "active",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "valid",
    }),
  ]);
  const env = envFor(db);
  let response = await postWebhook(env, {
    id: "evt_partial",
    type: "charge.refunded",
    data: { object: { id: "ch_partial", refunded: false, amount: 1000, amount_refunded: 100, subscription: "sub_year" } },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].status, "valid");

  const refundCancel = installFetch((hit) => {
    assert.equal(hit.method, "DELETE");
    assert.equal(hit.url, "https://api.stripe.com/v1/subscriptions/sub_year");
    assert.equal(hit.body, "invoice_now=false&prorate=false");
    return jsonResponse({ id: "sub_year", status: "canceled" });
  });
  try {
    response = await postWebhook(env, {
      id: "evt_refund",
      type: "charge.refunded",
      data: { object: { id: "ch_full", refunded: true, amount: 1000, amount_refunded: 1000, subscription: "sub_year" } },
    });
    assert.equal(response.status, 200);
    assert.equal(refundCancel.calls.length, 1);
  } finally {
    refundCancel.restore();
  }
  assert.equal(db.rows[0].status, "revoked");
  assert.equal(db.rows[0].subscription_status, "refunded");
  const hidden = await worker.fetch(new Request(CANON + "/api/verify/" + subId), env);
  assert.equal(hidden.status, 404);
  response = await postWebhook(env, {
    id: "evt_refund_deleted",
    type: "customer.subscription.deleted",
    data: { object: { id: "sub_year", status: "canceled" } },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].status, "revoked");
  assert.equal(db.rows[0].subscription_status, "refunded");

  const lookup = installFetch((hit) => {
    if (hit.url.includes("/charges/ch_dispute")) return jsonResponse({ id: "ch_dispute", subscription: "sub_other" });
    if (hit.method === "DELETE" && hit.url === "https://api.stripe.com/v1/subscriptions/sub_other") {
      assert.equal(hit.body, "invoice_now=false&prorate=false");
      return jsonResponse({ id: "sub_other", status: "canceled" });
    }
    throw new Error("unexpected stripe url " + hit.method + " " + hit.url);
  });
  try {
    response = await postWebhook(env, {
      id: "evt_dispute",
      type: "charge.dispute.created",
      data: { object: { id: "dp_1", object: "dispute", charge: "ch_dispute", reason: "fraudulent" } },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[1].status, "revoked");
    assert.equal(db.rows[1].subscription_status, "disputed");
    assert.equal(lookup.calls.length, 2);
    assert.match(lookup.calls[0].url, /\/charges\/ch_dispute$/);
    assert.equal(lookup.calls[1].method, "DELETE");
  } finally {
    lookup.restore();
  }
});

await check("renewal webhooks do not restore or extend a revoked certificate", async () => {
  const liveId = "AH-9988776655443322";
  const db = memoryDb([
    cert({
      id: subId,
      stripe_subscription_id: "sub_year",
      provider_subscription_id: "sub_year",
      subscription_status: "refunded",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "revoked",
    }),
    cert({
      id: lapsedId,
      stripe_session_id: "cs_disputed",
      stripe_subscription_id: "sub_other",
      provider_subscription_id: "sub_other",
      shop_url: "https://other.example",
      domain: "other.example",
      subscription_status: "disputed",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "revoked",
    }),
    cert({
      id: liveId,
      stripe_session_id: "cs_live",
      stripe_subscription_id: "sub_live",
      provider_subscription_id: "sub_live",
      shop_url: "https://live.example",
      domain: "live.example",
      subscription_status: "active",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "valid",
    }),
  ]);
  const env = envFor(db);
  const laterEnd = Date.parse("2100-06-01T12:00:00Z") / 1000;
  let response = await postWebhook(env, {
    id: "evt_revoked_invoice",
    type: "invoice.paid",
    data: {
      object: {
        amount_paid: 2500,
        currency: "eur",
        subscription: "sub_year",
        lines: { data: [{ period: { end: laterEnd } }] },
      },
    },
  });
  assert.equal(response.status, 200);
  response = await postWebhook(env, {
    id: "evt_revoked_invoice_plain",
    type: "invoice.paid",
    data: {
      object: {
        subscription: "sub_other",
        lines: { data: [{ period: { end: laterEnd } }] },
      },
    },
  });
  assert.equal(response.status, 200);
  response = await postWebhook(env, {
    id: "evt_revoked_sub",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_year", status: "active", current_period_end: laterEnd } },
  });
  assert.equal(response.status, 200);
  response = await postWebhook(env, {
    id: "evt_revoked_sub_status",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_other", status: "active" } },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].status, "revoked");
  assert.equal(db.rows[0].paid_until, "2099-06-01");
  assert.equal(db.rows[0].subscription_status, "refunded");
  assert.equal(db.rows[0].amount_paid, 1000);
  assert.equal(db.rows[0].currency, "usd");
  assert.equal(db.rows[1].status, "revoked");
  assert.equal(db.rows[1].paid_until, "2099-06-01");
  assert.equal(db.rows[1].subscription_status, "disputed");
  assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + subId), env)).status, 404);
  assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + lapsedId), env)).status, 404);

  response = await postWebhook(env, {
    id: "evt_live_invoice",
    type: "invoice.paid",
    data: {
      object: {
        amount_paid: 1000,
        currency: "usd",
        subscription: "sub_live",
        lines: { data: [{ period: { end: laterEnd } }] },
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[2].status, "valid");
  assert.equal(db.rows[2].paid_until, "2100-06-01");
  assert.equal(db.rows[2].subscription_status, "active");
  assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + liveId), env)).status, 200);
});

function utcDay(offset) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

await check("charge.dispute.closed restores a won dispute only while the paid period remains", async () => {
  const todayId = "AH-aabbccddeeff0011";
  const pastId = "AH-1122334455667788";
  const refundedId = "AH-2222334455667788";
  const db = memoryDb([
    cert({
      id: subId,
      stripe_subscription_id: "sub_won",
      provider_subscription_id: "sub_won",
      subscription_status: "canceled",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "revoked",
    }),
    cert({
      id: lapsedId,
      stripe_session_id: "cs_lost",
      stripe_subscription_id: "sub_lost",
      provider_subscription_id: "sub_lost",
      shop_url: "https://lost.example",
      domain: "lost.example",
      subscription_status: "disputed",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "revoked",
    }),
    cert({
      id: todayId,
      stripe_session_id: "cs_today",
      stripe_subscription_id: "sub_today",
      provider_subscription_id: "sub_today",
      shop_url: "https://today.example",
      domain: "today.example",
      subscription_status: "disputed",
      paid_until: utcDay(0),
      amount_paid: 1000,
      currency: "usd",
      status: "revoked",
    }),
    cert({
      id: pastId,
      stripe_session_id: "cs_past",
      stripe_subscription_id: "sub_past",
      provider_subscription_id: "sub_past",
      shop_url: "https://past.example",
      domain: "past.example",
      subscription_status: "disputed",
      paid_until: "2000-01-01",
      amount_paid: 1000,
      currency: "usd",
      status: "revoked",
    }),
    cert({
      id: refundedId,
      stripe_session_id: "cs_refunded_row",
      stripe_subscription_id: "sub_refunded",
      provider_subscription_id: "sub_refunded",
      shop_url: "https://refunded.example",
      domain: "refunded.example",
      subscription_status: "refunded",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "revoked",
    }),
  ]);
  const env = envFor(db);
  const charges = {
    ch_won: "sub_won",
    ch_lost: "sub_lost",
    ch_today: "sub_today",
    ch_past: "sub_past",
    ch_refunded: "sub_refunded",
  };
  const stripe = installFetch((hit) => {
    assert.equal(hit.method, "GET");
    const match = hit.url.match(/\/charges\/(ch_[a-z_]+)$/);
    if (match && hit.url.includes("/charges/ch_missing")) return jsonResponse({ error: { message: "missing" } });
    if (match && charges[match[1]]) return jsonResponse({ id: match[1], subscription: charges[match[1]] });
    throw new Error("unexpected stripe url " + hit.url);
  });
  async function closeDispute(id, charge, status) {
    return postWebhook(env, {
      id,
      type: "charge.dispute.closed",
      data: { object: { id: "dp_" + charge, object: "dispute", charge, status } },
    });
  }
  try {
    let response = await closeDispute("evt_closed_won", "ch_won", "won");
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].status, "valid");
    assert.equal(db.rows[0].paid_until, "2099-06-01");
    assert.equal(db.rows[0].subscription_status, "canceled");
    assert.equal(db.rows[0].amount_paid, 1000);
    const restored = await worker.fetch(new Request(CANON + "/api/verify/" + subId), env);
    assert.equal(restored.status, 200);
    assert.equal((await restored.json()).valid, true);

    response = await closeDispute("evt_closed_warning", "ch_lost", "warning_closed");
    assert.equal(response.status, 200);
    response = await closeDispute("evt_closed_lost", "ch_lost", "lost");
    assert.equal(response.status, 200);
    assert.equal(db.rows[1].status, "revoked");
    assert.equal(db.rows[1].subscription_status, "disputed");
    assert.equal(db.rows[1].paid_until, "2099-06-01");
    assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + lapsedId), env)).status, 404);

    response = await closeDispute("evt_closed_today", "ch_today", "won");
    assert.equal(response.status, 200);
    assert.equal(db.rows[2].status, "valid");
    assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + todayId), env)).status, 200);

    response = await closeDispute("evt_closed_missing", "ch_missing", "won");
    assert.equal(response.status, 200);
    response = await closeDispute("evt_closed_past", "ch_past", "won");
    assert.equal(response.status, 200);
    assert.equal(db.rows[3].status, "revoked");
    assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + pastId), env)).status, 404);

    response = await closeDispute("evt_closed_refunded", "ch_refunded", "won");
    assert.equal(response.status, 200);
    assert.equal(db.rows[4].status, "revoked");
    assert.equal(db.rows[4].subscription_status, "refunded");
    assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + refundedId), env)).status, 404);
    assert.equal(stripe.calls.every((hit) => hit.method === "GET"), true);
  } finally {
    stripe.restore();
  }
});

await check("a full refund or dispute cancels the Stripe subscription immediately", async () => {
  const db = memoryDb([
    cert({
      id: subId,
      stripe_subscription_id: "sub_year",
      provider_subscription_id: "sub_year",
      subscription_status: "active",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "valid",
    }),
    cert({
      id: lapsedId,
      stripe_session_id: "cs_other",
      stripe_subscription_id: "sub_other",
      provider_subscription_id: "sub_other",
      shop_url: "https://other.example",
      domain: "other.example",
      subscription_status: "active",
      paid_until: "2099-06-01",
      amount_paid: 1000,
      currency: "usd",
      status: "valid",
    }),
  ]);
  const env = envFor(db);
  const charge = {
    id: "ch_full",
    refunded: true,
    amount: 1000,
    amount_refunded: 1000,
    subscription: "sub_year",
  };

  const blocked = installFetch(() => {
    throw new Error("partial refund must not call Stripe");
  });
  try {
    const response = await postWebhook(env, {
      id: "evt_partial_cancel",
      type: "charge.refunded",
      data: { object: { id: "ch_partial", refunded: false, amount: 1000, amount_refunded: 100, subscription: "sub_year" } },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].status, "valid");
    assert.equal(blocked.calls.length, 0);
  } finally {
    blocked.restore();
  }

  const failing = installFetch((hit) => {
    assert.equal(hit.method, "DELETE");
    assert.equal(hit.url, "https://api.stripe.com/v1/subscriptions/sub_year");
    assert.equal(hit.body, "invoice_now=false&prorate=false");
    return jsonResponse({ error: { message: "unreachable" } });
  });
  try {
    const response = await postWebhook(env, {
      id: "evt_refund_cancel",
      type: "charge.refunded",
      data: { object: charge },
    });
    assert.equal(response.status, 500);
    assert.equal(db.rows[0].status, "revoked");
    assert.equal(db.rows[0].subscription_status, "refunded");
    assert.equal(db.rows[0].paid_until, "2099-06-01");
    assert.equal(db.events.some((event) => event.id === "stripe:evt_refund_cancel"), false);
  } finally {
    failing.restore();
  }

  const settled = installFetch((hit) => {
    assert.equal(hit.method, "DELETE");
    assert.equal(hit.url, "https://api.stripe.com/v1/subscriptions/sub_year");
    return jsonResponse({ error: { message: "This subscription is already canceled." } });
  });
  try {
    const response = await postWebhook(env, {
      id: "evt_refund_cancel",
      type: "charge.refunded",
      data: { object: charge },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].status, "revoked");
    assert.equal(db.events.some((event) => event.id === "stripe:evt_refund_cancel"), true);
    assert.equal((await worker.fetch(new Request(CANON + "/api/verify/" + subId), env)).status, 404);
  } finally {
    settled.restore();
  }

  const missing = installFetch((hit) => {
    if (hit.url.includes("/charges/ch_gone")) return jsonResponse({ id: "ch_gone", subscription: "sub_other" });
    assert.equal(hit.method, "DELETE");
    assert.equal(hit.url, "https://api.stripe.com/v1/subscriptions/sub_other");
    return jsonResponse({ error: { code: "resource_missing", message: "No such subscription: 'sub_other'" } });
  });
  try {
    const response = await postWebhook(env, {
      id: "evt_dispute_gone",
      type: "charge.dispute.created",
      data: { object: { id: "dp_gone", object: "dispute", charge: "ch_gone", reason: "fraudulent" } },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[1].status, "revoked");
    assert.equal(db.rows[1].subscription_status, "disputed");
    assert.equal(missing.calls.length, 2);
  } finally {
    missing.restore();
  }
});

await check("PayPal stays hidden unless sandbox or live settings are complete", async () => {
  const db = memoryDb([]);
  const blocked = installFetch(() => {
    throw new Error("paypal should not be called");
  });
  try {
    const off = await worker.fetch(new Request(CANON + "/verification/"), envFor(db));
    assert.doesNotMatch(await off.text(), /PayPal/);
    const posted = await postForm(envFor(db), "/api/verification/paypal/checkout", {
      shop_name: "PayPal Shop",
      shop_url: "https://paypal.example",
    });
    assert.equal(posted.status, 200);
    assert.match(await posted.text(), /PayPal is not available/);
    const webhook = await worker.fetch(new Request(CANON + "/api/paypal/webhook", { method: "POST", body: "{}" }), envFor(db));
    assert.equal(webhook.status, 404);
    const incomplete = paypalEnv(db);
    delete incomplete.PAYPAL_CLIENT_SECRET;
    const hidden = await worker.fetch(new Request(CANON + "/verification/"), incomplete);
    assert.doesNotMatch(await hidden.text(), /Pay with PayPal/);
    assert.equal(blocked.calls.length, 0);
  } finally {
    blocked.restore();
  }
});

await check("Swedish verification page matches the price and puts PayPal first", async () => {
  const db = memoryDb([]);
  const env = paypalEnv(db);
  const page = await worker.fetch(new Request("https://agenthandelstandard.se/verification/"), env);
  const html = await page.text();
  assert.match(html, /lang="sv"/);
  assert.match(html, /Betala med PayPal/);
  assert.match(html, /Betala med Stripe \(kort\) — 10 USD per domän och år plus moms/);
  assert.match(html, /Knappen under den betalar med Stripe \(kort\)/);
  assert.match(html, /Fem steg\./);
  assert.match(html, /plus moms/);
  assert.doesNotMatch(html, /ingen moms/);
  assert.match(html, /Det är inte en ISO-certifiering/);
  assert.match(html, /Varje insticksprogram kostar 10 USD per domän och år plus moms/);
  assert.doesNotMatch(html, /5 USD/);
  assert.match(html, /Bättre synlighet i AI-svar och sök/);
  assert.match(html, /id="synlighet"/);
  assert.doesNotMatch(html, /Better visibility in AI answers and search/);
  assert.doesNotMatch(html, /id="visibility"/);
  assert.match(html, /visas på den här skärmen direkt efter betalningen/);
  assert.match(html, /test_settlement/);
  assert.ok(html.indexOf("Betala med PayPal") < html.indexOf("Betala med Stripe (kort)"));
  const english = await worker.fetch(new Request(CANON + "/verification/"), env);
  const en = await english.text();
  assert.match(en, /Pay with Stripe \(card\) — 10 USD per domain per year plus VAT/);
  assert.match(en, /The button under it pays with Stripe \(card\)/);
  assert.doesNotMatch(en, /id="synlighet"/);
  assert.doesNotMatch(en, /Bättre synlighet i AI-svar och sök/);
  assert.ok(en.indexOf("Pay with PayPal") < en.indexOf("Pay with Stripe (card)"));
  assert.ok(en.indexOf("Pay with PayPal —") < en.indexOf("Pay with Stripe (card) —"));
});

const PAYPAL_FORM_ACTION = "form-action 'self' https://checkout.stripe.com https://www.sandbox.paypal.com https://www.paypal.com";

function formActionDirective(csp) {
  return String(csp || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("form-action "));
}

await check("CSP form-action allows PayPal checkout on both language hosts", async () => {
  const env = paypalEnv(memoryDb([]));
  for (const url of [CANON + "/verification/", "https://agenthandelstandard.se/verification/"]) {
    const response = await worker.fetch(new Request(url), env);
    assert.equal(formActionDirective(response.headers.get("content-security-policy")), PAYPAL_FORM_ACTION, url);
  }
  const headersFile = readFileSync(new URL("../zite_deployment/_headers", import.meta.url), "utf8");
  const staticCsp = headersFile.split("\n").find((row) => row.includes("Content-Security-Policy:"));
  assert.equal(formActionDirective(staticCsp), PAYPAL_FORM_ACTION, "zite_deployment/_headers");
});

await check("PayPal sandbox creates, returns, renews, cancels and refunds", async () => {
  const db = memoryDb([]);
  const env = paypalEnv(db, "sandbox");
  const paypal = paypalFetch("sandbox", db);
  try {
    const started = await postForm(env, "/api/verification/paypal/checkout", {
      shop_name: "PayPal Shop",
      shop_url: "https://www.Paypal.Example/shop",
      email: "buyer@example.com",
    });
    assert.equal(started.status, 303);
    assert.equal(started.headers.get("location"), "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-1");
    assert.equal(db.intents.length, 1);
    assert.equal(db.intents[0].shop_url, "https://www.paypal.example/shop");
    const returned = await worker.fetch(new Request(CANON + "/verify/paypal/return?subscription_id=I-SUBSCRIPTION1"), env);
    assert.equal(returned.status, 303);
    assert.equal(db.rows.length, 1);
    const row = db.rows[0];
    assert.equal(row.provider, "paypal");
    assert.equal(row.stripe_session_id, "paypal:I-SUBSCRIPTION1");
    assert.equal(row.provider_subscription_id, "I-SUBSCRIPTION1");
    assert.equal(row.paid_until, "2099-12-16");
    assert.equal(row.amount_paid, 1000);
    assert.equal(row.test, 1);
    assert.equal(row.status, "valid");
    assert.equal(row.spec_version, "1.5");
    assert.equal(returned.headers.get("location"), CANON + "/verify/" + row.id);
    const page = await worker.fetch(new Request(CANON + "/verify/" + row.id), env);
    const certificate = await page.text();
    assert.match(certificate, new RegExp(row.id));
    assert.match(certificate, /mark\/AH-/);

    const again = await worker.fetch(new Request(CANON + "/verify/paypal/return?subscription_id=I-SUBSCRIPTION1"), env);
    assert.equal(again.status, 303);
    assert.equal(db.rows.length, 1);

    let response = await postPaypalWebhook(env, {
      id: "WH-SALE-1",
      event_type: "PAYMENT.SALE.COMPLETED",
      resource: {
        id: "SALE1",
        billing_agreement_id: "I-SUBSCRIPTION1",
        amount: { total: "10.00", currency: "USD" },
      },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].paid_until, "2099-12-16");
    assert.equal(db.rows[0].provider_payment_id, "SALE1");

    response = await postPaypalWebhook(env, {
      id: "WH-SALE-2",
      event_type: "PAYMENT.SALE.COMPLETED",
      resource: {
        id: "SALE2",
        billing_agreement_id: "I-SUBSCRIPTION1",
        amount: { total: "10.00", currency: "USD" },
      },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].paid_until, "2100-12-16");
    assert.equal(db.rows[0].spec_version, "1.5");
    response = await postPaypalWebhook(env, {
      id: "WH-SALE-2",
      event_type: "PAYMENT.SALE.COMPLETED",
      resource: {
        id: "SALE2",
        billing_agreement_id: "I-SUBSCRIPTION1",
        amount: { total: "10.00", currency: "USD" },
      },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].paid_until, "2100-12-16");

    response = await postPaypalWebhook(env, {
      id: "WH-CANCEL",
      event_type: "BILLING.SUBSCRIPTION.CANCELLED",
      resource: { id: "I-SUBSCRIPTION1", status: "CANCELLED" },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].subscription_status, "canceled");
    assert.equal(db.rows[0].status, "valid");

    response = await postPaypalWebhook(env, {
      id: "WH-REFUND",
      event_type: "PAYMENT.SALE.REFUNDED",
      resource: { id: "SALE2", billing_agreement_id: "I-SUBSCRIPTION1" },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].status, "revoked");
    const hidden = await worker.fetch(new Request(CANON + "/api/verify/" + row.id), env);
    assert.equal(hidden.status, 404);
  } finally {
    paypal.restore();
  }
});

await check("PayPal live uses the live host and a bad signature is refused", async () => {
  const db = memoryDb([]);
  const env = paypalEnv(db, "live");
  const paypal = paypalFetch("live", db);
  try {
    const started = await postForm(env, "/api/verification/paypal/checkout", {
      shop_name: "Live Shop",
      shop_url: "https://live.example",
      email: "live@example.com",
    });
    assert.equal(started.status, 303);
    assert.match(started.headers.get("location"), /^https:\/\/www\.paypal\.com\//);
    assert.match(paypal.calls[0].url, /^https:\/\/api-m\.paypal\.com\//);
  } finally {
    paypal.restore();
  }
  const refusedDb = memoryDb([cert({
    id: subId,
    stripe_subscription_id: "I-SUBSCRIPTION1",
    provider_subscription_id: "I-SUBSCRIPTION1",
    provider: "paypal",
    subscription_status: "active",
    paid_until: "2099-12-16",
    status: "valid",
  })]);
  const refused = installFetch((hit) => {
    if (hit.url.includes("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/notifications/verify-webhook-signature")) return jsonResponse({ verification_status: "FAILURE" });
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const response = await worker.fetch(new Request(CANON + "/api/paypal/webhook?env=sandbox", {
      method: "POST",
      headers: PAYPAL_HEADERS,
      body: JSON.stringify({ id: "WH-BAD", event_type: "BILLING.SUBSCRIPTION.SUSPENDED", resource: { id: "I-SUBSCRIPTION1" } }),
    }), paypalEnv(refusedDb, "sandbox"));
    assert.equal(response.status, 400);
    assert.equal(refusedDb.rows[0].status, "valid");
    assert.equal(refusedDb.rows[0].subscription_status, "active");
  } finally {
    refused.restore();
  }
});

await check("PayPal suspend and failed payment do not extend the mark", async () => {
  const db = memoryDb([cert({
    id: subId,
    stripe_subscription_id: "I-SUBSCRIPTION1",
    provider_subscription_id: "I-SUBSCRIPTION1",
    provider: "paypal",
    subscription_status: "active",
    paid_until: "2099-12-16",
    amount_paid: 1000,
    currency: "usd",
    status: "valid",
  })]);
  const env = paypalEnv(db);
  const paypal = paypalFetch("sandbox", db);
  try {
    let response = await postPaypalWebhook(env, {
      id: "WH-FAIL",
      event_type: "BILLING.SUBSCRIPTION.PAYMENT.FAILED",
      resource: { id: "I-SUBSCRIPTION1" },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].subscription_status, "past_due");
    assert.equal(db.rows[0].paid_until, "2099-12-16");
    assert.equal(db.rows[0].status, "valid");
    response = await postPaypalWebhook(env, {
      id: "WH-SUSPEND",
      event_type: "BILLING.SUBSCRIPTION.SUSPENDED",
      resource: { id: "I-SUBSCRIPTION1" },
    });
    assert.equal(response.status, 200);
    assert.equal(db.rows[0].subscription_status, "suspended");
    assert.equal(db.rows[0].paid_until, "2099-12-16");
  } finally {
    paypal.restore();
  }
});

await check("an optional email is sent when an email API is configured", async () => {
  const db = memoryDb([]);
  const env = envFor(db);
  env.EMAIL_API_URL = "https://email.example/send";
  env.EMAIL_API_KEY = "email-key-test";
  const periodEnd = Date.parse("2099-06-01T12:00:00Z") / 1000;
  const session = {
    id: "cs_mail",
    mode: "subscription",
    status: "complete",
    payment_status: "paid",
    amount_total: 1000,
    currency: "usd",
    livemode: true,
    customer_details: { email: "buyer@example.com" },
    subscription: "sub_mail",
    metadata: { shop_name: "Mail Shop", shop_url: "https://mail.example" },
  };
  const stripe = installFetch((hit) => {
    if (hit.url.includes("email.example")) {
      assert.equal(hit.body && JSON.parse(hit.body).to, "buyer@example.com");
      return new Response("queued", { status: 202 });
    }
    if (hit.url.includes("/subscriptions/sub_mail")) {
      return jsonResponse({
        id: "sub_mail",
        status: "active",
        customer: "cus_mail",
        items: { data: [{ current_period_end: periodEnd }] },
      });
    }
    if (hit.url.includes("/checkout/sessions/")) return jsonResponse(session);
    throw new Error("unexpected url " + hit.url);
  });
  try {
    const done = await worker.fetch(new Request(CANON + "/verify/complete?session_id=cs_mail"), env);
    assert.equal(done.status, 303);
    assert.equal(db.rows.length, 1);
    assert.ok(stripe.calls.some((hit) => hit.url === "https://email.example/send"));
  } finally {
    stripe.restore();
  }
});

await check("?env=sandbox selects sandbox credentials and live stays off", async () => {
  const db = memoryDb([]);
  const env = {
    ...envFor(db),
    PAYPAL_MODE: "off",
    PAYPAL_CLIENT_ID: "live-client-id",
    PAYPAL_CLIENT_SECRET: "live-secret-placeholder",
    PAYPAL_PLAN_ID: "P-LIVEPLAN",
    PAYPAL_WEBHOOK_ID: "LIVEHOOK",
    PAYPAL_SANDBOX_CLIENT_ID: "sandbox-client-id",
    PAYPAL_SANDBOX_CLIENT_SECRET: "sandbox-secret-placeholder",
    PAYPAL_SANDBOX_PLAN_ID: "P-SANDPLAN",
    PAYPAL_SANDBOX_WEBHOOK_ID: "SANDHOOK",
  };
  const page = await worker.fetch(new Request(CANON + "/verification/"), env);
  assert.doesNotMatch(await page.text(), /Pay with PayPal/);
  const blocked = await worker.fetch(new Request(CANON + "/api/paypal/webhook", {
    method: "POST",
    headers: PAYPAL_HEADERS,
    body: JSON.stringify({ id: "WH-LIVE", event_type: "PAYMENT.CAPTURE.COMPLETED", resource: {} }),
  }), env);
  assert.equal(blocked.status, 404);
  const paypal = installFetch((hit) => {
    assert.match(hit.url, /^https:\/\/api-m\.sandbox\.paypal\.com\//);
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/notifications/verify-webhook-signature")) {
      assert.equal(JSON.parse(hit.body).webhook_id, "SANDHOOK");
      return jsonResponse({ verification_status: "SUCCESS" });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const response = await worker.fetch(new Request(CANON + "/api/paypal/webhook?env=sandbox", {
      method: "POST",
      headers: PAYPAL_HEADERS,
      body: JSON.stringify({ id: "WH-SAND", event_type: "CHECKOUT.ORDER.APPROVED", resource: {} }),
    }), env);
    assert.equal(response.status, 200);
    assert.equal(db.rows.length, 0);
  } finally {
    paypal.restore();
  }
  env.PAYPAL_MODE = "sandbox";
  const create = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/billing/subscriptions")) {
      assert.equal(JSON.parse(hit.body).plan_id, "P-SANDPLAN");
      return jsonResponse({
        id: "I-SUBSCRIPTION1",
        links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-1" }],
      });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const started = await postForm(env, "/api/verification/paypal/checkout", {
      shop_name: "Sandbox Shop",
      shop_url: "https://sandbox.example",
      email: "sand@example.com",
    });
    assert.equal(started.status, 303);
  } finally {
    create.restore();
  }
});

const YEARLY_PLAN = {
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
};

await check("admin ensure-plan stores a sandbox plan id and checkout reads it", async () => {
  const db = memoryDb([]);
  const secret = "sandbox-secret-placeholder";
  const env = {
    ...envFor(db),
    ADMIN_TOKEN: "admin-token-placeholder",
    PAYPAL_MODE: "off",
    PAYPAL_SANDBOX_CLIENT_ID: "sandbox-client-id",
    PAYPAL_SANDBOX_CLIENT_SECRET: secret,
    PAYPAL_SANDBOX_WEBHOOK_ID: "SANDHOOK",
    PAYPAL_CLIENT_ID: "live-client-id",
    PAYPAL_CLIENT_SECRET: "live-secret-placeholder",
  };
  const denied = await worker.fetch(new Request(CANON + "/api/admin/paypal/ensure-plan?env=sandbox", { method: "POST" }), env);
  assert.equal(denied.status, 401);
  const wrong = await worker.fetch(new Request(CANON + "/api/admin/paypal/ensure-plan?env=sandbox", {
    method: "POST",
    headers: { authorization: "Bearer wrong-token-value" },
  }), env);
  assert.equal(wrong.status, 401);
  const badEnv = await worker.fetch(new Request(CANON + "/api/admin/paypal/ensure-plan?env=nope", {
    method: "POST",
    headers: { authorization: "Bearer admin-token-placeholder" },
  }), env);
  assert.equal(badEnv.status, 400);
  assert.equal(env.PAYPAL_MODE, "off");

  let createdPlans = 0;
  const paypal = installFetch((hit) => {
    assert.ok(!String(hit.body || "").includes(secret));
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/catalogs/products/SACP-VERIFICATION-MARK")) {
      return new Response("{}", { status: hit.body ? 201 : 404, headers: { "content-type": "application/json" } });
    }
    if (hit.url.endsWith("/v1/catalogs/products") && hit.body) {
      return jsonResponse({ id: "SACP-VERIFICATION-MARK", name: "SACP Verification Mark" });
    }
    if (hit.url.includes("/v1/billing/plans?product_id=")) return jsonResponse({ plans: [] });
    if (hit.url.endsWith("/v1/billing/plans") && hit.body) {
      createdPlans += 1;
      const body = JSON.parse(hit.body);
      assert.equal(body.billing_cycles[0].pricing_scheme.fixed_price.value, PRICE_VALUE);
      assert.equal(body.billing_cycles[0].pricing_scheme.fixed_price.currency_code, PRICE_CURRENCY);
      assert.equal(body.billing_cycles[0].frequency.interval_unit, PAYPAL_INTERVAL_UNIT);
      assert.equal(body.description, PRICE_EN);
      assert.equal(body.taxes, undefined);
      // PayPal's create response omits billing_cycles. The worker must read the plan back.
      return jsonResponse({ id: "P-SANDBOXPLAN1", status: "ACTIVE", name: body.name });
    }
    if (hit.url.endsWith("/v1/billing/plans/P-SANDBOXPLAN1")) {
      assert.equal(db.plans.length, 0);
      return jsonResponse({ id: "P-SANDBOXPLAN1", ...YEARLY_PLAN });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const response = await worker.fetch(new Request(CANON + "/api/admin/paypal/ensure-plan?env=sandbox", {
      method: "POST",
      headers: { authorization: "Bearer admin-token-placeholder" },
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.plan_id, "P-SANDBOXPLAN1");
    assert.equal(body.created, true);
    assert.equal(body.stored, "d1");
    assert.equal(body.env, "sandbox");
    assert.equal(JSON.stringify(body).includes(secret), false);
    assert.equal(db.plans[0].plan_id, "P-SANDBOXPLAN1");
    assert.equal(createdPlans, 1);
    assert.ok(paypal.calls.some((hit) => hit.url.endsWith("/v1/billing/plans/P-SANDBOXPLAN1") && !hit.body));
    assert.equal(env.PAYPAL_MODE, "off");
  } finally {
    paypal.restore();
  }

  const again = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/catalogs/products/SACP-VERIFICATION-MARK")) {
      return jsonResponse({ id: "SACP-VERIFICATION-MARK" });
    }
    if (hit.url.includes("/v1/billing/plans?product_id=")) {
      return jsonResponse({ plans: [{ id: "P-SANDBOXPLAN1", status: "ACTIVE" }] });
    }
    if (hit.url.endsWith("/v1/billing/plans/P-SANDBOXPLAN1")) {
      return jsonResponse({ id: "P-SANDBOXPLAN1", ...YEARLY_PLAN });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const response = await worker.fetch(new Request(CANON + "/api/admin/paypal/ensure-plan?env=sandbox", {
      method: "POST",
      headers: { authorization: "Bearer admin-token-placeholder" },
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.plan_id, "P-SANDBOXPLAN1");
    assert.equal(body.created, false);
  } finally {
    again.restore();
  }

  const hidden = await worker.fetch(new Request(CANON + "/verification/"), env);
  assert.doesNotMatch(await hidden.text(), /Pay with PayPal/);
  env.PAYPAL_MODE = "sandbox";
  const shown = await worker.fetch(new Request(CANON + "/verification/"), env);
  assert.match(await shown.text(), /Pay with PayPal/);
  const create = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/billing/subscriptions")) {
      assert.equal(JSON.parse(hit.body).plan_id, "P-SANDBOXPLAN1");
      return jsonResponse({
        id: "I-SUBSCRIPTION1",
        links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-1" }],
      });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const started = await postForm(env, "/api/verification/paypal/checkout", {
      shop_name: "Sandbox Shop",
      shop_url: "https://sandbox.example",
      email: "sand@example.com",
    });
    assert.equal(started.status, 303);
  } finally {
    create.restore();
  }
});

await check("admin ensure-plan rejects a created plan that is not 10 USD yearly", async () => {
  const db = memoryDb([]);
  const env = {
    ...envFor(db),
    ADMIN_TOKEN: "admin-token-placeholder",
    PAYPAL_MODE: "off",
    PAYPAL_SANDBOX_CLIENT_ID: "sandbox-client-id",
    PAYPAL_SANDBOX_CLIENT_SECRET: "sandbox-secret-placeholder",
  };
  const paypal = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/catalogs/products/SACP-VERIFICATION-MARK")) {
      return jsonResponse({ id: "SACP-VERIFICATION-MARK" });
    }
    if (hit.url.includes("/v1/billing/plans?product_id=")) return jsonResponse({ plans: [] });
    if (hit.url.endsWith("/v1/billing/plans") && hit.body) {
      return jsonResponse({ id: "P-NOTYEARLY", status: "ACTIVE" });
    }
    if (hit.url.endsWith("/v1/billing/plans/P-NOTYEARLY")) {
      return jsonResponse({
        id: "P-NOTYEARLY",
        status: "ACTIVE",
        billing_cycles: [
          {
            frequency: { interval_unit: "MONTH", interval_count: 1 },
            pricing_scheme: { fixed_price: { value: "10.00", currency_code: "USD" } },
          },
        ],
      });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const response = await worker.fetch(new Request(CANON + "/api/admin/paypal/ensure-plan?env=sandbox", {
      method: "POST",
      headers: { authorization: "Bearer admin-token-placeholder" },
    }), env);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, "paypal_plan_failed");
    assert.equal(db.plans.length, 0);
  } finally {
    paypal.restore();
  }
});

await check("checkout rejects a JSON body with 4xx", async () => {
  const env = envFor(memoryDb([]));
  for (const path of ["/api/verification/checkout", "/api/verification/paypal/checkout", "/api/plugins/checkout"]) {
    const response = await worker.fetch(new Request(CANON + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shop_name: "Json Shop", shop_url: "https://json.example", product: "wordpress" }),
    }), env);
    assert.ok(response.status === 400 || response.status === 415, path + " status " + response.status);
    assert.notEqual(response.status, 500, path);
    const type = response.headers.get("content-type") || "";
    assert.match(type, /json/);
    const body = await response.json();
    assert.match(String(body.detail || body.error || body.title || ""), /form/i);
  }
});

console.log("\n" + passed + " subscription checks passed");
