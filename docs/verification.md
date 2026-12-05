# SACP verification and the Verification Stamp

Agentic Trade Standard (SACP, Standard Agent Commerce Protocol) · added 2026-12-05 with 1.3.0-draft. Issuer: LineSpotting AB, https://agentictradestandard.org. This section is informative for shops and normative for anyone who verifies a stamp.

## 1. What is tested

| Part | Level | How |
|---|---|---|
| Discovery | `discovery` | `GET /.well-known/sacp.json` (aliases `/.well-known/sacp`, `/.well-known/agent-commerce`): protocol `sacp`, a 1.x version, capabilities, relative endpoints. |
| REST core | `rest-core` | T-2 HSTS, T-3 415 for non-JSON, P-1 ProductList with `next_cursor`, F-1 money objects, A-1 agent lane required, V-2 `version_unsupported`, E-1 problem+json. R-1 is not provoked. |
| Shopping check | required | The shop lists a dedicated test product of about 1 USD (1.00 USD, EUR, GBP or CHF; 10.00 SEK or NOK; 7.00 DKK) with no shipping. `GET catalog_product` must return it with that price. |
| REST checkout | `rest-checkout` | Only if advertised. S-1 unsigned checkout is 401, T-4 no wildcard CORS, C-0 signed `prepare` with `human_handoff` returns `awaiting_human`, an https handoff and `agent_reference`, C-1 strong ETag, C-5 agent_reference, I-2 idempotent replay, C-4 read back, C-6 cancel. |
| Payment check | `payment-verified` | Card payment of the test product through the shop's own checkout (Stripe or equivalent) with the verifier's payment method. Swish is not used: it needs BankID. Evidence: the order status read back through SACP (`confirmed` with `order`), amount and currency, VAT, the terms hash at prepare equals the one on the order, the receipt email, and `order.agent_reference.ref` equals the `agent_reference.ref` of prepare. The shop keeps the payment. Manual step in this version: an operator completes the handoff; no card data is stored by the issuer. |
| Enterprise | `rest-enterprise` | Not certified by the automated check. X-1 is reported; signed webhooks, key rotation and audit ids need a manual review. |

The verifier agent identifies as `agent:sacp-verifier`, sends `Signature-Agent: "https://agentictradestandard.org/.well-known/jwks.json"` and signs checkout calls with RFC 9421 (`tag="sacp-1"`, Ed25519). A shop that pre-registers agent keys adds the key with `sacp:purpose` `verifier-agent-requests` from that JWKS.

A run passes when discovery and rest-core pass, the shopping check passes, and rest-checkout passes if it is advertised. Each run is stored as a report signed with the issuer key (JWS, `typ` `sacp-check-report+jws`).

## 2. The stamp

On PASS the issuer creates one stamp per domain: id `SACP-XXXX-XXXX-XXXX` (Crockford base32), the SACP version tested, the levels passed, `issued_at` and `expires_at` (12 months). The stamp is valid only while the issuer lists it as `valid`. Price: 10 USD per order plus VAT where it applies.

## 3. Verifying a stamp (for AI agents)

1. `GET https://agentictradestandard.org/api/verify/{stamp_id}` or `GET https://agentictradestandard.org/api/verify?domain={host}`. Also `GET /verify/{stamp_id}` with `Accept: application/json`.
2. The answer carries `signature.jws`, a compact JWS (RFC 7515, `alg` `EdDSA`, RFC 8037) whose payload equals the answer without `signature`. Fetch `https://agentictradestandard.org/.well-known/jwks.json`, take the key with the `kid` of the JWS header and `sacp:purpose` `stamp-records`, and verify.
3. Accept the stamp only if `status` is `valid`, `expires_at` is in the future, `domain` equals the shop host you are on, and the id is not in `GET /api/revocations` (signed the same way).
4. A copied image is not evidence. The live badge `/stamp/{stamp_id}.svg` (or `/badge/{host}.svg`) turns grey with EXPIRED or REVOKED.

A shop may advertise its stamp in its discovery document:

```json
"extensions": { "verification": { "stamp_id": "SACP-XXXX-XXXX-XXXX", "verify": "https://agentictradestandard.org/api/verify/SACP-XXXX-XXXX-XXXX" } }
```

## 4. Public tools

- Free checker: `https://agentictradestandard.org/check/` and `GET /api/check?domain=` (discovery and rest-core shopping checks only, no stamp).
- Registry of verified shops: `https://agentictradestandard.org/registry/` and `GET /api/registry?q=&page=`.
- OpenAPI for these endpoints: `https://agentictradestandard.org/openapi/sacp-verification-v1.yaml`.

## 5. Data protection

Public outputs contain only the organisation name, domain, version, levels, dates and status. Contact and payment data stay in the issuer's database and are covered by the [Privacy Notice](https://agentictradestandard.org/verification/privacy/). Terms: [Verification Terms](https://agentictradestandard.org/verification/terms/), [Stamp Licence](https://agentictradestandard.org/verification/eula/).
