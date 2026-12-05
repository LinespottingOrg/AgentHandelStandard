// Automated SACP conformance check and 1 USD shopping check, run by the verification agent.
// Money never moves: checkout stays human_handoff (the handoff URL is recorded, never opened),
// unless the shop advertises a test mandate, which this version does not use. No card data.
import { ORIGIN, CANONICAL_HOST } from "./config.js";
import { signRequest } from "./crypto.js";

export const AGENT_ID = "agent:sacp-verifier";
const MAX_BYTES = 1048576;
const LEVELS = ["discovery", "rest-core", "rest-checkout", "rest-enterprise"];

export function validHost(h) {
  h = String(h || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h)) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|arpa|example|test|invalid|onion)$/.test(h)) return null;
  return h;
}

async function call(host, path, { method = "GET", headers = {}, body, key, sign = false, origin } = {}) {
  const url = "https://" + host + path;
  let h = { Accept: "application/json", "User-Agent": "SACP-Verifier/1.3 (+" + ORIGIN + "/verification/)", ...headers };
  if (body !== undefined && !h["Content-Type"]) h["Content-Type"] = "application/json";
  if (origin) h.Origin = origin;
  if (sign && key) h = await signRequest(key, { method, url, headers: h, body });
  const t0 = Date.now();
  let res;
  try {
    res = await fetch(url, { method, headers: h, body, redirect: "manual", signal: AbortSignal.timeout(15000) });
  } catch (e) {
    return { ok: false, status: 0, error: String(e && e.message || e).slice(0, 200), ms: Date.now() - t0, url };
  }
  const buf = await res.arrayBuffer();
  const text = new TextDecoder().decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf);
  let json = null;
  try { json = JSON.parse(text); } catch {}
  const hdr = {};
  for (const n of ["content-type", "strict-transport-security", "etag", "sacp-version", "access-control-allow-origin", "retry-after", "location"]) {
    const v = res.headers.get(n);
    if (v) hdr[n] = v.slice(0, 300);
  }
  return { ok: res.ok, status: res.status, json, headers: hdr, ms: Date.now() - t0, url, size: buf.byteLength };
}

// "About 1 USD": the test product price in the shop currency.
export const TEST_PRICE = { USD: 1, EUR: 1, GBP: 1, CHF: 1, SEK: 10, NOK: 10, DKK: 7 };
export const isTestPrice = (m) => !!m && TEST_PRICE[m.currency] !== undefined && Number(m.amount) === TEST_PRICE[m.currency];
const isMoney = (m) => m && typeof m.amount === "string" && /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(m.amount) && /^[A-Z]{3}$/.test(m.currency || "");
const isProblem = (r) => r && /application\/problem\+json/.test(r.headers["content-type"] || "") && r.json && r.json.type && r.json.title && r.json.status;
const fill = (tpl, id) => tpl.replace("{id}", encodeURIComponent(id)).replace("{checkout_id}", encodeURIComponent(id));

export async function runChecks({ host, testSku, agentKey, agentJwksUrl, basic = false }) {
  const tests = [];
  const add = (id, level, keyword, pass, detail, evidence) => tests.push({ id, level, keyword, result: pass === null ? "not_tested" : pass ? "pass" : "fail", detail, evidence });
  const lane = (phase, mode) => ({ "SACP-Agent-Id": AGENT_ID, "SACP-Agent-Phase": phase, ...(mode ? { "SACP-Checkout-Mode": mode } : {}), "SACP-Version": "1", ...(agentJwksUrl ? { "Signature-Agent": '"' + agentJwksUrl + '"' } : {}) });
  const agentBody = (phase, mode) => ({ id: AGENT_ID, name: "SACP Verifier (" + CANONICAL_HOST + ")", agent_phase: phase, ...(mode ? { checkout_mode: mode } : {}) });

  // ---- discovery
  let disc = null, dr = null;
  for (const p of ["/.well-known/sacp.json", "/.well-known/sacp", "/.well-known/agent-commerce"]) {
    dr = await call(host, p);
    if (dr.ok && dr.json) { disc = dr.json; break; }
  }
  const dOk = !!(disc && disc.protocol === "sacp" && /^1\.[0-9]+\.[0-9]+(-draft)?$/.test(disc.version || "") && Array.isArray(disc.capabilities) && disc.endpoints && typeof disc.endpoints === "object" && Object.values(disc.endpoints).every((v) => typeof v === "string" && v.startsWith("/")));
  add("D-1", "discovery", "MUST", dOk, "HTTPS discovery document at /.well-known/sacp.json (or alias) with protocol sacp, a 1.x version, capabilities and relative endpoints.", { url: dr && dr.url, status: dr && dr.status });
  const hsts = (dr && dr.headers && dr.headers["strict-transport-security"]) || "";
  const maxAge = Number((hsts.match(/max-age=(\d+)/) || [])[1] || 0);
  add("T-2", "rest-core", "MUST", maxAge >= 31536000, "HSTS max-age of at least 31536000.", { hsts });
  if (!dOk) return summarise(tests, null, disc, null, basic);
  const caps = new Set(disc.capabilities);
  const ep = disc.endpoints;
  const rest = (disc.extensions && disc.extensions.rest) || {};
  const advertised = LEVELS.includes(rest.level) ? rest.level : (caps.has("rest.profile") ? "rest-core" : "discovery");
  const want = LEVELS.indexOf(advertised);
  const SG = want >= 3 ? { key: agentKey, sign: true } : {};

  // ---- rest-core: catalog and the 1 USD shopping check
  let product = null;
  if (ep.catalog_search) {
    const body = JSON.stringify({ agent: agentBody("shopping"), query: testSku || "", limit: 1 });
    const r = await call(host, ep.catalog_search, { method: "POST", headers: lane("shopping"), body, ...SG });
    const ok = r.status === 200 && r.json && Array.isArray(r.json.items) && "next_cursor" in r.json && (r.json.next_cursor === null || typeof r.json.next_cursor === "string");
    add("P-1", "rest-core", "MUST", ok, "catalog/search answers a ProductList with items and next_cursor (null on the last page), honouring limit.", { status: r.status, items: r.json && Array.isArray(r.json.items) ? r.json.items.length : null });
    add("F-1", "rest-core", "MUST", ok ? r.json.items.every((p) => isMoney(p.price)) : false, "Money is an object with a decimal string amount and an ISO 4217 currency.", null);
    const r415 = await call(host, ep.catalog_search, { method: "POST", headers: { ...lane("shopping"), "Content-Type": "text/plain" }, body: "query=x", ...SG });
    add("T-3", "rest-core", "MUST", r415.status === 415, "A body that is not application/json is answered with 415.", { status: r415.status });
    if (caps.has("agent.lane")) {
      const rn = await call(host, ep.catalog_search, { method: "POST", headers: { "SACP-Version": "1" }, body: JSON.stringify({ query: "", limit: 1 }) });
      add("A-1", "rest-core", "MUST", rn.status >= 400 && rn.status < 500 && isProblem(rn), "A shopping call without the agent lane declaration is refused with problem+json.", { status: rn.status });
    } else add("A-1", "rest-core", "MUST", false, "The discovery document does not advertise agent.lane, which rest-core requires.", null);
  } else add("P-1", "rest-core", "MUST", false, "No catalog_search endpoint in the discovery document.", null);
  if (ep.catalog_product && testSku) {
    const r = await call(host, fill(ep.catalog_product, testSku), { headers: lane("shopping"), ...SG });
    product = r.status === 200 && r.json ? r.json : null;
    const one = product && isMoney(product.price) && isTestPrice(product.price);
    add("U-1", "rest-core", "MUST", !!one, "Shopping check: the shop's test product costs about 1 USD (1.00 USD, EUR, GBP or CHF, 10.00 SEK or NOK, 7.00 DKK) and has a valid Product shape.", { status: r.status, price: product && product.price, availability: product && product.availability });
    const v2 = await call(host, fill(ep.catalog_product, testSku), { headers: { ...lane("shopping"), "SACP-Version": "99" }, ...SG });
    add("V-2", "rest-core", "MUST", v2.status === 400 && isProblem(v2) && (v2.json.code === "version_unsupported" || /version_unsupported/.test(v2.json.type || "")), "An unserved SACP-Version is answered 400 version_unsupported.", { status: v2.status, code: v2.json && v2.json.code });
    const nf = await call(host, fill(ep.catalog_product, "sacp-verifier-missing-" + Date.now()), { headers: lane("shopping"), ...SG });
    add("E-1", "rest-core", "MUST", nf.status >= 400 && isProblem(nf), "Errors are application/problem+json with type, title and status.", { status: nf.status, content_type: nf.headers && nf.headers["content-type"] });
  } else add("U-1", "rest-core", "MUST", basic && !testSku ? null : false, testSku ? "No catalog_product endpoint in the discovery document." : (basic ? "The free check does not look up a 1 USD test product." : "No 1 USD test SKU was given in the order."), null);
  add("R-1", "rest-core", "MUST", null, "Rate limiting (429 with Retry-After) is not provoked by the automated check.", null);

  if (basic) return summarise(tests, advertised, disc, product, true);
  // ---- rest-checkout: human handoff, signed. Nothing is paid by the automated run.
  let checkout = null;
  if (want >= 2) {
    if (ep.checkout_prepare) {
      const body = JSON.stringify({ agent: agentBody("checkout", "human_handoff"), items: [{ id: testSku || "", qty: 1 }], payment_handoff: (disc.payment_handoff || [])[0] });
      const unsigned = await call(host, ep.checkout_prepare, { method: "POST", headers: { ...lane("checkout", "human_handoff"), "Idempotency-Key": '"' + crypto.randomUUID() + '"' }, body });
      add("S-1", "rest-checkout", "MUST", unsigned.status === 401 && isProblem(unsigned), "An unsigned checkout call is refused with 401.", { status: unsigned.status });
      const opt = await call(host, ep.checkout_prepare, { method: "OPTIONS", origin: "https://attacker.invalid", headers: { "Access-Control-Request-Method": "POST" } });
      add("T-4", "rest-checkout", "MUST NOT", (opt.headers || {})["access-control-allow-origin"] !== "*", "Checkout endpoints do not answer with wildcard CORS.", { acao: (opt.headers || {})["access-control-allow-origin"] || null });
      const idem = '"' + crypto.randomUUID() + '"';
      const h = { ...lane("checkout", "human_handoff"), "Idempotency-Key": idem };
      const r = await call(host, ep.checkout_prepare, { method: "POST", headers: h, body, key: agentKey, sign: true });
      checkout = (r.status === 200 || r.status === 201) && r.json ? r.json : null;
      const okShape = checkout && checkout.checkout_id && checkout.status === "awaiting_human" && checkout.handoff && /^https:\/\//.test(checkout.handoff.url || "") && checkout.agent_reference;
      add("C-0", "rest-checkout", "MUST", !!okShape, "A signed prepare for the 1 USD product returns a checkout awaiting_human with an https handoff URL and agent_reference. The handoff is not opened.", { status: r.status, checkout_status: checkout && checkout.status, problem: r.json && r.json.code });
      add("C-1", "rest-checkout", "MUST", !!(r.headers && /^"/.test(r.headers.etag || "")), "Checkout answers carry a strong ETag.", { etag: r.headers && r.headers.etag });
      add("C-5", "rest-checkout", "MUST", !!(checkout && checkout.agent_reference && checkout.agent_reference.ref), "agent_reference is present on the checkout answer.", null);
      const again = await call(host, ep.checkout_prepare, { method: "POST", headers: h, body, key: agentKey, sign: true });
      add("I-2", "rest-checkout", "MUST", !!(checkout && again.json && again.json.checkout_id === checkout.checkout_id), "The same Idempotency-Key and body replay the stored answer.", { status: again.status });
      if (checkout && checkout.checkout_id && ep.checkout_status) {
        const st = await call(host, fill(ep.checkout_status, checkout.checkout_id), { headers: lane("checkout", "human_handoff"), key: agentKey, sign: true });
        add("C-4", "rest-checkout", "MUST", st.status === 200 && st.json && st.json.checkout_id === checkout.checkout_id, "The creating agent can read its checkout.", { status: st.status });
      }
      if (checkout && checkout.checkout_id && ep.checkout_cancel) {
        const cb = JSON.stringify({ agent: agentBody("checkout", "human_handoff"), reason: "sacp verification test" });
        const c = await call(host, fill(ep.checkout_cancel, checkout.checkout_id), { method: "POST", headers: { ...lane("checkout", "human_handoff"), "Idempotency-Key": '"' + crypto.randomUUID() + '"' }, body: cb, key: agentKey, sign: true });
        add("C-6", "rest-checkout", "SHOULD", c.status === 200 || c.status === 204, "The test checkout is cancelled so no order is left open.", { status: c.status });
      }
      // A fresh checkout for the payment check. It stays open; an operator pays it through the handoff.
      let pay = null;
      if (okShape) {
        const pr = await call(host, ep.checkout_prepare, { method: "POST", headers: { ...lane("checkout", "human_handoff"), "Idempotency-Key": '"' + crypto.randomUUID() + '"' }, body, key: agentKey, sign: true });
        pay = (pr.status === 200 || pr.status === 201) && pr.json && pr.json.checkout_id ? pr.json : null;
      }
      add("PAY-1", "payment", "MANUAL", null, "Payment check: this open 1 USD checkout is paid by card through the shop's own checkout with the verification payment method (manual step by an operator, no card data stored). Then the order status, amount, currency, VAT, terms hash, receipt email and agent_reference are recorded as evidence.", pay ? { checkout_id: pay.checkout_id, handoff_type: pay.handoff && pay.handoff.type, handoff_url: pay.handoff && pay.handoff.url, expires_at: pay.expires_at || null, total: pay.total || null, terms_hash: pay.terms_hash || null, agent_reference: pay.agent_reference || null } : null);
    } else add("C-0", "rest-checkout", "MUST", false, "rest-checkout is advertised but there is no checkout_prepare endpoint.", null);
  }
  if (want >= 3 && ep.catalog_search) {
    const r = await call(host, ep.catalog_search, { method: "POST", headers: lane("shopping"), body: JSON.stringify({ agent: agentBody("shopping"), query: "", limit: 1 }) });
    add("X-1", "rest-enterprise", "MUST", r.status === 401, "An unsigned shopping call is refused at rest-enterprise.", { status: r.status });
    add("X-2", "rest-enterprise", "MUST", null, "Signed webhooks, key rotation and audit ids need a manual review; rest-enterprise is not certified by the automated check.", null);
  }
  return summarise(tests, advertised, disc, product);
}

function summarise(tests, advertised, disc, product, basic = false) {
  const failedMust = (lvl) => tests.some((t) => t.level === lvl && t.result === "fail" && t.keyword !== "SHOULD");
  const levels = [];
  if (!failedMust("discovery") && disc) levels.push("discovery");
  if (levels.length && advertised && LEVELS.indexOf(advertised) >= 1 && !failedMust("rest-core")) levels.push("rest-core");
  if (levels.includes("rest-core") && LEVELS.indexOf(advertised) >= 2 && !failedMust("rest-checkout") && tests.some((t) => t.id === "C-0" && t.result === "pass")) levels.push("rest-checkout");
  // rest-enterprise is never certified automatically.
  const shoppingCheck = tests.some((t) => t.id === "U-1" && t.result === "pass");
  const want = advertised ? LEVELS.indexOf(advertised) : -1;
  const pass = basic ? levels.includes("discovery") && (want < 1 || levels.includes("rest-core")) : levels.includes("rest-core") && shoppingCheck && (want < 2 || levels.includes("rest-checkout"));
  return {
    result: pass ? "pass" : "fail",
    mode: basic ? "basic" : "full",
    advertised_level: advertised,
    levels_passed: levels,
    shopping_check: shoppingCheck ? "pass" : (tests.some((t) => t.id === "U-1" && t.result === "fail") ? "fail" : "not_tested"),
    shop_version: disc && disc.version || null,
    test_product: product ? { id: product.id, price: product.price } : null,
    tests,
  };
}

// Read a checkout back through the shop's SACP API (signed), for the payment check evidence.
export async function readCheckout(host, checkoutId, agentKey, agentJwksUrl) {
  let disc = null;
  for (const p of ["/.well-known/sacp.json", "/.well-known/sacp", "/.well-known/agent-commerce"]) {
    const r = await call(host, p);
    if (r.ok && r.json) { disc = r.json; break; }
  }
  if (!disc || !disc.endpoints || !disc.endpoints.checkout_status) return { ok: false, error: "no checkout_status endpoint" };
  const headers = { "SACP-Agent-Id": AGENT_ID, "SACP-Agent-Phase": "checkout", "SACP-Checkout-Mode": "human_handoff", "SACP-Version": "1", ...(agentJwksUrl ? { "Signature-Agent": '"' + agentJwksUrl + '"' } : {}) };
  const r = await call(host, fill(disc.endpoints.checkout_status, checkoutId), { headers, key: agentKey, sign: true });
  return { ok: r.status === 200 && !!r.json, status: r.status, checkout: r.json };
}
