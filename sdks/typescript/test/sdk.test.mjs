import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SacpClient,
  SacpError,
  contentDigest,
  generateEd25519,
  idempotencyKey,
  mandateHeaders,
  signRequest,
  termsHash,
  verifyRequest,
} from "../dist/index.js";
import { startMockMerchant } from "./helpers.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("signing and idempotency helpers", () => {
  it("verifies the published signed-request vector", () => {
    const vector = JSON.parse(readFileSync(join(root, "examples/example-signed-request.json"), "utf8"));
    assert.equal(contentDigest(vector.body), vector.headers["Content-Digest"]);
    const result = verifyRequest({
      method: vector.method,
      url: vector.target_uri,
      headers: vector.headers,
      body: vector.body,
      publicKey: vector.agent_public_jwk,
      now: 1796374870,
    });
    assert.equal(result.ok, true);
  });

  it("signs a request that verifies with the matching public key", () => {
    const keys = generateEd25519();
    const body = JSON.stringify({ items: [{ id: "sku-trail-43", qty: 1 }] });
    const key = idempotencyKey("8e03978e-40d5-43e8-bc93-6894a57f9324");
    assert.equal(key, '"8e03978e-40d5-43e8-bc93-6894a57f9324"');
    const headers = signRequest({
      method: "POST",
      url: "https://shop.example.se/sacp/v1/checkout/prepare",
      body,
      agentId: "agent:company-a",
      privateKey: keys.privateJwk,
      idempotencyKey: key,
    });
    const verified = verifyRequest({
      method: "POST",
      url: "https://shop.example.se/sacp/v1/checkout/prepare",
      headers,
      body,
      publicKey: keys.publicJwk,
    });
    assert.equal(verified.ok, true);
    const tampered = verifyRequest({
      method: "POST",
      url: "https://shop.example.se/sacp/v1/checkout/prepare",
      headers,
      body: body + " ",
      publicKey: keys.publicJwk,
    });
    assert.equal(tampered.ok, false);
    assert.equal(tampered.code, "signature_invalid");
  });

  it("builds a mandate presentation without treating a signature as authority", () => {
    const presented = mandateHeaders({
      mandate_ref: "https://authority.example.org/mandates/mnd_2026_12_0042",
    });
    assert.equal(presented.mandate_ref, "https://authority.example.org/mandates/mnd_2026_12_0042");
  });

  it("hashes a terms snapshot as sha256 over canonical JSON", () => {
    const snapshot = JSON.parse(readFileSync(join(root, "examples/example-terms-snapshot.json"), "utf8"));
    const hash = termsHash(snapshot);
    assert.match(hash, /^sha256:[0-9a-f]{64}$/);
  });
});

describe("client against a mock merchant", () => {
  let merchant;
  let client;

  before(async () => {
    merchant = await startMockMerchant();
    client = new SacpClient({
      origin: merchant.origin,
      agentId: "agent:company-a",
      agentName: "Company A independent agent",
      privateKey: merchant.agentKeys.privateJwk,
    });
  });

  after(async () => {
    await merchant.close();
  });

  it("discovers /.well-known/sacp.json", async () => {
    const doc = await client.discover();
    assert.equal(doc.protocol, "sacp");
    assert.equal(doc.version, "1.5.0-draft");
    assert.equal(doc.endpoints.catalog_search, "/sacp/v1/catalog/search");
    assert.ok(doc.capabilities.includes("checkout.handoff"));
  });

  it("searches the catalog and reads a product", async () => {
    const page = await client.getCatalog({ query: "trail" });
    assert.equal(page.items[0].id, "sku-trail-43");
    assert.equal(page.items[0].price.amount, "1290.00");
    assert.equal(page.next_cursor, null);
    const product = await client.getProduct("sku-trail-43");
    assert.equal(product.gtin, "7350012345678");
  });

  it("quotes shipping and rejects a restricted destination", async () => {
    const quote = await client.getShippingQuotes({
      items: [{ id: "sku-trail-43", qty: 1 }],
      destination: { country: "SE" },
    });
    assert.equal(quote.options[0].method, "home-delivery");
    assert.equal(quote.options[0].cost.currency, "SEK");
    await assert.rejects(
      () =>
        client.getShippingQuotes({
          items: [{ id: "sku-trail-43", qty: 1 }],
          destination: { country: "KP" },
        }),
      (err) => err instanceof SacpError && err.code === "destination_restricted",
    );
  });

  it("creates a human handoff, reads status, and cancels a second checkout", async () => {
    const prepared = await client.createHandoff({
      items: [{ id: "sku-trail-43", qty: 1 }],
      shipping: { method: "home-delivery", destination: { country: "SE" } },
      payment_handoff: "swish",
    });
    assert.equal(prepared.body.status, "awaiting_human");
    assert.equal(prepared.body.handoff.type, "swish");
    assert.ok(prepared.body.handoff.url);
    assert.ok(prepared.etag);
    const status = await client.getCheckout(prepared.body.checkout_id);
    assert.equal(status.body.checkout_id, prepared.body.checkout_id);
    assert.equal(status.body.agent_reference.key_id, merchant.agentKeys.kid);

    const replay = await client.createHandoff(
      {
        items: [{ id: "sku-trail-43", qty: 1 }],
        shipping: { method: "home-delivery", destination: { country: "SE" } },
        payment_handoff: "swish",
      },
      { idempotencyKey: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" },
    );
    const replayAgain = await client.createHandoff(
      {
        items: [{ id: "sku-trail-43", qty: 1 }],
        shipping: { method: "home-delivery", destination: { country: "SE" } },
        payment_handoff: "swish",
      },
      { idempotencyKey: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" },
    );
    assert.equal(replay.body.checkout_id, replayAgain.body.checkout_id);
    assert.equal(replayAgain.replayed, true);

    const other = await client.createHandoff({
      items: [{ id: "sku-trail-43", qty: 1 }],
      shipping: { method: "home-delivery", destination: { country: "SE" } },
      payment_handoff: "iban",
    });
    const cancelled = await client.cancelCheckout(other.body.checkout_id, { reason: "buyer changed mind" });
    assert.equal(cancelled.body.status, "cancelled");
  });

  it("returns problem+json errors for a missing product", async () => {
    await assert.rejects(
      () => client.getProduct("missing-sku"),
      (err) => err instanceof SacpError && err.status === 404 && err.code === "not_found",
    );
  });
});
