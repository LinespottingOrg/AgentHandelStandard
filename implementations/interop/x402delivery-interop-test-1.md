# Interop Test #1: PASS

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

This report publishes the signed Interop Test #1 result from independent agent client `x402delivery` (Script Master Labs, Timothy Walton). Timothy Walton granted permission on 2026-12-24 to publish the 2-page report.

## Verdict

**Interop Test #1: PASS (complete)**

First independent third-party end-to-end signed checkout handoff conformance pass on SACP `1.5.0-draft`.

The client is independent of LineSpotting AB. The shops tested are first-party LineSpotting AB reference shops. This run is not independent shop adoption. International adoption is not yet established.

## Parties

- Client: `x402delivery` (Script Master Labs, Timothy Walton), independent agent client
- Agent identity: `agent:x402delivery`
- JWKS: `https://x402delivery.pages.dev/.well-known/jwks.json`
- Key: Ed25519, `kid` (RFC 7638 thumbprint) `xg1r79HDtQAzikzZyMnW08--pd1GVj0j-4_1RtC11cE`
- Primary shop: `https://shop.linespotting.com` (first-party reference implementation, end-to-end)
- Discovery shop: `https://ciscomeraki.systems` (first-party reference implementation, discovery)
- Spec: SACP `1.5.0-draft`, OpenAPI 3.1.0 at `https://standardagentcommerceprotocol.org`
- Date: `2026-12-24` (`2026-12-23 20:09-20:54 ET` / `2026-12-24 02:09-02:54 CET`)

## Verified steps

All listed steps passed.

1. Discovery + validation: `GET /.well-known/sacp.json` -> `200 / 200` (2.81s / 2.07s)
2. Catalog search: `POST /sacp/v1/catalog/search` -> `200` (5.93s)
3. Product fetch: `GET /sacp/v1/catalog/product/SACP-TEST-USD-1` -> `200` (1.65s)
4. Shipping quote: `POST /sacp/v1/shipping/quote` -> `200` (1.82s; digital `not_required`, 0.00 USD)
5. Checkout prepare (unsigned): `POST /sacp/v1/checkout/prepare` -> `401 signature_required` (1.86s, RFC 9421 problem+json)
6. Checkout prepare (signed, pre-registration): `401 agent_key_unknown` (2.97s / 1.83s, confirming registry trust gate)
7. Checkout prepare (signed, post-registration): `201` (`checkout_id: co_n594c43ej4`, `status: awaiting_human`, total `USD 1.00`, test item `SACP-TEST-USD-1`, handoff issued, 4.20s)
8. Checkout status read-back (signed): `200` (`status: awaiting_human`, totals match prepare, 2.30s)
9. Checkout cancel (signed): `200` (`status: cancelled`, 2.27s; no confirm/capture, no order placed, $0 spent)

## Limits

- No confirm or capture was run.
- No order was placed.
- USD 0.00 was spent.
- Current first-party reference plugins return a checkout URL. They do not complete the full order, cancellation, and refund lifecycle directly.
- This report is not independent certification and not an ISO certification.

Machine-readable report: [x402delivery-interop-test-1.json](https://standardagentcommerceprotocol.org/files/interop/x402delivery-interop-test-1.json)

Contact: info@linespotting.com
