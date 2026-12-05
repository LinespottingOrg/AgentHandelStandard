// HTML pages for the verification service. No scripts; CSP script-src 'none'.
import { esc, INTL, SPEC_VERSION, MAX_RUNS, publicStamp, paypal } from "./service.js";
import { money } from "./vat.js";
import { LEGAL } from "./legal.js";
import { AGENT_ID } from "./checker.js";

export function layout(title, main, { desc = "", path = "/verification/", noindex = false, refresh = 0 } = {}) {
  const nav = [["/verification/", "Verification stamp"], ["/verification/order/", "Order"], ["/verify/", "Check a stamp"], ["/check/", "Free SACP checker"], ["/registry/", "Verified shops"], ["/stamps/", "Stamp artwork"], ["/verification/terms/", "Verification Terms"], ["/verification/eula/", "Stamp Licence (EULA)"], ["/verification/privacy/", "Privacy Notice"], ["/verification/privacy-request/", "Your data"]];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Agent Trade Standard (SACP)</title>
${desc ? `<meta name="description" content="${esc(desc)}">` : ""}
<link rel="canonical" href="${INTL}${path}">
${noindex ? '<meta name="robots" content="noindex, nofollow">' : ""}
${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ""}
<link rel="icon" href="/favicon.ico">
<link rel="stylesheet" href="/css/site.css">
<link rel="stylesheet" href="/css/verification.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="brand" href="/"><span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>Agent Trade Standard (SACP)</a>
  <span class="draft">SACP ${esc(SPEC_VERSION)} · Verification</span>
</header>
<div class="sheet">
  <nav aria-label="Verification">
    <p>Verification</p>
    ${nav.map(([h, t]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ""}>${t}</a>`).join("\n    ")}
    <p>Standard</p>
    <a href="/">Overview</a>
    <a href="/api/">REST profile</a>
    <a href="/spec/">OpenAPI</a>
    <a href="/changelog/">Changelog</a>
  </nav>
  <main id="main">
${main}
  </main>
</div>
<footer>
  <span>LineSpotting AB · org. no. 559090-0253 · info@linespotting.com</span>
  <a href="/verification/terms/">Terms</a>
  <a href="/verification/privacy/">Privacy</a>
  <a href="https://agenthandelstandard.se/sv/">Svenska</a>
</footer>
</body>
</html>`;
}

export const FAQ = [
  ["What does the SACP Verification Stamp prove?", "That on the check date the named shop domain passed the listed SACP tests: the discovery document and the REST profile at rest-core, rest-checkout if the shop advertises it, and a 1 USD shopping check. It does not certify products, delivery, security or legal compliance, and it is not an ISO certification."],
  ["How much does the SACP Verification Stamp cost?", "10 USD per verification order, plus VAT where it applies: Swedish VAT 25 % in Sweden, reverse charge for EU businesses with a valid VAT number, VAT for other EU consumers shown before payment, and no EU VAT outside the EU."],
  ["Does the 1 USD check spend money?", "The automated run does not: it finds the test product and prepares a signed checkout with human_handoff. The payment check then completes that one purchase of about 1 USD by card through the shop's own checkout with our verification payment method, and verifies the paid order, amount, VAT, terms hash, receipt and agent_reference. The shop keeps the payment. We never hold card data."],
  ["Why not Swish for the payment check?", "Swish needs BankID approval by a person, so it cannot be automated. The payment check uses card payment through the shop's own checkout, for example Stripe."],
  ["How can an AI agent check a SACP stamp?", "Call GET https://agenttradestandard.org/api/verify/<id> or /api/verify?domain=<domain>. The answer is JSON signed with Ed25519 (a compact JWS, alg EdDSA). Verify the JWS with the key in https://agenttradestandard.org/.well-known/jwks.json, then check that status is valid, expires_at is in the future and the id is not in /api/revocations."],
  ["How long is a stamp valid?", "12 months from the issue date unless it is revoked. A new SACP version does not end a valid stamp; the stamp names the version it was tested against."],
  ["What if my shop fails the check?", "You get the full signed test report. Fix the findings and run the check again, up to 5 runs within 30 days of payment, at no extra cost."],
  ["Which personal data does the verification service keep?", "The organisation's legal name, numbers and address, the contact person, the PayPal payment references and the record of the accepted terms (version, hash, time, IP address, user agent, name and email). None of it is public. The Privacy Notice lists purposes, legal bases, retention and your rights; your order page has export and erasure."],
  ["Can a stamp be revoked?", "Yes, for example if it is shown for another domain, the order data was false, the payment was reversed, or the shop stops meeting the tested requirements and does not fix it within 14 days. Revocations are listed with a reason in the signed revocation list."],
];

export const NOT_VALID_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><circle cx="120" cy="120" r="112" fill="#fff" stroke="#9a1c1c" stroke-width="8"/><text x="120" y="112" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#9a1c1c">NOT A VALID</text><text x="120" y="142" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#9a1c1c">SACP STAMP</text></svg>`;

export function landing(env) {
  const pp = paypal(env);
  const ld = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return layout("SACP Verification Stamp", `
    <p class="kicker">Verification · SACP ${esc(SPEC_VERSION)}</p>
    <h1>SACP Verification Stamp</h1>
    <p class="lede">We test your shop's agent commerce API against the SACP standard, run a 1 USD shopping check through it, and issue a stamp that any person or AI agent can confirm on this site. 10 USD per verification, plus VAT where it applies.</p>
    <p class="stamp-hero"><img src="/stamps/1.3/en/sacp-1.3-en-sticker.svg" width="280" height="280" alt="SACP Verification Stamp: agentic shopping, version 1.3, verification"></p>
    <p><a class="button" href="/verification/order/">Order a verification</a></p>
    <h2 id="what">What is checked</h2>
    <ol>
      <li><strong>Conformance test.</strong> Your <code>/.well-known/sacp.json</code> discovery document and REST endpoints under the <a href="/api/">SACP REST profile</a>: <code>rest-core</code> at minimum (HSTS, problem+json errors, money format, pagination, versioning, the agent lane), and <code>rest-checkout</code> if you advertise it (RFC 9421 signatures, idempotency, ETag, agent_reference).</li>
      <li><strong>1 USD shopping check.</strong> You list a dedicated test product of about 1 USD (1.00 USD or 10.00 SEK) with no shipping. Our verification agent (<code>${AGENT_ID}</code>, keys at <a href="/.well-known/jwks.json">/.well-known/jwks.json</a>, sent as <code>Signature-Agent</code>) finds it and, if you advertise checkout, prepares a signed checkout with <code>human_handoff</code>. The automated run never pays.</li>
      <li><strong>Payment check.</strong> Where you offer checkout, we complete that one test purchase by card through your own checkout (Stripe or equivalent) with our verification payment method, then verify the paid order status through your API or webhook, the amount, currency, VAT and terms hash, the receipt email and the agent_reference in the order. You keep the 1 USD. We never hold card data. Swish is not used because it needs BankID. This step is manual for now and adds the level <code>payment-verified</code>.</li>
      <li><strong>Signed record.</strong> Every run is stored as a report signed with Ed25519. On PASS you get a stamp with a unique id, the version tested, the levels passed, the issue date and an expiry 12 months later.</li>
    </ol>
    <p><code>rest-enterprise</code> is not certified by the automated check; it needs a manual review.</p>
    <h2 id="ai">AI verification</h2>
    <p>Every stamp links to <code>${INTL}/verify/&lt;id&gt;</code>. Agents read the same record as signed JSON:</p>
    <ul class="clean">
      <li><code>GET ${INTL}/api/verify/&lt;id&gt;</code>: one stamp</li>
      <li><code>GET ${INTL}/api/verify?domain=shop.example</code>: the stamps for a domain</li>
      <li><code>GET ${INTL}/api/revocations</code>: the signed revocation list</li>
      <li><code>GET ${INTL}/.well-known/jwks.json</code>: public keys (EdDSA, Ed25519)</li>
    </ul>
    <p>The public record shows only the organisation name, domain, version, levels, dates and status. It never shows contact details.</p>
    <h2 id="price">Price</h2>
    <p>10.00 USD per order (up to 5 domains of one organisation, up to ${MAX_RUNS} check runs within 30 days). Swedish VAT 25 % in Sweden; reverse charge for EU businesses with a valid VAT number; VAT shown before payment for other EU consumers; no EU VAT outside the EU. Payment by PayPal, or by card through PayPal.${pp ? "" : " <strong>Online payment opens shortly. You can place the order now; it is held until payment opens and nothing is charged.</strong>"}</p>
    <h2 id="faq">Questions</h2>
    ${FAQ.map(([q, a]) => `<h3>${esc(q)}</h3>\n    <p>${esc(a)}</p>`).join("\n    ")}
    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
  `, { desc: "Order the SACP Verification Stamp: an automated SACP conformance test and a 1 USD shopping check of your shop's agent commerce API, with a stamp any AI agent can verify.", path: "/verification/" });
}

export function orderForm(err, v = {}) {
  const f = (n) => esc(v[n] || "");
  return layout("Order a verification", `
    <p class="kicker">Order</p>
    <h1>Order a SACP verification</h1>
    <p class="lede">10.00 USD plus VAT where it applies. You see the final amount before you pay.</p>
    ${err ? `<p class="note" role="alert">${esc(err)}</p>` : ""}
    <form class="buy order" method="post" action="/api/verification/order">
      <fieldset><legend>Organisation</legend>
      <label>Customer type <select name="customer_type"><option value="business"${v.customer_type !== "consumer" ? " selected" : ""}>Business</option><option value="consumer"${v.customer_type === "consumer" ? " selected" : ""}>Consumer (private person)</option></select></label>
      <label>Legal name <input name="legal_name" required maxlength="160" autocomplete="organization" value="${f("legal_name")}"></label>
      <label>Organisation number <input name="org_number" maxlength="40" value="${f("org_number")}"></label>
      <label>EU VAT number (needed for reverse charge outside Sweden) <input name="vat_number" maxlength="20" value="${f("vat_number")}"></label>
      <label>Country (two letters, for example SE, DE, US) <input name="country" required maxlength="2" pattern="[A-Za-z]{2}" value="${f("country")}"></label>
      <label>Street address <input name="address_line1" required maxlength="160" autocomplete="address-line1" value="${f("address_line1")}"></label>
      <label>Address line 2 <input name="address_line2" maxlength="160" autocomplete="address-line2" value="${f("address_line2")}"></label>
      <label>Postal code <input name="postal_code" required maxlength="20" autocomplete="postal-code" value="${f("postal_code")}"></label>
      <label>City <input name="city" required maxlength="80" autocomplete="address-level2" value="${f("city")}"></label>
      <label>Region or state <input name="region" maxlength="80" value="${f("region")}"></label>
      </fieldset>
      <fieldset><legend>Contact person</legend>
      <label>Name <input name="contact_name" required maxlength="120" autocomplete="name" value="${f("contact_name")}"></label>
      <label>Email <input name="contact_email" type="email" required maxlength="200" autocomplete="email" value="${f("contact_email")}"></label>
      <label>Phone <input name="contact_phone" type="tel" required maxlength="40" autocomplete="tel" value="${f("contact_phone")}"></label>
      </fieldset>
      <fieldset><legend>Shop</legend>
      <label>Shop domain(s), one per line, up to 5 <textarea name="domains" required rows="3" maxlength="600" placeholder="shop.example.com">${f("domains")}</textarea></label>
      <label>Test product id (SKU) priced about 1 USD (1.00 USD or 10.00 SEK), no shipping <input name="test_sku" required maxlength="128" value="${f("test_sku")}"></label>
      </fieldset>
      <fieldset><legend>Agreement</legend>
      <label class="check"><input type="checkbox" name="accept_terms" value="1" required> I accept the <a href="/verification/terms/">SACP Verification Terms</a> (version ${esc(LEGAL.terms.version)}).</label>
      <label class="check"><input type="checkbox" name="accept_eula" value="1" required> I accept the <a href="/verification/eula/">Stamp Licence (EULA)</a> (version ${esc(LEGAL.eula.version)}).</label>
      <label class="check"><input type="checkbox" name="accept_privacy" value="1" required> I have read the <a href="/verification/privacy/">Privacy Notice</a> (version ${esc(LEGAL.privacy.version)}).</label>
      <label class="check"><input type="checkbox" name="accept_start" value="1" required> I ask for the check to start as soon as I have paid, and I know that a consumer's right of withdrawal ends once the service has been fully performed.</label>
      <label class="check"><input type="checkbox" name="authorised" value="1" required> I am authorised to order for this organisation and to have these domains tested.</label>
      </fieldset>
      <button type="submit">Continue to the price</button>
    </form>
    <p>To prove the agreement we store the accepted versions with their SHA-256 hashes, the time, your IP address and browser user agent, and your name and email.</p>
  `, { path: "/verification/order/", desc: "Order the SACP Verification Stamp." });
}

export function orderPage(o, det, key, env, note) {
  const pp = paypal(env);
  const k = encodeURIComponent(key);
  const base = `/verification/order/${o.id}`;
  const stamps = det.stamps.map(publicStamp);
  const runs = det.runs.map((r) => ({ ...r, report: r.report ? JSON.parse(r.report) : null }));
  const pay = o.status === "awaiting_payment"
    ? (pp ? `<form method="post" action="${base}/pay?k=${k}"><button type="submit">Pay ${money(o.total_cents)} USD with PayPal</button></form><p>PayPal also takes cards without a PayPal account.</p>`
          : `<p class="note">Online payment is not open yet. Your order is saved and nothing has been charged. We will email ${esc((o.org && o.org.contact_email) || "you")} when you can pay. Questions: info@linespotting.com.</p>`)
    : "";
  const canRun = ["passed", "failed"].includes(o.status) && o.runs < MAX_RUNS;
  const runTable = runs.map((r) => `
      <h3>${esc(r.domain)} · ${esc(r.result)} · ${esc(r.finished_at || r.started_at)}</h3>
      <p>Levels passed: ${esc(JSON.parse(r.levels || "[]").join(", ") || "none")}. Advertised: ${esc((r.report && r.report.advertised_level) || "none")}. Shopping check: ${esc((r.report && r.report.shopping_check) || "-")}.</p>
      <table><thead><tr><th>Test</th><th>Level</th><th>Result</th><th>Requirement</th></tr></thead><tbody>
      ${((r.report && r.report.tests) || []).map((t) => `<tr><td><code>${esc(t.id)}</code></td><td>${esc(t.level)}</td><td>${esc(t.result)}</td><td>${esc(t.detail)}</td></tr>`).join("")}
      </tbody></table>`).join("");
  const embed = (s) => `<a href="${INTL}/verify/${s.stamp_id}"><img src="${INTL}/stamp/${s.stamp_id}.svg" width="160" height="160" alt="SACP Verification Stamp ${s.stamp_id}"></a>`;
  return layout("Order " + o.id, `
    <p class="kicker">Order ${esc(o.id)}</p>
    <h1>${esc(o.org.legal_name)}</h1>
    ${note ? `<p class="note" role="status">${esc(note)}</p>` : ""}
    <p class="lede">Status: <strong>${esc(o.status.replace(/_/g, " "))}</strong>. Keep this page's link: it holds your order key.</p>
    <table><tbody>
      <tr><th>Domains</th><td>${esc(JSON.parse(o.domains).join(", "))}</td></tr>
      <tr><th>Test product</th><td><code>${esc(o.test_sku)}</code></td></tr>
      <tr><th>Price</th><td>${money(o.net_cents)} USD</td></tr>
      <tr><th>VAT</th><td>${esc(o.vat_rate)} % · ${money(o.vat_cents)} USD · ${esc(o.vat_note)}</td></tr>
      <tr><th>Total</th><td><strong>${money(o.total_cents)} USD</strong></td></tr>
      ${o.paid_at ? `<tr><th>Paid</th><td>${esc(o.paid_at)} · ${esc(o.payment_provider)} ${esc(o.payment_id)}</td></tr>` : ""}
      <tr><th>Seller</th><td>LineSpotting AB, org. no. 559090-0253, Sweden</td></tr>
      <tr><th>Check runs</th><td>${o.runs} of ${MAX_RUNS}</td></tr>
    </tbody></table>
    ${pay}
    ${o.status === "checking" ? "<p>The check is running. This page reloads by itself.</p>" : ""}
    ${stamps.length ? `<h2>Your stamp</h2>${stamps.map((s) => `<p><a href="/verify/${esc(s.stamp_id)}"><img src="/stamp/${esc(s.stamp_id)}.svg" width="200" height="200" alt="SACP Verification Stamp ${esc(s.stamp_id)}"></a></p>
      <p><code>${esc(s.stamp_id)}</code> · ${esc(s.domain)} · ${esc(s.status)} · levels ${esc(s.levels.join(", "))} · valid to ${esc(s.expires_at.slice(0, 10))}</p>
      <p>Embed it (other languages: add <code>?lang=de</code>, <code>?lang=ja</code> and so on to the image URL):</p>
      <pre><code>${esc(embed(s))}</code></pre>
      <p>In your discovery document: <code>${esc(`"extensions": {"verification": {"stamp_id": "${s.stamp_id}", "verify": "${INTL}/api/verify/${s.stamp_id}"}}`)}</code></p>`).join("")}` : ""}
    ${runs.length ? `<h2>Test reports</h2>${runTable}` : ""}
    ${canRun ? `<form method="post" action="${base}/run?k=${k}"><button type="submit">Run the check again</button></form>` : ""}
    <h2>Your data</h2>
    <p><a href="${base}/export?k=${k}">Download all data for this order (JSON)</a></p>
    <form method="post" action="${base}/erase?k=${k}"><label class="check"><input type="checkbox" name="confirm" value="1" required> Erase the contact person's name, email and phone. Invoicing, payment and agreement records are kept as the law requires.</label><button type="submit">Erase contact data</button></form>
  `, { path: base, noindex: true, refresh: o.status === "checking" ? 6 : 0 });
}

export function legalPage(key) {
  const d = LEGAL[key];
  return layout(d.title, `
    <p class="kicker">Version ${esc(d.version)}</p>
    <h1>${esc(d.title)}</h1>
    ${d.html}
    <p class="meta">SHA-256 of this version: <code>${esc(d.sha256)}</code>. Source: <code>${esc(d.source)}</code> in LinespottingOrg/AgentHandelStandard. Machine-readable: <a href="/api/verification/legal">/api/verification/legal</a>.</p>
  `, { path: d.path, desc: d.title + ", version " + d.version + ", LineSpotting AB." });
}

export function stampPage(s) {
  const p = publicStamp(s);
  const ok = p.status === "valid";
  return layout("Stamp " + p.stamp_id, `
    <p class="kicker">${ok ? "Valid" : esc(p.status)}</p>
    <h1>${esc(p.organisation)}</h1>
    <p class="lede">${ok ? "This SACP Verification Stamp is genuine and valid." : "This stamp is not valid: " + esc(p.status) + "."}</p>
    ${ok ? `<p><img src="/stamp/${esc(p.stamp_id)}.svg" width="220" height="220" alt="SACP Verification Stamp"></p>` : ""}
    <table><tbody>
      <tr><th>Stamp id</th><td><code>${esc(p.stamp_id)}</code></td></tr>
      <tr><th>Domain</th><td>${esc(p.domain)}</td></tr>
      <tr><th>SACP version tested</th><td>${esc(p.sacp_version)}</td></tr>
      <tr><th>Levels passed</th><td>${esc(p.levels.join(", "))}</td></tr>
      <tr><th>Issued</th><td>${esc(p.issued_at)}</td></tr>
      <tr><th>Expires</th><td>${esc(p.expires_at)}</td></tr>
      <tr><th>Status</th><td>${esc(p.status)}${p.revocation_reason ? " · " + esc(p.revocation_reason) : ""}</td></tr>
    </tbody></table>
    <p>Machine-readable and signed: <a href="/api/verify/${esc(p.stamp_id)}"><code>/api/verify/${esc(p.stamp_id)}</code></a> (Ed25519, keys at <a href="/.well-known/jwks.json">/.well-known/jwks.json</a>).</p>
    <p>A stamp certifies only the SACP tests listed, on the check date. It does not certify products, delivery, security or legal compliance. <a href="/verification/terms/">Terms</a>.</p>
  `, { path: "/verify/" + p.stamp_id });
}
