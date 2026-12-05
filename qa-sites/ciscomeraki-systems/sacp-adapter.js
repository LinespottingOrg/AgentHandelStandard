// SACP adapter for a shop Worker (generic copy of pilots/miljosvampen/sacp-adapter.js in
// LinespottingOrg/AgentHandelStandard, English handoff, any currency). SACP 1.3.0-draft, rest-checkout.
// Drop-in ES module with no dependencies. It adds the SACP discovery document, a catalog, a signed checkout
// with human handoff to the existing Stripe Checkout, status and cancel. It never touches card data:
// the buyer pays on Stripe's page. Agent requests on checkout are verified with RFC 9421 (Ed25519).
//
//   import { createSacpAdapter } from "./sacp-adapter.js";
//   const sacp = createSacpAdapter({ ...see README... });
//   export default { async fetch(req, env, ctx) { return (await sacp.handle(req, env, ctx)) || existingFetch(req, env, ctx); } };

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const money = (ore, currency = "SEK") => ({ amount: (Math.round(ore) / 100).toFixed(2), currency });
const rid = (p) => p + [...crypto.getRandomValues(new Uint8Array(10))].map((b) => "0123456789abcdefghjkmnpqrstvwxyz"[b & 31]).join("");
const escHtml = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const TEST_SKU = { id: "SACP-TEST-10SEK", name: "SACP verifieringsprodukt (test, ingen leverans)", priceOre: 1000, freeShipping: true, digital: true };

export function createSacpAdapter(cfg) {
  const C = {
    prefix: "/sacp/v1",
    shopName: "Shop",
    seller: { legal_name: null, org_number: null, vat_number: null, country: null },
    currency: "SEK",
    vatRatePct: 25,
    termsUrl: null,
    termsText: null, // optional: the full terms text; its SHA-256 is the terms_hash
    successPath: "/",
    checkoutTtlSec: 3600,
    payCountries: ["SE", "DK", "FI", "NO"],
    // Agent keys: JWKS URLs that may sign checkout calls. "*" allows any https JWKS named in Signature-Agent.
    trustedAgentJwks: ["https://agentictradestandard.org/.well-known/jwks.json"],
    invoice: { enabled: false },
    includeTestSku: false,
    testProductId: null,       // id of the shop's own ~1 USD test product, advertised in discovery
    shippingAtHandoff: false,  // true: shipping is computed by the shop's own checkout after the handoff
    defaultCountry: "SE",
    handoffLabel: "Pay by card",
    singleItem: false,         // true: one item, quantity 1, per checkout
    ...cfg,
  };
  if (!C.kv) throw new Error("sacp adapter: kv binding required");
  const money = (ore, currency = C.currency) => ({ amount: (Math.round(ore) / 100).toFixed(2), currency });
  if (typeof C.getCatalog !== "function" || typeof C.createStripeCheckout !== "function") throw new Error("sacp adapter: getCatalog and createStripeCheckout are required");

  const HSTS = { "strict-transport-security": "max-age=31536000; includeSubDomains" };
  const baseHeaders = { "sacp-version": "1", "x-content-type-options": "nosniff", "cache-control": "no-store", ...HSTS };
  const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", ...baseHeaders, ...h } });
  const problem = (status, code, detail, h = {}) => json({ type: "https://agenthandelstandard.se/api/#err-" + code, title: code.replace(/_/g, " "), status, code, detail, trace_id: crypto.randomUUID() }, status, { "content-type": "application/problem+json", ...h });
  const successUrl = (origin) => (/^https:\/\//.test(C.successPath) ? C.successPath : origin + C.successPath);
  const termsHash = async () => "sha256:" + hex(await sha256(C.termsText || C.termsUrl));

  // ---------- catalog
  async function products(origin) {
    const cat = await C.getCatalog();
    const out = [];
    for (const [brandId, brand] of Object.entries((cat && cat.brands) || {})) {
      for (const s of Object.values(brand.skus || {})) {
        out.push({
          id: s.id, name: s.name, brand: brand.name, description: s.line || s.packNote || undefined,
          price: money(s.priceOre, C.currency), tax_included: true, vat_rate_pct: C.vatRatePct,
          availability: s.inStock === false || s.stock === 0 ? "out_of_stock" : "in_stock",
          images: s.imageUrl ? [s.imageUrl] : [],
          url: s.url || undefined, sacp_test_product: s.sacpTest || undefined, digital: s.digital || undefined,
          shipping: s.digital ? { free: true, none: true } : C.shippingAtHandoff ? { quoted: "at_handoff" } : s.freeShipping ? { free: true } : { by_country: Object.fromEntries(Object.entries(s.shippingByCountry || {}).map(([k, v]) => [k, money(v, C.currency)])) },
          prices_by_country: s.priceByCountry ? Object.fromEntries(Object.entries(s.priceByCountry).map(([k, v]) => [k, money(v, C.currency)])) : undefined,
          _brand: brandId,
        });
      }
    }
    if (C.includeTestSku && !out.some((p) => p.id === TEST_SKU.id)) {
      out.push({ id: TEST_SKU.id, name: TEST_SKU.name, description: "Test product for SACP verification. No delivery. Not for sale to consumers.", price: money(TEST_SKU.priceOre, C.currency), tax_included: true, vat_rate_pct: C.vatRatePct, availability: "in_stock", images: [], shipping: { free: true, none: true }, sacp_test_product: true, _brand: C.testSkuBrand || "miljo" });
    }
    return out;
  }
  const publicProduct = ({ _brand, ...p }) => p;

  // ---------- RFC 9421 verification (Ed25519, tag sacp-1)
  function parseDict(v) {
    const out = {};
    for (const part of String(v || "").split(/,(?=\s*[a-zA-Z0-9_-]+=)/)) {
      const i = part.indexOf("=");
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
  }
  async function jwksFor(url) {
    const key = "jwks:" + url;
    const cached = await C.kv.get(key, "json");
    if (cached) return cached;
    const r = await fetch(url, { headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error("jwks " + r.status);
    const j = await r.json();
    await C.kv.put(key, JSON.stringify(j), { expirationTtl: 3600 });
    return j;
  }
  async function verifySignature(request, url, bodyText) {
    const inp = parseDict(request.headers.get("signature-input"));
    const sigs = parseDict(request.headers.get("signature"));
    const label = Object.keys(inp).find((l) => /tag="sacp-1"/.test(inp[l]) && sigs[l]);
    if (!label) return { ok: false, code: "signature_required" };
    const params = inp[label];
    const comps = (params.match(/^\(([^)]*)\)/) || [])[1];
    if (comps == null) return { ok: false, code: "signature_invalid" };
    const names = comps.split(/\s+/).filter(Boolean).map((s) => s.replace(/"/g, ""));
    const p = Object.fromEntries([...params.matchAll(/;([a-z]+)=("([^"]*)"|\d+)/g)].map((m) => [m[1], m[3] !== undefined ? m[3] : Number(m[2])]));
    const t = Math.floor(Date.now() / 1000);
    if (!p.created || Math.abs(t - p.created) > 300 || (p.expires && p.expires < t) || !p.nonce || !p.keyid) return { ok: false, code: "signature_expired" };
    for (const need of ["@method", "@target-uri", "sacp-agent-id"]) if (!names.includes(need)) return { ok: false, code: "signature_invalid" };
    if (request.method === "POST") {
      for (const need of ["content-digest", "idempotency-key"]) if (!names.includes(need)) return { ok: false, code: "signature_invalid" };
      const want = "sha-256=:" + b64(await sha256(bodyText || "")) + ":";
      if (request.headers.get("content-digest") !== want) return { ok: false, code: "digest_mismatch" };
    }
    const lines = names.map((n) => {
      if (n === "@method") return `"@method": ${request.method.toUpperCase()}`;
      if (n === "@target-uri") return `"@target-uri": ${url.href}`;
      return `"${n}": ${request.headers.get(n) || ""}`;
    });
    lines.push(`"@signature-params": ${params}`);
    const jwksUrl = (request.headers.get("signature-agent") || "").replace(/^"|"$/g, "");
    const trusted = C.trustedAgentJwks.includes("*") ? /^https:\/\//.test(jwksUrl) : C.trustedAgentJwks.includes(jwksUrl);
    if (!trusted) return { ok: false, code: "agent_key_unknown" };
    let jwk;
    try { jwk = ((await jwksFor(jwksUrl)).keys || []).find((k) => k.kid === p.keyid && k.kty === "OKP" && k.crv === "Ed25519"); } catch { return { ok: false, code: "agent_key_unknown" }; }
    if (!jwk) return { ok: false, code: "agent_key_unknown" };
    const pub = await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: jwk.x }, { name: "Ed25519" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "Ed25519" }, pub, unb64((sigs[label].match(/^:(.*):$/) || [])[1] || ""), enc.encode(lines.join("\n")));
    if (!ok) return { ok: false, code: "signature_invalid" };
    const nk = "nonce:" + p.keyid + ":" + p.nonce;
    if (await C.kv.get(nk)) return { ok: false, code: "replay_detected" };
    await C.kv.put(nk, "1", { expirationTtl: 600 });
    return { ok: true, keyid: p.keyid, agent: request.headers.get("sacp-agent-id") };
  }

  // ---------- checkout state (KV)
  const getCo = (id) => C.kv.get("co:" + id, "json");
  const putCo = (co) => C.kv.put("co:" + co.checkout_id, JSON.stringify(co), { expirationTtl: 60 * 60 * 24 * 90 });
  const etag = (co) => '"' + co.checkout_id + "-" + co.rev + '"';
  const view = (co, origin) => ({
    checkout_id: co.checkout_id, status: co.status, created_at: co.created_at, expires_at: co.expires_at,
    items: co.items, subtotal: money(co.subtotal_ore), shipping: money(co.shipping_ore), total: money(co.total_ore), tax_included: true,
    vat: money(Math.round(co.total_ore - co.total_ore / (1 + C.vatRatePct / 100))), terms_url: C.termsUrl, terms_hash: co.terms_hash,
    handoff: co.status === "awaiting_human" ? { type: "card", url: origin + "/sacp/handoff/" + co.checkout_id, invoice: C.invoice.enabled } : undefined,
    agent_reference: co.agent_reference,
    order: co.order || undefined,
  });

  async function refreshFromOrder(co) {
    if (co.status !== "awaiting_human" && co.status !== "pending_payment") return co;
    if (typeof C.getOrder !== "function" || !(co.order_ref || co.session_id)) return co;
    try {
      const o = await C.getOrder(co.order_ref || co.session_id, co);
      if (o && o.paid) {
        co.status = "confirmed";
        co.order = { order_id: o.id || co.order_ref, status: "paid", paid_at: o.paidAt || nowIso(), total: money(o.amountOre != null ? o.amountOre : co.total_ore, o.currency || C.currency), payment_method: o.method || "card", agent_reference: co.agent_reference };
        co.rev++;
        await putCo(co);
      }
    } catch {}
    return co;
  }

  // Call from the Stripe webhook (checkout.session.completed) when metadata.sacp_checkout_id is set.
  async function markPaid({ sacpCheckoutId, orderId, amountOre, currency, method = "card" }) {
    const co = await getCo(sacpCheckoutId);
    if (!co || co.status === "cancelled") return false;
    co.status = "confirmed";
    co.order = { order_id: orderId, status: "paid", paid_at: nowIso(), total: money(amountOre != null ? amountOre : co.total_ore, currency || C.currency), payment_method: method, agent_reference: co.agent_reference };
    co.rev++;
    await putCo(co);
    return true;
  }

  function discovery() {
    const P = C.prefix;
    return {
      protocol: "sacp", version: "1.3.0-draft", name: C.shopName,
      seller: C.seller,
      capabilities: ["catalog.search", "catalog.product", "checkout.handoff", "checkout.status", "checkout.cancel", "agent.lane", "rest.profile"],
      endpoints: { catalog_search: P + "/catalog/search", catalog_product: P + "/catalog/product/{id}", checkout_prepare: P + "/checkout/prepare", checkout_status: P + "/checkout/{checkout_id}", checkout_cancel: P + "/checkout/{checkout_id}/cancel" },
      payment_handoff: ["card"].concat(C.invoice.enabled ? ["invoice"] : []),
      currencies: [C.currency], countries: C.payCountries,
      terms_url: C.termsUrl,
      test_product: C.testProductId || (C.includeTestSku ? TEST_SKU.id : undefined),
      extensions: { rest: { profile: "1.3", level: "rest-checkout", versions: ["1"] }, ...(C.invoice.enabled ? { public_sector: { invoice: true, purchase_order: true, org_number_required_for_invoice: true, peppol: false } } : {}), ...(C.extensions || {}) },
      ...(C.shippingAtHandoff ? { shipping: { quoted: "at_handoff" } } : {}),
    };
  }

  // ---------- handoff page (the human pays on Stripe; invoice for organisations)
  function handoffPage(co, origin, msg = "") {
    const items = co.items.map((i) => `<li>${escHtml(i.qty)} × ${escHtml(i.name)}: ${escHtml(money(i.unit_ore * i.qty).amount)} ${C.currency}</li>`).join("");
    const f = (n, l, t = "text", req = true, v = "") => `<label>${l}<input name="${n}" type="${t}" value="${escHtml(v)}" ${req ? "required" : ""} maxlength="200"></label>`;
    const physical = !co.digital && !C.shippingAtHandoff;
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Complete your purchase · ${escHtml(C.shopName)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:2rem auto;padding:0 1rem}label{display:block;margin:.6rem 0}input,select{display:block;width:100%;padding:.5rem;font:inherit}button{margin-top:1rem;padding:.7rem 1.2rem;font:inherit}.err{color:#b00020}</style>
<h1>Complete your purchase</h1><p>An AI agent prepared this order for you (reference ${escHtml(co.agent_reference.ref)}). Check it, then pay on the shop's own payment page.</p>
<ul>${items}</ul><p>Total ${escHtml(money(co.total_ore).amount)} ${C.currency}${C.shippingAtHandoff && !co.digital ? " before shipping and tax, which the shop's checkout adds" : ""}.${C.termsUrl ? ` <a href="${escHtml(C.termsUrl)}">Terms of sale</a>.` : ""}</p>
${msg ? `<p class="err">${escHtml(msg)}</p>` : ""}
<form method="post">${f("name", "Name", "text", true, co.prefill.name)}${f("email", "Email", "email", true, co.prefill.email)}${physical ? f("address", "Address") + f("zip", "Postal code") + f("city", "City") : ""}
${physical ? `<label>Country<select name="country">${C.payCountries.map((c) => `<option${c === (co.prefill.country || C.defaultCountry) ? " selected" : ""}>${c}</option>`).join("")}</select></label>` : ""}
<label><input type="checkbox" name="terms" value="1" required style="display:inline;width:auto"> I accept the terms of sale</label>
<button name="pay" value="card">${escHtml(C.handoffLabel)}</button></form></html>`, { headers: { "content-type": "text/html; charset=utf-8", ...HSTS, "x-frame-options": "DENY", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }

  async function handle(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    const origin = C.publicOrigin || url.origin;
    if (p === "/.well-known/sacp.json" || p === "/.well-known/sacp" || p === "/.well-known/agent-commerce") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET" } });
      return json(discovery(), 200, { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" });
    }
    if (p.startsWith("/sacp/handoff/")) return handoff(request, url, origin, p.split("/")[3]);
    if (p.startsWith("/sacp/return/")) {
      const co = await getCo(p.split("/")[3]);
      if (co && co.status === "awaiting_human") { co.status = "pending_payment"; co.session_id = url.searchParams.get("session_id") || co.session_id; co.rev++; await putCo(co); }
      return Response.redirect(successUrl(origin), 303);
    }
    if (!p.startsWith(C.prefix + "/")) return null;
    const isCheckout = p.startsWith(C.prefix + "/checkout");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: isCheckout ? {} : { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type, sacp-agent-id, sacp-agent-phase, sacp-version" } });
    const v = request.headers.get("sacp-version");
    if (v && v !== "1") return problem(400, "version_unsupported", "This shop serves SACP-Version 1.");
    if (request.method === "POST" && !/^application\/json\b/.test(request.headers.get("content-type") || "")) return problem(415, "unsupported_media_type", "Send application/json.");
    if (!request.headers.get("sacp-agent-id")) return problem(400, "agent_lane_required", "Declare the agent lane with SACP-Agent-Id.");
    const bodyText = request.method === "POST" ? await request.text() : "";
    let body = {};
    if (bodyText) { try { body = JSON.parse(bodyText); } catch { return problem(400, "invalid_json", "The body is not valid JSON."); } }
    const cors = isCheckout ? {} : { "access-control-allow-origin": "*" };

    if (p === C.prefix + "/catalog/search" && request.method === "POST") {
      const q = String(body.query || "").toLowerCase().trim();
      const limit = Math.min(Math.max(parseInt(body.limit, 10) || 20, 1), 100);
      const start = Math.max(parseInt(body.cursor || "0", 10) || 0, 0);
      const all = (await products(origin)).filter((x) => !q || (x.id + " " + x.name + " " + (x.brand || "") + " " + (x.description || "")).toLowerCase().includes(q));
      const page = all.slice(start, start + limit).map(publicProduct);
      return json({ items: page, next_cursor: start + limit < all.length ? String(start + limit) : null }, 200, cors);
    }
    const mp = p.match(new RegExp("^" + C.prefix + "/catalog/product/([^/]+)$"));
    if (mp && request.method === "GET") {
      const id = decodeURIComponent(mp[1]);
      const prod = (await products(origin)).find((x) => x.id === id);
      return prod ? json(publicProduct(prod), 200, cors) : problem(404, "not_found", "No such product.", cors);
    }
    if (!isCheckout) return problem(404, "not_found", "Unknown SACP path.");

    const sig = await verifySignature(request, url, bodyText);
    if (!sig.ok) return problem(401, sig.code, "Checkout calls must be signed (RFC 9421, tag sacp-1, Ed25519) by a known agent key.", { "www-authenticate": 'Signature tag="sacp-1"' });

    if (p === C.prefix + "/checkout/prepare" && request.method === "POST") {
      const idem = request.headers.get("idempotency-key");
      if (!idem) return problem(400, "idempotency_key_required", "Send Idempotency-Key.");
      const ik = "idem:" + sig.keyid + ":" + idem;
      const prev = await C.kv.get(ik, "json");
      const digest = hex(await sha256(bodyText));
      if (prev) {
        if (prev.digest !== digest) return problem(422, "idempotency_key_reuse", "This Idempotency-Key was used with another body.");
        const co = await getCo(prev.checkout_id);
        if (co) return json(view(co, origin), 200, { etag: etag(co) });
      }
      const catalog = await products(origin);
      const items = [];
      for (const it of Array.isArray(body.items) ? body.items.slice(0, 20) : []) {
        const prod = catalog.find((x) => x.id === it.id);
        const qty = Math.min(Math.max(parseInt(it.qty, 10) || 1, 1), 50);
        if (!prod) return problem(422, "item_unavailable", "Unknown product " + String(it.id).slice(0, 60));
        if (prod.availability !== "in_stock") return problem(422, "item_unavailable", prod.id + " is out of stock.");
        items.push({ id: prod.id, name: prod.name, qty, unit_ore: Math.round(Number(prod.price.amount) * 100), unit_price: prod.price, brand: prod._brand, test: !!prod.sacp_test_product, digital: !!prod.digital });
      }
      if (!items.length) return problem(422, "invalid_request", "items[] with at least one product id is required.");
      if (C.singleItem && (items.length > 1 || items[0].qty > 1)) return problem(422, "invalid_request", "This shop sells one item per checkout.");
      if (new Set(items.map((i) => i.brand)).size > 1) return problem(422, "invalid_request", "One brand per checkout.");
      if (items.length > 1 && items.some((i) => i.test)) return problem(422, "invalid_request", "The SACP test product is bought on its own.");
      const country = String((body.shipping && body.shipping.country) || C.defaultCountry).toUpperCase();
      const digital = items.every((i) => i.test || i.digital);
      const subtotal = items.reduce((s, i) => s + i.unit_ore * i.qty, 0);
      const prod0 = catalog.find((x) => x.id === items[0].id);
      const ship = digital || C.shippingAtHandoff || (prod0.shipping && prod0.shipping.free) ? 0 : Number(((prod0.shipping && prod0.shipping.by_country) || {})[country] ? Math.round(Number(prod0.shipping.by_country[country].amount) * 100) : NaN);
      if (!Number.isFinite(ship)) return problem(422, "country_unsupported", "We ship to " + C.payCountries.join(", ") + ".");
      const id = rid("co_");
      const created = nowIso();
      const co = {
        checkout_id: id, rev: 1, status: "awaiting_human", created_at: created, expires_at: new Date(Date.now() + C.checkoutTtlSec * 1000).toISOString().replace(/\.\d+Z$/, "Z"),
        brand: items[0].brand, items: items.map(({ brand, ...i }) => i), subtotal_ore: subtotal, shipping_ore: ship, total_ore: subtotal + ship, digital,
        terms_hash: await termsHash(), agent: { id: sig.agent, key_id: sig.keyid }, agent_reference: { key_id: sig.keyid, checkout_id: id, ref: sig.keyid + "/" + (body.agent_reference || "-") .toString().slice(0, 64) + "/" + id },
        prefill: { name: body.buyer && body.buyer.name || "", email: body.buyer && body.buyer.email || "", country },
      };
      await putCo(co);
      await C.kv.put(ik, JSON.stringify({ digest, checkout_id: id }), { expirationTtl: 60 * 60 * 24 });
      return json(view(co, origin), 201, { etag: etag(co), location: C.prefix + "/checkout/" + id });
    }
    const mc = p.match(new RegExp("^" + C.prefix + "/checkout/([^/]+)(/cancel)?$"));
    if (mc) {
      let co = await getCo(mc[1]);
      if (!co || co.agent.key_id !== sig.keyid) return problem(404, "not_found", "No such checkout for this agent key.");
      if (mc[2] && request.method === "POST") {
        const im = request.headers.get("if-match");
        if (im && im !== etag(co)) return problem(412, "precondition_failed", "The checkout changed.", { etag: etag(co) });
        if (co.status === "confirmed") return problem(409, "checkout_not_cancellable", "The order is already paid.");
        if (co.status !== "cancelled") { co.status = "cancelled"; co.rev++; await putCo(co); }
        return json(view(co, origin), 200, { etag: etag(co) });
      }
      if (!mc[2] && request.method === "GET") {
        if (co.status === "awaiting_human" && Date.parse(co.expires_at) < Date.now()) { co.status = "expired"; co.rev++; await putCo(co); }
        co = await refreshFromOrder(co);
        return json(view(co, origin), 200, { etag: etag(co) });
      }
    }
    return problem(405, "method_not_allowed", "Method not allowed.");
  }

  async function handoff(request, url, origin, id) {
    const co = await getCo(id);
    if (!co) return new Response("Unknown or expired order.", { status: 404, headers: HSTS });
    if (co.status !== "awaiting_human") return new Response("This order is already " + co.status + ".", { status: 409, headers: HSTS });
    if (Date.parse(co.expires_at) < Date.now()) return new Response("This order has expired. Ask the agent to prepare a new one.", { status: 410, headers: HSTS });
    if (request.method === "GET") return handoffPage(co, origin);
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const ct = request.headers.get("content-type") || "";
    if (!/application\/x-www-form-urlencoded|multipart\/form-data/.test(ct)) return new Response(null, { status: 415 });
    const o = request.headers.get("origin");
    if (o && o !== url.origin && o !== origin) return new Response("Forbidden", { status: 403 });
    const f = await request.formData();
    const g = (k) => String(f.get(k) || "").trim().slice(0, 200);
    const buyer = { name: g("name"), email: g("email"), address: g("address"), zip: g("zip"), city: g("city"), country: g("country").toUpperCase() || C.defaultCountry };
    if (!buyer.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(buyer.email) || (!co.digital && !C.shippingAtHandoff && (!buyer.address || !buyer.zip || !buyer.city)) || f.get("terms") !== "1") return handoffPage(co, origin, "Fill in every required field and accept the terms.");
    const org = { name: g("org_name"), org_number: g("org_number"), po: g("po"), invoice_email: g("invoice_email") };
    const meta = { sacp_checkout_id: co.checkout_id, sacp_agent_reference: co.agent_reference.ref, sacp_terms_hash: co.terms_hash, ...(org.org_number ? { buyer_org_number: org.org_number, buyer_po: org.po } : {}) };
    if (f.get("pay") === "invoice" && C.invoice.enabled) {
      if (!org.name || !/^\d{6}-?\d{4}$/.test(org.org_number) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(org.invoice_email)) return handoffPage(co, origin, "An invoice needs the organisation name, organisation number and invoice email.");
      if (typeof C.createInvoiceOrder !== "function") return handoffPage(co, origin, "Invoice is not open yet. Choose card.");
      const r = await C.createInvoiceOrder({ brand: co.brand, items: co.items, buyer, org, metadata: meta, totalOre: co.total_ore });
      co.status = "pending_payment"; co.order_ref = r && r.orderId; co.invoice = { org_name: org.name, org_number: org.org_number, po: org.po }; co.rev++;
      await putCo(co);
      return Response.redirect(successUrl(origin) + "?order=" + encodeURIComponent(co.order_ref || ""), 303);
    }
    const r = await C.createStripeCheckout({
      brand: co.brand, sku: co.items[0].id, qty: co.items[0].qty, items: co.items.map((i) => ({ sku: i.id, qty: i.qty })), ...buyer, lang: "en",
      successUrl: origin + "/sacp/return/" + co.checkout_id + "?session_id={CHECKOUT_SESSION_ID}", cancelUrl: origin + "/sacp/handoff/" + co.checkout_id,
      agentReference: co.agent_reference.ref, metadata: meta,
    });
    if (!r || !r.url) return handoffPage(co, origin, "The payment page could not open. Try again.");
    co.session_id = r.sessionId || null; co.order_ref = r.orderId || co.order_ref || null; co.rev++;
    await putCo(co);
    return Response.redirect(r.url, 303);
  }

  return { handle, markPaid, discovery, products };
}
