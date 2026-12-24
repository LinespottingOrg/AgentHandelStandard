# Changelog

What changed in each version of the Standard Agent Commerce Protocol (SACP).

## Site note · 2026-12-24

Not a new version number. The living draft stays 1.5.0-draft. Frozen snapshots are not rewritten.

- Independent agent client x402delivery (Script Master Labs, Timothy Walton) is listed with Interop Test #1 PASS on 2026-12-24. checkout_id co_n594c43ej4. The shops tested are first-party LineSpotting AB reference shops. SACP is an open Apache License 2.0 draft. It is not an ISO standard. International adoption is not yet established.
- Independent third-party experimental adapter CommerceGov SACP adapter (vermanthegreat/commercegov-sacp, Nikola Milic) is listed on 2026-12-24. The listing is experimental. It is not a conformance pass, not an Interop Test #1 pass, and not an ISO standard.
- JSON POST to plugin checkout and verification checkout returns HTTP 415 problem JSON. Form POST checkout is unchanged.
- Living pages added: /security/, /conformance/, and /versions/1.5.0-draft/. SACP remains an open Apache License 2.0 draft. It is not an ISO standard.

## Site note · 2026-12-23

Not a new version number. The living draft stays 1.5.0-draft. Frozen snapshots are not rewritten.

- Living Verification Mark and shop plugin pricing copy now states 10 USD per domain per year plus VAT. The Swedish edition states 10 USD per domän och år plus moms. Stripe and PayPal charge amounts are unchanged. SACP is an open Apache License 2.0 draft prepared by LineSpotting AB and proposed to ISO/TC 321 via SIS. It is not an ISO standard.

## Site note · 2026-12-22

Not a new version number. The living draft stays 1.5.0-draft. Frozen snapshots are not rewritten.

- The hosted sandbox persists agent keys, checkouts, returns, disputes, webhooks and nonces in a SQLite Durable Object so signed multi-request flows stay consistent across Cloudflare isolates.
- `POST /conformance/run` against `https://sandbox.standardagentcommerceprotocol.org` or the Worker's own origin runs in-process. External merchant targets still use `fetch()`.
- Paid `#verify` checkout (10 USD/domain/year) mints a 1-year `sacp_sbx.<payload>.<sig>` Sandbox Access API Key on the registration status page. The signing secret is not shown.

## 1.5.0-draft · 2026-12-22

Minor version. Additive. A shop that does not advertise the new capabilities behaves as in 1.4.0. Nothing is removed. LineSpotting AB remains the author. SACP has been proposed as a New Work Item to ISO/TC 321 via SIS. This is an open Apache License 2.0 draft. It is not an ISO standard.

- Formal sandbox mode. Discovery MAY carry `environment` (`production` or `sandbox`). Sandbox JWKS keys are separate. A production merchant MUST reject them. Sandbox endpoints MAY honour `X-SACP-Sandbox-Scenario`. The hosted sandbox at `sandbox.standardagentcommerceprotocol.org` keeps discovery public and requires a paid Sandbox Access API Key for merchant, agent, webhook and conformance calls. A missing or invalid key is 402 `sandbox_access_required`.
- Returns lifecycle. `GET /returns/{return_id}` and statuses `requested`, `approved`, `in_transit`, `received`, `refunded`, `rejected`. A second return of the same order item is 409 `return_quantity_exceeded`. This closes the duplicate-return defect recorded with the independent returns check.
- Discovery paths unified. Primary path `/.well-known/sacp.json`. `/.well-known/agent-commerce` and `/.well-known/sacp` are deprecated 1.x aliases. The canonical discovery example includes `catalog_product`.
- Optional landed-cost fields `duties_minor`, `import_tax_minor`, `incoterm`, `hs_code`, `country_of_origin`. Restricted destinations answer 422 `destination_restricted`.
- Optional read-only `GET /orders/{order_id}/fulfillment` and webhook `fulfillment.updated`.
- Optional ODR evidence bundle linking `terms_hash`, `mandate_id`, `approval_id`, the RFC 9421 signature digest, and return or fulfillment records (ISO 32122 alignment).
- MCP binding profile and a zero-dependency reference adapter.

## Site note · 2026-12-16

Not a new version number. The living draft stays 1.5.0-draft. Frozen snapshots are not rewritten.

- An upgrade of the advertised draft requires the verification payment for that draft and a passed test of the shop flow. Each later draft requires both again. A payment or a passed test for an older draft does not cover the next draft. The test reads discovery, searches the catalog, and checks that an unsigned goods-return is refused. It does not place an order and does not sign a checkout. Writing a newer version into discovery without both is not an upgrade. See [versioning](https://standardagentcommerceprotocol.org/api/#versioning).
- The public answers that name the current draft now say 1.5.0. The test-shop line says the same. Frozen snapshots stay on their own draft.

## Site note · 2026-12-15

Not a new version number. The living draft stays 1.5.0-draft. Frozen snapshots are not rewritten.

- The specification header names the author: David Radszuweit, LineSpotting AB / 2026-12-15. LineSpotting AB remains the publisher. This is an open draft. It is not an ISO standard.
- The [governed change](https://standardagentcommerceprotocol.org/architecture/#governed-change) note names an experimental external adapter, `https://github.com/vermanthegreat/commercegov-sacp`. It can submit a terms hash for review correlation and read that proposal's evidence back. It does not check out, issue authority, execute a write, or verify a merchant read-back. A review record for that hash is not an order, a payment, or a shop verification badge. The adapter is not a conformance claim and is not part of this draft.
- A product may set [`offer_kind`](https://standardagentcommerceprotocol.org/api/#offer-kinds) to `item`, `service`, or `hotel`. Absent means `item`, so a current catalog stays valid. A service and a hotel are not parcels. When the basket has no item, the agent omits the shipping quote. A hotel may carry an optional `stay`. A stay is not a reservation. Checkout remains a handoff to a person.

## 1.4.0-draft · 2026-12-10

Minor version. Additive. A shop that does not advertise the new capabilities behaves as in 1.3.0. Nothing is removed. LineSpotting AB remains the author. This is an open draft. It is not an ISO standard.

- The worked shoe snapshot now includes `settlement_currency`, so its canonical hash is `sha256:27f22913e47635f4d25879700d1b110bcce54564ca7b63074031dcc7a4c1f441`. The signature test vector `example-signed-request.json` stays the 1.3.0-draft body and keeps the previous hash.
- Added settlement on a bound quote. Every terms snapshot states `settlement_currency`. When that differs from the quote `currency`, or when settlement is in a crypto asset, the snapshot carries an `fx` rate with source, timestamp and `slippage_tolerance_bps` (default 0). A move outside that tolerance is 409 `rate_changed`. A currency-code change stays never tolerated. See [approved terms](https://standardagentcommerceprotocol.org/intent-binding/).
- Added the checkout state `abandoned`, reachable only from `awaiting_human`. It is not `cancelled` and not `expired`. The everyday word "completed" means `confirmed`. A later settlement failure is a [dispute](https://standardagentcommerceprotocol.org/api/#disputes), not a new checkout state. Webhook event `checkout.abandoned`. The `handoff` object carries `expires_at` and `status_url`.
- Added split payments (`checkout.split_payments`). `payment_splits[]` is accepted on `POST /checkout/prepare` and returned on the checkout resource. One order may have several payers. Amounts sum to the settlement total. The checkout is not `confirmed` until every required split is complete. No silent partial capture unless the shop also advertises `checkout.partial_capture`.
- Added refunds and disputes (`payments.disputes`). `GET /payments/disputes` and `GET /payments/disputes/{dispute_id}` carry `order_id` and `agent_reference` unchanged (`C-5`). Optional webhooks `dispute.opened`, `dispute.updated` and `refund.created`. The API still carries no card number and no private key.
- The goods-return call `POST /returns` stays. It still does not refund money, does not change the checkout, and does not decide a statutory right of withdrawal. A money refund is the dispute resource.
- Clarified the existing authority layer. No second mandate model. A merchant checklist and a covered-versus-denied example are on [authority](https://standardagentcommerceprotocol.org/authority/#merchant-checklist). `scope.currencies` is checked against `settlement_currency`.

## Site note · 2026-12-09

Not a new version number. On this date the live 1.3.0-draft gained one additive call. The frozen snapshot is not rewritten.

- The [architecture](https://standardagentcommerceprotocol.org/architecture/#proposed-parts) now records SACP as a proposed umbrella. The part names are a map, not normative substandards. MCP, A2A, UCP, ACP, and AP2 stay external adapters. The published long name stays Standard Agent Commerce Protocol.
- The [governed change](https://standardagentcommerceprotocol.org/architecture/#governed-change) note records a proposed catalog pattern: six states, and the gates policy, authority, execution, and verification. Admission is not approval. Review does not write to the merchant. Approval is not verification. No new operation is added.
- The same note now records field-level approval, read-back verification, product-level revert, and purchase and refund as separate decisions. A completed write is not verification. A maximum per purchase is not a total budget.
- The same note now records member type separate from role, an account limit that caps saved agent limits, one refund per completed capture, and separate finance and legal checks. Setting a limit or approving a decision does not move money.
- The same note now records that a role alone opens nothing, and that a supplier may propose only on assigned products and see only that supplier's own proposals. Propose, review, and approve stay separate.
- The same note now records three permission bands, price approval only for a person, an agent with no sign-in of its own, and an automatic-approval ladder. The effective limit is the lower of the account limit and the saved agent limit. Approval does not pay.
- The same note now records that an approved purchase is not executed. Apply is a separate act for that exact amount and keeps the person's confirmation in the words they typed. Policy never applies a payment.
- The same note now records that Apply started is not verified. The buyer approves at the provider before capture. The authorized destination is binding. If no payment occurred, the decision can be closed without recording a payment.
- The same note now records a read-only audit window. Partial results are not the whole set. A source that was not read is named. Unavailable is not zero. A successful provider write, an unknown outcome, and a verified write are three different facts.
- The [recognition path](https://standardagentcommerceprotocol.org/architecture/#recognition-path) records the chosen route. An independent body develops the standard, then seeks recognition. That body does not exist yet. LineSpotting AB remains the author. SACP has been proposed as a New Work Item to ISO/TC 321 via SIS. It is an open draft and not an ISO standard. This draft is not an internationally recognised standard.
- The same note now records that an overview of every shop is read-only, that Apply is the only act at the approved stage, that a refund may be capped as a share of one completed capture, and that a test account does not capture live funds.
- The same note now records that a shops list does not hold the decisions, that a product queue and a governed-decision count are different objects, and that drift outside the active catalog is not zero. A last-sync time is not verification.
- The same note now records that a proposal channel and a control plane are different addresses. An unauthenticated refusal is not a proposal. No change is recorded.
- The same note now names one external example. Its proposal channel is `https://mcp.commercegov.io/mcp`. Its control plane is `https://app.commercegov.io`. Those addresses are not endpoints of this draft.
- Correction (2026-12-09): the recognition path no longer says nothing has been filed. LineSpotting AB remains the author. SACP has been proposed as a New Work Item to ISO/TC 321 via SIS. It is an open draft and not an ISO standard.
- The live draft adds `POST /returns` (`createReturn`). The shop assigns `return_id`. The body is a `checkout_id` and lines with `id`, `qty` and `reason`. The answer is `awaiting_human` and a merchant handoff URL. The capability is `returns.create`. The call does not refund money, does not change the checkout, and does not decide a statutory right of withdrawal. A money refund remains undefined. The frozen 1.3.0-draft snapshot is not rewritten.

## 1.3.0-draft · 2026-12-05

Minor version. Additive. A shop that does not advertise `rest.profile` behaves as in 1.2.0. One field is deprecated, none is removed.

- The canonical home is https://standardagentcommerceprotocol.org (2026-12-05). `agentictradestandard.org` and the other alias hosts 301 to the same path and query. POST `/api/stripe/webhook` is not redirected. The Swedish pages stay on https://agenthandelstandard.se/sv/.
- Changed the English long name of SACP from "Swedish Agent Commerce Protocol" to "Standard Agent Commerce Protocol" (2026-12-05). The acronym SACP, the Swedish name Agenthandelstandard, all URLs and file names, and the protocol itself are unchanged.
- Added the [REST profile](https://standardagentcommerceprotocol.org/api/): transport and TLS, versioning and deprecation, HTTP Message Signatures (RFC 9421) with key discovery through JWKS and a replay defence, `Idempotency-Key`, RFC 9457 problem+json errors with an [error code registry](https://standardagentcommerceprotocol.org/api/#error-registry), cursor pagination, rate-limit headers, ETag with `If-Match`, formats for money, time and country, signed webhooks, security and privacy rules, and the conformance levels `rest-core`, `rest-checkout` and `rest-enterprise`.
- Added the OpenAPI 3.1 document [`/openapi.yaml`](https://standardagentcommerceprotocol.org/openapi.yaml) and [`/openapi.json`](https://standardagentcommerceprotocol.org/openapi.json), with request and response schemas, security schemes, error responses and webhooks. It replaces the skeleton and is also served at `/openapi/sacp-v1.yaml`. It passes `redocly lint` with no warnings.
- Added three checkout calls and the checkout resource: `GET /checkout/{checkout_id}`, `POST /checkout/{checkout_id}/confirm` (autonomous checkout only) and `POST /checkout/{checkout_id}/cancel`, with the states `awaiting_human`, `ready_to_confirm`, `confirmed`, `expired`, `cancelled` and `failed`.
- Added JSON Schemas [`rest.schema.json`](https://standardagentcommerceprotocol.org/schemas/rest.schema.json), [`problem.schema.json`](https://standardagentcommerceprotocol.org/schemas/problem.schema.json) and [`discovery.schema.json`](https://standardagentcommerceprotocol.org/schemas/discovery.schema.json), the [error registry](https://standardagentcommerceprotocol.org/files/sacp-error-registry.json) and signature test vectors.
- Changed the error bodies of 1.1.0 and 1.2.0: they are now also `application/problem+json` and carry `type`, `title` and `status`. Every existing member stays.
- Changed `POST /checkout/prepare`: the answer carries `checkout_id` and `status`, and `handoff` is present only for `human_handoff`.
- Deprecated a plain number as `max_price` in catalog search. Use a money object with a decimal-string amount and an ISO 4217 currency.
- Changed the discovery example: capabilities `checkout.status` and `rest.profile`, the extension `extensions.rest`, and the endpoints for status, cancel and keys.
- Added answers to [the FAQ](https://standardagentcommerceprotocol.org/aeo/#how-agent-authenticates).
- Added from community feedback: [standing mandates and batch approval](https://standardagentcommerceprotocol.org/authority/#standing-mandates), with limits per order, per day, per supplier and per category, escalation to `human_handoff` outside the policy, exception-only review and a per-mandate audit log. New optional mandate member `standing`, new reason `outside_standing_policy`, new capability `authority.standing`.
- Added from community feedback: the [agent reference](https://standardagentcommerceprotocol.org/api/#agent-reference) (`key_id`, `mandate_id`, `checkout_id`, `ref`) as a critical data element. It is required on every checkout answer, order and webhook event, in the schemas and the OpenAPI document, and must be kept through settlement and reconciliation (requirement `C-5`).
- Added from community feedback: [agent behaviour typologies](https://standardagentcommerceprotocol.org/phases/#agent-typologies). Fraud and AML monitoring should score declared agent traffic against agent-specific baselines, per mandate and per agent key. The signals a shop can pass to PSP or bank screening are listed.
- Added from community feedback: [the mandate as a signed, scoped, expiring token](https://standardagentcommerceprotocol.org/authority/#signed-token), verified through JWKS and bound to the agent key.
- Added from community feedback: [discovery first](https://standardagentcommerceprotocol.org/phases/#discovery-first). A shop can implement the shopping phase alone and claim `rest-core`.
- Fixed in the site review: the Content-Security-Policy no longer lists a hash for each JSON-LD block (a data block is never executed, so the hashes were not needed), which keeps the header well under the 2000-character limit of the host. The pages that listed Verification mark twice in the menu no longer do.

## 1.2.0-draft · 2026-12-04

Minor version. Additive. Every new field is optional. A shop that does not advertise `agent.lane` behaves as in 1.1.0.

- Added [agentic shopping and agentic checkout](https://standardagentcommerceprotocol.org/phases/): a declared, machine-readable agent lane. Every request carries `agent_phase` (`shopping` or `checkout`) and, at checkout, `checkout_mode` (`human_handoff` or `autonomous`).
- Shopping (discovery, browsing, comparison, cart building, recommendation) creates no financial obligation and requires identification and rate limits. Checkout (executing or initiating a payment or an order commitment) requires intent binding, authority where advertised, and fraud and risk signals labelled separately from shopping.
- Merchants' fraud teams should label and score the two phases separately. A shopping volume is not by itself a checkout risk. A missing or mismatched phase is itself a risk signal.
- Added JSON Schemas [`agent-lane.schema.json`](https://standardagentcommerceprotocol.org/schemas/agent-lane.schema.json) and [`agent-lane-outcomes.schema.json`](https://standardagentcommerceprotocol.org/schemas/agent-lane-outcomes.schema.json), and the answers 400, 403 and 429 for phase and rate-limit errors.
- Changed the discovery example: capability `agent.lane` and the extension `agent_lane`. Autonomous checkout is a separate, optional capability, `checkout.autonomous`.
- Added answers to [the FAQ](https://standardagentcommerceprotocol.org/aeo/#shopping-vs-checkout).

## 1.1.0-draft · 2026-12-04

Minor version. Additive. Every new field is optional. A shop that does not advertise the new capabilities behaves as in 1.0.0.

- Added [approved terms (intent binding)](https://standardagentcommerceprotocol.org/intent-binding/): a hashed terms snapshot, a re-quote at checkout, a tolerance policy that defaults to zero for price increases, the `terms_changed` answer with a diff, and a rule that the customer confirmation shows exactly the bound terms.
- Added the [authority layer](https://standardagentcommerceprotocol.org/authority/): a signed mandate that separates capability from authority, delegation, scope and spend limits, an approval matrix with named approvers, approval evidence bound to the terms hash, policy-bound execution, revocation, an audit trail, and the levels `consumer` and `enterprise`. Compatible with any external authority or governance provider.
- Added JSON Schemas under [`/schemas/`](https://standardagentcommerceprotocol.org/schemas/terms-snapshot.schema.json) and examples under `/files/example-*.json`.
- Changed `POST /checkout/prepare` in the OpenAPI skeleton: optional `approved_terms` and `authority` in the request, and the answers 403, 409 and 428.
- Changed the discovery example: capabilities `terms.binding` and `authority.mandate`, and the extensions `terms_binding` and `authority`.
- Added answers to [the FAQ](https://standardagentcommerceprotocol.org/aeo/#price-change-before-checkout).

## 1.0.0-draft · 2026-12-02

First public draft. Catalog search, shipping quotes, negotiation, item collection and the purchase handoff. On 2026-12-03 the text named negotiation, item collection and purchase without a version change.
