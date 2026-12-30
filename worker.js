/**
 * Docs site Worker for the Standard Agent Commerce Protocol (SACP).
 *
 * Canonical origin: https://standardagentcommerceprotocol.org
 *
 * Plain HTTP on the canonical host 301s to HTTPS with the same path and query.
 * Alias hosts 301 to the same path and query on the canonical origin.
 * POST /api/stripe/webhook and POST /api/paypal/webhook are not redirected
 * on any host, so a webhook configured on sacp.linespotting.com or
 * agentictradestandard.org still arrives.
 * Swedish /sv/ paths on the canonical host 301 to agenthandelstandard.se
 * when that page exists. /sv/verification, /sv/verification/guide, and
 * /sv/verification/status 301 to those pages without /sv/.
 * There is no /sv/verification/ page.
 *
 * Static page views are served from Assets (free and unlimited) with
 * headers from zite_deployment/_headers. The Worker runs first for
 * /.well-known/*, the verification routes, and requests that do not
 * match an asset, including the www hostname redirect.
 * Moderated notes use a separate D1 binding REVIEWS. Public reads return
 * approved notes only. Photos stay in that database, never in PLUGINS,
 * and notes are never written into CERTIFICATES. A missing binding
 * answers storage_unavailable.
 * Certificates live in D1 binding CERTIFICATES. A mark is valid only
 * while that database lists the id. A legacy one-time row has no
 * paid_until and stays valid. A subscription row is valid through paid_until.
 * GET /api/plugins/license lets a shop plugin ask whether its domain has an
 * active paid certificate or is on the demo whitelist. The stored whitelist
 * is the D1 plugin_settings row plugin_domain_whitelist, or KV key
 * plugin_domain_whitelist when PLUGIN_WHITELIST is bound.
 * spec_version is the major.minor the customer paid for. A renewal keeps it.
 * An upgrade payment sets it to the current version and leaves paid_until.
 *
 * The price, currency, and period live in pricing.mjs.
 */
import {
  PAYPAL_INTERVAL_UNIT,
  PRICE_AMOUNT,
  PRICE_CENTS,
  PRICE_CURRENCY,
  PRICE_CURRENCY_LOWER,
  PRICE_EN,
  PRICE_EN_COPY,
  PRICE_PERIOD,
  PRICE_SV_COPY,
  PRICE_VALUE,
  UPGRADE_CENTS,
  UPGRADE_VALUE,
} from "./pricing.mjs";
import {
  handleAgentRegistry,
  handlePaidRegistration,
  handleTestAgentJwks,
  openPaidRegistration,
  registrationPathForCertificate,
  statusUrlForCertificate,
} from "./sacp_registration.mjs";
import { mintSandboxLicense, sandboxLicenseExpiry } from "./sandbox/src/license.mjs";
import { handleReviews } from "./site-reviews.mjs";

const MARK_PNG = "/assets/mark/sacp-verification-mark-256.png";

function markImg(width, srcPx, css) {
  const png = "/assets/mark/sacp-verification-mark-" + srcPx + ".png";
  const webp = "/assets/mark/sacp-verification-mark-" + srcPx + ".webp";
  const cls = css ? ' class="' + css + '"' : "";
  return '<picture><source type="image/webp" srcset="' + webp + '"><img' + cls + ' src="' + png + '" width="' + width + '" height="' + width + '" alt="' + esc(MARK_ALT) + '"></picture>';
}

const SPEC_DISCOVERY = {
  protocol: "sacp",
  version: "1.5.0-draft",
  name: "Standard Agent Commerce Protocol",
  role: "specification",
  description:
    "Online API trade standard so an AI agent can buy on its own. Draft 1.5.0, not an ISO standard. This host publishes the specification, not a merchant catalog. Checkout is a handoff URL. It does not create an order and it does not charge a card.",
  specification: {
    html: "https://standardagentcommerceprotocol.org/",
    html_sv: "https://agenthandelstandard.se/sv/",
    openapi: "https://standardagentcommerceprotocol.org/openapi.yaml",
    openapi_json: "https://standardagentcommerceprotocol.org/openapi.json",
    rest_profile: "https://standardagentcommerceprotocol.org/api/",
    error_registry: "https://standardagentcommerceprotocol.org/files/sacp-error-registry.json",
    discovery_example:
      "https://standardagentcommerceprotocol.org/files/example-well-known-sacp.json",
    llms: "https://standardagentcommerceprotocol.org/llms.txt",
    aeo: "https://standardagentcommerceprotocol.org/aeo/",
    approved_terms: "https://standardagentcommerceprotocol.org/intent-binding/",
    authority: "https://standardagentcommerceprotocol.org/authority/",
    schemas: "https://standardagentcommerceprotocol.org/schemas/",
    changelog: "https://standardagentcommerceprotocol.org/changelog/",
    phases: "https://standardagentcommerceprotocol.org/phases/",
    plugins: "https://standardagentcommerceprotocol.org/plugins/",
    verification: "https://standardagentcommerceprotocol.org/verification/",
    related_standards: "https://standardagentcommerceprotocol.org/related-standards/",
    repository: "https://github.com/LinespottingOrg/AgentHandelStandard",
  },
  publisher: {
    name: "LineSpotting AB",
    email: "info@linespotting.com",
    url: "https://linespotting.com",
  },
  license: "Apache-2.0",
  contact: "info@linespotting.com",
  intended_host: "https://standardagentcommerceprotocol.org",
};

// Marketing pages use this seal. A certificate shows the version it paid for.
const SPEC_VERSION = (/^(\d+\.\d+)/.exec(SPEC_DISCOVERY.version) || ["", ""])[1];
const MARK_ALT = "SACP Verification Mark – Agentic Shopping Verification, open draft " + SPEC_VERSION;
// issued is a UTC date. The same cut is documented in d1/2026-12-16-certificate-spec-version.sql.
const SPEC_VERSION_CUTOVER = "2026-12-10";
const MARK_VERSIONS = new Set(["1.3", "1.4", "1.5"]);

function markAlt(version) {
  return "SACP Verification Mark – Agentic Shopping Verification, open draft " + version;
}

function versionParts(value) {
  const match = /^(\d+)\.(\d+)$/.exec(String(value || "").trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2])];
}

function versionLess(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  if (!a || !b) return false;
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
}

// Stored spec_version wins. A row from before the column existed uses the
// VERSION-file cut, and never the newer seal just because the draft moved on.
function paidSpecVersion(record) {
  const stored = record && String(record.spec_version || "").trim();
  if (versionParts(stored)) return stored;
  const issued = record && String(record.issued || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(issued) && issued < SPEC_VERSION_CUTOVER) return "1.3";
  if (/^\d{4}-\d{2}-\d{2}$/.test(issued) && issued < "2026-12-22") return "1.4";
  return SPEC_VERSION;
}

function upgradeAvailable(record) {
  return versionLess(paidSpecVersion(record), SPEC_VERSION);
}

function sealPng(version, size) {
  if (!MARK_VERSIONS.has(version)) return "";
  if (size) return "/assets/mark/versions/" + version + "-" + size + ".png";
  return "/assets/mark/versions/" + version + ".png";
}

function sealWebp(version, size) {
  if (!MARK_VERSIONS.has(version)) return "";
  return "/assets/mark/versions/" + version + "-" + size + ".webp";
}

function paidSealHtml(version, width) {
  const png = sealPng(version, 256);
  if (!png) return "";
  const alt = markAlt(version);
  return '<p class="paid-seal"><picture><source type="image/webp" srcset="' + sealWebp(version, 256) + '"><img src="' + png + '" width="' + width + '" height="' + width + '" alt="' + esc(alt) + '"></picture></p>';
}

function upgradeCheckoutForm(id, provider, label) {
  return '<form class="buy" method="post" action="/api/upgrade/checkout"><input type="hidden" name="certificate_id" value="' + esc(id) + '"><input type="hidden" name="provider" value="' + provider + '"><button type="submit">' + esc(label) + "</button></form>";
}

function upgradeBlock(record, sv, paypalOn) {
  if (!upgradeAvailable(record)) return "";
  const current = SPEC_VERSION;
  const label = (sv ? "Uppgradera till " : "Upgrade to ") + current;
  const paypal = paypalOn ? upgradeCheckoutForm(record.id, "paypal", label) : "";
  const cardLabel = paypalOn ? label + (sv ? " med kort" : " with card") : label;
  return '<p class="upgrade-notice" lang="en">Upgrade available to ' + esc(current) + "</p>" +
    '<p class="upgrade-notice" lang="sv">Uppgradering tillgänglig till ' + esc(current) + "</p>" +
    paypal + upgradeCheckoutForm(record.id, "stripe", cardLabel);
}

const WELL_KNOWN = new Set([
  "/.well-known/sacp.json",
  "/.well-known/sacp",
  "/.well-known/agent-commerce",
]);

const AUTHORITY = "https://standardagentcommerceprotocol.org";

function esc(value) {
  return String(value).replace(/[&<>"]/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  }[ch]));
}

function shopName(value) {
  const name = String(value || "").replace(/[\u0000-\u001f]/g, "").trim();
  if (name.length < 2 || name.length > 80) return null;
  return name;
}

function shopUrl(value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (!url.hostname || !url.hostname.includes(".")) return null;
  if (url.username || url.password) return null;
  url.hash = "";
  url.search = "";
  let href = url.toString();
  if (url.pathname === "/" && href.endsWith("/")) href = href.slice(0, -1);
  if (href.length > 300) return null;
  return href;
}

function newCertificateId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return "AH-" + hex;
}

function page(title, description, main, path = "/verification/", label = "Verification mark", headExtra = "", options = {}) {
  const lang = options.lang === "sv" ? "sv" : "en";
  const sv = lang === "sv";
  const price = options.price || (sv ? PRICE_SV_COPY : PRICE_EN_COPY);
  const origin = sv ? "https://agenthandelstandard.se" : AUTHORITY;
  const home = sv ? "/sv/" : "/";
  const brand = sv ? "Agenthandelstandard" : "SACP";
  const noted = priceWithVatNote(price, lang);
  const dialogPrice = sv
    ? `Verifieringsmärket kostar ${esc(noted)}. SACP är ett öppet utkast. Det är inte en ISO-standard.`
    : `The Verification Mark costs ${esc(noted)}. SACP is an open draft. It is not an ISO standard.`;
  const modalLine = sv
    ? "Verifiering hjälper AI-assistenter och sökmotorer att kontrollera att ett certifikat hör till din domän."
    : "Verification helps AI assistants and search engines check that a certificate belongs to your domain.";
  const visibilityHref = sv ? "/verification/#synlighet" : "/verification/#visibility";
  const visibilityLabel = sv ? "Bättre synlighet i AI-svar och sök" : "Better visibility in AI answers and search";
  const paypalOn = options.paypalOn === true;
  const lead = sv
    ? "Fem steg. Du betalar på den här webbplatsen. Sedan kör webbplatsen det signerade testköpet och återbetalningen."
    : "Five steps. Pay on this site, then this site runs the signed test buy and the refund.";
  const payStep = sv
    ? (paypalOn
      ? `Betala ${noted}. PayPal kommer först, Stripe (kort) som andra. Tryck på Betala med PayPal. Det är den första knappen. Du godkänner betalningen på nästa sida. Ingenting dras förrän du godkänner den. Knappen under den betalar med Stripe (kort).`
      : `Betala ${noted}. Tryck på Betala med Stripe (kort). Du godkänner betalningen på nästa sida. Ingenting dras förrän du godkänner den.`)
    : (paypalOn
      ? `Pay ${noted}. PayPal is first, Stripe (card) is second. Press Pay with PayPal. That is the first button. You approve the payment on the next page. Nothing is charged until you approve it. The button under it pays with Stripe (card).`
      : `Pay ${noted}. Press Pay with Stripe (card). You approve the payment on the next page. Nothing is charged until you approve it.`);
  const steps = sv
    ? [
        ["Betala.", payStep],
        ["Ange uppgifterna.", "Ange butikens adress, SACP-upptäcktsadressen och testartikelns id SACP-TEST-USD-1. Agent-id, JWKS-adress och kid är valfria."],
        ["Testköp.", "Webbplatsen kör ett automatiskt signerat testköp på 1 USD: prepare, sedan confirm, sedan capture."],
        ["Återbetalning.", "Webbplatsen kör en automatisk återbetalning på 1 USD med POST /sacp/v1/returns."],
        ["Registrerad.", "Butiken och agentnyckeln är aktiva i registret, och certifikatet är utfärdat."],
      ]
    : [
        ["Pay.", payStep],
        ["Enter the shop details.", "Enter the shop URL, the SACP discovery URL, and the test article id SACP-TEST-USD-1. Agent id, JWKS (JSON Web Key Set) URL and kid are optional."],
        ["Test buy.", "This site runs an automated signed 1 USD test buy: prepare, then confirm, then capture."],
        ["Refund.", "This site runs an automated 1 USD refund with POST /sacp/v1/returns."],
        ["Registered.", "The shop and the agent key are active in the registry, and the certificate is issued."],
      ];
  const stepHtml = steps.map(([title, detail]) => `<li><strong>${esc(title)}</strong> ${esc(detail)}</li>`).join("");
  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${origin}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="https://standardagentcommerceprotocol.org/og.png?v=1.5.0-white">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Standard Agent Commerce Protocol (SACP). An open draft so an AI agent can buy on its own. No prices.">
<meta property="og:url" content="${origin}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${sv ? "Agenthandelstandard" : "Standard Agent Commerce Protocol"}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="https://standardagentcommerceprotocol.org/og.png?v=1.5.0-white">
<meta name="twitter:image:alt" content="Standard Agent Commerce Protocol (SACP). An open draft so an AI agent can buy on its own. No prices.">
<link rel="stylesheet" href="/css/site.css">
${headExtra}</head>
<body>
<a class="skip" href="#main">${sv ? "Hoppa till innehållet" : "Skip to content"}</a>
<header class="top">
  <a class="brand" href="${home}"><span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>${brand}</a>
  <a class="verify-badge" href="/verification/">${markImg(64, 128)}</a>
  <span class="draft">${esc(label)}</span>
  <span class="spec-author">${sv ? "Författare" : "Author"}: David Radszuweit, LineSpotting AB / 2026-12-15</span>
</header>
<div class="sheet">
  <nav aria-label="${sv ? "Dokument" : "Documents"}">
    <p>${sv ? "Dokument" : "Documents"}</p>
    <a href="${home}">${sv ? "Översikt" : "Overview"}</a>
    <a class="get-verified" href="/verification/" data-get-verified aria-haspopup="dialog" aria-controls="get-verified" aria-expanded="false">${sv ? "Bli verifierad" : "Get Verified"}</a>
    <a href="/article/">${sv ? "Den automatiserade framtiden" : "The automated future"}</a>
    <a href="/verification/"${path.startsWith("/verification") ? ' aria-current="page"' : ""}>${sv ? "Verifieringsmärke" : "Verification mark"}</a>
    <a href="/plugins/"${path.startsWith("/plugins") ? ' aria-current="page"' : ""}>${sv ? "Insticksprogram" : "Plugins"}</a>
    <a href="/aeo/">AEO</a>
    <a href="/sacp-vs-acp/">${sv ? "SACP vs ACP" : "SACP vs ACP"}</a>
    <a href="/swish-iban-agent-checkout/">${sv ? "Swish and IBAN" : "Swish and IBAN"}</a>
  </nav>
  <main id="main">
    ${main}
  </main>
</div>
<footer>
  <a class="verify-badge verify-badge-footer" href="/verification/">${markImg(96, 256)}</a>
  <span>LineSpotting AB · 2026-12-15</span>
  <a href="${sv ? "/sv/tos/" : "/tos/"}">${sv ? "Villkor" : "Terms"}</a>
  <a href="https://linespotting.com/privacy-policy/">${sv ? "Integritet" : "Privacy"}</a>
</footer>
<div id="get-verified" class="verify-modal" role="dialog" aria-modal="true" aria-labelledby="get-verified-title" hidden>
  <div class="verify-modal-panel">
    <button type="button" class="verify-close" data-close aria-label="${sv ? "Stäng" : "Close"}">×</button>
    ${markImg(200, 512, "verify-seal")}
    <h2 id="get-verified-title">${sv ? "Bli verifierad" : "Get Verified"}</h2>
    <p>${dialogPrice}</p>
    <p class="verify-lead">${lead}</p>
    <h3>${sv ? "Det här gör du" : "What you do"}</h3>
    <ol class="verify-steps">
      ${stepHtml}
    </ol>
    <p>${modalLine}</p>
    <p><a href="${visibilityHref}">${visibilityLabel}</a></p>
    <a class="verify-cta" href="/verification/">${sv ? "Gå till formuläret" : "Continue to the form"}</a>
  </div>
</div>
<script src="/js/get-verified.js"></script>
<script src="/js/badge-picker.js"></script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy": "default-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; script-src 'self'; base-uri 'self'; form-action 'self' https://checkout.stripe.com https://www.sandbox.paypal.com https://www.paypal.com; frame-ancestors 'none'",
      "content-signal": "search=yes, ai-input=yes",
    },
  });
}

// Public price copy always states plus VAT. The phrases come from pricing.mjs.
// VAT_ENABLED still gates Stripe Tax calculation and does not change this copy.

// Keep these sentences identical to VISIBILITY_EN and VISIBILITY_SV in tools/sitelib.py.
const VISIBILITY_EN = {
  heading: "Better visibility in AI answers and search",
  id: "visibility",
  question: "Does verification improve SEO/AEO?",
  questionId: "verification-seo",
  answer:
    "Verification is designed to improve visibility in AI answers and search. A shop that follows this open draft can publish machine-readable discovery, catalog and shipping data. Checkout calls in that draft are signed. AI assistants and search engines can read the published data directly and check, on this site, that a certificate belongs to the shop's domain. That helps answer-engine optimization (AEO) and SEO. It does not promise a ranking, traffic, or any other result. SACP is an open draft. It is not an ISO standard.",
};
const VISIBILITY_SV = {
  heading: "Bättre synlighet i AI-svar och sök",
  id: "synlighet",
  question: "Förbättrar verifiering SEO/AEO?",
  questionId: "verifiering-seo",
  answer:
    "Verifiering är utformad för att förbättra synligheten i AI-svar och sök. En butik som följer det här öppna utkastet kan publicera maskinläsbar upptäcktsdata, katalogdata och fraktdata. Kassaanrop i det utkastet är signerade. AI-assistenter och sökmotorer kan läsa den publicerade datan direkt och kontrollera på den här webbplatsen att ett certifikat hör till butikens domän. Det hjälper svarsmotoroptimering (AEO) och SEO. Det lovar ingen placering, ingen trafik och inget annat resultat. SACP är ett öppet utkast. Det är inte en ISO-standard.",
};

function visibilityBlock(entry, lang) {
  const attr = lang ? ` lang="${lang}"` : "";
  return `<h2 id="${esc(entry.id)}"${attr}>${esc(entry.heading)}</h2>
    <p${attr}>${esc(entry.answer)}</p>
    <h2 id="${esc(entry.questionId)}"${attr}>${esc(entry.question)}</h2>
    <p${attr}>${esc(entry.answer)}</p>`;
}

function visibilityFaqLd(entries) {
  return (
    '<script type="application/ld+json">' +
    JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: entries.map((entry) => ({
        "@type": "Question",
        name: entry.question,
        acceptedAnswer: { "@type": "Answer", text: entry.answer },
      })),
    }) +
    "</script>\n"
  );
}

function pageLang(url) {
  const host = url && url.hostname;
  return host === "agenthandelstandard.se" || host === "www.agenthandelstandard.se" ? "sv" : "en";
}

function vatEnabled(env) {
  const value = String((env && env.VAT_ENABLED) || "").trim().toLowerCase();
  return value === "1" || value === "true" || value === "on" || value === "yes";
}

function pricePhrase(env, lang) {
  void env;
  return lang === "sv" ? PRICE_SV_COPY : PRICE_EN_COPY;
}

function priceWithVatNote(price, lang) {
  const text = String(price || "").replace(/,?\s*(no VAT|ingen moms)\s*$/i, "").trim();
  if (/plus (VAT|moms)/.test(text)) return text;
  return text + (lang === "sv" ? " plus moms" : " plus VAT");
}

async function partnerGuide(env, url) {
  const lang = pageLang(url);
  const sv = lang === "sv";
  const noted = priceWithVatNote(pricePhrase(env, lang), lang);
  const paypalOn = (await paypalConfig(env)) !== null;
  const shop = sv
    ? `<h2>För butikspartner</h2>
    <ol>
      <li>Installera SACP-insticksprogrammet, eller implementera SACP-ändpunkterna själv: upptäckt på <code>/.well-known/sacp.json</code>, katalog, <code>prepare</code>, <code>confirm</code>, <code>capture</code> och <code>POST /sacp/v1/returns</code>.</li>
      <li>Skapa artikeln <code>SACP-TEST-USD-1</code> för 1.00 USD (100 minorenheter), återbetalningsbar, utan leverans.</li>
      <li>Lita på testagentens nyckel på <code>https://standardagentcommerceprotocol.org/.well-known/sacp-test-agent-jwks.json</code> och på registret <code>/api/registry/agents</code>. Agent-id är <code>agent:sacp-verifier</code>.</li>
      <li>Betala ${esc(noted)} per år. PayPal är den första knappen. Stripe (kort) är den andra.</li>
      <li>Skicka butikens https-adress och testartikelns id. Upptäcktsadressen är som standard butiksadressen plus <code>/.well-known/sacp.json</code>.</li>
      <li>Den här webbplatsen kör det signerade köpet och återbetalningen. Butiken är sedan live i registret.</li>
    </ol>
    <p>Testavslut (<code>settlement: "test"</code>) används av <code>agent:sacp-verifier</code> på referens- och sandboxbutiker, inklusive shop.linespotting.com för <code>SACP-TEST-USD-1</code>, när butiken stöder tillägget <code>test_settlement</code>. Flödet <code>prepare</code>, <code>confirm</code>, <code>capture</code> och <code>POST /sacp/v1/returns</code> körs för 100 minor USD och inga riktiga pengar flyttas. Ett återbetalningsbart köp på 1.00 USD används på en produktionsbutik utan <code>test_settlement</code>: en riktig order tas och återbetalas genast via <code>POST /sacp/v1/returns</code>.</p>`
    : `<h2>For shop partners</h2>
    <ol>
      <li>Install the SACP plugin, or implement the SACP endpoints yourself: discovery at <code>/.well-known/sacp.json</code>, catalog, <code>prepare</code>, <code>confirm</code>, <code>capture</code> and <code>POST /sacp/v1/returns</code>.</li>
      <li>Create the article <code>SACP-TEST-USD-1</code> at 1.00 USD (100 minor units), refundable, with no delivery.</li>
      <li>Trust the test agent key at <code>https://standardagentcommerceprotocol.org/.well-known/sacp-test-agent-jwks.json</code> and the registry at <code>/api/registry/agents</code>. The agent id is <code>agent:sacp-verifier</code>.</li>
      <li>Pay ${esc(noted)} per year. PayPal is the first button. Stripe (card) is the second.</li>
      <li>Submit the shop https URL and the test article id. The discovery URL defaults to the shop URL plus <code>/.well-known/sacp.json</code>.</li>
      <li>This site runs the signed buy and the refund. The shop is then live in the registry.</li>
    </ol>
    <p>Test settlement (<code>settlement: "test"</code>) is used by <code>agent:sacp-verifier</code> on reference and sandbox shops, including shop.linespotting.com for <code>SACP-TEST-USD-1</code>, when the shop supports the <code>test_settlement</code> extension. The <code>prepare</code>, <code>confirm</code>, <code>capture</code> and <code>POST /sacp/v1/returns</code> flow runs for 100 minor USD and no real money moves. A live refundable 1.00 USD order is used on a production shop without <code>test_settlement</code>: a real order is captured and refunded immediately through <code>POST /sacp/v1/returns</code>.</p>`;
  const agent = sv
    ? `<h2>För agentpartner</h2>
    <ol>
      <li>Skapa ett Ed25519-nyckelpar.</li>
      <li>Publicera den publika JWKS-nyckeln över HTTPS. Den privata delen stannar hos er.</li>
      <li>Registrera <code>agent_id</code>, <code>jwks_url</code> och <code>kid</code> på statussidan efter betalningen.</li>
      <li>Signera SACP-anrop med <code>tag="sacp-1"</code> och huvudena <code>SACP-Agent-Id</code>, <code>Signature-Agent</code>, <code>Content-Digest</code> och <code>Idempotency-Key</code>.</li>
      <li>Prova mot <a href="https://shop.linespotting.com">shop.linespotting.com</a> och artikeln <code>SACP-TEST-USD-1</code>.</li>
    </ol>`
    : `<h2>For agent partners</h2>
    <ol>
      <li>Generate an Ed25519 key pair.</li>
      <li>Publish the public JWKS over HTTPS. Keep the private key.</li>
      <li>Register <code>agent_id</code>, <code>jwks_url</code> and <code>kid</code> on the status page after payment.</li>
      <li>Sign SACP requests with <code>tag="sacp-1"</code> and the headers <code>SACP-Agent-Id</code>, <code>Signature-Agent</code>, <code>Content-Digest</code> and <code>Idempotency-Key</code>.</li>
      <li>Verify against <a href="https://shop.linespotting.com">shop.linespotting.com</a> and the article <code>SACP-TEST-USD-1</code>.</li>
    </ol>`;
  const close = sv
    ? `<p>SACP är ett öppet utkast, ${esc(SPEC_DISCOVERY.version)}. Det är inte en ISO-standard. Frågor: <a href="mailto:info@linespotting.com">info@linespotting.com</a>. Integritet: <a href="https://linespotting.com/privacy-policy/">linespotting.com/privacy-policy/</a>. <a href="/verification/">Tillbaka till verifieringsmärket</a>.</p>`
    : `<p>SACP is an open draft, ${esc(SPEC_DISCOVERY.version)}. It is not an ISO standard. Questions: <a href="mailto:info@linespotting.com">info@linespotting.com</a>. Privacy: <a href="https://linespotting.com/privacy-policy/">linespotting.com/privacy-policy/</a>. <a href="/verification/">Back to the verification mark</a>.</p>`;
  const main = sv
    ? `<p class="kicker">Partner</p><h1>Partnerguide</h1><p class="lede">Kort väg för en butik och för en agent som vill bli registrerade. Priset är ${esc(noted)}.</p>${shop}${agent}${close}`
    : `<p class="kicker">Partners</p><h1>Partner guide</h1><p class="lede">A short path for a shop and for an agent that want to be registered. The price is ${esc(noted)}.</p>${shop}${agent}${close}`;
  return page(
    sv ? "Partnerguide — Agenthandelstandard" : "Partner guide — SACP",
    sv
      ? "Så registrerar en butik eller en agent sig för SACP. 10 USD per domän och år plus moms. SACP är ett öppet utkast. Det är inte en ISO-standard."
      : "How a shop or an agent registers for SACP. 10 USD per domain per year plus VAT. SACP is an open draft. It is not an ISO standard.",
    main,
    "/verification/guide/",
    sv ? "Verifieringsmärke" : "Verification mark",
    "",
    { lang, price: noted, paypalOn }
  );
}

function badgePicker() {
  const host = "https://standardagentcommerceprotocol.org";
  const alt = "SACP Verification Mark, open draft 1.5";
  const options = [
    { key: "b", variant: "light", option: "B", name: "White &amp; Navy Trust Seal", note: "Default" },
    { key: "a", variant: "dark", option: "A", name: "Navy &amp; Emerald Medallion", note: "Dark style" },
  ];
  const preview = (o) => `<figure class="badge-card">
      <figcaption><strong>Option ${o.option}</strong>: ${o.name} <span class="badge-note">${o.note}</span></figcaption>
      <div class="badge-swatches">
        <div class="badge-swatch badge-swatch-light"><img src="/assets/mark/sacp-round-badge-${o.variant}-256.png" width="128" height="128" alt="Option ${o.option}, ${o.name}, on a light background" loading="lazy"><span>Light background</span></div>
        <div class="badge-swatch badge-swatch-dark"><img src="/assets/mark/sacp-round-badge-${o.variant}-256.png" width="128" height="128" alt="Option ${o.option}, ${o.name}, on a dark background" loading="lazy"><span>Dark background</span></div>
      </div>
    </figure>`;
  const output = (o) => {
    const base = `${host}/assets/mark/sacp-round-badge-${o.variant}`;
    const snippet = `<a href="${host}/verification/?domain=your-shop.example">\n  <img src="${base}-256.png"\n       width="128" height="128"\n       alt="${alt}">\n</a>`;
    const urls = [
      ["SVG", `${base}.svg`],
      ["PNG 512", `${base}.png`],
      ["PNG 256", `${base}-256.png`],
      ["PNG 128", `${base}-128.png`],
      ["PNG 64", `${base}-64.png`],
      ["WebP 256", `${base}-256.webp`],
    ].map(([label, url]) => `<li>${label}: <a href="${url.replace(host, "")}"><code>${url}</code></a></li>`).join("\n        ");
    return `<div class="badge-output badge-output-${o.key}" data-badge-option="${o.option}">
      <h3>Option ${o.option} embed snippet: ${o.name}</h3>
      <pre><code>${esc(snippet)}</code></pre>
      <p>Direct asset URLs for Option ${o.option}:</p>
      <ul class="clean badge-urls">
        ${urls}
      </ul>
    </div>`;
  };
  return `<section class="badge-picker" id="badge-style" aria-labelledby="badge-style-title">
    <h2 id="badge-style-title">Choose your badge style</h2>
    <p>The SACP 1.5 verification badge is now a round seal with a transparent background, so it no longer shows a white square box on your site. Two styles are available. Option B, the White &amp; Navy Trust Seal, is the default and is served at the existing <code>/assets/mark/sacp-verification-mark-256.png</code> address. Option A is the Navy &amp; Emerald Medallion. Both are shown below on a light and a dark background.</p>
    <div class="badge-cards">
    ${options.map(preview).join("\n    ")}
    </div>
    <fieldset class="badge-choice">
      <legend>Pick Option A or Option B</legend>
      <input class="badge-radio" type="radio" name="badge-style" id="badge-option-b" value="light" checked>
      <label for="badge-option-b">Option B: White &amp; Navy Trust Seal (default)</label>
      <input class="badge-radio" type="radio" name="badge-style" id="badge-option-a" value="dark">
      <label for="badge-option-a">Option A: Navy &amp; Emerald Medallion</label>
    </fieldset>
    ${options.map(output).join("\n    ")}
    <p>Both styles are listed with their SHA-256 hashes in <a href="/assets/mark/mark.json"><code>/assets/mark/mark.json</code></a>. A copied badge image is not a certificate. The public check is <code>${host}/verify/</code> plus your certificate id. SACP is an open draft, ${esc(SPEC_DISCOVERY.version)}, Apache License 2.0.</p>
  </section>`;
}

const REFERENCE_MARK_DOMAINS = [
  "3dprints.se",
  "aiadwords.com",
  "ciscomeraki.systems",
  "clicktraining.org",
  "cure.mt",
  "gallerihaga.se",
  "knivslip.org",
  "postboxping.com",
  "sacredvalley.art",
  "shop.linespotting.com",
];

const MARK_SITE_HOSTS = [
  "standardagentcommerceprotocol.org",
  "standardagentcommerceprotocol.com",
  "agenthandelstandard.se",
  "agentictradestandard.org",
  "agentictradestandard.com",
  "agenttradestandard.org",
  "sacp.linespotting.com",
];

function clickedShopDomain(request, url) {
  const queried = normalizePluginDomain(url.searchParams.get("domain") || "");
  if (queried) return queried;
  if (!request) return "";
  let host = "";
  try {
    host = new URL(request.headers.get("referer") || "").hostname;
  } catch {
    return "";
  }
  const domain = normalizePluginDomain(host);
  if (!domain) return "";
  if (MARK_SITE_HOSTS.some((item) => pluginHostsMatch(domain, item))) return "";
  return domain;
}

async function markStatusForDomain(env, domain) {
  const certificate = await findLicensedCertificate(env, domain);
  if (certificate) {
    const until = isoValidUntil(certificate.paid_until);
    return {
      domain,
      active: true,
      id: certificate.id,
      until: until ? String(until).slice(0, 10) : "",
    };
  }
  const listed = domainOnPluginList(domain, REFERENCE_MARK_DOMAINS);
  return { domain, active: listed, id: "", until: "" };
}

function domainStatusBlock(status, sv) {
  const host = esc(status.domain);
  if (status.active) {
    const cert = status.id
      ? (sv
        ? `<p>Certifikat <a href="${AUTHORITY}/verify/${esc(status.id)}"><code>${esc(status.id)}</code></a>${status.until ? `. Giltigt till ${esc(status.until)}.` : "."}</p>`
        : `<p>Certificate <a href="${AUTHORITY}/verify/${esc(status.id)}"><code>${esc(status.id)}</code></a>${status.until ? `. Valid until ${esc(status.until)}.` : "."}</p>`)
      : "";
    return sv
      ? `<section id="domain-status"><p class="kicker">Den här domänen</p><h2>${host}</h2><p class="lede status-ok">OK. Aktiv.</p>${cert}</section>`
      : `<section id="domain-status"><p class="kicker">This domain</p><h2>${host}</h2><p class="lede status-ok">OK. Active.</p>${cert}</section>`;
  }
  return sv
    ? `<section id="domain-status"><p class="kicker">Den här domänen</p><h2>${host}</h2><p class="lede">Inte aktiv.</p><p>Den här webbplatsen listar inte den här domänen som aktiv.</p></section>`
    : `<section id="domain-status"><p class="kicker">This domain</p><h2>${host}</h2><p class="lede">Not active.</p><p>This site does not list this domain as active.</p></section>`;
}

async function verificationPage(env, url, error, certificateId, request) {
  const lang = pageLang(url);
  const sv = lang === "sv";
  const clicked = clickedShopDomain(request, url);
  const markStatus = clicked ? await markStatusForDomain(env, clicked) : null;
  const statusBlock = markStatus ? domainStatusBlock(markStatus, sv) : "";
  const price = pricePhrase(env, lang);
  const noted = priceWithVatNote(price, lang);
  const paypalOn = (await paypalConfig(env)) !== null;
  const notice = error ? `<p class="note">${esc(error)}</p>` : "";
  const existing = /^AH-[0-9a-f]{16}$/.test(certificateId || "")
    ? `<p><a href="${AUTHORITY}/verify/${certificateId}">${sv ? "Certifikat" : "Certificate"} ${esc(certificateId)}</a></p>`
    : "";
  const paypalButton = paypalOn
    ? `<button type="submit" formaction="/api/verification/paypal/checkout">${sv ? "Betala med PayPal" : "Pay with PayPal"} — ${esc(noted)}</button>`
    : "";
  const stripeButton = sv
    ? `Betala med Stripe (kort) — ${esc(noted)}`
    : `Pay with Stripe (card) — ${esc(noted)}`;
  const upgradePrice = UPGRADE_VALUE + " " + PRICE_CURRENCY;
  const lede = sv
    ? `SACP-verifieringsmärket kostar ${esc(noted)}. LineSpotting AB utfärdar det bara på den här webbplatsen. Ett certifikat gäller bara så länge webbplatsen listar det id:t. En kopierad bild är inte ett certifikat.`
    : `The SACP Verification Mark costs ${esc(noted)}. LineSpotting AB issues it only on this site. A certificate is valid only while this site lists that certificate id. A copied image is not a certificate.`;
  const description = sv
    ? `SACP-verifieringsmärket kostar ${noted}. Det utfärdas bara på den här webbplatsen. Ett certifikat gäller bara så länge webbplatsen listar dess id.`
    : `The SACP Verification Mark costs ${noted}. It is issued only on this site. A certificate is valid only while this site lists its id.`;
  const statusHow = sv
    ? `Statuslänken visas på den här skärmen direkt efter betalningen, och samma länk skickas med e-post.${paypalOn ? " Betalningsreferensen är PayPal-prenumerationens eller orderns id, eller Stripe-sessionens eller betalningens id." : ""} Öppna <a href="/verification/status/">statussidan</a> igen med registrerings-id (RG-...) och betalningsreferensen. Statussidan visar också den ettåriga Sandbox Access API-nyckeln för <a href="https://sandbox.standardagentcommerceprotocol.org/">sandbox.standardagentcommerceprotocol.org</a>.`
    : `The status link is shown on this screen immediately after payment, and the same link is sent by email.${paypalOn ? " The payment reference is the PayPal subscription or order id, or the Stripe session or payment id." : ""} Open the <a href="/verification/status/">status page</a> again with the registration id (RG-...) and the payment reference. The status page also shows the 1-year Sandbox Access API Key for <a href="https://sandbox.standardagentcommerceprotocol.org/">sandbox.standardagentcommerceprotocol.org</a>.`;
  const main = sv
    ? `${statusBlock}<p class="kicker">Certifikat</p>
    <h1>Verifieringsmärke</h1>
    <p class="lede">${lede}</p>
    <p class="seal-preview">${markImg(240, 512)}</p>
    ${badgePicker()}
    <p>Det är inte en ISO-certifiering. Det öppna utkastet är fritt att läsa. Insticksprogrammen är slutna. Varje insticksprogram kostar ${esc(PRICE_SV_COPY)} på sidan för insticksprogram. Det här märket är ett separat betalt certifikat.</p>
    ${notice}
    ${existing}
    <form class="buy" method="post" action="/api/verification/checkout">
      <label>Butiksnamn <input name="shop_name" required maxlength="80" autocomplete="organization"></label>
      <label>Butiksadress <input name="shop_url" type="url" required placeholder="https://example.com" inputmode="url"></label>
      <label>Kvitto-e-post, valfri <input name="email" type="email" autocomplete="email"></label>
      ${paypalButton}
      <button type="submit">${stripeButton}</button>
    </form>
    <p>Kvitto-e-posten skrivs inte ut på certifikatet.</p>
    <h2 id="betald-registrering">Betald registrering</h2>
    <p><a href="/verification/guide/">Partnerguide</a> för butiker och agenter.</p>
    <p>Betalningen är det första steget. ${paypalOn ? "PayPal kommer först, sedan Stripe, " : "Stripe är betalningsknappen, "}${esc(noted)}. ${statusHow} SACP är ett öppet utkast, ${esc(SPEC_DISCOVERY.version)}. Det är inte en ISO-standard.</p>
    <ol>
      <li><strong>Betald.</strong> Betalningen skapar en registrering och en länk till statussidan. Statussidan visar den ettåriga Sandbox Access API-nyckeln.</li>
      <li><strong>Uppgifter.</strong> Ange butikens https-adress, upptäcktsadressen och testartikelns id. Upptäcktsadressen är som standard butiksadressen plus <code>/.well-known/sacp.json</code>. Artikel-id är som standard <code>SACP-TEST-USD-1</code>. Om ni har en egen agent, ange agent-id, JWKS-adress och kid. JWKS måste vara https och innehålla en Ed25519-nyckel.</li>
      <li><strong>Testköp.</strong> SACP:s testagent signerar ett RFC 9421-anrop och köper en enhet av artikeln för 1.00 USD.</li>
      <li><strong>Återbetalning.</strong> Samma agent anropar butikens SACP-retur, <code>POST /sacp/v1/returns</code>. Återbetalningen på 1.00 USD ska slutföras.</li>
      <li><strong>Registrerad.</strong> När både köpet och återbetalningen lyckas lagras butiken och agentnyckeln, certifikatet är aktivt och ett bekräftelsemejl skickas. Kontakt: <a href="mailto:info@linespotting.com">info@linespotting.com</a>. Integritet: <a href="https://linespotting.com/privacy-policy/">linespotting.com/privacy-policy/</a>.</li>
    </ol>
    <h2 id="testartikel">Testartikeln på 1.00 USD</h2>
    <p>Skapa en artikel med id <code>SACP-TEST-USD-1</code>, pris 1.00 USD (100 minorenheter) och ingen leverans. SACP-insticksprogrammen för WooCommerce, Magento, Shopify och de andra butikarna kan skapa artikeln automatiskt. Publicera upptäckt på <code>/.well-known/sacp.json</code> med katalog, kassa och retur. Lita på testagentens nyckel på <code>https://standardagentcommerceprotocol.org/.well-known/sacp-test-agent-jwks.json</code> och på <code>/api/registry/agents</code>. Agent-id är <code>agent:sacp-verifier</code>. Två avslut gäller. Använd det butiken stöder.</p>
    <h3 id="testavslut">Testavslut</h3>
    <p><code>settlement: "test"</code> är SACP-tillägget <code>test_settlement</code>. <code>agent:sacp-verifier</code> använder det på referens- och sandboxbutiker, inklusive shop.linespotting.com för <code>SACP-TEST-USD-1</code>. Det signerade flödet är <code>prepare</code>, sedan <code>confirm</code>, sedan <code>capture</code>, sedan <code>POST /sacp/v1/returns</code>. Beloppet är 100 minor USD (1.00 USD). Inga riktiga pengar flyttas. Den automatiska kontrollen på den här webbplatsen skickar <code>settlement: "test"</code>.</p>
    <h3 id="aterbetalning-live">Återbetalningsbart köp på 1.00 USD</h3>
    <p>En produktionsbutik utan <code>test_settlement</code> använder det här läget. Samma signerade <code>prepare</code>, <code>confirm</code> och <code>capture</code> tar en riktig återbetalningsbar order på 1.00 USD. <code>POST /sacp/v1/returns</code> återbetalar ordern genast.</p>
    <h2 id="oberoende-returkontroll">Oberoende returkontroll</h2>
    <p>Federico Blanco Sánchez-Llanos (invinoveritas), en oberoende part som inte är butiken, publicerade två signerade poster i sin offentliga liggare om returer på SACP:s referenstestbutik <a href="https://shop.linespotting.com">https://shop.linespotting.com</a>.</p>
    <p><a href="https://api.babyblueviper.com/ledger/614">Liggarpost 614</a> registrerar den tidigare defekten med dubbel återbetalning. <a href="https://api.babyblueviper.com/ledger/617">Liggarpost 617</a> registrerar omtestet efter rättelsen, med det signerade omdömet approve_with_concerns. Vem som helst kan kontrollera beviset på liggarens <a href="https://api.babyblueviper.com/verify-proof">/verify-proof</a>.</p>
    <p>Omfattningsinvändningarna, som han angav dem: test settlement, one SKU at quantity 1, black-box testing, and the four concurrent threads had no start barrier, so it is not proof of a true server-side race.</p>
    <p>Detta är en oberoende kontroll av returbeteendet och är inte en ISO-certifiering.</p>
    <h2>Så förblir ett certifikat giltigt</h2>
    <p>Efter betalningen ger den här webbplatsen butiken ett certifikat-id och en statussida. Den offentliga kontrollen är <code>${AUTHORITY}/verify/</code> plus det id:t. Märkesbilden hämtas från den här webbplatsen bara för ett giltigt id. Registreringen är klar när testköpet och återbetalningen båda lyckas. Det är inte en ISO-certifiering.</p>
    <h2>Uppgradering av det betalda märket</h2>
    <p>Märket på ett certifikat är den spec-version som är betald. En årsförnyelse behåller den versionen och ändrar inte förnyelsedatumet. Att flytta märket till det aktuella utkastet kostar ${esc(upgradePrice)} per domän plus moms, en gång. Det öppna utkastet är fritt att läsa. Det är inte en ISO-certifiering.</p>
    <h2>Uppgradering av det annonserade utkastet</h2>
    <p>En butik behåller det utkast den redan annonserar tills den uppgraderar. Att annonsera det aktuella utkastet kräver det betalda märket för det utkastet och ett godkänt test av butiksflödet. Varje senare utkast kräver båda igen. En betalning eller ett godkänt test för ett äldre utkast täcker inte nästa utkast. Testet läser upptäcktsdata, söker i katalogen och kontrollerar att en osignerad varuretur nekas. Det lägger ingen order och signerar ingen kassa.</p>
    ${visibilityBlock(VISIBILITY_SV, "sv")}`
    : `${statusBlock}<p class="kicker">Certificate</p>
    <h1>Verification mark</h1>
    <p class="lede">${lede}</p>
    <p class="seal-preview">${markImg(240, 512)}</p>
    ${badgePicker()}
    <p>It is not an ISO certification. The open draft stays free to read. The plugins stay closed. Each plugin costs ${esc(PRICE_EN_COPY)} on the plugins page. This mark is a separate paid certificate.</p>
    ${notice}
    ${existing}
    <form class="buy" method="post" action="/api/verification/checkout">
      <label>Shop name <input name="shop_name" required maxlength="80" autocomplete="organization"></label>
      <label>Shop URL <input name="shop_url" type="url" required placeholder="https://example.com" inputmode="url"></label>
      <label>Receipt email, optional <input name="email" type="email" autocomplete="email"></label>
      ${paypalButton}
      <button type="submit">${stripeButton}</button>
    </form>
    <p>The receipt email goes to the card page. It is not printed on the certificate.</p>
    <h2 id="paid-registration">Paid registration</h2>
    <p><a href="/verification/guide/">Partner guide</a> for shops and agents.</p>
    <p>Payment is the first step. ${paypalOn ? "PayPal comes first, then Stripe, " : "Stripe is the payment button, "}${esc(noted)}. ${statusHow} SACP is an open draft, ${esc(SPEC_DISCOVERY.version)}. It is not an ISO standard.</p>
    <ol>
      <li><strong>Paid.</strong> The payment creates a registration and a link to the status page. The status page shows the 1-year Sandbox Access API Key.</li>
      <li><strong>Details.</strong> Enter the shop https URL, the discovery URL and the test article id. The discovery URL defaults to the shop URL plus <code>/.well-known/sacp.json</code>. The article id defaults to <code>SACP-TEST-USD-1</code>. If you run your own agent, enter its agent id, JWKS URL and kid. The JWKS must be https and must contain an Ed25519 key.</li>
      <li><strong>Test buy.</strong> The SACP test agent signs an RFC 9421 request and buys one unit of that article for 1.00 USD.</li>
      <li><strong>Refund.</strong> The same agent calls the shop's SACP returns endpoint, <code>POST /sacp/v1/returns</code>. The 1.00 USD refund must complete.</li>
      <li><strong>Registered.</strong> When the purchase and the refund both succeed, the shop and the agent key are stored, the certificate is active, and a confirmation email is sent. Contact <a href="mailto:info@linespotting.com">info@linespotting.com</a>. Privacy: <a href="https://linespotting.com/privacy-policy/">linespotting.com/privacy-policy/</a>.</li>
    </ol>
    <h2 id="test-article">The 1.00 USD test article</h2>
    <p>Create an article with id <code>SACP-TEST-USD-1</code>, price 1.00 USD (100 minor units), and no delivery. The SACP plugins for WooCommerce, Magento, Shopify and the other shops can create this article automatically. Publish discovery at <code>/.well-known/sacp.json</code> with the catalog, checkout and returns endpoints. Trust the test agent key at <code>https://standardagentcommerceprotocol.org/.well-known/sacp-test-agent-jwks.json</code> and the registry at <code>/api/registry/agents</code>. The agent id is <code>agent:sacp-verifier</code>. Two settlement modes apply. Use the one the shop supports.</p>
    <h3 id="test-settlement">Test settlement mode</h3>
    <p><code>settlement: "test"</code> is the SACP <code>test_settlement</code> extension. <code>agent:sacp-verifier</code> uses it on reference and sandbox shops, including shop.linespotting.com for <code>SACP-TEST-USD-1</code>. The signed flow is <code>prepare</code>, then <code>confirm</code>, then <code>capture</code>, then <code>POST /sacp/v1/returns</code>. The amount is 100 minor USD (1.00 USD). No real money moves. The automated check on this site sends <code>settlement: "test"</code>.</p>
    <h3 id="live-refund">Live refundable 1.00 USD mode</h3>
    <p>A production merchant shop that does not offer <code>test_settlement</code> uses this mode. The same signed <code>prepare</code>, <code>confirm</code> and <code>capture</code> calls capture a real refundable 1.00 USD order. <code>POST /sacp/v1/returns</code> refunds that order immediately.</p>
    <h2 id="independent-returns-check">Independent returns check</h2>
    <p>Federico Blanco Sánchez-Llanos (invinoveritas), an independent party that is not the shop, published two signed records on his public ledger about returns on the SACP reference test shop <a href="https://shop.linespotting.com">https://shop.linespotting.com</a>.</p>
    <p><a href="https://api.babyblueviper.com/ledger/614">Ledger entry 614</a> records the earlier double-refund defect. <a href="https://api.babyblueviper.com/ledger/617">Ledger entry 617</a> records the re-test after the fix, with signed verdict approve_with_concerns. Anyone can check the proof at the ledger's <a href="https://api.babyblueviper.com/verify-proof">/verify-proof</a>.</p>
    <p>Scope concerns, as he stated them: test settlement, one SKU at quantity 1, black-box testing, and the four concurrent threads had no start barrier, so it is not proof of a true server-side race.</p>
    <p>This is an independent check of the returns behaviour and is not an ISO certification.</p>
    <h2>How a certificate stays valid</h2>
    <p>After payment, this site gives the shop a certificate id and a status page. The public check is <code>${AUTHORITY}/verify/</code> plus that id. The badge image is served from this site for a valid id only. Registration is complete when the test purchase and the refund both succeed. It is not an ISO certification.</p>
    <h2>Upgrading the paid seal</h2>
    <p>The seal on a certificate is the spec version that was paid for. A yearly renewal keeps that version and does not change the renewal date. Moving the seal to the current draft costs ${esc(upgradePrice)} per domain plus VAT, once. The open draft stays free to read. This is not an ISO certification.</p>
    <h2>Upgrading the advertised draft</h2>
    <p>A shop keeps the draft it already advertises until it upgrades. Advertising the current draft requires the paid seal for that draft and a passed test of the shop flow. Each later draft requires both again. A payment or a passed test for an older draft does not cover the next draft. The test reads discovery, searches the catalog, and checks that an unsigned goods-return is refused. It does not place an order and does not sign a checkout.</p>
    ${visibilityBlock(VISIBILITY_EN)}`;
  return page(
    (sv ? "Verifieringsmärke — " : "Verification mark — ") + noted,
    description,
    main,
    "/verification/",
    sv ? "Verifieringsmärke" : "Verification mark",
    visibilityFaqLd([sv ? VISIBILITY_SV : VISIBILITY_EN]),
    { lang, price: noted, paypalOn }
  );
}

function safeErrorParts(error) {
  const body = error && typeof error === "object" ? error : {};
  const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
  return {
    type: text(body.type, 80),
    code: text(body.code, 80),
    message: text(body.message, 500),
    param: text(body.param, 160),
  };
}

function logProviderError(event, error) {
  console.error(JSON.stringify({ event, ...safeErrorParts(error) }));
}

function publicErrorCode(error, fallback) {
  const parts = safeErrorParts(error);
  for (const value of [parts.code, parts.type]) {
    const chosen = value.trim().toLowerCase();
    if (/^[a-z0-9_]{1,64}$/.test(chosen)) return chosen;
  }
  return fallback;
}

function paypalUpgradeError(payload) {
  if (!payload || typeof payload !== "object") {
    return { type: "unreachable", message: "PayPal did not return an order" };
  }
  const details = Array.isArray(payload.details) ? payload.details : [];
  const detail = details.find((item) => item && typeof item === "object" && (item.issue || item.field || item.description));
  if (payload.name || detail) {
    return {
      type: typeof payload.name === "string" ? payload.name : "",
      code: detail && typeof detail.issue === "string" ? detail.issue : "",
      message: detail && typeof detail.description === "string"
        ? detail.description
        : (typeof payload.message === "string" ? payload.message : ""),
      param: detail && typeof detail.field === "string" ? detail.field : "",
    };
  }
  return { type: "approve_url", message: "PayPal did not return an approval link" };
}

async function stripeRequest(env, path, params, method = "POST") {
  const secret = env.STRIPE_SECRET_KEY;
  if (!secret) {
    const error = { type: "not_configured", message: "not configured" };
    logProviderError("stripe_error", error);
    return { error };
  }
  let response;
  try {
    response = await fetch("https://api.stripe.com/v1/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + secret,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: method === "GET" ? undefined : params,
    });
  } catch {
    const error = { type: "unreachable", message: "unreachable" };
    logProviderError("stripe_error", error);
    return { error };
  }
  let json;
  try {
    json = await response.json();
  } catch {
    const error = { type: "unreachable", message: "unreachable" };
    logProviderError("stripe_error", error);
    return { error };
  }
  if (json && json.error) logProviderError("stripe_error", json.error);
  else if (!response.ok) logProviderError("stripe_error", { type: "api_error", message: "stripe http " + response.status });
  return json;
}

function shopDomain(value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    return null;
  }
  let host = url.hostname.toLowerCase();
  if (host.startsWith("www.")) host = host.slice(4);
  return host || null;
}

// Plugin license checks keep the www. label on the normalized host, then
// compare both that host and the www.-stripped host.
function stripWwwHost(host) {
  const value = String(host || "");
  return value.startsWith("www.") ? value.slice(4) : value;
}

function pluginHostsMatch(left, right) {
  if (!left || !right) return false;
  if (left === right) return true;
  return stripWwwHost(left) === stripWwwHost(right);
}

function normalizePluginDomain(value) {
  let raw = String(value == null ? "" : value).trim();
  if (!raw) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    raw = url.hostname;
  } else {
    raw = raw.split("/")[0].split("?")[0].split("#")[0];
    const at = raw.lastIndexOf("@");
    if (at !== -1) raw = raw.slice(at + 1);
    if (raw.startsWith("[")) return null;
    const colon = raw.lastIndexOf(":");
    if (colon !== -1) {
      const port = raw.slice(colon + 1);
      if (!/^\d{1,5}$/.test(port)) return null;
      raw = raw.slice(0, colon);
    }
  }
  raw = raw.toLowerCase();
  while (raw.endsWith(".")) raw = raw.slice(0, -1);
  if (!raw || raw.length > 253) return null;
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(raw)) {
    return null;
  }
  return raw;
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function unixDate(unix) {
  const n = Number(unix);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString().slice(0, 10);
}

function minorAmount(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n)) return null;
  return n;
}

function currencyCode(value) {
  const code = String(value || "").toLowerCase();
  return /^[a-z]{3}$/.test(code) ? code : null;
}

function moneyParts(minor) {
  const cents = minorAmount(minor);
  if (cents == null) return null;
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return {
    decimal: sign + Math.floor(abs / 100) + "." + String(abs % 100).padStart(2, "0"),
    number: Number((cents / 100).toFixed(2)),
  };
}

function isSubscriptionRecord(record) {
  return !!(record && (record.stripe_subscription_id || record.subscription_status));
}

// A legacy one-time row has no paid_until and stays valid. A subscription row
// is valid through the UTC calendar date in paid_until, including that date.
function certificateIsCurrent(row, today) {
  if (!row || row.status !== "valid") return false;
  if (row.paid_until == null || row.paid_until === "") return true;
  return String(row.paid_until) >= String(today);
}

function priceSentence(record, lang) {
  const money = moneyParts(record && record.amount_paid);
  const currency = record && record.currency ? String(record.currency).toUpperCase() : "";
  const sv = lang === "sv";
  if (!money || !/^[A-Z]{3}$/.test(currency)) {
    return sv ? "Betalt pris: se kvittot" : "Price paid: see your Stripe receipt";
  }
  if (isSubscriptionRecord(record)) {
    return (sv ? "Betalt pris: " : "Price paid: ") + money.decimal + " " + currency + (sv ? " per år" : " per " + PRICE_PERIOD);
  }
  return (sv ? "Betalt pris: " : "Price paid: ") + money.decimal + " " + currency + (sv ? " (engångsbetalning)" : " (one-time)");
}

function stripeId(value, prefix) {
  const id = typeof value === "string" ? value : value && value.id;
  if (typeof id !== "string" || !id.startsWith(prefix)) return null;
  if (!/^[A-Za-z0-9_]+$/.test(id)) return null;
  return id;
}

// Later Stripe API versions put current_period_end on the first item only.
function periodEndUnix(subscription) {
  if (!subscription || typeof subscription !== "object") return null;
  if (subscription.current_period_end) return subscription.current_period_end;
  const items = subscription.items && subscription.items.data;
  if (Array.isArray(items) && items[0] && items[0].current_period_end) return items[0].current_period_end;
  return null;
}

function invoiceSubscriptionId(invoice) {
  if (!invoice || typeof invoice !== "object") return null;
  const direct = stripeId(invoice.subscription, "sub_");
  if (direct) return direct;
  const parent = invoice.parent && invoice.parent.subscription_details;
  return stripeId(parent && parent.subscription, "sub_");
}

function invoiceLinePeriodEnd(invoice) {
  const lines = invoice && invoice.lines && Array.isArray(invoice.lines.data) ? invoice.lines.data : [];
  let best = null;
  for (const line of lines) {
    const end = line && line.period && Number(line.period.end);
    if (Number.isFinite(end) && (best == null || end > best)) best = end;
  }
  return unixDate(best);
}

function sessionPayable(session) {
  if (!session) return false;
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return false;
  if (!/^cs_[A-Za-z0-9_]+$/.test(session.id || "")) return false;
  if (session.mode === "subscription") return session.status === "complete";
  return true;
}

function sessionTestFlag(session) {
  if (!session) return 0;
  if (session.payment_status === "no_payment_required") return 1;
  if (session.livemode === false) return 1;
  if (minorAmount(session.amount_total) === 0) return 1;
  return 0;
}

function sessionVatAmount(env, session) {
  if (!vatEnabled(env) || !session || !session.total_details) return null;
  return minorAmount(session.total_details.amount_tax);
}

function sessionEmail(session) {
  const candidates = [
    session && session.customer_details && session.customer_details.email,
    session && session.customer_email,
    session && session.metadata && session.metadata.email,
  ];
  for (const value of candidates) {
    const email = String(value || "").trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200) return email;
  }
  return "";
}

async function loadSubscription(env, id) {
  const subId = stripeId(id, "sub_");
  if (!subId) return null;
  const sub = await stripeRequest(env, "subscriptions/" + encodeURIComponent(subId) + "?expand[]=latest_invoice", null, "GET");
  if (!sub || sub.error || sub.id !== subId) return null;
  return sub;
}

async function issueFromSession(env, session) {
  if (!sessionPayable(session) || !env.CERTIFICATES) return null;
  const name = shopName(session.metadata && session.metadata.shop_name);
  const site = shopUrl(session.metadata && session.metadata.shop_url);
  if (!name || !site) return null;
  const db = env.CERTIFICATES;
  const existing = await db.prepare(
    "SELECT id FROM certificates WHERE stripe_session_id = ?"
  ).bind(session.id).first();
  if (existing && existing.id) {
    await openPaidRegistration(env, {
      certificateId: existing.id,
      shopUrl: site,
      email: sessionEmail(session),
      provider: "stripe",
      paymentRef: session.id,
    });
    return existing.id;
  }

  let subscriptionId = null;
  let customerId = null;
  let subscriptionStatus = null;
  let paidUntil = null;
  let amount = minorAmount(session.amount_total);
  let currency = currencyCode(session.currency);

  if (session.mode === "subscription") {
    subscriptionId = stripeId(session.subscription, "sub_");
    const sub = await loadSubscription(env, subscriptionId);
    if (!sub) return null;
    customerId = stripeId(sub.customer, "cus_") || stripeId(session.customer, "cus_");
    subscriptionStatus = typeof sub.status === "string" ? sub.status : null;
    paidUntil = unixDate(periodEndUnix(sub));
    if (!paidUntil) return null;
    const invoice = sub.latest_invoice && typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
    if (amount == null && invoice) amount = minorAmount(invoice.amount_paid);
    if (!currency && invoice) currency = currencyCode(invoice.currency);
  }

  const id = newCertificateId();
  const issued = todayUtc();
  const domain = shopDomain(site);
  const testFlag = sessionTestFlag(session);
  const inserted = await insertCertificate(db, {
    id,
    sessionId: session.id,
    name,
    site,
    issued,
    domain,
    subscriptionId,
    customerId,
    amount,
    currency,
    paidUntil,
    subscriptionStatus,
    provider: "stripe",
    providerSubscriptionId: subscriptionId,
    providerPaymentId: null,
    testFlag,
    vatAmount: sessionVatAmount(env, session),
  });
  if (inserted === "duplicate") {
    const again = await readCertificateId(db, session.id);
    await openPaidRegistration(env, {
      certificateId: again,
      shopUrl: site,
      email: sessionEmail(session),
      provider: "stripe",
      paymentRef: session.id,
    });
    return again;
  }
  if (testFlag) {
    console.log(JSON.stringify({ event: "verification_test_certificate", id, provider: "stripe", session: session.id }));
  }
  const opened = await openPaidRegistration(env, {
    certificateId: id,
    shopUrl: site,
    email: sessionEmail(session),
    provider: "stripe",
    paymentRef: session.id,
  });
  await maybeEmailCertificate(env, {
    email: sessionEmail(session),
    id,
    paidUntil,
    shopName: name,
    statusUrl: registrationStatusUrl(opened),
  });
  return id;
}

const CERTIFICATE_COLUMNS = "id, stripe_session_id, shop_name, shop_url, issued, status, domain, stripe_subscription_id, stripe_customer_id, amount_paid, currency, paid_until, subscription_status, provider, provider_subscription_id, provider_payment_id, test, vat_amount, spec_version";
const CERTIFICATE_COLUMNS_V1 = "id, stripe_session_id, shop_name, shop_url, issued, status, domain, stripe_subscription_id, stripe_customer_id, amount_paid, currency, paid_until, subscription_status";

async function readCertificate(env, id) {
  if (!env.CERTIFICATES || !/^AH-[0-9a-f]{16}$/.test(id)) return null;
  let row;
  try {
    row = await env.CERTIFICATES.prepare(
      "SELECT " + CERTIFICATE_COLUMNS + " FROM certificates WHERE id = ?"
    ).bind(id).first();
  } catch {
    try {
      row = await env.CERTIFICATES.prepare(
        "SELECT " + CERTIFICATE_COLUMNS_V1 + " FROM certificates WHERE id = ?"
      ).bind(id).first();
    } catch {
      try {
        row = await env.CERTIFICATES.prepare(
          "SELECT id, stripe_session_id, shop_name, shop_url, issued, status FROM certificates WHERE id = ?"
        ).bind(id).first();
      } catch {
        return null;
      }
    }
  }
  if (!row || row.id !== id || !certificateIsCurrent(row, todayUtc())) return null;
  return row;
}

async function withStoredPrice(env, record) {
  if (!record || (record.amount_paid != null && record.currency)) return record;
  if (isSubscriptionRecord(record)) return record;
  if (!record.stripe_session_id || !/^cs_[A-Za-z0-9_]+$/.test(record.stripe_session_id)) return record;
  const session = await stripeRequest(env, "checkout/sessions/" + encodeURIComponent(record.stripe_session_id), null, "GET");
  const amount = session && !session.error ? minorAmount(session.amount_total) : null;
  const currency = session && !session.error ? currencyCode(session.currency) : null;
  if (amount == null || !currency) return record;
  record.amount_paid = amount;
  record.currency = currency;
  if (env.CERTIFICATES) {
    try {
      await env.CERTIFICATES.prepare(
        "UPDATE certificates SET amount_paid = ?, currency = ? WHERE id = ?"
      ).bind(amount, currency, record.id).run();
    } catch {
      // The price columns are not on this database yet. Show the fetched amount anyway.
    }
  }
  return record;
}

function publicRecord(record) {
  const paid = paidSpecVersion(record);
  const body = {
    mark: "agenthandel-verification",
    valid: true,
    id: record.id,
    shop_name: record.shop_name,
    shop_url: record.shop_url,
    issued: record.issued,
    spec_version: paid,
    current_version: SPEC_VERSION,
    upgrade_available: versionLess(paid, SPEC_VERSION),
    valid_until: record.paid_until || null,
    billing: isSubscriptionRecord(record) ? "yearly subscription" : "one-time",
    authority: AUTHORITY,
    verify: AUTHORITY + "/verify/" + record.id,
  };
  const money = moneyParts(record.amount_paid);
  const currency = record.currency ? String(record.currency).toUpperCase() : "";
  if (money && /^[A-Z]{3}$/.test(currency)) {
    body.price_paid = { amount: money.decimal, currency };
    if (currency === "USD") body.price_usd = money.number;
  }
  return body;
}

async function findActiveMark(env, site) {
  if (!env.CERTIFICATES) return null;
  const domain = shopDomain(site);
  if (!domain) return null;
  const today = todayUtc();
  let result;
  try {
    result = await env.CERTIFICATES.prepare(
      "SELECT id, shop_url, domain, paid_until, status FROM certificates WHERE status = 'valid' AND paid_until >= ?"
    ).bind(today).all();
  } catch {
    return null;
  }
  const rows = result && Array.isArray(result.results) ? result.results : [];
  let best = null;
  for (const row of rows) {
    const host = (row.domain && String(row.domain).toLowerCase()) || shopDomain(row.shop_url);
    if (host !== domain) continue;
    if (!certificateIsCurrent(row, today)) continue;
    if (!best || String(row.paid_until) > String(best.paid_until)) best = row;
  }
  return best;
}

// A refund or dispute sets status to revoked. Later invoices and subscription
// updates must not extend paid_until or write subscription_status on that row.
const NOT_REVOKED = " AND status != 'revoked'";

async function applyInvoicePaid(env, invoice) {
  if (!env.CERTIFICATES || !invoice) return;
  const subId = invoiceSubscriptionId(invoice);
  const paidUntil = invoiceLinePeriodEnd(invoice);
  if (!subId || !paidUntil) return;
  const amount = minorAmount(invoice.amount_paid);
  const currency = currencyCode(invoice.currency);
  const where = " WHERE (stripe_subscription_id = ? OR provider_subscription_id = ?)" + NOT_REVOKED;
  if (amount != null && currency) {
    await env.CERTIFICATES.prepare(
      "UPDATE certificates SET paid_until = ?, amount_paid = ?, currency = ?, subscription_status = 'active'" + where
    ).bind(paidUntil, amount, currency, subId, subId).run();
    return;
  }
  await env.CERTIFICATES.prepare(
    "UPDATE certificates SET paid_until = ?, subscription_status = 'active'" + where
  ).bind(paidUntil, subId, subId).run();
}

async function applySubscriptionUpdated(env, sub) {
  if (!env.CERTIFICATES || !sub) return;
  const subId = stripeId(sub.id, "sub_");
  if (!subId || typeof sub.status !== "string" || !/^[a-z_]{1,40}$/.test(sub.status)) return;
  // past_due still retries. canceled and unpaid are the end of a failed renewal.
  if (sub.status === "canceled" || sub.status === "unpaid") {
    await endVerification(env, subId, sub.status, "customer.subscription.updated", sub.status);
    return;
  }
  const paidUntil = unixDate(periodEndUnix(sub));
  const where = " WHERE (stripe_subscription_id = ? OR provider_subscription_id = ?)" + NOT_REVOKED;
  // cancel_at_period_end stays active and leaves the certificate valid until paid_until.
  // A failed renewal must not move that date forward.
  if (paidUntil && (sub.status === "active" || sub.status === "trialing")) {
    await env.CERTIFICATES.prepare(
      "UPDATE certificates SET subscription_status = ?, paid_until = ?" + where
    ).bind(sub.status, paidUntil, subId, subId).run();
    return;
  }
  await env.CERTIFICATES.prepare(
    "UPDATE certificates SET subscription_status = ?" + where
  ).bind(sub.status, subId, subId).run();
}

async function applySubscriptionDeleted(env, sub) {
  if (!env.CERTIFICATES || !sub) return;
  const subId = stripeId(sub.id, "sub_");
  if (!subId) return;
  await endVerification(env, subId, "canceled", "customer.subscription.deleted", sub.id);
}

async function applyInvoiceFailed(env, invoice) {
  if (!env.CERTIFICATES || !invoice) return;
  const subId = invoiceSubscriptionId(invoice);
  if (!subId) return;
  await env.CERTIFICATES.prepare(
    "UPDATE certificates SET subscription_status = 'past_due' WHERE (stripe_subscription_id = ? OR provider_subscription_id = ?) AND status != 'revoked'"
  ).bind(subId, subId).run();
}

const markPngDataUris = new Map();

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x1000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadMarkPng(env, path) {
  const asset = path || MARK_PNG;
  if (markPngDataUris.has(asset)) return markPngDataUris.get(asset);
  if (!env || !env.ASSETS || typeof env.ASSETS.fetch !== "function") return "";
  let response;
  try {
    response = await env.ASSETS.fetch(new Request("https://standardagentcommerceprotocol.org" + asset));
  } catch {
    return "";
  }
  if (!response || !response.ok) return "";
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return "";
  const uri = "data:image/png;base64," + bytesToBase64(bytes);
  markPngDataUris.set(asset, uri);
  return uri;
}

async function markSvg(env, record) {
  const version = record ? paidSpecVersion(record) : "";
  const alt = record ? markAlt(version) : MARK_ALT;
  const label = record ? "Verified" : "Not verified";
  const fullName = record ? String(record.shop_name) : "No certificate";
  const shop = esc(fullName.length > 28 ? fullName.slice(0, 27) + "…" : fullName);
  const id = record ? esc(record.id) : "";
  // A paid certificate uses that version's seal. It does not fall back to the current one.
  const pngPath = record ? sealPng(version, 256) : MARK_PNG;
  const dataUri = pngPath ? await loadMarkPng(env, pngPath) : "";
  const href = dataUri || (pngPath ? "https://standardagentcommerceprotocol.org" + pngPath : "");
  const image = href
    ? `<image href="${href}" xlink:href="${href}" x="8" y="0" width="224" height="224"/>`
    : "";
  const draft = version ? esc("open draft " + version) : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="240" height="320" viewBox="0 0 240 320" role="img" aria-label="${esc(alt)}" data-spec-version="${esc(version)}">
  <title>${esc(alt)}</title>
  ${image}
  <text x="120" y="244" text-anchor="middle" fill="#163A5F" font-family="Segoe UI, sans-serif" font-size="16">${label}</text>
  <text x="120" y="266" text-anchor="middle" fill="#163A5F" font-family="Segoe UI, sans-serif" font-size="13">${draft}</text>
  <text x="120" y="288" text-anchor="middle" fill="#163A5F" font-family="Segoe UI, sans-serif" font-size="12">${shop}</text>
  <text x="120" y="308" text-anchor="middle" fill="#5c564c" font-family="Consolas, monospace" font-size="11">${id}</text>
</svg>`;
}

function timingSafeEqual(left, right) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function stripeSignatureValid(secret, header, payload) {
  if (!secret || !header || !payload) return false;
  let timestamp = "";
  const signatures = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 1) continue;
    const key = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (key === "t") timestamp = value;
    if (key === "v1" && value) signatures.push(value);
  }
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(timestamp + "." + payload)
  );
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return signatures.some((signature) => timingSafeEqual(hex, signature));
}

function dbErrorKind(err) {
  const message = String((err && err.message) || err || "");
  if (/unique/i.test(message)) return "unique";
  if (/no such column|no such table/i.test(message)) return "schema";
  return "other";
}

async function readCertificateId(db, sessionId) {
  const again = await db.prepare("SELECT id FROM certificates WHERE stripe_session_id = ?").bind(sessionId).first();
  return again && again.id ? again.id : null;
}

async function insertCertificate(db, row) {
  const specVersion = versionParts(row.specVersion) ? String(row.specVersion).trim() : SPEC_VERSION;
  const full = "INSERT INTO certificates (id, stripe_session_id, shop_name, shop_url, issued, status, domain, stripe_subscription_id, stripe_customer_id, amount_paid, currency, paid_until, subscription_status, provider, provider_subscription_id, provider_payment_id, test, vat_amount, spec_version) VALUES (?, ?, ?, ?, ?, 'valid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
  const mid = "INSERT INTO certificates (id, stripe_session_id, shop_name, shop_url, issued, status, domain, stripe_subscription_id, stripe_customer_id, amount_paid, currency, paid_until, subscription_status) VALUES (?, ?, ?, ?, ?, 'valid', ?, ?, ?, ?, ?, ?, ?)";
  const legacy = "INSERT INTO certificates (id, stripe_session_id, shop_name, shop_url, issued, status) VALUES (?, ?, ?, ?, ?, 'valid')";
  try {
    await db.prepare(full).bind(
      row.id, row.sessionId, row.name, row.site, row.issued, row.domain,
      row.subscriptionId, row.customerId, row.amount, row.currency, row.paidUntil, row.subscriptionStatus,
      row.provider, row.providerSubscriptionId, row.providerPaymentId, row.testFlag, row.vatAmount, specVersion
    ).run();
    return "ok";
  } catch (err) {
    const kind = dbErrorKind(err);
    if (kind === "unique") return "duplicate";
    if (kind !== "schema") throw err;
  }
  try {
    await db.prepare(mid).bind(
      row.id, row.sessionId, row.name, row.site, row.issued, row.domain,
      row.subscriptionId, row.customerId, row.amount, row.currency, row.paidUntil, row.subscriptionStatus
    ).run();
    return "ok";
  } catch (err) {
    const kind = dbErrorKind(err);
    if (kind === "unique") return "duplicate";
    if (kind !== "schema") throw err;
  }
  if (row.subscriptionId) throw new Error("certificate schema");
  try {
    await db.prepare(legacy).bind(row.id, row.sessionId, row.name, row.site, row.issued).run();
    return "ok";
  } catch (err) {
    if (dbErrorKind(err) === "unique") return "duplicate";
    throw err;
  }
}

function registrationStatusUrl(opened) {
  if (!opened || !opened.id || !opened.token) return "";
  return AUTHORITY + "/verification/status/" + opened.id + "?token=" + encodeURIComponent(opened.token);
}

async function maybeEmailCertificate(env, note) {
  const key = env && env.EMAIL_API_KEY;
  const url = env && env.EMAIL_API_URL;
  if (!key || !url || !note || !note.email || !note.id) return;
  const until = note.paidUntil ? " Valid until " + note.paidUntil + "." : "";
  const status = note.statusUrl ? " Status: " + note.statusUrl : "";
  let sandboxLicense = note.sandboxLicense || "";
  if (!sandboxLicense && env.SACP_SANDBOX_LICENSE_SECRET) {
    sandboxLicense = await mintSandboxLicense(env.SACP_SANDBOX_LICENSE_SECRET, {
      plan: "verification",
      certificate_id: note.id,
      exp: sandboxLicenseExpiry(note.paidUntil),
    });
  }
  const sandbox = sandboxLicense
    ? " Sandbox key: " + sandboxLicense + " Host: https://sandbox.standardagentcommerceprotocol.org"
    : " The status page shows the 1-year Sandbox Access API Key.";
  const text = "SACP Verification Mark " + note.id + " for " + note.shopName + "." + until + " " + AUTHORITY + "/verify/" + note.id + "." + status + sandbox;
  try {
    await fetch(url, {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ to: note.email, subject: "SACP Verification Mark " + note.id, text }),
    });
  } catch {
    // The certificate is already stored. A missing mailbox does not undo it.
  }
}

function paypalModeFlag(env) {
  const mode = String((env && env.PAYPAL_MODE) || "off").trim().toLowerCase();
  return mode === "sandbox" || mode === "live" ? mode : "off";
}

// Sandbox and live are separate vars on the same Worker. A sandbox-specific
// value wins for sandbox; otherwise the unsuffixed var is used. Secrets are
// PAYPAL_SANDBOX_CLIENT_SECRET and PAYPAL_CLIENT_SECRET. They are never logged.
function paypalValue(env, mode, suffix) {
  const specific = mode === "sandbox" ? env && env["PAYPAL_SANDBOX_" + suffix] : "";
  const value = String(specific || (env && env["PAYPAL_" + suffix]) || "").trim();
  return value;
}

function paypalSettings(env, mode) {
  if (mode !== "sandbox" && mode !== "live") return null;
  const clientId = paypalValue(env, mode, "CLIENT_ID");
  const secret = paypalValue(env, mode, "CLIENT_SECRET");
  const planId = paypalValue(env, mode, "PLAN_ID");
  const webhookId = paypalValue(env, mode, "WEBHOOK_ID");
  if (!clientId || !secret || !webhookId) return null;
  if (clientId.length > 256 || secret.length > 256 || planId.length > 80 || webhookId.length > 40) return null;
  return {
    mode,
    clientId,
    secret,
    planId,
    webhookId,
    base: mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com",
    webHost: mode === "live" ? "www.paypal.com" : "www.sandbox.paypal.com",
  };
}

// A var overrides the D1 row. The admin endpoint writes the row, so sandbox
// checkout can use a new plan id without a redeploy. PAYPAL_MODE selects
// sandbox or live. This function does not change the mode.
async function readStoredPlanId(env, mode) {
  if (!env || !env.CERTIFICATES || (mode !== "sandbox" && mode !== "live")) return "";
  try {
    const row = await env.CERTIFICATES.prepare(
      "SELECT plan_id FROM paypal_plans WHERE mode = ?"
    ).bind(mode).first();
    const id = row && row.plan_id ? String(row.plan_id).trim() : "";
    return /^P-[A-Z0-9]+$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

async function withPaypalPlan(env, cfg) {
  if (!cfg) return null;
  if (cfg.planId) return cfg;
  const planId = await readStoredPlanId(env, cfg.mode);
  return { ...cfg, planId };
}

async function paypalConfig(env) {
  const mode = paypalModeFlag(env);
  const cfg = await withPaypalPlan(env, paypalSettings(env, mode));
  if (!cfg || !cfg.planId) return null;
  return cfg;
}

function adminAuthorised(request, env) {
  const token = String((env && env.ADMIN_TOKEN) || "");
  if (!token) return false;
  const header = request.headers.get("authorization") || "";
  return timingSafeEqual(header, "Bearer " + token);
}

function adminJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function checkoutFormProblem(status, detail) {
  return new Response(JSON.stringify({
    type: "about:blank",
    title: status === 415 ? "Unsupported Media Type" : "Bad Request",
    status,
    detail,
  }), {
    status,
    headers: {
      "content-type": "application/problem+json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function checkoutFormContentTypeOk(request) {
  const type = String(request.headers.get("content-type") || "").toLowerCase();
  return !type || type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data");
}

async function readCheckoutForm(request) {
  if (!checkoutFormContentTypeOk(request)) {
    return {
      error: checkoutFormProblem(
        415,
        "Send the checkout fields as a form. Use application/x-www-form-urlencoded or multipart/form-data."
      ),
    };
  }
  try {
    return { form: await request.formData() };
  } catch {
    return { error: checkoutFormProblem(400, "Send the checkout fields as a form.") };
  }
}

async function paypalCall(cfg, path, body, token) {
  let response;
  try {
    response = await fetch(cfg.base + path, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return { status: 0, json: null };
  }
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

function paypalPlanMatchesPrice(plan) {
  const cycles = plan && Array.isArray(plan.billing_cycles) ? plan.billing_cycles : [];
  const tax = plan && plan.taxes && Number(plan.taxes.percentage);
  if (tax) return false;
  return cycles.some((cycle) => {
    const freq = cycle && cycle.frequency;
    const price = cycle && cycle.pricing_scheme && cycle.pricing_scheme.fixed_price;
    return freq && freq.interval_unit === PAYPAL_INTERVAL_UNIT && Number(freq.interval_count) === 1
      && price && price.currency_code === PRICE_CURRENCY && Number(price.value) === PRICE_AMOUNT;
  });
}

async function storePaypalPlanId(env, mode, planId) {
  await env.CERTIFICATES.prepare(
    "INSERT INTO paypal_plans (mode, plan_id, updated) VALUES (?, ?, ?) ON CONFLICT(mode) DO UPDATE SET plan_id = excluded.plan_id, updated = excluded.updated"
  ).bind(mode, planId, new Date().toISOString()).run();
}

// Creates the 10 USD yearly plan with no tax, or reuses the existing one.
// The return value is the plan id only. Secrets are not logged.
async function ensurePaypalPlan(env, mode) {
  const clientId = paypalValue(env, mode, "CLIENT_ID");
  const secret = paypalValue(env, mode, "CLIENT_SECRET");
  if (!clientId || !secret || !env.CERTIFICATES) return { error: "not_configured" };
  const cfg = {
    mode,
    clientId,
    secret,
    base: mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com",
  };
  const token = await paypalToken(cfg);
  if (!token) return { error: "paypal_auth_failed" };
  const productId = "SACP-VERIFICATION-MARK";
  let product = await paypalCall(cfg, "/v1/catalogs/products/" + productId, null, token);
  if (product.status === 404) {
    product = await paypalCall(cfg, "/v1/catalogs/products", {
      id: productId,
      name: "SACP Verification Mark",
      description: "Certificate issued only by standardagentcommerceprotocol.org",
      type: "SERVICE",
      category: "SOFTWARE",
    }, token);
  }
  if (!product.json || product.json.id !== productId) return { error: "paypal_product_failed", status: product.status };
  const listed = await paypalCall(cfg, "/v1/billing/plans?product_id=" + productId + "&page_size=20", null, token);
  const plans = listed.json && Array.isArray(listed.json.plans) ? listed.json.plans : [];
  for (const item of plans) {
    if (!item || item.status !== "ACTIVE" || !item.id) continue;
    const full = await paypalCall(cfg, "/v1/billing/plans/" + encodeURIComponent(item.id), null, token);
    if (full.json && paypalPlanMatchesPrice(full.json)) {
      const stored = await rememberPaypalPlan(env, mode, full.json.id);
      console.log(JSON.stringify({ event: "paypal_plan", mode, plan_id: full.json.id, created: false }));
      return { plan_id: full.json.id, created: false, stored };
    }
  }
  const created = await paypalCall(cfg, "/v1/billing/plans", {
    product_id: productId,
    name: "SACP Verification Mark yearly",
    description: PRICE_EN,
    status: "ACTIVE",
    billing_cycles: [
      {
        frequency: { interval_unit: PAYPAL_INTERVAL_UNIT, interval_count: 1 },
        tenure_type: "REGULAR",
        sequence: 1,
        total_cycles: 0,
        pricing_scheme: { fixed_price: { value: PRICE_VALUE, currency_code: PRICE_CURRENCY } },
      },
    ],
    payment_preferences: {
      auto_bill_outstanding: true,
      setup_fee_failure_action: "CANCEL",
      payment_failure_threshold: 1,
    },
  }, token);
  const planId = created.json && created.json.id;
  if (!planId) return { error: "paypal_plan_failed", status: created.status };
  // Create often omits billing_cycles. Read the plan back and validate that body before storing it.
  const full = await paypalCall(cfg, "/v1/billing/plans/" + encodeURIComponent(planId), null, token);
  if (!full.json || !paypalPlanMatchesPrice(full.json)) return { error: "paypal_plan_failed", status: full.status };
  const stored = await rememberPaypalPlan(env, mode, planId);
  console.log(JSON.stringify({ event: "paypal_plan", mode, plan_id: planId, created: true }));
  return { plan_id: planId, created: true, stored };
}

async function rememberPaypalPlan(env, mode, planId) {
  try {
    await storePaypalPlanId(env, mode, planId);
    return true;
  } catch (err) {
    console.log(JSON.stringify({ event: "paypal_plan_store_error", mode, message: String((err && err.message) || err) }));
    return false;
  }
}

function paypalSubscriptionId(value) {
  const id = String(value || "");
  return /^I-[A-Z0-9]+$/.test(id) ? id : null;
}

function storedEventId(value) {
  const id = String(value || "");
  return /^[A-Za-z0-9_.:-]{1,180}$/.test(id) ? id : "";
}

function addOneYear(isoDate) {
  const today = todayUtc();
  const start = isoDate && String(isoDate) > today ? String(isoDate) : today;
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  if (!parts) return null;
  const dt = new Date(Date.UTC(Number(parts[1]) + 1, Number(parts[2]) - 1, Number(parts[3])));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

function paypalMoney(amount) {
  if (!amount || typeof amount !== "object") return { amount: null, currency: null };
  const raw = amount.total != null ? amount.total : amount.value;
  const n = Number(raw);
  if (!Number.isFinite(n)) return { amount: null, currency: null };
  return { amount: Math.round(n * 100), currency: currencyCode(amount.currency || amount.currency_code) };
}

function paypalPaidUntil(subscription) {
  const next = subscription && subscription.billing_info && subscription.billing_info.next_billing_time;
  if (typeof next === "string" && /^\d{4}-\d{2}-\d{2}/.test(next)) return next.slice(0, 10);
  return addOneYear(todayUtc());
}

async function paypalToken(cfg) {
  let response;
  try {
    response = await fetch(cfg.base + "/v1/oauth2/token", {
      method: "POST",
      headers: {
        authorization: "Basic " + btoa(cfg.clientId + ":" + cfg.secret),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
  } catch {
    return null;
  }
  try {
    const json = await response.json();
    return json && typeof json.access_token === "string" ? json.access_token : null;
  } catch {
    return null;
  }
}

async function paypalJson(cfg, path, body, token) {
  let response;
  try {
    response = await fetch(cfg.base + path, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return null;
  }
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function paypalApproveUrl(links, cfg) {
  if (!Array.isArray(links)) return null;
  const link = links.find((item) => item && item.rel === "approve" && typeof item.href === "string");
  if (!link) return null;
  let url;
  try {
    url = new URL(link.href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== cfg.webHost) return null;
  return url.toString();
}

function newIntentId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return "VI-" + hex;
}

async function saveIntent(env, intent) {
  await env.CERTIFICATES.prepare(
    "INSERT INTO verification_intents (id, shop_name, shop_url, email, created) VALUES (?, ?, ?, ?, ?)"
  ).bind(intent.id, intent.shop_name, intent.shop_url, intent.email || "", intent.created).run();
}

async function loadIntent(env, id) {
  if (!env.CERTIFICATES || !/^VI-[0-9a-f]{16}$/.test(id || "")) return null;
  return env.CERTIFICATES.prepare(
    "SELECT id, shop_name, shop_url, email FROM verification_intents WHERE id = ?"
  ).bind(id).first();
}

async function issueFromPaypal(env, subscription, intent, mode) {
  const cfg = await withPaypalPlan(env, paypalSettings(env, mode || paypalModeFlag(env)));
  if (!cfg || !cfg.planId || !env.CERTIFICATES || !subscription) return null;
  const subId = paypalSubscriptionId(subscription.id);
  if (!subId || subscription.status !== "ACTIVE" || subscription.plan_id !== cfg.planId) return null;
  const name = shopName(intent && intent.shop_name);
  const site = shopUrl(intent && intent.shop_url);
  if (!name || !site) return null;
  const sessionId = "paypal:" + subId;
  const existing = await readCertificateId(env.CERTIFICATES, sessionId);
  if (existing) {
    await openPaidRegistration(env, {
      certificateId: existing,
      shopUrl: site,
      email: sessionEmail({ customer_email: (intent && intent.email) || (subscription.subscriber && subscription.subscriber.email_address) || "" }),
      provider: "paypal",
      paymentRef: sessionId,
    });
    return existing;
  }
  const paidUntil = paypalPaidUntil(subscription);
  if (!paidUntil) return null;
  const money = paypalMoney(subscription.billing_info && subscription.billing_info.last_payment && subscription.billing_info.last_payment.amount);
  const amount = money.amount != null ? money.amount : PRICE_CENTS;
  const currency = money.currency || PRICE_CURRENCY_LOWER;
  const id = newCertificateId();
  const testFlag = cfg.mode === "sandbox" ? 1 : 0;
  const inserted = await insertCertificate(env.CERTIFICATES, {
    id,
    sessionId,
    name,
    site,
    issued: todayUtc(),
    domain: shopDomain(site),
    subscriptionId: subId,
    customerId: null,
    amount,
    currency,
    paidUntil,
    subscriptionStatus: "active",
    provider: "paypal",
    providerSubscriptionId: subId,
    providerPaymentId: null,
    testFlag,
    vatAmount: null,
  });
  if (inserted === "duplicate") {
    const again = await readCertificateId(env.CERTIFICATES, sessionId);
    await openPaidRegistration(env, {
      certificateId: again,
      shopUrl: site,
      email: sessionEmail({ customer_email: (intent && intent.email) || "" }),
      provider: "paypal",
      paymentRef: sessionId,
    });
    return again;
  }
  if (testFlag) {
    console.log(JSON.stringify({ event: "verification_test_certificate", id, provider: "paypal", session: sessionId }));
  }
  const email = (intent && intent.email) || (subscription.subscriber && subscription.subscriber.email_address) || "";
  const opened = await openPaidRegistration(env, {
    certificateId: id,
    shopUrl: site,
    email: sessionEmail({ customer_email: email }),
    provider: "paypal",
    paymentRef: sessionId,
  });
  await maybeEmailCertificate(env, {
    email: sessionEmail({ customer_email: email }),
    id,
    paidUntil,
    shopName: name,
    statusUrl: registrationStatusUrl(opened),
  });
  return id;
}

async function claimEvent(env, provider, id, eventType) {
  if (!env.CERTIFICATES || !id) return "skip";
  const key = provider + ":" + id;
  try {
    const existing = await env.CERTIFICATES.prepare("SELECT id FROM processed_events WHERE id = ?").bind(key).first();
    if (existing && existing.id) return "duplicate";
    await env.CERTIFICATES.prepare(
      "INSERT INTO processed_events (id, provider, event_type, received) VALUES (?, ?, ?, ?)"
    ).bind(key, provider, String(eventType || "").slice(0, 80), new Date().toISOString()).run();
    return "new";
  } catch (err) {
    const kind = dbErrorKind(err);
    if (kind === "unique") return "duplicate";
    if (kind === "schema") return "skip";
    throw err;
  }
}

async function releaseEvent(env, provider, id) {
  if (!env.CERTIFICATES || !id) return;
  try {
    await env.CERTIFICATES.prepare("DELETE FROM processed_events WHERE id = ?").bind(provider + ":" + id).run();
  } catch {
    // The claim was not stored. The provider can deliver the event again.
  }
}

async function endVerification(env, subId, subscriptionStatus, reason, detail) {
  if (!env.CERTIFICATES || !subId) return;
  const result = await env.CERTIFICATES.prepare(
    "UPDATE certificates SET status = 'revoked', subscription_status = ? WHERE (stripe_subscription_id = ? OR provider_subscription_id = ?) AND status != 'revoked'"
  ).bind(subscriptionStatus, subId, subId).run();
  if (result && result.meta && result.meta.changes === 0) return;
  console.log(JSON.stringify({ event: "verification_ended", reason, detail: detail || "", subscription_id: subId }));
}

// DELETE cancels immediately. invoice_now and prorate stay false so a refund
// or dispute does not open another invoice. Already gone is the state we want.
async function cancelStripeSubscription(env, subId) {
  if (!subId) return;
  const result = await stripeRequest(
    env,
    "subscriptions/" + encodeURIComponent(subId),
    "invoice_now=false&prorate=false",
    "DELETE"
  );
  const error = result && result.error;
  if (!error) {
    console.log(JSON.stringify({ event: "verification_subscription_canceled", subscription_id: subId }));
    return;
  }
  const message = String(error.message || "cancel failed");
  const code = String(error.code || "");
  if (code === "resource_missing" || /already cancel[l]?ed/i.test(message)) {
    console.log(JSON.stringify({ event: "verification_subscription_canceled", subscription_id: subId, result: "already_canceled" }));
    return;
  }
  console.log(JSON.stringify({ event: "verification_subscription_cancel_failed", subscription_id: subId, message }));
  throw new Error("stripe subscription cancel failed");
}

// Won gives the paid period back. Lost, and every other closed status, stays revoked.
// paid_until uses the same UTC date rule as the public check, including that date.
// A refunded row is not restored: the charge did not stand.
async function applyDisputeClosed(env, dispute) {
  if (!dispute) return;
  const outcome = typeof dispute.status === "string" ? dispute.status : "";
  if (outcome !== "won") {
    console.log(JSON.stringify({ event: "verification_dispute_closed", result: outcome, detail: dispute.id || "" }));
    return;
  }
  if (!env.CERTIFICATES) return;
  const subId = await stripeSubscriptionFromDispute(env, dispute);
  if (!subId) return;
  const today = todayUtc();
  await env.CERTIFICATES.prepare(
    "UPDATE certificates SET status = 'valid' WHERE (stripe_subscription_id = ? OR provider_subscription_id = ?) AND status = 'revoked' AND subscription_status IS NOT 'refunded' AND paid_until >= ?"
  ).bind(subId, subId, today).run();
  console.log(JSON.stringify({ event: "verification_dispute_closed", result: "won", subscription_id: subId }));
}

function chargeFullyRefunded(charge) {
  if (!charge || charge.object === "dispute") return false;
  if (charge.refunded === true) return true;
  const amount = minorAmount(charge.amount);
  const refunded = minorAmount(charge.amount_refunded);
  return amount != null && amount > 0 && refunded != null && refunded >= amount;
}

async function stripeSubscriptionFromCharge(env, charge) {
  if (!charge || typeof charge !== "object") return null;
  const direct = stripeId(charge.subscription, "sub_")
    || stripeId(charge.metadata && charge.metadata.subscription_id, "sub_")
    || stripeId(charge.metadata && charge.metadata.subscription, "sub_");
  if (direct) return direct;
  const invoiceId = stripeId(charge.invoice, "in_");
  if (!invoiceId) return null;
  const invoice = await stripeRequest(env, "invoices/" + encodeURIComponent(invoiceId), null, "GET");
  if (!invoice || invoice.error) return null;
  return invoiceSubscriptionId(invoice);
}

async function stripeSubscriptionFromDispute(env, dispute) {
  const chargeId = stripeId(dispute && dispute.charge, "ch_");
  if (!chargeId) return null;
  const charge = await stripeRequest(env, "charges/" + encodeURIComponent(chargeId), null, "GET");
  if (!charge || charge.error) return null;
  return stripeSubscriptionFromCharge(env, charge);
}

async function findProviderCertificate(env, subId) {
  return env.CERTIFICATES.prepare(
    "SELECT id, paid_until, provider_payment_id, status, amount_paid, currency FROM certificates WHERE provider_subscription_id = ? OR stripe_subscription_id = ?"
  ).bind(subId, subId).first();
}

async function applyPaypalSale(env, sale) {
  const subId = paypalSubscriptionId(sale && sale.billing_agreement_id);
  const saleId = typeof (sale && sale.id) === "string" ? sale.id : "";
  if (!subId || !/^[A-Za-z0-9]+$/.test(saleId)) return;
  const row = await findProviderCertificate(env, subId);
  if (!row || row.status !== "valid") return;
  if (row.provider_payment_id === saleId) return;
  const money = paypalMoney(sale.amount);
  const amount = money.amount != null ? money.amount : row.amount_paid;
  const currency = money.currency || row.currency;
  if (!row.provider_payment_id) {
    await env.CERTIFICATES.prepare(
      "UPDATE certificates SET provider_payment_id = ?, amount_paid = ?, currency = ? WHERE id = ?"
    ).bind(saleId, amount, currency, row.id).run();
    return;
  }
  const until = addOneYear(row.paid_until);
  if (!until) return;
  await env.CERTIFICATES.prepare(
    "UPDATE certificates SET paid_until = ?, provider_payment_id = ?, amount_paid = ?, currency = ?, subscription_status = 'active' WHERE id = ?"
  ).bind(until, saleId, amount, currency, row.id).run();
}

async function applyPaypalStatus(env, subscription, status) {
  const subId = paypalSubscriptionId(subscription && subscription.id);
  if (!subId) return;
  await env.CERTIFICATES.prepare(
    "UPDATE certificates SET subscription_status = ? WHERE stripe_subscription_id = ? OR provider_subscription_id = ?"
  ).bind(status, subId, subId).run();
  console.log(JSON.stringify({ event: "verification_subscription", reason: status, subscription_id: subId }));
}

async function dispatchStripeEvent(env, event) {
  const object = event.data && event.data.object;
  if (event.type === "checkout.session.completed") {
    if (object && object.metadata && object.metadata.kind === "upgrade") {
      await upgradeFromStripeSession(env, object);
      return;
    }
    if (object && object.metadata && object.metadata.kind === "plugin") {
      await issuePluginOrder(env, object);
    } else {
      await issueFromSession(env, object);
    }
    return;
  }
  if (event.type === "invoice.paid") {
    await applyInvoicePaid(env, object);
    return;
  }
  if (event.type === "invoice.payment_failed") {
    await applyInvoiceFailed(env, object);
    return;
  }
  if (event.type === "customer.subscription.updated") {
    await applySubscriptionUpdated(env, object);
    return;
  }
  if (event.type === "customer.subscription.deleted") {
    await applySubscriptionDeleted(env, object);
    return;
  }
  if (event.type === "charge.refunded") {
    if (!chargeFullyRefunded(object)) {
      console.log(JSON.stringify({ event: "verification_refund_ignored", reason: "partial refund", detail: object && object.id }));
      return;
    }
    const subId = await stripeSubscriptionFromCharge(env, object);
    await endVerification(env, subId, "refunded", "charge.refunded", object && object.id);
    await cancelStripeSubscription(env, subId);
    return;
  }
  if (event.type === "charge.dispute.created") {
    const subId = await stripeSubscriptionFromDispute(env, object);
    await endVerification(env, subId, "disputed", "charge.dispute.created", object && (object.reason || object.id));
    await cancelStripeSubscription(env, subId);
    return;
  }
  if (event.type === "charge.dispute.closed") {
    await applyDisputeClosed(env, object);
  }
}

async function dispatchPaypalEvent(env, event, mode) {
  const type = event && event.event_type;
  const resource = event && event.resource;
  if (type === "BILLING.SUBSCRIPTION.ACTIVATED") {
    const intent = await loadIntent(env, resource && resource.custom_id);
    await issueFromPaypal(env, resource, intent, mode);
    return;
  }
  if (type === "PAYMENT.SALE.COMPLETED") {
    await applyPaypalSale(env, resource);
    return;
  }
  if (type === "BILLING.SUBSCRIPTION.PAYMENT.FAILED") {
    await applyPaypalStatus(env, resource, "past_due");
    return;
  }
  if (type === "BILLING.SUBSCRIPTION.CANCELLED" || type === "BILLING.SUBSCRIPTION.EXPIRED") {
    await applyPaypalStatus(env, resource, type === "BILLING.SUBSCRIPTION.EXPIRED" ? "expired" : "canceled");
    return;
  }
  if (type === "BILLING.SUBSCRIPTION.SUSPENDED") {
    await applyPaypalStatus(env, resource, "suspended");
    return;
  }
  if (type === "PAYMENT.SALE.REFUNDED") {
    const subId = paypalSubscriptionId(resource && resource.billing_agreement_id);
    await endVerification(env, subId, "refunded", "PAYMENT.SALE.REFUNDED", resource && resource.id);
    return;
  }
  // A one-time seal upgrade is an order whose custom_id is the certificate id.
  // Any other order is accepted and does not change a certificate.
  if (type === "CHECKOUT.ORDER.APPROVED") {
    await capturePaypalUpgrade(env, resource, mode);
    return;
  }
  if (type === "PAYMENT.CAPTURE.COMPLETED") {
    await applyPaypalUpgradeCapture(env, resource);
  }
}

async function withEventClaim(env, provider, id, eventType, fn) {
  let claim = "skip";
  try {
    claim = await claimEvent(env, provider, id, eventType);
  } catch (err) {
    console.log(JSON.stringify({ event: provider + "_webhook_error", id, message: String((err && err.message) || err) }));
    return new Response("retry", { status: 500 });
  }
  if (claim === "duplicate") return new Response("ok", { status: 200 });
  try {
    await fn();
  } catch (err) {
    console.log(JSON.stringify({ event: provider + "_webhook_error", id, message: String((err && err.message) || err) }));
    if (claim === "new") await releaseEvent(env, provider, id);
    return new Response("retry", { status: 500 });
  }
  return new Response("ok", { status: 200 });
}

function paypalUpgradeAmount(amount) {
  if (!amount || typeof amount !== "object") return false;
  const currency = currencyCode(amount.currency_code || amount.currency);
  const raw = amount.value != null ? amount.value : amount.total;
  const cents = Math.round(Number(raw) * 100);
  return currency === PRICE_CURRENCY_LOWER && cents === UPGRADE_CENTS;
}

function paypalOrderCustomId(order) {
  const units = order && Array.isArray(order.purchase_units) ? order.purchase_units : [];
  const custom = units[0] && units[0].custom_id;
  return /^AH-[0-9a-f]{16}$/.test(custom || "") ? custom : "";
}

function upgradeFromPaypalOrder(order) {
  const units = order && Array.isArray(order.purchase_units) ? order.purchase_units : [];
  const unit = units[0];
  const certificateId = paypalOrderCustomId(order);
  if (!certificateId || !unit) return null;
  const captures = unit.payments && Array.isArray(unit.payments.captures) ? unit.payments.captures : [];
  const capture = captures.find((item) => item && item.status === "COMPLETED");
  if (!capture || !paypalUpgradeAmount(capture.amount || unit.amount)) return null;
  const captureId = typeof capture.id === "string" && /^[A-Z0-9]+$/.test(capture.id) ? capture.id : "";
  if (!captureId) return null;
  return { certificateId, paymentId: "paypal:" + captureId };
}

function upgradePaymentKey(value) {
  const id = String(value || "");
  return /^[a-z]+:[A-Za-z0-9_]{4,80}$/.test(id) ? id : "";
}

function stripeUpgradePaymentId(session) {
  const paymentIntent = stripeId(session && session.payment_intent, "pi_");
  if (paymentIntent) return "stripe:" + paymentIntent;
  const sessionId = session && session.id;
  if (/^cs_[A-Za-z0-9_]+$/.test(sessionId || "")) return "stripe:" + sessionId;
  return "";
}

// Keyed by payment id. A second delivery sets the same spec_version and does not
// touch paid_until. The insert makes the second delivery a no-op even when the
// provider uses a new event id for the same payment.
async function applySpecUpgrade(env, payment) {
  if (!env || !env.CERTIFICATES || !payment) return { ok: false };
  const paymentId = upgradePaymentKey(payment.paymentId);
  const certificateId = /^AH-[0-9a-f]{16}$/.test(payment.certificateId || "") ? payment.certificateId : "";
  if (!paymentId || !certificateId) return { ok: false };
  const db = env.CERTIFICATES;
  const row = await db.prepare(
    "SELECT id, paid_until, spec_version, status FROM certificates WHERE id = ?"
  ).bind(certificateId).first();
  if (!row || row.id !== certificateId) return { ok: false };
  let duplicate = false;
  const prior = await db.prepare(
    "SELECT payment_id FROM upgrade_payments WHERE payment_id = ?"
  ).bind(paymentId).first();
  if (prior && prior.payment_id) {
    duplicate = true;
  } else {
    try {
      await db.prepare(
        "INSERT INTO upgrade_payments (payment_id, provider, certificate_id, spec_version, received) VALUES (?, ?, ?, ?, ?)"
      ).bind(paymentId, String(payment.provider || ""), certificateId, SPEC_VERSION, new Date().toISOString()).run();
    } catch (err) {
      if (dbErrorKind(err) !== "unique") throw err;
      duplicate = true;
    }
  }
  // A repeated payment id does not write again once the paid version is current.
  // paid_until is not in this statement.
  if (versionLess(paidSpecVersion(row), SPEC_VERSION)) {
    await db.prepare(
      "UPDATE certificates SET spec_version = ? WHERE id = ?"
    ).bind(SPEC_VERSION, certificateId).run();
  }
  return { ok: true, duplicate, certificateId };
}

async function upgradeFromStripeSession(env, session) {
  if (!session || !session.metadata || session.metadata.kind !== "upgrade") return null;
  if (session.mode !== "payment" || !sessionPayable(session)) return null;
  const certificateId = session.metadata.certificate_id;
  if (!/^AH-[0-9a-f]{16}$/.test(certificateId || "")) return null;
  const paymentId = stripeUpgradePaymentId(session);
  if (!paymentId) return null;
  return applySpecUpgrade(env, { paymentId, provider: "stripe", certificateId });
}

async function applyPaypalUpgradeCapture(env, resource) {
  const certificateId = resource && resource.custom_id;
  if (!/^AH-[0-9a-f]{16}$/.test(certificateId || "")) return null;
  if (resource.status && resource.status !== "COMPLETED") return null;
  if (!paypalUpgradeAmount(resource.amount)) return null;
  const captureId = typeof resource.id === "string" && /^[A-Z0-9]+$/.test(resource.id) ? resource.id : "";
  if (!captureId) return null;
  return applySpecUpgrade(env, { paymentId: "paypal:" + captureId, provider: "paypal", certificateId });
}

async function capturePaypalUpgrade(env, order, mode) {
  const certificateId = paypalOrderCustomId(order);
  const orderId = typeof (order && order.id) === "string" && /^[A-Z0-9]{8,32}$/.test(order.id) ? order.id : "";
  if (!certificateId || !orderId) return null;
  const unit = order.purchase_units[0];
  if (!paypalUpgradeAmount(unit && unit.amount)) return null;
  const cfg = paypalSettings(env, mode || paypalModeFlag(env));
  if (!cfg) return null;
  const token = await paypalToken(cfg);
  if (!token) return null;
  let completed = order.status === "COMPLETED" ? order : null;
  if (!completed) {
    const captured = await paypalJson(cfg, "/v2/checkout/orders/" + encodeURIComponent(orderId) + "/capture", {}, token);
    completed = captured && captured.status === "COMPLETED" ? captured : null;
    if (!completed) {
      completed = await paypalJson(cfg, "/v2/checkout/orders/" + encodeURIComponent(orderId), null, token);
    }
  }
  const upgrade = upgradeFromPaypalOrder(completed);
  if (!upgrade || upgrade.certificateId !== certificateId) return null;
  return applySpecUpgrade(env, { ...upgrade, provider: "paypal" });
}

function paypalOrderApproveUrl(links, cfg) {
  if (!Array.isArray(links) || !cfg) return null;
  const link = links.find((item) => item && (item.rel === "payer-action" || item.rel === "approve") && typeof item.href === "string");
  if (!link) return null;
  let url;
  try {
    url = new URL(link.href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== cfg.webHost) return null;
  return url.toString();
}

function paypalReady(env) {
  return paypalSettings(env, paypalModeFlag(env)) !== null;
}

const UPGRADE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept",
  "x-content-type-options": "nosniff",
};

function upgradeJson(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: UPGRADE_HEADERS });
}

function upgradeWantsJson(request) {
  const type = String(request.headers.get("content-type") || "").toLowerCase();
  const accept = String(request.headers.get("accept") || "").toLowerCase();
  return type.includes("application/json") || accept.includes("application/json");
}

async function readUpgradeRequest(request) {
  const json = upgradeWantsJson(request);
  const type = String(request.headers.get("content-type") || "").toLowerCase();
  if (type.includes("application/json")) {
    let body;
    try {
      body = await request.json();
    } catch {
      return { json: true, error: "invalid_json" };
    }
    return { json: true, certificate_id: body && body.certificate_id, provider: body && body.provider };
  }
  if (type && !type.includes("application/x-www-form-urlencoded") && !type.includes("multipart/form-data")) {
    return { json, error: "form" };
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return { json: false, error: "form" };
  }
  return { json: false, certificate_id: form.get("certificate_id"), provider: form.get("provider") };
}

function buyerEmail(value) {
  const email = String(value || "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200 ? email : "";
}

async function handleVerification(request, env, url) {
  const path = url.pathname;
  const lang = pageLang(url);
  const sv = lang === "sv";
  const paypalOn = (await paypalConfig(env)) !== null;
  const noted = priceWithVatNote(pricePhrase(env, lang), lang);
  const registration = await handlePaidRegistration(request, env, url, {
    lang,
    readCertificate,
    price: noted,
    page: (title, description, main, canonical) => page(
      title,
      description,
      main,
      canonical,
      sv ? "Verifieringsmärke" : "Verification mark",
      "",
      { lang, price: noted, paypalOn }
    ),
  });
  if (registration) return registration;
  if (path === "/verification/guide" || path === "/verification/guide/") {
    return partnerGuide(env, url);
  }
  if (path === "/verification" || path === "/verification/") {
    return verificationPage(env, url, "", "", request);
  }
  if (path === "/verify" || path === "/verify/") {
    return page(
      "Check a certificate",
      "A certificate is valid only when this site lists its id.",
      `<h1>Check a certificate</h1>
      <p class="lede">A certificate is valid only when this site lists its id.</p>
      <form class="buy" method="get" action="/verify/lookup">
        <label>Certificate id <input name="id" required pattern="AH-[0-9a-f]{16}" placeholder="AH-"></label>
        <button type="submit">Check</button>
      </form>`,
      "/verify/"
    );
  }
  if (path === "/verify/lookup") {
    const id = url.searchParams.get("id") || "";
    return Response.redirect(AUTHORITY + "/verify/" + encodeURIComponent(id), 302);
  }
  if (path === "/api/admin/paypal/ensure-plan" && request.method === "POST") {
    if (!adminAuthorised(request, env)) return adminJson({ error: "unauthorised" }, 401);
    const mode = url.searchParams.get("env") === "sandbox" ? "sandbox" : (url.searchParams.get("env") === "live" ? "live" : "");
    if (!mode) return adminJson({ error: "env_must_be_sandbox_or_live" }, 400);
    let result;
    try {
      result = await ensurePaypalPlan(env, mode);
    } catch (err) {
      console.log(JSON.stringify({ event: "paypal_plan_error", mode, message: String((err && err.message) || err) }));
      return adminJson({ error: "plan_not_stored" }, 500);
    }
    if (!result || result.error) {
      const status = result && result.error === "not_configured" ? 404 : 502;
      return adminJson({ error: result && result.error ? result.error : "paypal_failed" }, status);
    }
    return adminJson(
      { env: mode, plan_id: result.plan_id, created: result.created, stored: result.stored ? "d1" : false },
      result.stored ? 200 : 500
    );
  }
  if ((path === "/api/verification/checkout" || path === "/api/verification/paypal/checkout") && request.method === "POST") {
    const paypal = path.endsWith("/paypal/checkout");
    const parsed = await readCheckoutForm(request);
    if (parsed.error) return parsed.error;
    const form = parsed.form;
    const name = shopName(form.get("shop_name"));
    const site = shopUrl(form.get("shop_url"));
    const email = buyerEmail(form.get("email"));
    const missingShop = sv ? "Ange ett butiksnamn och en https-adress till butiken." : "Enter a shop name and an https shop URL.";
    const already = sv ? "Den här domänen har redan ett aktivt märke." : "This domain already has an active mark.";
    if (!name || !site) return verificationPage(env, url, missingShop);
    if (paypal && !(await paypalConfig(env))) {
      return verificationPage(env, url, sv ? "PayPal är inte tillgängligt." : "PayPal is not available.");
    }
    const active = await findActiveMark(env, site);
    if (active && active.id) return verificationPage(env, url, already, active.id);
    if (paypal) {
      const cfg = await paypalConfig(env);
      const intent = { id: newIntentId(), shop_name: name, shop_url: site, email, created: new Date().toISOString() };
      try {
        await saveIntent(env, intent);
      } catch (err) {
        console.log(JSON.stringify({ event: "paypal_intent_error", message: String((err && err.message) || err) }));
        return verificationPage(env, url, sv ? "PayPal kunde inte starta. Inget drogs." : "PayPal could not start. Nothing was charged.");
      }
      const token = await paypalToken(cfg);
      const subscriptionBody = {
        plan_id: cfg.planId,
        custom_id: intent.id,
        application_context: {
          brand_name: "SACP Verification Mark",
          locale: sv ? "sv-SE" : "en-US",
          shipping_preference: "NO_SHIPPING",
          user_action: "SUBSCRIBE_NOW",
          return_url: AUTHORITY + "/verify/paypal/return" + (cfg.mode === "sandbox" ? "?env=sandbox" : ""),
          cancel_url: (sv ? "https://agenthandelstandard.se" : AUTHORITY) + "/verification/",
        },
      };
      if (email) subscriptionBody.subscriber = { email_address: email };
      const created = token && await paypalJson(cfg, "/v1/billing/subscriptions", subscriptionBody, token);
      const approve = created && paypalApproveUrl(created.links, cfg);
      if (!approve) {
        return verificationPage(env, url, sv ? "PayPal kunde inte starta. Inget drogs." : "PayPal could not start. Nothing was charged.");
      }
      return Response.redirect(approve, 303);
    }
    const fields = new URLSearchParams();
    fields.set("mode", "subscription");
    fields.set("line_items[0][quantity]", "1");
    fields.set("line_items[0][price_data][currency]", PRICE_CURRENCY_LOWER);
    fields.set("line_items[0][price_data][unit_amount]", String(PRICE_CENTS));
    fields.set("line_items[0][price_data][recurring][interval]", PRICE_PERIOD);
    fields.set("line_items[0][price_data][product_data][name]", "SACP Verification Mark");
    fields.set("line_items[0][price_data][product_data][description]", "Certificate issued only by standardagentcommerceprotocol.org");
    fields.set("line_items[0][price_data][tax_behavior]", "exclusive");
    fields.set("allow_promotion_codes", "true");
    // A 100% promotion makes the first invoice 0. Collect a card only when money is due.
    fields.set("payment_method_collection", "if_required");
    if (vatEnabled(env)) {
      fields.set("automatic_tax[enabled]", "true");
      fields.set("billing_address_collection", "required");
      fields.set("tax_id_collection[enabled]", "true");
    } else {
      fields.set("automatic_tax[enabled]", "false");
    }
    fields.set("metadata[shop_name]", name);
    fields.set("metadata[shop_url]", site);
    fields.set("metadata[kind]", "verification");
    fields.set("subscription_data[metadata][shop_name]", name);
    fields.set("subscription_data[metadata][shop_url]", site);
    fields.set("subscription_data[metadata][kind]", "verification");
    fields.set("cancel_url", AUTHORITY + "/verification/");
    if (email) {
      fields.set("customer_email", email);
      fields.set("metadata[email]", email);
    }
    const body = fields.toString() + "&success_url=" + encodeURI(AUTHORITY + "/verify/complete?session_id={CHECKOUT_SESSION_ID}");
    const session = await stripeRequest(env, "checkout/sessions", body);
    if (!session || !session.url) {
      return verificationPage(env, url, sv ? "Betalningen kunde inte starta. Inget drogs." : "Payment could not start. Nothing was charged.");
    }
    return Response.redirect(session.url, 303);
  }
  if (path === "/verify/paypal/return") {
    const mode = url.searchParams.get("env") === "sandbox" ? "sandbox" : paypalModeFlag(env);
    const cfg = await withPaypalPlan(env, paypalSettings(env, mode));
    const subId = paypalSubscriptionId(url.searchParams.get("subscription_id"));
    if (!cfg || !cfg.planId) return verificationPage(env, url, sv ? "PayPal är inte tillgängligt." : "PayPal is not available.");
    if (!subId) return verificationPage(env, url, sv ? "Den här returen saknade en PayPal-prenumeration." : "This return did not include a PayPal subscription.");
    const token = await paypalToken(cfg);
    const subscription = token && await paypalJson(cfg, "/v1/billing/subscriptions/" + encodeURIComponent(subId), null, token);
    const intent = await loadIntent(env, subscription && subscription.custom_id);
    let id = null;
    try {
      id = await issueFromPaypal(env, subscription, intent, mode);
    } catch (err) {
      console.log(JSON.stringify({ event: "paypal_return_error", message: String((err && err.message) || err) }));
      return verificationPage(env, url, sv ? "PayPal-betalningen är inte klar. Inget utfärdades." : "PayPal payment is not complete. Nothing was issued.");
    }
    if (!id) return verificationPage(env, url, sv ? "PayPal-betalningen är inte klar. Inget utfärdades." : "PayPal payment is not complete. Nothing was issued.");
    const paypalStatus = await statusUrlForCertificate(env, id);
    return Response.redirect(paypalStatus || (AUTHORITY + "/verify/" + id), 303);
  }
  if (path === "/verify/complete") {
    const sessionId = url.searchParams.get("session_id") || "";
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      return verificationPage(env, url, sv ? "Den här returen saknade en betalning." : "This return did not include a payment.");
    }
    const session = await stripeRequest(env, "checkout/sessions/" + sessionId, null, "GET");
    let id = null;
    try {
      id = await issueFromSession(env, session);
    } catch (err) {
      console.log(JSON.stringify({ event: "stripe_return_error", message: String((err && err.message) || err) }));
      return verificationPage(env, url, sv ? "Betalningen är inte klar. Inget utfärdades." : "Payment is not complete. Nothing was issued.");
    }
    if (!id) return verificationPage(env, url, sv ? "Betalningen är inte klar. Inget utfärdades." : "Payment is not complete. Nothing was issued.");
    const stripeStatus = await statusUrlForCertificate(env, id);
    return Response.redirect(stripeStatus || (AUTHORITY + "/verify/" + id), 303);
  }
  if (path === "/api/stripe/webhook" && request.method === "POST") {
    const payload = await request.text();
    const ok = await stripeSignatureValid(
      env.STRIPE_WEBHOOK_SECRET,
      request.headers.get("stripe-signature"),
      payload
    );
    if (!ok) return new Response("invalid signature", { status: 400 });
    let event;
    try {
      event = JSON.parse(payload);
    } catch {
      return new Response("invalid payload", { status: 400 });
    }
    const eventId = storedEventId(event.id);
    return withEventClaim(env, "stripe", eventId, event.type, () => dispatchStripeEvent(env, event));
  }
  if (path === "/api/paypal/webhook" && request.method === "POST") {
    // The sandbox webhook is registered with ?env=sandbox. Live has no query and
    // stays closed until PAYPAL_MODE is live. CHECKOUT.ORDER.APPROVED and
    // PAYMENT.CAPTURE.COMPLETED upgrade a certificate only when custom_id is that
    // certificate and the amount is the one-time upgrade price. Any other order
    // is accepted and does not change a certificate.
    const mode = url.searchParams.get("env") === "sandbox" ? "sandbox" : "live";
    if (mode === "live" && paypalModeFlag(env) !== "live") {
      return new Response("PayPal is not available.", { status: 404 });
    }
    const cfg = paypalSettings(env, mode);
    if (!cfg) return new Response("PayPal is not available.", { status: 404 });
    const payload = await request.text();
    let event;
    try {
      event = JSON.parse(payload);
    } catch {
      return new Response("invalid payload", { status: 400 });
    }
    const transmissionId = request.headers.get("paypal-transmission-id") || "";
    const transmissionTime = request.headers.get("paypal-transmission-time") || "";
    const transmissionSig = request.headers.get("paypal-transmission-sig") || "";
    const certUrl = request.headers.get("paypal-cert-url") || "";
    const authAlgo = request.headers.get("paypal-auth-algo") || "";
    if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl || !authAlgo) {
      return new Response("invalid signature", { status: 400 });
    }
    const token = await paypalToken(cfg);
    const verified = token && await paypalJson(cfg, "/v1/notifications/verify-webhook-signature", {
      auth_algo: authAlgo,
      cert_url: certUrl,
      transmission_id: transmissionId,
      transmission_sig: transmissionSig,
      transmission_time: transmissionTime,
      webhook_id: cfg.webhookId,
      webhook_event: event,
    }, token);
    if (!verified || verified.verification_status !== "SUCCESS") {
      return new Response("invalid signature", { status: 400 });
    }
    const eventId = storedEventId(event.id);
    return withEventClaim(env, "paypal", eventId, event.event_type, () => dispatchPaypalEvent(env, event, mode));
  }

  if (path === "/api/upgrade/checkout" && (request.method === "POST" || request.method === "OPTIONS")) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: UPGRADE_HEADERS });
    const input = await readUpgradeRequest(request);
    const provider = String(input.provider || "").trim().toLowerCase();
    const certificateId = String(input.certificate_id || "");
    const fail = (status, error) => {
      if (input.json) return upgradeJson({ error }, status);
      const text = {
        invalid_json: sv ? "JSON-kroppen kunde inte läsas." : "The JSON body could not be read.",
        form: sv ? "Skicka certifikat-id och betalsätt." : "Send the certificate id and the provider.",
        not_found: sv ? "Det certifikatet är inte giltigt." : "That certificate is not valid.",
        already_current: sv ? "Det här certifikatet är redan på det aktuella utkastet." : "This certificate is already on the current draft.",
        paypal_unavailable: sv ? "PayPal är inte tillgängligt." : "PayPal is not available.",
        provider: sv ? "Välj PayPal eller kort." : "Choose PayPal or card.",
        start: sv ? "Betalningen kunde inte starta. Inget drogs." : "Payment could not start. Nothing was charged.",
      };
      return verificationPage(env, url, text[error] || text.start);
    };
    if (input.error) return fail(400, input.error);
    if (!/^AH-[0-9a-f]{16}$/.test(certificateId)) return fail(404, "not_found");
    if (provider !== "paypal" && provider !== "stripe") return fail(400, "provider");
    const record = await readCertificate(env, certificateId);
    if (!record) return fail(404, "not_found");
    if (!upgradeAvailable(record)) return fail(409, "already_current");
    if (provider === "paypal") {
      const cfg = paypalSettings(env, paypalModeFlag(env));
      if (!cfg) return fail(404, "paypal_unavailable");
      const token = await paypalToken(cfg);
      if (!token) {
        const error = { type: "paypal_auth_failed", message: "PayPal did not return an access token" };
        logProviderError("paypal_upgrade_start_error", error);
        return fail(502, publicErrorCode(error, "start"));
      }
      const created = await paypalJson(cfg, "/v2/checkout/orders", {
        intent: "CAPTURE",
        purchase_units: [{
          custom_id: record.id,
          description: "SACP Verification Mark upgrade to " + SPEC_VERSION,
          amount: { currency_code: PRICE_CURRENCY, value: UPGRADE_VALUE },
        }],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: "SACP Verification Mark",
              locale: sv ? "sv-SE" : "en-US",
              shipping_preference: "NO_SHIPPING",
              user_action: "PAY_NOW",
              return_url: AUTHORITY + "/verify/upgrade/paypal/return" + (cfg.mode === "sandbox" ? "?env=sandbox" : ""),
              cancel_url: AUTHORITY + "/verify/" + record.id,
            },
          },
        },
      }, token);
      const approve = created && paypalOrderApproveUrl(created.links, cfg);
      if (!approve) {
        const error = paypalUpgradeError(created);
        logProviderError("paypal_upgrade_start_error", error);
        return fail(502, publicErrorCode(error, "start"));
      }
      if (input.json) return upgradeJson({ url: approve, provider: "paypal", certificate_id: record.id });
      return Response.redirect(approve, 303);
    }
    const fields = new URLSearchParams();
    fields.set("mode", "payment");
    fields.set("line_items[0][quantity]", "1");
    fields.set("line_items[0][price_data][currency]", PRICE_CURRENCY_LOWER);
    fields.set("line_items[0][price_data][unit_amount]", String(UPGRADE_CENTS));
    fields.set("line_items[0][price_data][product_data][name]", "SACP Verification Mark upgrade to " + SPEC_VERSION);
    fields.set("line_items[0][price_data][product_data][description]", "One-time upgrade of the paid seal. The renewal date stays the same. Open draft, not an ISO certification.");
    fields.set("allow_promotion_codes", "true");
    // payment_method_collection is subscription mode only. A 100% promotion in
    // payment mode still ends as payment_status no_payment_required.
    if (vatEnabled(env)) {
      fields.set("automatic_tax[enabled]", "true");
      fields.set("billing_address_collection", "required");
    } else {
      fields.set("automatic_tax[enabled]", "false");
    }
    fields.set("metadata[kind]", "upgrade");
    fields.set("metadata[certificate_id]", record.id);
    fields.set("metadata[spec_version]", SPEC_VERSION);
    fields.set("client_reference_id", record.id);
    fields.set("cancel_url", AUTHORITY + "/verify/" + record.id);
    const stripeBody = fields.toString() + "&success_url=" + encodeURI(AUTHORITY + "/verify/upgrade/complete?session_id={CHECKOUT_SESSION_ID}");
    const session = await stripeRequest(env, "checkout/sessions", stripeBody);
    if (!session || !session.url) return fail(502, publicErrorCode(session && session.error, "start"));
    if (input.json) return upgradeJson({ url: session.url, provider: "stripe", certificate_id: record.id });
    return Response.redirect(session.url, 303);
  }
  if (path === "/verify/upgrade/paypal/return") {
    const mode = url.searchParams.get("env") === "sandbox" ? "sandbox" : paypalModeFlag(env);
    const cfg = paypalSettings(env, mode);
    const orderId = /^[A-Z0-9]{8,32}$/.test(url.searchParams.get("token") || "") ? url.searchParams.get("token") : "";
    if (!cfg || !orderId) return verificationPage(env, url, sv ? "PayPal är inte tillgängligt." : "PayPal is not available.");
    const token = await paypalToken(cfg);
    let order = token && await paypalJson(cfg, "/v2/checkout/orders/" + encodeURIComponent(orderId) + "/capture", {}, token);
    if (!order || order.status !== "COMPLETED") {
      order = token && await paypalJson(cfg, "/v2/checkout/orders/" + encodeURIComponent(orderId), null, token);
    }
    const upgrade = upgradeFromPaypalOrder(order);
    let result = null;
    try {
      result = upgrade && await applySpecUpgrade(env, { ...upgrade, provider: "paypal" });
    } catch (err) {
      console.log(JSON.stringify({ event: "paypal_upgrade_error", message: String((err && err.message) || err) }));
      return verificationPage(env, url, sv ? "PayPal-betalningen är inte klar. Inget uppgraderades." : "PayPal payment is not complete. Nothing was upgraded.");
    }
    if (!result || !result.ok) return verificationPage(env, url, sv ? "PayPal-betalningen är inte klar. Inget uppgraderades." : "PayPal payment is not complete. Nothing was upgraded.");
    return Response.redirect(AUTHORITY + "/verify/" + result.certificateId, 303);
  }
  if (path === "/verify/upgrade/complete") {
    const sessionId = url.searchParams.get("session_id") || "";
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      return verificationPage(env, url, sv ? "Den här returen saknade en betalning." : "This return did not include a payment.");
    }
    const session = await stripeRequest(env, "checkout/sessions/" + sessionId, null, "GET");
    let result = null;
    try {
      result = await upgradeFromStripeSession(env, session);
    } catch (err) {
      console.log(JSON.stringify({ event: "stripe_upgrade_error", message: String((err && err.message) || err) }));
      return verificationPage(env, url, sv ? "Betalningen är inte klar. Inget uppgraderades." : "Payment is not complete. Nothing was upgraded.");
    }
    if (!result || !result.ok) return verificationPage(env, url, sv ? "Betalningen är inte klar. Inget uppgraderades." : "Payment is not complete. Nothing was upgraded.");
    return Response.redirect(AUTHORITY + "/verify/" + result.certificateId, 303);
  }

  const verifyMatch = path.match(/^\/(?:api\/)?verify\/(AH-[0-9a-f]{16})$/);
  if (verifyMatch) {
    const record = await readCertificate(env, verifyMatch[1]);
    if (!record) {
      const missing = { mark: "agenthandel-verification", valid: false, authority: AUTHORITY };
      return new Response(JSON.stringify(missing), { status: 404, headers: JSON_HEADERS });
    }
    const priced = await withStoredPrice(env, record);
    const body = publicRecord(priced);
    if (path.startsWith("/api/") || request.headers.get("accept") === "application/json") {
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { ...JSON_HEADERS, "cache-control": "no-store" },
      });
    }
    const regPath = await registrationPathForCertificate(env, priced.id);
    const regNote = regPath
      ? `<p><a href="${regPath}">${sv ? "Registreringsstatus" : "Registration status"}</a></p>`
      : "";
    const version = paidSpecVersion(priced);
    const alt = markAlt(version);
    const until = isSubscriptionRecord(priced) && priced.paid_until
      ? `<li>${sv ? "Giltigt till" : "Valid until"}: ${esc(priced.paid_until)}</li>`
      : "";
    const embed = `<a href="${AUTHORITY}/verify/${priced.id}"><img src="${AUTHORITY}/mark/${priced.id}.svg" width="240" height="320" alt="${alt}"></a>`;
    const upgrade = upgradeBlock(priced, sv, paypalReady(env));
    const versionLine = sv
      ? `<li>Betald version: ${esc(version)}</li>`
      : `<li>Paid version: ${esc(version)}</li>`;
    const main = sv
      ? `<p class="kicker">Giltigt</p>
      <h1>${esc(priced.shop_name)}</h1>
      <p class="lede">Det här certifikatet är giltigt. Det gäller bara på den här webbplatsen.</p>
      ${paidSealHtml(version, 240)}
      <p><img src="/mark/${esc(priced.id)}.svg" width="240" height="320" alt="${esc(alt)}"></p>
      ${upgrade}
      ${regNote}
      <ul class="clean">
        <li>Id: <code>${esc(priced.id)}</code></li>
        <li>Butik: <a href="${esc(priced.shop_url)}">${esc(priced.shop_url)}</a></li>
        <li>Utfärdat: ${esc(priced.issued)}</li>
        ${versionLine}
        <li>${esc(priceSentence(priced, "sv"))}</li>
        ${until}
        <li>Auktoritet: ${AUTHORITY}</li>
      </ul>
      <h2>Bädda in</h2>
      <p>Använd den här länken. En sparad kopia av bilden är inte ett certifikat.</p>
      <pre><code>${esc(embed)}</code></pre>`
      : `<p class="kicker">Valid</p>
      <h1>${esc(priced.shop_name)}</h1>
      <p class="lede">This certificate is valid. It is valid only on this site.</p>
      ${paidSealHtml(version, 240)}
      <p><img src="/mark/${esc(priced.id)}.svg" width="240" height="320" alt="${esc(alt)}"></p>
      ${upgrade}
      ${regNote}
      <ul class="clean">
        <li>Id: <code>${esc(priced.id)}</code></li>
        <li>Shop: <a href="${esc(priced.shop_url)}">${esc(priced.shop_url)}</a></li>
        <li>Issued: ${esc(priced.issued)}</li>
        ${versionLine}
        <li>${esc(priceSentence(priced))}</li>
        ${until}
        <li>Authority: ${AUTHORITY}</li>
      </ul>
      <h2>Embed</h2>
      <p>Use this link. A saved copy of the image is not a certificate.</p>
      <pre><code>${esc(embed)}</code></pre>`;
    return page(
      (sv ? "Certifikat " : "Certificate ") + priced.id,
      sv
        ? priced.shop_name + " har ett SACP-verifieringsmärke. Det gäller bara på den här webbplatsen."
        : priced.shop_name + " holds an SACP Verification Mark. It is valid only on this site.",
      main,
      "/verify/" + priced.id,
      sv ? "Verifieringsmärke" : "Verification mark",
      "",
      { lang }
    );
  }

  const markMatch = path.match(/^\/mark\/(AH-[0-9a-f]{16})\.svg$/);
  if (markMatch) {
    const record = await readCertificate(env, markMatch[1]);
    if (!record) {
      return new Response(await markSvg(env, null), {
        status: 404,
        headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
      });
    }
    return new Response(await markSvg(env, record), {
      status: 200,
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }
  return null;
}

// Newest objects in R2 bucket 2026-12-02-agenthandel-plugins.
// Bump a version here. The object key and the download filename both follow it.
const PLUGIN_ZIP_VERSION = {
  wordpress: "1.5.0",
  default: "1.5.0",
};

function pluginZip(id, name) {
  const version = PLUGIN_ZIP_VERSION[id] || PLUGIN_ZIP_VERSION.default;
  return {
    name,
    version,
    key: id + "/" + version + ".zip",
    download: "agenthandel-" + id + "-" + version + ".zip",
  };
}

const PLUGIN_FILES = {
  wordpress: pluginZip("wordpress", "AgentHandel WordPress plugin"),
  shopify: pluginZip("shopify", "AgentHandel Shopify plugin"),
  wix: pluginZip("wix", "AgentHandel Wix plugin"),
  squarespace: pluginZip("squarespace", "AgentHandel Squarespace plugin"),
  prestashop: pluginZip("prestashop", "AgentHandel PrestaShop plugin"),
  bitrix: pluginZip("bitrix", "AgentHandel 1C-Bitrix plugin"),
  magento: pluginZip("magento", "AgentHandel Magento plugin"),
  opencart: pluginZip("opencart", "AgentHandel OpenCart plugin"),
  tiendanube: pluginZip("tiendanube", "AgentHandel Tiendanube plugin"),
  bigcommerce: pluginZip("bigcommerce", "AgentHandel BigCommerce plugin"),
};

function pluginProduct(value) {
  return PLUGIN_FILES[String(value || "")] || null;
}

async function issuePluginOrder(env, session) {
  if (!session || session.payment_status !== "paid" || !env.CERTIFICATES) return null;
  if (!/^cs_[A-Za-z0-9_]+$/.test(session.id || "")) return null;
  const product = pluginProduct(session.metadata && session.metadata.product);
  if (!product || !session.metadata || session.metadata.kind !== "plugin") return null;
  const db = env.CERTIFICATES;
  const existing = await db.prepare(
    "SELECT id FROM plugin_orders WHERE stripe_session_id = ?"
  ).bind(session.id).first();
  if (existing && existing.id) return existing.id;
  const id = "PL-" + newCertificateId().slice(3);
  const issued = new Date().toISOString().slice(0, 10);
  try {
    await db.prepare(
      "INSERT INTO plugin_orders (id, stripe_session_id, product, issued, status) VALUES (?, ?, ?, ?, 'valid')"
    ).bind(id, session.id, session.metadata.product, issued).run();
  } catch {
    const again = await db.prepare(
      "SELECT id FROM plugin_orders WHERE stripe_session_id = ?"
    ).bind(session.id).first();
    return again && again.id ? again.id : null;
  }
  return id;
}

async function readPluginOrder(env, id) {
  if (!env.CERTIFICATES || !/^PL-[0-9a-f]{16}$/.test(id)) return null;
  const row = await env.CERTIFICATES.prepare(
    "SELECT id, product, issued, status FROM plugin_orders WHERE id = ?"
  ).bind(id).first();
  if (!row || row.status !== "valid" || row.id !== id) return null;
  const product = pluginProduct(row.product);
  if (!product) return null;
  return { ...row, file: product };
}

function pluginMessage(title, text) {
  return page(
    title,
    text,
    `<h1>${esc(title)}</h1><p class="lede">${esc(text)}</p><p><a href="/plugins/">Back to plugins</a></p>`,
    "/plugins/",
    "Plugins"
  );
}

const PLUGIN_WHITELIST_KEY = "plugin_domain_whitelist";
const BUILTIN_PLUGIN_WHITELIST = ["shop.linespotting.com"];
const LICENSE_PURCHASE_URL = "https://standardagentcommerceprotocol.org/verification/";
const LICENSE_PRICE = PRICE_EN_COPY;

const PLUGIN_LICENSE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "Content-Type",
  "cache-control": "public, max-age=300",
  "x-content-type-options": "nosniff",
};

function pluginLicenseJson(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: PLUGIN_LICENSE_HEADERS });
}

function pluginKv(env) {
  const kv = env && env.PLUGIN_WHITELIST;
  if (kv && typeof kv.get === "function" && typeof kv.put === "function") return kv;
  return null;
}

function parsePluginDomainList(raw) {
  if (raw == null || raw === "") return [];
  let values = raw;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) return [];
    if (text.startsWith("[")) {
      try {
        values = JSON.parse(text);
      } catch {
        values = text.split(",");
      }
    } else {
      values = text.split(",");
    }
  }
  if (!Array.isArray(values)) return [];
  const out = [];
  for (const item of values) {
    const host = normalizePluginDomain(item);
    if (!host || out.some((existing) => existing === host)) continue;
    out.push(host);
  }
  out.sort();
  return out;
}

function envPluginWhitelist(env) {
  return parsePluginDomainList(String((env && env.PLUGIN_DOMAIN_WHITELIST) || ""));
}

function domainOnPluginList(domain, list) {
  return list.some((item) => pluginHostsMatch(domain, item));
}

function isoValidUntil(paidUntil) {
  if (paidUntil == null || paidUntil === "") return null;
  const value = String(paidUntil);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value + "T23:59:59.000Z";
  return value;
}

async function findLicensedCertificate(env, domain) {
  if (!env || !env.CERTIFICATES || !domain) return null;
  const today = todayUtc();
  let result;
  try {
    result = await env.CERTIFICATES.prepare(
      "SELECT id, shop_url, domain, paid_until, status FROM certificates WHERE status = 'valid'"
    ).all();
  } catch {
    return null;
  }
  const rows = result && Array.isArray(result.results) ? result.results : [];
  let best = null;
  for (const row of rows) {
    if (!certificateIsCurrent(row, today)) continue;
    const certHost = normalizePluginDomain(row.domain) || shopDomain(row.shop_url);
    const shopHost = shopDomain(row.shop_url);
    if (!pluginHostsMatch(domain, certHost) && !pluginHostsMatch(domain, shopHost)) continue;
    if (!best) {
      best = row;
      continue;
    }
    const bestUntil = best.paid_until == null || best.paid_until === "" ? "9999-12-31" : String(best.paid_until);
    const rowUntil = row.paid_until == null || row.paid_until === "" ? "9999-12-31" : String(row.paid_until);
    if (rowUntil > bestUntil) best = row;
  }
  return best;
}

async function readStoredPluginWhitelist(env) {
  const kv = pluginKv(env);
  if (kv) {
    try {
      return parsePluginDomainList(await kv.get(PLUGIN_WHITELIST_KEY));
    } catch {
      return [];
    }
  }
  if (!env || !env.CERTIFICATES) return [];
  try {
    const row = await env.CERTIFICATES.prepare(
      "SELECT value FROM plugin_settings WHERE key = ?"
    ).bind(PLUGIN_WHITELIST_KEY).first();
    return parsePluginDomainList(row && row.value);
  } catch {
    return [];
  }
}

async function writeStoredPluginWhitelist(env, domains) {
  const value = JSON.stringify(domains);
  const kv = pluginKv(env);
  if (kv) {
    await kv.put(PLUGIN_WHITELIST_KEY, value);
    return true;
  }
  if (!env || !env.CERTIFICATES) return false;
  await env.CERTIFICATES.prepare(
    "INSERT INTO plugin_settings (key, value, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated = excluded.updated"
  ).bind(PLUGIN_WHITELIST_KEY, value, new Date().toISOString()).run();
  return true;
}

function pluginWhitelistSnapshot(env, stored) {
  const builtin = parsePluginDomainList(BUILTIN_PLUGIN_WHITELIST);
  const fromEnv = envPluginWhitelist(env);
  return {
    builtin,
    env: fromEnv,
    stored,
    domains: parsePluginDomainList(builtin.concat(fromEnv, stored)),
  };
}

async function handlePluginLicense(request, env, url) {
  if (url.pathname !== "/api/plugins/license") return null;
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: PLUGIN_LICENSE_HEADERS });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return pluginLicenseJson({ error: "method_not_allowed" }, 405);
  }
  const raw = url.searchParams.get("domain");
  const domain = normalizePluginDomain(raw);
  if (!domain) {
    const response = pluginLicenseJson({ error: raw ? "invalid_domain" : "missing_domain" }, 400);
    if (request.method === "HEAD") return new Response(null, { status: 400, headers: PLUGIN_LICENSE_HEADERS });
    return response;
  }
  const certificate = await findLicensedCertificate(env, domain);
  let body;
  if (certificate) {
    body = {
      allowed: true,
      domain,
      reason: "verified",
      certificate_id: certificate.id,
      valid_until: isoValidUntil(certificate.paid_until),
    };
  } else {
    const stored = await readStoredPluginWhitelist(env);
    const allowed =
      domainOnPluginList(domain, BUILTIN_PLUGIN_WHITELIST) ||
      domainOnPluginList(domain, envPluginWhitelist(env)) ||
      domainOnPluginList(domain, stored);
    body = allowed
      ? { allowed: true, domain, reason: "whitelisted" }
      : {
          allowed: false,
          domain,
          reason: "unlicensed",
          purchase_url: LICENSE_PURCHASE_URL,
          price: LICENSE_PRICE,
        };
  }
  if (request.method === "HEAD") return new Response(null, { status: 200, headers: PLUGIN_LICENSE_HEADERS });
  return pluginLicenseJson(body);
}

async function handlePluginWhitelistAdmin(request, env, url) {
  if (url.pathname !== "/api/admin/plugins/whitelist") return null;
  if (!adminAuthorised(request, env)) return adminJson({ error: "unauthorised" }, 401);
  if (request.method === "GET" || request.method === "HEAD") {
    const stored = await readStoredPluginWhitelist(env);
    if (request.method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    return adminJson(pluginWhitelistSnapshot(env, stored));
  }
  if (request.method !== "POST") return adminJson({ error: "method_not_allowed" }, 405);
  let payload;
  try {
    payload = await request.json();
  } catch {
    return adminJson({ error: "invalid_json" }, 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return adminJson({ error: "invalid_json" }, 400);
  }
  const add = payload.add == null ? [] : payload.add;
  const remove = payload.remove == null ? [] : payload.remove;
  if (!Array.isArray(add) || !Array.isArray(remove)) return adminJson({ error: "invalid_json" }, 400);
  const addNorm = [];
  for (const item of add) {
    const host = normalizePluginDomain(item);
    if (!host) return adminJson({ error: "invalid_domain" }, 400);
    addNorm.push(host);
  }
  const removeNorm = [];
  for (const item of remove) {
    const host = normalizePluginDomain(item);
    if (!host) return adminJson({ error: "invalid_domain" }, 400);
    removeNorm.push(host);
  }
  let stored = await readStoredPluginWhitelist(env);
  stored = stored.filter((host) => !removeNorm.some((item) => pluginHostsMatch(host, item)));
  for (const host of addNorm) {
    if (!stored.some((item) => pluginHostsMatch(item, host))) stored.push(host);
  }
  stored = parsePluginDomainList(stored);
  try {
    const written = await writeStoredPluginWhitelist(env, stored);
    if (!written) return adminJson({ error: "storage_unavailable" }, 500);
  } catch {
    return adminJson({ error: "storage_unavailable" }, 500);
  }
  return adminJson(pluginWhitelistSnapshot(env, stored));
}

async function handlePlugins(request, env, url) {
  const path = url.pathname;
  if (path === "/api/plugins/checkout" && request.method === "POST") {
    const parsed = await readCheckoutForm(request);
    if (parsed.error) return parsed.error;
    const form = parsed.form;
    const product = pluginProduct(form.get("product"));
    const email = String(form.get("email") || "").trim();
    if (!product) return pluginMessage("Plugin", "Choose one of the ten shop plugins on this site.");
    const fields = new URLSearchParams();
    fields.set("mode", "payment");
    fields.set("line_items[0][quantity]", "1");
    fields.set("line_items[0][price_data][currency]", PRICE_CURRENCY_LOWER);
    fields.set("line_items[0][price_data][unit_amount]", String(PRICE_CENTS));
    fields.set("line_items[0][price_data][product_data][name]", product.name);
    fields.set("line_items[0][price_data][product_data][description]", "Closed plugin sold only by agenthandelstandard.se");
    fields.set("metadata[kind]", "plugin");
    fields.set("metadata[product]", form.get("product"));
    fields.set("cancel_url", AUTHORITY + "/plugins/");
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.set("customer_email", email);
    const body = fields.toString() + "&success_url=" + encodeURI(AUTHORITY + "/plugins/complete?session_id={CHECKOUT_SESSION_ID}");
    const session = await stripeRequest(env, "checkout/sessions", body);
    if (!session || !session.url) return pluginMessage("Plugin", "Payment could not start. Nothing was charged.");
    return Response.redirect(session.url, 303);
  }
  if (path === "/plugins/complete") {
    const sessionId = url.searchParams.get("session_id") || "";
    if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      return pluginMessage("Plugin", "This return did not include a payment.");
    }
    const session = await stripeRequest(env, "checkout/sessions/" + sessionId, null, "GET");
    const id = await issuePluginOrder(env, session);
    if (!id) return pluginMessage("Plugin", "Payment is not complete. Nothing was issued.");
    return Response.redirect(AUTHORITY + "/plugins/order/" + id, 303);
  }
  const orderMatch = path.match(/^\/plugins\/order\/(PL-[0-9a-f]{16})$/);
  if (orderMatch) {
    const order = await readPluginOrder(env, orderMatch[1]);
    if (!order) return pluginMessage("Plugin order", "This order is not listed.");
    const fileUrl = "/download/" + order.id + "/" + order.file.download;
    return page(
      order.file.name,
      order.file.name + " costs " + PRICE_EN_COPY + " and is sold only on this site.",
      `<p class="kicker">Paid</p>
      <h1>${esc(order.file.name)}</h1>
      <p class="lede">This order is valid. The download is issued only on this site.</p>
      <ul class="clean">
        <li>Order: <code>${esc(order.id)}</code></li>
        <li>Issued: ${esc(order.issued)}</li>
        <li>Price paid: ${esc(PRICE_EN_COPY)}</li>
      </ul>
      <p><a href="${esc(fileUrl)}">Download ${esc(order.file.download)}</a></p>
      <p>The file is closed software. The open standard stays free to read. Keep this link. It is the download.</p>`,
      "/plugins/order/" + order.id,
      "Plugins"
    );
  }
  const downloadMatch = path.match(/^\/download\/(PL-[0-9a-f]{16})\/([A-Za-z0-9._-]+)$/);
  if (downloadMatch) {
    const order = await readPluginOrder(env, downloadMatch[1]);
    if (!order || downloadMatch[2] !== order.file.download || !env.PLUGINS) {
      return new Response("Not found", { status: 404, headers: { "x-content-type-options": "nosniff", "x-robots-tag": "noindex" } });
    }
    const object = await env.PLUGINS.get(order.file.key);
    if (!object) {
      return new Response("Not found", { status: 404, headers: { "x-content-type-options": "nosniff", "x-robots-tag": "noindex" } });
    }
    return new Response(object.body, {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": 'attachment; filename="' + order.file.download + '"',
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex",
      },
    });
  }
  return null;
}

// ---------------------------------------------------------------- shop.linespotting.com checkout
// Server-to-server helper for the SACP catalog on shop.linespotting.com (a QA test site for the
// verification service). The shop Worker has no Stripe key; it calls these routes with the shared
// secret SHOP_CHECKOUT_TOKEN. The buyer still pays on Stripe's own page; nothing here charges a card.
const SHOP_ORIGIN = "https://shop.linespotting.com";
const TEST_ITEM = {
  sku: "SACP-TEST-USD-1",
  lookup_key: "sacp_test_item_usd_1",
  name: "SACP verification test item (USD 1, no delivery)",
  description: "Test purchase for the SACP Verification Stamp payment check. Nothing is delivered.",
  unit_amount: 100,
  currency: "usd",
};

function shopJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

function shopAuthorised(request, env) {
  const token = env.SHOP_CHECKOUT_TOKEN || "";
  const header = request.headers.get("authorization") || "";
  return token.length >= 32 && timingSafeEqual(header, "Bearer " + token);
}

// Finds the USD 1 test price by its lookup key, creating the Stripe product and price once.
async function testItemPrice(env) {
  const found = await stripeRequest(env, "prices?active=true&limit=1&expand[]=data.product&lookup_keys[]=" + TEST_ITEM.lookup_key, null, "GET");
  if (found && Array.isArray(found.data) && found.data[0]) return found.data[0];
  if (found && found.error) return null;
  const product = await stripeRequest(env, "products", new URLSearchParams({
    name: TEST_ITEM.name,
    description: TEST_ITEM.description,
    "metadata[sku]": TEST_ITEM.sku,
    "metadata[purpose]": "sacp-verification-payment-check",
    "metadata[shop]": SHOP_ORIGIN,
  }).toString());
  if (!product || !product.id) return null;
  const price = await stripeRequest(env, "prices", new URLSearchParams({
    product: product.id,
    unit_amount: String(TEST_ITEM.unit_amount),
    currency: TEST_ITEM.currency,
    lookup_key: TEST_ITEM.lookup_key,
    "metadata[sku]": TEST_ITEM.sku,
  }).toString());
  if (!price || !price.id) return null;
  price.product = product;
  return price;
}

async function handleShop(request, env, url) {
  const path = url.pathname;
  if (path === "/api/shop/test-item" && (request.method === "GET" || request.method === "HEAD")) {
    const price = await testItemPrice(env);
    if (!price) return shopJson({ error: "unavailable" }, 503);
    const product = typeof price.product === "object" ? price.product : { id: price.product };
    return shopJson({
      sku: TEST_ITEM.sku,
      name: TEST_ITEM.name,
      shop: SHOP_ORIGIN + "/",
      price: { amount: (price.unit_amount / 100).toFixed(2), currency: String(price.currency).toUpperCase() },
      stripe_product_id: product.id,
      stripe_price_id: price.id,
      livemode: !!price.livemode,
    });
  }
  if (path === "/api/shop/checkout" && request.method === "POST") {
    if (!shopAuthorised(request, env)) return shopJson({ error: "unauthorised" }, 401);
    let body;
    try {
      body = await request.json();
    } catch {
      return shopJson({ error: "invalid_json" }, 400);
    }
    const sku = String(body.sku || "");
    const inShop = (u) => typeof u === "string" && u.startsWith(SHOP_ORIGIN + "/") && u.length < 500;
    if (!inShop(body.success_url) || !inShop(body.cancel_url)) return shopJson({ error: "bad_return_url" }, 400);
    const fields = new URLSearchParams();
    fields.set("mode", "payment");
    fields.set("line_items[0][quantity]", "1");
    fields.set("metadata[channel]", "shop-sacp");
    const meta = body.metadata && typeof body.metadata === "object" ? body.metadata : {};
    for (const key of ["sacp_checkout_id", "sacp_agent_reference", "sacp_terms_hash"]) {
      if (typeof meta[key] === "string") {
        fields.set("metadata[" + key + "]", meta[key].slice(0, 200));
        fields.set("payment_intent_data[metadata][" + key + "]", meta[key].slice(0, 200));
      }
    }
    let success = body.success_url;
    if (sku === TEST_ITEM.sku) {
      const price = await testItemPrice(env);
      if (!price) return shopJson({ error: "price_unavailable" }, 503);
      fields.set("line_items[0][price]", price.id);
      fields.set("metadata[kind]", "sacp_test");
      fields.set("metadata[sku]", TEST_ITEM.sku);
    } else {
      const slug = sku.replace(/^plugin-/, "");
      const product = pluginProduct(slug);
      if (!product || !sku.startsWith("plugin-")) return shopJson({ error: "unknown_sku" }, 400);
      fields.set("line_items[0][price_data][currency]", PRICE_CURRENCY_LOWER);
      fields.set("line_items[0][price_data][unit_amount]", String(PRICE_CENTS));
      fields.set("line_items[0][price_data][product_data][name]", product.name);
      fields.set("metadata[kind]", "plugin");
      fields.set("metadata[product]", slug);
      // Plugin downloads are issued on this site after payment.
      success = AUTHORITY + "/plugins/complete?session_id={CHECKOUT_SESSION_ID}";
    }
    const email = String(body.email || "").trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.set("customer_email", email);
    fields.set("cancel_url", body.cancel_url);
    fields.set("success_url", success);
    const session = await stripeRequest(env, "checkout/sessions", fields.toString());
    if (!session || !session.url) return shopJson({ error: "stripe_failed" }, 502);
    return shopJson({ url: session.url, session_id: session.id, amount_total: session.amount_total, currency: session.currency, livemode: !!session.livemode });
  }
  const sessionMatch = path.match(/^\/api\/shop\/session\/(cs_[A-Za-z0-9_]+)$/);
  if (sessionMatch && request.method === "GET") {
    if (!shopAuthorised(request, env)) return shopJson({ error: "unauthorised" }, 401);
    const session = await stripeRequest(env, "checkout/sessions/" + sessionMatch[1], null, "GET");
    if (!session || !session.id || !session.metadata || session.metadata.channel !== "shop-sacp") return shopJson({ error: "not_found" }, 404);
    return shopJson({
      session_id: session.id,
      paid: session.payment_status === "paid",
      amount_total: session.amount_total,
      currency: String(session.currency || "").toUpperCase(),
      sacp_checkout_id: session.metadata.sacp_checkout_id || null,
      livemode: !!session.livemode,
    });
  }
  return null;
}

const CONTENT_SIGNAL = "search=yes, ai-input=yes";
const INDEXNOW_KEY = "e276152fcf53398de9c23d19c2e17b43";
const INDEXNOW_PATH = "/" + INDEXNOW_KEY + ".txt";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "cache-control": "public, max-age=300, must-revalidate",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000; includeSubDomains; preload",
  "content-signal": CONTENT_SIGNAL,
};

function withContentSignal(response) {
  if (response.status >= 300 && response.status < 400) return response;
  const headers = new Headers(response.headers);
  if (!headers.has("Content-Signal")) headers.set("Content-Signal", CONTENT_SIGNAL);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function indexNowKeyResponse(request) {
  return new Response(request.method === "HEAD" ? null : INDEXNOW_KEY, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=300, must-revalidate",
      "x-content-type-options": "nosniff",
      "content-signal": CONTENT_SIGNAL,
    },
  });
}

// Alias domains: 301 to the same path and query on the canonical home.
// standardagentcommerceprotocol.org itself is not an alias; it serves the site.
const ALIAS_HOSTS = new Set([
  "agentictradestandard.org",
  "www.agentictradestandard.org",
  "agentictradestandard.com",
  "www.agentictradestandard.com",
  "agenttradestandard.org",
  "www.agenttradestandard.org",
  "www.standardagentcommerceprotocol.org",
  "standardagentcommerceprotocol.com",
  "www.standardagentcommerceprotocol.com",
  "sacp.linespotting.com",
]);
const CANONICAL_HOST = "standardagentcommerceprotocol.org";
const SWEDISH_HOST = "agenthandelstandard.se";

function isSwedishPath(pathname) {
  return pathname === "/sv" || pathname.startsWith("/sv/");
}

// Static Swedish pages under /sv/. Both the slashed and slashless forms map here.
const SWEDISH_PAGE = new Set([
  "/sv/",
  "/sv/api/",
  "/sv/architecture/",
  "/sv/authority/",
  "/sv/changelog/",
  "/sv/discovery/",
  "/sv/faq/",
  "/sv/intent-binding/",
  "/sv/nwip/",
  "/sv/om/",
  "/sv/phases/",
  "/sv/spec/",
  "/sv/tos/",
  "/sv/versioner/",
]);

// English slugs whose Swedish page is not /sv/<same slug>/.
// Checked before the "drop /sv" rule, because /about/ and /versions/ exist in English.
const SWEDISH_ALIAS = {
  "/sv/verification": "/verification/",
  "/sv/verification/": "/verification/",
  "/sv/about": "/sv/om/",
  "/sv/about/": "/sv/om/",
  "/sv/versions": "/sv/versioner/",
  "/sv/versions/": "/sv/versioner/",
};

// English pages the Swedish edition links to, with no /sv/ copy.
// /sv/<path> must land on the page that exists, not on a missing /sv/<path>.
const SHARED_PAGE = new Set([
  "/aeo/",
  "/article/",
  "/plugins/",
  "/related-standards/",
  "/related-standards/aeo/",
  "/related-standards/protocols/",
  "/related-standards/seo/",
  "/test-shops/",
  "/sacp-vs-acp/",
  "/swish-iban-agent-checkout/",
  "/governance/",
  "/implementations/",
  "/security/",
  "/conformance/",
  "/ai-agent-catalog-search/",
  "/signed-agent-request/",
  "/woocommerce-ai-agent-checkout/",
  "/reviews/",
  "/versions/1.0.0-draft/",
  "/versions/1.1.0-draft/",
  "/versions/1.2.0-draft/",
  "/versions/1.3.0-draft/",
  "/versions/1.4.0-draft/",
  "/versions/1.5.0-draft/",
]);

// Worker routes that are real pages and have no static /sv/ file.
const WORKER_PAGE = new Set(["/verification/", "/verification/guide/", "/verification/status/", "/verify/"]);

// Path on agenthandelstandard.se for a /sv request, or null when that
// request must not be redirected onto a missing /sv/ path.
function swedishEditionPath(pathname) {
  if (pathname === "/sv") return "/sv/";
  if (Object.prototype.hasOwnProperty.call(SWEDISH_ALIAS, pathname)) return SWEDISH_ALIAS[pathname];
  const statusId = pathname.match(/^\/sv\/verification\/status\/(RG-[0-9a-f]{16}|AH-[0-9a-f]{16})(\/?)$/);
  if (statusId) return "/verification/status/" + statusId[1] + statusId[2];
  const slashed = pathname.endsWith("/") ? pathname : pathname + "/";
  if (SWEDISH_PAGE.has(slashed)) return slashed;
  if (pathname.startsWith("/sv/")) {
    const stripped = slashed.slice(3);
    if (SHARED_PAGE.has(stripped) || WORKER_PAGE.has(stripped)) return stripped;
  }
  return null;
}

// Server-to-server calls are never 301'd, on the canonical host or on any alias:
// Stripe posts the webhook here, and the shop.linespotting.com Worker calls /api/shop/*
// on agentictradestandard.org with a bearer token (a redirect would drop the body and the token).
function isServerToServer(request, url) {
  if (request.method === "POST" && (url.pathname === "/api/stripe/webhook" || url.pathname === "/api/paypal/webhook" || url.pathname === "/api/admin/paypal/ensure-plan" || url.pathname === "/api/upgrade/checkout")) return true;
  if (request.method === "OPTIONS" && url.pathname === "/api/upgrade/checkout") return true;
  // Shop plugins call the license check from their own origin. Admin whitelist
  // writes must keep the Authorization header, so neither path is 301'd.
  if (url.pathname === "/api/plugins/license" || url.pathname === "/api/admin/plugins/whitelist") return true;
  if (url.pathname === "/api/reviews" || url.pathname.startsWith("/api/admin/reviews")) return true;
  return url.pathname.startsWith("/api/shop/");
}

function redirectTo(url, hostname) {
  url.hostname = hostname;
  url.protocol = "https:";
  return Response.redirect(url.toString(), 301);
}

export default {
  async fetch(request, env) {
    return withContentSignal(await handleSiteRequest(request, env));
  },
};

async function handleSiteRequest(request, env) {
    const url = new URL(request.url);
    const readOnly = request.method === "GET" || request.method === "HEAD";

    // IndexNow key verification must be HTTP 200 on every host this Worker
    // serves. Alias and www redirects would hide the key file from engines.
    if (readOnly && url.pathname === INDEXNOW_PATH) {
      return indexNowKeyResponse(request);
    }

    // Plain HTTP on the canonical host must 301 to HTTPS even when zone
    // Always Use HTTPS is off. One hop, same path and query.
    if (url.protocol === "http:" && url.hostname === CANONICAL_HOST) {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    if (!isServerToServer(request, url)) {
      if (ALIAS_HOSTS.has(url.hostname)) {
        return redirectTo(url, CANONICAL_HOST);
      }
      // /sv/* 301s to the Swedish host only when the target page exists.
      // /sv/verification goes to /verification/ (200). A missing /sv/ path is not forwarded.
      const swedishHost = url.hostname === SWEDISH_HOST || url.hostname === "www." + SWEDISH_HOST;
      if (readOnly && isSwedishPath(url.pathname) && (url.hostname === CANONICAL_HOST || swedishHost)) {
        const target = swedishEditionPath(url.pathname);
        if (target) {
          if (!(url.hostname === SWEDISH_HOST && url.pathname === target)) {
            url.pathname = target;
            return redirectTo(url, SWEDISH_HOST);
          }
        } else if (url.hostname === "www." + SWEDISH_HOST) {
          return redirectTo(url, CANONICAL_HOST);
        }
      }
      if (url.hostname === "www." + SWEDISH_HOST && readOnly) {
        const swedishVerification = url.pathname === "/verification" || url.pathname.startsWith("/verification/");
        return redirectTo(url, swedishVerification ? SWEDISH_HOST : CANONICAL_HOST);
      }
    }
    if (url.pathname === "/.well-known/sacp-test-agent-jwks.json") {
      return handleTestAgentJwks(request, env);
    }
    if (url.pathname === "/api/registry/agents") {
      return handleAgentRegistry(request, env);
    }
    const reviews = await handleReviews(request, env, url);
    if (reviews) return reviews;

    if (WELL_KNOWN.has(url.pathname)) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: JSON_HEADERS });
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { allow: "GET, HEAD, OPTIONS" },
        });
      }
      const body = request.method === "HEAD" ? null : JSON.stringify(SPEC_DISCOVERY);
      return new Response(body, { status: 200, headers: JSON_HEADERS });
    }

    const pluginLicense = await handlePluginLicense(request, env, url);
    if (pluginLicense) return pluginLicense;

    const pluginWhitelist = await handlePluginWhitelistAdmin(request, env, url);
    if (pluginWhitelist) return pluginWhitelist;

    const verification = await handleVerification(request, env, url);
    if (verification) return verification;

    const shop = await handleShop(request, env, url);
    if (shop) return shop;

    const pluginSale = await handlePlugins(request, env, url);
    if (pluginSale) return pluginSale;

    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    if (!headers.has("Link")) {
      headers.set("Link", '</llms.txt>; rel="describedby"');
    }
    if (!headers.has("Content-Signal")) {
      headers.set("Content-Signal", CONTENT_SIGNAL);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
}
