# Security policy

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

## Reporting a vulnerability

Report suspected vulnerabilities privately. Do not open a public issue for an unfixed vulnerability.

- Email: info@linespotting.com
- GitHub Security Advisories: https://github.com/LinespottingOrg/AgentHandelStandard/security/advisories/new

Include the affected draft version, the component (specification text, schema, public site, sandbox, or conformance CLI), reproduction notes, and impact. Do not include live secrets, private keys, or personal data that is not needed to reproduce the issue.

This policy does not publish a phone contact.

## SLA targets

These are targets for the current steward, LineSpotting AB. They are not a certification SLA.

| Step | Target |
| --- | --- |
| Acknowledge receipt | 3 business days |
| Initial severity assessment | 7 business days |
| Status update while open | every 14 days |
| Coordinated disclosure | after a fix or a documented mitigation, unless active exploitation requires earlier notice |

## Scope

In scope:

- The open draft, JSON Schemas, OpenAPI document, and examples
- The public documentation site source in this repository
- The conformance CLI and test vectors
- The paid sandbox source in this repository

Out of scope for this repository policy:

- Closed shop plugins, except to report that a plugin issue also affects the open draft
- Third-party shops that implement SACP
- Social engineering of merchants or buyers

## Safe harbor

Good-faith research that follows this policy, avoids privacy harm, and does not disrupt production shops will be treated as authorized for the purpose of coordinated disclosure.

## Security and consumer protection

The protocol checklist for agent identity, authority, signing, replay protection, idempotency, price changes, cancellation, refunds, audit, fraud, privacy, and the difference between technical ability and legal authority is in [docs/security-consumer-protection.md](docs/security-consumer-protection.md).

A passed checklist is not a certificate.
