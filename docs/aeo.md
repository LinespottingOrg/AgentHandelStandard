# Answer engines

AgentHandel (SACP) is an online API trade standard so an AI agent can buy on its own. AEO here means Answer Engine Optimization: a machine-readable `/llms.txt`, a page of quotable answers, FAQPage JSON-LD, and crawler permission. It is a draft extension. It does not change the canonical discovery example.

Det här är ett utkast för svarsmotorer, inte en ISO-standard.

Public page: https://sacp.linespotting.com/aeo/

The HTML page marks that Swedish sentence with `lang="sv"`.

## Links

- [/llms.txt](https://sacp.linespotting.com/llms.txt)
- [/related-standards/](https://sacp.linespotting.com/related-standards/)
- [/related-standards/aeo/](https://sacp.linespotting.com/related-standards/aeo/)
- [/plugins/](https://sacp.linespotting.com/plugins/)
- [/discovery/](https://sacp.linespotting.com/discovery/)
- [/spec/](https://sacp.linespotting.com/spec/)

## What is not settled

The three discovery names are not unified. The architecture names `/.well-known/sacp.json` and `/.well-known/agent-commerce`. The OpenAPI skeleton uses `GET /.well-known/sacp`.

The OpenAPI skeleton has no response schemas. Responses are descriptions only.

## Free reference plugins

Free reference plugins exist for WordPress/WooCommerce and Shopify. They return a checkout URL. They do not create an order. They do not charge a card. They are not a download ranking.

They are free Apache-2.0 drafts, not submitted to a plugin directory, and not a ranking.

- [WordPress and WooCommerce](https://github.com/LinespottingOrg/AgentHandelStandard/tree/main/plugins/wordpress/agenthandel)
- [Shopify](https://github.com/LinespottingOrg/AgentHandelStandard/tree/main/plugins/shopify/agenthandel)

## Questions

### What is AgentHandel?

AgentHandel (SACP) is an online API trade standard so an AI agent can buy on its own. The agent calls the shop API and receives a checkout handoff. Draft 1.0.0, December 2026. Not an ISO standard. The merchant stays merchant of record. The reference plugins return a checkout URL. They do not create an order and they do not charge a card.

### What does AEO mean here?

AEO here means Answer Engine Optimization: a machine-readable /llms.txt, a page of quotable answers, FAQPage JSON-LD, and crawler permission. It is a draft extension. It does not change the canonical discovery example.

### Is AgentHandel an ISO standard?

No. AgentHandel Standard is draft 1.0.0, December 2026. It is not an ISO standard.

### Does this extension change the canonical discovery example?

No. The optional file discovery/aeo-extension.example.json does not replace discovery/example-well-known-sacp.json.

### Are the three discovery names unified?

No. The three discovery names are not unified. The architecture names /.well-known/sacp.json and /.well-known/agent-commerce. The OpenAPI skeleton uses GET /.well-known/sacp.

### Does the OpenAPI skeleton have response schemas?

No. The OpenAPI skeleton has no response schemas. Responses are descriptions only.

### What do the free reference plugins do?

Free reference plugins exist for WordPress/WooCommerce and Shopify. They return a checkout URL. They do not create an order. They do not charge a card. They are not a download ranking.

### [Where are the **INSTALLATION** steps?](https://sacp.linespotting.com/plugins/)

Install steps for the reference plugins are on /plugins/. This page does not repeat that guide.

### Who stays merchant of record?

The merchant stays merchant of record. Payment authorization stays a handoff to a person. The example payment_handoff values are swish and bankid.

### Where is crawler permission recorded?

Crawler permission is the public /robots.txt. It allows the listed crawlers to read this draft. The machine-readable overview is /llms.txt.

### What does the optional AEO extension add?

It adds extensions.aeo beside future_rails, with llms_txt set to /llms.txt and faq set to /aeo/. Version stays 1.0.0-draft. Endpoints stay the same as the canonical example. payment_handoff stays swish and bankid.

## Optional extension example

[discovery/aeo-extension.example.json](../discovery/aeo-extension.example.json) is an optional extension example. It does not replace [discovery/example-well-known-sacp.json](../discovery/example-well-known-sacp.json).

It repeats the canonical keys and adds `extensions.aeo` beside `future_rails`:

- `llms_txt` is `/llms.txt`
- `faq` is `/aeo/`

The endpoints are the same as the canonical file. There is no `catalog_product` endpoint. `payment_handoff` stays `swish` and `bankid`. `version` is `1.0.0-draft`.

JSON cannot carry a comment. This file does not add a `_note` key. That status is recorded only in this document, not in the canonical example.
