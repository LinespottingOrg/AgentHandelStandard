#!/usr/bin/env node
/**
 * Simulate the 1.00 USD SACP round trip against a shop.
 *
 *   node tools/simulate_roundtrip.mjs [shopUrl] [articleId]
 *
 * Defaults: https://shop.linespotting.com and SACP-TEST-USD-1.
 * SACP_TEST_AGENT_PRIVATE_JWK must be the test agent private JWK for a live run.
 * SACP_DISCOVERY_URL overrides discovery. SACP_ALLOW_PRIVATE_URLS=1 allows a local https host.
 * SACP_SIMULATION_MOCK=1 runs an in-process shop and does not use the network or charge money.
 *
 * Each step is one JSON line. The last line is the summary.
 */
import { readPrivateJwk, runRoundTrip, TEST_ARTICLE_ID } from "../sacp_registration.mjs";

const shopUrl = process.argv[2] || process.env.SACP_SHOP_URL || "https://shop.linespotting.com";
const article = process.argv[3] || process.env.SACP_TEST_ARTICLE || TEST_ARTICLE_ID;
const discoveryUrl = process.env.SACP_DISCOVERY_URL || "";
const mock = process.env.SACP_SIMULATION_MOCK === "1";

function log(entry) {
  console.log(JSON.stringify(entry));
}

async function privateJwk() {
  const configured = readPrivateJwk(process.env.SACP_TEST_AGENT_PRIVATE_JWK || "");
  if (configured) return configured;
  if (!mock) return null;
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  jwk.kid = "simulation-test-kid";
  jwk.use = "sig";
  jwk.alg = "EdDSA";
  return jwk;
}

function mockFetch() {
  const origin = new URL(shopUrl).origin;
  let captured = false;
  return async (url, init) => {
    const path = new URL(url).pathname;
    const method = (init && init.method) || "GET";
    const json = (body, status = 200) => new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
    if (path.endsWith("/.well-known/sacp.json")) {
      return json({
        protocol: "sacp",
        version: "1.5.0-draft",
        endpoints: {
          catalog_product: "/sacp/v1/catalog/product/{id}",
          checkout_prepare: "/sacp/v1/checkout/prepare",
          checkout_confirm: "/sacp/v1/checkout/{checkout_id}/confirm",
          checkout_capture: "/sacp/v1/checkout/{checkout_id}/capture",
          returns_create: "/sacp/v1/returns",
        },
      });
    }
    if (path === "/sacp/v1/catalog/product/" + encodeURIComponent(article) || path.endsWith("/" + article)) {
      return json({ id: article, name: "SACP verification test item", price: { amount: "1.00", currency: "USD" } });
    }
    if (path === "/sacp/v1/checkout/prepare" && method === "POST") {
      return json({
        checkout_id: "co_simulation",
        status: "ready_to_confirm",
        total: { amount: "1.00", currency: "USD" },
      }, 201);
    }
    if (path === "/sacp/v1/checkout/co_simulation/confirm" && method === "POST") {
      return json({
        checkout_id: "co_simulation",
        status: "confirmed",
        order_id: "ord_simulation",
        order: { order_id: "ord_simulation", status: "authorized" },
        payment: { provider: "test", status: "authorized" },
        total: { amount: "1.00", currency: "USD" },
      });
    }
    if (path === "/sacp/v1/checkout/co_simulation/capture" && method === "POST") {
      captured = true;
      return json({
        checkout_id: "co_simulation",
        status: "confirmed",
        order_id: "ord_simulation",
        order: { order_id: "ord_simulation", status: "paid" },
        payment: { provider: "test", status: "captured" },
        total: { amount: "1.00", currency: "USD" },
      });
    }
    if (path === "/sacp/v1/returns" && method === "POST") {
      if (!captured) {
        return json({
          title: "Checkout state conflict",
          status: 409,
          code: "checkout_state_conflict",
          detail: "Capture the payment before refunding this test purchase. This refusal is not a refund.",
        }, 409);
      }
      return json({
        return_id: "ret_simulation",
        refund_id: "re_simulation",
        status: "refunded",
        order_id: "ord_simulation",
        amount: { amount: "1.00", currency: "USD" },
      });
    }
    return json({ type: "about:blank", title: "Not found", status: 404, detail: "No mock for " + origin + path }, 404);
  };
}

const key = await privateJwk();
const result = await runRoundTrip({
  shopUrl,
  discoveryUrl: discoveryUrl || undefined,
  testArticleId: article,
  privateJwk: key,
  allowPrivate: process.env.SACP_ALLOW_PRIVATE_URLS === "1",
  fetchImpl: mock ? mockFetch() : fetch,
  onStep: log,
});
log({
  event: "simulation_done",
  ok: result.ok,
  shop_url: shopUrl,
  test_article_id: article,
  failing_step: result.failing_step || null,
  error_message: result.error_message || null,
  order_id: result.order_id || null,
  refund_id: result.refund_id || null,
  mock,
});
process.exit(result.ok ? 0 : 1);
