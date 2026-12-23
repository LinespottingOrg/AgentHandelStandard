/**
 * Paid SACP registration: status page, JWKS, RFC 9421 signer, and the 1.00 USD round trip.
 * The verification price stays in pricing.mjs. This module does not charge that fee.
 * The private test-agent key is the Worker secret SACP_TEST_AGENT_PRIVATE_JWK. It is never written here.
 */

import { PRICE_EN_COPY, PRICE_SV_COPY } from "./pricing.mjs";
import { mintSandboxLicense, sandboxLicenseExpiry } from "./sandbox/src/license.mjs";

const AUTHORITY = "https://standardagentcommerceprotocol.org";
export const TEST_ARTICLE_ID = "SACP-TEST-USD-1";
export const TEST_AGENT_ID = "agent:sacp-verifier";
export const TEST_AGENT_JWKS = AUTHORITY + "/.well-known/sacp-test-agent-jwks.json";
const USER_AGENT = "SACP-Test-Agent/1.4 (standardagentcommerceprotocol.org; info@linespotting.com)";
const REG_ID = /^RG-[0-9a-f]{16}$/;
const CERT_ID = /^AH-[0-9a-f]{16}$/;

const REG_SELECT = "SELECT id, certificate_id, status, shop_url, discovery_url, test_article_id, agent_id, jwks_url, kid, jwk_json, customer_email, payment_provider, payment_ref, failing_step, error_message, steps_json, access_token, created_at, updated_at, registered_at FROM registrations";

function randomHex(size) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newRegistrationId() {
  return "RG-" + randomHex(8);
}

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function bytesToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let raw = "";
  for (const byte of view) raw += String.fromCharCode(byte);
  return btoa(raw);
}

function base64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Bytes(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

export async function ed25519Thumbprint(jwk) {
  const canonical = JSON.stringify({ crv: "Ed25519", kty: "OKP", x: jwk.x });
  return base64Url(await sha256Bytes(canonical));
}

export function readPrivateJwk(raw) {
  if (!raw || typeof raw !== "string") return null;
  let jwk;
  try {
    jwk = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!jwk || jwk.kty !== "OKP" || jwk.crv !== "Ed25519") return null;
  if (typeof jwk.d !== "string" || !jwk.d || typeof jwk.x !== "string" || !jwk.x) return null;
  return jwk;
}

export function publicJwk(jwk) {
  if (!jwk || jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || typeof jwk.x !== "string" || !jwk.x) return null;
  const pub = { kty: "OKP", crv: "Ed25519", x: jwk.x, use: "sig", alg: "EdDSA" };
  if (typeof jwk.kid === "string" && jwk.kid) pub.kid = jwk.kid;
  return pub;
}

export async function publishedTestJwk(jwk) {
  const pub = publicJwk(jwk);
  if (!pub) return null;
  if (!pub.kid) pub.kid = await ed25519Thumbprint(jwk);
  return pub;
}

function isBlockedHost(hostname) {
  const host = String(hostname || "").replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!host) return true;
  if (host === "localhost" || host === "localhost.localdomain" || host === "metadata.google.internal" || host === "metadata.internal") return true;
  if (host.endsWith(".local") || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".home.arpa") || host.endsWith(".localdomain")) return true;
  if (host === "::1" || host === "0:0:0:0:0:0:0:1" || host === "::") return true;
  const mapped = host.startsWith("::ffff:") ? host.slice(7) : host;
  if (mapped.includes(":")) {
    const head = mapped.split(":").filter(Boolean)[0] || "";
    if (head === "fe80" || head === "fc" || head.startsWith("fd")) return true;
    if (mapped.startsWith("fe80:") || mapped.startsWith("fc") || mapped.startsWith("fd")) return true;
    return false;
  }
  const parts = mapped.split(".");
  if (parts.length !== 4) return false;
  if (parts.some((part) => !/^\d+$/.test(part))) return false;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0 && nums[2] === 2) return true;
  if (a === 198 && b === 51 && nums[2] === 100) return true;
  if (a === 203 && b === 0 && nums[2] === 113) return true;
  if (a >= 224) return true;
  return false;
}

export function publicHttpsUrl(value, allowPrivate = false) {
  let url;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    return { ok: false, error: "Enter an https URL." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "The URL must start with https://." };
  if (url.username || url.password) return { ok: false, error: "The URL must not include a username or password." };
  if (url.href.length > 300) return { ok: false, error: "The URL is too long." };
  const host = url.hostname.replace(/\.$/, "").toLowerCase();
  if (!host || host.length > 253) return { ok: false, error: "The URL host is not allowed." };
  if (!allowPrivate && isBlockedHost(host)) return { ok: false, error: "The URL host is not allowed." };
  return { ok: true, href: url.href, origin: url.origin };
}

export function isOneUsdPrice(value, currency) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const minor = value.amount_minor != null ? value.amount_minor : (value.minor != null ? value.minor : (value.unit_amount != null ? value.unit_amount : null));
    const cur = value.currency || value.currency_code || value.priceCurrency || currency;
    if (minor != null && (value.amount == null && value.value == null && value.price == null && value.unit_price == null || value.unit_amount != null || value.amount_minor != null || value.minor != null)) {
      return String(cur || "").toUpperCase() === "USD" && Number(minor) === 100;
    }
    const amount = value.amount != null ? value.amount : (value.value != null ? value.value : (value.price != null ? value.price : value.unit_price));
    if (amount == null) return false;
    return isOneUsdPrice(amount, cur);
  }
  if (String(currency || "").toUpperCase() !== "USD") return false;
  const amount = typeof value === "number" ? value : Number(String(value == null ? "" : value).trim());
  return Number.isFinite(amount) && Math.abs(amount - 1) < 0.001;
}

export function productIsOneUsd(product) {
  if (!product || typeof product !== "object") return false;
  if (product.price && isOneUsdPrice(product.price, product.currency)) return true;
  if (product.unit_price != null && isOneUsdPrice(product.unit_price, product.currency || product.priceCurrency)) return true;
  if (product.price_usd === 1) return true;
  return false;
}

function tokenEqual(left, right) {
  const a = String(left || "");
  const b = String(right || "");
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseSteps(raw) {
  try {
    const data = JSON.parse(raw || "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function jsonResponse(body, status, cache) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cache,
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
    },
  });
}

function methodNotAllowed(allow) {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: { allow, "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export async function handleTestAgentJwks(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { allow: "GET, HEAD, OPTIONS", "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS" },
    });
  }
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD, OPTIONS");
  const secret = readPrivateJwk(env && env.SACP_TEST_AGENT_PRIVATE_JWK);
  if (!secret) return jsonResponse({ error: "not_configured" }, 503, "no-store");
  const pub = await publishedTestJwk(secret);
  const body = JSON.stringify({ keys: [pub] });
  if (body.includes(secret.d)) return jsonResponse({ error: "not_configured" }, 503, "no-store");
  return new Response(request.method === "HEAD" ? null : body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=300",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function handleAgentRegistry(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS" } });
  }
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD, OPTIONS");
  let rows = [];
  try {
    if (env && env.CERTIFICATES) {
      const result = await env.CERTIFICATES.prepare(
        "SELECT agent_id, jwks_url, kid, jwk_json, shop_url, status FROM registered_agents WHERE status = 'active' ORDER BY agent_id, kid"
      ).all();
      rows = result && Array.isArray(result.results) ? result.results : [];
    }
  } catch {
    rows = [];
  }
  const agents = [];
  for (const row of rows) {
    let jwk = null;
    try {
      jwk = JSON.parse(row.jwk_json || "null");
    } catch {
      jwk = null;
    }
    const pub = publicJwk(jwk);
    if (!pub) continue;
    agents.push({
      agent_id: row.agent_id,
      jwks_url: row.jwks_url || null,
      kid: row.kid || pub.kid || null,
      jwk: pub,
      shop_url: row.shop_url || null,
      status: "active",
    });
  }
  return new Response(request.method === "HEAD" ? null : JSON.stringify({ agents }), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
    },
  });
}

async function signingKid(jwk) {
  if (typeof jwk.kid === "string" && jwk.kid) return jwk.kid;
  return ed25519Thumbprint(jwk);
}

export async function signSacpRequest({ privateJwk, method, url, body, idempotencyKey, agentId, signatureAgent }) {
  const jwk = privateJwk;
  if (!jwk || !jwk.d || !jwk.x) throw new Error("missing test agent key");
  const kid = await signingKid(jwk);
  const methodUpper = String(method || "POST").toUpperCase();
  const headers = {
    "SACP-Agent-Id": agentId || TEST_AGENT_ID,
    "SACP-Agent-Phase": "checkout",
    "SACP-Version": "1",
    "Signature-Agent": '"' + signatureAgent + '"',
    "User-Agent": USER_AGENT,
  };
  const covered = ["@method", "@target-uri"];
  if (body != null) {
    headers["Content-Type"] = "application/json";
    headers["Content-Digest"] = "sha-256=:" + bytesToBase64(await sha256Bytes(body)) + ":";
    headers["Idempotency-Key"] = '"' + idempotencyKey + '"';
    covered.push("content-type", "content-digest");
  }
  covered.push("sacp-agent-id", "sacp-agent-phase");
  if (body != null) covered.push("idempotency-key");
  covered.push("signature-agent");
  const created = Math.floor(Date.now() / 1000);
  const expires = created + 300;
  const nonce = "n-" + randomHex(8);
  const params = "(" + covered.map((name) => '"' + name + '"').join(" ") + ')';
  const paramsInner = params + ';created=' + created + ';expires=' + expires + ';nonce="' + nonce + '";keyid="' + kid + '";alg="ed25519";tag="sacp-1"';
  const lookup = {
    "content-type": headers["Content-Type"] || "",
    "content-digest": headers["Content-Digest"] || "",
    "sacp-agent-id": headers["SACP-Agent-Id"],
    "sacp-agent-phase": headers["SACP-Agent-Phase"],
    "idempotency-key": headers["Idempotency-Key"] || "",
    "signature-agent": headers["Signature-Agent"],
  };
  const lines = covered.map((name) => {
    if (name === "@method") return '"@method": ' + methodUpper;
    if (name === "@target-uri") return '"@target-uri": ' + url;
    return '"' + name + '": ' + (lookup[name] || "");
  });
  lines.push('"@signature-params": ' + paramsInner);
  const signatureBase = lines.join("\n");
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "OKP", crv: "Ed25519", x: jwk.x, d: jwk.d },
    { name: "Ed25519" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign({ name: "Ed25519" }, key, new TextEncoder().encode(signatureBase));
  headers["Signature-Input"] = "sacp1=" + paramsInner;
  headers.Signature = "sacp1=:" + bytesToBase64(signature) + ":";
  return { headers, body, signatureBase, kid };
}

function resolveAgainst(base, path) {
  if (!path || typeof path !== "string") return "";
  if (/^https:\/\//i.test(path)) return path;
  const origin = new URL(base).origin;
  return origin + (path.startsWith("/") ? path : "/" + path);
}

function fillTemplate(path, vars) {
  return String(path)
    .replaceAll("{id}", encodeURIComponent(vars.id || ""))
    .replaceAll("{checkout_id}", encodeURIComponent(vars.checkout_id || ""));
}

async function readBody(response) {
  const text = await response.text();
  const slice = text.slice(0, 65536);
  try {
    return { text: slice, json: slice ? JSON.parse(slice) : null };
  } catch {
    return { text: slice, json: null };
  }
}

function problemText(json, fallback) {
  if (json && typeof json.detail === "string" && json.detail.trim()) return json.detail.trim().slice(0, 400);
  if (json && typeof json.title === "string" && json.title.trim()) return json.title.trim().slice(0, 400);
  return fallback;
}

function findArticle(json, id) {
  if (!json || typeof json !== "object") return null;
  if (json.id === id || json.sku === id) return json;
  const lists = [json.items, json.products, json.results, json.catalog].filter(Array.isArray);
  for (const list of lists) {
    const found = list.find((item) => item && (item.id === id || item.sku === id));
    if (found) return found;
  }
  return null;
}

function orderIdOf(body) {
  if (!body || typeof body !== "object") return "";
  if (typeof body.order_id === "string" && body.order_id) return body.order_id;
  const order = body.order;
  if (order && typeof order === "object") {
    if (typeof order.order_id === "string" && order.order_id) return order.order_id;
    if (typeof order.id === "string" && order.id) return order.id;
  }
  return "";
}

function fundsCaptured(body) {
  if (!body || typeof body !== "object") return false;
  const payment = String(body.payment && body.payment.status || "").toLowerCase();
  const order = String(body.order && body.order.status || "").toLowerCase();
  // confirmed + authorized still needs POST /capture. A paid order or a captured payment does not.
  return payment === "captured" || order === "paid";
}

function totalsAreOneUsd(body) {
  const totals = [];
  if (body && body.total) totals.push(body.total);
  if (body && body.order && body.order.total) totals.push(body.order.total);
  if (body && body.terms && body.terms.total) totals.push(body.terms.total);
  return totals.every((total) => isOneUsdPrice(total));
}

function refundOf(body) {
  if (!body || typeof body !== "object") return { id: "", done: false, amountOk: true };
  const nested = body.refund && typeof body.refund === "object" ? body.refund : null;
  const status = String((nested && nested.status) || body.status || "").toLowerCase();
  const done = status === "refunded" || status === "completed" || status === "succeeded" || status === "complete" || status === "accepted";
  const id = (typeof body.refund_id === "string" && body.refund_id)
    || (nested && (nested.id || nested.refund_id))
    || (done && typeof body.return_id === "string" ? body.return_id : "")
    || "";
  const amounts = [];
  if (body.amount) amounts.push(body.amount);
  if (nested && (nested.amount != null || nested.currency || nested.unit_amount != null || nested.amount_minor != null)) amounts.push(nested);
  const amountOk = amounts.every((amount) => isOneUsdPrice(amount));
  return { id: String(id || ""), done, amountOk, status };
}

function stepRecord(step, status, extra) {
  return {
    step,
    timestamp: new Date().toISOString(),
    status,
    order_id: extra && extra.order_id || null,
    refund_id: extra && extra.refund_id || null,
    http_status: extra && extra.http_status != null ? extra.http_status : null,
    error: extra && extra.error || null,
  };
}

// Workers before compatibility date 2026-12-22 throw on redirect: "error" unless
// fetch_redirect_error is enabled. "manual" returns the 3xx response on every
// runtime. Reject the whole 3xx range here so a redirect is never followed.
async function fetchNoRedirect(fetchImpl, url, init) {
  const response = await fetchImpl(url, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
  if (response.status >= 300 && response.status < 400) {
    if (response.body && typeof response.body.cancel === "function") {
      try {
        await response.body.cancel();
      } catch {
        // Dropping the redirect body must not replace the rejection.
      }
    }
    throw new TypeError("unexpected redirect");
  }
  return response;
}

async function shopFetch(fetchImpl, url, init) {
  const response = await fetchNoRedirect(fetchImpl, url, init);
  const parsed = await readBody(response);
  return { response, ...parsed };
}

export async function runRoundTrip(options) {
  const fetchImpl = options.fetchImpl || fetch;
  const allowPrivate = options.allowPrivate === true;
  const agentId = options.agentId || TEST_AGENT_ID;
  const signatureAgent = options.signatureAgent || TEST_AGENT_JWKS;
  const article = options.testArticleId || TEST_ARTICLE_ID;
  const steps = [];
  const onStep = options.onStep;
  const note = async (record) => {
    steps.push(record);
    if (onStep) await onStep(record, steps);
    return record;
  };
  const fail = async (step, message, extra) => {
    await note(stepRecord(step, "failed", { ...extra, error: message }));
    return { ok: false, failing_step: step, error_message: message, steps, order_id: extra && extra.order_id || null, refund_id: extra && extra.refund_id || null };
  };

  const shop = publicHttpsUrl(options.shopUrl, allowPrivate);
  if (!shop.ok) return fail("discover", shop.error, { http_status: null });
  const discoveryInput = options.discoveryUrl || (shop.origin + "/.well-known/sacp.json");
  const discoveryUrl = publicHttpsUrl(discoveryInput, allowPrivate);
  if (!discoveryUrl.ok) return fail("discover", discoveryUrl.error, { http_status: null });
  const allowedOrigins = [shop.origin, discoveryUrl.origin];

  let discoveryResponse;
  try {
    discoveryResponse = await shopFetch(fetchImpl, discoveryUrl.href, {
      method: "GET",
      headers: { accept: "application/json", "user-agent": USER_AGENT, "sacp-agent-id": agentId },
    });
  } catch (err) {
    return fail("discover", "Discovery could not be reached. " + String((err && err.message) || err).slice(0, 180), { http_status: null });
  }
  if (!discoveryResponse.response.ok || !discoveryResponse.json || typeof discoveryResponse.json !== "object") {
    return fail("discover", problemText(discoveryResponse.json, "Discovery did not return SACP JSON."), { http_status: discoveryResponse.response.status });
  }
  await note(stepRecord("discover", "ok", { http_status: discoveryResponse.response.status }));
  const endpoints = discoveryResponse.json.endpoints && typeof discoveryResponse.json.endpoints === "object" ? discoveryResponse.json.endpoints : {};
  const catalogPath = endpoints.catalog_product || "/sacp/v1/catalog/product/{id}";
  const searchPath = endpoints.catalog_search || "/sacp/v1/catalog/search";
  const preparePath = endpoints.checkout_prepare || "/sacp/v1/checkout/prepare";
  const returnsPath = endpoints.returns_create || endpoints.returns || "/sacp/v1/returns";

  const catalogUrl = resolveAgainst(discoveryUrl.href, fillTemplate(catalogPath, { id: article }));
  if (!allowedOrigins.includes(new URL(catalogUrl).origin)) {
    return fail("catalog_lookup", "The catalog endpoint is on a different host than the shop.", { http_status: null });
  }
  let catalogResponse;
  try {
    catalogResponse = await shopFetch(fetchImpl, catalogUrl, {
      method: "GET",
      headers: {
        accept: "application/json",
        "user-agent": USER_AGENT,
        "sacp-agent-id": agentId,
        "sacp-agent-phase": "shopping",
        "sacp-version": "1",
      },
    });
  } catch (err) {
    return fail("catalog_lookup", "The catalog could not be reached. " + String((err && err.message) || err).slice(0, 180), { http_status: null });
  }
  let product = catalogResponse.response.ok ? findArticle(catalogResponse.json, article) : null;
  if (!product) {
    const searchUrl = resolveAgainst(discoveryUrl.href, searchPath);
    if (!allowedOrigins.includes(new URL(searchUrl).origin)) {
      return fail("catalog_lookup", "The catalog search endpoint is on a different host than the shop.", { http_status: catalogResponse.response.status });
    }
    try {
      const search = await shopFetch(fetchImpl, searchUrl, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "user-agent": USER_AGENT,
          "sacp-agent-id": agentId,
          "sacp-agent-phase": "shopping",
        },
        body: JSON.stringify({ query: article, limit: 20 }),
      });
      product = search.response.ok ? findArticle(search.json, article) : null;
      if (!product) {
        return fail("catalog_lookup", "The test article " + article + " was not found.", { http_status: search.response.status || catalogResponse.response.status });
      }
    } catch (err) {
      return fail("catalog_lookup", "The test article " + article + " was not found. " + String((err && err.message) || err).slice(0, 120), { http_status: catalogResponse.response.status });
    }
  }
  if (!productIsOneUsd(product)) {
    return fail("catalog_lookup", "The test article must cost 1.00 USD (100 minor units). " + article + " does not.", { http_status: catalogResponse.response.status });
  }
  await note(stepRecord("catalog_lookup", "ok", { http_status: catalogResponse.response.ok ? catalogResponse.response.status : 200 }));

  const privateJwk = options.privateJwk;
  if (!privateJwk) {
    return fail("test_buy", "The test agent signing key is not configured.", { http_status: null });
  }

  const prepareUrl = resolveAgainst(discoveryUrl.href, preparePath);
  if (!allowedOrigins.includes(new URL(prepareUrl).origin)) {
    return fail("test_buy", "The checkout endpoint is on a different host than the shop.", { http_status: null });
  }
  const prepareBody = JSON.stringify({
    agent: { id: agentId, name: "SACP Test Agent", agent_phase: "checkout", checkout_mode: "autonomous" },
    items: [{ id: article, qty: 1 }],
    settlement: "test",
    payment_handoff: "card",
  });
  const signedPost = async (url, payload) => {
    const body = JSON.stringify(payload);
    const signed = await signSacpRequest({
      privateJwk,
      method: "POST",
      url,
      body,
      idempotencyKey: crypto.randomUUID(),
      agentId,
      signatureAgent,
    });
    return shopFetch(fetchImpl, url, { method: "POST", headers: signed.headers, body });
  };
  let prepared;
  try {
    prepared = await signedPost(prepareUrl, JSON.parse(prepareBody));
  } catch (err) {
    return fail("test_buy", "Checkout prepare could not be reached. " + String((err && err.message) || err).slice(0, 180), { http_status: null });
  }
  if (!prepared.response.ok || !prepared.json) {
    return fail("test_buy", problemText(prepared.json, "Checkout prepare failed."), { http_status: prepared.response.status });
  }
  if (!totalsAreOneUsd(prepared.json)) {
    return fail("test_buy", "Checkout prepare did not total 1.00 USD.", { http_status: prepared.response.status });
  }
  let bought = prepared.json;
  let orderId = orderIdOf(bought);
  let buyStatus = prepared.response.status;
  const checkoutIdOf = (body) => (body && typeof body.checkout_id === "string" ? body.checkout_id : "");
  let checkoutId = checkoutIdOf(bought);
  if (!fundsCaptured(bought) && String(bought.status || "").toLowerCase() !== "confirmed") {
    const confirmPath = endpoints.checkout_confirm
      || (endpoints.checkout_status ? String(endpoints.checkout_status).replace(/\/?$/, "/confirm") : "/sacp/v1/checkout/{checkout_id}/confirm");
    const confirmUrl = resolveAgainst(discoveryUrl.href, fillTemplate(confirmPath, { checkout_id: checkoutId, id: checkoutId }));
    if (!checkoutId || !allowedOrigins.includes(new URL(confirmUrl).origin)) {
      return fail("test_buy", "The shop did not complete the 1.00 USD purchase. Status is " + String(bought.status || "unknown") + " and no order id was issued.", { http_status: prepared.response.status });
    }
    const confirmPayload = { agent: { id: agentId, name: "SACP Test Agent", agent_phase: "checkout", checkout_mode: "autonomous" } };
    if (typeof bought.terms_hash === "string" && bought.terms_hash) confirmPayload.terms_hash = bought.terms_hash;
    let confirmed;
    try {
      confirmed = await signedPost(confirmUrl, confirmPayload);
    } catch (err) {
      return fail("test_buy", "Checkout confirm could not be reached. " + String((err && err.message) || err).slice(0, 180), { http_status: prepared.response.status });
    }
    if (!confirmed.response.ok || !confirmed.json || !totalsAreOneUsd(confirmed.json)) {
      const status = confirmed.json && confirmed.json.status ? String(confirmed.json.status) : "unknown";
      return fail("test_buy", problemText(confirmed.json, "The shop did not complete the 1.00 USD purchase. Status is " + status + " and no order id was issued."), { http_status: confirmed.response.status });
    }
    bought = confirmed.json;
    orderId = orderIdOf(bought) || orderId;
    checkoutId = checkoutIdOf(bought) || checkoutId;
    buyStatus = confirmed.response.status;
    if (!fundsCaptured(bought) && String(bought.status || "").toLowerCase() !== "confirmed") {
      return fail("test_buy", "The shop did not complete the 1.00 USD purchase. Status is " + String(bought.status || "unknown") + " and no order id was issued.", { http_status: confirmed.response.status });
    }
  }
  await note(stepRecord("test_buy", "ok", { http_status: buyStatus, order_id: orderId }));

  if (!fundsCaptured(bought)) {
    const capturePath = endpoints.checkout_capture || "/sacp/v1/checkout/{checkout_id}/capture";
    const captureUrl = resolveAgainst(discoveryUrl.href, fillTemplate(capturePath, { checkout_id: checkoutId, id: checkoutId }));
    if (!checkoutId || !allowedOrigins.includes(new URL(captureUrl).origin)) {
      return fail("capture", "The shop confirmed the order but did not give a capture endpoint.", { http_status: null, order_id: orderId });
    }
    let captured;
    try {
      captured = await signedPost(captureUrl, {});
    } catch (err) {
      return fail("capture", "Checkout capture could not be reached. " + String((err && err.message) || err).slice(0, 180), { http_status: null, order_id: orderId });
    }
    if (!captured.response.ok || !captured.json || !fundsCaptured(captured.json) || !totalsAreOneUsd(captured.json)) {
      const paymentStatus = captured.json && captured.json.payment && captured.json.payment.status;
      const orderStatus = captured.json && captured.json.order && captured.json.order.status;
      return fail("capture", problemText(captured.json, "Checkout capture did not capture the 1.00 USD payment. Payment status is " + String(paymentStatus || orderStatus || "unknown") + "."), { http_status: captured.response.status, order_id: orderId });
    }
    bought = captured.json;
    orderId = orderIdOf(bought) || orderId;
    checkoutId = checkoutIdOf(bought) || checkoutId;
    await note(stepRecord("capture", "ok", { http_status: captured.response.status, order_id: orderId }));
  }

  const returnsUrl = resolveAgainst(discoveryUrl.href, returnsPath);
  if (!allowedOrigins.includes(new URL(returnsUrl).origin)) {
    return fail("refund", "The returns endpoint is on a different host than the shop.", { http_status: null, order_id: orderId });
  }
  checkoutId = checkoutIdOf(bought) || checkoutId || (typeof prepared.json.checkout_id === "string" ? prepared.json.checkout_id : "");
  const returnBody = JSON.stringify({
    agent: { id: agentId, name: "SACP Test Agent", agent_phase: "checkout", checkout_mode: "autonomous" },
    checkout_id: checkoutId,
    order_id: orderId,
    items: [{ id: article, qty: 1, reason: "SACP paid registration round trip. Refund the 1.00 USD test purchase." }],
  });
  let returned;
  try {
    const signed = await signSacpRequest({
      privateJwk,
      method: "POST",
      url: returnsUrl,
      body: returnBody,
      idempotencyKey: crypto.randomUUID(),
      agentId,
      signatureAgent,
    });
    returned = await shopFetch(fetchImpl, returnsUrl, { method: "POST", headers: signed.headers, body: returnBody });
  } catch (err) {
    return fail("refund", "The refund call could not be reached. " + String((err && err.message) || err).slice(0, 180), { http_status: null, order_id: orderId });
  }
  const refund = refundOf(returned.json);
  if (!returned.response.ok || !refund.done || !refund.id || !refund.amountOk) {
    const status = refund.status || (returned.json && returned.json.status) || "unknown";
    const message = refund.done && !refund.amountOk
      ? "The refund amount was not 1.00 USD."
      : problemText(returned.json, "The 1.00 USD refund did not complete. Status is " + status + ".");
    return fail("refund", message, { http_status: returned.response.status, order_id: orderId, refund_id: refund.id || null });
  }
  await note(stepRecord("refund", "ok", { http_status: returned.response.status, order_id: orderId, refund_id: refund.id }));
  return { ok: true, steps, order_id: orderId, refund_id: refund.id, checkout_id: checkoutId };
}

async function registrationById(env, id) {
  return env.CERTIFICATES.prepare(REG_SELECT + " WHERE id = ?").bind(id).first();
}

async function registrationByCertificate(env, id) {
  return env.CERTIFICATES.prepare(REG_SELECT + " WHERE certificate_id = ?").bind(id).first();
}

async function registrationByPayment(env, ref) {
  return env.CERTIFICATES.prepare(REG_SELECT + " WHERE payment_ref = ?").bind(ref).first();
}

async function saveRegistration(env, row) {
  await env.CERTIFICATES.prepare(
    "UPDATE registrations SET status = ?, shop_url = ?, discovery_url = ?, test_article_id = ?, agent_id = ?, jwks_url = ?, kid = ?, jwk_json = ?, customer_email = ?, failing_step = ?, error_message = ?, steps_json = ?, updated_at = ?, registered_at = ? WHERE id = ?"
  ).bind(
    row.status,
    row.shop_url || null,
    row.discovery_url || null,
    row.test_article_id || TEST_ARTICLE_ID,
    row.agent_id || null,
    row.jwks_url || null,
    row.kid || null,
    row.jwk_json || null,
    row.customer_email || null,
    row.failing_step || null,
    row.error_message || null,
    row.steps_json || "[]",
    row.updated_at,
    row.registered_at || null,
    row.id
  ).run();
}

export async function openPaidRegistration(env, fields) {
  try {
    if (!env || !env.CERTIFICATES || !fields || !fields.certificateId) return null;
    const existing = await env.CERTIFICATES.prepare(
      "SELECT id, access_token FROM registrations WHERE certificate_id = ?"
    ).bind(fields.certificateId).first();
    if (existing && existing.id) return { id: existing.id, token: existing.access_token || "" };
    const now = new Date().toISOString();
    const id = newRegistrationId();
    const token = randomHex(32);
    const provider = fields.provider === "paypal" || fields.provider === "stripe" ? fields.provider : null;
    await env.CERTIFICATES.prepare(
      "INSERT INTO registrations (id, certificate_id, status, shop_url, discovery_url, test_article_id, agent_id, jwks_url, kid, jwk_json, customer_email, payment_provider, payment_ref, failing_step, error_message, steps_json, access_token, created_at, updated_at, registered_at) VALUES (?, ?, 'paid', ?, NULL, 'SACP-TEST-USD-1', NULL, NULL, NULL, NULL, ?, ?, ?, NULL, NULL, '[]', ?, ?, ?, NULL)"
    ).bind(id, fields.certificateId, fields.shopUrl || null, fields.email || null, provider, fields.paymentRef || null, token, now, now).run();
    return { id, token };
  } catch (err) {
    const message = String((err && err.message) || err);
    if (/unique/i.test(message) && fields && fields.certificateId) {
      try {
        const again = await env.CERTIFICATES.prepare(
          "SELECT id, access_token FROM registrations WHERE certificate_id = ?"
        ).bind(fields.certificateId).first();
        if (again && again.id) return { id: again.id, token: again.access_token || "" };
      } catch {
        // The duplicate row could not be read. The certificate itself is already stored.
      }
    }
    console.log(JSON.stringify({ event: "registration_link_skipped", message: message.slice(0, 300) }));
    return null;
  }
}

export async function statusUrlForCertificate(env, certificateId) {
  try {
    if (!env || !env.CERTIFICATES || !certificateId) return null;
    const row = await env.CERTIFICATES.prepare(
      "SELECT id, access_token FROM registrations WHERE certificate_id = ?"
    ).bind(certificateId).first();
    if (!row || !row.id || !row.access_token) return null;
    return AUTHORITY + "/verification/status/" + row.id + "?token=" + encodeURIComponent(row.access_token);
  } catch {
    return null;
  }
}

export async function registrationPathForCertificate(env, certificateId) {
  try {
    if (!env || !env.CERTIFICATES || !certificateId) return "";
    const row = await env.CERTIFICATES.prepare(
      "SELECT id FROM registrations WHERE certificate_id = ?"
    ).bind(certificateId).first();
    return row && row.id ? "/verification/status/" + row.id : "";
  } catch {
    return "";
  }
}

async function ensureSigningAgent(env, row) {
  if (row.agent_id || row.kid || row.jwk_json) return;
  const secret = readPrivateJwk(env && env.SACP_TEST_AGENT_PRIVATE_JWK);
  if (!secret) return;
  const pub = await publishedTestJwk(secret);
  if (!pub || !pub.kid) return;
  row.agent_id = TEST_AGENT_ID;
  row.kid = pub.kid;
  row.jwk_json = JSON.stringify(pub);
  row.jwks_url = TEST_AGENT_JWKS;
}

async function upsertAgent(env, row) {
  if (!row.agent_id || !row.kid || !row.jwk_json) return;
  const now = row.updated_at || new Date().toISOString();
  await env.CERTIFICATES.prepare(
    "INSERT INTO registered_agents (id, agent_id, jwks_url, kid, jwk_json, shop_url, registration_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?) ON CONFLICT(agent_id, kid) DO UPDATE SET jwks_url = excluded.jwks_url, jwk_json = excluded.jwk_json, shop_url = excluded.shop_url, registration_id = excluded.registration_id, status = 'active', updated_at = excluded.updated_at"
  ).bind("ra-" + randomHex(8), row.agent_id, row.jwks_url || null, row.kid, row.jwk_json, row.shop_url || null, row.id, now, now).run();
}

async function activateCertificate(env, certificateId) {
  if (!env || !env.CERTIFICATES || !certificateId) return;
  try {
    await env.CERTIFICATES.prepare(
      "UPDATE certificates SET status = 'valid' WHERE id = ? AND status != 'revoked'"
    ).bind(certificateId).run();
  } catch (err) {
    console.log(JSON.stringify({ event: "certificate_activate_skipped", message: String((err && err.message) || err).slice(0, 200) }));
  }
}

export async function sendRegistrationEmail(env, note) {
  const email = note && note.email;
  if (!email) {
    console.log(JSON.stringify({ event: "registration_email_skipped", reason: "no_recipient", certificate_id: (note && note.certificateId) || "" }));
    return "skipped";
  }
  const key = env && env.EMAIL_API_KEY;
  const url = env && env.EMAIL_API_URL;
  if (!key || !url) {
    console.log(JSON.stringify({ event: "registration_email_skipped", reason: "credentials_unset", certificate_id: note.certificateId || "" }));
    return "skipped";
  }
  const sv = note.sv === true;
  const subject = sv ? "SACP-registreringen är klar" : "SACP registration is complete";
  const certificate = AUTHORITY + "/verify/" + note.certificateId;
  const text = sv
    ? "Butiken är registrerad för SACP-verifieringsmärket.\n\nButik: " + note.shopUrl + "\nCertifikat: " + certificate + "\nStatus: " + note.statusUrl + "\n\nTestköpet på 1.00 USD är återbetalt. SACP är ett öppet utkast (1.5.0-draft). Det är inte en ISO-standard.\n\nFrågor: info@linespotting.com\nIntegritet: https://linespotting.com/privacy-policy/\n"
    : "Your shop is registered for the SACP Verification Mark.\n\nShop: " + note.shopUrl + "\nCertificate: " + certificate + "\nStatus: " + note.statusUrl + "\n\nThe 1.00 USD test purchase was refunded. SACP is an open draft (1.5.0-draft). It is not an ISO standard.\n\nQuestions: info@linespotting.com\nPrivacy: https://linespotting.com/privacy-policy/\n";
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ to: email, subject, text }),
    });
    if (!response.ok) {
      console.log(JSON.stringify({ event: "registration_email_failed", status: response.status, certificate_id: note.certificateId || "" }));
      return "failed";
    }
    return "sent";
  } catch (err) {
    console.log(JSON.stringify({ event: "registration_email_failed", message: String((err && err.message) || err).slice(0, 200), certificate_id: note.certificateId || "" }));
    return "failed";
  }
}

function stageState(row, stage) {
  const order = ["paid", "details", "test_buy", "refund", "registered"];
  if (row.status === "registered") return stage === "registered" ? "done" : "done";
  let cursor = row.status;
  if (cursor === "failed") {
    const failing = row.failing_step || "";
    if (failing === "refund") cursor = "refund";
    else if (failing === "register") cursor = "registered";
    else if (failing === "details") cursor = "details";
    else cursor = "test_buy";
  }
  if (!order.includes(cursor)) cursor = "paid";
  const at = order.indexOf(cursor);
  const idx = order.indexOf(stage);
  if (row.status === "failed" && idx === at) return "failed";
  if (idx < at) return "done";
  if (idx === at) return "current";
  return "pending";
}

async function mintRegistrationLicense(env, row) {
  const secret = env && env.SACP_SANDBOX_LICENSE_SECRET;
  if (!secret || !row) return "";
  let paidUntil = null;
  let domain = "";
  try {
    if (row.certificate_id && env.CERTIFICATES) {
      const cert = await env.CERTIFICATES.prepare(
        "SELECT paid_until, domain, shop_url FROM certificates WHERE id = ?"
      ).bind(row.certificate_id).first();
      if (cert) {
        paidUntil = cert.paid_until || null;
        domain = cert.domain || "";
        if (!domain && cert.shop_url) {
          try { domain = new URL(cert.shop_url).hostname; } catch { domain = ""; }
        }
      }
    }
  } catch {
    // Certificate columns may be missing on an older database. Mint from the registration row.
  }
  if (!domain && row.shop_url) {
    try { domain = new URL(row.shop_url).hostname; } catch { domain = ""; }
  }
  return mintSandboxLicense(secret, {
    plan: "verification",
    domain,
    certificate_id: row.certificate_id || "",
    exp: sandboxLicenseExpiry(paidUntil),
  });
}

function sandboxLicenseHtml(license, sv) {
  if (!license) return "";
  return "<h2>" + (sv ? "Sandbox-nyckel" : "Sandbox key") + "</h2>"
    + "<p>" + (sv
      ? "Den betalda verifieringen ger en ettårig Sandbox Access API-nyckel för <a href=\"https://sandbox.standardagentcommerceprotocol.org/\">sandbox.standardagentcommerceprotocol.org</a>. Skicka den som <code>Authorization: Bearer</code> eller <code>X-SACP-Sandbox-Key</code>. Nyckeln är inte hemligheten som signerar den."
      : "Paid verification issues a 1-year Sandbox Access API Key for <a href=\"https://sandbox.standardagentcommerceprotocol.org/\">sandbox.standardagentcommerceprotocol.org</a>. Send it as <code>Authorization: Bearer</code> or <code>X-SACP-Sandbox-Key</code>. The key is not the secret that signs it.")
    + "</p><p><code>" + esc(license) + "</code></p>";
}

function statusHtml(row, sv, token, banner, price, sandboxLicense) {
  const stages = [
    ["paid", sv ? "Betald" : "Paid"],
    ["details", sv ? "Uppgifter" : "Details"],
    ["test_buy", sv ? "Testköp" : "Test buy"],
    ["refund", sv ? "Återbetalning" : "Refund"],
    ["registered", sv ? "Registrerad" : "Registered"],
  ];
  const word = {
    done: sv ? "Klar" : "Done",
    current: sv ? "Nu" : "Current",
    failed: sv ? "Misslyckades" : "Failed",
    pending: sv ? "Väntar" : "Waiting",
  };
  const tracker = stages.map(([id, label]) => {
    const state = row.status === "registered" ? "done" : stageState(row, id);
    return "<li><strong>" + esc(label) + "</strong> — " + esc(word[state] || state) + "</li>";
  }).join("");
  const steps = parseSteps(row.steps_json);
  const log = steps.length
    ? "<h2>" + (sv ? "Steg" : "Steps") + "</h2><ol>" + steps.map((step) => {
      const bits = [esc(step.step), esc(step.status), esc(step.timestamp || "")];
      if (step.http_status != null) bits.push("HTTP " + esc(String(step.http_status)));
      if (step.order_id) bits.push((sv ? "order " : "order ") + esc(step.order_id));
      if (step.refund_id) bits.push((sv ? "återbetalning " : "refund ") + esc(step.refund_id));
      if (step.error) bits.push(esc(step.error));
      return "<li>" + bits.join(" · ") + "</li>";
    }).join("") + "</ol>"
    : "<p>" + (sv ? "Inget test har körts ännu." : "No test has run yet.") + "</p>";
  const error = banner || row.error_message || "";
  const errorHtml = error ? '<p class="note">' + esc(error) + "</p>" : "";
  const certificate = row.status === "registered" && row.certificate_id
    ? "<p><a href=\"/verify/" + esc(row.certificate_id) + "\">" + (sv ? "Certifikat " : "Certificate ") + esc(row.certificate_id) + "</a></p>"
    : "";
  const locked = row.status === "registered";
  const discoveryDefault = row.discovery_url || (row.shop_url ? String(row.shop_url).replace(/\/$/, "") + "/.well-known/sacp.json" : "");
  const form = locked
    ? ""
    : "<form class=\"buy\" method=\"post\" action=\"/api/verification/registrations/" + esc(row.id) + "/details\">"
      + "<input type=\"hidden\" name=\"token\" value=\"" + esc(token || "") + "\">"
      + "<input type=\"hidden\" name=\"certificate_id\" value=\"" + esc(row.certificate_id || "") + "\">"
      + "<label>" + (sv ? "Butiksadress" : "Shop URL") + " <input name=\"shop_url\" type=\"url\" required placeholder=\"https://shop.example\" value=\"" + esc(row.shop_url || "") + "\"></label>"
      + "<label>" + (sv ? "Upptäcktsadress" : "Discovery URL") + " <input name=\"discovery_url\" type=\"url\" placeholder=\"https://shop.example/.well-known/sacp.json\" value=\"" + esc(discoveryDefault) + "\"></label>"
      + "<label>" + (sv ? "Testartikel" : "Test article") + " <input name=\"test_article_id\" required value=\"" + esc(row.test_article_id || TEST_ARTICLE_ID) + "\"></label>"
      + "<label>" + (sv ? "Agent-id, valfritt" : "Agent id, optional") + " <input name=\"agent_id\" value=\"" + esc(row.agent_id || "") + "\"></label>"
      + "<label>" + (sv ? "JWKS-adress, valfri" : "JWKS URL, optional") + " <input name=\"jwks_url\" type=\"url\" value=\"" + esc(row.jwks_url || "") + "\"></label>"
      + "<label>kid <input name=\"kid\" value=\"" + esc(row.kid || "") + "\"></label>"
      + "<button type=\"submit\">" + (sv ? "Spara uppgifter" : "Save details") + "</button>"
      + "</form>";
  const canRun = !locked && row.shop_url && row.status !== "paid";
  const runLabel = row.status === "failed" ? (sv ? "Försök igen" : "Retry") : (sv ? "Kör 1 USD-testet" : "Run 1 USD round-trip test");
  const run = canRun
    ? "<form class=\"buy\" method=\"post\" action=\"/api/verification/registrations/" + esc(row.id) + "/run-test\">"
      + "<input type=\"hidden\" name=\"token\" value=\"" + esc(token || "") + "\">"
      + "<input type=\"hidden\" name=\"certificate_id\" value=\"" + esc(row.certificate_id || "") + "\">"
      + "<button type=\"submit\">" + runLabel + "</button></form>"
    : "";
  const title = sv ? "Registreringsstatus" : "Registration status";
  const yearly = price || (sv ? PRICE_SV_COPY : PRICE_EN_COPY);
  return "<p class=\"kicker\">" + (sv ? "Registrering" : "Registration") + "</p><h1>" + title + "</h1>"
    + "<p class=\"lede\">" + (sv
      ? "Fem steg. Betalningen är " + esc(yearly) + ". Testköpet är 1.00 USD och ska återbetalas. SACP är ett öppet utkast. Det är inte en ISO-standard."
      : "Five steps. The payment is " + esc(yearly) + ". The test purchase is 1.00 USD and is refunded. SACP is an open draft. It is not an ISO standard.")
    + "</p><ol class=\"verify-steps\">" + tracker + "</ol>"
    + errorHtml + certificate + sandboxLicenseHtml(sandboxLicense, sv) + form + run + log;
}

function statusLocation(url, row, token) {
  const secret = token || row.access_token || "";
  return url.origin + "/verification/status/" + row.id + (secret ? "?token=" + encodeURIComponent(secret) : "");
}

async function readInput(request) {
  const type = String(request.headers.get("content-type") || "").toLowerCase();
  if (type.includes("application/json")) {
    try {
      const data = await request.json();
      return { json: true, data: data && typeof data === "object" ? data : {} };
    } catch {
      return { error: "invalid_json" };
    }
  }
  try {
    const form = await request.formData();
    const data = {};
    for (const [key, value] of form.entries()) data[key] = typeof value === "string" ? value : "";
    return { json: false, data };
  } catch {
    return { error: "invalid_form" };
  }
}

async function authorize(env, id, token, certificateHint, readCertificate) {
  let row = null;
  if (REG_ID.test(id)) row = await registrationById(env, id);
  if (!row && CERT_ID.test(id)) row = await registrationByCertificate(env, id);
  if (!row && certificateHint && CERT_ID.test(certificateHint)) row = await registrationByCertificate(env, certificateHint);
  if (!row) return { error: "not_found" };
  if (token && tokenEqual(token, row.access_token)) return { row };
  const certId = CERT_ID.test(id) ? id : (CERT_ID.test(certificateHint || "") ? certificateHint : "");
  if (certId && row.certificate_id === certId && readCertificate) {
    const cert = await readCertificate(env, certId);
    if (cert) return { row };
  }
  return { error: "forbidden" };
}

async function pinCustomerJwk(jwksUrl, kid, allowPrivate, fetchImpl) {
  const checked = publicHttpsUrl(jwksUrl, allowPrivate);
  if (!checked.ok) return { error: checked.error };
  let response;
  try {
    response = await fetchNoRedirect(fetchImpl, checked.href, {
      method: "GET",
      headers: { accept: "application/json", "user-agent": USER_AGENT },
    });
  } catch {
    return { error: "The JWKS URL could not be reached." };
  }
  if (!response.ok) return { error: "The JWKS URL returned HTTP " + response.status + "." };
  const parsed = await readBody(response);
  const keys = parsed.json && Array.isArray(parsed.json.keys) ? parsed.json.keys : [parsed.json];
  const match = keys.find((key) => {
    if (!key || key.kty !== "OKP" || key.crv !== "Ed25519" || typeof key.x !== "string" || !key.x) return false;
    if (key.d) return false;
    if (!key.kid) return false;
    if (kid && key.kid !== kid) return false;
    return true;
  });
  if (!match) {
    return { error: kid ? "The JWKS has no Ed25519 key with that kid." : "The JWKS has no Ed25519 key." };
  }
  return { jwk: publicJwk(match), url: checked.href };
}

function articleId(value) {
  const id = String(value || TEST_ARTICLE_ID).trim() || TEST_ARTICLE_ID;
  return /^[A-Za-z0-9._-]{1,64}$/.test(id) ? id : "";
}

function agentIdOk(value) {
  const id = String(value || "").trim();
  if (!id) return "";
  return /^[A-Za-z0-9:._-]{1,128}$/.test(id) ? id : null;
}

const lookupHits = new Map();

function lookupAllowed(request) {
  const ip = String(request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "local").slice(0, 80);
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const hits = (lookupHits.get(ip) || []).filter((at) => now - at < windowMs);
  if (hits.length >= 12) {
    lookupHits.set(ip, hits);
    return false;
  }
  hits.push(now);
  lookupHits.set(ip, hits);
  if (lookupHits.size > 4000) lookupHits.delete(lookupHits.keys().next().value);
  return true;
}

async function sha256Hex(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value))));
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

function hexEqual(left, right) {
  let diff = left.length === right.length ? 0 : 1;
  const n = Math.max(left.length, right.length);
  for (let i = 0; i < n; i++) diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  return diff === 0;
}

async function paymentRefsMatch(stored, given) {
  const left = String(stored || "");
  const right = String(given || "").trim();
  const pairs = [
    [left, right],
    [left.replace(/^paypal:/, ""), right.replace(/^paypal:/, "")],
    [left.startsWith("paypal:") ? left : "paypal:" + left, right.startsWith("paypal:") ? right : "paypal:" + right],
  ];
  let matched = 0;
  for (const [a, b] of pairs) {
    const digests = await Promise.all([sha256Hex(a), sha256Hex(b)]);
    if (hexEqual(digests[0], digests[1])) matched = 1;
  }
  return matched === 1 && left.length > 0 && right.length > 0;
}

function registrationIdOf(value) {
  const match = /^RG-([0-9a-fA-F]{16})$/.exec(String(value || "").trim());
  return match ? "RG-" + match[1].toLowerCase() : "";
}

function lookupForm(sv, error) {
  const note = error ? '<p class="note">' + esc(error) + "</p>" : "";
  const title = sv ? "Hitta registreringen" : "Find your registration";
  const lede = sv
    ? "Ange registrerings-id (RG-...) och betalningsreferensen. Referensen är PayPal-prenumerationens eller orderns id, eller Stripe-sessionens eller betalningens id. Samma fel visas om paret inte stämmer."
    : "Enter the registration id (RG-...) and the payment reference. The reference is the PayPal subscription or order id, or the Stripe session or payment id. A mismatch shows the same message either way.";
  return "<p class=\"kicker\">" + (sv ? "Registrering" : "Registration") + "</p><h1>" + title + "</h1><p class=\"lede\">" + lede + "</p>" + note
    + "<form class=\"buy\" method=\"post\" action=\"/verification/status\">"
    + "<label>" + (sv ? "Registrerings-id" : "Registration ID") + " <input name=\"registration_id\" required maxlength=\"19\" pattern=\"RG-[0-9a-fA-F]{16}\" placeholder=\"RG-\" autocomplete=\"off\"></label>"
    + "<label>" + (sv ? "Betalningsreferens" : "Payment reference") + " <input name=\"payment_ref\" required maxlength=\"180\" autocomplete=\"off\"></label>"
    + "<button type=\"submit\">" + (sv ? "Visa status" : "Show status") + "</button></form>"
    + "<p>" + (sv ? "Statuslänken visas på skärmen direkt efter betalningen och skickas med e-post." : "The status link is shown on screen immediately after payment and is sent by email.") + "</p>";
}

export async function handlePaidRegistration(request, env, url, deps) {
  const path = url.pathname;
  const sv = deps.lang === "sv";
  const render = (title, description, main, canonical) => deps.page(title, description, main, canonical || path);
  const statusMatch = path.match(/^\/verification\/status\/(RG-[0-9a-f]{16}|AH-[0-9a-f]{16})\/?$/);
  const detailsMatch = path.match(/^\/api\/verification\/registrations\/(RG-[0-9a-f]{16}|AH-[0-9a-f]{16})\/details\/?$/);
  const runMatch = path.match(/^\/api\/verification\/registrations\/(RG-[0-9a-f]{16}|AH-[0-9a-f]{16})\/run-test\/?$/);
  const lookup = path === "/verification/status" || path === "/verification/status/";
  const apiLookup = path === "/api/verification/registrations/lookup";
  if (!statusMatch && !detailsMatch && !runMatch && !lookup && !apiLookup) return null;
  if (!env || !env.CERTIFICATES) {
    return render(sv ? "Registrering" : "Registration", sv ? "Registrering är inte tillgänglig." : "Registration is not available.", "<h1>" + (sv ? "Registrering" : "Registration") + "</h1><p>" + (sv ? "Registrering är inte tillgänglig." : "Registration is not available.") + "</p>", "/verification/");
  }

  if (lookup || apiLookup) {
    if (request.method === "GET" || request.method === "HEAD") {
      if (apiLookup) return methodNotAllowed("POST");
      const main = lookupForm(sv, "");
      return render(
        sv ? "Hitta registreringen" : "Find your registration",
        sv ? "Ange registrerings-id och betalningsreferens." : "Enter the registration id and the payment reference.",
        main,
        "/verification/status/"
      );
    }
    if (request.method !== "POST") return methodNotAllowed(apiLookup ? "POST" : "GET, HEAD, POST");
    const input = await readInput(request);
    const wantsJson = apiLookup || (input.json === true);
    const denied = sv ? "De uppgifterna matchar ingen registrering." : "Those details do not match a registration.";
    const limited = sv ? "Försök igen senare." : "Try again later.";
    const missing = sv ? "Ange registrerings-id och betalningsreferensen." : "Enter the registration id and the payment reference.";
    const fail = async (status, message, code) => {
      if (wantsJson) return jsonResponse({ error: code }, status, "no-store");
      const page = render(sv ? "Hitta registreringen" : "Find your registration", message, lookupForm(sv, message), "/verification/status/");
      const headers = new Headers(page.headers);
      return new Response(await page.text(), { status, headers });
    };
    if (!lookupAllowed(request)) return fail(429, limited, "rate_limited");
    if (input.error) return fail(400, missing, "invalid");
    const givenId = String((input.data && input.data.registration_id) || "").trim();
    const givenRef = String((input.data && (input.data.payment_ref || input.data.payment_reference)) || "").trim().slice(0, 180);
    if (!givenId || !givenRef) return fail(400, missing, "invalid");
    const id = registrationIdOf(givenId) || "RG-0000000000000000";
    const row = await registrationById(env, id);
    const stored = row && row.payment_ref ? String(row.payment_ref) : "paypal:0000000000000000";
    const matched = await paymentRefsMatch(stored, givenRef);
    if (!row || row.id !== id || !matched) return fail(401, denied, "no_match");
    const location = statusLocation(url, row);
    if (wantsJson) return jsonResponse({ url: location }, 200, "no-store");
    return Response.redirect(location, 303);
  }

  const id = (statusMatch || detailsMatch || runMatch)[1];
  if (statusMatch && (request.method === "GET" || request.method === "HEAD")) {
    const auth = await authorize(env, id, url.searchParams.get("token") || "", "", deps.readCertificate);
    if (auth.error) {
      const missing = sv ? "Den registreringen finns inte, eller så saknas nyckeln." : "That registration does not exist, or the token is missing.";
      const page = render(sv ? "Registrering" : "Registration", missing, "<h1>" + (sv ? "Registrering" : "Registration") + "</h1><p>" + missing + "</p>", "/verification/");
      return new Response(await page.text(), { status: auth.error === "forbidden" ? 401 : 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    }
    const row = auth.row;
    const token = tokenEqual(url.searchParams.get("token") || "", row.access_token) ? url.searchParams.get("token") : "";
    const sandboxLicense = await mintRegistrationLicense(env, row);
    if ((request.headers.get("accept") || "") === "application/json") {
      return jsonResponse(publicRegistration(row, sandboxLicense), 200, "no-store");
    }
    const main = statusHtml(row, sv, token, "", deps.price, sandboxLicense);
    return render(
      (sv ? "Registrering " : "Registration ") + row.id,
      sv ? "Status för den betalda SACP-registreringen." : "Status for this paid SACP registration.",
      main,
      "/verification/status/" + row.id
    );
  }

  if ((detailsMatch || runMatch) && request.method !== "POST") return methodNotAllowed("POST");
  if (!detailsMatch && !runMatch) return methodNotAllowed("GET, HEAD");

  const input = await readInput(request);
  if (input.error) {
    return jsonResponse({ error: input.error }, 400, "no-store");
  }
  const token = String((input.data && (input.data.token || input.data.access_token)) || url.searchParams.get("token") || "");
  const certificateHint = String((input.data && input.data.certificate_id) || "");
  const auth = await authorize(env, id, token, certificateHint, deps.readCertificate);
  if (auth.error) return jsonResponse({ error: auth.error === "forbidden" ? "unauthorized" : "not_found" }, auth.error === "forbidden" ? 401 : 404, "no-store");
  const row = auth.row;
  const allowPrivate = env.SACP_ALLOW_PRIVATE_URLS === "1";

  if (detailsMatch) {
    if (row.status === "registered") return jsonResponse({ error: "already_registered" }, 409, "no-store");
    const shop = publicHttpsUrl(input.data.shop_url, allowPrivate);
    if (!shop.ok) return finish(request, url, env, deps, row, token, shop.error, false);
    const discoveryRaw = String(input.data.discovery_url || "").trim() || (shop.origin + "/.well-known/sacp.json");
    const discovery = publicHttpsUrl(discoveryRaw, allowPrivate);
    if (!discovery.ok) return finish(request, url, env, deps, row, token, discovery.error, false);
    const article = articleId(input.data.test_article_id);
    if (!article) return finish(request, url, env, deps, row, token, "The test article id is not valid.", false);
    const agent = agentIdOk(input.data.agent_id);
    if (agent == null) return finish(request, url, env, deps, row, token, "The agent id is not valid.", false);
    const kid = String(input.data.kid || "").trim();
    if (kid && !/^[A-Za-z0-9_-]{1,128}$/.test(kid)) return finish(request, url, env, deps, row, token, "The kid is not valid.", false);
    let pinned = null;
    let jwks = "";
    if (String(input.data.jwks_url || "").trim()) {
      const result = await pinCustomerJwk(input.data.jwks_url, kid, allowPrivate, fetch);
      if (result.error) return finish(request, url, env, deps, row, token, result.error, false);
      pinned = result.jwk;
      jwks = result.url;
    }
    const now = new Date().toISOString();
    row.shop_url = shop.href;
    row.discovery_url = discovery.href;
    row.test_article_id = article;
    row.agent_id = agent || (pinned ? "agent:" + pinned.kid : null);
    row.jwks_url = jwks || null;
    row.kid = pinned ? pinned.kid : (kid || null);
    row.jwk_json = pinned ? JSON.stringify(pinned) : null;
    row.status = "details";
    row.failing_step = null;
    row.error_message = null;
    row.updated_at = now;
    await saveRegistration(env, row);
    return finish(request, url, env, deps, row, token, "", true);
  }

  if (row.status === "registered") return jsonResponse({ error: "already_registered", id: row.id }, 409, "no-store");
  if (!row.shop_url || !row.discovery_url || row.status === "paid") {
    return finish(request, url, env, deps, row, token, sv ? "Spara butikens uppgifter först." : "Save the shop details first.", false);
  }
  const now = new Date().toISOString();
  row.failing_step = null;
  row.error_message = null;
  row.steps_json = "[]";
  row.updated_at = now;
  await saveRegistration(env, row);
  const result = await runRoundTrip({
    shopUrl: row.shop_url,
    discoveryUrl: row.discovery_url,
    testArticleId: row.test_article_id || TEST_ARTICLE_ID,
    privateJwk: readPrivateJwk(env.SACP_TEST_AGENT_PRIVATE_JWK),
    allowPrivate,
    onStep: async (entry) => {
      const steps = parseSteps(row.steps_json);
      steps.push(entry);
      row.steps_json = JSON.stringify(steps);
      row.updated_at = entry.timestamp;
      if (entry.status === "ok" && entry.step === "test_buy") row.status = "test_buy";
      if (entry.status === "ok" && entry.step === "refund") row.status = "refund";
      await saveRegistration(env, row);
    },
  });
  if (!result.ok) {
    row.status = "failed";
    row.failing_step = result.failing_step;
    row.error_message = result.error_message;
    row.steps_json = JSON.stringify(result.steps);
    row.updated_at = new Date().toISOString();
    await saveRegistration(env, row);
    return finish(request, url, env, deps, row, token, result.error_message, false);
  }
  row.status = "registered";
  row.failing_step = null;
  row.error_message = null;
  row.registered_at = new Date().toISOString();
  row.updated_at = row.registered_at;
  const steps = parseSteps(row.steps_json);
  steps.push(stepRecord("register", "ok", { order_id: result.order_id, refund_id: result.refund_id }));
  row.steps_json = JSON.stringify(steps);
  await ensureSigningAgent(env, row);
  await upsertAgent(env, row);
  await activateCertificate(env, row.certificate_id);
  await saveRegistration(env, row);
  const statusUrl = statusLocation(url, row, row.access_token);
  await sendRegistrationEmail(env, {
    email: row.customer_email,
    sv,
    shopUrl: row.shop_url,
    certificateId: row.certificate_id,
    statusUrl,
  });
  return finish(request, url, env, deps, row, token, "", true);
}

function publicRegistration(row, sandboxLicense) {
  let jwk = null;
  try {
    jwk = row.jwk_json ? publicJwk(JSON.parse(row.jwk_json)) : null;
  } catch {
    jwk = null;
  }
  return {
    id: row.id,
    certificate_id: row.certificate_id,
    status: row.status,
    shop_url: row.shop_url,
    discovery_url: row.discovery_url,
    test_article_id: row.test_article_id,
    agent_id: row.agent_id,
    jwks_url: row.jwks_url,
    kid: row.kid,
    jwk,
    payment_provider: row.payment_provider,
    failing_step: row.failing_step,
    error_message: row.error_message,
    steps: parseSteps(row.steps_json),
    registered_at: row.registered_at,
    sandbox_license: sandboxLicense || null,
    sandbox_url: "https://sandbox.standardagentcommerceprotocol.org",
  };
}

async function finish(request, url, env, deps, row, token, error, ok) {
  const wantsJson = String(request.headers.get("content-type") || "").includes("application/json") || request.headers.get("accept") === "application/json";
  const sandboxLicense = await mintRegistrationLicense(env, row);
  if (wantsJson) {
    const body = publicRegistration(row, sandboxLicense);
    if (error) body.error = error;
    return jsonResponse(body, ok ? 200 : 400, "no-store");
  }
  if (ok) return Response.redirect(statusLocation(url, row, token || row.access_token), 303);
  const sv = deps.lang === "sv";
  const main = statusHtml(row, sv, token || "", error, deps.price, sandboxLicense);
  return deps.page(
    (sv ? "Registrering " : "Registration ") + row.id,
    sv ? "Status för den betalda SACP-registreringen." : "Status for this paid SACP registration.",
    main,
    "/verification/status/" + row.id
  );
}
