// Admin area: token from the vault (Worker secret ADMIN_TOKEN). Browser login sets an 8 hour
// HMAC session cookie (Secure, HttpOnly, SameSite=Strict). API: Authorization: Bearer <token>.
import { esc, now, clean, html, json, redirect, db, audit, loadOrder, orderDetails, exportData, eraseContact, runOrderCheck, stampStatus, sameOrigin } from "./service.js";
import { layout } from "./pages.js";
import { money } from "./vat.js";
import { hmacHex, safeEqual, loadKey, jws, randomId } from "./crypto.js";
import { readCheckout, isTestPrice } from "./checker.js";
import { INTL } from "./service.js";

const NOINDEX = { "x-robots-tag": "noindex, nofollow" };
const NOCORS = { "access-control-allow-origin": "null" };

async function adminOk(request, env) {
  const tok = env.ADMIN_TOKEN;
  if (!tok || tok.length < 24) return false;
  const auth = request.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ") && safeEqual(auth.slice(7).trim(), tok)) return true;
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)sacp_admin=(\d+)\.([0-9a-f]{64})/);
  if (!m || Number(m[1]) < Date.now()) return false;
  return safeEqual(m[2], await hmacHex(tok, "admin-session:" + m[1]));
}
function page(title, main) {
  return html(layout(title, `<p class="kicker">Admin</p>${main}
    <p><a href="/admin/">Orders</a> · <a href="/admin/dsr">Data requests</a> · <a href="/admin/audit">Audit log</a></p>
    <form method="post" action="/admin/logout"><button type="submit">Log out</button></form>`, { path: "/admin/", noindex: true }), 200, NOINDEX);
}
const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;

export async function handleAdmin(request, env, ctx, url) {
  const p = url.pathname;
  const api = p.startsWith("/api/admin/");
  if (p === "/admin/login" && request.method === "POST") {
    if (!sameOrigin(request, url)) return new Response("Forbidden", { status: 403 });
    const f = await request.formData();
    if (!env.ADMIN_TOKEN || !safeEqual(String(f.get("token") || ""), env.ADMIN_TOKEN)) {
      await audit(env, "anonymous", "admin_login_failed", null, { ip: request.headers.get("cf-connecting-ip") });
      return html(layout("Admin", `<h1>Admin</h1><p class="note">Wrong token.</p>`, { path: "/admin/", noindex: true }), 401, NOINDEX);
    }
    const exp = Date.now() + 8 * 3600000;
    await audit(env, "admin", "admin_login", null, { ip: request.headers.get("cf-connecting-ip") });
    return redirect("/admin/", 303, { "set-cookie": `sacp_admin=${exp}.${await hmacHex(env.ADMIN_TOKEN, "admin-session:" + exp)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800` });
  }
  if (p === "/admin/logout" && request.method === "POST") return redirect("/admin/", 303, { "set-cookie": "sacp_admin=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0" });
  if (!(await adminOk(request, env))) {
    if (api) return json({ error: "unauthorized" }, 401, NOCORS);
    return html(layout("Admin", `<h1>Admin</h1><form class="buy" method="post" action="/admin/login"><label>Admin token <input name="token" type="password" required autocomplete="current-password"></label><button type="submit">Log in</button></form>`, { path: "/admin/", noindex: true }), 200, NOINDEX);
  }
  if (request.method === "POST" && !sameOrigin(request, url)) return new Response("Forbidden", { status: 403 });
  const d = await db(env);

  if (p === "/admin" || p === "/admin/" || p === "/api/admin/orders") {
    const q = clean(url.searchParams.get("q"), 120);
    const sql = "SELECT o.id, o.status, o.domains, o.total_cents, o.created_at, o.paid_at, g.legal_name, g.country, g.contact_email FROM orders o JOIN organisations g ON g.id = o.org_id"
      + (q ? " WHERE g.legal_name LIKE ?1 OR g.contact_email LIKE ?1 OR o.domains LIKE ?1 OR o.payer_email LIKE ?1 OR o.id = ?2" : "") + " ORDER BY o.created_at DESC LIMIT 200";
    const st = q ? d.prepare(sql).bind("%" + q + "%", q) : d.prepare(sql);
    const rows = (await st.all()).results || [];
    if (api) return json({ orders: rows }, 200, NOCORS);
    return page("Orders", `<h1>Verification orders</h1>
      <form method="get" action="/admin/"><label>Search name, email, domain or order id <input name="q" value="${esc(q || "")}"></label><button>Search</button></form>
      <table><thead><tr><th>Order</th><th>Organisation</th><th>Domains</th><th>Status</th><th>Total USD</th><th>Created</th></tr></thead><tbody>${rows.map((r) => `<tr><td><a href="/admin/order/${esc(r.id)}">${esc(r.id)}</a></td><td>${esc(r.legal_name)} (${esc(r.country)})</td><td>${esc(JSON.parse(r.domains).join(", "))}</td><td>${esc(r.status)}</td><td>${money(r.total_cents)}</td><td>${esc(r.created_at)}</td></tr>`).join("")}</tbody></table>`);
  }
  if (p === "/admin/audit") {
    const rows = (await d.prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT 300").all()).results || [];
    return page("Audit log", `<h1>Audit log</h1><table><tbody>${rows.map((r) => `<tr><td>${esc(r.at)}</td><td>${esc(r.actor)}</td><td>${esc(r.action)}</td><td>${esc(r.ref)}</td><td><code>${esc(r.detail)}</code></td></tr>`).join("")}</tbody></table>`);
  }
  if (p === "/admin/dsr" || p === "/api/admin/dsr") {
    if (request.method === "POST") {
      const f = await request.formData();
      await d.prepare("UPDATE dsr_requests SET status = 'closed', closed_at = ? WHERE id = ?").bind(now(), String(f.get("id"))).run();
      await audit(env, "admin", "dsr_close", String(f.get("id")));
      return redirect("/admin/dsr");
    }
    const rows = (await d.prepare("SELECT * FROM dsr_requests ORDER BY created_at DESC LIMIT 200").all()).results || [];
    if (api) return json({ requests: rows }, 200, NOCORS);
    return page("Data requests", `<h1>Data subject requests</h1><p>Answer within one month (GDPR Art. 12(3)). Search the order list by the email, then use Export or Erase on the order. Confirm identity by replying from info@linespotting.com to the order email.</p><table><tbody>${rows.map((r) => `<tr><td>${esc(r.created_at)}</td><td>${esc(r.kind)}</td><td>${esc(r.email)}</td><td>${esc(r.name)}</td><td>${esc(r.message)}</td><td>${esc(r.status)}</td><td>${r.status === "open" ? `<form method="post" action="/admin/dsr"><input type="hidden" name="id" value="${esc(r.id)}"><button>Close</button></form>` : ""}</td></tr>`).join("")}</tbody></table>`);
  }
  const m = p.match(/^\/(?:api\/)?admin\/order\/(VO-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4})(?:\/([a-z-]+))?$/);
  if (!m) return api ? json({ error: "not_found" }, 404, NOCORS) : page("Not found", "<h1>Not found</h1>");
  const o = await loadOrder(env, m[1], true);
  if (!o) return api ? json({ error: "not_found" }, 404, NOCORS) : page("Not found", "<h1>Not found</h1>");
  const action = m[2];
  if (action === "export") {
    await audit(env, "admin", "dsr_export", o.id);
    return json(await exportData(env, o), 200, { ...NOCORS, "content-disposition": `attachment; filename="${o.id}.json"` });
  }
  if (request.method === "POST" && action) {
    const f = await request.formData();
    if (action === "mark-paid" && o.status === "awaiting_payment") {
      const ref = clean(f.get("reference"), 120);
      if (ref) {
        await d.prepare("UPDATE orders SET status = 'paid', payment_provider = 'manual', payment_id = ?, paid_amount = ?, paid_currency = 'USD', paid_at = ?, updated_at = ? WHERE id = ?").bind(ref, money(o.total_cents), now(), now(), o.id).run();
        await audit(env, "admin", "mark_paid", o.id, { reference: ref });
        ctx.waitUntil(runOrderCheck(env, o.id, "admin"));
      }
    } else if (action === "run") {
      ctx.waitUntil(runOrderCheck(env, o.id, "admin"));
    } else if (action === "revoke") {
      const sid = String(f.get("stamp_id") || ""), reason = clean(f.get("reason"), 200) || "Revoked by the issuer.";
      await d.prepare("UPDATE stamps SET status = 'revoked', revoked_at = ?, revocation_reason = ? WHERE id = ? AND order_id = ?").bind(now(), reason, sid, o.id).run();
      await audit(env, "admin", "revoke", sid, { reason });
    } else if (action === "refund") {
      await d.prepare("UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ?").bind(now(), o.id).run();
      await audit(env, "admin", "mark_refunded", o.id, { note: clean(f.get("note"), 200) });
    } else if (action === "payment") {
      // Evidence of the 1 USD card payment check. The operator completed the shop's handoff with
      // the verification payment method (no card data is entered or stored here).
      const domain = String(f.get("domain") || "");
      const run = await d.prepare("SELECT id, report FROM check_runs WHERE order_id = ? AND domain = ? ORDER BY started_at DESC LIMIT 1").bind(o.id, domain).first();
      const pay1 = run ? ((JSON.parse(run.report || "{}").tests || []).find((t) => t.id === "PAY-1") || {}).evidence || {} : {};
      const checkoutId = clean(f.get("checkout_id"), 128) || pay1.checkout_id;
      const agentKey = await loadKey(env.AGENT_SIGNING_JWK, "agent");
      const back = checkoutId ? await readCheckout(domain, checkoutId, agentKey, INTL + "/.well-known/jwks.json") : { ok: false, error: "no checkout id" };
      const c = back.checkout || {};
      const ref0 = pay1.agent_reference && pay1.agent_reference.ref;
      const orderRef = c.order && c.order.agent_reference && c.order.agent_reference.ref;
      const ev = {
        checkout_id: checkoutId, shop_order_id: clean(f.get("shop_order_id"), 128) || (c.order && c.order.order_id) || null,
        status_from_api: c.status || null, order_from_api: c.order || null,
        amount: clean(f.get("amount"), 20), currency: clean(f.get("currency"), 3), vat: clean(f.get("vat"), 20),
        terms_hash_prepare: pay1.terms_hash || null, terms_hash_now: c.terms_hash || null,
        agent_reference_prepare: ref0 || null, agent_reference_order: orderRef || null,
        receipt_received: f.get("receipt_received") === "1", receipt_ref: clean(f.get("receipt_ref"), 200),
      };
      const termsOk = !!(ev.terms_hash_prepare && ev.terms_hash_prepare === ev.terms_hash_now);
      const refOk = !!(ref0 && orderRef && ref0 === orderRef);
      const amountOk = isTestPrice({ amount: String(ev.amount), currency: String(ev.currency || "").toUpperCase() });
      const pass = back.ok && c.status === "confirmed" && termsOk && refOk && amountOk && ev.receipt_received;
      const id = randomId("PAY-", 12);
      const sk = await loadKey(env.STAMP_SIGNING_JWK, "stamp");
      const record = { payment_check_id: id, order_id: o.id, domain, method: "manual", result: pass ? "pass" : "fail", checks: { api_status_confirmed: c.status === "confirmed", amount_currency: amountOk, terms_hash_match: termsOk, agent_reference_in_order: refOk, receipt_received: ev.receipt_received }, evidence: ev, recorded_at: now() };
      await d.prepare("INSERT INTO payment_checks (id, order_id, domain, check_run_id, checkout_id, shop_order_id, method, amount, currency, vat, status_from_api, terms_hash_match, agent_reference_match, receipt_received, receipt_ref, evidence, recorded_at, recorded_by, result, jws) VALUES (?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', ?, ?)")
        .bind(id, o.id, domain, run ? run.id : null, checkoutId || null, ev.shop_order_id, ev.amount, ev.currency, ev.vat, ev.status_from_api, termsOk ? 1 : 0, refOk ? 1 : 0, ev.receipt_received ? 1 : 0, ev.receipt_ref, JSON.stringify(ev), record.recorded_at, record.result, sk ? await jws(sk, record, "sacp-payment-check+jws") : null).run();
      if (pass) {
        const st = await d.prepare("SELECT id, levels FROM stamps WHERE order_id = ? AND domain = ? AND status = 'valid'").bind(o.id, domain).first();
        if (st) {
          const lv = JSON.parse(st.levels || "[]");
          if (!lv.includes("payment-verified")) lv.push("payment-verified");
          await d.prepare("UPDATE stamps SET levels = ? WHERE id = ?").bind(JSON.stringify(lv), st.id).run();
        }
      }
      await audit(env, "admin", "payment_check", o.id, { id, result: record.result });
    } else if (action === "erase") {
      await eraseContact(env, o, "admin");
    }
    return api ? json({ ok: true }, 200, NOCORS) : redirect(`/admin/order/${o.id}`);
  }
  const det = await orderDetails(env, o);
  det.pay = (await d.prepare("SELECT * FROM payment_checks WHERE order_id = ? ORDER BY recorded_at DESC").bind(o.id).all()).results || [];
  const { access_hash, ...safe } = o;
  if (api) return json({ order: safe, acceptances: det.acc, check_runs: det.runs.map((r) => ({ ...r, report: JSON.parse(r.report || "null") })), payment_checks: det.pay, stamps: det.stamps }, 200, NOCORS);
  const g = o.org;
  return page(o.id, `<h1>${esc(o.id)} · ${esc(o.status)}</h1>
    <h2>Organisation</h2><table><tbody>${row("Legal name", g.legal_name)}${row("Organisation number", g.org_number)}${row("VAT number", (g.vat_number || "") + (g.vat_valid ? " (VIES valid)" : ""))}${row("Customer type", g.customer_type)}${row("Address", [g.address_line1, g.address_line2, g.postal_code, g.city, g.region, g.country].filter(Boolean).join(", "))}${row("Contact", [g.contact_name, g.contact_email, g.contact_phone].filter(Boolean).join(" · ") || (g.erased_at ? "erased " + g.erased_at : ""))}</tbody></table>
    <h2>Payment</h2><table><tbody>${row("Net / VAT / total", `${money(o.net_cents)} / ${money(o.vat_cents)} (${o.vat_rate} %, ${o.vat_treatment}) / ${money(o.total_cents)} ${o.currency}`)}${row("Provider", o.payment_provider)}${row("Payment id", o.payment_id)}${row("Capture id", o.capture_id)}${row("Paid from (payer)", [o.payer_id, o.payer_email].filter(Boolean).join(" · "))}${row("Paid", [o.paid_amount, o.paid_currency, o.paid_at].filter(Boolean).join(" "))}${row("Order placed from", [o.ip, (o.user_agent || "").slice(0, 80)].filter(Boolean).join(" · "))}</tbody></table>
    ${o.status === "awaiting_payment" ? `<form class="buy" method="post" action="/admin/order/${o.id}/mark-paid"><label>Manual payment reference (invoice or PayPal transaction id) <input name="reference" required maxlength="120"></label><button>Mark paid and run the check</button></form>` : ""}
    <h2>Domains and checks</h2><p>${esc(JSON.parse(o.domains).join(", "))} · test SKU <code>${esc(o.test_sku)}</code> · runs ${o.runs}</p>
    ${o.status !== "awaiting_payment" ? `<form method="post" action="/admin/order/${o.id}/run"><button>Run the check now</button></form>` : ""}
    <table><tbody>${det.runs.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.domain)}</td><td>${esc(r.result)}</td><td>${esc(r.levels)}</td><td>${esc(r.finished_at)}</td></tr>`).join("")}</tbody></table>
    <h2>Payment check (1 USD, manual step)</h2>
    <p>Complete the shop's handoff for the 1 USD test product with the verification payment method (never type card data here). Then record the evidence; the shop's checkout is read back through SACP.</p>
    <table><tbody>${(det.pay || []).map((x) => `<tr><td>${esc(x.id)}</td><td>${esc(x.domain)}</td><td>${esc(x.result)}</td><td>${esc(x.status_from_api)}</td><td>terms ${x.terms_hash_match ? "match" : "no"} · ref ${x.agent_reference_match ? "match" : "no"} · receipt ${x.receipt_received ? "yes" : "no"}</td><td>${esc(x.recorded_at)}</td></tr>`).join("")}</tbody></table>
    <form class="buy" method="post" action="/admin/order/${o.id}/payment">
      <label>Domain <select name="domain">${JSON.parse(o.domains).map((h) => `<option>${esc(h)}</option>`).join("")}</select></label>
      <label>Checkout id (empty = from the last check run) <input name="checkout_id" maxlength="128"></label>
      <label>Shop order id <input name="shop_order_id" maxlength="128"></label>
      <label>Amount paid <input name="amount" value="1.00" maxlength="20"></label>
      <label>Currency <input name="currency" value="USD" maxlength="3"></label>
      <label>VAT on the receipt <input name="vat" maxlength="20"></label>
      <label class="check"><input type="checkbox" name="receipt_received" value="1"> The receipt email arrived in the verification inbox</label>
      <label>Receipt reference (subject or message id) <input name="receipt_ref" maxlength="200"></label>
      <button>Record and verify the payment check</button>
    </form>
    <h2>Stamps</h2><table><tbody>${det.stamps.map((s) => `<tr><td><a href="/verify/${esc(s.id)}">${esc(s.id)}</a></td><td>${esc(s.domain)}</td><td>${esc(stampStatus(s))}</td><td>${esc(s.expires_at)}</td><td>${s.status === "valid" ? `<form method="post" action="/admin/order/${o.id}/revoke"><input type="hidden" name="stamp_id" value="${esc(s.id)}"><input name="reason" placeholder="Reason (public)" required maxlength="200"><button>Revoke</button></form>` : esc(s.revocation_reason)}</td></tr>`).join("")}</tbody></table>
    <h2>Accepted documents</h2><table><tbody>${det.acc.map((a) => `<tr><td>${esc(a.document)} ${esc(a.doc_version)}</td><td><code>${esc(a.doc_sha256.slice(0, 16))}</code></td><td>${esc(a.accepted_at)}</td><td>${esc(a.acceptor_name)} · ${esc(a.acceptor_email)}</td><td>${esc(a.ip)}</td><td>${esc((a.user_agent || "").slice(0, 80))}</td></tr>`).join("")}</tbody></table>
    <h2>Data subject rights</h2><p><a href="/admin/order/${o.id}/export">Export JSON</a></p>
    <form method="post" action="/admin/order/${o.id}/erase"><button>Erase contact data</button></form>
    <form method="post" action="/admin/order/${o.id}/refund"><input name="note" placeholder="Refund note" maxlength="200"><button>Mark refunded</button></form>`);
}
