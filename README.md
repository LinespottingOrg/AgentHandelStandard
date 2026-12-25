# Standard Agent Commerce Protocol (SACP)

The Standard Agent Commerce Protocol (SACP) is an online API trade standard so an AI agent can buy on its own. The agent calls the shop API. A person does not have to browse the store. The Swedish edition is called Agenthandelstandard.

Author: David Radszuweit, LineSpotting AB / 2026-12-15.

**Goal**: The draft names negotiation, item collection, and purchase. Purchase is a checkout handoff for Swish, IBAN, card, or crypto. A shop may name another service. BankID is identity, not a payment. The API does not carry a card number or a private key. Draft 1.5.0. Not an ISO standard. Version 1.1.0 adds approved terms (intent binding) and an authority layer. Version 1.2.0 adds the declared agent lane and separates agentic shopping from agentic checkout. Version 1.5.0 adds sandbox isolation, a returns lifecycle, landed cost, fulfillment tracking and an MCP binding. See the [changelog](CHANGELOG.md). The merchant stays merchant of record. The reference plugins return a checkout URL. They do not create an order and they do not charge a card. An optional POST /returns asks for goods to come back. It does not refund money. A money refund is a dispute on the order.

## Status
- Research complete: no existing ISO standard covers agentic commerce protocols.
- LineSpotting AB remains the author. SACP has been proposed as a New Work Item to ISO/TC 321 via SIS. It is an open draft and not an ISO standard.
- The ten shop plugins are closed software. They are not in this repository. Each one costs 10 USD per domain per year plus VAT at https://standardagentcommerceprotocol.org/plugins/ .
- This draft is licensed under the [Apache License 2.0](LICENSE). Version `1.5.0-draft`. Prepared by LineSpotting AB and proposed to ISO/TC 321 via SIS. Not an ISO standard. The plugins are not.

## Documents

- [The automated future](docs/article.md)
- [Approved terms (intent binding)](docs/intent-binding.md)
- [Authority and mandates](docs/authority.md) — capability is not authority; the [merchant checklist](docs/authority.md) is under Merchant verification checklist
- [REST profile](docs/api.md) — checkout states, including abandoned, split payments and disputes
- [MCP binding](docs/mcp-binding.md) — how a SACP store maps to MCP tools
- [Sandbox](sandbox/README.md) — paid PayPal-style test sandbox for `sandbox.standardagentcommerceprotocol.org`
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
- [Test shops](docs/test-shops.md) — live shops that advertise draft 1.5.0. Not part of the normative draft. The current draft is 1.5.0.
- [Governance](GOVERNANCE.md)
- [Contributing](CONTRIBUTING.md)
- [Security](SECURITY.md)
- [Standards alignment](STANDARDS_ALIGNMENT.md)
- [Conformance suite](conformance/README.md)
- [Implementations registry](implementations/registry.json)
- [x402delivery Interop Test #1 report](implementations/interop/x402delivery-interop-test-1.md)

## Hosted documentation

Live site: https://standardagentcommerceprotocol.org

The public site is the static tree in `zite_deployment/`, deployed as the Cloudflare Worker `2026-12-02-sacp-linespotting` (Pages project quota on this account is full). The paid sandbox is the Worker `sacp-sandbox` at https://sandbox.standardagentcommerceprotocol.org. Paid `#verify` checkout mints a 1-year `sacp_sbx` key on the registration status page. SACP is an open draft. It is not an ISO standard.

The canonical hostname is https://standardagentcommerceprotocol.org. The Swedish edition is https://agenthandelstandard.se/sv/. `standardagentcommerceprotocol.org/sv/*` 301s there when that Swedish page exists. `/sv/verification` 301s to `https://agenthandelstandard.se/verification/` because there is no `/sv/verification/` page. `/sv/about` 301s to `/sv/om/`, and `/sv/versions` 301s to `/sv/versioner/`. An English page with no Swedish copy, such as `/sv/aeo/`, 301s to that page on the Swedish host rather than to a missing `/sv/` path. These hosts 301 to the same path and query on `standardagentcommerceprotocol.org`: `agentictradestandard.org`, `www.agentictradestandard.org`, `agentictradestandard.com`, `www.agentictradestandard.com`, `agenttradestandard.org`, `www.agenttradestandard.org`, `www.standardagentcommerceprotocol.org`, `standardagentcommerceprotocol.com`, `www.standardagentcommerceprotocol.com`, and `sacp.linespotting.com`. `www.agenthandelstandard.se` 301s GET and HEAD to the Swedish host for `/verification/` and for a `/sv/` path that has a page, and to the canonical host otherwise. POST `/api/stripe/webhook` is not redirected on any host, so a webhook configured on `sacp.linespotting.com` or `agentictradestandard.org` still arrives. robots.txt does not disallow the old hosts.

### Machine-readable URLs

- `/.well-known/sacp.json` — primary specification discovery (JSON). `/.well-known/sacp` and `/.well-known/agent-commerce` are deprecated 1.x aliases.
- `/openapi.yaml`, `/openapi.json` and `/openapi/sacp-v1.yaml` — OpenAPI 3.1 (`application/yaml`, `application/json`)
- `/schemas/*.schema.json` — JSON Schemas for the terms snapshot, checkout outcomes, mandate, approval (1.1.0), the agent lane (1.2.0), and REST bodies, problem details and discovery (1.3.0)
- `/llms.txt` — short index for language models
- `/llms-full.txt` — longer factual summary of draft 1.5.0-draft
- `/sitemap.xml`, `/robots.txt`

Swedish and English pages are published side by side (`/sv/…`) with `hreflang`.

Contact: info@linespotting.com

## Verification mark

The mark is [`assets/mark/sacp-verification-mark.png`](assets/mark/sacp-verification-mark.png). [`assets/mark/mark.json`](assets/mark/mark.json) records its version and SHA-256. The version on the seal is the spec version's major.minor (`VERSION` is `1.5.0-draft`, so the seal is 1.5). Every spec version bump needs a new seal and an updated `mark.json`. `python tools/check_mark.py` fails when they differ. Alt text: SACP Verification Mark – Agentic Shopping Verification, open draft 1.5.

Since 2026-12-25 the 1.5 mark is a round badge with a transparent background. Two styles are published: Option B, the White & Navy Trust Seal (`assets/mark/sacp-round-badge-light*`, the default, also served under the `sacp-verification-mark*` names), and Option A, the Navy & Emerald Medallion (`assets/mark/sacp-round-badge-dark*`). `mark.json` lists both under `variants`, and customers pick a style at `/verification/#badge-style`. SACP is an open draft, 1.5.0-draft, Apache License 2.0.

## Tools and CI

- `VERSION` is the one place that states the current draft. `python tools/sync_version.py` writes it into the home pages and `worker.js`; `--check` reports drift. Every spec version bump needs a new seal and an updated `assets/mark/mark.json`.
- `python tools/build_site.py` adds the public name, FAQ, `/versions/` pages, navigation links, sitemap and `llms.txt` entries. It is idempotent. Frozen copies under `zite_deployment/versions/<version>/` are written once from the commit named in `tools/versions.json` and never rewritten.
- `python tools/check_site.py` (needs `pip install pyyaml jsonschema`) validates the JSON Schemas and examples, the OpenAPI document, the frozen copies against git, the HTML pages and every internal link.
- GitHub Actions runs both on every push and pull request (`.github/workflows/ci.yml`).
- Releases: every version has a git tag `v<version>` and a GitHub prerelease with SHA-256 checksums. See https://standardagentcommerceprotocol.org/versions/ .
