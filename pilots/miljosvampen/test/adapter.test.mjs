// Runs the SACP verifier (verification/checker.js) against the adapter with mocked KV, catalog and Stripe.
// node pilots/miljosvampen/test/adapter.test.mjs
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { createSacpAdapter, TEST_SKU } from "../sacp-adapter.js";
import { runChecks, readCheckout } from "../../../verification/checker.js";
import { loadKey, publicJwk } from "../../../verification/crypto.js";

const catalog = JSON.parse(readFileSync(new URL("./catalog-snapshot.json", import.meta.url)));
const mem = new Map();
const kv = { async get(k, t) { const v = mem.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { mem.set(k, v); } };
const stripeCalls = [];
const sacp = createSacpAdapter({ kv, publicOrigin: "https://shop.example", getCatalog: async () => catalog, createStripeCheckout: async (p) => { stripeCalls.push(p); return { url: "https://checkout.stripe.com/c/pay/cs_test_x", sessionId: "cs_test_x" }; } });

const kp = await webcrypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const priv = await webcrypto.subtle.exportKey("jwk", kp.privateKey);
const key = await loadKey(JSON.stringify(priv), "agent");
const JWKS = "https://agentictradestandard.org/.well-known/jwks.json";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.href === JWKS) return new Response(JSON.stringify({ keys: [publicJwk(key.jwk)] }), { headers: { "content-type": "application/json" } });
  let res; try { res = await sacp.handle(new Request(url, init)); } catch (e) { console.log("HANDLE ERR", u.pathname, e.message); throw e; }
  return res || new Response("not found", { status: 404 });
};
const r = await runChecks({ host: "shop.example", testSku: TEST_SKU.id, agentKey: key, agentJwksUrl: JWKS });
console.log("verifier:", r.result, r.levels_passed.join(","), "shopping", r.shopping_check);
for (const t of r.tests) if (t.result !== "pass") console.log("  ", t.id, t.result, JSON.stringify(t.evidence || ""));
const pay = r.tests.find((t) => t.id === "PAY-1").evidence;
console.log("PAY-1 checkout", pay.checkout_id, pay.total, pay.handoff_url);
// The human (operator) completes the handoff; Stripe is mocked.
const form = new URLSearchParams({ name: "SACP Verifier", email: "verify@agentictradestandard.org", country: "SE", terms: "1", pay: "card" });
const h = await sacp.handle(new Request(pay.handoff_url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://shop.example" }, body: form }));
console.log("handoff ->", h.status, h.headers.get("location"), "stripe metadata", JSON.stringify(stripeCalls[0].metadata));
await sacp.markPaid({ sacpCheckoutId: pay.checkout_id, orderId: "ORD-TEST-1", amountOre: 1000, currency: "SEK" });
const back = await readCheckout("shop.example", pay.checkout_id, key, JWKS);
console.log("read back:", back.status, back.checkout.status, back.checkout.order.order_id, back.checkout.order.agent_reference.ref === pay.agent_reference.ref ? "agent_reference MATCH" : "agent_reference MISMATCH", back.checkout.terms_hash === pay.terms_hash ? "terms MATCH" : "terms MISMATCH");
// unsigned must fail, replay must fail
const un = await sacp.handle(new Request("https://shop.example/sacp/v1/checkout/" + pay.checkout_id, { headers: { "sacp-agent-id": "x" } }));
console.log("unsigned status:", un.status);
globalThis.fetch = realFetch;
