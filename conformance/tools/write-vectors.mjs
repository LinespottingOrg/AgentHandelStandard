#!/usr/bin/env node
/** Write versioned vectors from repository examples. Run once when examples change. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "conformance", "vectors", "1.5.0-draft");
mkdirSync(OUT, { recursive: true });

const discovery = JSON.parse(readFileSync(join(ROOT, "examples", "example-well-known-sacp.json"), "utf8"));
const jwks = JSON.parse(readFileSync(join(ROOT, "examples", "example-jwks.json"), "utf8"));
const handoff = JSON.parse(readFileSync(join(ROOT, "examples", "example-checkout-handoff.json"), "utf8"));
const prepared = JSON.parse(readFileSync(join(ROOT, "examples", "example-checkout-prepared.json"), "utf8"));

const product = {
  id: "sku-1042",
  name: "Trail running shoes, size 43",
  gtin: "7350012345678",
  price: { amount: "1290.00", currency: "SEK" },
  availability: "in_stock",
  url: "https://shop.example.se/p/sku-1042",
};
const productList = { items: [product], next_cursor: null };
const quote = {
  options: [{ method: "home-delivery", carrier: "Example Carrier", cost: { amount: "59.00", currency: "SEK" }, eta_date: "2026-12-09" }],
  valid_until: "2026-12-04T09:15:00Z",
};

const vectors = [
  { id: "discovery-valid-example", layer: "discovery", level: 1, expect: "valid", schema: "discovery.schema.json", document: discovery },
  { id: "discovery-invalid-missing-protocol", layer: "discovery", level: 1, expect: "invalid", schema: "discovery.schema.json", document: { version: "1.5.0-draft", capabilities: [], endpoints: {} } },
  { id: "discovery-invalid-protocol-name", layer: "discovery", level: 1, expect: "invalid", schema: "discovery.schema.json", document: { ...discovery, protocol: "other" } },
  { id: "discovery-invalid-capability", layer: "discovery", level: 1, expect: "invalid", schema: "discovery.schema.json", document: { ...discovery, capabilities: ["CatalogSearch"] } },
  { id: "discovery-jwks-valid", layer: "discovery", level: 2, expect: "valid", schema: "rest.schema.json", fragment: "/$defs/Jwks", document: jwks },
  { id: "discovery-jwks-invalid-empty", layer: "discovery", level: 2, expect: "invalid", schema: "rest.schema.json", fragment: "/$defs/Jwks", document: { keys: [{ kty: "OKP" }] } },
  { id: "catalog-product-valid", layer: "catalog", level: 1, expect: "valid", schema: "rest.schema.json", fragment: "/$defs/Product", document: product },
  { id: "catalog-product-invalid-price-number", layer: "catalog", level: 1, expect: "invalid", schema: "rest.schema.json", fragment: "/$defs/Product", document: { ...product, price: { amount: 1290, currency: "SEK" } } },
  { id: "catalog-list-valid", layer: "catalog", level: 1, expect: "valid", schema: "rest.schema.json", fragment: "/$defs/ProductList", document: productList },
  { id: "catalog-list-invalid-missing-cursor", layer: "catalog", level: 1, expect: "invalid", schema: "rest.schema.json", fragment: "/$defs/ProductList", document: { items: [product] } },
  { id: "shipping-quote-valid", layer: "shipping", level: 1, expect: "valid", schema: "rest.schema.json", fragment: "/$defs/ShippingQuoteResponse", document: quote },
  { id: "shipping-quote-invalid-missing-options", layer: "shipping", level: 1, expect: "invalid", schema: "rest.schema.json", fragment: "/$defs/ShippingQuoteResponse", document: { valid_until: "2026-12-04T09:15:00Z" } },
  { id: "shipping-quote-invalid-cost", layer: "shipping", level: 1, expect: "invalid", schema: "rest.schema.json", fragment: "/$defs/ShippingQuoteResponse", document: { options: [{ method: "home-delivery", cost: "59.00" }] } },
  { id: "handoff-checkout-valid-swish", layer: "handoff", level: 1, expect: "valid", schema: "rest.schema.json", fragment: "/$defs/Checkout", document: handoff },
  { id: "handoff-checkout-valid-prepared", layer: "handoff", level: 1, expect: "valid", schema: "rest.schema.json", fragment: "/$defs/Checkout", document: prepared },
  { id: "handoff-checkout-invalid-missing-id", layer: "handoff", level: 1, expect: "invalid", schema: "rest.schema.json", fragment: "/$defs/Checkout", document: { status: "awaiting_human" } },
  { id: "handoff-iban-valid", layer: "handoff", level: 1, expect: "valid", schema: "rest.schema.json", fragment: "/$defs/Checkout", document: { ...handoff, handoff: { ...handoff.handoff, type: "iban" } } },
  { id: "extensions-valid-rest-level", layer: "extensions", level: 1, expect: "valid", schema: "discovery.schema.json", document: discovery },
  { id: "extensions-invalid-rest-level", layer: "extensions", level: 1, expect: "invalid", schema: "discovery.schema.json", document: { ...discovery, extensions: { ...discovery.extensions, rest: { ...discovery.extensions.rest, level: "gold" } } } },
];

const index = { sacp_version: "1.5.0-draft", vectors: vectors.map((v) => v.id) };
writeFileSync(join(OUT, "index.json"), JSON.stringify(index, null, 2) + "\n");
for (const v of vectors) {
  writeFileSync(join(OUT, v.id + ".json"), JSON.stringify(v, null, 2) + "\n");
}
console.log("wrote", vectors.length, "vectors");
