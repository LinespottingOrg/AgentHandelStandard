/**
 * Host redirects for the canonical Standard Agent Commerce Protocol origin.
 * Run: node tools/test_redirects.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../worker.js";

const CANON = "standardagentcommerceprotocol.org";
const ALIASES = [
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
];

const env = {
  ASSETS: {
    fetch: async () => new Response("page", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
  },
};

function location(response) {
  return response.headers.get("location");
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

for (const host of ALIASES) {
  await check(`301 ${host} keeps path and query`, async () => {
    const response = await worker.fetch(new Request(`https://${host}/spec/?lang=en&x=1`), env);
    assert.equal(response.status, 301);
    assert.equal(location(response), `https://${CANON}/spec/?lang=en&x=1`);
  });
  await check(`301 HEAD ${host}`, async () => {
    const response = await worker.fetch(new Request(`https://${host}/api/`, { method: "HEAD" }), env);
    assert.equal(response.status, 301);
    assert.equal(location(response), `https://${CANON}/api/`);
  });
  await check(`POST /api/stripe/webhook stays on ${host}`, async () => {
    const response = await worker.fetch(new Request(`https://${host}/api/stripe/webhook`, { method: "POST", body: "{}" }), env);
    assert.notEqual(response.status, 301);
    assert.equal(location(response), null);
    assert.equal(response.status, 400);
  });
}

await check(`200 on ${CANON}`, async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/spec/?lang=en&x=1`), env);
  assert.equal(response.status, 200);
  assert.equal(location(response), null);
  assert.equal(await response.text(), "page");
});

await check(`HTTP ${CANON} 301s to HTTPS and keeps path and query`, async () => {
  const response = await worker.fetch(new Request(`http://${CANON}/spec/?lang=en&x=1`), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/spec/?lang=en&x=1`);
});

await check(`HTTP ${CANON} root 301s to HTTPS`, async () => {
  const response = await worker.fetch(new Request(`http://${CANON}/`), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/`);
});

await check(`HTTP HEAD ${CANON} 301s to HTTPS`, async () => {
  const response = await worker.fetch(new Request(`http://${CANON}/api/`, { method: "HEAD" }), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/api/`);
});

await check(`200 on ${CANON} root`, async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/`), env);
  assert.equal(response.status, 200);
});

await check("POST webhook stays on the canonical host", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/api/stripe/webhook`, { method: "POST", body: "{}" }), env);
  assert.equal(response.status, 400);
  assert.equal(location(response), null);
});

await check("alias /sv/ keeps the path on the canonical host", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/sv/api/?x=1"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/sv/api/?x=1`);
});

await check("canonical /sv/ 301s to the Swedish host", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/sv/api/?x=1`), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/sv/api/?x=1");
});

await check("www Swedish /sv/ stays on the Swedish host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/sv/tos/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/sv/tos/");
});

await check("www Swedish other paths go to the canonical host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/spec/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/spec/`);
});

await check("www Swedish /verification/ stays on the Swedish host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/verification/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/verification/");
});

await check("www Swedish partner guide stays on the Swedish host", async () => {
  const response = await worker.fetch(new Request("https://www.agenthandelstandard.se/verification/guide/"), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), "https://agenthandelstandard.se/verification/guide/");
});

await check("POST /api/upgrade/checkout is not redirected", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/api/upgrade/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }), env);
  assert.notEqual(response.status, 301);
  assert.equal(location(response), null);
});

await check("POST /api/paypal/webhook is not redirected", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/api/paypal/webhook", { method: "POST", body: "{}" }), env);
  assert.notEqual(response.status, 301);
  assert.equal(location(response), null);
  assert.equal(response.status, 404);
});

await check("POST /api/admin/paypal/ensure-plan is not redirected", async () => {
  const response = await worker.fetch(new Request("https://sacp.linespotting.com/api/admin/paypal/ensure-plan?env=sandbox", { method: "POST" }), env);
  assert.notEqual(response.status, 301);
  assert.equal(location(response), null);
  assert.equal(response.status, 401);
});

await check("plugin license and whitelist admin are not redirected", async () => {
  const license = await worker.fetch(new Request("https://sacp.linespotting.com/api/plugins/license?domain=shop.linespotting.com"), env);
  assert.notEqual(license.status, 301);
  assert.equal(location(license), null);
  assert.equal(license.status, 200);
  const admin = await worker.fetch(new Request("https://sacp.linespotting.com/api/admin/plugins/whitelist"), env);
  assert.notEqual(admin.status, 301);
  assert.equal(location(admin), null);
  assert.equal(admin.status, 401);
});

await check("POST to an alias page still 301s", async () => {
  const response = await worker.fetch(new Request("https://agentictradestandard.org/spec/", { method: "POST", body: "x" }), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `https://${CANON}/spec/`);
});

for (const host of ALIASES) {
  await check(`/api/shop/* is not redirected on ${host}`, async () => {
    for (const [method, path] of [["POST", "/api/shop/checkout"], ["GET", "/api/shop/test-item"], ["GET", "/api/shop/session/x"]]) {
      const response = await worker.fetch(new Request(`https://${host}${path}`, { method, body: method === "POST" ? "{}" : undefined }), env);
      assert.notEqual(response.status, 301, `${method} ${path}`);
      assert.equal(location(response), null);
    }
  });
}

const SITE = fileURLToPath(new URL("../zite_deployment/", import.meta.url));
const SV_HOST = "https://agenthandelstandard.se";

// Keep these in sync with SWEDISH_ALIAS and WORKER_PAGE in worker.js.
const SV_ALIAS = {
  "/sv/verification": "/verification/",
  "/sv/verification/": "/verification/",
  "/sv/about": "/sv/om/",
  "/sv/about/": "/sv/om/",
  "/sv/versions": "/sv/versioner/",
  "/sv/versions/": "/sv/versioner/",
};
const WORKER_PAGES = new Set(["/verification/", "/verification/guide/", "/verification/status/", "/verify/"]);

function walkHtml(dir, prefix) {
  const pages = new Set();
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) {
      for (const page of walkHtml(abs, prefix + name + "/")) pages.add(page);
    } else if (name === "index.html") {
      pages.add(prefix);
    } else if (name.endsWith(".html") && prefix === "/") {
      pages.add("/" + name);
    }
  }
  return pages;
}

function publishedPages() {
  const pages = walkHtml(SITE, "/");
  pages.delete("/404.html");
  pages.delete("/privacypolicy/");
  return pages;
}

function expectedSwedishPath(pathname, pages) {
  if (pathname === "/sv") return "/sv/";
  if (Object.prototype.hasOwnProperty.call(SV_ALIAS, pathname)) return SV_ALIAS[pathname];
  const statusId = pathname.match(/^\/sv\/verification\/status\/(RG-[0-9a-f]{16}|AH-[0-9a-f]{16})(\/?)$/);
  if (statusId) return "/verification/status/" + statusId[1] + statusId[2];
  const slashed = pathname.endsWith("/") ? pathname : pathname + "/";
  if (pages.has(slashed) && (slashed === "/sv/" || slashed.startsWith("/sv/"))) return slashed;
  if (pathname.startsWith("/sv/")) {
    const stripped = slashed.slice(3);
    if (pages.has(stripped) || WORKER_PAGES.has(stripped)) return stripped;
  }
  return null;
}

function pageFileExists(pathname) {
  if (WORKER_PAGES.has(pathname)) return true;
  if (/^\/verification\/status\/(RG-[0-9a-f]{16}|AH-[0-9a-f]{16})\/?$/.test(pathname)) return true;
  const rel = pathname.endsWith("/") ? pathname.slice(1) + "index.html" : pathname.slice(1);
  return existsSync(join(SITE, rel));
}

const pages = publishedPages();
const requests = new Set(["/sv", "/sv/"]);
for (const page of pages) {
  if (page === "/sv/" || page.startsWith("/sv/")) {
    requests.add(page);
    if (page !== "/") requests.add(page.replace(/\/$/, ""));
  } else if (page !== "/" && page.endsWith("/")) {
    const prefixed = "/sv" + page;
    requests.add(prefixed);
    requests.add(prefixed.replace(/\/$/, ""));
  }
}
for (const path of Object.keys(SV_ALIAS)) requests.add(path);
for (const path of ["/sv/verify", "/sv/verify/", "/sv/privacy", "/sv/privacy/", "/sv/privacypolicy", "/sv/privacypolicy/", "/sv/does-not-exist/", "/sv/verification/guide", "/sv/verification/guide/", "/sv/verification/status", "/sv/verification/status/", "/sv/verification/status/RG-0123456789abcdef", "/sv/verification/status/RG-0123456789abcdef/", "/sv/verification/status/AH-0123456789abcdef"]) {
  requests.add(path);
}

const verifiedTargets = new Map();

await check("every /sv/ redirect lands on a page that exists", async () => {
  for (const path of [...requests].sort()) {
    const target = expectedSwedishPath(path, pages);
    for (const host of [CANON, "www.agenthandelstandard.se", "agenthandelstandard.se"]) {
      const response = await worker.fetch(new Request(`https://${host}${path}?x=1`), env);
      const where = location(response);
      if (target) {
        const expected = `${SV_HOST}${target}?x=1`;
        const already = host === "agenthandelstandard.se" && path === target;
        if (already) {
          assert.equal(where, null, `${host}${path} should be served, not redirected`);
          assert.equal(response.status, 200, host + path);
        } else {
          assert.equal(response.status, 301, `${host}${path} -> ${where}`);
          assert.equal(where, expected, `${host}${path}`);
        }
        assert.equal(pageFileExists(target), true, "missing page " + target);
        assert.ok(!target.startsWith("/sv/") || pages.has(target), "missing Swedish page " + target);
        verifiedTargets.set(path, `${SV_HOST}${target}`);
      } else if (host === "www.agenthandelstandard.se") {
        assert.equal(response.status, 301, host + path);
        assert.equal(where, `https://${CANON}${path}?x=1`, `${host}${path} must not 301 to a missing Swedish path`);
        assert.ok(!String(where).includes(`${SV_HOST}/sv/`), host + path);
      } else {
        assert.equal(where, null, `${host}${path} must not redirect to a missing /sv path`);
        assert.notEqual(response.status, 301, host + path);
      }
    }
  }
});

await check("HEAD /sv/verification/ 301s to the Swedish verification page", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/sv/verification/`, { method: "HEAD" }), env);
  assert.equal(response.status, 301);
  assert.equal(location(response), `${SV_HOST}/verification/`);
});

await check("English /verification/ has homepage Open Graph and Twitter tags", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/verification/`), env);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /property="og:image" content="https:\/\/standardagentcommerceprotocol\.org\/og\.png\?v=1\.5\.0-white"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /name="twitter:image" content="https:\/\/standardagentcommerceprotocol\.org\/og\.png\?v=1\.5\.0-white"/);
  assert.match(html, /plus VAT/);
  assert.doesNotMatch(html, /no VAT/);
});

await check("Swedish /verification/ is the real Swedish page", async () => {
  const response = await worker.fetch(new Request(`${SV_HOST}/verification/`), env);
  assert.equal(response.status, 200);
  assert.equal(location(response), null);
  const html = await response.text();
  assert.match(html, /<html lang="sv">/);
  assert.match(html, /<h1>Verifieringsmärke<\/h1>/);
  assert.match(html, /rel="canonical" href="https:\/\/agenthandelstandard\.se\/verification\/"/);
  assert.doesNotMatch(html, /\/sv\/verification/);
});

await check("/sv/verification does not redirect to a /sv/verification 404", async () => {
  for (const path of ["/sv/verification", "/sv/verification/"]) {
    for (const host of [CANON, "www.agenthandelstandard.se", "agenthandelstandard.se"]) {
      const response = await worker.fetch(new Request(`https://${host}${path}`), env);
      const where = location(response);
      assert.equal(response.status, 301);
      assert.equal(where, `${SV_HOST}/verification/`);
      assert.ok(!where.includes("/sv/verification"));
    }
  }
});

await check("/sv/verification/guide and /sv/verification/status 301 to the real pages", async () => {
  const cases = [
    ["/sv/verification/guide", "/verification/guide/"],
    ["/sv/verification/guide/", "/verification/guide/"],
    ["/sv/verification/status", "/verification/status/"],
    ["/sv/verification/status/", "/verification/status/"],
    ["/sv/verification/status/RG-0123456789abcdef", "/verification/status/RG-0123456789abcdef"],
    ["/sv/verification/status/AH-0123456789abcdef/", "/verification/status/AH-0123456789abcdef/"],
  ];
  for (const [path, target] of cases) {
    for (const host of [CANON, "www.agenthandelstandard.se", "agenthandelstandard.se"]) {
      const response = await worker.fetch(new Request(`https://${host}${path}?x=1`), env);
      assert.equal(response.status, 301, host + path);
      assert.equal(location(response), `${SV_HOST}${target}?x=1`, host + path);
    }
  }
});

const INDEXNOW_PATH = "/e276152fcf53398de9c23d19c2e17b43.txt";
const INDEXNOW_KEY = "e276152fcf53398de9c23d19c2e17b43";
const CONTENT_SIGNAL = "search=yes, ai-input=yes";

await check("IndexNow key is HTTP 200 text/plain on canonical, Swedish, and alias hosts", async () => {
  for (const host of [CANON, "agenthandelstandard.se", "www.agenthandelstandard.se", ...ALIASES]) {
    const response = await worker.fetch(new Request(`https://${host}${INDEXNOW_PATH}`), env);
    assert.equal(response.status, 200, host);
    assert.equal(location(response), null, host);
    assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8", host);
    assert.equal(await response.text(), INDEXNOW_KEY, host);
    assert.equal(response.headers.get("content-signal"), CONTENT_SIGNAL, host);
  }
});

await check("HEAD IndexNow key is HTTP 200 with an empty body", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}${INDEXNOW_PATH}`, { method: "HEAD" }), env);
  assert.equal(response.status, 200);
  assert.equal(location(response), null);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(await response.text(), "");
});

await check("asset responses carry Content-Signal", async () => {
  const response = await worker.fetch(new Request(`https://${CANON}/robots.txt`), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-signal"), CONTENT_SIGNAL);
});

const listed = [...verifiedTargets.entries()].sort((a, b) => a[0].localeCompare(b[0]));
console.log("\nSwedish /sv redirect targets:");
for (const [from, to] of listed) console.log(`  ${from} -> ${to}`);

console.log(`\n${passed} redirect checks passed`);
