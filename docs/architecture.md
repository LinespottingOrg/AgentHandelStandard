# 20-Year Architecture for Standard Agent Commerce Protocol (SACP)

Designed for longevity (2026–2046+) with room for e-krona, new AI capabilities, regulatory changes, and future payment methods.

## Core Principles
- Modular multi-part specification
- Abstract models + concrete bindings (REST, MCP)
- Explicit extension points
- Strict versioning and deprecation policy
- Human-in-the-loop for high-assurance actions
- Merchant remains merchant of record

## Layers
1. **Discovery** – `/.well-known/sacp.json` or `/.well-known/agent-commerce` declares capabilities, versions, endpoints.
2. **Catalog** – Search and retrieve products with live price, stock, attributes, GTIN.
3. **Shipping** – Quote shipping options by postcode / address + cart.
4. **Handoff** – Negotiation, item collection, and purchase. Purchase returns a handoff URL for Swish, IBAN, card, crypto, or another name the shop declares. BankID is identity, not a payment. The API does not carry a card number or a private key.
5. **Extensions** – Pluggable handlers for new payment methods, identity systems, agent features.

## Extensibility Mechanisms
- Versioned endpoints (`/v1/`, `/v2/`)
- Capability flags in discovery document
- JSON Schema with `additionalProperties` and extension namespaces
- Payment handler registry (pluggable)
- Profile mechanism for regional variants (Swedish, Nordic, EU)

## Alignment
Maps cleanly to ACP and UCP where possible while adding Nordic-specific handoff patterns. Does not duplicate existing ISO work in TC 321 or TC 154. ACP and UCP stay independently governed.

## Proposed parts

SACP is the proposed umbrella standard for autonomous agent interoperability and commerce. The published long name stays Standard Agent Commerce Protocol. The Swedish name stays Agenthandelstandard. This draft does not adopt the expansion Semantic Agent Communication Protocol.

The part names below are a map. They are not yet separate normative substandards, and they do not make any other protocol subordinate to SACP.

- **Normative substandards** would be specifications that SACP governs and versions. None of the part names below has that status in draft 1.3.0. Rules that are already written stay in this draft.
- **External protocol adapters** are compatibility layers for standards that other parties govern. MCP, A2A, UCP, ACP, and AP2 stay in that second group. This draft does not include their message formats and does not publish a competing implementation of them.

| Part | What it names | Status in draft 1.3.0 |
| --- | --- | --- |
| SACP-CORE | Identity, semantics, messaging, and orchestration for a purchase | Written in part: discovery, catalog, shipping, negotiation, item collection, checkout, and the REST profile. Not a separate substandard. |
| SACP-TOOLS | Tool connectivity | External adapter for MCP. MCP stays independently governed. |
| SACP-AGENTS | Agent delegation between agents | External adapter for A2A. A mandate inside SACP is this draft's own authority rule, not A2A. |
| SACP-COMMERCE | Commerce interoperability | External adapters for UCP and ACP. This draft keeps its own catalog, shipping, and checkout calls. |
| SACP-PAYMENTS | Payment authorization | Written as handoff names: Swish, IBAN, card, crypto, or another name the shop declares. Optional autonomous confirm only under a signed mandate. Not AP2. The API does not carry a card number or a private key. |
| SACP-SECURITY | Authentication, trust, and permissions | Written in part in the REST profile: signatures, mutual TLS, idempotency, and human-in-the-loop. Not a separate substandard. |
| SACP-IDENTITY | Agent identity and credentials | Written in part: agent key, JWKS, and a signed mandate. BankID is an identity handoff, not a payment. Not a general credential standard. |
| SACP-SETTLEMENT | Orders, invoicing, and settlement | A shop that creates an order keeps the agent reference through settlement and reconciliation. This draft does not specify invoicing or a settlement network. Reference plugins do not create an order and do not charge a card. The merchant remains merchant of record. |

The umbrella can cover agent identity and discovery, semantic understanding and communication, delegation, commercial negotiation and procurement, payment authorization and settlement, security and audit, and cross-platform interoperability. A part becomes normative only when SACP versions it. Until then the map is a proposal.

A new governance and standards architecture is required before any of these part names is a normative substandard. The recognition path below is that decision. It does not create the body, and it does not make any part name normative.

## Recognition path

The aim is international recognition of this proposed standard. Recognition is not claimed. This draft is not an IETF standard, not a W3C Recommendation, not an Ecma standard, and not an ISO standard.

The chosen path has two parts. An independent body develops the standard. That body then seeks recognition through existing standards organisations. The body does not exist yet. LineSpotting AB is the author and the publisher. The open draft stays Apache-2.0. The plugins stay closed.

The order of work is fixed:

1. Authorship and governance stay with LineSpotting AB until the founding body exists.
2. Another project uses the initials SACP for Semantic Agent Communication Protocol. That project is separate. This draft does not adopt its name, its text, or its MIT license. The published long name stays Standard Agent Commerce Protocol.
3. This architecture is the public proposal. It is not a second specification beside draft 1.3.0.
4. A founding consortium is not formed. No organisation is named as a member. A consortium is not claimed until participating organisations exist.
5. Contact with other bodies is collaboration. It is not adoption.
6. The New Work Item proposal in this repository is written for SIS and ISO/TC 321. LineSpotting AB remains the author. SACP has been proposed as a New Work Item to ISO/TC 321 via SIS. It is an open draft and not an ISO standard.

The bodies named for later contact, and the limit of each:

- IETF Agent Communication Protocols (agentproto). Its charter covers dialog management and interoperability across existing IETF protocols. It does not cover an umbrella commerce standard. This draft is not an Internet-Draft.
- W3C Community Group. A proposal needs five supporters before W3C creates the group. No group has been proposed.
- Ecma TC56. It maintains the Natural Language Interaction Protocol for communication with AI agents (ECMA-430). A commerce workstream has not been requested. ECMA-430 also carries ISO/IEC DIS 26637. That document is the natural-language protocol, not this commerce draft.
- ISO. The written proposal names ISO/TC 321 through SIS. ISO/IEC JTC 1 is a different committee. This draft does not file the same proposal in both.

LineSpotting AB remains the author. SACP has been proposed as a New Work Item to ISO/TC 321 via SIS. It is an open draft and not an ISO standard. Recording the path adds no operation and no response schema.

## Governed change

A separate control plane for agent-proposed catalog edits shows a pattern this draft does not yet specify. SACP does not include that product, and the product is not a substandard. A proposal may arrive on MCP. MCP stays an external adapter.

The pattern has six canonical states for one catalog value:

1. **Active.** The value the merchant publishes now.
2. **Review.** A proposal is admitted and is waiting.
3. **Approved.** A person, or a signed mandate that covers this exact change, has accepted it.
4. **Applied.** The approved value is written to the merchant system.
5. **Archived.** Kept for the audit trail.
6. **Inactive.** No longer offered.

Four gates are recorded on each change, in this order:

- **Policy.** Admitted or blocked. Admission is not approval.
- **Authority.** Pending until a person or a covering mandate allows the change. A signature that identifies the agent is not authority.
- **Execution.** Not started until Apply. Review does not write to the merchant system.
- **Verification.** Not verified until a later check. Approval is not verification.

Each change keeps an audit id, the value before, the proposed value, the actor, and the role. When a proposal comes from an agent, provenance also names the provider, the source, and the channel. A product groups its changes. Each change is decided on its own.

One approval does not finish the product. Authority can be granted on one field while other fields on the same product stay pending. The product stays in Review. Execution stays not started.

After Apply, the record keeps four values for that field: the value before, the approved value, the value written, and the value read back from the merchant. Verification passes only when the read-back matches the approved value. A completed write is not verification. Drift is a mismatch among those values.

Revert is a later, authorized act on the whole product. It is not a choice of an arbitrary field from the review row. Where the merchant system supports it, an applied row can return to Active.

A purchase and a refund are not catalog edits. Each is its own decision. Review waits for a person. Approved waits for a separate Apply. Applied waits for its own verification. A maximum per purchase caps that one purchase. It is not a total budget. Draft 1.3.0 already lets a standing mandate name a per-order limit. It does not define a payment subject, a purchase decision, or a refund decision.

A member is a human or an agent. The role is separate from that type. An unverified member is not a verified actor. Access to a shop and access to a payment account are separate.

A payment-account limit is checked first. It caps every agent's saved limit, even when the saved limit is higher. Lowering the account limit does not rewrite the saved limits. Spending limits are set in one place. A payments view shows them and does not change them. Setting a limit, or approving a decision, does not move money.

A refund is tied to one completed capture. It needs a person, and it happens once for that capture. It is not a second purchase.

A project owner's standing and a designated administrator's standing are checked separately. Finance authority and legal authority are not the same check.

A role alone opens nothing. A member acts only on a shop or a payment account assigned to that member, and only with a permission the server grants.

A supplier is a separate row. A supplier may propose only on products assigned to that supplier, and may see only that supplier's own proposals. Another role does not widen that. Propose, review, and approve stay separate on that row.

Permissions fall into three bands. Work covers view, propose, review, and archive. Approval covers a general approval and a separate price approval. Execution covers apply and rollback. Holding one band does not grant the others.

Price approval is not available to an agent. It is delegated only to a person with a verified sign-in. The delegation may be empty.

An agent does not hold its own sign-in. The agent profile is bound to one payment account. With no shop assigned, the agent has no shop access. The agent acts through a connected client, and that client acts as a member. The client can be disconnected.

Automatic approval is a band on each purchase, not a total budget. Inside the band, a request is approved without a person only when policy checks pass. Above that band, and still within the account limit, a person approves or rejects each request. Above the account limit, the request is rejected. The effective limit is the lower of the account limit and the saved agent limit. Approval does not pay. A person completes each payment.

An approved purchase is not executed. Nothing is sent to a provider until Apply. Apply is a separate act for that exact purchase, and it does not change the amount. Apply records the person's confirmation in the words they typed, and keeps that text with the execution. The purchase may be archived without being applied.

Policy never applies a payment. An admitted refund still needs a person and its own Apply.

After Apply starts, the purchase is still not verified. The buyer must approve at the provider before capture. That buyer step is not the approval already recorded. The authorized destination is binding. A different destination blocks capture. Applied is not verified until evidence from the provider reconciles with the approved purchase. If no payment occurred, the decision can be closed, and closing it does not record a payment.

An audit view is read-only. It covers one time window, in UTC, and the end of the window is exclusive. A page that has not loaded every row says the results are partial. It does not present the loaded rows as the whole set.

A count from one source does not include a source that was not read. Purchase and refund history is a separate source from shop-catalog evidence. A source that was not read is named. Unavailable is not zero.

A successful provider write, an unknown provider outcome, and a verified write are three different facts. Apply requested can be queued with no production write evidenced. That queue entry is not a provider write and not a verified write. The verified write is attributed to the check that read the value back, not to the person who approved.

An overview of every shop is read-only. Review and Apply are available only inside one opened shop or one payment account. A payment decision belongs to that one account. Opening another account does not make the decision actionable there.

At the approved stage the only allowed act is Apply. A refund policy may cap that one refund as a share of the eligible completed capture. The share is not a second purchase limit. A refund proposal does not change the purchase it refers to.

A test account is not a live account. The decision records which one it is. Approval on a test account does not capture live funds.

A shops list names the stores in scope. It does not hold the products, the proposals, or the governed decisions. Opening one shop enters the store where those records live. A count on the list is not the record.

Needs attention counts governed decisions by lifecycle state. A product queue counts products whose stage is review, approve, or apply. Those are different objects. The two counts are not expected to match, and they are not added together.

Drift can be named for products outside the active catalog, when the merchant record differs from the control record. That drift is not a failed Apply, and it is not zero. A last-sync time is the time the store was read. It is not verification. Connecting a store is a separate act. It is not a catalog change and it is not Apply.

An agent connection names two addresses. One is the proposal channel. The other is the control plane. They are not the same host. Configuring the proposal channel does not open the control plane.

The proposal channel requires authentication. A caller that is not authenticated is refused. That refusal is not a proposal, not an admission, and not a decision. No change is recorded. The channel stays an external adapter.

One external example uses two hosts. Its proposal channel is `https://mcp.commercegov.io/mcp`. Its control plane is `https://app.commercegov.io`. Those addresses are not endpoints of this draft. SACP does not include that product. The product is a private platform and is not a government entity. This draft does not include that product's tools.

An experimental adapter at `https://github.com/vermanthegreat/commercegov-sacp` can submit a SACP terms hash as a proposed value for review correlation. It checks that hash against canonical terms and can read that proposal's evidence back. It does not check out, issue authority, execute a write, or verify a merchant read-back. A review record for that hash is not an order, a payment, or a shop verification badge. The adapter is not a conformance claim and is not part of this draft.

Draft 1.3.0 already says a mandate only narrows along a delegation chain, and a signed mandate may allow a bounded checkout confirm. It does not define these permission bands, an agent without its own sign-in, or this approval ladder. It does not define member types, an account limit that caps saved agent limits, one refund per capture, separate finance and legal checks, or a supplier row. It does not define a read-only overview of every shop, a refund share of one capture, or a test account distinct from a live account. It does not define a shops list, a product queue distinct from governed decisions, or drift outside the active catalog. It does not define two connection addresses, or a refusal that records no change.

Draft 1.3.0 already separates a signature from authority, keeps a human in the loop, and uses its own checkout states. It does not define these catalog states, these four gates, or a catalog write called Apply. Recording this catalog pattern adds no catalog write and no catalog response schema. The verification mark sold on this site is not this verification gate.

The live draft defines one goods-return request, `POST /returns`. It asks for goods to come back against a checkout. The shop assigns the return id. A person completes it with the merchant. The call does not move money, does not change the checkout, and does not decide a statutory right of withdrawal. A money refund is the dispute resource (`payments.disputes`). One refund per capture and a refund share of one capture remain outside this draft. This is not a new part name.

## Reference Implementation
The ten shop plugins are closed software. Each one costs 10 USD per domain per year plus VAT and is sold only on this site. They are not in this public repository. They do not create an order and they do not charge a card.
