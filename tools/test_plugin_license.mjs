/**
 * Plugin domain license checks and the demo whitelist.
 * Run: node tools/test_plugin_license.mjs
 */
import assert from "node:assert/strict";
import worker from "../worker.js";

const CANON = "https://standardagentcommerceprotocol.org";
const ADMIN = "admin-token-placeholder";

function futureDate(days = 30) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function pastDate(days = 2) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

function cert(partial) {
  return {
    id: "AH-0123456789abcdef",
    stripe_session_id: "cs_stored",
    shop_name: "Example Shop",
    shop_url: "https://licensed.example",
    issued: "2026-12-01",
    status: "valid",
    domain: "licensed.example",
    paid_until: futureDate(),
    subscription_status: "active",
    ...partial,
  };
}

function memoryKv(initial) {
  const store = new Map();
  if (initial != null) store.set("plugin_domain_whitelist", initial);
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
  };
}

function memoryDb(seed, settings) {
  const rows = seed.map((row) => ({ ...row }));
  const pluginSettings = { ...(settings || {}) };
  return {
    rows,
    pluginSettings,
    prepare(sql) {
      const execute = (args) => ({
        async first() {
          if (sql.includes("FROM plugin_settings")) {
            const value = pluginSettings[args[0]];
            return value == null ? null : { key: args[0], value };
          }
          throw new Error("unexpected SQL first: " + sql);
        },
        async all() {
          if (sql.includes("FROM certificates") && sql.includes("status = 'valid'")) {
            return {
              results: rows.filter((row) => row.status === "valid").map((row) => ({ ...row })),
            };
          }
          throw new Error("unexpected SQL all: " + sql);
        },
        async run() {
          if (sql.includes("INSERT INTO plugin_settings")) {
            pluginSettings[args[0]] = args[1];
            return { success: true };
          }
          throw new Error("unexpected SQL run: " + sql);
        },
      });
      return {
        bind(...args) {
          return execute(args);
        },
        first() {
          return execute([]).first();
        },
        all() {
          return execute([]).all();
        },
        run() {
          return execute([]).run();
        },
      };
    },
  };
}

function envFor(db, extra) {
  return {
    CERTIFICATES: db,
    ADMIN_TOKEN: ADMIN,
    ASSETS: {
      fetch: async () => new Response("page", { status: 200 }),
    },
    ...extra,
  };
}

async function license(env, domain) {
  const query = domain == null ? "" : "?domain=" + encodeURIComponent(domain);
  return worker.fetch(new Request(CANON + "/api/plugins/license" + query), env);
}

async function admin(env, method, body, token = ADMIN) {
  const headers = {};
  if (token) headers.authorization = "Bearer " + token;
  if (body !== undefined) headers["content-type"] = "application/json";
  return worker.fetch(new Request(CANON + "/api/admin/plugins/whitelist", {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }), env);
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

await check("active verified domain is allowed", async () => {
  const paidUntil = futureDate();
  const env = envFor(memoryDb([cert({ paid_until: paidUntil })]));
  const response = await license(env, "licensed.example");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("cache-control"), "public, max-age=300");
  const body = await response.json();
  assert.deepEqual(body, {
    allowed: true,
    domain: "licensed.example",
    reason: "verified",
    certificate_id: "AH-0123456789abcdef",
    valid_until: paidUntil + "T23:59:59.000Z",
  });
});

await check("expired certificate is unlicensed", async () => {
  const env = envFor(memoryDb([cert({ paid_until: pastDate(), domain: "expired.example", shop_url: "https://expired.example" })]));
  const response = await license(env, "expired.example");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.allowed, false);
  assert.equal(body.reason, "unlicensed");
  assert.equal(body.domain, "expired.example");
  assert.equal(body.purchase_url, "https://standardagentcommerceprotocol.org/verification/");
  assert.equal(body.price, "10 USD per domain per year plus VAT");
});

await check("unpaid or revoked certificate is unlicensed", async () => {
  const env = envFor(memoryDb([
    cert({
      id: "AH-aaaaaaaaaaaaaaaa",
      status: "revoked",
      domain: "unpaid.example",
      shop_url: "https://unpaid.example",
      subscription_status: "unpaid",
    }),
  ]));
  const body = await (await license(env, "unpaid.example")).json();
  assert.equal(body.allowed, false);
  assert.equal(body.reason, "unlicensed");
});

await check("www. normalization matches a verified host", async () => {
  const env = envFor(memoryDb([cert({ domain: "licensed.example", shop_url: "https://licensed.example" })]));
  const withWww = await (await license(env, "https://WWW.licensed.example:443/cart?x=1")).json();
  assert.equal(withWww.allowed, true);
  assert.equal(withWww.reason, "verified");
  assert.equal(withWww.domain, "www.licensed.example");
  const storedWww = envFor(memoryDb([cert({
    domain: "www.licensed.example",
    shop_url: "https://www.licensed.example",
  })]));
  const bare = await (await license(storedWww, "licensed.example.")).json();
  assert.equal(bare.allowed, true);
  assert.equal(bare.reason, "verified");
  assert.equal(bare.domain, "licensed.example");
});

await check("built-in shop.linespotting.com is whitelisted", async () => {
  const env = envFor(memoryDb([]));
  const body = await (await license(env, "shop.linespotting.com")).json();
  assert.deepEqual(body, {
    allowed: true,
    domain: "shop.linespotting.com",
    reason: "whitelisted",
  });
  const www = await (await license(env, "www.shop.linespotting.com")).json();
  assert.equal(www.allowed, true);
  assert.equal(www.reason, "whitelisted");
  assert.equal(www.domain, "www.shop.linespotting.com");
});

await check("env whitelist allows a demo domain", async () => {
  const env = envFor(memoryDb([]), { PLUGIN_DOMAIN_WHITELIST: "Demo.Example.com, partner.example" });
  const body = await (await license(env, "https://demo.example.com/path")).json();
  assert.equal(body.allowed, true);
  assert.equal(body.reason, "whitelisted");
  assert.equal(body.domain, "demo.example.com");
  const other = await (await license(env, "partner.example")).json();
  assert.equal(other.reason, "whitelisted");
});

await check("dynamic D1 whitelist add and remove", async () => {
  const db = memoryDb([]);
  const env = envFor(db);
  const added = await admin(env, "POST", { add: ["https://Demo.Example.com/store"] });
  assert.equal(added.status, 200);
  const addedBody = await added.json();
  assert.deepEqual(addedBody.stored, ["demo.example.com"]);
  assert.ok(addedBody.builtin.includes("shop.linespotting.com"));
  const allowed = await (await license(env, "www.demo.example.com")).json();
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.reason, "whitelisted");
  const listed = await (await admin(env, "GET")).json();
  assert.deepEqual(listed.stored, ["demo.example.com"]);
  const removed = await admin(env, "POST", { remove: ["demo.example.com"] });
  assert.equal(removed.status, 200);
  assert.deepEqual((await removed.json()).stored, []);
  const denied = await (await license(env, "demo.example.com")).json();
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, "unlicensed");
});

await check("dynamic KV whitelist add and remove", async () => {
  const kv = memoryKv("[]");
  const env = envFor(memoryDb([]), { PLUGIN_WHITELIST: kv });
  const added = await admin(env, "POST", { add: ["kv-demo.example"] });
  assert.equal(added.status, 200);
  assert.deepEqual(JSON.parse(kv.store.get("plugin_domain_whitelist")), ["kv-demo.example"]);
  const allowed = await (await license(env, "kv-demo.example")).json();
  assert.equal(allowed.reason, "whitelisted");
  await admin(env, "POST", { remove: ["kv-demo.example"] });
  const denied = await (await license(env, "kv-demo.example")).json();
  assert.equal(denied.reason, "unlicensed");
});

await check("unlicensed domain returns purchase details", async () => {
  const env = envFor(memoryDb([]));
  const response = await license(env, "unknown-shop.example");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await response.json(), {
    allowed: false,
    domain: "unknown-shop.example",
    reason: "unlicensed",
    purchase_url: "https://standardagentcommerceprotocol.org/verification/",
    price: "10 USD per domain per year plus VAT",
  });
});

await check("missing or invalid domain is 400 JSON", async () => {
  const env = envFor(memoryDb([]));
  const missing = await license(env, null);
  assert.equal(missing.status, 400);
  assert.equal(missing.headers.get("access-control-allow-origin"), "*");
  assert.equal((await missing.json()).error, "missing_domain");
  for (const value of ["", "not a domain", "localhost", "https://", "-bad.example", "example"]) {
    const response = await license(env, value);
    assert.equal(response.status, 400, value);
    const body = await response.json();
    assert.ok(body.error === "invalid_domain" || body.error === "missing_domain", value);
  }
});

await check("admin whitelist rejects missing or wrong bearer token", async () => {
  const env = envFor(memoryDb([]));
  const missing = await admin(env, "GET", undefined, "");
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).error, "unauthorised");
  const wrong = await admin(env, "POST", { add: ["demo.example.com"] }, "wrong-token");
  assert.equal(wrong.status, 401);
  const noTokenEnv = envFor(memoryDb([]), { ADMIN_TOKEN: "" });
  const disabled = await admin(noTokenEnv, "GET");
  assert.equal(disabled.status, 401);
});

await check("license OPTIONS is CORS preflight", async () => {
  const env = envFor(memoryDb([]));
  const response = await worker.fetch(new Request(CANON + "/api/plugins/license", { method: "OPTIONS" }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("cache-control"), "public, max-age=300");
});

await check("legacy paid certificate with no paid_until stays verified", async () => {
  const env = envFor(memoryDb([cert({
    paid_until: null,
    subscription_status: null,
    domain: "legacy.example",
    shop_url: "https://legacy.example",
  })]));
  const body = await (await license(env, "legacy.example")).json();
  assert.equal(body.allowed, true);
  assert.equal(body.reason, "verified");
  assert.equal(body.valid_until, null);
});

await check("verification page names the shop domain from the mark link", async () => {
  const env = envFor(memoryDb([]));
  const cisco = await worker.fetch(new Request(CANON + "/verification/?domain=ciscomeraki.systems"), env);
  const ciscoHtml = await cisco.text();
  assert.equal(cisco.status, 200);
  assert.match(ciscoHtml, /id="domain-status"/);
  assert.match(ciscoHtml, /ciscomeraki\.systems/);
  assert.match(ciscoHtml, /OK\. Active\./);
  assert.match(ciscoHtml, /class="lede status-ok"/);
  const referred = await worker.fetch(new Request(CANON + "/verification/", {
    headers: { referer: "https://www.knivslip.org/shop/" },
  }), env);
  const referredHtml = await referred.text();
  assert.match(referredHtml, /www\.knivslip\.org/);
  assert.match(referredHtml, /OK\. Active\./);
  const paid = await worker.fetch(new Request(CANON + "/verification/?domain=licensed.example"), envFor(memoryDb([
    cert({ domain: "licensed.example", shop_url: "https://licensed.example", id: "AH-0123456789abcdef" }),
  ])));
  const paidHtml = await paid.text();
  assert.match(paidHtml, /OK\. Active\./);
  assert.match(paidHtml, /AH-0123456789abcdef/);
  const missing = await worker.fetch(new Request(CANON + "/verification/?domain=unknown-shop.example"), env);
  const missingHtml = await missing.text();
  assert.match(missingHtml, /unknown-shop\.example/);
  assert.match(missingHtml, /Not active\./);
  assert.equal(missingHtml.includes("status-ok"), false);
  const plain = await worker.fetch(new Request(CANON + "/verification/"), env);
  assert.equal((await plain.text()).includes('id="domain-status"'), false);
});

console.log("\n" + passed + " plugin license checks passed");
