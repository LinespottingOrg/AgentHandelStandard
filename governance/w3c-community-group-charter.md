# Draft charter: SACP W3C Community Group

Status: draft. Awaiting five or more founding participants from distinct organizations.

This document is a proposed charter. It is not a launched W3C Community Group. W3C has not created this group. No group name is registered. A Community Group proposal needs supporters before W3C creates the group. That step has not been completed.

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard and not a W3C standard.

Contact for this draft charter: info@linespotting.com

## Name (proposed)

Standard Agent Commerce Protocol Community Group

The short name SACP in this charter means Standard Agent Commerce Protocol. Another project uses the initials SACP for a different specification. This charter does not adopt that other project.

## Mission

Provide a neutral forum for implementers to review the SACP open draft, record interoperability findings, and prepare input that a later standards body may consider.

The group would not, by existing, make SACP a W3C Recommendation.

## Scope

The proposed scope follows the five layers of SACP `1.5.0-draft`:

1. Discovery: `/.well-known/sacp.json`, capability metadata, and JWKS where the REST profile specifies keys
2. Catalog: search, product records, identifiers, price, availability, and pagination
3. Shipping: quote requests and quote responses
4. Handoff: checkout prepare, status, cancel, and payment handoff names, including local European rails when a shop advertises them
5. Extensions: namespaced optional capabilities, including regional payment, identity, tax, and delivery methods

Out of scope:

- Replacing merchant systems of record
- Card-number or private-key transport
- Declaring SACP an ISO or W3C standard
- Operating a paid certification business as a W3C activity

Global core and regional extensions are described in [docs/architecture-core-extensions.md](../docs/architecture-core-extensions.md).

## Deliverables

If the group is later launched, expected deliverables are:

- Public meeting notes
- Interoperability reports that name only implementations that actually ran
- Comments on SACP RFCs
- A mapping note between the SACP draft and related protocols, without claiming those protocols adopted SACP

No deliverable is published by a W3C Community Group today.

## Participation and neutrality

- Participation would be open under the W3C Community Contributor License Agreement.
- Specification text in this repository remains Apache-2.0. The CLA note is for Community Group contributions if a group is launched. Apache-2.0 remains the license of the current repository draft.
- No vendor seat is reserved.
- First-party LineSpotting AB implementations may be discussed as reference implementations. They are not independent adoption.

## Decision process (proposed)

Lazy consensus on the public mailing list or repository, with a recorded vote when consensus is unclear. This draft does not override [GOVERNANCE.md](../GOVERNANCE.md).

## Launch condition

This charter stays a draft until at least five founding participants from distinct organizations agree to propose the group at W3C. Until that happens, do not describe a SACP W3C Community Group as existing.
