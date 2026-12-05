# Changelog

What changed in each version of the AgentHandel Standard (SACP).

## 2026-12-05 · verification stamp service

No protocol change. Shops behave exactly as in 1.3.0-draft.

- Added the [SACP Verification Stamp](https://agentictradestandard.org/verification/) (10 USD plus VAT): an automated conformance test, a 1 USD shopping check and a card payment check, a signed record, and a stamp with id, version, levels, date and 12 months expiry. Rules in [docs/verification.md](docs/verification.md). It replaces the 5 USD AgentHandel Verification Mark; certificates already issued (AH-…) stay checkable at /verify/.
- Added signed stamp verification for AI agents (`/api/verify`, `/api/revocations`, `/.well-known/jwks.json`), a free checker (`/check/`), a registry of verified shops (`/registry/`), a live badge that turns grey when a stamp expires or is revoked, and an [OpenAPI document](https://agentictradestandard.org/openapi/sacp-verification-v1.yaml) for them.
- Added the Verification Terms, the Stamp Licence (EULA) and the Privacy Notice, version 2026-12-05.
- Stamp and banner artwork in 34 languages under https://agentictradestandard.org/stamps/ .

## 1.3.0-draft · 2026-12-05

Minor version. Additive. A shop that does not advertise `rest.profile` behaves as in 1.2.0. One field is deprecated, none is removed.

- The canonical home is now https://agentictradestandard.org. The Swedish pages stay on https://agenthandelstandard.se/sv/. Alias domains redirect with a 301 and keep the path.
- Changed the English long name of SACP from "Swedish Agent Commerce Protocol" to "Standard Agent Commerce Protocol" (2026-12-05). The acronym SACP, the Swedish name Agenthandelstandard, all URLs and file names, and the protocol itself are unchanged.
- Added the [REST profile](https://agentictradestandard.org/api/): transport and TLS, versioning and deprecation, HTTP Message Signatures (RFC 9421) with key discovery through JWKS and a replay defence, `Idempotency-Key`, RFC 9457 problem+json errors with an [error code registry](https://agentictradestandard.org/api/#error-registry), cursor pagination, rate-limit headers, ETag with `If-Match`, formats for money, time and country, signed webhooks, security and privacy rules, and the conformance levels `rest-core`, `rest-checkout` and `rest-enterprise`.
- Added the OpenAPI 3.1 document [`/openapi.yaml`](https://agentictradestandard.org/openapi.yaml) and [`/openapi.json`](https://agentictradestandard.org/openapi.json), with request and response schemas, security schemes, error responses and webhooks. It replaces the skeleton and is also served at `/openapi/sacp-v1.yaml`. It passes `redocly lint` with no warnings.
- Added three checkout calls and the checkout resource: `GET /checkout/{checkout_id}`, `POST /checkout/{checkout_id}/confirm` (autonomous checkout only) and `POST /checkout/{checkout_id}/cancel`, with the states `awaiting_human`, `ready_to_confirm`, `confirmed`, `expired`, `cancelled` and `failed`.
- Added JSON Schemas [`rest.schema.json`](https://agentictradestandard.org/schemas/rest.schema.json), [`problem.schema.json`](https://agentictradestandard.org/schemas/problem.schema.json) and [`discovery.schema.json`](https://agentictradestandard.org/schemas/discovery.schema.json), the [error registry](https://agentictradestandard.org/files/sacp-error-registry.json) and signature test vectors.
- Changed the error bodies of 1.1.0 and 1.2.0: they are now also `application/problem+json` and carry `type`, `title` and `status`. Every existing member stays.
- Changed `POST /checkout/prepare`: the answer carries `checkout_id` and `status`, and `handoff` is present only for `human_handoff`.
- Deprecated a plain number as `max_price` in catalog search. Use a money object with a decimal-string amount and an ISO 4217 currency.
- Changed the discovery example: capabilities `checkout.status` and `rest.profile`, the extension `extensions.rest`, and the endpoints for status, cancel and keys.
- Added answers to [the FAQ](https://agentictradestandard.org/aeo/#how-agent-authenticates).
- Added from community feedback: [standing mandates and batch approval](https://agentictradestandard.org/authority/#standing-mandates), with limits per order, per day, per supplier and per category, escalation to `human_handoff` outside the policy, exception-only review and a per-mandate audit log. New optional mandate member `standing`, new reason `outside_standing_policy`, new capability `authority.standing`.
- Added from community feedback: the [agent reference](https://agentictradestandard.org/api/#agent-reference) (`key_id`, `mandate_id`, `checkout_id`, `ref`) as a critical data element. It is required on every checkout answer, order and webhook event, in the schemas and the OpenAPI document, and must be kept through settlement and reconciliation (requirement `C-5`).
- Added from community feedback: [agent behaviour typologies](https://agentictradestandard.org/phases/#agent-typologies). Fraud and AML monitoring should score declared agent traffic against agent-specific baselines, per mandate and per agent key. The signals a shop can pass to PSP or bank screening are listed.
- Added from community feedback: [the mandate as a signed, scoped, expiring token](https://agentictradestandard.org/authority/#signed-token), verified through JWKS and bound to the agent key.
- Added from community feedback: [discovery first](https://agentictradestandard.org/phases/#discovery-first). A shop can implement the shopping phase alone and claim `rest-core`.
- Fixed in the site review: the Content-Security-Policy no longer lists a hash for each JSON-LD block (a data block is never executed, so the hashes were not needed), which keeps the header well under the 2000-character limit of the host. The pages that listed Verification mark twice in the menu no longer do.

## 1.2.0-draft · 2026-12-04

Minor version. Additive. Every new field is optional. A shop that does not advertise `agent.lane` behaves as in 1.1.0.

- Added [agentic shopping and agentic checkout](https://agentictradestandard.org/phases/): a declared, machine-readable agent lane. Every request carries `agent_phase` (`shopping` or `checkout`) and, at checkout, `checkout_mode` (`human_handoff` or `autonomous`).
- Shopping (discovery, browsing, comparison, cart building, recommendation) creates no financial obligation and requires identification and rate limits. Checkout (executing or initiating a payment or an order commitment) requires intent binding, authority where advertised, and fraud and risk signals labelled separately from shopping.
- Merchants' fraud teams should label and score the two phases separately. A shopping volume is not by itself a checkout risk. A missing or mismatched phase is itself a risk signal.
- Added JSON Schemas [`agent-lane.schema.json`](https://agentictradestandard.org/schemas/agent-lane.schema.json) and [`agent-lane-outcomes.schema.json`](https://agentictradestandard.org/schemas/agent-lane-outcomes.schema.json), and the answers 400, 403 and 429 for phase and rate-limit errors.
- Changed the discovery example: capability `agent.lane` and the extension `agent_lane`. Autonomous checkout is a separate, optional capability, `checkout.autonomous`.
- Added answers to [the FAQ](https://agentictradestandard.org/aeo/#shopping-vs-checkout).

## 1.1.0-draft · 2026-12-04

Minor version. Additive. Every new field is optional. A shop that does not advertise the new capabilities behaves as in 1.0.0.

- Added [approved terms (intent binding)](https://agentictradestandard.org/intent-binding/): a hashed terms snapshot, a re-quote at checkout, a tolerance policy that defaults to zero for price increases, the `terms_changed` answer with a diff, and a rule that the customer confirmation shows exactly the bound terms.
- Added the [authority layer](https://agentictradestandard.org/authority/): a signed mandate that separates capability from authority, delegation, scope and spend limits, an approval matrix with named approvers, approval evidence bound to the terms hash, policy-bound execution, revocation, an audit trail, and the levels `consumer` and `enterprise`. Compatible with any external authority or governance provider.
- Added JSON Schemas under [`/schemas/`](https://agentictradestandard.org/schemas/terms-snapshot.schema.json) and examples under `/files/example-*.json`.
- Changed `POST /checkout/prepare` in the OpenAPI skeleton: optional `approved_terms` and `authority` in the request, and the answers 403, 409 and 428.
- Changed the discovery example: capabilities `terms.binding` and `authority.mandate`, and the extensions `terms_binding` and `authority`.
- Added answers to [the FAQ](https://agentictradestandard.org/aeo/#price-change-before-checkout).

## 1.0.0-draft · 2026-12-02

First public draft. Catalog search, shipping quotes, negotiation, item collection and the purchase handoff. On 2026-12-03 the text named negotiation, item collection and purchase without a version change.
