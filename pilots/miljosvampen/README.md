# Pilot: Miljösvampen (Roger Olssons miljöprodukter AB)

First pilot shop for the Agentic Trade Standard (SACP, Standard Agent Commerce Protocol), level `rest-checkout`, and first candidate for the SACP Verification Stamp. Prepared 2026-12-05 by LineSpotting AB.

Status: **prepared, not installed.** Nothing has been sent to the shop, no pull request has been opened and the shop's repo (`rwmo73-lab/miljosvampen-app`) has not been touched. The only contact with the shop's systems was read-only public GETs of `/.well-known/sacp.json`, `/v1/health`, `/v1/catalog`, `/v1/shipping` and `https://miljosvampen.se/checkout.js` on 2026-12-05.

## 1. What the shop has today

- Frontend: miljosvampen.se (also the Liqva brand). The checkout widget `checkout.js` posts to the order engine and redirects to Stripe Checkout.
- Backend: Worker `https://order-engine.rwmo73.workers.dev` with KV, Stripe, Swish Företag, PostNord, email and a print queue.
- `/.well-known/sacp.json` returns a plain endpoint list (`{"service":"order-engine","endpoints":[...]}`). It is **not** an SACP discovery document: there is no `protocol`, `version`, `capabilities` or relative `endpoints` object, so the free checker reports D-1 fail.
- `GET /v1/catalog` returns `brands.{miljo,liqva}.skus` with `priceOre` (SEK, VAT included), `shippingByCountry` and `priceByCountry`.
- `POST /v1/checkout` takes `{brand, sku, name, email, phone, address, zip, city, country, lang, successUrl, cancelUrl}` and returns `{url}` (Stripe Checkout).
- `GET /v1/orders/:id`, `GET /v1/order/:id`, the Stripe webhook and Swish callback exist.

## 2. Mapping to SACP

| SACP (discovery `endpoints`) | Adapter route | Backed by |
|---|---|---|
| discovery | `GET /.well-known/sacp.json` (+ `/.well-known/sacp`, `/.well-known/agent-commerce`) | adapter (replaces today's endpoint list) |
| `catalog_search` | `POST /sacp/v1/catalog/search` `{query, limit, cursor}` → `{items, next_cursor}` | `/v1/catalog` (all brands, flattened) |
| `catalog_product` | `GET /sacp/v1/catalog/product/{id}` | `/v1/catalog` `skus[id]` |
| `checkout_prepare` | `POST /sacp/v1/checkout/prepare` (signed) → `awaiting_human` + `handoff.url` | adapter state in KV |
| human handoff | `GET/POST /sacp/handoff/{checkout_id}` → buyer form → 303 to Stripe | `POST /v1/checkout` (with `metadata`) |
| `checkout_status` | `GET /sacp/v1/checkout/{checkout_id}` (signed) → `confirmed` + `order` | KV, updated by the Stripe webhook (`markPaid`) or `/v1/orders/:id` |
| `checkout_cancel` | `POST /sacp/v1/checkout/{checkout_id}/cancel` (signed) | KV |

Field mapping: `priceOre` → `price: {amount: "125.00", currency: "SEK"}` with `tax_included: true` and `vat_rate_pct: 25`; `shippingByCountry` → `shipping.by_country`; `imageUrl` → `images[]`; brand → `brand`. One brand per checkout, as in the current order engine. Countries: SE, DK, FI, NO (the current card countries).

### agent_reference

Every checkout carries `agent_reference = {key_id, checkout_id, ref}` where `ref` is `<agent key id>/<agent's own reference or ->/<checkout_id>`. The adapter passes it to Stripe as `metadata.sacp_agent_reference` together with `sacp_checkout_id` and `sacp_terms_hash`. The order engine must store these on the order and return `agent_reference` unchanged in the SACP order object. The verifier checks that the `ref` it got at prepare is the one on the paid order.

### Signatures

Checkout calls must be signed per RFC 9421 (`tag="sacp-1"`, Ed25519, components `@method`, `@target-uri`, `sacp-agent-id`, and on POST `content-type`, `content-digest`, `idempotency-key`). The adapter fetches the agent's JWKS from `Signature-Agent`, limited by `trustedAgentJwks` (default: only `https://agentictradestandard.org/.well-known/jwks.json`, the verifier). Set `["*"]` to accept any https JWKS. Nonces are kept in KV for 10 minutes against replay. Catalog calls are public and need only the agent lane (`SACP-Agent-Id`).

## 3. The test product

Add one SKU to the order engine catalog:

```js
"SACP-TEST-10SEK": { id: "SACP-TEST-10SEK", name: "SACP verifieringsprodukt (test, ingen leverans)", priceOre: 1000, weightKg: 0, freeShipping: true, digital: true, noFulfilment: true }
```

10.00 SEK including VAT (about 1 USD), no shipping, never printed or shipped (skip it in the print queue and PostNord). It must be bought on its own. Until it is in the order engine the adapter lists it itself (`includeTestSku: true`), but Stripe will only charge it once `/v1/checkout` knows the SKU. The shop keeps the 10 SEK.

## 4. Payment check (for the stamp level `payment-verified`)

Swish cannot be used: it needs BankID approval by a person. The check uses card through the shop's own Stripe Checkout:

1. The verifier prepares a checkout for `SACP-TEST-10SEK` (automated, signed) and leaves it open (`PAY-1` in the report, with the handoff URL).
2. An operator at LineSpotting opens the handoff URL and pays with the verification card on Stripe's page. No card data passes through SACP, the adapter or our servers.
3. The Stripe webhook marks the SACP checkout paid (`sacp.markPaid`).
4. The verifier reads the checkout back (signed): `status: confirmed`, `order.order_id`, amount 10.00 SEK, VAT 2.00 SEK, `terms_hash` unchanged, `agent_reference.ref` unchanged, and the receipt email arrives in our verification inbox. The evidence is stored and signed.

## 5. Public-sector and business buyers

Roger's customers include government buyers. For them the handoff page offers **"Beställ mot faktura (organisation)"** next to card, behind `invoice.enabled`:

- Required: organisation name, organisation number (NNNNNN-NNNN), invoice email. Optional: purchase order / buyer reference (PO). These go to `createInvoiceOrder()` and to Stripe metadata (`buyer_org_number`, `buyer_po`) for card buys.
- Swedish public buyers must receive e-invoices (Peppol BIS Billing 3) under the law on electronic invoices in public procurement (lag 2018:1277). The adapter only captures the data; e-invoicing through a Peppol access point is the shop's own invoicing step. Discovery advertises `extensions.public_sector` (`invoice`, `purchase_order`, `org_number_required_for_invoice`, `peppol: false` until it is set up).
- The discovery document shows the seller (`seller.legal_name`, `org_number`, `vat_number`), which public buyers need. Fill in `org_number` and `vat_number`.
- Invoice orders are `pending_payment` until the shop marks them paid; they are not used for the payment check.

## 6. Install (in the order-engine Worker)

```js
import { createSacpAdapter } from "./sacp-adapter.js";

let sacp;
export default {
  async fetch(request, env, ctx) {
    sacp ??= createSacpAdapter({
      kv: env.ORDERS_KV,                       // the existing KV binding (any name)
      publicOrigin: "https://order-engine.rwmo73.workers.dev",
      seller: { legal_name: "Roger Olssons miljöprodukter AB", org_number: "<org nr>", vat_number: "<SE…01>", country: "SE" },
      termsUrl: "https://miljosvampen.se/villkor.html",
      successPath: "https://miljosvampen.se/tack.html",
      getCatalog: async () => catalogJson(env),                     // what GET /v1/catalog returns
      createStripeCheckout: async (p) => createCheckoutSession(env, p), // what POST /v1/checkout does; pass p.metadata to Stripe
      getOrder: async (ref) => orderStatus(env, ref),              // optional: { paid, id, amountOre, currency }
      createInvoiceOrder: async (o) => createInvoiceOrder(env, o),  // optional: { orderId }
    });
    const r = await sacp.handle(request, env, ctx);
    if (r) return r;
    return existingFetch(request, env, ctx);
  },
};
// In the Stripe webhook, checkout.session.completed:
//   if (session.metadata?.sacp_checkout_id) await sacp.markPaid({ sacpCheckoutId: session.metadata.sacp_checkout_id, orderId, amountOre: session.amount_total, currency: session.currency.toUpperCase() });
```

Notes:
- `successPath` may be a path on the adapter's origin or a full https URL such as `https://miljosvampen.se/tack.html`.
- If discovery should live on `https://miljosvampen.se/.well-known/sacp.json` (better for agents that start from the shop domain), serve the same JSON there (a static file or a route on the site's host) with endpoints as absolute paths on the order-engine host, or route `miljosvampen.se/.well-known/*` and `/sacp/*` to the Worker. SACP endpoints are relative, so the cleanest is a Worker route on `miljosvampen.se/sacp/*` and `miljosvampen.se/.well-known/sacp*`.
- Changes needed in the order engine: (1) call the adapter first; (2) accept `metadata` (and `items` for more than one line) in the checkout creation and put it on the Stripe session and the order; (3) call `markPaid` from the webhook; (4) add the test SKU and skip it in fulfilment.

## 7. Test

`node pilots/miljosvampen/test/adapter.test.mjs` runs our verifier (`verification/checker.js`) against the adapter with a mocked KV, a snapshot of the public catalog (`test/catalog-snapshot.json`, 2026-12-05) and a mocked Stripe. Result on 2026-12-05: PASS `discovery, rest-core, rest-checkout`, shopping check pass, signed read-back `confirmed` with `agent_reference` and `terms_hash` matching, unsigned call 401.
