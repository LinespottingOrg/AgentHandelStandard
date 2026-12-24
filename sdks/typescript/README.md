# SACP TypeScript SDK

Client SDK and merchant helpers for the Standard Agent Commerce Protocol open draft `1.5.0-draft` (Apache 2.0). SACP is an open draft. It is not an ISO standard.

**Implement once. Sell to every AI agent.**

A shop that publishes `/.well-known/sacp.json` and the REST profile can be called by any agent that speaks this draft. The merchant stays merchant of record. The API does not carry a card number or a private key.

## Install

This package lives in the SACP repository. It has no runtime dependencies. Node.js 20 or later supplies `fetch` and `crypto`.

```bash
cd sdks/typescript
npm install
npm test
```

## Quickstart

```ts
import { SacpClient, generateEd25519 } from "./dist/index.js";

const keys = generateEd25519();
const client = new SacpClient({
  origin: "https://shop.example.se",
  agentId: "agent:buyer-agent-7",
  agentName: "Example Buyer Agent",
  privateKey: keys.privateJwk,
});

const discovery = await client.discover();
const catalog = await client.getCatalog({ query: "trail running shoes" });
const quotes = await client.getShippingQuotes({
  items: [{ id: catalog.items[0].id, qty: 1 }],
  destination: { country: "SE" },
});
const handoff = await client.createHandoff({
  items: [{ id: catalog.items[0].id, qty: 1 }],
  shipping: { method: quotes.options[0].method, destination: { country: "SE" } },
  payment_handoff: discovery.payment_handoff?.[0] || "swish",
});
```

`createHandoff()` signs the request with RFC 9421 (`tag="sacp-1"`), sends `Idempotency-Key`, and declares `SACP-Agent-Phase: checkout`. A human handoff returns `status: awaiting_human` and a `handoff` object. The person completes payment with the merchant.

## Headers and authority

- `idempotencyKey()` wraps a UUID as a Structured Field String.
- `agentLaneHeaders()` sets `SACP-Agent-Id`, `SACP-Agent-Phase`, `SACP-Checkout-Mode` and `SACP-Version`.
- `mandateHeaders()` builds the `authority` object (`mandate`, `mandate_ref`, `approvals`). A valid signature identifies the agent. It is never authority to commit.
- `signRequest()` / `verifyRequest()` implement the REST profile signature base, `Content-Digest`, and the 300 second window.

## Merchant helpers

`sdks/typescript/src/merchant.ts` exports `discoveryDocument()`, `parseAgentLane()`, `requireCheckoutSignature()`, `IdempotencyStore`, `NonceStore`, `problemBody()` and `termsHash()`.

## Adapter interoperability with UCP and ACP

SACP keeps its own discovery, catalog, shipping and checkout calls. The architecture treats UCP and ACP as external adapters: a merchant or agent platform may map SACP fields onto those independently governed protocols. This SDK does not implement UCP or ACP message formats, and it does not claim that those protocols have adopted SACP.

## Spec sources

Field names, headers and endpoints follow:

- `openapi/sacp-v1.yaml`
- `schemas/discovery.schema.json`, `schemas/rest.schema.json`, `schemas/checkout-outcomes.schema.json`
- `docs/api.md`

Contact: info@linespotting.com
