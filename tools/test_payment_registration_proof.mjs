#!/usr/bin/env node
/**
 * Prove that a completed payment writes a registration, and that the signed
 * round trip then fills certificate_id, payment_provider, agent_id and kid.
 *
 * Stripe is test mode (livemode: false). PayPal is sandbox. Both go through
 * the Worker checkout, webhook and return handlers into a real SQLite database
 * loaded from the D1 schema. No card is charged and no PayPal account is called.
 *
 * Run: node tools/test_payment_registration_proof.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../worker.js";

const CANON = "https://standardagentcommerceprotocol.org";
const SECRET = "whsec_proof_placeholder";
const ARTICLE = "SACP-TEST-USD-1";
const SCHEMA = [
  "certificates.sql",
  "plugin-orders.sql",
  "2026-12-16-paypal-plans.sql",
  "2026-12-17-paid-registration-roundtrip.sql",
];

function openDb() {
  const db = new DatabaseSync(":memory:");
  for (const name of SCHEMA) {
    db.exec(readFileSync(new URL("../d1/" + name, import.meta.url), "utf8"));
  }
  return db;
}

function d1(sqlite) {
  return {
    prepare(sql) {
      const bound = (...args) => ({
        async first() {
          const row = sqlite.prepare(sql).get(...args);
          return row === undefined ? null : row;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...args) };
        },
        async run() {
          const info = sqlite.prepare(sql).run(...args);
          return { success: true, meta: { changes: info.changes, last_row_id: info.lastInsertRowid } };
        },
      });
      const statement = bound();
      statement.bind = bound;
      return statement;
    },
  };
}

function installFetch(fn) {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const hit = {
      url: String(url),
      method: (init && init.method) || "GET",
      body: init && init.body,
      headers: new Headers(init && init.headers),
    };
    calls.push(hit);
    return fn(hit);
  };
  return { calls, restore() { globalThis.fetch = previous; } };
}

async function signStripe(payload) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + "." + payload));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return "t=" + timestamp + ",v1=" + hex;
}

async function agentKey(kid) {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  jwk.kid = kid;
  jwk.use = "sig";
  jwk.alg = "EdDSA";
  return jwk;
}

function publicJwk(jwk) {
  return { kty: "OKP", crv: "Ed25519", x: jwk.x, kid: jwk.kid, use: "sig", alg: "EdDSA" };
}

function shopFetch(state) {
  return (hit) => {
    const url = new URL(hit.url);
    const json = (body, status = 200) => Response.json(body, { status });
    state.paths.push(url.pathname);
    if (hit.url === "https://email.example.test/send") return new Response("queued", { status: 202 });
    if (url.pathname === "/jwks.json") return json({ keys: [state.customerPublic] });
    if (url.pathname.endsWith("/.well-known/sacp.json")) {
      return json({
        protocol: "sacp",
        version: "1.4.0-draft",
        endpoints: {
          catalog_product: "/sacp/v1/catalog/product/{id}",
          checkout_prepare: "/sacp/v1/checkout/prepare",
          checkout_confirm: "/sacp/v1/checkout/{checkout_id}/confirm",
          checkout_capture: "/sacp/v1/checkout/{checkout_id}/capture",
          returns_create: "/sacp/v1/returns",
        },
      });
    }
    if (url.pathname === "/sacp/v1/catalog/product/" + ARTICLE) {
      return json({ id: ARTICLE, name: "SACP verification test item", price: { amount: "1.00", currency: "USD" } });
    }
    if (url.pathname === "/sacp/v1/checkout/prepare") {
      const sent = JSON.parse(hit.body || "{}");
      assert.equal(sent.settlement, "test");
      return json({ checkout_id: "co_proof", status: "ready_to_confirm", total: { amount: "1.00", currency: "USD" } }, 201);
    }
    if (url.pathname === "/sacp/v1/checkout/co_proof/confirm") {
      return json({
        checkout_id: "co_proof",
        status: "confirmed",
        order_id: "ord_proof",
        order: { order_id: "ord_proof", status: "authorized" },
        payment: { provider: "test", status: "authorized" },
        total: { amount: "1.00", currency: "USD" },
      });
    }
    if (url.pathname === "/sacp/v1/checkout/co_proof/capture") {
      return json({
        checkout_id: "co_proof",
        status: "confirmed",
        order_id: "ord_proof",
        order: { order_id: "ord_proof", status: "paid" },
        payment: { provider: "test", status: "captured" },
        total: { amount: "1.00", currency: "USD" },
      });
    }
    if (url.pathname === "/sacp/v1/returns") {
      return json({
        return_id: "ret_proof",
        refund_id: "re_proof",
        status: "refunded",
        order_id: "ord_proof",
        amount: { amount: "1.00", currency: "USD" },
      });
    }
    return json({ title: "Not found", status: 404, detail: url.pathname }, 404);
  };
}

function dump(sqlite, provider) {
  const registrations = sqlite.prepare("SELECT id, certificate_id, status, payment_provider, payment_ref, agent_id, kid, shop_url FROM registrations").all();
  const certificates = sqlite.prepare("SELECT id, provider, test, shop_url, stripe_session_id, spec_version, status FROM certificates").all();
  const registered_agents = sqlite.prepare("SELECT agent_id, kid, jwks_url, shop_url, registration_id, status FROM registered_agents WHERE registration_id IS NOT NULL").all();
  const proof = { event: "payment_registration_proof", provider, registrations, certificates, registered_agents };
  console.log(JSON.stringify(proof, null, 2));
  return proof;
}

function assertPopulated(proof, provider, agentId, kid) {
  assert.equal(proof.registrations.length, 1);
  const row = proof.registrations[0];
  assert.equal(row.status, "registered");
  assert.ok(row.certificate_id);
  assert.equal(row.payment_provider, provider);
  assert.equal(row.agent_id, agentId);
  assert.equal(row.kid, kid);
  assert.equal(proof.certificates.length, 1);
  assert.equal(proof.certificates[0].id, row.certificate_id);
  assert.equal(proof.certificates[0].provider, provider);
  assert.equal(proof.certificates[0].test, 1);
  assert.equal(proof.registered_agents.length, 1);
  assert.equal(proof.registered_agents[0].agent_id, agentId);
  assert.equal(proof.registered_agents[0].kid, kid);
  assert.equal(proof.registered_agents[0].registration_id, row.id);
  assert.equal(proof.registered_agents[0].status, "active");
}

async function finishRegistration(env, paid, customer, agentId, shop) {
  const state = { customerPublic: publicJwk(customer), paths: [] };
  const shopMock = installFetch(shopFetch(state));
  try {
    const details = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/details", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        token: paid.token,
        shop_url: shop,
        discovery_url: shop + "/.well-known/sacp.json",
        test_article_id: ARTICLE,
        agent_id: agentId,
        jwks_url: "https://keys." + new URL(shop).hostname + "/jwks.json",
        kid: customer.kid,
      }),
    }), env);
    assert.equal(details.status, 200, await details.text());
    const run = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/run-test", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: paid.token }),
    }), env);
    const body = await run.json();
    assert.equal(body.status, "registered", body.error || body.error_message);
    const steps = body.steps.map((step) => step.step);
    assert.deepEqual(steps, ["discover", "catalog_lookup", "test_buy", "capture", "refund", "register"]);
    for (const path of ["/sacp/v1/checkout/prepare", "/sacp/v1/checkout/co_proof/confirm", "/sacp/v1/checkout/co_proof/capture", "/sacp/v1/returns"]) {
      assert.ok(state.paths.includes(path), path);
    }
  } finally {
    shopMock.restore();
  }
}

async function proveStripe() {
  const sqlite = openDb();
  const customer = await agentKey("stripe-proof-kid");
  const shop = "https://stripe-proof.example.test";
  const env = {
    CERTIFICATES: d1(sqlite),
    STRIPE_SECRET_KEY: "sk_test_proof",
    STRIPE_WEBHOOK_SECRET: SECRET,
    SACP_TEST_AGENT_PRIVATE_JWK: JSON.stringify(await agentKey("verifier-stripe")),
    EMAIL_API_URL: "https://email.example.test/send",
    EMAIL_API_KEY: "proof-email-key",
    ASSETS: { fetch: async () => new Response("page", { status: 200 }) },
  };
  let mailed = "";
  const session = {
    id: "cs_test_proofstripe",
    object: "checkout.session",
    livemode: false,
    mode: "subscription",
    status: "complete",
    payment_status: "paid",
    amount_total: 1000,
    currency: "usd",
    customer_email: "buyer@example.test",
    subscription: "sub_test_proof",
    metadata: { shop_name: "Stripe Proof Shop", shop_url: shop, kind: "verification", email: "buyer@example.test" },
  };
  const stripe = installFetch((hit) => {
    if (hit.url === "https://api.stripe.com/v1/checkout/sessions" && hit.method === "POST") {
      return Response.json({ id: session.id, url: "https://checkout.stripe.com/c/pay/" + session.id });
    }
    if (hit.url.startsWith("https://api.stripe.com/v1/checkout/sessions/" + session.id)) return Response.json(session);
    if (hit.url.includes("/subscriptions/sub_test_proof")) {
      return Response.json({
        id: "sub_test_proof",
        status: "active",
        customer: "cus_test_proof",
        current_period_end: Math.floor(Date.parse("2099-06-01T00:00:00Z") / 1000),
        latest_invoice: { amount_paid: 1000, currency: "usd" },
      });
    }
    if (hit.url === "https://email.example.test/send") {
      mailed = JSON.parse(hit.body).text;
      return new Response("queued", { status: 202 });
    }
    throw new Error("unexpected stripe url " + hit.url);
  });
  let paid;
  try {
    const started = await worker.fetch(new Request(CANON + "/api/verification/checkout", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ shop_name: "Stripe Proof Shop", shop_url: shop, email: "buyer@example.test" }),
    }), env);
    assert.equal(started.status, 303);
    assert.match(started.headers.get("location"), /checkout\.stripe\.com/);
    const event = { id: "evt_proof_stripe", type: "checkout.session.completed", data: { object: session } };
    const payload = JSON.stringify(event);
    const webhook = await worker.fetch(new Request(CANON + "/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": await signStripe(payload), "content-type": "application/json" },
      body: payload,
    }), env);
    assert.equal(webhook.status, 200);
    const complete = await worker.fetch(new Request(CANON + "/verify/complete?session_id=" + session.id), env);
    assert.equal(complete.status, 303);
    const location = new URL(complete.headers.get("location"));
    paid = { id: location.pathname.split("/").pop(), token: location.searchParams.get("token") };
    assert.match(paid.id, /^RG-[0-9a-f]{16}$/);
    assert.match(mailed, new RegExp("/verification/status/" + paid.id + "\\?token="));
  } finally {
    stripe.restore();
  }
  await finishRegistration(env, paid, customer, "agent:proof-stripe", shop);
  const proof = dump(sqlite, "stripe");
  assertPopulated(proof, "stripe", "agent:proof-stripe", "stripe-proof-kid");
  assert.equal(proof.registrations[0].payment_ref, session.id);
}

async function provePaypal() {
  const sqlite = openDb();
  const customer = await agentKey("paypal-proof-kid");
  const shop = "https://paypal-proof.example.test";
  const planId = "P-SANDBOXPROOF";
  const subId = "I-PROOFSANDBOX1";
  const env = {
    CERTIFICATES: d1(sqlite),
    STRIPE_SECRET_KEY: "sk_test_proof",
    STRIPE_WEBHOOK_SECRET: SECRET,
    PAYPAL_MODE: "sandbox",
    PAYPAL_CLIENT_ID: "sandbox-client-id",
    PAYPAL_CLIENT_SECRET: "sandbox-client-secret",
    PAYPAL_PLAN_ID: planId,
    PAYPAL_WEBHOOK_ID: "WH-SANDBOXPROOF",
    SACP_TEST_AGENT_PRIVATE_JWK: JSON.stringify(await agentKey("verifier-paypal")),
    EMAIL_API_URL: "https://email.example.test/send",
    EMAIL_API_KEY: "proof-email-key",
    ASSETS: { fetch: async () => new Response("page", { status: 200 }) },
  };
  const state = { customId: "", mailed: "" };
  const subscription = () => ({
    id: subId,
    status: "ACTIVE",
    plan_id: planId,
    custom_id: state.customId,
    subscriber: { email_address: "buyer@example.test" },
    billing_info: {
      next_billing_time: "2099-06-01T00:00:00Z",
      last_payment: { amount: { value: "10.00", currency_code: "USD" } },
    },
  });
  const paypal = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return Response.json({ access_token: "sandbox-token" });
    if (hit.url.endsWith("/v1/billing/subscriptions") && hit.method === "POST") {
      state.customId = JSON.parse(hit.body).custom_id;
      return Response.json({
        id: subId,
        status: "APPROVAL_PENDING",
        links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-PROOF" }],
      });
    }
    if (hit.url.includes("/v1/billing/subscriptions/" + subId)) return Response.json(subscription());
    if (hit.url.endsWith("/v1/notifications/verify-webhook-signature")) return Response.json({ verification_status: "SUCCESS" });
    if (hit.url === "https://email.example.test/send") {
      state.mailed = JSON.parse(hit.body).text;
      return new Response("queued", { status: 202 });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  let paid;
  try {
    const started = await worker.fetch(new Request(CANON + "/api/verification/paypal/checkout", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ shop_name: "PayPal Proof Shop", shop_url: shop, email: "buyer@example.test" }),
    }), env);
    assert.equal(started.status, 303, await started.text());
    assert.match(started.headers.get("location"), /www\.sandbox\.paypal\.com/);
    assert.match(state.customId, /^VI-[0-9a-f]{16}$/);
    const event = { id: "WH-PROOF-1", event_type: "BILLING.SUBSCRIPTION.ACTIVATED", resource: subscription() };
    const webhook = await worker.fetch(new Request(CANON + "/api/paypal/webhook?env=sandbox", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "paypal-transmission-id": "proof-transmission",
        "paypal-transmission-time": "2026-12-17T00:00:00Z",
        "paypal-transmission-sig": "proof-sig",
        "paypal-cert-url": "https://api.sandbox.paypal.com/cert",
        "paypal-auth-algo": "SHA256withRSA",
      },
      body: JSON.stringify(event),
    }), env);
    assert.equal(webhook.status, 200, await webhook.text());
    const returned = await worker.fetch(new Request(CANON + "/verify/paypal/return?env=sandbox&subscription_id=" + subId), env);
    assert.equal(returned.status, 303);
    const location = new URL(returned.headers.get("location"));
    paid = { id: location.pathname.split("/").pop(), token: location.searchParams.get("token") };
    assert.match(paid.id, /^RG-[0-9a-f]{16}$/);
    assert.match(state.mailed, new RegExp("/verification/status/" + paid.id + "\\?token="));
  } finally {
    paypal.restore();
  }
  await finishRegistration(env, paid, customer, "agent:proof-paypal", shop);
  const proof = dump(sqlite, "paypal");
  assertPopulated(proof, "paypal", "agent:proof-paypal", "paypal-proof-kid");
  assert.equal(proof.registrations[0].payment_ref, "paypal:" + subId);
  const looked = await worker.fetch(new Request(CANON + "/api/verification/registrations/lookup", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ registration_id: proof.registrations[0].id, payment_ref: subId }),
  }), env);
  const found = await looked.json();
  assert.equal(looked.status, 200);
  assert.match(found.url, /token=/);
}

await proveStripe();
await provePaypal();
console.log("payment registration proof passed");
