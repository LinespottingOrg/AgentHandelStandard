import { authorize, isPublic, paymentRequired } from "./auth.mjs";
import { contentDigest, generateEd25519, signRequest, verifyRequest } from "./crypto.mjs";
import { createState, hydrateState, serializeState } from "./persist.mjs";

const VERSION = "1.5.0-draft";
const AGENT_ID = "agent:sacp-sandbox";

const SKUS = {
  "SACP-SBX-OK-100": { name: "Sandbox happy path", price: "10.00", scenario: "ok" },
  "SACP-SBX-PRICE-DRIFT": { name: "Sandbox price drift", price: "10.00", scenario: "price_drift" },
  "SACP-SBX-OOS": { name: "Sandbox out of stock", price: "10.00", scenario: "oos", availability: "out_of_stock" },
  "SACP-SBX-OVER-LIMIT": { name: "Sandbox over limit", price: "500.00", scenario: "over_limit" },
  "SACP-SBX-RET-ONCE": { name: "Sandbox return once", price: "10.00", scenario: "ret_once" },
  "SACP-SBX-RESTRICTED": { name: "Sandbox restricted destination", price: "10.00", scenario: "restricted" },
  "SACP-SBX-BAD-SIG": { name: "Sandbox bad signature", price: "10.00", scenario: "bad_sig" },
  "SACP-SBX-REPLAY": { name: "Sandbox replay", price: "10.00", scenario: "replay" },
  "SACP-SBX-STALE-ETAG": { name: "Sandbox stale etag", price: "10.00", scenario: "stale_etag" },
  "SACP-SBX-RATE-LIMIT": { name: "Sandbox rate limit", price: "10.00", scenario: "rate_limit" },
  "SACP-SBX-TRANSIENT": { name: "Sandbox transient", price: "10.00", scenario: "transient" },
  "SACP-SBX-DISPUTE": { name: "Sandbox dispute", price: "10.00", scenario: "dispute" },
  "SACP-SBX-CUSTOMS-DDP": { name: "Sandbox customs DDP", price: "10.00", scenario: "customs" },
  "SACP-SBX-FULFILLMENT": { name: "Sandbox fulfillment", price: "10.00", scenario: "fulfillment" },
};

const SCENARIO_HEADER = {
  ok: "SACP-SBX-OK-100",
  price_drift: "SACP-SBX-PRICE-DRIFT",
  oos: "SACP-SBX-OOS",
  over_limit: "SACP-SBX-OVER-LIMIT",
  ret_once: "SACP-SBX-RET-ONCE",
  restricted: "SACP-SBX-RESTRICTED",
  bad_sig: "SACP-SBX-BAD-SIG",
  replay: "SACP-SBX-REPLAY",
  stale_etag: "SACP-SBX-STALE-ETAG",
  rate_limit: "SACP-SBX-RATE-LIMIT",
  transient: "SACP-SBX-TRANSIENT",
  dispute: "SACP-SBX-DISPUTE",
  customs: "SACP-SBX-CUSTOMS-DDP",
  fulfillment: "SACP-SBX-FULFILLMENT",
};

function problem(status, code, title, extra = {}) {
  return new Response(JSON.stringify({
    type: "https://standardagentcommerceprotocol.org/api/#err-" + code,
    title,
    status,
    code,
    retryable: status === 429 || status === 503,
    ...extra,
  }), { status, headers: { "content-type": "application/problem+json", ...(extra.retry_after_seconds ? { "Retry-After": String(extra.retry_after_seconds) } : {}) } });
}

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "SACP-Version": "1.5", ...headers } });
}

function id(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return prefix + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function agentRef(checkoutId) {
  return { key_id: "sandbox", mandate_id: "mnd_sandbox", checkout_id: checkoutId, ref: "sandbox/mnd_sandbox/" + checkoutId };
}

export { createState, hydrateState, serializeState };

const SANDBOX_HOST = "sandbox.standardagentcommerceprotocol.org";

export function isSelfSandboxTarget(target, request) {
  try {
    const dest = new URL(target);
    const self = new URL(request.url);
    if (dest.origin === self.origin) return true;
    if (dest.hostname === SANDBOX_HOST) return true;
    return false;
  } catch {
    return false;
  }
}

async function sandboxFetch(target, path, init, request, env, state) {
  const base = String(target || "").replace(/\/$/, "");
  const url = base + path;
  if (isSelfSandboxTarget(base, request)) {
    const headers = new Headers((init && init.headers) || {});
    const method = (init && init.method) || "GET";
    const body = init && init.body != null ? init.body : undefined;
    return handleRequest(new Request(url, { method, headers, body }), env, state);
  }
  return fetch(url, init);
}

async function ensureKeys(state, env) {
  if (!state.keys) {
    if (env.SANDBOX_SIGNING_JWK) {
      const priv = JSON.parse(env.SANDBOX_SIGNING_JWK);
      const pub = { kty: "OKP", crv: "Ed25519", x: priv.x, kid: priv.kid, use: "sig", alg: "EdDSA" };
      state.keys = { privateJwk: priv, publicJwk: pub, kid: priv.kid };
    } else {
      state.keys = await generateEd25519();
    }
  }
  if (!state.agentKeys) {
    state.agentKeys = await generateEd25519();
    state.agentPrivate = state.agentKeys.privateJwk;
    state.agents.set(state.agentKeys.kid, state.agentKeys.publicJwk);
  }
  return state.keys;
}

function discovery(origin) {
  return {
    protocol: "sacp",
    version: VERSION,
    name: "SACP Sandbox Merchant",
    environment: "sandbox",
    capabilities: [
      "catalog.search", "catalog.product", "shipping.quote", "negotiation.offer", "collection.items",
      "checkout.handoff", "checkout.status", "terms.binding", "authority.mandate", "agent.lane", "rest.profile",
      "returns.create", "returns.read", "payments.disputes", "orders.fulfillment", "disputes.evidence",
    ],
    endpoints: {
      catalog_search: "/sacp/v1/catalog/search",
      catalog_product: "/sacp/v1/catalog/product/{id}",
      shipping_quote: "/sacp/v1/shipping/quote",
      negotiation_offer: "/sacp/v1/negotiation/offer",
      collection_items: "/sacp/v1/collection/items",
      checkout_prepare: "/sacp/v1/checkout/prepare",
      checkout_status: "/sacp/v1/checkout/{checkout_id}",
      checkout_confirm: "/sacp/v1/checkout/{checkout_id}/confirm",
      checkout_cancel: "/sacp/v1/checkout/{checkout_id}/cancel",
      returns_create: "/sacp/v1/returns",
      returns_read: "/sacp/v1/returns/{return_id}",
      disputes: "/sacp/v1/payments/disputes",
      dispute: "/sacp/v1/payments/disputes/{dispute_id}",
      dispute_evidence: "/sacp/v1/payments/disputes/{dispute_id}/evidence",
      order_fulfillment: "/sacp/v1/orders/{order_id}/fulfillment",
      jwks: "/.well-known/jwks.json",
    },
    payment_handoff: ["card", "iban"],
    sandbox: {
      scenario_header: "X-SACP-Sandbox-Scenario",
      jwks_uri: origin + "/.well-known/jwks.json",
      production_must_reject_keys: true,
      access: "paid",
      checkout_url: "https://standardagentcommerceprotocol.org/#verify",
    },
    extensions: {
      rest: { profile: "1.5", level: "rest-checkout", versions: ["1"], jwks_uri: "/.well-known/jwks.json", webhooks: true },
    },
  };
}

function scenarioOf(request, body) {
  const header = (request.headers.get("X-SACP-Sandbox-Scenario") || "").trim();
  if (header && SCENARIO_HEADER[header]) return SKUS[SCENARIO_HEADER[header]].scenario;
  if (header && SKUS[header]) return SKUS[header].scenario;
  const sku = body?.items?.[0]?.id || body?.item?.id || body?.id;
  return SKUS[sku]?.scenario || "ok";
}

function landing() {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>SACP Sandbox</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{font-family:Georgia,serif;max-width:52rem;margin:2rem auto;padding:0 1rem;color:#122a63;background:#f7f4ee}
h1{font-size:2rem} code{background:#eee;padding:.1rem .3rem} .card{background:#fff;border:1px solid #d9d1c3;padding:1rem 1.2rem;margin:1rem 0}
a.btn{display:inline-block;background:#122a63;color:#fff;padding:.6rem 1rem;text-decoration:none}
</style></head><body>
<h1>SACP Sandbox</h1>
<p>PayPal-style test merchant for the Standard Agent Commerce Protocol open draft <code>1.5.0-draft</code>. Prepared by LineSpotting AB and proposed to ISO/TC 321 via SIS. Not an ISO standard.</p>
<div class="card">
<h2>Paid access</h2>
<p>Sandbox access requires a paid license or a verified domain key. Discovery, JWKS and this page stay public so agents can see how to buy access. Mock merchant calls, the hosted mock agent, the webhook inspector and the conformance runner require <code>Authorization: Bearer &lt;key&gt;</code> or <code>X-SACP-Sandbox-Key</code>.</p>
<p>A missing, invalid or expired key answers HTTP 402 <code>sandbox_access_required</code>.</p>
<p><a class="btn" href="https://standardagentcommerceprotocol.org/#verify">Buy access: 10 USD per domain per year plus VAT Verification Mark</a></p>
<p>Canonical site: <a href="https://standardagentcommerceprotocol.org">https://standardagentcommerceprotocol.org</a>. Swedish: <a href="https://agenthandelstandard.se">https://agenthandelstandard.se</a>.</p>
</div>
<div class="card">
<h2>Public discovery</h2>
<p><a href="/.well-known/sacp.json">/.well-known/sacp.json</a> · <a href="/.well-known/jwks.json">/.well-known/jwks.json</a></p>
<p>Production merchants MUST reject these sandbox keys.</p>
</div>
<div class="card">
<h2>Deterministic scenarios</h2>
<p>Send <code>X-SACP-Sandbox-Scenario</code> or use a magic SKU such as <code>SACP-SBX-OK-100</code>, <code>SACP-SBX-RET-ONCE</code>, <code>SACP-SBX-CUSTOMS-DDP</code>.</p>
</div>
<div class="card">
<h2>Conformance runner</h2>
<p><code>POST /conformance/run</code> with a paid key returns a pass/fail report and a link to the Verification Mark at 10 USD per domain per year plus VAT.</p>
</div>
</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

async function requireSig(request, body, state) {
  const kidHeader = request.headers.get("Signature-Input") || "";
  const kid = /keyid="([^"]+)"/.exec(kidHeader)?.[1];
  const jwk = (kid && state.agents.get(kid)) || [...state.agents.values()][0];
  if (!jwk) return problem(401, "signature_required", "Signature required");
  const result = await verifyRequest(request, body, jwk);
  if (!result.ok) return problem(401, result.code, result.code.replace(/_/g, " "));
  const nonceKey = result.keyid + ":" + result.nonce;
  if (state.nonces.has(nonceKey)) return problem(401, "replay_detected", "Replay detected");
  state.nonces.set(nonceKey, result.expires);
  return null;
}

async function deliverWebhook(state, env, origin, event, target) {
  if (!target) return;
  const keys = state.keys;
  const body = JSON.stringify(event);
  const url = target;
  const headers = await signRequest({
    method: "POST",
    url,
    body,
    agentId: "shop:sacp-sandbox",
    privateJwk: keys.privateJwk,
    tag: "sacp-webhook-1",
  });
  headers["SACP-Webhook-Id"] = event.id;
  const session = /\/webhooks\/receive\/([^/?#]+)/.exec(target)?.[1];
  const before = session ? (state.webhooks.get(session) || []).length : 0;
  try {
    const hookRequest = new Request(url, { method: "POST", headers, body });
    if (isSelfSandboxTarget(url, new Request(origin + "/"))) {
      await handleRequest(hookRequest, env, state);
    } else {
      await fetch(url, { method: "POST", headers, body });
    }
  } catch {
    /* inspector may be local */
  }
  if (session) {
    const list = state.webhooks.get(session) || [];
    if (list.length === before) {
      const verified = await verifyRequest(new Request(target, { method: "POST", headers, body }), body, keys.publicJwk, "sacp-webhook-1");
      list.push({ verified: verified.ok, code: verified.code || null, event });
      state.webhooks.set(session, list);
    }
  }
}

export async function handleRequest(request, env = {}, state = createState()) {
  const url = new URL(request.url);
  const path = url.pathname;
  const keys = await ensureKeys(state, env);

  if (request.method === "GET" && (path === "/" || path === "/pricing")) return landing();
  if (request.method === "GET" && path === "/health") return json({ ok: true, version: VERSION });
  if (request.method === "GET" && (path === "/.well-known/sacp.json" || path === "/.well-known/sacp" || path === "/.well-known/agent-commerce")) {
    return json(discovery(url.origin));
  }
  if (request.method === "GET" && path === "/.well-known/jwks.json") {
    return json({ keys: [{ ...keys.publicJwk, sacp_environment: "sandbox" }] });
  }
  if (request.method === "GET" && path === "/sandbox/agent-jwks.json") {
    if (!state.agentKeys) await ensureKeys(state, env);
    return json({ keys: [state.agentKeys.publicJwk] });
  }

  if (!isPublic(path)) {
    if (!(await authorize(request, env))) return paymentRequired();
  }

  if (request.method === "POST" && path === "/sandbox/agents") {
    const body = await request.json();
    if (!body?.jwk?.x) return problem(400, "invalid_request", "Invalid request");
    const kid = body.jwk.kid || body.kid;
    state.agents.set(kid, body.jwk);
    return json({ kid, registered: true });
  }

  if (request.method === "POST" && path === "/conformance/run") {
    const body = await request.json().catch(() => ({}));
    const target = body.target || url.origin;
    const report = await runConformance(target, request, env, state);
    return json(report);
  }

  if (request.method === "POST" && path === "/agent/run") {
    const body = await request.json().catch(() => ({}));
    const report = await runConformance(body.target || url.origin, request, env, state);
    return json({ agent: "mock", report });
  }

  const inboxMatch = /^\/webhooks\/inbox\/([^/]+)$/.exec(path);
  if (request.method === "GET" && inboxMatch) {
    return json({ session_id: inboxMatch[1], events: state.webhooks.get(inboxMatch[1]) || [] });
  }
  const recvMatch = /^\/webhooks\/receive\/([^/]+)$/.exec(path);
  if (request.method === "POST" && recvMatch) {
    const raw = await request.text();
    const keysJwks = keys.publicJwk;
    const verified = await verifyRequest(request, raw, keysJwks, "sacp-webhook-1");
    const event = JSON.parse(raw || "{}");
    const list = state.webhooks.get(recvMatch[1]) || [];
    list.push({ verified: verified.ok, code: verified.code || null, event });
    state.webhooks.set(recvMatch[1], list);
    return json({ received: true, verified: verified.ok }, verified.ok ? 200 : 401);
  }

  const raw = request.method === "GET" || request.method === "HEAD" ? "" : await request.text();
  let body = {};
  if (raw) {
    try { body = JSON.parse(raw); } catch { return problem(400, "invalid_request", "Invalid request"); }
  }
  const scenario = scenarioOf(request, body);

  if (scenario === "rate_limit" && path.startsWith("/sacp/v1/")) {
    return problem(429, "rate_limited", "Rate limited", { retry_after_seconds: 2 });
  }

  if (path.startsWith("/sacp/v1/checkout") || path === "/sacp/v1/returns" || path.startsWith("/sacp/v1/returns/") || path.includes("/fulfillment") || path.includes("/evidence") || path.includes("/disputes")) {
    if (scenario === "bad_sig") return problem(401, "signature_invalid", "Signature invalid");
    const sigErr = await requireSig(request, raw, state);
    if (sigErr) return sigErr;
  }

  if (request.method === "POST" && path === "/sacp/v1/catalog/search") {
    const items = Object.entries(SKUS).map(([id, sku]) => ({
      id, name: sku.name, price: { amount: sku.price, currency: "USD" }, availability: sku.availability || "in_stock",
    }));
    return json({ items, next_cursor: null });
  }
  const prod = /^\/sacp\/v1\/catalog\/product\/([^/]+)$/.exec(path);
  if (request.method === "GET" && prod) {
    const sku = SKUS[prod[1]];
    if (!sku) return problem(404, "not_found", "Not found");
    return json({ id: prod[1], name: sku.name, price: { amount: sku.price, currency: "USD" }, availability: sku.availability || "in_stock" });
  }
  if (request.method === "POST" && path === "/sacp/v1/shipping/quote") {
    if (scenario === "restricted" || body?.destination?.country === "KP") {
      return problem(422, "destination_restricted", "Destination restricted");
    }
    const option = { method: "standard", cost: { amount: "5.00", currency: "USD" }, eta_date: "2026-12-30" };
    if (scenario === "customs") {
      Object.assign(option, { duties_minor: 250, import_tax_minor: 180, incoterm: "DDP", hs_code: "640399", country_of_origin: "SE" });
    }
    return json({ options: [option], valid_until: "2026-12-30T00:00:00Z" });
  }
  if (request.method === "POST" && path === "/sacp/v1/negotiation/offer") {
    return json({ status: "accepted", unit_price: body?.proposal?.unit_price || { amount: "10.00", currency: "USD" } });
  }
  if (request.method === "POST" && path === "/sacp/v1/collection/items") {
    return json({ collection_id: id("col_"), items: body.items || [] });
  }

  if (request.method === "POST" && path === "/sacp/v1/checkout/prepare") {
    const idem = request.headers.get("Idempotency-Key");
    if (!idem) return problem(400, "idempotency_key_missing", "Idempotency-Key missing");
    if (scenario === "transient") {
      const seen = state.transient.get(idem) || 0;
      state.transient.set(idem, seen + 1);
      if (seen === 0) return problem(503, "service_unavailable", "Service unavailable", { retry_after_seconds: 1 });
    }
    if (state.idem.has(idem)) return json(state.idem.get(idem).body, state.idem.get(idem).status, { "Idempotent-Replayed": "true" });
    if (scenario === "oos") return problem(409, "out_of_stock", "Out of stock");
    if (scenario === "over_limit") return problem(428, "approval_required", "Approval required");
    if (scenario === "price_drift") return problem(409, "terms_changed", "Terms changed", { diff: [{ path: "/total", approved: "10.00", current: "12.00", change: "increase", material: true }] });
    if (scenario === "restricted") return problem(422, "destination_restricted", "Destination restricted");
    const checkoutId = id("co_");
    const sku = body.items?.[0]?.id || "SACP-SBX-OK-100";
    const price = SKUS[sku]?.price || "10.00";
    const checkout = {
      checkout_id: checkoutId,
      status: "confirmed",
      created_at: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      expires_at: "2026-12-30T00:00:00Z",
      terms_hash: "sha256:" + "ab".repeat(32),
      order: { order_id: id("ord_"), confirmed_at: new Date().toISOString().replace(/\.\d+Z$/, "Z"), agent_reference: agentRef(checkoutId) },
      agent_reference: agentRef(checkoutId),
      items: body.items || [{ id: sku, qty: 1 }],
      total: { amount: price, currency: "USD" },
    };
    if (scenario === "customs") {
      checkout.landed_cost = { duties_minor: 250, import_tax_minor: 180, incoterm: "DDP", hs_code: "640399", country_of_origin: "SE" };
    }
    const etag = '"etag-' + checkoutId + '"';
    checkout.etag = etag;
    state.checkouts.set(checkoutId, checkout);
    state.orders.set(checkout.order.order_id, checkout);
    if (scenario === "fulfillment") {
      state.fulfillment.set(checkout.order.order_id, {
        order_id: checkout.order.order_id,
        checkout_id: checkoutId,
        status: "in_transit",
        carrier: "Sandbox Post",
        tracking_number: "SBX123",
        tracking_url: url.origin + "/track/SBX123",
        updated_at: checkout.created_at,
        agent_reference: checkout.agent_reference,
      });
    }
    if (scenario === "dispute") {
      const disputeId = id("dsp_");
      state.disputes.set(disputeId, {
        dispute_id: disputeId,
        type: "dispute",
        status: "open",
        amount: { amount: price, currency: "USD" },
        order_id: checkout.order.order_id,
        agent_reference: checkout.agent_reference,
        opened_at: checkout.created_at,
        evidence: {
          bundle_id: id("odr_"),
          order_id: checkout.order.order_id,
          checkout_id: checkoutId,
          dispute_id: disputeId,
          terms_hash: checkout.terms_hash,
          mandate_id: "mnd_sandbox",
          approval_id: "apr_sandbox",
          signature_digest: request.headers.get("Content-Digest") || "",
          created_at: checkout.created_at,
        },
      });
      checkout.dispute_id = disputeId;
    }
    state.idem.set(idem, { status: 200, body: checkout });
    if (body.webhook?.url) {
      const event = {
        id: id("evt_"),
        type: scenario === "fulfillment" ? "fulfillment.updated" : "checkout.confirmed",
        created: checkout.created_at,
        checkout_id: checkoutId,
        agent_reference: checkout.agent_reference,
        data: scenario === "fulfillment" ? { fulfillment: state.fulfillment.get(checkout.order.order_id) } : { checkout },
      };
      await deliverWebhook(state, env, url.origin, event, body.webhook.url);
    }
    return json(checkout, 200, { ETag: etag });
  }

  const co = /^\/sacp\/v1\/checkout\/([^/]+)$/.exec(path);
  if (request.method === "GET" && co) {
    const checkout = state.checkouts.get(co[1]);
    if (!checkout) return problem(404, "not_found", "Not found");
    return json(checkout, 200, { ETag: checkout.etag });
  }
  const confirm = /^\/sacp\/v1\/checkout\/([^/]+)\/confirm$/.exec(path);
  if (request.method === "POST" && confirm) {
    const checkout = state.checkouts.get(confirm[1]);
    if (!checkout) return problem(404, "not_found", "Not found");
    const match = request.headers.get("If-Match");
    if (scenario === "stale_etag" || (match && match !== checkout.etag)) return problem(412, "precondition_failed", "Precondition failed");
    return json(checkout, 200, { ETag: checkout.etag });
  }

  if (request.method === "POST" && path === "/sacp/v1/returns") {
    const idem = request.headers.get("Idempotency-Key");
    if (!idem) return problem(400, "idempotency_key_missing", "Idempotency-Key missing");
    if (state.idem.has(idem)) return json(state.idem.get(idem).body, 200, { "Idempotent-Replayed": "true" });
    const checkout = state.checkouts.get(body.checkout_id);
    if (!checkout) return problem(404, "not_found", "Not found");
    for (const line of body.items || []) {
      const key = body.checkout_id + ":" + line.id;
      const already = state.returnedQty.get(key) || 0;
      const bought = (checkout.items || []).find((i) => i.id === line.id)?.qty || 1;
      if (already + line.qty > bought) return problem(409, "return_quantity_exceeded", "Return quantity exceeded");
      state.returnedQty.set(key, already + line.qty);
    }
    const ret = {
      return_id: id("ret_"),
      status: "requested",
      handoff: { type: "merchant", url: url.origin + "/returns/handoff" },
      checkout_id: body.checkout_id,
      items: body.items,
      created_at: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      agent_reference: checkout.agent_reference,
    };
    state.returns.set(ret.return_id, ret);
    state.idem.set(idem, { status: 200, body: ret });
    return json(ret);
  }
  const retGet = /^\/sacp\/v1\/returns\/([^/]+)$/.exec(path);
  if (request.method === "GET" && retGet) {
    const ret = state.returns.get(retGet[1]);
    if (!ret) return problem(404, "not_found", "Not found");
    return json(ret);
  }
  const ful = /^\/sacp\/v1\/orders\/([^/]+)\/fulfillment$/.exec(path);
  if (request.method === "GET" && ful) {
    const row = state.fulfillment.get(ful[1]) || [...state.fulfillment.values()][0];
    if (!row) return problem(404, "not_found", "Not found");
    return json(row);
  }
  if (request.method === "GET" && path === "/sacp/v1/payments/disputes") {
    return json({ items: [...state.disputes.values()], next_cursor: null });
  }
  const dsp = /^\/sacp\/v1\/payments\/disputes\/([^/]+)$/.exec(path);
  if (request.method === "GET" && dsp) {
    const row = state.disputes.get(dsp[1]);
    if (!row) return problem(404, "not_found", "Not found");
    return json(row);
  }
  const ev = /^\/sacp\/v1\/payments\/disputes\/([^/]+)\/evidence$/.exec(path);
  if (request.method === "GET" && ev) {
    const row = state.disputes.get(ev[1]);
    if (!row) return problem(404, "not_found", "Not found");
    return json(row.evidence);
  }

  return problem(404, "not_found", "Not found");
}

async function runConformance(target, request, env, state) {
  const key = request.headers.get("X-SACP-Sandbox-Key") || (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const headers = { "X-SACP-Sandbox-Key": key, Authorization: "Bearer " + key };
  const checks = [];
  async function probe(name, fn) {
    try {
      const ok = await fn();
      checks.push({ name, pass: !!ok });
    } catch (err) {
      checks.push({ name, pass: false, error: String(err.message || err) });
    }
  }
  await probe("discovery", async () => {
    const r = await sandboxFetch(target, "/.well-known/sacp.json", {}, request, env, state);
    const d = await r.json();
    return r.ok && d.protocol === "sacp" && d.endpoints?.catalog_product;
  });
  await probe("jwks", async () => (await sandboxFetch(target, "/.well-known/jwks.json", {}, request, env, state)).ok);
  await probe("catalog.search", async () => {
    const r = await sandboxFetch(target, "/sacp/v1/catalog/search", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ query: "sandbox" }) }, request, env, state);
    return r.ok;
  });
  await probe("catalog.product", async () => (await sandboxFetch(target, "/sacp/v1/catalog/product/SACP-SBX-OK-100", { headers }, request, env, state)).ok);
  await probe("shipping.quote", async () => {
    const r = await sandboxFetch(target, "/sacp/v1/shipping/quote", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ items: [{ id: "SACP-SBX-OK-100", qty: 1 }], destination: { country: "SE" } }) }, request, env, state);
    return r.ok;
  });
  await probe("returns.duplicate_guard", async () => {
    const agent = [...state.agents.values()][0];
    if (!agent) return false;
    const priv = state.agentPrivate;
    if (!priv) return false;
    const prepBody = JSON.stringify({ items: [{ id: "SACP-SBX-RET-ONCE", qty: 1 }], agent: { id: AGENT_ID, agent_phase: "checkout", checkout_mode: "human_handoff" } });
    const prepUrl = target + "/sacp/v1/checkout/prepare";
    const prepHeaders = await signRequest({ method: "POST", url: prepUrl, body: prepBody, agentId: AGENT_ID, idempotencyKey: '"qa-ret-prep-' + Date.now() + '"', privateJwk: priv });
    const prep = await sandboxFetch(target, "/sacp/v1/checkout/prepare", { method: "POST", headers: { ...headers, ...prepHeaders, "X-SACP-Sandbox-Scenario": "ret_once" }, body: prepBody }, request, env, state);
    const checkout = await prep.json();
    if (!prep.ok) return false;
    async function ret(n) {
      const b = JSON.stringify({ checkout_id: checkout.checkout_id, items: [{ id: "SACP-SBX-RET-ONCE", qty: 1, reason: "size" }] });
      const u = target + "/sacp/v1/returns";
      const h = await signRequest({ method: "POST", url: u, body: b, agentId: AGENT_ID, idempotencyKey: '"qa-ret-' + n + "-" + Date.now() + '"', privateJwk: priv });
      return sandboxFetch(target, "/sacp/v1/returns", { method: "POST", headers: { ...headers, ...h }, body: b }, request, env, state);
    }
    const first = await ret(1);
    const second = await ret(2);
    const secondBody = await second.json();
    return first.ok && second.status === 409 && secondBody.code === "return_quantity_exceeded";
  });
  const pass = checks.every((c) => c.pass);
  return {
    target,
    version: VERSION,
    pass,
    checks,
    verification_mark: "https://standardagentcommerceprotocol.org/#verify",
    price: "10 USD per domain per year plus VAT",
    note: "SACP is an open draft. It is not an ISO standard. Sandbox access is paid.",
  };
}

export { AGENT_ID };
