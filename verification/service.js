// SACP Verification Stamp service: order, PayPal payment, conformance check, stamp issue,
// public signed verification (AI-readable), revocation list, data subject rights and admin.
// Canonical home and public name: verification/config.js (agenthandelstandard.se is the Swedish home).
import { ORIGIN, ERROR_REGISTRY } from "./config.js";
import { SCHEMA } from "./schema.js";
import { LEGAL } from "./legal.js";
import { quote, money, EU, normaliseVat, checkVies } from "./vat.js";
import { runChecks, validHost, AGENT_ID } from "./checker.js";
import { loadKey, publicJwk, jws, randomId, randomToken, sha256hex, hmacHex, safeEqual } from "./crypto.js";
import { FAQ, landing, orderForm, orderPage, legalPage, stampPage, layout, NOT_VALID_SVG } from "./pages.js";
import { handleAdmin } from "./admin.js";
import { handlePublic, liveBadge } from "./public.js";

export const INTL = ORIGIN;
export const SPEC_VERSION = "1.3.0-draft";
export const MAX_RUNS = 5;
const LANGS = ["en","zh-Hans","hi","es","ar","fr","bn","pt","ru","id","ur","de","ja","mr","vi","te","ha","tr","pa","sw","fil","ta","zh-Hant","fa","ko","th","jv","it","gu","am","kn","pl","sv","he"];

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
export const clean = (v, max = 200) => { const s = String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim(); return s ? s.slice(0, max) : null; };
const emailOk = (e) => !!e && /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);
export const SEC = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000; includeSubDomains; preload",
};
const CSP = "default-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; script-src 'none'; base-uri 'self'; form-action 'self' https://www.paypal.com https://www.sandbox.paypal.com; frame-ancestors 'none'";
export function html(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": CSP, "x-frame-options": "DENY", ...SEC, ...extra } });
}
export function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj, null, 1), { status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS", "cache-control": "no-store", ...SEC, ...extra } });
}
export const redirect = (to, status = 303, extra = {}) => new Response(null, { status, headers: { location: to, "cache-control": "no-store", ...extra } });

// ---------------------------------------------------------------- database
let migrated = false;
export async function db(env) {
  if (!env.CERTIFICATES) throw new Error("no_database");
  if (!migrated) {
    await env.CERTIFICATES.batch(SCHEMA.map((s) => env.CERTIFICATES.prepare(s)));
    migrated = true;
  }
  return env.CERTIFICATES;
}
export async function audit(env, actor, action, ref, detail) {
  try {
    await (await db(env)).prepare("INSERT INTO audit_log (at, actor, action, ref, detail) VALUES (?, ?, ?, ?, ?)").bind(now(), actor, action, ref || null, detail ? JSON.stringify(detail).slice(0, 2000) : null).run();
  } catch {}
}
async function keys(env) {
  return { stamp: await loadKey(env.STAMP_SIGNING_JWK, "stamp"), agent: await loadKey(env.AGENT_SIGNING_JWK, "agent") };
}

// ---------------------------------------------------------------- public records
export function stampStatus(s) {
  if (s.status === "revoked") return "revoked";
  if (s.expires_at < now()) return "expired";
  return "valid";
}
export function publicStamp(s) {
  const status = stampStatus(s);
  return {
    stamp_id: s.id,
    status,
    valid: status === "valid",
    organisation: s.org_name,
    domain: s.domain,
    sacp_version: s.spec_version,
    levels: JSON.parse(s.levels || "[]"),
    issued_at: s.issued_at,
    expires_at: s.expires_at,
    ...(status === "revoked" ? { revoked_at: s.revoked_at, revocation_reason: s.revocation_reason } : {}),
    verify_url: INTL + "/verify/" + s.id,
    image: INTL + "/stamp/" + s.id + ".svg",
  };
}
async function signed(env, payload) {
  const k = (await keys(env)).stamp;
  const body = { ...payload, issuer: { name: "LineSpotting AB", url: INTL }, checked_at: now(), jwks_uri: INTL + "/.well-known/jwks.json" };
  if (!k) return { ...body, signature: null, signature_note: "signing key not configured" };
  return { ...body, signature: { alg: "EdDSA", kid: k.kid, format: "JWS compact (RFC 7515); its payload is this object without the signature member", jws: await jws(k, body) } };
}
async function jwks(env) {
  const k = await keys(env);
  const list = [];
  if (k.stamp) list.push({ ...publicJwk(k.stamp.jwk), key_ops: ["verify"], "sacp:purpose": "stamp-records" });
  if (k.agent) list.push({ ...publicJwk(k.agent.jwk), key_ops: ["verify"], "sacp:purpose": "verifier-agent-requests", "sacp:agent_id": AGENT_ID });
  return { keys: list };
}

// ---------------------------------------------------------------- PayPal (Orders v2)
export function paypal(env) {
  const mode = env.PAYPAL_MODE || "off";
  if (!["live", "sandbox"].includes(mode) || !env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET) return null;
  return { mode, base: mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com", id: env.PAYPAL_CLIENT_ID, secret: env.PAYPAL_CLIENT_SECRET, payee: env.PAYPAL_PAYEE_EMAIL || "paypal@linespotting.com" };
}
async function ppToken(pp) {
  const r = await fetch(pp.base + "/v1/oauth2/token", { method: "POST", headers: { authorization: "Basic " + btoa(pp.id + ":" + pp.secret), "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
  const j = await r.json();
  if (!j.access_token) throw new Error("paypal_oauth_failed");
  return j.access_token;
}
async function ppCall(pp, path, body, idem) {
  const t = await ppToken(pp);
  const r = await fetch(pp.base + path, { method: "POST", headers: { authorization: "Bearer " + t, "content-type": "application/json", ...(idem ? { "PayPal-Request-Id": idem } : {}) }, body: JSON.stringify(body || {}) });
  return r.json();
}

// ---------------------------------------------------------------- order data
export async function loadOrder(env, id, key) {
  if (!/^VO-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(id || "")) return null;
  const o = await (await db(env)).prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!o) return null;
  if (key !== true && !safeEqual(o.access_hash, await sha256hex("order-key:" + String(key || "")))) return null;
  o.org = await (await db(env)).prepare("SELECT * FROM organisations WHERE id = ?").bind(o.org_id).first();
  return o;
}
export async function orderDetails(env, o) {
  const d = await db(env);
  const runs = (await d.prepare("SELECT id, domain, spec_version, started_at, finished_at, result, levels, report FROM check_runs WHERE order_id = ? ORDER BY started_at DESC").bind(o.id).all()).results || [];
  const stamps = (await d.prepare("SELECT * FROM stamps WHERE order_id = ? ORDER BY issued_at DESC").bind(o.id).all()).results || [];
  const acc = (await d.prepare("SELECT document, doc_version, doc_sha256, accepted_at, ip, user_agent, acceptor_name, acceptor_email FROM acceptances WHERE order_id = ?").bind(o.id).all()).results || [];
  return { runs, stamps, acc };
}
export async function exportData(env, o) {
  const { runs, stamps, acc } = await orderDetails(env, o);
  const { access_hash, org, ...order } = o;
  return {
    export_format: "sacp-verification-dsr-export/1",
    exported_at: now(),
    controller: { name: "LineSpotting AB", org_number: "559090-0253", email: "info@linespotting.com" },
    organisation: org,
    order,
    acceptances: acc,
    check_runs: runs.map((r) => ({ ...r, report: r.report ? JSON.parse(r.report) : null })),
    stamps: stamps.map(publicStamp),
    payment_checks: ((await (await db(env)).prepare("SELECT id, domain, checkout_id, shop_order_id, amount, currency, vat, status_from_api, result, recorded_at FROM payment_checks WHERE order_id = ?").bind(o.id).all()).results) || [],
  };
}
export async function eraseContact(env, o, actor) {
  const d = await db(env);
  await d.prepare("UPDATE organisations SET contact_name = NULL, contact_email = NULL, contact_phone = NULL, erased_at = ?, updated_at = ? WHERE id = ?").bind(now(), now(), o.org_id).run();
  await audit(env, actor, "erase_contact", o.id, { org: o.org_id });
}

// ---------------------------------------------------------------- the check
export async function runOrderCheck(env, orderId, actor = "system") {
  const d = await db(env);
  const o = await loadOrder(env, orderId, true);
  if (!o || !["paid", "failed", "passed", "checking"].includes(o.status)) return;
  if (o.runs >= MAX_RUNS && actor === "customer") return;
  const k = await keys(env);
  await d.prepare("UPDATE orders SET status = 'checking', runs = runs + 1, updated_at = ? WHERE id = ?").bind(now(), o.id).run();
  let allPass = true;
  for (const host of JSON.parse(o.domains)) {
    const runId = randomId("CR-", 12);
    const started = now();
    let rep;
    try {
      rep = await runChecks({ host, testSku: o.test_sku, agentKey: k.agent, agentJwksUrl: INTL + "/.well-known/jwks.json" });
    } catch (e) {
      rep = { result: "error", levels_passed: [], tests: [], error: String((e && e.message) || e).slice(0, 200) };
    }
    const record = { check_run_id: runId, order_id: o.id, domain: host, sacp_version: SPEC_VERSION, started_at: started, finished_at: now(), ...rep };
    const token = k.stamp ? await jws(k.stamp, record, "sacp-check-report+jws") : null;
    await d.prepare("INSERT INTO check_runs (id, order_id, domain, spec_version, started_at, finished_at, result, levels, report, jws) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(runId, o.id, host, SPEC_VERSION, started, record.finished_at, rep.result, JSON.stringify(rep.levels_passed || []), JSON.stringify(record), token).run();
    if (rep.result === "pass") {
      const exists = await d.prepare("SELECT id FROM stamps WHERE order_id = ? AND domain = ? AND status = 'valid'").bind(o.id, host).first();
      if (!exists) {
        const issued = now();
        const exp = new Date(Date.now() + 365 * 86400000).toISOString().replace(/\.\d{3}Z$/, "Z");
        const sid = randomId("SACP-", 12);
        await d.prepare("INSERT INTO stamps (id, order_id, org_id, check_run_id, org_name, domain, spec_version, levels, issued_at, expires_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid')")
          .bind(sid, o.id, o.org_id, runId, o.org.legal_name, host, SPEC_VERSION, JSON.stringify(rep.levels_passed), issued, exp).run();
        await audit(env, actor, "issue_stamp", sid, { order: o.id, domain: host });
      }
    } else allPass = false;
  }
  await d.prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?").bind(allPass ? "passed" : "failed", now(), o.id).run();
  await audit(env, actor, "check_run", o.id, { result: allPass ? "pass" : "fail" });
}

export function sameOrigin(request, url) {
  const o = request.headers.get("origin");
  return !o || o === url.origin;
}

// ---------------------------------------------------------------- create order
async function createOrder(request, env, url) {
  if (!sameOrigin(request, url)) return new Response("Forbidden", { status: 403 });
  const f = await request.formData();
  const v = {};
  for (const n of ["customer_type", "legal_name", "org_number", "vat_number", "country", "address_line1", "address_line2", "postal_code", "city", "region", "contact_name", "contact_email", "contact_phone", "test_sku"]) v[n] = clean(f.get(n), 200) || "";
  v.domains = String(f.get("domains") || "").slice(0, 600);
  const bad = (msg) => html(orderForm(msg, v), 400);
  const type = v.customer_type === "consumer" ? "consumer" : "business";
  const cc = v.country.toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return bad("Enter the country as a two-letter code, for example SE.");
  for (const n of ["legal_name", "address_line1", "postal_code", "city", "contact_name", "contact_phone", "test_sku"]) if (!v[n]) return bad("Fill in every required field.");
  if (!emailOk(v.contact_email)) return bad("Enter a valid email address.");
  const domains = [...new Set(v.domains.split(/[\s,]+/).filter(Boolean).map(validHost))];
  if (!domains.length || domains.includes(null) || domains.length > 5) return bad("Enter 1 to 5 public shop domains, for example shop.example.com.");
  for (const n of ["accept_terms", "accept_eula", "accept_privacy", "accept_start", "authorised"]) if (f.get(n) !== "1") return bad("Accept the terms, the stamp licence and the privacy notice, and confirm the two statements.");
  let vat = null, vatValid = false, vies = null;
  if (v.vat_number && EU.has(cc)) {
    vat = normaliseVat(cc, v.vat_number);
    vies = await checkVies(cc, vat);
    vatValid = vies.valid;
    if (type === "business" && cc !== "SE" && !vies.checked) return bad("The EU VAT check (VIES) is not answering right now. Try again in a few minutes, or leave the VAT number empty to pay with VAT.");
    if (type === "business" && cc !== "SE" && !vies.valid) return bad("VIES says this VAT number is not valid. Check it, or leave it empty to pay with VAT.");
  } else if (v.vat_number) vat = v.vat_number.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const q = quote({ country: cc, customerType: type, vatValid, mode: env.VAT_B2C_MODE || "home" });
  const t = now(), ip = request.headers.get("cf-connecting-ip"), ua = (request.headers.get("user-agent") || "").slice(0, 300);
  const orgId = randomId("ORG-", 12), id = randomId("VO-", 12), key = randomToken(24);
  const d = await db(env);
  const st = [
    d.prepare("INSERT INTO organisations (id, legal_name, org_number, vat_number, vat_valid, vat_check, country, address_line1, address_line2, postal_code, city, region, contact_name, contact_email, contact_phone, customer_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(orgId, v.legal_name, v.org_number || null, vat, vatValid ? 1 : 0, vies ? JSON.stringify(vies) : null, cc, v.address_line1, v.address_line2 || null, v.postal_code, v.city, v.region || null, v.contact_name, v.contact_email, v.contact_phone, type, t, t),
    d.prepare("INSERT INTO orders (id, org_id, domains, test_sku, access_hash, status, net_cents, vat_rate, vat_cents, total_cents, currency, vat_treatment, vat_note, terms_version, created_at, updated_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, 'awaiting_payment', ?, ?, ?, ?, 'USD', ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, orgId, JSON.stringify(domains), v.test_sku, await sha256hex("order-key:" + key), q.net_cents, q.vat_rate, q.vat_cents, q.total_cents, q.treatment, q.note, LEGAL.terms.version, t, t, ip, ua),
  ];
  for (const doc of ["terms", "eula", "privacy"]) {
    st.push(d.prepare("INSERT INTO acceptances (id, order_id, org_id, document, doc_version, doc_sha256, accepted_at, ip, user_agent, acceptor_name, acceptor_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(randomId("ACC-", 12), id, orgId, doc, LEGAL[doc].version, LEGAL[doc].sha256, t, ip, ua, v.contact_name, v.contact_email));
  }
  await d.batch(st);
  await audit(env, "customer", "order_created", id, { domains, total: q.total_cents, treatment: q.treatment });
  return redirect(`/verification/order/${id}?k=${encodeURIComponent(key)}&note=new`);
}

// ---------------------------------------------------------------- order pages (customer)
async function handleOrder(request, env, ctx, url, id, action) {
  const m = request.method;
  const key = url.searchParams.get("k") || "";
  const o = await loadOrder(env, id, key);
  if (!o) return html(layout("Order not found", `<h1>Order not found</h1><p>Check the link with your order key.</p>`, { path: "/verification/order/", noindex: true }), 404);
  const back = `/verification/order/${o.id}?k=${encodeURIComponent(key)}`;
  if (action === "export") {
    await audit(env, "customer", "dsr_export", o.id);
    return json(await exportData(env, o), 200, { "access-control-allow-origin": "null", "content-disposition": `attachment; filename="${o.id}.json"` });
  }
  if (m === "POST" && !sameOrigin(request, url)) return new Response("Forbidden", { status: 403 });
  if (action === "erase" && m === "POST") {
    await eraseContact(env, o, "customer");
    return redirect(back + "&note=erased");
  }
  if (action === "run" && m === "POST") {
    if (["passed", "failed"].includes(o.status) && o.runs < MAX_RUNS) ctx.waitUntil(runOrderCheck(env, o.id, "customer"));
    return redirect(back);
  }
  if (action === "pay" && m === "POST") {
    const pp = paypal(env);
    if (!pp || o.status !== "awaiting_payment") return redirect(back);
    const ret = `${url.origin}/verification/order/${o.id}/paypal-return?k=${encodeURIComponent(key)}`;
    const ppo = await ppCall(pp, "/v2/checkout/orders", {
      intent: "CAPTURE",
      purchase_units: [{
        reference_id: o.id, custom_id: o.id, invoice_id: o.id,
        description: "SACP Verification Stamp",
        payee: { email_address: pp.payee },
        amount: { currency_code: "USD", value: money(o.total_cents), breakdown: { item_total: { currency_code: "USD", value: money(o.net_cents) }, tax_total: { currency_code: "USD", value: money(o.vat_cents) } } },
        items: [{ name: "SACP Verification Stamp", quantity: "1", category: "DIGITAL_GOODS", unit_amount: { currency_code: "USD", value: money(o.net_cents) }, tax: { currency_code: "USD", value: money(o.vat_cents) } }],
      }],
      payment_source: { paypal: { experience_context: { brand_name: "LineSpotting AB", user_action: "PAY_NOW", shipping_preference: "NO_SHIPPING", return_url: ret, cancel_url: url.origin + back } } },
    }, "create-" + o.id);
    const link = (ppo.links || []).find((l) => l.rel === "payer-action" || l.rel === "approve");
    if (!ppo.id || !link) return html(orderPage(o, await orderDetails(env, o), key, env, "PayPal could not start the payment. Nothing was charged. Try again."), 502);
    await (await db(env)).prepare("UPDATE orders SET payment_provider = 'paypal', payment_id = ?, updated_at = ? WHERE id = ?").bind(ppo.id, now(), o.id).run();
    return redirect(link.href);
  }
  if (action === "paypal-return") {
    const pp = paypal(env);
    const token = url.searchParams.get("token") || "";
    if (pp && o.status === "awaiting_payment" && token && token === o.payment_id) {
      const cap = await ppCall(pp, `/v2/checkout/orders/${encodeURIComponent(token)}/capture`, {}, "capture-" + o.id);
      const unit = (cap.purchase_units || [])[0] || {};
      const c = ((unit.payments || {}).captures || [])[0] || {};
      const okPay = cap.status === "COMPLETED" && c.status === "COMPLETED" && c.amount && c.amount.currency_code === "USD" && c.amount.value === money(o.total_cents) && (unit.reference_id === o.id || c.custom_id === o.id || unit.custom_id === o.id);
      if (okPay) {
        await (await db(env)).prepare("UPDATE orders SET status = 'paid', capture_id = ?, payer_id = ?, payer_email = ?, paid_amount = ?, paid_currency = ?, paid_at = ?, updated_at = ? WHERE id = ? AND status = 'awaiting_payment'")
          .bind(c.id || null, (cap.payer || {}).payer_id || null, (cap.payer || {}).email_address || null, c.amount.value, c.amount.currency_code, now(), now(), o.id).run();
        await audit(env, "paypal", "paid", o.id, { capture: c.id });
        ctx.waitUntil(runOrderCheck(env, o.id, "system"));
      } else {
        await audit(env, "paypal", "capture_not_completed", o.id, { status: cap.status || cap.name || null });
      }
    }
    return redirect(back);
  }
  const n = url.searchParams.get("note");
  const note = n === "erased" ? "The contact person's data was erased." : n === "new" ? "Order saved. Check the amount below, then pay." : "";
  return html(orderPage(o, await orderDetails(env, o), key, env, note), 200, { "x-robots-tag": "noindex" });
}

// ---------------------------------------------------------------- data subject request form
async function handleDsr(request, env) {
  if (request.method === "POST") {
    const f = await request.formData();
    const email = clean(f.get("email"), 200), kind = String(f.get("kind") || "");
    if (!emailOk(email) || !["access", "erasure", "rectification", "objection", "restriction", "other"].includes(kind)) {
      return html(layout("Your data", `<h1>Your data</h1><p class="note">Enter a valid email and a request type.</p>`, { path: "/verification/privacy-request/" }), 400);
    }
    const id = randomId("DSR-", 8);
    await (await db(env)).prepare("INSERT INTO dsr_requests (id, kind, email, name, message, created_at, status, ip) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)").bind(id, kind, email, clean(f.get("name"), 120), clean(f.get("message"), 2000), now(), request.headers.get("cf-connecting-ip")).run();
    await audit(env, "public", "dsr_request", id, { kind });
    return html(layout("Request received", `<h1>Request received</h1><p class="lede">Reference <code>${esc(id)}</code>. We answer within one month, normally by email to ${esc(email)}. We may ask you to confirm that the address is yours.</p>`, { path: "/verification/privacy-request/", noindex: true }));
  }
  return html(layout("Your data", `
    <p class="kicker">Data protection</p><h1>Your data</h1>
    <p class="lede">Ask for access, a copy, correction or erasure of your personal data, or object to processing. If you have an order, the fastest way is your order page: it has Download and Erase.</p>
    <form class="buy" method="post" action="/verification/privacy-request/">
      <label>Request <select name="kind"><option value="access">Access and a copy (Art. 15 and 20)</option><option value="erasure">Erasure (Art. 17)</option><option value="rectification">Correction (Art. 16)</option><option value="restriction">Restriction (Art. 18)</option><option value="objection">Objection (Art. 21)</option><option value="other">Other, including CCPA requests</option></select></label>
      <label>Your email (as given in the order) <input name="email" type="email" required maxlength="200"></label>
      <label>Name, optional <input name="name" maxlength="120"></label>
      <label>Details, optional <textarea name="message" rows="4" maxlength="2000"></textarea></label>
      <button type="submit">Send request</button>
    </form>
    <p>Or email info@linespotting.com. Complaints: IMY (imy.se) or your local data protection authority. See the <a href="/verification/privacy/">Privacy Notice</a>.</p>`, { path: "/verification/privacy-request/" }));
}

// ---------------------------------------------------------------- public verification
async function handleVerify(request, env, url) {
  const p = url.pathname;
  if (p === "/verify" || p === "/verify/") {
    const id = (url.searchParams.get("id") || "").trim();
    const dom = url.searchParams.get("domain");
    if (/^SACP-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/i.test(id)) return redirect("/verify/" + id.toUpperCase(), 302);
    if (/^AH-[0-9a-f]{16}$/i.test(id)) return redirect("/verify/AH-" + id.slice(3).toLowerCase(), 302);
    if (dom) return redirect("/api/verify?domain=" + encodeURIComponent(dom), 302);
    return html(layout("Check a stamp", `
      <p class="kicker">Verification</p><h1>Check a stamp</h1>
      <p class="lede">A SACP Verification Stamp is genuine only if this site lists it as valid. A copied image proves nothing.</p>
      <form class="buy" method="get" action="/verify/"><label>Stamp id <input name="id" placeholder="SACP-XXXX-XXXX-XXXX" maxlength="24"></label><button type="submit">Check</button></form>
      <form class="buy" method="get" action="/verify/"><label>Or shop domain <input name="domain" placeholder="shop.example.com" maxlength="253"></label><button type="submit">Look up</button></form>
      <p>For agents: <code>GET /api/verify/&lt;id&gt;</code>, <code>GET /api/verify?domain=</code>, <code>GET /api/revocations</code>, keys at <code>/.well-known/jwks.json</code>.</p>`, { path: "/verify/" }));
  }
  const vm = p.match(/^\/(api\/)?verify\/(SACP-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4})\/?$/);
  if (vm) {
    const s = await (await db(env)).prepare("SELECT * FROM stamps WHERE id = ?").bind(vm[2]).first();
    const wantJson = !!vm[1] || url.searchParams.get("format") === "json" || /application\/json/.test(request.headers.get("accept") || "");
    if (!s) {
      if (wantJson) return json(await signed(env, { stamp_id: vm[2], status: "unknown", valid: false }), 404);
      return html(layout("Unknown stamp", `<h1>Not a valid stamp</h1><p class="lede">No stamp with the id <code>${esc(vm[2])}</code> was issued on this site.</p>`, { path: "/verify/", noindex: true }), 404);
    }
    if (wantJson) return json(await signed(env, publicStamp(s)), 200, { "cache-control": "public, max-age=60" });
    return html(stampPage(s), 200, { link: `<${INTL}/api/verify/${s.id}>; rel="alternate"; type="application/json"` });
  }
  if (p === "/api/verify" || p === "/api/verify/") {
    const host = validHost(url.searchParams.get("domain"));
    if (!host) return json({ type: ERROR_REGISTRY + "invalid_request", title: "Invalid request", status: 400, code: "invalid_request", detail: "Give ?domain=<shop hostname>." }, 400, { "content-type": "application/problem+json" });
    const rows = (await (await db(env)).prepare("SELECT * FROM stamps WHERE domain = ? ORDER BY issued_at DESC LIMIT 20").bind(host).all()).results || [];
    const list = rows.map(publicStamp);
    return json(await signed(env, { domain: host, valid: list.some((x) => x.valid), stamps: list }), 200, { "cache-control": "public, max-age=60" });
  }
  if (p === "/api/revocations" || p === "/.well-known/sacp-revocations.json") {
    const rows = (await (await db(env)).prepare("SELECT id, domain, revoked_at, revocation_reason FROM stamps WHERE status = 'revoked' ORDER BY revoked_at DESC").all()).results || [];
    return json(await signed(env, { list: "sacp-stamp-revocations", revoked: rows.map((r) => ({ stamp_id: r.id, domain: r.domain, revoked_at: r.revoked_at, reason: r.revocation_reason })) }), 200, { "cache-control": "public, max-age=300" });
  }
  const im = p.match(/^\/stamp\/(SACP-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4})\.svg$/);
  if (im) {
    const s = await (await db(env)).prepare("SELECT * FROM stamps WHERE id = ?").bind(im[1]).first();
    return liveBadge(env, url, s);
  }
  return null;
}

// ---------------------------------------------------------------- router
export async function handleService(request, env, ctx, url) {
  const p = url.pathname;
  if (request.method === "OPTIONS" && (p.startsWith("/api/verify") || p === "/api/revocations" || p === "/.well-known/jwks.json")) {
    return new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS", "access-control-max-age": "86400" } });
  }
  if (p === "/.well-known/jwks.json") return json(await jwks(env), 200, { "cache-control": "public, max-age=300" });
  if (p === "/verification" || p === "/verification/") return html(landing(env));
  if (p === "/verification/order" || p === "/verification/order/") return html(orderForm(""));
  for (const k of ["terms", "eula", "privacy"]) if (p === `/verification/${k}/` || p === `/verification/${k}`) return html(legalPage(k));
  if (p === "/api/verification/legal") return json(Object.fromEntries(Object.entries(LEGAL).map(([k, v]) => [k, { title: v.title, version: v.version, sha256: v.sha256, url: INTL + v.path }])));
  if (p === "/verification/privacy-request/" || p === "/verification/privacy-request") return handleDsr(request, env);
  if (p.startsWith("/admin") || p.startsWith("/api/admin/")) return handleAdmin(request, env, ctx, url);
  if (p === "/api/verification/order" && request.method === "POST") return createOrder(request, env, url);
  const om = p.match(/^\/verification\/order\/(VO-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4})(?:\/([a-z-]+))?\/?$/);
  if (om) return handleOrder(request, env, ctx, url, om[1], om[2]);
  const pub = await handlePublic(request, env, url);
  if (pub) return pub;
  return handleVerify(request, env, url);
}
