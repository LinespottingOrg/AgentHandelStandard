# MCP binding profile

How a Standard Agent Commerce Protocol (SACP) store maps to Model Context Protocol (MCP) tools. Added in `1.5.0-draft`.

SACP is an open Apache License 2.0 draft prepared by LineSpotting AB and proposed to ISO/TC 321 via SIS. It is not an ISO standard. MCP is an external adapter. It does not replace SACP discovery, signatures, or checkout.

Canonical English domain: https://standardagentcommerceprotocol.org  
Swedish site: https://agenthandelstandard.se

## Rule

An MCP server that sells through SACP MUST call the shop's SACP endpoints. It MUST NOT invent a second catalog, a second checkout, or a card field. The merchant stays merchant of record. A tool result is the SACP JSON body, or the SACP problem+json error.

The agent reads `/.well-known/sacp.json` first. It calls only capabilities that document lists.

## Tool map

| MCP tool | SACP call | Phase |
|---|---|---|
| `sacp_discover` | `GET /.well-known/sacp.json` | shopping |
| `sacp_search` | `POST /catalog/search` | shopping |
| `sacp_product` | `GET /catalog/product/{id}` | shopping |
| `sacp_shipping_quote` | `POST /shipping/quote` | shopping |
| `sacp_negotiate` | `POST /negotiation/offer` | shopping |
| `sacp_collect` | `POST /collection/items` | shopping |
| `sacp_checkout_prepare` | `POST /checkout/prepare` | checkout |
| `sacp_checkout_status` | `GET /checkout/{checkout_id}` | checkout |
| `sacp_checkout_confirm` | `POST /checkout/{checkout_id}/confirm` | checkout |
| `sacp_checkout_cancel` | `POST /checkout/{checkout_id}/cancel` | checkout |
| `sacp_return_create` | `POST /returns` | checkout |
| `sacp_return_get` | `GET /returns/{return_id}` | checkout |
| `sacp_fulfillment` | `GET /orders/{order_id}/fulfillment` | checkout |
| `sacp_dispute_evidence` | `GET /payments/disputes/{dispute_id}/evidence` | checkout |

Checkout tools MUST send RFC 9421 signatures, `Idempotency-Key` where the REST profile requires it, and `agent_phase: checkout`. Shopping tools MUST NOT create a financial obligation.

## Reference adapter

`packages/sacp-mcp-adapter/` is a zero-dependency Node adapter. It lists the tools above from a live discovery document and invokes them against the shop URL.

```
node packages/sacp-mcp-adapter/cli.mjs --url https://shop.example --list
node packages/sacp-mcp-adapter/cli.mjs --url https://shop.example --call sacp_search --args '{"query":"shoe"}'
```

The hosted SACP sandbox requires a paid Sandbox Access API Key on merchant calls. Pass `--sandbox-key`. Discovery stays public.

## What this profile does not do

It does not charge a card. It does not hold a private key in the tool result. It does not turn an MCP approval into a SACP mandate. Authority stays the signed mandate in the SACP authority layer.
