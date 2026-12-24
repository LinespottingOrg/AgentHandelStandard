# Standards alignment

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard, not a W3C standard, and not a claim that the bodies below have adopted SACP.

This note records how the draft aligns with or reuses existing standards. Alignment is not endorsement.

Positioning: **Implement once. Sell to every AI agent.**

A merchant can keep one underlying commerce system and expose it through adapters. SACP is designed so a merchant can add a SACP adapter beside UCP or ACP adapters rather than replacing those protocols.

## GS1 / GTIN

Catalog product records may carry `gtin`. GTIN is the GS1 identifier for a trade item. SACP does not replace GS1. It reuses GTIN so agents can match the same product across shops.

## OAuth 2.0 / 2.1

SACP checkout authority is a signed mandate, not an OAuth access token. A merchant or agent platform may still use OAuth 2.0 or 2.1 to authorize software that later presents a SACP mandate. The draft does not define an OAuth authorization server.

## OpenID Connect

OpenID Connect can identify a person to a merchant or wallet. SACP identity handoff currently names methods such as BankID as shop-advertised identity, not as a replacement for OpenID Connect. The draft does not require OpenID Connect.

## WebAuthn / FIDO

WebAuthn and FIDO authenticators can provide strong authentication for a person who approves a mandate or a payment. SACP does not specify a WebAuthn ceremony. A shop may use WebAuthn behind its own consent page.

## ISO 20022

ISO 20022 is a financial messaging standard used by banks and market infrastructures. SACP checkout is a handoff URL or an advertised autonomous confirm. The draft does not emit ISO 20022 messages. Where a bank or PSP settles funds, ISO 20022 may apply in that institution's systems. That is outside the SACP API.

## OpenAPI 3.1

The REST profile is published as OpenAPI 3.1 at `openapi/sacp-v1.yaml`. OpenAPI is the API definition format for this draft.

## JSON Schema

Request and response bodies are validated with JSON Schema. Schemas live in `schemas/`. The conformance CLI checks live responses and versioned vectors against those schemas.

## MCP

SACP publishes an MCP binding so a store can be reached as tools. MCP is agent tool connectivity. It is not a checkout protocol. See [docs/mcp-binding.md](docs/mcp-binding.md).

## AP2

AP2 describes payment authorization concepts for agent payments. SACP separates capability from authority and uses signed mandates, limits, and human handoff. SACP does not claim to implement AP2. The shared idea is that an agent that can call an API still needs authority to commit a payment.

## UCP and ACP

UCP and ACP are separate agent-commerce protocols from other publishers. SACP is not affiliated with those publishers. Adapter interoperability means a merchant can expose one catalog, quote, and checkout system through more than one protocol adapter. This repository does not publish a certified UCP or ACP adapter.

## Related pages

- [docs/related-standards/protocols.md](docs/related-standards/protocols.md)
- [docs/architecture-core-extensions.md](docs/architecture-core-extensions.md)
- [GOVERNANCE.md](GOVERNANCE.md)
