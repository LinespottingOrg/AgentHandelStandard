#!/usr/bin/env node
/** Automated QA for SACP 1.5.0-draft sandbox MVP. */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createState, handleRequest, hydrateState, serializeState } from "../sandbox/src/app.mjs";
import { hmacSign, signRequest } from "../sandbox/src/crypto.mjs";
import { mintSandboxLicense } from "../sandbox/src/license.mjs";
import { callTool, listTools } from "../packages/sacp-mcp-adapter/index.mjs";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import worker from "../worker.js";

const ADMIN = "qa-admin-key-not-a-production-secret";
const PORT = 8791;
const BASE = "http://127.0.0.1:" + PORT;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitUp() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(BASE + "/health");
      if (r.ok) return;
    } catch {}
    await sleep(100);
  }
  throw new Error("sandbox did not start");
}

const child = spawn(process.execPath, ["sandbox/src/server.mjs"], {
  env: { ...process.env, PORT: String(PORT), SACP_SANDBOX_ADMIN_KEY: ADMIN, SACP_SANDBOX_LICENSE_SECRET: "qa-license-secret" },
  stdio: ["ignore", "pipe", "pipe"],
});

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, pass: true });
    console.log("ok  ", name);
  } catch (err) {
    results.push({ name, pass: false, error: String(err.stack || err) });
    console.error("FAIL", name, err);
  }
}

function auth(extra = {}) {
  return { "X-SACP-Sandbox-Key": ADMIN, Authorization: "Bearer " + ADMIN, ...extra };
}

const LICENSE_SECRET = "qa-license-secret";
const CANON = "https://standardagentcommerceprotocol.org";
const SCHEMA = [
  "certificates.sql",
  "plugin-orders.sql",
  "plugin-domain-whitelist.sql",
  "2026-12-16-paypal-plans.sql",
  "2026-12-17-paid-registration-roundtrip.sql",
];

function schemaSql() {
  return SCHEMA.map((name) => readFileSync(new URL("../d1/" + name, import.meta.url), "utf8")).join("\n");
}

function openProofDb() {
  const dir = mkdtempSync(join(tmpdir(), "sacp-qa-"));
  const dbPath = join(dir, "proof.sqlite");
  const loaded = spawnSync("sqlite3", [dbPath], { input: schemaSql(), encoding: "utf8" });
  if (loaded.status !== 0) throw new Error((loaded.stderr || loaded.stdout || "schema load failed").trim());
  const sqlLiteral = (value) => {
    if (value === null || value === undefined) return "NULL";
    if (typeof value === "number") return String(value);
    return "'" + String(value).replaceAll("'", "''") + "'";
  };
  const bindSql = (sql, args) => {
    let index = 0;
    return sql.replace(/\?/g, () => sqlLiteral(args[index++]));
  };
  const query = (sql) => {
    const result = spawnSync("sqlite3", ["-json", dbPath, sql], { encoding: "utf8" });
    if (result.status !== 0) throw new Error((result.stderr || result.stdout || "sqlite3 failed").trim());
    const text = result.stdout.trim();
    return text ? JSON.parse(text) : [];
  };
  return {
    prepare(sql) {
      const bound = (...args) => ({
        async first() { return query(bindSql(sql, args))[0] || null; },
        async all() { return { results: query(bindSql(sql, args)) }; },
        async run() {
          query(bindSql(sql, args));
          return { success: true, meta: { changes: 1 } };
        },
      });
      const statement = bound();
      statement.bind = bound;
      return statement;
    },
    close() { rmSync(dir, { recursive: true, force: true }); },
  };
}

async function loadSqlite() {
  try {
    return await import("node:sqlite");
  } catch {
    return null;
  }
}

async function provePaidSandboxKey() {
  const sqliteMod = await loadSqlite();
  const sqlite = sqliteMod && sqliteMod.DatabaseSync
    ? (() => {
      const db = new sqliteMod.DatabaseSync(":memory:");
      db.exec(schemaSql());
      return {
        prepare(sql) {
          const bound = (...args) => ({
            async first() {
              const row = db.prepare(sql).get(...args);
              return row === undefined ? null : row;
            },
            async all() { return { results: db.prepare(sql).all(...args) }; },
            async run() {
              const info = db.prepare(sql).run(...args);
              return { success: true, meta: { changes: info.changes } };
            },
          });
          const statement = bound();
          statement.bind = bound;
          return statement;
        },
        close() { db.close(); },
      };
    })()
    : openProofDb();
  const shop = "https://sandbox-license.example.test";
  const env = {
    CERTIFICATES: sqlite,
    STRIPE_SECRET_KEY: "sk_test_qa",
    STRIPE_WEBHOOK_SECRET: "whsec_qa_placeholder",
    SACP_SANDBOX_LICENSE_SECRET: LICENSE_SECRET,
    ASSETS: { fetch: async () => new Response("page", { status: 200 }) },
  };
  const session = {
    id: "cs_test_sandboxlicense",
    object: "checkout.session",
    livemode: false,
    mode: "subscription",
    status: "complete",
    payment_status: "paid",
    amount_total: 1000,
    currency: "usd",
    customer_email: "buyer@example.test",
    subscription: "sub_test_sandboxlicense",
    metadata: { shop_name: "Sandbox License Shop", shop_url: shop, kind: "verification", email: "buyer@example.test" },
  };
  const previous = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    if (href.startsWith(BASE)) return previous(url, init);
    if (href === "https://api.stripe.com/v1/checkout/sessions" && ((init && init.method) || "GET") === "POST") {
      return Response.json({ id: session.id, url: "https://checkout.stripe.com/c/pay/" + session.id });
    }
    if (href.startsWith("https://api.stripe.com/v1/checkout/sessions/" + session.id)) return Response.json(session);
    if (href.includes("/subscriptions/sub_test_sandboxlicense")) {
      return Response.json({
        id: "sub_test_sandboxlicense",
        status: "active",
        customer: "cus_test_sandboxlicense",
        current_period_end: Math.floor(Date.parse("2099-06-01T00:00:00Z") / 1000),
        latest_invoice: { amount_paid: 1000, currency: "usd" },
      });
    }
    throw new Error("unexpected url " + href);
  };
  try {
    const started = await worker.fetch(new Request(CANON + "/api/verification/checkout", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ shop_name: "Sandbox License Shop", shop_url: shop, email: "buyer@example.test" }),
    }), env);
    assert.equal(started.status, 303);
    const complete = await worker.fetch(new Request(CANON + "/verify/complete?session_id=" + session.id), env);
    assert.equal(complete.status, 303);
    const location = new URL(complete.headers.get("location"));
    const status = await worker.fetch(new Request(location.href, { headers: { accept: "application/json" } }), env);
    assert.equal(status.status, 200);
    const body = await status.json();
    assert.match(body.sandbox_license, /^sacp_sbx\./);
    assert.equal(body.sandbox_url, "https://sandbox.standardagentcommerceprotocol.org");
    const html = await worker.fetch(new Request(location.href), env);
    const page = await html.text();
    assert.match(page, /sacp_sbx\./);
    assert.doesNotMatch(page, new RegExp(LICENSE_SECRET));
    const catalog = await fetch(BASE + "/sacp/v1/catalog/search", {
      method: "POST",
      headers: { Authorization: "Bearer " + body.sandbox_license, "content-type": "application/json" },
      body: JSON.stringify({ query: "x" }),
    });
    assert.equal(catalog.status, 200);
  } finally {
    globalThis.fetch = previous;
    sqlite.close();
  }
}

try {
  await waitUp();

  await check("public discovery and landing stay open", async () => {
    assert.equal((await fetch(BASE + "/")).status, 200);
    const html = await (await fetch(BASE + "/")).text();
    assert.match(html, /paid license/);
    assert.match(html, /not an ISO standard/i);
    const d = await (await fetch(BASE + "/.well-known/sacp.json")).json();
    assert.equal(d.environment, "sandbox");
    assert.equal(d.version, "1.5.0-draft");
    assert.ok(d.endpoints.catalog_product);
    const jwks = await (await fetch(BASE + "/.well-known/jwks.json")).json();
    assert.equal(jwks.keys[0].sacp_environment, "sandbox");
  });

  await check("402 without key", async () => {
    const r = await fetch(BASE + "/sacp/v1/catalog/search", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(r.status, 402);
    const body = await r.json();
    assert.equal(body.code, "sandbox_access_required");
    assert.equal(body.checkout_url, "https://standardagentcommerceprotocol.org/#verify");
    assert.match(r.headers.get("content-type"), /problem\+json/);
    assert.equal(r.headers.get("SACP-Version"), "1.5");
  });

  await check("402 with invalid key", async () => {
    const r = await fetch(BASE + "/conformance/run", { method: "POST", headers: { "X-SACP-Sandbox-Key": "nope", "content-type": "application/json" }, body: "{}" });
    assert.equal(r.status, 402);
    assert.equal(r.headers.get("SACP-Version"), "1.5");
  });

  await check("HMAC license token is accepted", async () => {
    const payload = Buffer.from(JSON.stringify({ plan: "sandbox", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
    const sig = await hmacSign("qa-license-secret", payload);
    const token = "sacp_sbx." + payload + "." + sig;
    const r = await fetch(BASE + "/sacp/v1/catalog/search", { method: "POST", headers: { Authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify({ query: "x" }) });
    assert.equal(r.status, 200);
  });

  const agentJwks = await (await fetch(BASE + "/sandbox/agent-jwks.json")).json();
  // private key is not published; QA signs by asking the in-process helper through a local state copy is not shared.
  // Use the server's conformance path after registering is unnecessary because the server holds the agent key.
  // For signed merchant calls from this process, fetch the public key and use a freshly generated key registered with the admin key.
  const { generateEd25519 } = await import("../sandbox/src/crypto.mjs");
  const agent = await generateEd25519();
  const reg = await fetch(BASE + "/sandbox/agents", { method: "POST", headers: auth({ "content-type": "application/json" }), body: JSON.stringify({ jwk: agent.publicJwk, kid: agent.kid }) });
  assert.equal(reg.status, 200);

  async function signed(path, body, extraHeaders = {}) {
    const raw = body ? JSON.stringify(body) : "";
    const url = BASE + path;
    const headers = await signRequest({
      method: body ? "POST" : "GET",
      url,
      body: raw,
      agentId: "agent:sacp-sandbox",
      idempotencyKey: extraHeaders.idem || (body ? '"idem-' + Math.random().toString(16).slice(2) + '"' : undefined),
      ifMatch: extraHeaders.ifMatch,
      privateJwk: agent.privateJwk,
    });
    return fetch(url, { method: body ? "POST" : "GET", headers: auth({ ...headers, ...extraHeaders.headers }), body: body ? raw : undefined });
  }

  await check("scenario happy path", async () => {
    const r = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-OK-100", qty: 1 }] }, { headers: { "X-SACP-Sandbox-Scenario": "ok" } });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.status, "confirmed");
  });

  await check("scenario price drift", async () => {
    const r = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-PRICE-DRIFT", qty: 1 }] });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).code, "terms_changed");
  });

  await check("scenario out of stock", async () => {
    const r = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-OOS", qty: 1 }] });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).code, "out_of_stock");
  });

  await check("scenario over limit", async () => {
    const r = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-OVER-LIMIT", qty: 1 }] });
    assert.equal(r.status, 428);
    assert.equal((await r.json()).code, "approval_required");
  });

  await check("scenario return once then 409", async () => {
    const prep = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-RET-ONCE", qty: 1 }] });
    const checkout = await prep.json();
    const first = await signed("/sacp/v1/returns", { checkout_id: checkout.checkout_id, items: [{ id: "SACP-SBX-RET-ONCE", qty: 1, reason: "size" }] });
    assert.equal(first.status, 200);
    const second = await signed("/sacp/v1/returns", { checkout_id: checkout.checkout_id, items: [{ id: "SACP-SBX-RET-ONCE", qty: 1, reason: "size" }] });
    assert.equal(second.status, 409);
    assert.equal((await second.json()).code, "return_quantity_exceeded");
    const got = await signed("/sacp/v1/returns/" + (await first.json()).return_id);
    assert.equal(got.status, 200);
  });

  await check("scenario restricted destination", async () => {
    const r = await fetch(BASE + "/sacp/v1/shipping/quote", {
      method: "POST",
      headers: auth({ "content-type": "application/json", "X-SACP-Sandbox-Scenario": "restricted" }),
      body: JSON.stringify({ items: [{ id: "SACP-SBX-RESTRICTED", qty: 1 }], destination: { country: "SE" } }),
    });
    assert.equal(r.status, 422);
    assert.equal((await r.json()).code, "destination_restricted");
  });

  await check("scenario bad signature", async () => {
    const r = await fetch(BASE + "/sacp/v1/checkout/prepare", {
      method: "POST",
      headers: auth({ "content-type": "application/json", "X-SACP-Sandbox-Scenario": "bad_sig", "Idempotency-Key": '"bad-sig-key-0001"' }),
      body: JSON.stringify({ items: [{ id: "SACP-SBX-BAD-SIG", qty: 1 }] }),
    });
    assert.equal(r.status, 401);
  });

  await check("scenario replay", async () => {
    const body = { items: [{ id: "SACP-SBX-REPLAY", qty: 1 }] };
    const raw = JSON.stringify(body);
    const url = BASE + "/sacp/v1/checkout/prepare";
    const headers = await signRequest({ method: "POST", url, body: raw, agentId: "agent:sacp-sandbox", idempotencyKey: '"replay-key-0000001"', privateJwk: agent.privateJwk });
    const first = await fetch(url, { method: "POST", headers: auth(headers), body: raw });
    assert.equal(first.status, 200);
    const second = await fetch(url, { method: "POST", headers: auth(headers), body: raw });
    assert.equal(second.status, 401);
    assert.equal((await second.json()).code, "replay_detected");
  });

  await check("scenario stale etag", async () => {
    const prep = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-STALE-ETAG", qty: 1 }] });
    const checkout = await prep.json();
    const r = await signed("/sacp/v1/checkout/" + checkout.checkout_id + "/confirm", { terms_hash: checkout.terms_hash }, { ifMatch: '"stale"', headers: { "X-SACP-Sandbox-Scenario": "stale_etag" } });
    assert.equal(r.status, 412);
  });

  await check("scenario rate limit", async () => {
    const r = await fetch(BASE + "/sacp/v1/catalog/search", { method: "POST", headers: auth({ "content-type": "application/json", "X-SACP-Sandbox-Scenario": "rate_limit" }), body: "{}" });
    assert.equal(r.status, 429);
    assert.equal(r.headers.get("Retry-After"), "2");
  });

  await check("scenario transient then idempotent retry", async () => {
    const body = { items: [{ id: "SACP-SBX-TRANSIENT", qty: 1 }] };
    const raw = JSON.stringify(body);
    const url = BASE + "/sacp/v1/checkout/prepare";
    const idem = '"transient-key-000001"';
    const h1 = await signRequest({ method: "POST", url, body: raw, agentId: "agent:sacp-sandbox", idempotencyKey: idem, privateJwk: agent.privateJwk });
    const first = await fetch(url, { method: "POST", headers: auth(h1), body: raw });
    assert.equal(first.status, 503);
    const h2 = await signRequest({ method: "POST", url, body: raw, agentId: "agent:sacp-sandbox", idempotencyKey: idem, privateJwk: agent.privateJwk });
    const second = await fetch(url, { method: "POST", headers: auth(h2), body: raw });
    assert.equal(second.status, 200);
  });

  await check("scenario dispute evidence", async () => {
    const prep = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-DISPUTE", qty: 1 }] });
    const checkout = await prep.json();
    assert.ok(checkout.dispute_id);
    const ev = await signed("/sacp/v1/payments/disputes/" + checkout.dispute_id + "/evidence");
    assert.equal(ev.status, 200);
    const bundle = await ev.json();
    assert.ok(bundle.terms_hash);
    assert.ok(bundle.mandate_id);
  });

  await check("scenario customs DDP", async () => {
    const r = await fetch(BASE + "/sacp/v1/shipping/quote", {
      method: "POST",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({ items: [{ id: "SACP-SBX-CUSTOMS-DDP", qty: 1 }], destination: { country: "US" } }),
    });
    const body = await r.json();
    assert.equal(body.options[0].incoterm, "DDP");
    assert.equal(body.options[0].duties_minor, 250);
  });

  await check("scenario fulfillment", async () => {
    const prep = await signed("/sacp/v1/checkout/prepare", { items: [{ id: "SACP-SBX-FULFILLMENT", qty: 1 }] });
    const checkout = await prep.json();
    const ful = await signed("/sacp/v1/orders/" + checkout.order.order_id + "/fulfillment");
    assert.equal(ful.status, 200);
    assert.equal((await ful.json()).status, "in_transit");
  });

  await check("webhook inspector verifies signature", async () => {
    const session = "sess1";
    const prep = await signed("/sacp/v1/checkout/prepare", {
      items: [{ id: "SACP-SBX-OK-100", qty: 1 }],
      webhook: { url: BASE + "/webhooks/receive/" + session, events: ["checkout.confirmed"] },
    });
    assert.equal(prep.status, 200);
    await sleep(200);
    const inbox = await (await fetch(BASE + "/webhooks/inbox/" + session, { headers: auth() })).json();
    assert.ok(inbox.events.length >= 1);
    assert.equal(inbox.events[0].verified, true);
  });

  await check("conformance runner 100 percent on mock merchant", async () => {
    const r = await fetch(BASE + "/conformance/run", { method: "POST", headers: auth({ "content-type": "application/json" }), body: JSON.stringify({ target: BASE }) });
    const report = await r.json();
    assert.equal(r.status, 200);
    assert.equal(report.pass, true, JSON.stringify(report));
    assert.ok(report.checks.every((c) => c.pass));
  });

  await check("self-conformance routes sandbox host in-process", async () => {
    const r = await fetch(BASE + "/conformance/run", {
      method: "POST",
      headers: auth({ "content-type": "application/json" }),
      body: JSON.stringify({ target: "https://sandbox.standardagentcommerceprotocol.org" }),
    });
    const report = await r.json();
    assert.equal(r.status, 200);
    assert.equal(report.target, "https://sandbox.standardagentcommerceprotocol.org");
    assert.equal(report.pass, true, JSON.stringify(report));
    assert.ok(report.checks.every((c) => c.pass));
  });

  await check("persisted state survives a simulated isolate hop", async () => {
    const first = createState();
    const env = { SACP_SANDBOX_ADMIN_KEY: ADMIN, SACP_SANDBOX_LICENSE_SECRET: "qa-license-secret" };
    const registered = await handleRequest(new Request("https://sandbox.example/sandbox/agents", {
      method: "POST",
      headers: { "content-type": "application/json", "X-SACP-Sandbox-Key": ADMIN },
      body: JSON.stringify({ jwk: agent.publicJwk, kid: agent.kid }),
    }), env, first);
    assert.equal(registered.status, 200);
    const restored = hydrateState(serializeState(first));
    const body = { items: [{ id: "SACP-SBX-RET-ONCE", qty: 1 }] };
    const raw = JSON.stringify(body);
    const prepUrl = "https://sandbox.example/sacp/v1/checkout/prepare";
    const prepHeaders = await signRequest({ method: "POST", url: prepUrl, body: raw, agentId: "agent:sacp-sandbox", idempotencyKey: '"persist-prep-0001"', privateJwk: agent.privateJwk });
    const prep = await handleRequest(new Request(prepUrl, { method: "POST", headers: { ...prepHeaders, "X-SACP-Sandbox-Key": ADMIN }, body: raw }), env, restored);
    assert.equal(prep.status, 200);
    const checkout = await prep.json();
    const hop = hydrateState(serializeState(restored));
    async function ret(state, n) {
      const payload = JSON.stringify({ checkout_id: checkout.checkout_id, items: [{ id: "SACP-SBX-RET-ONCE", qty: 1, reason: "size" }] });
      const url = "https://sandbox.example/sacp/v1/returns";
      const headers = await signRequest({ method: "POST", url, body: payload, agentId: "agent:sacp-sandbox", idempotencyKey: '"persist-ret-' + n + '"', privateJwk: agent.privateJwk });
      return handleRequest(new Request(url, { method: "POST", headers: { ...headers, "X-SACP-Sandbox-Key": ADMIN }, body: payload }), env, state);
    }
    const firstRet = await ret(hop, 1);
    assert.equal(firstRet.status, 200);
    const secondHop = hydrateState(serializeState(hop));
    const secondRet = await ret(secondHop, 2);
    assert.equal(secondRet.status, 409);
    assert.equal((await secondRet.json()).code, "return_quantity_exceeded");
  });

  await check("MCP adapter lists and searches", async () => {
    const tools = await listTools(BASE, auth());
    assert.ok(tools.some((t) => t.name === "sacp_search"));
    const result = await callTool(BASE, "sacp_search", { query: "sandbox" }, auth());
    assert.equal(result.status, 200);
    assert.ok(result.body.items.length > 0);
  });

  await check("in-process handler also enforces 402", async () => {
    const state = createState();
    const res = await handleRequest(new Request("https://sandbox.example/sacp/v1/catalog/search", { method: "POST", body: "{}" }), { SACP_SANDBOX_ADMIN_KEY: ADMIN }, state);
    assert.equal(res.status, 402);
    assert.equal(res.headers.get("SACP-Version"), "1.5");
  });

  await check("minted #verify sandbox token is accepted by sacp-sandbox", async () => {
    const token = await mintSandboxLicense("qa-license-secret", { plan: "verification", exp: Math.floor(Date.now() / 1000) + 3600 });
    assert.match(token, /^sacp_sbx\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const r = await fetch(BASE + "/sacp/v1/catalog/search", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ query: "x" }),
    });
    assert.equal(r.status, 200);
  });

  await check("#verify paid checkout mints a sandbox token the sandbox accepts", async () => {
    await provePaidSandboxKey();
  });
} finally {
  child.kill("SIGTERM");
}

const failed = results.filter((r) => !r.pass);
console.log("\n" + (results.length - failed.length) + " passed, " + failed.length + " failed");
if (failed.length) process.exit(1);
