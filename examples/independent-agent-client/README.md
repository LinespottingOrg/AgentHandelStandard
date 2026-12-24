# Independent AI shopping agent demo

This folder is a runnable reference. Company A is a fictional independent agent. Company B is a local mock SACP merchant. They share no custom integration beyond the Standard Agent Commerce Protocol open draft `1.5.0-draft` (Apache 2.0). SACP is an open draft. It is not an ISO standard.

## What the demo does

1. Reads `/.well-known/sacp.json`
2. Searches the catalog
3. Asks for a shipping quote
4. Calls `POST /checkout/prepare` and receives a human handoff (`awaiting_human`)
5. Polls `GET /checkout/{checkout_id}` after a **demo-only** route that simulates the person completing payment with the merchant
6. Reads optional fulfillment (`orders.fulfillment`)
7. Calls `POST /returns` for a goods-return request. That call does not refund money
8. Reads the dispute resource for a refund (`payments.disputes`) after a **demo-only** merchant record
9. Cancels a second checkout with `POST /checkout/{checkout_id}/cancel`

The draft separates handoff from post-checkout lifecycle:

- Purchase in this draft is a checkout handoff. Confirm is optional and only for autonomous checkout.
- Order status after a human handoff is read with GET or a webhook. The everyday word "completed" means `confirmed`.
- `POST /returns` records goods coming back. A money refund is the dispute resource.

The `/_demo/*` routes are local test fixtures. They are not SACP endpoints.

## Run

Build the TypeScript SDK first, then start the demo:

```bash
cd sdks/typescript && npm install && npm run build
cd ../../examples/independent-agent-client
node run.mjs
node --test test/*.test.mjs
```

Read-only live check against a shop origin (discovery and catalog only, no order):

```bash
node run.mjs --live https://shop.example
```

A live response is not a certificate and is not a claim of adoption.

Contact: info@linespotting.com
