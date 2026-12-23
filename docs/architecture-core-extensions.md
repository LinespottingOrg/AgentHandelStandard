# Global core and regional extensions

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

This note separates the global commerce core from regional extensions. It does not add a new wire version.

## Positioning

Implement once. Sell to every AI agent.

A merchant exposes one underlying commerce system. Protocol adapters can present that system as SACP and, where the merchant chooses, as other agent-commerce protocols such as UCP or ACP. SACP does not require a merchant to replace UCP or ACP.

## Global core

The global core is the set of capabilities any SACP shop needs so an agent can discover the shop and complete a purchase handoff without knowing the merchant's country:

- Product identifiers, including GTIN where the merchant has one
- Product catalog search and product read
- Pricing and currency
- Shipping quotes
- Checkout lifecycle (prepare, status, cancel, and confirm when advertised)
- Transaction authority (capability is not authority; a signed mandate is the authority record when advertised)

These map to the five published layers: discovery, catalog, shipping, handoff, and extensions.

## Regional extensions

Regional extensions stay optional and namespaced. A shop advertises only what it supports:

- National tax systems
- Local payment methods, for example Swish and IBAN/SEPA
- Local identity providers, for example BankID
- Regional delivery systems
- Local consumer law
- Regional compliance

A shop that omits a regional extension remains a global-core implementation if it meets the core schemas. An agent must not require Swish, BankID, or any other local rail unless the shop advertised it.

## Discovery

The shop publishes `/.well-known/sacp.json`. `payment_handoff` and `identity_handoff` list local methods. `extensions` carries optional regional or future rails. Unknown members are allowed so extensions do not break clients.

## Conformance

Level 1 checks the global core schemas. Regional rails are checked when advertised. See [conformance/README.md](../conformance/README.md) and [GOVERNANCE.md](../GOVERNANCE.md).

## Honest limit

Current first-party reference plugins return a checkout URL. They do not complete the full order, cancellation, and refund lifecycle directly. End-to-end interoperability has to be shown with the conformance suite and independent implementations listed on the implementations registry. International adoption is not yet established.
