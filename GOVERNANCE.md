# SACP governance

Standard Agent Commerce Protocol (SACP) is an open draft, version `1.5.0-draft`, licensed under the Apache License 2.0. It is not an ISO standard, not a W3C standard, and not an internationally adopted standard.

This document publishes an open governance framework. Independent multi-vendor governance is not yet in force. LineSpotting AB remains the current steward and author of the draft.

Contact: info@linespotting.com

## Honest status of the three critical tracks

| Track | Status |
| --- | --- |
| ISO proposal | Proposed via SIS (Swedish Institute for Standards) to ISO/TC 321. NWIP stage. Not an approved ISO standard. |
| Independent governance | Open governance framework published. Recruiting independent TSC members and founding organizations. |
| International adoption | Not yet established. Seeking independent implementations and interop partners. |

## Purpose

SACP needs a path from single-author stewardship to independent, multi-vendor governance so merchants, platforms, payment providers, and agent developers can rely on a stable protocol.

This charter defines:

- A Technical Steering Committee (TSC)
- Neutral decision-making and voting
- Conflict-of-interest rules
- Transition milestones from LineSpotting AB stewardship
- Neutrality guarantees
- Separation of protocol authorship from independent certification

## Current stewardship

Until the TSC seats in Milestone 2 are filled:

- LineSpotting AB publishes the living draft, the public site, and first-party reference implementations.
- Anyone may propose changes through the RFC process in [rfcs/README.md](rfcs/README.md).
- No external organization is named as a TSC member, founding member, or endorser. None has been recorded.

## Technical Steering Committee

### Composition

The TSC is a multi-vendor body. Target size is 5 to 9 seats.

Seat classes, filled only when real organizations join:

1. Merchant or e-commerce platform
2. Payment provider or bank
3. AI agent developer or agent platform
4. Independent security expert
5. Consumer protection or merchant association
6. Standards or public-interest participant
7. Current steward (LineSpotting AB), limited as below

No single organization may hold more than one voting seat. Affiliates count as one organization.

LineSpotting AB may hold at most one voting seat after Milestone 2. That seat cannot break stability rules in this charter.

### Neutrality guarantees

- The protocol text, schemas, OpenAPI document, RFC process, and conformance vectors stay Apache-2.0.
- No vendor receives a private extension path that others cannot implement.
- Meeting notes, votes, and accepted RFCs are public.
- Certification marks, if later issued, must not be sold as a condition of reading or implementing the draft.
- Regional payment or identity methods remain extensions. They do not become a requirement of the global core.

### Decision-making and voting

- Quorum is a majority of seated voting members, and at least three distinct organizations after Milestone 2.
- Ordinary decisions pass by simple majority of votes cast, excluding abstentions.
- Protocol stability changes (removing a required field, changing a required call, or breaking a published schema) require a two-thirds majority of seated voting members.
- A vote is recorded in the RFC or in public TSC minutes.
- Lazy consensus applies to editorial fixes: if no seated member objects within 7 days, the change may land.

### Conflict of interest

A TSC member must declare a conflict when a decision would:

- Directly affect a product, patent, certification service, or paid verification program of the member's organization
- Confer a commercial advantage that other implementers cannot obtain on the same terms

A conflicted member may present facts. The member must abstain from the vote. Failure to declare a known conflict is grounds for seat review.

Paid first-party products of LineSpotting AB, including shop plugins and the Verification Mark, are commercial offerings. They are not the open draft. TSC decisions about the draft must not be used to require purchase of those products.

## Transition milestones

### Milestone 0: Framework published (current)

- This document, CONTRIBUTING.md, DCO, SECURITY.md, CODE_OF_CONDUCT.md, and the RFC process are public.
- TSC seats other than the current steward are vacant.
- LineSpotting AB can still publish draft revisions. Each revision remains an open draft.

### Milestone 1: Founding participants

- At least five participants from distinct organizations have publicly agreed to review the draft and the RFC process.
- A W3C Community Group may be proposed only after those participants exist. No W3C Community Group is claimed today. See [governance/w3c-community-group-charter.md](governance/w3c-community-group-charter.md).

### Milestone 2: TSC seated

- At least five voting seats are filled by distinct organizations, including at least three organizations other than LineSpotting AB.
- From this point, LineSpotting AB cannot unilaterally break protocol stability. Stability changes require the TSC vote in this charter.
- Editorial publication of already accepted text may continue under lazy consensus.

### Milestone 3: Independent change control

- The TSC, not a single vendor, accepts or rejects normative RFCs.
- Release tags for the open draft are cut only after TSC acceptance or lazy consensus as defined here.

### Milestone 4: Independent certification

- Protocol authorship and certification are separate functions.
- Verification of implementations moves from LineSpotting AB to independent testing organizations.
- LineSpotting AB may remain an implementer and a test-suite contributor. It is not the sole certifier.

Until Milestone 4, any Verification Mark issued by LineSpotting AB is a commercial listing on the public site. It is not independent certification and not an ISO certification.

## Three-level conformance and certification model

These levels describe what an implementation claims. They are not current certificates. Independent certification is not established.

### Level 1: SACP Compatible

Implements discovery, catalog, pricing, shipping, and checkout schemas of the named draft. A Level 1 run can be executed with the conformance CLI in [conformance/README.md](conformance/README.md).

### Level 2: SACP Verified

Passes automated interoperability, security, and transaction lifecycle tests: discovery through handoff, error handling, idempotency expectations, and published security checks that the suite can run without claiming a completed independent audit.

### Level 3: SACP Trusted Commerce

Demonstrates signed authority, transaction integrity, consent, dispute handling, and refund interoperability. A checkout URL alone is not Level 3.

### Separation of authorship and certification

Authoring the draft and certifying implementations are different roles.

- LineSpotting AB currently authors the draft and operates first-party verification for its own commercial mark.
- The intended end state is independent testing organizations that run the public suite and publish reports.
- A self-run conformance report is evidence of a test. It is not a certificate.

## RFC process

Normative and process changes use [rfcs/](rfcs/). See [rfcs/README.md](rfcs/README.md).

## Related documents

- [CONTRIBUTING.md](CONTRIBUTING.md)
- [DCO.md](DCO.md)
- [SECURITY.md](SECURITY.md)
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- [STANDARDS_ALIGNMENT.md](STANDARDS_ALIGNMENT.md)
- [docs/architecture-core-extensions.md](docs/architecture-core-extensions.md)
- [docs/security-consumer-protection.md](docs/security-consumer-protection.md)
- [conformance/README.md](conformance/README.md)
- [implementations/registry.json](implementations/registry.json)
