// AgentHandel Shopify reference (SACP draft). Apache-2.0.
// Does not create orders and does not charge a card.

import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIRECTORY = dirname(fileURLToPath(import.meta.url));
const SELF_TEST = process.argv.includes("--self-test");
const DEFAULT_API_VERSION = "2026-10";

const DISCOVERY_PATHS = new Set([
  "/.well-known/sacp",
  "/.well-known/sacp.json",
  "/.well-known/agent-commerce",
]);

function discoveryDocument() {
  return {
    protocol: "sacp",
    version: "1.0.0-draft",
    name: "AgentHandel",
    capabilities: [
      "catalog.search",
      "catalog.product",
      "shipping.quote",
      "checkout.handoff",
    ],
    endpoints: {
      catalog_search: "/catalog/search",
      catalog_product: "/catalog/product/{id}",
      shipping_quote: "/shipping/quote",
      checkout_prepare: "/checkout/prepare",
    },
    payment_handoff: [],
    extensions: {
      future_rails: ["ekrona", "digital_euro", "cards"],
      binding: "shopify",
      aeo: {
        llms_txt: "/llms.txt",
      },
    },
  };
}

const LLMS_TXT = `# AgentHandel

Draft Shopify binding for the AgentHandel Standard (SACP 1.0.0-draft).
This process does not create orders and does not charge a card.
payment_handoff is empty. This binding does not claim Swish or BankID.

Discovery:
/.well-known/sacp
/.well-known/sacp.json
/.well-known/agent-commerce

Endpoints:
POST /catalog/search
GET /catalog/product/{id}
POST /shipping/quote
POST /checkout/prepare
POST /mcp
GET /llms.txt

Catalog search returns id, name, price, stock, attributes, and gtin.
gtin is the variant barcode only. An empty barcode is an empty gtin.
Checkout prepare returns a public cart permalink when the cart has variant ids.
Otherwise it returns the shop checkout URL. It does not create an order.

Privacy: https://linespotting.com/privacy-policy/
License: Apache-2.0
`;

function loadDotEnv() {
  const path = join(DIRECTORY, ".env");
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function envConfig() {
  return {
    shop: process.env.SHOPIFY_SHOP || "",
    token: process.env.SHOPIFY_ADMIN_TOKEN || "",
    version: process.env.SHOPIFY_API_VERSION || DEFAULT_API_VERSION,
  };
}

function listenPort() {
  const raw = process.env.PORT;
  if (raw == null || String(raw).trim() === "") return 8790;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return 8790;
  return port;
}

function normalizeShop(input) {
  let shop = String(input || "").trim().toLowerCase();
  shop = shop.replace(/^https?:\/\//, "");
  shop = shop.split("/")[0].split("?")[0];
  shop = shop.replace(/:\d+$/, "");
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) return "";
  return shop;
}

function apiVersion(input) {
  const version = String(input || "").trim();
  return /^\d{4}-\d{2}$/.test(version) ? version : DEFAULT_API_VERSION;
}

function credentials(cfg) {
  const shop = normalizeShop(cfg && cfg.shop);
  const token = String((cfg && cfg.token) || "").trim();
  return {
    shop,
    token,
    version: apiVersion(cfg && cfg.version),
    ready: Boolean(shop && token),
  };
}

function titleQuery(raw) {
  const cleaned = String(raw || "")
    .replace(/[^\p{L}\p{N}\s.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  if (!cleaned) return "";
  return `title:*${cleaned}*`;
}

function asList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (Array.isArray(value.edges)) {
    return value.edges.map((edge) => edge && edge.node).filter(Boolean);
  }
  if (Array.isArray(value.nodes)) return value.nodes;
  return [];
}

function gtinFromVariant(variant) {
  if (!variant || typeof variant.barcode !== "string") return "";
  return variant.barcode.trim();
}

export function mapProduct(node, currency) {
  const variant = asList(node && node.variants)[0] || null;
  const quantity =
    variant && Number.isFinite(variant.inventoryQuantity)
      ? variant.inventoryQuantity
      : variant && Number.isFinite(variant.sellableOnlineQuantity)
        ? variant.sellableOnlineQuantity
        : 0;
  const available = variant ? Boolean(variant.availableForSale) : false;
  const attributes = Array.isArray(variant && variant.selectedOptions)
    ? variant.selectedOptions.map((option) => ({
        name: String((option && option.name) || ""),
        value: String((option && option.value) || ""),
      }))
    : [];
  return {
    id: String((node && node.id) || ""),
    name: String((node && node.title) || ""),
    price: {
      amount: variant && variant.price != null ? String(variant.price) : "",
      currency: currency || "",
    },
    stock: { quantity, available },
    attributes,
    gtin: gtinFromVariant(variant),
    variant_id: variant && variant.id ? String(variant.id) : "",
  };
}

function applyMaxPrice(products, maxPrice) {
  if (maxPrice == null || maxPrice === "") return products;
  const max = Number(maxPrice);
  if (!Number.isFinite(max)) return products;
  return products.filter((product) => {
    const amount = Number(product.price && product.price.amount);
    return Number.isFinite(amount) && amount <= max;
  });
}

async function adminGraphql(cfg, query, variables) {
  const cred = credentials(cfg);
  if (!cred.ready) {
    const error = new Error("missing credentials");
    error.code = "NO_CREDENTIALS";
    throw error;
  }
  const url = `https://${cred.shop}/admin/api/${cred.version}/graphql.json`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Shopify-Access-Token": cred.token,
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const error = new Error("shopify http");
    error.code = "HTTP";
    throw error;
  }
  const payload = await response.json();
  if (!payload || typeof payload !== "object") {
    const error = new Error("shopify payload");
    error.code = "PAYLOAD";
    throw error;
  }
  if (payload.errors && !payload.data) {
    const error = new Error("shopify graphql");
    error.code = "GRAPHQL";
    throw error;
  }
  return payload.data || {};
}

const PRODUCT_NODE = `
  id
  title
  variants(first: 1) {
    edges {
      node {
        id
        price
        barcode
        inventoryQuantity
        availableForSale
        selectedOptions { name value }
      }
    }
  }
`;

const SEARCH_QUERY = `
  query AgentHandelSearch($query: String!) {
    shop { currencyCode }
    products(first: 20, query: $query) {
      edges { node { ${PRODUCT_NODE} } }
    }
  }
`;

const PRODUCT_QUERY = `
  query AgentHandelProduct($id: ID!) {
    shop { currencyCode }
    product(id: $id) { ${PRODUCT_NODE} }
  }
`;

const SHIPPING_QUERY = `
  query AgentHandelShipping {
    deliveryProfiles(first: 10) {
      edges {
        node {
          profileLocationGroups {
            locationGroupZones(first: 20) {
              edges {
                node {
                  methodDefinitions(first: 20) {
                    edges {
                      node {
                        name
                        active
                        rateProvider {
                          __typename
                          ... on DeliveryRateDefinition {
                            price { amount currencyCode }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

export async function searchCatalog(body, cfg) {
  const cred = credentials(cfg);
  if (!cred.ready) return { products: [] };
  try {
    const source = body && typeof body === "object" ? body : {};
    const data = await adminGraphql(cred, SEARCH_QUERY, {
      query: titleQuery(source.query ?? source.q ?? ""),
    });
    const currency = (data.shop && data.shop.currencyCode) || "";
    const products = asList(data.products)
      .filter((node) => node && node.id)
      .map((node) => mapProduct(node, currency));
    return {
      products: applyMaxPrice(products, source.max_price).slice(0, 20),
    };
  } catch {
    return { products: [] };
  }
}

function productGid(id) {
  const raw = String(id || "").trim();
  if (!raw) return "";
  if (raw.startsWith("gid://")) return raw;
  if (/^\d+$/.test(raw)) return `gid://shopify/Product/${raw}`;
  return "";
}

export async function getProduct(id, cfg) {
  const cred = credentials(cfg);
  const gid = productGid(id);
  if (!cred.ready || !gid) return { product: null };
  try {
    const data = await adminGraphql(cred, PRODUCT_QUERY, { id: gid });
    if (!data.product) return { product: null };
    const currency = (data.shop && data.shop.currencyCode) || "";
    return { product: mapProduct(data.product, currency) };
  } catch {
    return { product: null };
  }
}

function pushRate(options, method) {
  if (!method || method.active === false) return;
  const provider = method.rateProvider;
  if (!provider || provider.__typename !== "DeliveryRateDefinition") return;
  const price = provider.price;
  if (!price || price.amount == null || price.amount === "") return;
  options.push({
    name: String(method.name || ""),
    price: {
      amount: String(price.amount),
      currency: String(price.currencyCode || ""),
    },
  });
}

export async function quoteShipping(body, cfg) {
  void body;
  const cred = credentials(cfg);
  if (!cred.ready) return { options: [] };
  try {
    const data = await adminGraphql(cred, SHIPPING_QUERY, {});
    const options = [];
    for (const profile of asList(data.deliveryProfiles)) {
      for (const group of asList(profile && profile.profileLocationGroups)) {
        for (const zone of asList(group && group.locationGroupZones)) {
          for (const method of asList(zone && zone.methodDefinitions)) {
            pushRate(options, method);
            if (options.length >= 50) return { options };
          }
        }
      }
    }
    return { options };
  } catch {
    return { options: [] };
  }
}

function variantNumeric(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (text.includes("gid://") && !text.includes("ProductVariant")) return "";
  const match = text.match(/(\d+)$/);
  return match ? match[1] : "";
}

function collectLines(body) {
  const source = body && typeof body === "object" ? body : {};
  const rows = [];
  const cart = source.cart;
  if (Array.isArray(cart)) rows.push(...cart);
  else if (cart && typeof cart === "object") {
    if (Array.isArray(cart.items)) rows.push(...cart.items);
    if (Array.isArray(cart.lines)) rows.push(...cart.lines);
    if (cart.variant_id || cart.variantId) rows.push(cart);
  }
  if (Array.isArray(source.items)) rows.push(...source.items);
  if (Array.isArray(source.lines)) rows.push(...source.lines);
  if (source.variant_id || source.variantId) rows.push(source);

  const lines = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const id = variantNumeric(
      row.variant_id ?? row.variantId ?? row.variant ?? row.id,
    );
    if (!id) continue;
    let qty = Number(row.quantity ?? row.qty ?? 1);
    if (!Number.isFinite(qty) || qty < 1) qty = 1;
    qty = Math.min(Math.floor(qty), 999);
    lines.push({ id, qty });
  }
  return lines;
}

export function prepareCheckout(body, cfg) {
  const shop = normalizeShop(cfg && cfg.shop);
  if (!shop) return { checkout_url: null };
  const lines = collectLines(body);
  if (lines.length === 0) return { checkout_url: `https://${shop}/checkout` };
  const path = lines.map((line) => `${line.id}:${line.qty}`).join(",");
  return { checkout_url: `https://${shop}/cart/${path}` };
}

const TOOLS = [
  {
    name: "catalog.search",
    description:
      "Search products by title. Returns products: [] when the shop is not configured. Does not create an order.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        max_price: { type: "number" },
      },
    },
  },
  {
    name: "catalog.product",
    description:
      "Fetch one product by id. gtin is the variant barcode only. Does not create an order.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "shipping.quote",
    description:
      "Read fixed delivery-profile method rates. Returns options: [] on any failure. Does not invent a rate.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "checkout.prepare",
    description:
      "Return a public cart permalink or the shop checkout URL. Does not create an order and does not charge a card.",
    inputSchema: {
      type: "object",
      properties: { cart: {} },
    },
  },
];

async function callTool(name, args, cfg) {
  const input = args && typeof args === "object" ? args : {};
  if (name === "catalog.search") return searchCatalog(input, cfg);
  if (name === "catalog.product") return getProduct(input.id, cfg);
  if (name === "shipping.quote") return quoteShipping(input, cfg);
  if (name === "checkout.prepare") return prepareCheckout(input, cfg);
  const error = new Error("unknown tool");
  error.code = "NO_TOOL";
  throw error;
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function handleMcp(message, cfg) {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    return { status: 200, body: rpcError(null, -32600, "Invalid request") };
  }
  const id = Object.prototype.hasOwnProperty.call(message, "id")
    ? message.id
    : undefined;
  const method = message.method;
  if (id === undefined) return { status: 202, body: null };
  if (method === "initialize") {
    const requested =
      message.params && typeof message.params.protocolVersion === "string"
        ? message.params.protocolVersion
        : "";
    const protocolVersion = /^20\d{2}-\d{2}-\d{2}$/.test(requested)
      ? requested
      : "2024-11-05";
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "AgentHandel", version: "1.0.0-draft" },
        },
      },
    };
  }
  if (method === "tools/list") {
    return {
      status: 200,
      body: { jsonrpc: "2.0", id, result: { tools: TOOLS } },
    };
  }
  if (method === "tools/call") {
    const params = message.params || {};
    try {
      const payload = await callTool(params.name, params.arguments, cfg);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(payload) }],
            isError: false,
          },
        },
      };
    } catch (error) {
      const missing = error && error.code === "NO_TOOL";
      return {
        status: 200,
        body: rpcError(id, missing ? -32602 : -32000, missing ? "Unknown tool" : "Tool failed"),
      };
    }
  }
  return { status: 200, body: rpcError(id, -32601, "Method not found") };
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendText(res, status, text, type) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(Object.assign(new Error("too large"), { code: "LARGE" }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("invalid json"), { code: "JSON" }));
      }
    });
    req.on("error", reject);
  });
}

async function handle(req, res) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const path = url.pathname;
  const cfg = envConfig();

  if (req.method === "GET" && DISCOVERY_PATHS.has(path)) {
    sendJson(res, 200, discoveryDocument());
    return;
  }
  if (req.method === "GET" && path === "/llms.txt") {
    sendText(res, 200, LLMS_TXT, "text/plain; charset=utf-8");
    return;
  }
  if (req.method === "POST" && path === "/catalog/search") {
    const body = await readBody(req);
    sendJson(res, 200, await searchCatalog(body, cfg));
    return;
  }
  if (req.method === "GET" && path.startsWith("/catalog/product/")) {
    const id = decodeURIComponent(path.slice("/catalog/product/".length));
    if (!id) {
      sendJson(res, 400, { product: null });
      return;
    }
    const result = await getProduct(id, cfg);
    sendJson(res, result.product ? 200 : 404, result);
    return;
  }
  if (req.method === "POST" && path === "/shipping/quote") {
    const body = await readBody(req);
    sendJson(res, 200, await quoteShipping(body, cfg));
    return;
  }
  if (req.method === "POST" && path === "/checkout/prepare") {
    const body = await readBody(req);
    sendJson(res, 200, prepareCheckout(body, cfg));
    return;
  }
  if (req.method === "POST" && path === "/mcp") {
    const body = await readBody(req);
    const result = await handleMcp(body, cfg);
    if (result.body == null) {
      res.writeHead(result.status);
      res.end();
      return;
    }
    sendJson(res, result.status, result.body);
    return;
  }
  if (
    path === "/catalog/search" ||
    path === "/shipping/quote" ||
    path === "/checkout/prepare" ||
    path === "/mcp" ||
    DISCOVERY_PATHS.has(path) ||
    path === "/llms.txt"
  ) {
    sendJson(res, 405, { error: "method not allowed" });
    return;
  }
  sendJson(res, 404, { error: "not found" });
}

function assertSame(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(label);
  }
}

async function runSelfTest() {
  const nativeFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("network disabled");
  };
  try {
    const doc = discoveryDocument();
    // sales are not relevant here
    const blob = JSON.stringify(doc).toLowerCase();
    if (blob.includes("sales") || doc.capabilities.some((cap) => String(cap).toLowerCase().includes("sales"))) {
      throw new Error("sales are not relevant here");
    }
    if (doc.protocol !== "sacp") throw new Error("protocol");
    if (doc.version !== "1.0.0-draft") throw new Error("version");
    assertSame(doc.capabilities, [
      "catalog.search",
      "catalog.product",
      "shipping.quote",
      "checkout.handoff",
    ], "capabilities");
    assertSame(doc.payment_handoff, [], "payment_handoff");
    assertSame(doc.extensions.future_rails, ["ekrona", "digital_euro", "cards"], "future_rails");
    if (doc.extensions.binding !== "shopify") throw new Error("binding");
    if (doc.extensions.aeo.llms_txt !== "/llms.txt") throw new Error("llms_txt");
    assertSame(doc.endpoints, {
      catalog_search: "/catalog/search",
      catalog_product: "/catalog/product/{id}",
      shipping_quote: "/shipping/quote",
      checkout_prepare: "/checkout/prepare",
    }, "endpoints");
    if (JSON.stringify(doc.endpoints).includes("wp-json")) throw new Error("wp-json");
    for (const discoveryPath of DISCOVERY_PATHS) {
      if (!DISCOVERY_PATHS.has(discoveryPath)) throw new Error("discovery path");
    }

    let checkout;
    try {
      checkout = prepareCheckout(
        { cart: [{ variant_id: "gid://shopify/ProductVariant/15", quantity: 1 }] },
        { shop: "", token: "present" },
      );
    } catch {
      throw new Error("checkout threw");
    }
    if (!checkout || checkout.checkout_url !== null) throw new Error("checkout_url");

    const bare = prepareCheckout({}, { shop: "https://Demo.myshopify.com/admin", token: "" });
    if (bare.checkout_url !== "https://demo.myshopify.com/checkout") throw new Error("checkout path");
    const linked = prepareCheckout(
      { cart: [{ variant_id: "gid://shopify/ProductVariant/99", qty: 2 }] },
      { shop: "demo.myshopify.com", token: "" },
    );
    if (linked.checkout_url !== "https://demo.myshopify.com/cart/99:2") throw new Error("permalink");

    const searched = await searchCatalog(
      { query: "hat", max_price: 10 },
      { shop: "demo.myshopify.com", token: "" },
    );
    if (!searched || !Array.isArray(searched.products) || searched.products.length !== 0) {
      throw new Error("products");
    }
    const quoted = await quoteShipping({}, { shop: "demo.myshopify.com", token: "   " });
    if (!quoted || !Array.isArray(quoted.options) || quoted.options.length !== 0) {
      throw new Error("options");
    }

    const hiddenSku = mapProduct(
      {
        id: "gid://shopify/Product/1",
        title: "Mug",
        variants: {
          edges: [
            {
              node: {
                id: "gid://shopify/ProductVariant/9",
                price: "12.00",
                barcode: null,
                sku: "NOT-A-GTIN",
                inventoryQuantity: 4,
                availableForSale: true,
                selectedOptions: [{ name: "Size", value: "M" }],
              },
            },
          ],
        },
      },
      "SEK",
    );
    if (hiddenSku.gtin !== "") throw new Error("gtin sku");
    if (hiddenSku.name !== "Mug") throw new Error("name");
    if (hiddenSku.price.amount !== "12.00" || hiddenSku.price.currency !== "SEK") {
      throw new Error("price");
    }
    const withBarcode = mapProduct(
      {
        id: "gid://shopify/Product/2",
        title: "Cup",
        variants: {
          edges: [
            {
              node: {
                id: "gid://shopify/ProductVariant/8",
                price: "30.00",
                barcode: " 5901234123457 ",
                sku: "CUP-SKU",
                inventoryQuantity: 0,
                availableForSale: false,
                selectedOptions: [],
              },
            },
          ],
        },
      },
      "EUR",
    );
    if (withBarcode.gtin !== "5901234123457") throw new Error("gtin barcode");
    const capped = applyMaxPrice([hiddenSku, withBarcode], 20);
    if (capped.length !== 1 || capped[0].name !== "Mug") throw new Error("max_price");
    if (calls !== 0) throw new Error("network");
  } finally {
    globalThis.fetch = nativeFetch;
  }
}

if (SELF_TEST) {
  runSelfTest().then(
    () => {
      process.stdout.write("self-test ok\n", () => process.exit(0));
    },
    (error) => {
      const message = error && error.message ? error.message : "failed";
      process.stderr.write(`self-test failed: ${message}\n`, () => process.exit(1));
    },
  );
} else {
  loadDotEnv();
  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const code = error && error.code;
      if (code === "JSON") {
        sendJson(res, 400, { error: "invalid json" });
        return;
      }
      if (code === "LARGE") {
        sendJson(res, 413, { error: "body too large" });
        return;
      }
      sendJson(res, 500, { error: "request failed" });
    });
  });
  server.requestTimeout = 30000;
  server.listen(listenPort());
}
