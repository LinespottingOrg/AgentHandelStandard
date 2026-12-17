/**
 * Host redirects for the canonical Standard Agent Commerce Protocol origin.
 * Run: node tools/test_redirects.mjs
 */
import assert from "node:assert/strict";
import worker from "../worker.js";

const CANON = "standardagentcommerceprotocol.org";
const ALIASES = [
  "agentictradestandard.org",
  "www.agentictradestandard.org",
  "agentictradestandard.com",
  "www.agentictradestandard.com",
  "agenttradestandard.org",
  "www.agenttradestandard.org",
  "www.standardagentcommerceprotocol.org",
  "standardagentcommerceprotocol.com",
  "www.standardagentcommerceprotocol.com",
  "sacp.linespotting.com",
];

const env = {
  ASSETS: {
    fetch: async () => new Response("page", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
  },
};

function location(response) {
  return response.headers.get("location");
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

for (const host of ALIASES) {
  await check(`301 ${host} keeps path and query`, async () => {
    const response = await worker.fetch(new Request(`https://${host}/spec/?lang=en&x=1`), env);
    assert.equal(response.status, 301);
    assert.equal(location(response), `https://${CANON}/spec/?lang=en&x=1`);
  });
  await check(`301 HEAD ${host}`, async () => {
    const response = await worker.fetch(new Request(`https://${host}/api/`, { method: "HEAD" }), env);
    assert.equal(response.status, 301);
    assert.equal(location(response), `https://${CANON}/api/`);
  });
  await check(`POST /api/stripe/webhook stays on ${host}`, async () => {
    const response = await worker.fetch(new Request(`https://${host}/api/stripe/webhook`, { method: "POST", body: "{}" }), env);
    assert.notEqual(response.status, 301);
    assert.equal(location(response), null);
    assert.equal(response.status, 400);
  });
}

await check(`200 on ${CANON}`, async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/spec/?lang=en&x=1`), env);
  assert.equal(response.status, 200);
  assert.equal(location(response), null);
  assert.equal(await response.text(), "page");
});

await check(`200 on ${CANON} root`, async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/`), env);
  assert.equal(response.status, 200);
});

await check("POST webhook stays on the canonical host", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/api/stripe/webhook`, { method: "POST", body: "{}" }), env);
  assert.equal(response.status, 400);
  assert.equal(location(response), null);
});

await check("alias /sv/ keeps the path on the canonical host", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/sv/api/?x=1"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/sv/api/?x=1`);
});

await check("canonical /sv/ 301s to the Swedish host", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/sv/api/?x=1`), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/sv/api/?x=1");
});

await check("www Swedish /sv/ stays on the Swedish host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/sv/tos/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/sv/tos/");
});

await check("www Swedish other paths go to the canonical host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/spec/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/spec/`);
});

await check("www Swedish /verification/ stays on the Swedish host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/verification/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/verification/");
});

await check("www Swedish partner guide stays on the Swedish host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/verification/guide/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/verification/guide/");
});

await check("POST /api/upgrade/checkout is not redirected", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/api/upgrade/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }), env);
  assert.notEqual(response.status, 301);
  assert.equal(location(response), null);
});

await check("POST /api/paypal/webhook is not redirected", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/api/paypal/webhook", { method: "POST", body: "{}" }), env);
  assert.notEqual(response.status, 301);
  assert.equal(location(response), null);
  assert.equal(response.status, 404);
});

await check("POST /api/admin/paypal/ensure-plan is not redirected", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/api/admin/paypal/ensure-plan?env=sandbox", { method: "POST" }), env);
  assert.notEqual(response.status, 301);
  assert.equal(location(response), null);
  assert.equal(response.status, 401);
});

await check("POST to an alias page still 301s", async () => {
  const response = await worker.fetch(new Request("https://agentictradestandard.org/spec/", { method: "POST", body: "x" }), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/spec/`);
});

for (const host of ALIASES) {
  await check(`/api/shop/* is not redirected on ${host}`, async () => {
    for (const [method, path] of [["POST", "/api/shop/checkout"], ["GET", "/api/shop/test-item"], ["GET", "/api/shop/session/x"]]) {
      const response = await worker.fetch(new Request(`https://${host}${path}`, { method, body: method === "POST" ? "{}" : undefined }), env);
      assert.notEqual(response.status, 301, `${method} ${path}`);
      assert.equal(location(response), null);
    }
  });
}

console.log(`\n${passed} redirect checks passed`);
