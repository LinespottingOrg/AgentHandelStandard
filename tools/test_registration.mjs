/**
 * Paid registration, the 1.00 USD round trip, and the public agent registry.
 * Run: node tools/test_registration.mjs
 *
 * No live shop and no payment provider is contacted. The Stripe key is a placeholder.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import worker from "../worker.js";
import {
  isOneUsdPrice,
  productIsOneUsd,
  publicHttpsUrl,
  publicJwk,
  signSacpRequest,
} from "../sacp_registration.mjs";

const MARK_PNG = readFileSync(new URL("../zite_deployment/assets/mark/sacp-verification-mark-256.png", import.meta.url));
const SQL = readFileSync(new URL("../d1/2026-12-17-paid-registration-roundtrip.sql", import.meta.url), "utf8");
const CANON = "https://standardagentcommerceprotocol.org";
const SHOP = "https://shop.example.test";
const JWKS = "https://keys.example.test/jwks.json";

function assetsFetch(request) {
  const url = String((request && request.url) || "");
  if (url.includes("/assets/mark/") && url.includes(".png")) {
    return new Response(MARK_PNG, { status: 200, headers: { "content-type": "image/png" } });
  }
  return new Response("page", { status: 200 });
}

function memoryDb() {
  const certificates = [];
  const registrations = [];
  const agents = [];
  return {
    certificates,
    registrations,
    agents,
    prepare(sql) {
      const text = sql.replace(/\s+/g, " ").trim();
      const statement = (...args) => ({
            async first() {
              if (text.includes("WHERE stripe_session_id = ?")) {
                const row = certificates.find((item) => item.stripe_session_id === args[0]);
                return row ? { id: row.id } : null;
              }
              if (text.includes("FROM certificates") && text.includes("WHERE id = ?")) {
                const row = certificates.find((item) => item.id === args[0]);
                return row ? { ...row } : null;
              }
              if (text.includes("SELECT id, access_token FROM registrations")) {
                const row = registrations.find((item) => item.certificate_id === args[0]);
                return row ? { id: row.id, access_token: row.access_token } : null;
              }
              if (text.startsWith("SELECT id FROM registrations")) {
                const row = registrations.find((item) => item.certificate_id === args[0]);
                return row ? { id: row.id } : null;
              }
              if (text.includes("FROM registrations") && text.includes("WHERE id = ?")) {
                return registrations.find((item) => item.id === args[0]) || null;
              }
              if (text.includes("FROM registrations") && text.includes("certificate_id = ?")) {
                return registrations.find((item) => item.certificate_id === args[0]) || null;
              }
              if (text.includes("FROM registrations") && text.includes("payment_ref = ?")) {
                return registrations.find((item) => item.payment_ref === args[0]) || null;
              }
              throw new Error("unexpected SQL first: " + text);
            },
            async all() {
              if (text.includes("FROM registered_agents")) {
                return { results: agents.filter((item) => item.status === "active").map((item) => ({ ...item })) };
              }
              throw new Error("unexpected SQL all: " + text);
            },
            async run() {
              if (text.startsWith("INSERT INTO certificates")) {
                certificates.push({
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
                  provider: args[12],
                  provider_subscription_id: args[13],
                  provider_payment_id: args[14],
                  test: args[15],
                  vat_amount: args[16],
                  spec_version: args[17],
                });
                return { success: true };
              }
              if (text.startsWith("INSERT INTO registrations")) {
                if (registrations.some((item) => item.certificate_id === args[1])) {
                  throw new Error("UNIQUE constraint failed: registrations.certificate_id");
                }
                registrations.push({
                  id: args[0],
                  certificate_id: args[1],
                  status: "paid",
                  shop_url: args[2],
                  discovery_url: null,
                  test_article_id: "SACP-TEST-USD-1",
                  agent_id: null,
                  jwks_url: null,
                  kid: null,
                  jwk_json: null,
                  customer_email: args[3],
                  payment_provider: args[4],
                  payment_ref: args[5],
                  failing_step: null,
                  error_message: null,
                  steps_json: "[]",
                  access_token: args[6],
                  created_at: args[7],
                  updated_at: args[8],
                  registered_at: null,
                });
                return { success: true };
              }
              if (text.startsWith("UPDATE registrations")) {
                const row = registrations.find((item) => item.id === args[14]);
                if (!row) throw new Error("missing registration " + args[14]);
                row.status = args[0];
                row.shop_url = args[1];
                row.discovery_url = args[2];
                row.test_article_id = args[3];
                row.agent_id = args[4];
                row.jwks_url = args[5];
                row.kid = args[6];
                row.jwk_json = args[7];
                row.customer_email = args[8];
                row.failing_step = args[9];
                row.error_message = args[10];
                row.steps_json = args[11];
                row.updated_at = args[12];
                row.registered_at = args[13];
                return { success: true, meta: { changes: 1 } };
              }
              if (text.startsWith("INSERT INTO registered_agents")) {
                const existing = agents.find((item) => item.agent_id === args[1] && item.kid === args[3]);
                if (existing) {
                  existing.jwks_url = args[2];
                  existing.jwk_json = args[4];
                  existing.shop_url = args[5];
                  existing.registration_id = args[6];
                  existing.status = "active";
                  existing.updated_at = args[8];
                } else {
                  agents.push({
                    id: args[0],
                    agent_id: args[1],
                    jwks_url: args[2],
                    kid: args[3],
                    jwk_json: args[4],
                    shop_url: args[5],
                    registration_id: args[6],
                    status: "active",
                    created_at: args[7],
                    updated_at: args[8],
                  });
                }
                return { success: true };
              }
              if (text.startsWith("UPDATE certificates SET status = 'valid'")) {
                const row = certificates.find((item) => item.id === args[0]);
                if (row && row.status !== "revoked") row.status = "valid";
                return { success: true };
              }
              throw new Error("unexpected SQL run: " + text);
            },
      });
      const bound = statement();
      bound.bind = statement;
      return bound;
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
      redirect: init && init.redirect,
    };
    calls.push(hit);
    return fn(hit);
  };
  return { calls, restore() { globalThis.fetch = previous; } };
}

async function testAgentKey() {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  jwk.kid = "test-agent-kid";
  jwk.use = "sig";
  jwk.alg = "EdDSA";
  return jwk;
}

async function customerKey() {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  jwk.kid = "customer-kid";
  jwk.use = "sig";
  jwk.alg = "EdDSA";
  return jwk;
}

function envFor(db, secret) {
  return {
    CERTIFICATES: db,
    STRIPE_SECRET_KEY: "sk_test_placeholder",
    STRIPE_WEBHOOK_SECRET: "whsec_test_placeholder",
    SACP_TEST_AGENT_PRIVATE_JWK: JSON.stringify(secret),
    ASSETS: { fetch: assetsFetch },
  };
}

function stripeRouter(session) {
  return (hit) => {
    if (hit.url.includes("/checkout/sessions/")) return Response.json(session);
    if (hit.url.includes("/subscriptions/")) {
      return Response.json({
        id: "sub_reg",
        customer: "cus_reg",
        status: "active",
        items: { data: [{ current_period_end: Date.parse("2099-06-01T00:00:00Z") / 1000 }] },
        latest_invoice: { id: "in_reg", amount_paid: 1000, currency: "usd" },
      });
    }
    throw new Error("unexpected stripe url " + hit.url);
  };
}

async function pay(env) {
  const session = {
    id: "cs_reg_roundtrip",
    mode: "subscription",
    status: "complete",
    payment_status: "paid",
    amount_total: 1000,
    currency: "usd",
    customer_email: "buyer@example.test",
    customer: "cus_reg",
    subscription: "sub_reg",
    metadata: { shop_name: "Round Trip Shop", shop_url: SHOP + "/" },
  };
  const stripe = installFetch(stripeRouter(session));
  try {
    const done = await worker.fetch(new Request(CANON + "/verify/complete?session_id=cs_reg_roundtrip"), env);
    assert.equal(done.status, 303);
    const location = new URL(done.headers.get("location"));
    assert.match(location.pathname, /^\/verification\/status\/RG-[0-9a-f]{16}$/);
    assert.equal(location.searchParams.get("token").length, 64);
    return { id: location.pathname.split("/").pop(), token: location.searchParams.get("token"), location: location.toString() };
  } finally {
    stripe.restore();
  }
}

function redirectResponse(status) {
  return new Response(null, {
    status,
    headers: { location: "https://redirect.example.test/elsewhere" },
  });
}

function shopRouter(state) {
  return (hit) => {
    const url = new URL(hit.url);
    const json = (body, status = 200) => Response.json(body, { status });
    if (url.pathname === "/jwks.json") {
      if (state.jwksRedirect) return redirectResponse(state.jwksRedirect);
      if (state.jwksStatus) return json({ title: "missing" }, state.jwksStatus);
      return json({ keys: [state.customerPublic] });
    }
    if (url.pathname.endsWith("/.well-known/sacp.json")) {
      if (state.discoveryRedirect) return redirectResponse(state.discoveryRedirect);
      return json({
        protocol: "sacp",
        version: "1.5.0-draft",
        endpoints: {
          catalog_product: "/sacp/v1/catalog/product/{id}",
          catalog_search: "/sacp/v1/catalog/search",
          checkout_prepare: "/sacp/v1/checkout/prepare",
          checkout_status: "/sacp/v1/checkout/{checkout_id}",
          checkout_confirm: "/sacp/v1/checkout/{checkout_id}/confirm",
          checkout_capture: "/sacp/v1/checkout/{checkout_id}/capture",
          returns_create: "/sacp/v1/returns",
        },
      });
    }
    if (url.pathname === "/sacp/v1/catalog/product/SACP-TEST-USD-1") {
      assert.equal(hit.headers.get("sacp-agent-id"), "agent:sacp-verifier");
      const amount = state.badPrice ? "2.00" : "1.00";
      return json({ id: "SACP-TEST-USD-1", name: "SACP test", price: { amount, currency: "USD" } });
    }
    if (url.pathname.startsWith("/sacp/")) state.sequence.push(url.pathname);
    if (url.pathname === "/sacp/v1/checkout/prepare") {
      state.prepare = hit;
      const sent = JSON.parse(hit.body || "{}");
      assert.equal(sent.settlement, "test");
      if (state.humanHandoff) {
        return json({ checkout_id: "co_wait", status: "awaiting_human", total: { amount: "1.00", currency: "USD" } }, 201);
      }
      return json({
        checkout_id: "co_ok",
        status: "ready_to_confirm",
        total: { amount: "1.00", currency: "USD" },
        settlement: { mode: "sandbox", provider: "test" },
      }, 201);
    }
    if (url.pathname === "/sacp/v1/checkout/co_wait/confirm") {
      state.confirm = hit;
      return json({ title: "Not offered", status: 404, detail: "No confirm call." }, 404);
    }
    if (url.pathname === "/sacp/v1/checkout/co_ok/confirm") {
      state.confirm = hit;
      return json({
        checkout_id: "co_ok",
        status: "confirmed",
        order_id: "ord_ok",
        order: { order_id: "ord_ok", status: "authorized" },
        payment: { provider: "test", status: "authorized" },
        total: { amount: "1.00", currency: "USD" },
      });
    }
    if (url.pathname === "/sacp/v1/checkout/co_ok/capture") {
      state.capture = hit;
      state.captured = true;
      assert.equal(hit.body, "{}");
      return json({
        checkout_id: "co_ok",
        status: "confirmed",
        order_id: "ord_ok",
        order: { order_id: "ord_ok", status: "paid" },
        payment: { provider: "test", status: "captured" },
        total: { amount: "1.00", currency: "USD" },
      });
    }
    if (url.pathname === "/sacp/v1/returns") {
      state.returns = hit;
      if (!state.captured) {
        return json({
          type: "https://standardagentcommerceprotocol.org/api/#err-checkout_state_conflict",
          title: "Checkout state conflict",
          status: 409,
          code: "checkout_state_conflict",
          detail: "Capture the payment before refunding this test purchase. This refusal is not a refund.",
        }, 409);
      }
      if (state.refundPending) {
        return json({ return_id: "ret_wait", status: "awaiting_human", checkout_id: "co_ok", order_id: "ord_ok" });
      }
      return json({
        return_id: "ret_ok",
        refund_id: "re_ok",
        status: "refunded",
        order_id: "ord_ok",
        amount: { amount: "1.00", currency: "USD" },
      });
    }
    if (url.hostname === "mail.example.test") {
      state.email = JSON.parse(hit.body);
      return json({ ok: true });
    }
    return json({ title: "missing", detail: url.pathname }, 404);
  };
}

async function verifyShopSignature(hit, publicKey) {
  const input = hit.headers.get("signature-input");
  const signature = hit.headers.get("signature");
  assert.match(input, /tag="sacp-1"/);
  assert.match(input, /alg="ed25519"/);
  assert.equal(hit.headers.get("sacp-agent-id"), "agent:sacp-verifier");
  assert.equal(hit.headers.get("signature-agent"), '"https://standardagentcommerceprotocol.org/.well-known/sacp-test-agent-jwks.json"');
  const params = input.slice(input.indexOf("=") + 1);
  const names = params.slice(1, params.indexOf(")")).split(/\s+/).map((name) => name.replace(/"/g, ""));
  assert.ok(names.includes("@method"));
  assert.ok(names.includes("@target-uri"));
  assert.ok(names.includes("content-digest"));
  assert.ok(names.includes("sacp-agent-id"));
  assert.ok(names.includes("idempotency-key"));
  const lines = names.map((name) => {
    if (name === "@method") return '"@method": POST';
    if (name === "@target-uri") return '"@target-uri": ' + hit.url;
    return '"' + name + '": ' + (hit.headers.get(name) || "");
  });
  lines.push('"@signature-params": ' + params);
  const digest = hit.headers.get("content-digest");
  const hashed = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(hit.body));
  const expected = "sha-256=:" + btoa(String.fromCharCode(...new Uint8Array(hashed))) + ":";
  assert.equal(digest, expected);
  const raw = signature.slice(signature.indexOf(":") + 1, signature.lastIndexOf(":"));
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  const ok = await crypto.subtle.verify({ name: "Ed25519" }, publicKey, bytes, new TextEncoder().encode(lines.join("\n")));
  assert.equal(ok, true);
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  " + name);
}

await check("price and URL guards", async () => {
  assert.equal(isOneUsdPrice({ amount: "1.00", currency: "USD" }), true);
  assert.equal(isOneUsdPrice({ amount: "1", currency: "USD" }), true);
  assert.equal(isOneUsdPrice({ unit_amount: 100, currency: "USD" }), true);
  assert.equal(isOneUsdPrice({ amount: "1.00", currency: "SEK" }), false);
  assert.equal(isOneUsdPrice({ amount: "2.00", currency: "USD" }), false);
  assert.equal(productIsOneUsd({ id: "SACP-TEST-USD-1", price: { amount: "1.00", currency: "USD" } }), true);
  assert.equal(publicHttpsUrl("http://shop.example.test/").ok, false);
  assert.equal(publicHttpsUrl("https://127.0.0.1/shop").ok, false);
  assert.equal(publicHttpsUrl("https://10.1.1.1/").ok, false);
  assert.equal(publicHttpsUrl("https://shop.example.test/").ok, true);
  assert.equal(publicHttpsUrl("https://127.0.0.1/", true).ok, true);
});

await check("the migration seeds both trusted partners", () => {
  assert.match(SQL, /CREATE TABLE IF NOT EXISTS registrations/);
  assert.match(SQL, /CREATE TABLE IF NOT EXISTS registered_agents/);
  assert.match(SQL, /INSERT OR IGNORE INTO registered_agents/g);
  assert.equal((SQL.match(/INSERT OR IGNORE INTO registered_agents/g) || []).length, 2);
  assert.match(SQL, /agent:invinoveritas-check/);
  assert.match(SQL, /0tfEHbFQNbUHAcel8QoXS9bNWHemopHoGiUabn56wH8/);
  assert.match(SQL, /Hu2pMJrculEmebobrCsL39XprKljL1-HtDHn_P1CO7c/);
  assert.match(SQL, /agent:zecuri-buyer/);
  assert.match(SQL, /yHmG7bQKFI8KhlGYAVxQreEB5J6VScJupkPJw2bbYts/);
  assert.match(SQL, /jYIqaU3CIrK9jZGinugThQR_ooTzVLZoun1EaUR3mVc/);
  assert.match(SQL, /https:\/\/api\.babyblueviper\.com\/\.well-known\/jwks\.json/);
  assert.match(SQL, /https:\/\/ciscomeraki\.systems\/\.well-known\/zecuri-buyer-jwks\.json/);
});

await check("the published JWKS strips the private parameter", async () => {
  const secret = await testAgentKey();
  const env = envFor(memoryDb(), secret);
  const missing = await worker.fetch(new Request(CANON + "/.well-known/sacp-test-agent-jwks.json"), { ASSETS: env.ASSETS });
  assert.equal(missing.status, 503);
  const response = await worker.fetch(new Request(CANON + "/.well-known/sacp-test-agent-jwks.json"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.keys.length, 1);
  assert.equal(body.keys[0].x, secret.x);
  assert.equal(body.keys[0].kid, secret.kid);
  assert.equal(body.keys[0].kty, "OKP");
  assert.equal(body.keys[0].crv, "Ed25519");
  assert.equal("d" in body.keys[0], false);
  assert.equal(JSON.stringify(body).includes(secret.d), false);
});

await check("a signed request verifies and the round trip can fail and then register", async () => {
  const secret = await testAgentKey();
  const customer = await customerKey();
  const customerPublic = publicJwk(customer);
  const db = memoryDb();
  const env = envFor(db, secret);
  env.EMAIL_API_URL = "https://mail.example.test/send";
  env.EMAIL_API_KEY = "test-email-key";
  const paid = await pay(env);
  const state = { customerPublic, badPrice: true, jwksStatus: 0, humanHandoff: false, refundPending: false, captured: false, sequence: [] };
  const shop = installFetch(shopRouter(state));
  try {
    const byCertificate = await worker.fetch(new Request(CANON + "/verification/status/" + db.certificates[0].id), env);
    assert.equal(byCertificate.status, 200);
    assert.match(await byCertificate.text(), /Paid/);
    const missingToken = await worker.fetch(new Request(CANON + "/verification/status/" + paid.id), env);
    assert.equal(missingToken.status, 401);

    const blocked = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/details?token=" + paid.token, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ shop_url: "https://127.0.0.1/private", token: paid.token }),
    }), env);
    assert.equal(blocked.status, 400);
    const blockedBody = await blocked.json();
    assert.match(blockedBody.error, /not allowed/);

    state.jwksStatus = 502;
    const unreachable = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/details", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ shop_url: SHOP + "/", jwks_url: JWKS, token: paid.token }),
    }), env);
    assert.equal(unreachable.status, 400);
    assert.match((await unreachable.json()).error, /HTTP 502/);
    assert.equal(db.registrations[0].status, "paid");

    state.jwksStatus = 0;
    const details = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/details", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        shop_url: SHOP + "/",
        test_article_id: "SACP-TEST-USD-1",
        agent_id: "agent:customer-shop",
        jwks_url: JWKS,
        kid: "customer-kid",
        token: paid.token,
      }),
    }), env);
    assert.equal(details.status, 200);
    const saved = await details.json();
    assert.equal(saved.status, "details");
    assert.equal(saved.discovery_url, SHOP + "/.well-known/sacp.json");
    assert.equal(saved.jwk.x, customerPublic.x);
    assert.equal("d" in saved.jwk, false);
    assert.equal(JSON.stringify(saved).includes(customer.d), false);

    const failed = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/run-test", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: paid.token }),
    }), env);
    assert.equal(failed.status, 400);
    const failure = await failed.json();
    assert.equal(failure.status, "failed");
    assert.equal(failure.failing_step, "catalog_lookup");
    assert.match(failure.error_message, /1\.00 USD/);
    assert.ok(failure.steps.some((step) => step.step === "discover" && step.status === "ok"));
    assert.equal(db.registrations[0].status, "failed");

    state.badPrice = false;
    state.refundPending = true;
    const pending = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/run-test", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: paid.token }),
    }), env);
    assert.equal(pending.status, 400);
    const pendingBody = await pending.json();
    assert.equal(pendingBody.failing_step, "refund");
    assert.match(pendingBody.error_message, /did not complete/);

    state.refundPending = false;
    const done = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/run-test", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: paid.token }),
    }), env);
    assert.equal(done.status, 200);
    const registered = await done.json();
    assert.equal(registered.status, "registered");
    assert.equal(registered.failing_step, null);
    const names = registered.steps.map((step) => step.step);
    assert.deepEqual(names, ["discover", "catalog_lookup", "test_buy", "capture", "refund", "register"]);
    const buy = registered.steps.find((step) => step.step === "test_buy");
    const capture = registered.steps.find((step) => step.step === "capture");
    const refund = registered.steps.find((step) => step.step === "refund");
    assert.equal(buy.order_id, "ord_ok");
    assert.equal(buy.http_status, 200);
    assert.equal(capture.order_id, "ord_ok");
    assert.equal(capture.status, "ok");
    assert.equal(refund.refund_id, "re_ok");
    const confirmAt = state.sequence.indexOf("/sacp/v1/checkout/co_ok/confirm");
    const captureAt = state.sequence.indexOf("/sacp/v1/checkout/co_ok/capture");
    const returnsAt = state.sequence.indexOf("/sacp/v1/returns");
    assert.ok(confirmAt >= 0 && captureAt > confirmAt && returnsAt > captureAt);
    assert.equal(db.certificates[0].status, "valid");
    assert.equal(registered.certificate_id, db.certificates[0].id);
    assert.equal(registered.payment_provider, "stripe");
    assert.equal(registered.agent_id, "agent:customer-shop");
    assert.equal(registered.kid, "customer-kid");
    assert.equal(db.registrations[0].certificate_id, db.certificates[0].id);
    assert.equal(db.registrations[0].payment_provider, "stripe");
    assert.equal(db.registrations[0].agent_id, "agent:customer-shop");
    assert.equal(db.registrations[0].kid, "customer-kid");
    assert.equal(db.agents[0].agent_id, "agent:customer-shop");
    assert.equal(db.agents[0].kid, "customer-kid");
    const pub = await crypto.subtle.importKey("jwk", publicJwk(secret), { name: "Ed25519" }, false, ["verify"]);
    await verifyShopSignature(state.prepare, pub);
    await verifyShopSignature(state.confirm, pub);
    await verifyShopSignature(state.capture, pub);
    await verifyShopSignature(state.returns, pub);
    assert.equal(state.email.to, "buyer@example.test");
    assert.match(state.email.text, /info@linespotting\.com/);
    assert.match(state.email.text, /https:\/\/linespotting\.com\/privacy-policy\//);
    assert.match(state.email.text, /1\.5\.0-draft/);
    assert.doesNotMatch(state.email.text, /\+\d{6,}|street|phone/i);
    assert.equal(state.email.text.includes(secret.d), false);

    const again = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/run-test", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: paid.token }),
    }), env);
    assert.equal(again.status, 409);

    const registry = await worker.fetch(new Request(CANON + "/api/registry/agents"), env);
    assert.equal(registry.headers.get("cache-control"), "public, max-age=60");
    const listed = await registry.json();
    assert.equal(listed.agents.length, 1);
    assert.equal(listed.agents[0].agent_id, "agent:customer-shop");
    assert.equal(listed.agents[0].kid, "customer-kid");
    assert.equal(listed.agents[0].jwk.x, customerPublic.x);
    assert.equal(listed.agents[0].shop_url, SHOP + "/");
    assert.equal(listed.agents[0].status, "active");
    assert.equal("d" in listed.agents[0].jwk, false);

    const page = await worker.fetch(new Request(paid.location), env);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /Registered/);
    assert.match(html, /class="verify-badge"/);
    assert.match(html, /sacp-verification-mark-128\.png/);
    assert.match(html, new RegExp("/verify/" + registered.certificate_id));
    assert.match(html, /ord_ok/);
    assert.match(html, /capture/);
    assert.match(html, /re_ok/);
    assert.equal(html.includes("ai-agent-" + "approved"), false);
    assert.equal(html.includes("Suggested verification " + "logo"), false);
    assert.equal(html.includes("seal" + ".svg"), false);
  } finally {
    shop.restore();
  }
});

await check("a 3xx from discovery or JWKS is rejected and fetch never uses redirect error", async () => {
  const secret = await testAgentKey();
  const customer = await customerKey();
  const db = memoryDb();
  const env = envFor(db, secret);
  const paid = await pay(env);
  const state = {
    customerPublic: publicJwk(customer),
    jwksRedirect: 302,
    discoveryRedirect: 0,
    badPrice: false,
    sequence: [],
  };
  const shop = installFetch(shopRouter(state));
  const detailsRequest = () => new Request(CANON + "/api/verification/registrations/" + paid.id + "/details", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      shop_url: SHOP + "/",
      test_article_id: "SACP-TEST-USD-1",
      agent_id: "agent:customer-shop",
      jwks_url: JWKS,
      kid: "customer-kid",
      token: paid.token,
    }),
  });
  try {
    const redirectedJwks = await worker.fetch(detailsRequest(), env);
    assert.equal(redirectedJwks.status, 400);
    assert.match((await redirectedJwks.json()).error, /could not be reached/);
    assert.equal(db.registrations[0].status, "paid");
    const jwksCalls = shop.calls.filter((hit) => hit.url === JWKS);
    assert.equal(jwksCalls.length, 1);
    assert.equal(jwksCalls[0].redirect, "manual");
    assert.equal(shop.calls.some((hit) => hit.url.includes("redirect.example.test")), false);

    state.jwksRedirect = 0;
    const details = await worker.fetch(detailsRequest(), env);
    assert.equal(details.status, 200);

    state.discoveryRedirect = 301;
    const run = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/run-test", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: paid.token }),
    }), env);
    assert.equal(run.status, 400);
    const failure = await run.json();
    assert.equal(failure.status, "failed");
    assert.equal(failure.failing_step, "discover");
    assert.match(failure.error_message, /could not be reached/);
    assert.match(failure.error_message, /unexpected redirect/);
    assert.equal(db.registrations[0].status, "failed");
    const discoveryCalls = shop.calls.filter((hit) => hit.url.endsWith("/.well-known/sacp.json"));
    assert.equal(discoveryCalls.length, 1);
    assert.equal(discoveryCalls[0].redirect, "manual");
    assert.ok(shop.calls.length > 0);
    assert.ok(shop.calls.every((hit) => hit.redirect === "manual"));
    assert.equal(shop.calls.some((hit) => hit.redirect === "error"), false);
    assert.equal(shop.calls.some((hit) => hit.url.includes("redirect.example.test")), false);
  } finally {
    shop.restore();
  }
});

await check("a human handoff without an order id fails the test buy", async () => {
  const secret = await testAgentKey();
  const db = memoryDb();
  const env = envFor(db, secret);
  const paid = await pay(env);
  db.registrations[0].payment_ref = "cs_reg_roundtrip";
  const state = { customerPublic: publicJwk(secret), badPrice: false, humanHandoff: true, refundPending: false, captured: false, sequence: [] };
  const shop = installFetch(shopRouter(state));
  try {
    const details = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/details", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ shop_url: SHOP, token: paid.token }),
    }), env);
    assert.equal(details.status, 303);
    const run = await worker.fetch(new Request(CANON + "/api/verification/registrations/" + paid.id + "/run-test", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ token: paid.token }),
    }), env);
    const body = await run.json();
    assert.equal(body.status, "failed");
    assert.equal(body.failing_step, "test_buy");
    assert.match(body.error_message, /No confirm call|no order id/);
    const lookup = await worker.fetch(new Request(CANON + "/verification/status", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ registration_id: paid.id, payment_ref: "cs_reg_roundtrip" }),
    }), env);
    assert.equal(lookup.status, 303);
    assert.match(lookup.headers.get("location"), /token=/);
    const wrong = await worker.fetch(new Request(CANON + "/verification/status", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ registration_id: paid.id, payment_ref: "cs_wrong" }),
    }), env);
    const missing = await worker.fetch(new Request(CANON + "/verification/status", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ registration_id: "RG-0000000000000000", payment_ref: "cs_reg_roundtrip" }),
    }), env);
    assert.equal(wrong.status, missing.status);
    const wrongHtml = await wrong.text();
    const missingHtml = await missing.text();
    assert.equal(wrongHtml.includes("access_token") || wrongHtml.includes("token="), false);
    assert.equal(missingHtml.includes(paid.id), false);
    assert.match(wrongHtml, /do not match a registration/);
    assert.match(missingHtml, /do not match a registration/);
  } finally {
    shop.restore();
  }
});

await check("verification pages explain the five steps in English and Swedish", async () => {
  const env = { ASSETS: { fetch: assetsFetch } };
  const en = await worker.fetch(new Request(CANON + "/verification/"), env);
  const enHtml = await en.text();
  assert.match(enHtml, /id="paid-registration"/);
  assert.match(enHtml, /id="test-article"/);
  assert.match(enHtml, /SACP-TEST-USD-1/);
  assert.match(enHtml, /Five steps/);
  assert.match(enHtml, /plus VAT/);
  assert.doesNotMatch(enHtml, /no VAT/);
  assert.match(enHtml, /test_settlement/);
  assert.match(enHtml, /Live refundable 1\.00 USD/);
  assert.match(enHtml, /shown on this screen immediately after payment/);
  assert.match(enHtml, /\/verification\/guide\//);
  assert.doesNotMatch(enHtml, /Bättre synlighet/);
  assert.match(enHtml, /1\.00 USD/);
  assert.match(enHtml, /POST \/sacp\/v1\/returns/);
  assert.match(enHtml, /sacp-test-agent-jwks\.json/);
  assert.match(enHtml, /agent:sacp-verifier/);
  assert.match(enHtml, /info@linespotting\.com/);
  assert.match(enHtml, /It is not an ISO standard/);
  assert.match(enHtml, /10 USD per domain per year/);
  assert.match(enHtml, /id="independent-returns-check"/);
  assert.match(enHtml, /Independent returns check/);
  assert.match(enHtml, /https:\/\/api\.babyblueviper\.com\/ledger\/614/);
  assert.match(enHtml, /https:\/\/api\.babyblueviper\.com\/ledger\/617/);
  assert.match(enHtml, /https:\/\/api\.babyblueviper\.com\/verify-proof/);
  assert.match(enHtml, /approve_with_concerns/);
  assert.match(enHtml, /test settlement, one SKU at quantity 1, black-box testing, and the four concurrent threads had no start barrier, so it is not proof of a true server-side race/);
  assert.match(enHtml, /This is an independent check of the returns behaviour and is not an ISO certification/);
  assert.doesNotMatch(enHtml, /Pay with PayPal/);
  assert.equal(enHtml.includes("ai-agent-" + "approved"), false);
  assert.equal(enHtml.includes("Suggested verification " + "logo"), false);
  assert.equal(enHtml.includes("seal" + ".svg"), false);
  const sv = await worker.fetch(new Request("https://agenthandelstandard.se/verification/"), env);
  const svHtml = await sv.text();
  assert.match(svHtml, /id="betald-registrering"/);
  assert.match(svHtml, /SACP-TEST-USD-1/);
  assert.match(svHtml, /Fem steg/);
  assert.match(svHtml, /plus moms/);
  assert.doesNotMatch(svHtml, /ingen moms/);
  assert.match(svHtml, /test_settlement/);
  assert.match(svHtml, /visas på den här skärmen direkt efter betalningen/);
  assert.doesNotMatch(svHtml, /Better visibility in AI answers and search/);
  assert.match(svHtml, /1\.00 USD/);
  assert.match(svHtml, /Det är inte en ISO-standard/);
  assert.match(svHtml, /10 USD per domän och år/);
  assert.match(svHtml, /id="oberoende-returkontroll"/);
  assert.match(svHtml, /Oberoende returkontroll/);
  assert.match(svHtml, /https:\/\/api\.babyblueviper\.com\/ledger\/614/);
  assert.match(svHtml, /https:\/\/api\.babyblueviper\.com\/ledger\/617/);
  assert.match(svHtml, /https:\/\/api\.babyblueviper\.com\/verify-proof/);
  assert.match(svHtml, /approve_with_concerns/);
  assert.match(svHtml, /test settlement, one SKU at quantity 1, black-box testing, and the four concurrent threads had no start barrier, so it is not proof of a true server-side race/);
  assert.match(svHtml, /Detta är en oberoende kontroll av returbeteendet och är inte en ISO-certifiering/);
  const enGuide = await worker.fetch(new Request(CANON + "/verification/guide/"), env);
  const enGuideHtml = await enGuide.text();
  assert.equal(enGuide.status, 200);
  assert.match(enGuideHtml, /For shop partners/);
  assert.match(enGuideHtml, /For agent partners/);
  assert.match(enGuideHtml, /tag="sacp-1"/);
  assert.match(enGuideHtml, /open draft 1\.5/);
  assert.match(enGuideHtml, /info@linespotting\.com/);
  assert.match(enGuideHtml, /plus VAT/);
  assert.doesNotMatch(enGuideHtml, /no VAT/);
  assert.match(enGuideHtml, /It is not an ISO standard/);
  assert.doesNotMatch(enGuideHtml, /För butikspartner/);
  assert.doesNotMatch(enGuideHtml, /\+\d{6,}/);
  const svGuide = await worker.fetch(new Request("https://agenthandelstandard.se/verification/guide/"), env);
  const svGuideHtml = await svGuide.text();
  assert.equal(svGuide.status, 200);
  assert.match(svGuideHtml, /lang="sv"/);
  assert.match(svGuideHtml, /För butikspartner/);
  assert.match(svGuideHtml, /För agentpartner/);
  assert.match(svGuideHtml, /plus moms/);
  assert.doesNotMatch(svGuideHtml, /ingen moms/);
  assert.match(svGuideHtml, /Det är inte en ISO-standard/);
  assert.doesNotMatch(svGuideHtml, /For shop partners/);
  const statusEnv = { ASSETS: { fetch: assetsFetch }, CERTIFICATES: memoryDb() };
  const enStatus = await worker.fetch(new Request(CANON + "/verification/status/"), statusEnv);
  const enStatusHtml = await enStatus.text();
  assert.match(enStatusHtml, /name="registration_id"/);
  assert.match(enStatusHtml, /name="payment_ref"/);
  assert.match(enStatusHtml, /Registration ID/);
  const svStatus = await worker.fetch(new Request("https://agenthandelstandard.se/verification/status"), statusEnv);
  const svStatusHtml = await svStatus.text();
  assert.match(svStatusHtml, /lang="sv"/);
  assert.match(svStatusHtml, /Registrerings-id/);
  assert.match(svStatusHtml, /Betalningsreferens/);
  assert.doesNotMatch(svStatusHtml, /Registration ID/);
});

await check("the signer covers the SACP components", async () => {
  const secret = await testAgentKey();
  const body = JSON.stringify({ items: [{ id: "SACP-TEST-USD-1", qty: 1 }] });
  const signed = await signSacpRequest({
    privateJwk: secret,
    method: "POST",
    url: SHOP + "/sacp/v1/checkout/prepare",
    body,
    idempotencyKey: "11111111-1111-1111-1111-111111111111",
    agentId: "agent:sacp-verifier",
    signatureAgent: "https://standardagentcommerceprotocol.org/.well-known/sacp-test-agent-jwks.json",
  });
  assert.match(signed.headers["Signature-Input"], /tag="sacp-1"/);
  assert.match(signed.signatureBase, /"@method": POST/);
  assert.match(signed.signatureBase, /sacp-agent-id": agent:sacp-verifier/);
  const pub = await crypto.subtle.importKey("jwk", publicJwk(secret), { name: "Ed25519" }, false, ["verify"]);
  const raw = signed.headers.Signature.slice(signed.headers.Signature.indexOf(":") + 1, signed.headers.Signature.lastIndexOf(":"));
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  const ok = await crypto.subtle.verify({ name: "Ed25519" }, pub, bytes, new TextEncoder().encode(signed.signatureBase));
  assert.equal(ok, true);
});

await check("the simulation script prints a passing mock log", () => {
  const result = spawnSync(process.execPath, ["tools/simulate_roundtrip.mjs"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, SACP_SIMULATION_MOCK: "1" },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const lines = result.stdout.trim().split("\n").map((line) => JSON.parse(line));
  const steps = lines.filter((line) => line.step).map((line) => line.step);
  assert.deepEqual(steps, ["discover", "catalog_lookup", "test_buy", "capture", "refund"]);
  const summary = lines[lines.length - 1];
  assert.equal(summary.event, "simulation_done");
  assert.equal(summary.ok, true);
  assert.equal(summary.order_id, "ord_simulation");
  assert.equal(summary.refund_id, "re_simulation");
  assert.equal(summary.mock, true);
});

await check("payment registration proof covers Stripe test mode and PayPal sandbox", () => {
  const result = spawnSync(process.execPath, ["tools/test_payment_registration_proof.mjs"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /"payment_provider": "stripe"/);
  assert.match(result.stdout, /"payment_provider": "paypal"/);
  assert.match(result.stdout, /"agent_id": "agent:proof-stripe"/);
  assert.match(result.stdout, /"agent_id": "agent:proof-paypal"/);
  assert.match(result.stdout, /"kid": "stripe-proof-kid"/);
  assert.match(result.stdout, /"kid": "paypal-proof-kid"/);
});

console.log(passed + " passed");
