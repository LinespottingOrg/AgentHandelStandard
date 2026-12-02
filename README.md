# AgentHandel Standard / SACP (Swedish Agent Commerce Protocol)

AgentHandel (SACP) is an online API trade standard so an AI agent can buy on its own. The agent calls the shop API. A person does not have to browse the store.

**Goal**: The agent finds the product, checks stock, price, and shipping, and receives a checkout handoff for Swish or BankID. Draft 1.0.0. Not an ISO standard. The merchant stays merchant of record. The reference plugins return a checkout URL. They do not create an order and they do not charge a card.

## Status
- Research complete: no existing ISO standard covers agentic commerce protocols.
- Proposed as a New Work Item to ISO/TC 321 via SIS (draft in this repository; not yet submitted).
- The ten shop plugins are closed software. They are not in this repository. Each one costs 5 USD at https://sacp.linespotting.com/plugins/ .
- This draft is licensed under the [Apache License 2.0](LICENSE). Version `1.0.0-draft`. Not an ISO standard. The plugins are not.

## Documents

- [The automated future](docs/article.md)
- [NWIP Proposal for SIS](docs/nwip-proposal.md)
- [20-Year Architecture](docs/architecture.md)
- [OpenAPI Skeleton](openapi/sacp-v1.yaml)
- [Discovery Document Example](discovery/example-well-known-sacp.json)
- [AEO](docs/aeo.md)
- [Related standards](docs/related-standards/README.md)

## Hosted documentation

Live site: https://sacp.linespotting.com

The public site is the static tree in `zite_deployment/`, deployed as the Cloudflare Worker `2026-12-02-sacp-linespotting` (Pages project quota on this account is full).

The intended public hostname is https://agenthandelstandard.se (registered at Strato, 2026-12-02). Until that domain’s nameservers are delegated to Cloudflare, **canonical URLs, the sitemap, robots.txt and Open Graph URLs stay on https://sacp.linespotting.com**. The `.se` zone currently still uses Strato nameservers and serves a registrar parking page, so making it the canonical host now would send crawlers and social previews to the wrong site.

### DNS at Strato (needed before `.se` can be canonical)

A Cloudflare zone for `agenthandelstandard.se` already exists on the LineSpotting account (status: pending). Worker custom domains for `agenthandelstandard.se` and `www.agenthandelstandard.se` are already attached. In the Strato control panel, change the domain’s nameservers from the current Strato pair (`docks13.rzone.de`, `shades02.rzone.de`) to:

- `arely.ns.cloudflare.com`
- `matias.ns.cloudflare.com`

Do not leave the apex pointing at Strato’s parking address (`217.160.0.75`). After Cloudflare shows the zone as active and HTTPS works on the `.se` host, switch the site’s canonicals, sitemap, robots.txt, `og:url`, JSON-LD, `llms.txt` and well-known URLs to `https://agenthandelstandard.se` and redeploy. Then add (or confirm) a 301 from `www.agenthandelstandard.se` to the apex — the Worker includes this redirect, and a Cloudflare Redirect Rule is a useful backup for requests served purely as static assets.

### Machine-readable URLs

- `/.well-known/sacp.json`, `/.well-known/sacp`, and `/.well-known/agent-commerce` — specification discovery (JSON)
- `/openapi/sacp-v1.yaml` — OpenAPI 3.1 skeleton (`application/yaml`)
- `/llms.txt` — short index for language models
- `/sitemap.xml`, `/robots.txt`

Swedish and English pages are published side by side (`/sv/…`) with `hreflang`.

Contact: info@linespotting.com
