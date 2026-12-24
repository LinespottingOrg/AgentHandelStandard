# Interop Test #1 protocol template

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

Use this template when two independent parties publish a verified interoperability run: a client and a shop. Do not publish a run that did not happen. Do not name an organization that did not participate.

## Parties

- Client organization:
- Client implementation name and version:
- Shop organization:
- Shop origin:
- SACP draft version advertised by the shop:
- Date (UTC):
- Conformance CLI version or git commit:

At least one party must be independent of LineSpotting AB for the run to count as independent interoperability. A run against a first-party reference shop is a reference run, not independent adoption.

## Log format

Publish one JSON log and one Markdown summary. Each step records:

```
{
  "step": 1,
  "name": "discovery",
  "request": { "method": "GET", "url": "https://shop.example/.well-known/sacp.json" },
  "response": { "status": 200, "body_sha256": "hex" },
  "schema": "discovery.schema.json",
  "result": "pass"
}
```

`result` is `pass`, `fail`, `skip`, or `warn`.

## Steps

1. Discovery: GET `/.well-known/sacp.json`. Validate against `schemas/discovery.schema.json`. Record advertised version, capabilities, endpoints, `payment_handoff`, and JWKS URI.
2. JWKS: GET the JWKS URI. Validate keys.
3. Catalog search: POST the advertised `catalog_search` path with `agent_phase` shopping. Validate `ProductList`.
4. Catalog product: GET one product id from the search. Validate `Product`, including price as a Money object.
5. Shipping: POST `shipping_quote` with destination country. Validate `ShippingQuoteResponse`.
6. Handoff: POST `checkout_prepare` with `agent_phase` checkout and `checkout_mode` human_handoff. If the shop requires a signature, sign the call. Validate the Checkout body. Record handoff type. Local rails such as Swish or IBAN are recorded only when advertised.
7. Status: GET the checkout status URL. Record status. Do not complete a live payment unless both parties agreed and no real customer is charged without consent.
8. Cancel or return path: if advertised, record cancel or `POST /returns`. A return request is not a money refund.
9. Attach the conformance CLI JSON and Markdown reports for the shop URL.

## Publication

- State whether the run is first-party reference or independent.
- State the highest conformance level claimed, using the names in GOVERNANCE.md.
- State known limits, including a checkout URL that does not complete order, cancellation, and refund.
- Contact: info@linespotting.com

International adoption is not yet established. One successful run is not adoption.
