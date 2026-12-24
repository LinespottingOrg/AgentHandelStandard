/**
 * Paid plugin zip versions served from R2.
 * Run: node tools/test_plugin_zip.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const CANON = "https://standardagentcommerceprotocol.org";
const PLATFORMS = [
  "wordpress",
  "shopify",
  "wix",
  "squarespace",
  "prestashop",
  "bitrix",
  "magento",
  "opencart",
  "tiendanube",
  "bigcommerce",
];
const VERSION = "1.5.0";

function orderId(index) {
  return "PL-" + String(index).padStart(16, "0");
}

function memoryDb(orders) {
  const rows = orders.map((row) => ({ ...row }));
  return {
    prepare(sql) {
      const execute = (args) => ({
        async first() {
          if (sql.includes("FROM plugin_orders WHERE id = ?")) {
            const row = rows.find((item) => item.id === args[0]);
            return row ? { ...row } : null;
          }
          throw new Error("unexpected SQL first: " + sql);
        },
      });
      return {
        bind(...args) {
          return execute(args);
        },
        first() {
          return execute([]).first();
        },
      };
    },
  };
}

function memoryR2() {
  const gets = [];
  return {
    gets,
    async get(key) {
      gets.push(key);
      return {
        body: "zip:" + key,
      };
    },
  };
}

function envFor(orders) {
  const plugins = memoryR2();
  return {
    env: {
      CERTIFICATES: memoryDb(orders),
      PLUGINS: plugins,
      ASSETS: {
        fetch: async () => new Response("page", { status: 200 }),
      },
    },
    plugins,
  };
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

await check("PLUGIN_ZIP_VERSION maps every paid plugin to 1.5.0", async () => {
  const source = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  const block = source.match(/const PLUGIN_ZIP_VERSION = \{[\s\S]*?\};/);
  assert.ok(block, "PLUGIN_ZIP_VERSION is missing");
  assert.match(block[0], /wordpress:\s*"1\.5\.0"/);
  assert.match(block[0], /default:\s*"1\.5\.0"/);
  assert.doesNotMatch(block[0], /1\.4\.[56]/);
  for (const id of PLATFORMS) {
    assert.match(source, new RegExp('pluginZip\\("' + id + '"'));
  }
});

await check("each paid plugin order downloads <platform>/1.5.0.zip", async () => {
  const orders = PLATFORMS.map((product, index) => ({
    id: orderId(index + 1),
    product,
    issued: "2026-12-24",
    status: "valid",
  }));
  const { env, plugins } = envFor(orders);

  for (const [index, product] of PLATFORMS.entries()) {
    const id = orderId(index + 1);
    const filename = "agenthandel-" + product + "-" + VERSION + ".zip";
    const key = product + "/" + VERSION + ".zip";

    const orderPage = await worker.fetch(new Request(CANON + "/plugins/order/" + id), env);
    assert.equal(orderPage.status, 200, product);
    const html = await orderPage.text();
    assert.match(html, new RegExp("/download/" + id + "/" + filename.replace(/\./g, "\\.")));

    const download = await worker.fetch(new Request(CANON + "/download/" + id + "/" + filename), env);
    assert.equal(download.status, 200, product);
    assert.equal(download.headers.get("content-type"), "application/zip");
    assert.equal(
      download.headers.get("content-disposition"),
      'attachment; filename="' + filename + '"'
    );
    assert.equal(await download.text(), "zip:" + key);
    assert.equal(plugins.gets.at(-1), key);

    const staleName = product === "wordpress" ? "1.4.6" : "1.4.5";
    const stale = await worker.fetch(
      new Request(CANON + "/download/" + id + "/agenthandel-" + product + "-" + staleName + ".zip"),
      env
    );
    assert.equal(stale.status, 404, product + " stale filename");
  }
});

await check("unknown or unpaid plugin orders cannot download a zip", async () => {
  const { env, plugins } = envFor([
    {
      id: "PL-aaaaaaaaaaaaaaaa",
      product: "shopify",
      issued: "2026-12-24",
      status: "revoked",
    },
  ]);
  const missing = await worker.fetch(
    new Request(CANON + "/download/PL-bbbbbbbbbbbbbbbb/agenthandel-shopify-1.5.0.zip"),
    env
  );
  assert.equal(missing.status, 404);
  const revoked = await worker.fetch(
    new Request(CANON + "/download/PL-aaaaaaaaaaaaaaaa/agenthandel-shopify-1.5.0.zip"),
    env
  );
  assert.equal(revoked.status, 404);
  assert.deepEqual(plugins.gets, []);
});

console.log("\n" + passed + " plugin zip checks passed");
