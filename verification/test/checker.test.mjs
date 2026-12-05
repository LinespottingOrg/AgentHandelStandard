// Runs the checker against an in-memory conformant SACP shop (rest-checkout) and a broken one.
import { runChecks } from "../checker.js";
import { loadKey } from "../crypto.js";
import { webcrypto } from "node:crypto";
const kp = await webcrypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const jwk = await webcrypto.subtle.exportKey("jwk", kp.privateKey);
const key = await loadKey(JSON.stringify(jwk), "agent");
const problem = (status, code) => new Response(JSON.stringify({ type: "https://agenthandelstandard.se/api/#err-" + code, title: code, status, code, trace_id: "t1" }), { status, headers: { "content-type": "application/problem+json" } });
const ok = (o, h = {}) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json", ...h } });
const store = new Map();
function shop(broken) {
  return async (url, init = {}) => {
    const u = new URL(url); const p = u.pathname; const m = init.method || "GET"; const h = init.headers || {};
    const hsts = { "strict-transport-security": "max-age=31536000" };
    if (p === "/.well-known/sacp.json") return ok({ protocol: "sacp", version: "1.3.0-draft", capabilities: ["catalog.search", "catalog.product", "checkout.handoff", "agent.lane", "rest.profile"], endpoints: { catalog_search: "/v1/catalog/search", catalog_product: "/v1/catalog/product/{id}", checkout_prepare: "/v1/checkout/prepare", checkout_status: "/v1/checkout/{checkout_id}", checkout_cancel: "/v1/checkout/{checkout_id}/cancel" }, payment_handoff: ["card"], extensions: { rest: { profile: "1.3", level: "rest-checkout" } } }, hsts);
    if (h["SACP-Version"] === "99") return problem(400, "version_unsupported");
    if (m === "OPTIONS") return new Response(null, { status: 204 });
    if (m === "POST" && h["Content-Type"] !== "application/json") return problem(415, "unsupported_media_type");
    if (!h["SACP-Agent-Id"]) return problem(400, "agent_lane_required");
    if (p === "/v1/catalog/search") return ok({ items: [{ id: "TEST-1USD", name: "Test", price: { amount: broken ? 1 : "1.00", currency: "USD" }, availability: "in_stock" }], next_cursor: null });
    if (p === "/v1/catalog/product/TEST-1USD") return ok({ id: "TEST-1USD", name: "Test", price: { amount: "1.00", currency: "USD" }, availability: "in_stock" });
    if (p.startsWith("/v1/catalog/product/")) return problem(404, "not_found");
    if (p.startsWith("/v1/checkout")) {
      if (!h["Signature"] || !h["Signature-Input"] || !h["Content-Digest"] && m === "POST") return problem(401, "signature_required");
      if (p === "/v1/checkout/prepare") {
        const k = h["Idempotency-Key"];
        if (!store.has(k)) store.set(k, "co_" + store.size);
        const id = store.get(k);
        return ok({ checkout_id: id, status: "awaiting_human", terms_hash: "sha256:" + "0".repeat(64), handoff: { type: "card", url: "https://shop.example/pay/" + id }, agent_reference: { key_id: key.kid, checkout_id: id, ref: key.kid + "/-/" + id } }, { etag: '"v1"' });
      }
      if (p.endsWith("/cancel")) return ok({ checkout_id: p.split("/")[3], status: "cancelled" });
      return ok({ checkout_id: p.split("/")[3], status: "awaiting_human" });
    }
    return problem(404, "not_found");
  };
}
for (const broken of [false, true]) {
  globalThis.fetch = shop(broken);
  const r = await runChecks({ host: "shop.example.com", testSku: "TEST-1USD", agentKey: key, agentJwksUrl: "https://agentictradestandard.org/.well-known/jwks.json" });
  console.log(broken ? "BROKEN" : "CONFORMANT", r.result, r.levels_passed.join(","), r.shopping_check, r.tests.filter((t) => t.result !== "pass").map((t) => t.id + ":" + t.result).join(" "));
}
