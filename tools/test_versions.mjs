/**
 * Paid spec version on a certificate.
 * Run: node tools/test_versions.mjs
 *
 * The Stripe key below is a placeholder. It is not a live secret.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";
import { UPGRADE_CENTS, UPGRADE_VALUE } from "../pricing.mjs";

const CANON = "https://standardagentcommerceprotocol.org";
const SECRET = "whsec_test_placeholder";
const PNG_13 = readFileSync(new URL("../zite_deployment/assets/mark/versions/1.3-256.png", import.meta.url));
const PNG_14 = readFileSync(new URL("../zite_deployment/assets/mark/versions/1.4-256.png", import.meta.url));
const PNG_15 = readFileSync(new URL("../zite_deployment/assets/mark/versions/1.5-256.png", import.meta.url));
const B64_13 = Buffer.from(PNG_13).toString("base64");
const B64_14 = Buffer.from(PNG_14).toString("base64");
const B64_15 = Buffer.from(PNG_15).toString("base64");

function assetsFetch(request) {
  const url = String((request && request.url) || "");
  if (url.includes("/assets/mark/versions/1.3-256.png")) {
    return new Response(PNG_13, { status: 200, headers: { "content-type": "image/png" } });
  }
  if (url.includes("/assets/mark/versions/1.4-256.png")) {
    return new Response(PNG_14, { status: 200, headers: { "content-type": "image/png" } });
  }
  if (url.includes("/assets/mark/versions/1.5-256.png")) {
    return new Response(PNG_15, { status: 200, headers: { "content-type": "image/png" } });
  }
  return new Response("page", { status: 200 });
}

function cert(partial) {
  return {
    id: "AH-1111222233334444",
    stripe_session_id: "cs_old",
    shop_name: "Old Shop",
    shop_url: "https://old.example",
    issued: "2026-12-08",
    status: "valid",
    domain: "old.example",
    stripe_subscription_id: "sub_old",
    stripe_customer_id: "cus_old",
    amount_paid: 1000,
    currency: "usd",
    paid_until: "2099-06-01",
    subscription_status: "active",
    provider: "stripe",
    provider_subscription_id: "sub_old",
    provider_payment_id: null,
    test: 0,
    vat_amount: null,
    spec_version: "1.3",
    ...partial,
  };
}

function memoryDb(seed) {
  const rows = seed.map((row) => ({ ...row }));
  const events = [];
  const payments = [];
  const byId = (id) => rows.find((row) => row.id === id) || null;
  const bySubscription = (id) => rows.find((row) => row.stripe_subscription_id === id || row.provider_subscription_id === id) || null;
  return {
    rows,
    payments,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("FROM upgrade_payments")) {
                return payments.find((item) => item.payment_id === args[0]) || null;
              }
              if (sql.includes("FROM processed_events")) {
                return events.find((event) => event.id === args[0]) || null;
              }
              if (sql.includes("FROM certificates") && sql.includes("WHERE id = ?")) {
                const row = byId(args[0]);
                return row ? { ...row } : null;
              }
              throw new Error("unexpected SQL: " + sql);
            },
            async run() {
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
              if (sql.startsWith("INSERT INTO upgrade_payments")) {
                if (payments.some((item) => item.payment_id === args[0])) {
                  throw new Error("UNIQUE constraint failed: upgrade_payments.payment_id");
                }
                payments.push({
                  payment_id: args[0],
                  provider: args[1],
                  certificate_id: args[2],
                  spec_version: args[3],
                  received: args[4],
                });
                return { success: true };
              }
              if (sql.includes("SET spec_version = ?") && sql.includes("WHERE id = ?")) {
                const row = byId(args[1]);
                if (row) row.spec_version = args[0];
                return { success: true };
              }
              if (sql.includes("SET paid_until = ?, amount_paid = ?, currency = ?, subscription_status = 'active'")) {
                const row = bySubscription(args[3]);
                if (row && row.status !== "revoked") {
                  row.paid_until = args[0];
                  row.amount_paid = args[1];
                  row.currency = args[2];
                  row.subscription_status = "active";
                }
                return { success: true };
              }
              if (sql.includes("SET paid_until = ?, subscription_status = 'active'")) {
                const row = bySubscription(args[1]);
                if (row && row.status !== "revoked") {
                  row.paid_until = args[0];
                  row.subscription_status = "active";
                }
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

function envFor(db, extra) {
  return {
    CERTIFICATES: db,
    STRIPE_SECRET_KEY: "sk_test_placeholder",
    STRIPE_WEBHOOK_SECRET: SECRET,
    ASSETS: { fetch: assetsFetch },
    ...extra,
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

async function postWebhook(env, event) {
  const payload = JSON.stringify(event);
  return worker.fetch(new Request(CANON + "/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": await sign(payload), "content-type": "application/json" },
    body: payload,
  }), env);
}

const PAYPAL_HEADERS = {
  "content-type": "application/json",
  "paypal-transmission-id": "tx-upgrade",
  "paypal-transmission-time": "2026-12-16T10:00:00Z",
  "paypal-transmission-sig": "sig",
  "paypal-cert-url": "https://api.sandbox.paypal.com/cert.pem",
  "paypal-auth-algo": "SHA256withRSA",
};

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

const oldId = "AH-1111222233334444";
const renewId = "AH-5555666677778888";

function paidSeal(html) {
  const at = html.indexOf('class="paid-seal"');
  assert.ok(at >= 0);
  return html.slice(at, at + 600);
}

await check("a 1.3 certificate shows the 1.3 seal and the upgrade notice", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db, {
    PAYPAL_MODE: "sandbox",
    PAYPAL_CLIENT_ID: "paypal-client-id",
    PAYPAL_CLIENT_SECRET: "paypal-client-secret",
    PAYPAL_WEBHOOK_ID: "WH-FROM-ENV",
  });
  const page = await worker.fetch(new Request(CANON + "/verify/" + oldId), env);
  assert.equal(page.status, 200);
  const html = await page.text();
  const seal = paidSeal(html);
  assert.match(seal, /\/assets\/mark\/versions\/1\.3-256\.png/);
  assert.doesNotMatch(seal, /versions\/1\.5-/);
  assert.match(html, /Upgrade available to 1\.5/);
  assert.match(html, /Uppgradering tillgänglig till 1\.5/);
  assert.match(html, /Paid version: 1\.3/);
  assert.match(html, /open draft 1\.3/);
  const paypalAt = html.indexOf('name="provider" value="paypal"');
  const stripeAt = html.indexOf('name="provider" value="stripe"');
  assert.ok(paypalAt >= 0 && stripeAt > paypalAt);
  assert.match(html.slice(paypalAt, paypalAt + 180), /Upgrade to 1\.5/);
  const api = await worker.fetch(new Request(CANON + "/api/verify/" + oldId), env);
  const body = await api.json();
  assert.equal(body.spec_version, "1.3");
  assert.equal(body.current_version, "1.5");
  assert.equal(body.upgrade_available, true);
  assert.equal(body.valid_until, "2099-06-01");
  const mark = await worker.fetch(new Request(CANON + "/mark/" + oldId + ".svg"), env);
  const svg = await mark.text();
  assert.match(svg, /data-spec-version="1\.3"/);
  assert.ok(svg.includes(B64_13));
  assert.equal(svg.includes(B64_14), false);
  const swedish = await worker.fetch(new Request("https://agenthandelstandard.se/verify/" + oldId), env);
  const sv = await swedish.text();
  assert.match(sv, /Uppgradera till 1\.5/);
  assert.match(sv, /Betald version: 1\.3/);
  assert.match(sv, /Upgrade available to 1\.5/);
});

await check("upgrade checkout is a one-time payment and offers PayPal first", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db, {
    PAYPAL_MODE: "sandbox",
    PAYPAL_CLIENT_ID: "paypal-client-id",
    PAYPAL_CLIENT_SECRET: "paypal-client-secret",
    PAYPAL_WEBHOOK_ID: "WH-FROM-ENV",
  });
  const stripe = installFetch((hit) => {
    assert.ok(hit.url.includes("/v1/checkout/sessions"), hit.url);
    const params = new URLSearchParams(String(hit.body).replace(/&success_url=.*/, ""));
    assert.equal(params.get("mode"), "payment");
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), String(UPGRADE_CENTS));
    assert.equal(UPGRADE_CENTS, 1000);
    assert.equal(params.get("allow_promotion_codes"), "true");
    assert.equal(params.get("payment_method_collection"), null);
    assert.equal(params.get("metadata[kind]"), "upgrade");
    assert.equal(params.get("metadata[certificate_id]"), oldId);
    assert.equal(params.get("metadata[spec_version]"), "1.5");
    assert.match(String(hit.body), /success_url=https:\/\/standardagentcommerceprotocol\.org\/verify\/upgrade\/complete\?session_id=%7BCHECKOUT_SESSION_ID%7D/);
    return jsonResponse({ id: "cs_upgrade_start", url: "https://checkout.stripe.com/c/pay/cs_upgrade_start" });
  });
  try {
    const response = await worker.fetch(new Request(CANON + "/api/upgrade/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ certificate_id: oldId, provider: "stripe" }),
    }), env);
    assert.equal(response.status, 200);
    const started = await response.json();
    assert.equal(started.url, "https://checkout.stripe.com/c/pay/cs_upgrade_start");
    assert.equal(started.provider, "stripe");
    assert.equal(db.rows[0].spec_version, "1.3");
    assert.equal(db.rows[0].paid_until, "2099-06-01");
  } finally {
    stripe.restore();
  }

  const paypal = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v2/checkout/orders") && hit.body) {
      const order = JSON.parse(hit.body);
      assert.equal(order.intent, "CAPTURE");
      assert.equal(order.purchase_units[0].custom_id, oldId);
      assert.equal(order.purchase_units[0].amount.value, UPGRADE_VALUE);
      assert.equal(order.purchase_units[0].amount.currency_code, "USD");
      assert.equal(order.payment_source.paypal.experience_context.user_action, "PAY_NOW");
      assert.equal(
        order.payment_source.paypal.experience_context.return_url,
        CANON + "/verify/upgrade/paypal/return?env=sandbox"
      );
      return jsonResponse({
        id: "5O190127TN364715T",
        status: "PAYER_ACTION_REQUIRED",
        links: [{ rel: "payer-action", href: "https://www.sandbox.paypal.com/checkoutnow?token=5O190127TN364715T" }],
      });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    const response = await worker.fetch(new Request(CANON + "/api/upgrade/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ certificate_id: oldId, provider: "paypal" }),
    }), env);
    assert.equal(response.status, 200);
    const started = await response.json();
    assert.equal(started.provider, "paypal");
    assert.match(started.url, /^https:\/\/www\.sandbox\.paypal\.com\//);
    assert.equal(db.rows[0].spec_version, "1.3");
  } finally {
    paypal.restore();
  }
});

function upgradeEvent(id, sessionId, paymentIntent = null) {
  return {
    id,
    type: "checkout.session.completed",
    data: {
      object: {
        id: sessionId,
        mode: "payment",
        payment_status: "no_payment_required",
        payment_intent: paymentIntent,
        amount_total: 0,
        currency: "usd",
        metadata: {
          kind: "upgrade",
          certificate_id: oldId,
          spec_version: "1.5",
          promotion_code: "SACTEST100",
        },
      },
    },
  };
}

function captureErrors(fn) {
  const lines = [];
  const previous = console.error;
  console.error = (...args) => {
    lines.push(args.map((item) => String(item)).join(" "));
  };
  return Promise.resolve()
    .then(() => fn(lines))
    .finally(() => {
      console.error = previous;
    });
}

await check("the upgrade webhook moves a 1.3 certificate to 1.5 and leaves paid_until", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db);
  const response = await postWebhook(env, upgradeEvent("evt_upgrade_1", "cs_upgrade_promo"));
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].spec_version, "1.5");
  assert.equal(db.rows[0].paid_until, "2099-06-01");
  assert.equal(db.rows[0].amount_paid, 1000);
  assert.equal(db.rows[0].subscription_status, "active");
  assert.equal(db.payments.length, 1);
  assert.equal(db.payments[0].payment_id, "stripe:cs_upgrade_promo");
  const api = await worker.fetch(new Request(CANON + "/api/verify/" + oldId), env);
  const body = await api.json();
  assert.equal(body.spec_version, "1.5");
  assert.equal(body.current_version, "1.5");
  assert.equal(body.upgrade_available, false);
  assert.equal(body.valid_until, "2099-06-01");
  const page = await worker.fetch(new Request(CANON + "/verify/" + oldId), env);
  const html = await page.text();
  assert.doesNotMatch(html, /Upgrade available to/);
  assert.match(paidSeal(html), /\/assets\/mark\/versions\/1\.5-256\.png/);
  const svg = await (await worker.fetch(new Request(CANON + "/mark/" + oldId + ".svg"), env)).text();
  assert.match(svg, /data-spec-version="1\.5"/);
  assert.ok(svg.includes(B64_15));
  assert.equal(svg.includes(B64_13), false);
});

await check("a duplicate upgrade webhook is a no-op", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db);
  const event = upgradeEvent("evt_upgrade_dup", "cs_upgrade_dup");
  assert.equal((await postWebhook(env, event)).status, 200);
  const before = { ...db.rows[0] };
  assert.equal((await postWebhook(env, event)).status, 200);
  assert.deepEqual(db.rows[0], before);
  assert.equal(db.payments.length, 1);
  const again = upgradeEvent("evt_upgrade_dup_2", "cs_upgrade_dup");
  assert.equal((await postWebhook(env, again)).status, 200);
  assert.deepEqual(db.rows[0], before);
  assert.equal(db.payments.length, 1);
  assert.equal(db.rows[0].spec_version, "1.5");
  assert.equal(db.rows[0].paid_until, "2099-06-01");
});

await check("a renewal keeps the paid version", async () => {
  const db = memoryDb([cert({
    id: renewId,
    stripe_session_id: "cs_renew",
    stripe_subscription_id: "sub_renew",
    provider_subscription_id: "sub_renew",
    shop_url: "https://renew.example",
    domain: "renew.example",
    paid_until: "2099-01-01",
    spec_version: "1.3",
  })]);
  const env = envFor(db);
  const laterEnd = Date.parse("2100-03-01T00:00:00Z") / 1000;
  const response = await postWebhook(env, {
    id: "evt_renew_keep_version",
    type: "invoice.paid",
    data: {
      object: {
        amount_paid: 1000,
        currency: "usd",
        subscription: "sub_renew",
        lines: { data: [{ period: { end: laterEnd } }] },
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(db.rows[0].spec_version, "1.3");
  assert.equal(db.rows[0].paid_until, "2100-03-01");
  const api = await worker.fetch(new Request(CANON + "/api/verify/" + renewId), env);
  const body = await api.json();
  assert.equal(body.spec_version, "1.3");
  assert.equal(body.upgrade_available, true);
  assert.equal(body.valid_until, "2100-03-01");
  const html = await (await worker.fetch(new Request(CANON + "/verify/" + renewId), env)).text();
  assert.match(paidSeal(html), /\/assets\/mark\/versions\/1\.3-256\.png/);
  assert.match(html, /Upgrade available to 1\.5/);
  const svg = await (await worker.fetch(new Request(CANON + "/mark/" + renewId + ".svg"), env)).text();
  assert.ok(svg.includes(B64_13));
  assert.equal(svg.includes(B64_14), false);
});

await check("a PayPal capture upgrades once and a repeat capture does not move the renewal date", async () => {
  const paypalId = "AH-9999aaaabbbbcccc";
  const db = memoryDb([cert({
    id: paypalId,
    stripe_session_id: "paypal:I-KEEP",
    stripe_subscription_id: "I-KEEP",
    provider_subscription_id: "I-KEEP",
    provider: "paypal",
    shop_url: "https://paypal-upgrade.example",
    domain: "paypal-upgrade.example",
    paid_until: "2099-08-01",
    spec_version: "1.3",
  })]);
  const env = envFor(db, {
    PAYPAL_MODE: "sandbox",
    PAYPAL_CLIENT_ID: "paypal-client-id",
    PAYPAL_CLIENT_SECRET: "paypal-client-secret",
    PAYPAL_WEBHOOK_ID: "WH-FROM-ENV",
  });
  const paypal = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token" });
    if (hit.url.endsWith("/v1/notifications/verify-webhook-signature")) {
      return jsonResponse({ verification_status: "SUCCESS" });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  const event = {
    id: "WH-CAP-1",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      id: "CAP123",
      status: "COMPLETED",
      custom_id: paypalId,
      amount: { currency_code: "USD", value: "10.00" },
    },
  };
  try {
    const first = await worker.fetch(new Request(CANON + "/api/paypal/webhook?env=sandbox", {
      method: "POST",
      headers: PAYPAL_HEADERS,
      body: JSON.stringify(event),
    }), env);
    assert.equal(first.status, 200);
    assert.equal(db.rows[0].spec_version, "1.5");
    assert.equal(db.rows[0].paid_until, "2099-08-01");
    const second = await worker.fetch(new Request(CANON + "/api/paypal/webhook?env=sandbox", {
      method: "POST",
      headers: PAYPAL_HEADERS,
      body: JSON.stringify(event),
    }), env);
    assert.equal(second.status, 200);
    assert.equal(db.rows[0].spec_version, "1.5");
    assert.equal(db.rows[0].paid_until, "2099-08-01");
    assert.equal(db.payments.length, 1);
    assert.equal(db.payments[0].payment_id, "paypal:CAP123");
  } finally {
    paypal.restore();
  }
});

await check("a paid upgrade webhook keys idempotency on the payment intent", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db);
  const event = upgradeEvent("evt_upgrade_pi", "cs_upgrade_paid", "pi_upgrade_paid");
  event.data.object.payment_status = "paid";
  event.data.object.amount_total = 1000;
  assert.equal((await postWebhook(env, event)).status, 200);
  assert.equal(db.payments[0].payment_id, "stripe:pi_upgrade_paid");
  assert.equal(db.rows[0].spec_version, "1.5");
  assert.equal(db.rows[0].paid_until, "2099-06-01");
  assert.equal((await postWebhook(env, upgradeEvent("evt_upgrade_pi_2", "cs_upgrade_paid", "pi_upgrade_paid"))).status, 200);
  assert.equal(db.payments.length, 1);
  assert.equal(db.rows[0].paid_until, "2099-06-01");
});

await check("a fully discounted upgrade return falls back to the session id", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db);
  const sessionId = "cs_upgrade_free";
  const session = {
    id: sessionId,
    mode: "payment",
    payment_status: "no_payment_required",
    payment_intent: null,
    amount_total: 0,
    currency: "usd",
    metadata: {
      kind: "upgrade",
      certificate_id: oldId,
      spec_version: "1.5",
      promotion_code: "SACTEST100",
    },
  };
  const stripe = installFetch((hit) => {
    assert.equal(hit.method, "GET");
    assert.ok(hit.url.endsWith("/v1/checkout/sessions/" + sessionId));
    return jsonResponse(session);
  });
  try {
    const first = await worker.fetch(new Request(CANON + "/verify/upgrade/complete?session_id=" + sessionId), env);
    assert.equal(first.status, 303);
    assert.equal(first.headers.get("location"), CANON + "/verify/" + oldId);
    assert.equal(db.rows[0].spec_version, "1.5");
    assert.equal(db.rows[0].paid_until, "2099-06-01");
    assert.equal(db.payments.length, 1);
    assert.equal(db.payments[0].payment_id, "stripe:" + sessionId);
    const again = await worker.fetch(new Request(CANON + "/verify/upgrade/complete?session_id=" + sessionId), env);
    assert.equal(again.status, 303);
    assert.equal(db.payments.length, 1);
    assert.equal(db.rows[0].paid_until, "2099-06-01");
  } finally {
    stripe.restore();
  }
  const webhook = await postWebhook(env, upgradeEvent("evt_upgrade_free_repeat", sessionId, null));
  assert.equal(webhook.status, 200);
  assert.equal(db.payments.length, 1);
  assert.equal(db.payments[0].payment_id, "stripe:" + sessionId);
  assert.equal(db.rows[0].paid_until, "2099-06-01");
  assert.equal(db.rows[0].spec_version, "1.5");
});

await check("upgrade checkout returns a stripe error code and does not log secrets", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db);
  const stripe = installFetch((hit) => {
    assert.equal(new URLSearchParams(String(hit.body).replace(/&success_url=.*/, "")).get("payment_method_collection"), null);
    assert.doesNotMatch(String(hit.body), /sk_test/);
    return jsonResponse({
      error: {
        type: "invalid_request_error",
        message: "You can only set payment_method_collection in subscription mode.",
        param: "payment_method_collection",
        request_log_url: "https://dashboard.stripe.com/acct_1SECRET/test/logs/req_SECRET",
        payment_intent: { client_secret: "pi_secret_do_not_log" },
      },
    });
  });
  try {
    await captureErrors(async (lines) => {
      const response = await worker.fetch(new Request(CANON + "/api/upgrade/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ certificate_id: oldId, provider: "stripe" }),
      }), env);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: "invalid_request_error" });
      assert.equal(db.rows[0].spec_version, "1.3");
      const logged = lines.join("\n");
      const parsed = JSON.parse(lines[0]);
      assert.equal(parsed.event, "stripe_error");
      assert.equal(parsed.type, "invalid_request_error");
      assert.equal(parsed.code, "");
      assert.match(parsed.message, /payment_method_collection/);
      assert.equal(parsed.param, "payment_method_collection");
      assert.doesNotMatch(logged, /acct_1SECRET|req_SECRET|pi_secret_do_not_log|sk_test_placeholder|allow_promotion_codes/);
    });
  } finally {
    stripe.restore();
  }
});

await check("a stripe network failure stays a non-sensitive upgrade error", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db);
  const stripe = installFetch(() => {
    throw new Error("network down sk_live_SECRET");
  });
  try {
    await captureErrors(async (lines) => {
      const response = await worker.fetch(new Request(CANON + "/api/upgrade/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ certificate_id: oldId, provider: "stripe" }),
      }), env);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: "unreachable" });
      const logged = lines.join("\n");
      assert.match(logged, /"type":"unreachable"/);
      assert.doesNotMatch(logged, /sk_live_SECRET|network down/);
    });
  } finally {
    stripe.restore();
  }
});

await check("paypal upgrade start returns the paypal issue and does not log the order", async () => {
  const db = memoryDb([cert({})]);
  const env = envFor(db, {
    PAYPAL_MODE: "sandbox",
    PAYPAL_CLIENT_ID: "paypal-client-id",
    PAYPAL_CLIENT_SECRET: "paypal-client-secret",
    PAYPAL_WEBHOOK_ID: "WH-FROM-ENV",
  });
  const paypal = installFetch((hit) => {
    if (hit.url.endsWith("/v1/oauth2/token")) return jsonResponse({ access_token: "paypal-token-do-not-log" });
    if (hit.url.endsWith("/v2/checkout/orders")) {
      return jsonResponse({
        name: "INVALID_REQUEST",
        message: "Request is not well-formed, syntactically incorrect, or violates schema.",
        debug_id: "dbg_SECRET",
        details: [{
          field: "/payment_source/paypal/experience_context/landing_page",
          value: "BILLING",
          issue: "INVALID_PARAMETER_VALUE",
          description: "The value of a field is invalid.",
        }],
      });
    }
    throw new Error("unexpected paypal url " + hit.url);
  });
  try {
    await captureErrors(async (lines) => {
      const response = await worker.fetch(new Request(CANON + "/api/upgrade/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ certificate_id: oldId, provider: "paypal" }),
      }), env);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: "invalid_parameter_value" });
      assert.equal(db.rows[0].spec_version, "1.3");
      const parsed = JSON.parse(lines[0]);
      assert.equal(parsed.event, "paypal_upgrade_start_error");
      assert.equal(parsed.type, "INVALID_REQUEST");
      assert.equal(parsed.code, "INVALID_PARAMETER_VALUE");
      assert.equal(parsed.message, "The value of a field is invalid.");
      assert.equal(parsed.param, "/payment_source/paypal/experience_context/landing_page");
      const logged = lines.join("\n");
      assert.doesNotMatch(logged, /dbg_SECRET|paypal-token-do-not-log|paypal-client-secret|purchase_units|BILLING/);
    });
  } finally {
    paypal.restore();
  }
});

console.log("\n" + passed + " version checks passed");
