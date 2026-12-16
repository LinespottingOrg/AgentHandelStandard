/**
 * Verification Mark subscription rules.
 * Run: node tools/test_subscription.mjs
 *
 * The Stripe key below is a placeholder. It is not a live secret.
 */
import assert from "node:assert/strict";
import worker from "../worker.js";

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
  const byId = (id) => rows.find((row) => row.id === id) || null;
  const bySession = (id) => rows.find((row) => row.stripe_session_id === id) || null;
  const bySubscription = (id) => rows.find((row) => row.stripe_subscription_id === id) || null;
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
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
              if (sql.includes("SET amount_paid = ?, currency = ? WHERE id = ?")) {
                const row = byId(args[2]);
                if (row) {
                  row.amount_paid = args[0];
                  row.currency = args[1];
                }
                return { success: true };
              }
              if (sql.includes("SET paid_until = ?, amount_paid = ?, currency = ?, subscription_status = 'active'")) {
                const row = bySubscription(args[3]);
                if (row) {
                  row.paid_until = args[0];
                  row.amount_paid = args[1];
                  row.currency = args[2];
                  row.subscription_status = "active";
                }
                return { success: true };
              }
              if (sql.includes("SET paid_until = ?, subscription_status = 'active'")) {
                const row = bySubscription(args[1]);
                if (row) {
                  row.paid_until = args[0];
                  row.subscription_status = "active";
                }
                return { success: true };
              }
              if (sql.includes("SET subscription_status = ?, paid_until = ?")) {
                const row = bySubscription(args[2]);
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
                if (row) row.subscription_status = "past_due";
                return { success: true };
              }
              if (sql.includes("SET subscription_status = ? WHERE")) {
                const row = bySubscription(args[1]);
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
    ASSETS: { fetch: async () => new Response("page", { status: 200 }) },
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
    const hit = { url: String(url), body: init && init.body };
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
  assert.match(html, /Price paid: 10\.00 USD per year \(including any VAT\)/);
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
  assert.match(await mark.text(), /Verified/);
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
    assert.match(await mark.text(), /Not verified/);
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
    assert.equal(params.get("line_items[0][price_data][currency]"), "usd");
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), "1000");
    assert.equal(params.get("line_items[0][price_data][recurring][interval]"), "year");
    assert.equal(params.get("line_items[0][price_data][product_data][name]"), "AgentHandel Verification Mark");
    assert.equal(params.get("line_items[0][price_data][tax_behavior]"), "exclusive");
    assert.equal(params.get("automatic_tax[enabled]"), "true");
    assert.equal(params.get("billing_address_collection"), "required");
    assert.equal(params.get("tax_id_collection[enabled]"), "true");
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

await check("plugin checkout stays a 5 USD one-time payment", async () => {
  const env = envFor(memoryDb([]));
  const stripe = installFetch(() => jsonResponse({ id: "cs_plugin", url: "https://checkout.stripe.com/c/pay/cs_plugin" }));
  try {
    const response = await postForm(env, "/api/plugins/checkout", { product: "wordpress" });
    assert.equal(response.status, 303);
    const params = new URLSearchParams(stripe.calls[0].body);
    assert.equal(params.get("mode"), "payment");
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), "500");
    assert.equal(params.get("metadata[kind]"), "plugin");
    assert.equal(params.get("line_items[0][price_data][recurring][interval]"), null);
    assert.equal(params.get("automatic_tax[enabled]"), null);
  } finally {
    stripe.restore();
  }
});

await check("public verification copy is unchanged", async () => {
  const response = await worker.fetch(new Request(CANON + "/verification/"), envFor(memoryDb([])));
  const html = await response.text();
  assert.match(html, /Pay 10 USD per domain per year, plus VAT/);
  assert.match(html, /The SACP Verification Mark costs 10 USD per domain per year, plus VAT\./);
  assert.match(html, /Each plugin costs 5 USD on the plugins page/);
  assert.match(html, /It is not an ISO certification/);
  assert.match(html, /The Verification Mark costs 10 USD per domain per year, plus VAT\. SACP is an open draft\. It is not an ISO standard\./);
  assert.match(html, /id="visibility"/);
  assert.match(html, /Better visibility in AI answers and search/);
  assert.match(html, /id="synlighet"/);
  assert.match(html, /Bättre synlighet i AI-svar och sök/);
  assert.match(html, /Does verification improve SEO\/AEO\?/);
  assert.match(html, /Förbättrar verifiering SEO\/AEO\?/);
  assert.match(html, /Verification is designed to improve visibility in AI answers and search\./);
  assert.match(html, /That helps answer-engine optimization \(AEO\) and SEO\./);
  assert.match(html, /It does not promise a ranking, traffic, or any other result\./);
  assert.match(html, /Verifiering är utformad för att förbättra synligheten i AI-svar och sök\./);
  assert.match(html, /Det hjälper svarsmotoroptimering \(AEO\) och SEO\./);
  assert.match(html, /Det lovar ingen placering, ingen trafik och inget annat resultat\./);
  assert.match(html, /Verification helps AI assistants and search engines check that a certificate belongs to your domain\./);
  assert.doesNotMatch(html, /guaranteed|higher ranking|will rank|more traffic/i);
  const ld = html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema\.org","@type":"FAQPage".*?\})<\/script>/);
  assert.ok(ld, "verification page FAQ JSON-LD");
  const data = JSON.parse(ld[1]);
  assert.equal(data.mainEntity.length, 2);
  assert.equal(data.mainEntity[0].name, "Does verification improve SEO/AEO?");
  assert.equal(data.mainEntity[1].name, "Förbättrar verifiering SEO/AEO?");
  assert.match(data.mainEntity[0].acceptedAnswer.text, /does not promise a ranking/);
  assert.match(data.mainEntity[1].acceptedAnswer.text, /lovar ingen placering/);
  assert.equal(
    (html.match(/Verification is designed to improve visibility in AI answers and search\./g) || []).length,
    3
  );
  assert.equal(
    (html.match(/Verifiering är utformad för att förbättra synligheten i AI-svar och sök\./g) || []).length,
    3
  );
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
    assert.match(await page.text(), /Price paid: 10\.00 USD per year \(including any VAT\)/);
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

await check("webhooks renew, cancel at period end, and do not extend a failed payment", async () => {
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
  assert.equal(db.rows[0].status, "valid");
  const untilEnd = await worker.fetch(new Request(CANON + "/api/verify/" + subId), env);
  assert.equal((await untilEnd.json()).valid, true);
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

console.log("\n" + passed + " subscription checks passed");
