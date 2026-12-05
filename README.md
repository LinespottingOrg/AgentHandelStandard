# AgentHandel Standard / SACP (Standard Agent Commerce Protocol)

AgentHandel (SACP) is an online API trade standard so an AI agent can buy on its own. The agent calls the shop API. A person does not have to browse the store.

**Goal**: The draft names negotiation, item collection, and purchase. Purchase is a checkout handoff for Swish, IBAN, card, or crypto. A shop may name another service. BankID is identity, not a payment. The API does not carry a card number or a private key. Draft 1.3.0. Not an ISO standard. Version 1.1.0 adds approved terms (intent binding) and an authority layer. Version 1.2.0 adds the declared agent lane and separates agentic shopping from agentic checkout. See the [changelog](CHANGELOG.md). The merchant stays merchant of record. The reference plugins return a checkout URL. They do not create an order and they do not charge a card.

## Status
- Research complete: no existing ISO standard covers agentic commerce protocols.
- Proposed as a New Work Item to ISO/TC 321 via SIS (draft in this repository; not yet submitted).
- The ten shop plugins are closed software. They are not in this repository. Each one costs 5 USD at https://agentictradestandard.org/plugins/ .
- This draft is licensed under the [Apache License 2.0](LICENSE). Version `1.3.0-draft`. Not an ISO standard. The plugins are not.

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

Live site: https://agentictradestandard.org

The public site is the static tree in `zite_deployment/`, deployed as the Cloudflare Worker `2026-12-02-sacp-linespotting` (Pages project quota on this account is full).

The canonical hostname is https://agentictradestandard.org. The Swedish edition is https://agenthandelstandard.se/sv/ (`agentictradestandard.org/sv/*` 301s there, path kept). `www.agentictradestandard.org`, `www.agenthandelstandard.se` and `sacp.linespotting.com` 301 GET and HEAD requests to the same path on the canonical host (the `sacp.linespotting.com` rule is a Cloudflare redirect rule in the linespotting.com zone). `agenttradestandard.org`, `agentictradestandard.com` and `www.agentictradestandard.com` 301 to the same path and query on `agentictradestandard.org` in `worker.js`. `standardagentcommerceprotocol.org` and its `www` host 301 to https://agentictradestandard.org/versions/ once attached as custom domains (see the commented routes in `wrangler.jsonc`). The Stripe webhook stays on `https://sacp.linespotting.com/api/stripe/webhook` and is not redirected. robots.txt does not disallow the old hosts.

### Machine-readable URLs

- `/.well-known/sacp.json`, `/.well-known/sacp`, and `/.well-known/agent-commerce` — specification discovery (JSON)
- `/openapi.yaml`, `/openapi.json` and `/openapi/sacp-v1.yaml` — OpenAPI 3.1 (`application/yaml`, `application/json`)
- `/schemas/*.schema.json` — JSON Schemas for the terms snapshot, checkout outcomes, mandate, approval (1.1.0), the agent lane (1.2.0), and REST bodies, problem details and discovery (1.3.0)
- `/llms.txt` — short index for language models
- `/sitemap.xml`, `/robots.txt`

Swedish and English pages are published side by side (`/sv/…`) with `hreflang`.

Contact: info@linespotting.com

## Tools and CI

- `VERSION` is the one place that states the current draft. `python tools/sync_version.py` writes it into the home pages and `worker.js`; `--check` reports drift.
- `python tools/build_site.py` adds the public name, FAQ, `/versions/` pages, navigation links, sitemap and `llms.txt` entries. It is idempotent. Frozen copies under `zite_deployment/versions/<version>/` are written once from the commit named in `tools/versions.json` and never rewritten.
- `python tools/check_site.py` (needs `pip install pyyaml jsonschema`) validates the JSON Schemas and examples, the OpenAPI document, the frozen copies against git, the HTML pages and every internal link.
- GitHub Actions runs both on every push and pull request (`.github/workflows/ci.yml`).
- Releases: every version has a git tag `v<version>` and a GitHub prerelease with SHA-256 checksums. See https://agentictradestandard.org/versions/ .

## Verification stamp service

Shops can order the **SACP Verification Stamp** (10 USD plus VAT) at https://agentictradestandard.org/verification/ : an automated conformance test, a 1 USD shopping check, a card payment check and a signed stamp valid 12 months. AI agents verify stamps at `https://agentictradestandard.org/api/verify/{stamp_id}` (Ed25519, keys at `/.well-known/jwks.json`). Free checker: `/check/`. Registry: `/registry/`. Rules: [docs/verification.md](docs/verification.md). Code: `verification/` (public name and canonical host in `verification/config.js`). Artwork: `art/`, `zite_deployment/stamps/`. Pilot: [pilots/miljosvampen/](pilots/miljosvampen/).
