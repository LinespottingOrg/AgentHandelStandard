# Changelog

What changed in each version of the AgentHandel Standard (SACP).

## 1.1.0-draft · 2026-12-04

Minor version. Additive. Every new field is optional. A shop that does not advertise the new capabilities behaves as in 1.0.0.

- Added [approved terms (intent binding)](https://agenthandelstandard.se/intent-binding/): a hashed terms snapshot, a re-quote at checkout, a tolerance policy that defaults to zero for price increases, the `terms_changed` answer with a diff, and a rule that the customer confirmation shows exactly the bound terms.
- Added the [authority layer](https://agenthandelstandard.se/authority/): a signed mandate that separates capability from authority, delegation, scope and spend limits, an approval matrix with named approvers, approval evidence bound to the terms hash, policy-bound execution, revocation, an audit trail, and the levels `consumer` and `enterprise`. Compatible with any external authority or governance provider.
- Added JSON Schemas under [`/schemas/`](https://agenthandelstandard.se/schemas/terms-snapshot.schema.json) and examples under `/files/example-*.json`.
- Changed `POST /checkout/prepare` in the OpenAPI skeleton: optional `approved_terms` and `authority` in the request, and the answers 403, 409 and 428.
- Changed the discovery example: capabilities `terms.binding` and `authority.mandate`, and the extensions `terms_binding` and `authority`.
- Added answers to [the FAQ](https://agenthandelstandard.se/aeo/#price-change-before-checkout).

## 1.0.0-draft · 2026-12-02

First public draft. Catalog search, shipping quotes, negotiation, item collection and the purchase handoff. On 2026-12-03 the text named negotiation, item collection and purchase without a version change.
