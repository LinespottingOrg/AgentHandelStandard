# AgentHandel Standard / SACP (Swedish Agent Commerce Protocol)

Open standard and reference implementation for making e-commerce sites AI-agent ready in Sweden and the Nordics.

**Goal**: Enable AI agents to reliably discover products, check stock/price/shipping, and hand off payment authorization (Swish, BankID) while keeping the merchant of record and human in the loop for sensitive actions.

## Status
- Research complete: No existing ISO standard covers agentic commerce protocols.
- Proposed as New Work Item to ISO/TC 321 via SIS.
- Reference implementation planned as WordPress/WooCommerce plugin.

## Documents
- [NWIP Proposal for SIS](docs/nwip-proposal.md)
- [20-Year Architecture](docs/architecture.md)
- [OpenAPI Skeleton](openapi/sacp-v1.yaml)
- [Discovery Document Example](discovery/example-well-known-sacp.json)

Hosted documentation: https://sacp.linespotting.com

The public site is the static tree in `zite_deployment/`.

License: Apache 2.0 (planned)
