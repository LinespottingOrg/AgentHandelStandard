# Agent Trade Standard (SACP) / AgentHandel Standard

SACP stands for **Secure Agent Commerce Protocol** (renamed from "Swedish Agent Commerce Protocol" on 2026-12-05; the acronym is unchanged). International home: https://agenttradestandard.org. Swedish home, where the standard originated: https://agenthandelstandard.se.

AgentHandel (SACP) is an online API trade standard so an AI agent can buy on its own. The agent calls the shop API. A person does not have to browse the store.

**Goal**: The draft names negotiation, item collection, and purchase. Purchase is a checkout handoff for Swish, IBAN, card, or crypto. A shop may name another service. BankID is identity, not a payment. The API does not carry a card number or a private key. Draft 1.3.0. Not an ISO standard. Version 1.1.0 adds approved terms (intent binding) and an authority layer. Version 1.2.0 adds the declared agent lane and separates agentic shopping from agentic checkout. See the [changelog](CHANGELOG.md). The merchant stays merchant of record. The reference plugins return a checkout URL. They do not create an order and they do not charge a card.

## Status
- Research complete: no existing ISO standard covers agentic commerce protocols.
- Proposed as a New Work Item to ISO/TC 321 via SIS (draft in this repository; not yet submitted).
- The ten shop plugins are closed software. They are not in this repository. Each one costs 5 USD at https://agenthandelstandard.se/plugins/ .
- This draft is licensed under the [Apache License 2.0](LICENSE). Version `1.2.0-draft`. Not an ISO standard. The plugins are not.

## Documents

- [The automated future](docs/article.md)
- [Approved terms (intent binding)](docs/intent-binding.md)
- [Authority and mandates](docs/authority.md)
- [Agentic shopping and agentic checkout](docs/phases.md)
- [Changelog](CHANGELOG.md)
- [JSON Schemas](schemas/)
- [Examples](examples/)
- [NWIP Proposal for SIS](docs/nwip-proposal.md)
- [20-Year Architecture](docs/architecture.md)
- [OpenAPI 3.1](openapi/sacp-v1.yaml)
- [REST profile](docs/api.md)
- [Discovery Document Example](discovery/example-well-known-sacp.json)
- [AEO](docs/aeo.md)
- [Related standards](docs/related-standards/README.md)

## Hosted documentation

Live site: https://agenthandelstandard.se

The public site is the static tree in `zite_deployment/`, deployed as the Cloudflare Worker `2026-12-02-sacp-linespotting` (Pages project quota on this account is full).

The public hostname is https://agenthandelstandard.se. The Cloudflare zone is active on the Free plan. `www.agenthandelstandard.se` and `sacp.linespotting.com` 301 GET and HEAD requests to the same path on the apex. The Stripe webhook stays on `https://sacp.linespotting.com/api/stripe/webhook` and is not redirected. robots.txt does not disallow the old host.

### Machine-readable URLs

- `/.well-known/sacp.json`, `/.well-known/sacp`, and `/.well-known/agent-commerce` — specification discovery (JSON)
- `/openapi.yaml`, `/openapi.json` and `/openapi/sacp-v1.yaml` — OpenAPI 3.1 (`application/yaml`, `application/json`)
- `/schemas/*.schema.json` — JSON Schemas for the terms snapshot, checkout outcomes, mandate, approval (1.1.0), the agent lane (1.2.0), and REST bodies, problem details and discovery (1.3.0)
- `/llms.txt` — short index for language models
- `/sitemap.xml`, `/robots.txt`

Swedish and English pages are published side by side (`/sv/…`) with `hreflang`.

Contact: info@linespotting.com

## Verification (Agent Trade Standard)

Shops can buy the **SACP Verification Stamp** (10 USD plus VAT) at https://agenttradestandard.org/verification/ : an automated conformance test, a 1 USD shopping check, a card payment check and a signed stamp valid 12 months. AI agents verify stamps at `https://agenttradestandard.org/api/verify/{stamp_id}` (Ed25519, keys at `/.well-known/jwks.json`). Free checker: https://agenttradestandard.org/check/ . Registry: https://agenttradestandard.org/registry/ . Rules: [docs/verification.md](docs/verification.md). Code: `verification/`. Artwork: `art/`, `zite_deployment/stamps/`. Pilot: [pilots/miljosvampen/](pilots/miljosvampen/).
