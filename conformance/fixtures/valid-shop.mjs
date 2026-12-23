/** Local fixture shop for conformance self-tests. Not a live merchant. */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const discovery = JSON.parse(readFileSync(join(ROOT, "examples", "example-well-known-sacp.json"), "utf8"));
discovery.endpoints = {
  catalog_search: "/sacp/v1/catalog/search",
  catalog_product: "/sacp/v1/catalog/product/{id}",
  shipping_quote: "/sacp/v1/shipping/quote",
  checkout_prepare: "/sacp/v1/checkout/prepare",
  jwks: "/.well-known/jwks.json",
  returns_create: "/sacp/v1/returns",
  disputes: "/sacp/v1/payments/disputes",
};
discovery.extensions.rest.jwks_uri = "/.well-known/jwks.json";
const jwks = JSON.parse(readFileSync(join(ROOT, "examples", "example-jwks.json"), "utf8"));
const handoff = JSON.parse(readFileSync(join(ROOT, "examples", "example-checkout-handoff.json"), "utf8"));
const product = {
  id: "sku-1042",
  name: "Trail running shoes, size 43",
  gtin: "7350012345678",
  price: { amount: "1290.00", currency: "SEK" },
  availability: "in_stock",
  url: "https://shop.example.se/p/sku-1042",
};

function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(data) });
  res.end(data);
}

export function createValidShop(options = {}) {
  const requireSignature = !!options.requireSignature;
  const invalidDiscovery = !!options.invalidDiscovery;
  return createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/.well-known/sacp.json") {
      if (invalidDiscovery) return send(res, 200, { protocol: "nope" });
      return send(res, 200, discovery);
    }
    if (req.method === "GET" && url.pathname === "/.well-known/jwks.json") return send(res, 200, jwks);
    if (req.method === "POST" && url.pathname === "/sacp/v1/catalog/search") {
      return send(res, 200, { items: [product], next_cursor: null });
    }
    if (req.method === "GET" && url.pathname === "/sacp/v1/catalog/product/sku-1042") return send(res, 200, product);
    if (req.method === "POST" && url.pathname === "/sacp/v1/shipping/quote") {
      return send(res, 200, {
        options: [{ method: "home-delivery", cost: { amount: "59.00", currency: "SEK" } }],
        valid_until: "2026-12-04T09:15:00Z",
      });
    }
    if (req.method === "POST" && url.pathname === "/sacp/v1/checkout/prepare") {
      if (requireSignature && !req.headers.signature) return send(res, 401, { title: "unauthorized", status: 401 });
      return send(res, 200, handoff);
    }
    send(res, 404, { title: "not found", status: 404 });
  });
}

export function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve("http://127.0.0.1:" + port);
    });
  });
}
