/**
 * Checkout endpoints must reject JSON POST with a 4xx JSON error, never 500.
 * Valid form POST behavior is covered by tools/test_subscription.mjs.
 * Run: node tools/test_checkout_json.mjs
 */
import assert from "node:assert/strict";
import worker from "../worker.js";

const CANON = "https://standardagentcommerceprotocol.org";

const env = {
  ASSETS: {
    fetch: async () => new Response("page", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
  },
};

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

await check("JSON POST to checkout endpoints returns 4xx JSON, never 500", async () => {
  for (const path of ["/api/plugins/checkout", "/api/verification/checkout", "/api/verification/paypal/checkout"]) {
    const response = await worker.fetch(new Request(CANON + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ product: "wordpress", shop_name: "Json Shop", shop_url: "https://json.example" }),
    }), env);
    assert.ok(response.status === 400 || response.status === 415, path + " status " + response.status);
    assert.notEqual(response.status, 500, path);
    assert.match(response.headers.get("content-type") || "", /json/);
    const body = await response.json();
    assert.equal(typeof body, "object");
    assert.match(String(body.detail || body.error || body.title || ""), /form/i);
  }
});

console.log("\n" + passed + " checkout JSON checks passed");
