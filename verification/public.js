// Free public checker, public registry of verified shops, and live badges.
import { BRAND, PRODUCT_NAME, ERROR_REGISTRY } from "./config.js";
import { esc, now, html, json, db, publicStamp, stampStatus, INTL, SEC } from "./service.js";
import { layout, NOT_VALID_SVG } from "./pages.js";
import { runChecks, validHost } from "./checker.js";
import { randomId } from "./crypto.js";

const LANGS = ["en","zh-Hans","hi","es","ar","fr","bn","pt","ru","id","ur","de","ja","mr","vi","te","ha","tr","pa","sw","fil","ta","zh-Hant","fa","ko","th","jv","it","gu","am","kn","pl","sv","he"];

async function freeCheck(env, host) {
  const d = await db(env);
  const since = new Date(Date.now() - 120000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const cached = await d.prepare("SELECT * FROM public_checks WHERE domain = ? AND at > ? ORDER BY at DESC LIMIT 1").bind(host, since).first();
  if (cached) return { cached: true, id: cached.id, at: cached.at, ...JSON.parse(cached.report) };
  const hour = new Date(Date.now() - 3600000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const n = await d.prepare("SELECT count(*) AS n FROM public_checks WHERE at > ?").bind(hour).first();
  if (n && n.n > 300) return { error: "busy" };
  const rep = await runChecks({ host, basic: true });
  const id = randomId("PC-", 12), at = now();
  const body = { domain: host, sacp_mode: "basic", ...rep };
  await d.prepare("INSERT INTO public_checks (id, domain, at, result, levels, report) VALUES (?, ?, ?, ?, ?, ?)").bind(id, host, at, rep.result, JSON.stringify(rep.levels_passed), JSON.stringify(body)).run();
  await d.prepare("DELETE FROM public_checks WHERE at < ?").bind(new Date(Date.now() - 30 * 86400000).toISOString()).run();
  return { cached: false, id, at, ...body };
}

function checkPage(host, r) {
  const res = r ? (r.error ? `<p class="note">The checker is busy. Try again in a few minutes.</p>` : `
    <h2>${esc(host)}: ${r.result === "pass" ? "basic SACP checks pass" : "basic SACP checks fail"}</h2>
    <p>Levels seen: ${esc((r.levels_passed || []).join(", ") || "none")}. Advertised level: ${esc(r.advertised_level || "none")}. Checked ${esc(r.at)}${r.cached ? " (cached)" : ""}.</p>
    <table><thead><tr><th>Test</th><th>Level</th><th>Result</th><th>Requirement</th></tr></thead><tbody>
    ${(r.tests || []).map((t) => `<tr><td><code>${esc(t.id)}</code></td><td>${esc(t.level)}</td><td>${esc(t.result)}</td><td>${esc(t.detail)}</td></tr>`).join("")}
    </tbody></table>
    <p>This free check reads the discovery document and the shopping endpoints only. It is not a stamp. The <a href="/verification/">SACP Verification Stamp</a> adds the 1 USD shopping and payment check, the checkout tests, a signed record and a stamp any AI agent can confirm.</p>`) : "";
  return layout("Free SACP checker", `
    <p class="kicker">Free tool</p><h1>Free SACP checker</h1>
    <p class="lede">Type a shop domain. We read its <code>/.well-known/sacp.json</code> and run the basic rest-core checks of the ${BRAND} on its shopping endpoints. Nothing is bought and nothing is stored about you.</p>
    <form class="buy" method="get" action="/check/"><label>Shop domain <input name="domain" required maxlength="253" placeholder="shop.example.com" value="${esc(host || "")}"></label><button type="submit">Check</button></form>
    ${res}
    <p>For agents: <code>GET ${INTL}/api/check?domain=shop.example.com</code> returns the same result as JSON.</p>`, { path: "/check/", desc: "Free SACP checker: test whether a shop publishes the " + BRAND + " discovery document and basic REST endpoints for AI shopping agents." });
}

async function registry(env, q, page) {
  const d = await db(env);
  const lim = 50, off = Math.max(0, (page - 1) * lim);
  const t = now();
  const where = "status = 'valid' AND expires_at > ?" + (q ? " AND (domain LIKE ? OR org_name LIKE ?)" : "");
  const st = q ? d.prepare(`SELECT * FROM stamps WHERE ${where} ORDER BY issued_at DESC LIMIT ${lim} OFFSET ${off}`).bind(t, "%" + q + "%", "%" + q + "%") : d.prepare(`SELECT * FROM stamps WHERE ${where} ORDER BY issued_at DESC LIMIT ${lim} OFFSET ${off}`).bind(t);
  return ((await st.all()).results || []).map(publicStamp);
}

function badgeFrom(svg, label) {
  const i = svg.indexOf(">", svg.indexOf("<svg")) + 1;
  const j = svg.lastIndexOf("</svg>");
  return svg.slice(0, i) + `<defs><filter id="grey"><feColorMatrix type="saturate" values="0"/></filter></defs><g filter="url(#grey)" opacity="0.45">` + svg.slice(i, j) +
    `</g><rect x="150" y="520" width="900" height="160" rx="30" fill="#5b5b5b"/><text x="600" y="628" text-anchor="middle" font-family="Noto Sans, Arial, sans-serif" font-size="96" font-weight="700" fill="#fff">${label}</text></svg>`;
}
export async function liveBadge(env, url, s) {
  const svgHeaders = (status, cache) => ({ status, headers: { "content-type": "image/svg+xml", "cache-control": cache, "access-control-allow-origin": "*", ...SEC } });
  if (!s) return new Response(NOT_VALID_SVG, svgHeaders(404, "no-store"));
  let lang = url.searchParams.get("lang") || "en";
  if (!LANGS.includes(lang)) lang = "en";
  const ver = String(s.spec_version).match(/^\d+\.\d+/)[0];
  const asset = await env.ASSETS.fetch(new Request(`${url.origin}/stamps/${ver}/${lang}/sacp-${ver}-${lang}-sticker.svg`));
  if (!asset.ok) return new Response(NOT_VALID_SVG, svgHeaders(404, "no-store"));
  const svg = await asset.text();
  const st = stampStatus(s);
  if (st === "valid") return new Response(svg, svgHeaders(200, "public, max-age=900"));
  return new Response(badgeFrom(svg, st === "revoked" ? "REVOKED" : "EXPIRED"), svgHeaders(200, "public, max-age=300"));
}

export async function handlePublic(request, env, url) {
  const p = url.pathname;
  if (p === "/check" || p === "/check/" || p === "/api/check") {
    const raw = url.searchParams.get("domain");
    const host = raw ? validHost(raw) : null;
    if (p === "/api/check") {
      if (!host) return json({ type: ERROR_REGISTRY + "invalid_request", title: "Invalid request", status: 400, code: "invalid_request", detail: "Give ?domain=<public shop hostname>." }, 400, { "content-type": "application/problem+json" });
      const r = await freeCheck(env, host);
      return json(r, r.error ? 503 : 200);
    }
    if (raw && !host) return html(checkPage(raw, { error: "busy" }).replace("The checker is busy. Try again in a few minutes.", "Enter a public shop domain, for example shop.example.com."), 400);
    return html(checkPage(host, host ? await freeCheck(env, host) : null), 200, { "x-robots-tag": host ? "noindex" : "index" });
  }
  if (p === "/registry" || p === "/registry/" || p === "/api/registry") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const page = Math.min(1000, Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1));
    const list = await registry(env, q, page);
    if (p === "/api/registry") return json({ registry: "sacp-verified-shops", query: q || null, page, stamps: list, issuer: INTL, verify: INTL + "/api/verify/{stamp_id}" }, 200, { "cache-control": "public, max-age=120" });
    return html(layout("Registry of verified shops", `
      <p class="kicker">Registry</p><h1>Verified shops</h1>
      <p class="lede">Every shop with a valid SACP Verification Stamp. Each entry links to its signed record.</p>
      <form class="buy" method="get" action="/registry/"><label>Search domain or organisation <input name="q" maxlength="100" value="${esc(q)}"></label><button type="submit">Search</button></form>
      ${list.length ? `<table><thead><tr><th>Shop</th><th>Organisation</th><th>SACP</th><th>Levels</th><th>Valid to</th></tr></thead><tbody>${list.map((s) => `<tr><td><a href="/verify/${esc(s.stamp_id)}">${esc(s.domain)}</a></td><td>${esc(s.organisation)}</td><td>${esc(s.sacp_version)}</td><td>${esc(s.levels.join(", "))}</td><td>${esc(s.expires_at.slice(0, 10))}</td></tr>`).join("")}</tbody></table>` : "<p>No verified shops match yet.</p>"}
      <p>JSON: <a href="/api/registry"><code>/api/registry</code></a> (<code>?q=</code>, <code>?page=</code>).</p>`, { path: "/registry/", desc: "Registry of shops with a valid " + PRODUCT_NAME + " Standard (SACP) Verification Stamp." }));
  }
  const bm = p.match(/^\/badge\/([a-z0-9.-]{4,253})\.svg$/);
  if (bm) {
    const host = validHost(bm[1]);
    const s = host ? await (await db(env)).prepare("SELECT * FROM stamps WHERE domain = ? ORDER BY (status = 'valid') DESC, expires_at DESC LIMIT 1").bind(host).first() : null;
    return liveBadge(env, url, s);
  }
  return null;
}
