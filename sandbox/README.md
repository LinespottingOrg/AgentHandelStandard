# SACP sandbox MVP

PayPal-style test merchant for Standard Agent Commerce Protocol draft `1.5.0-draft`.

SACP is an open Apache License 2.0 draft prepared by LineSpotting AB and proposed to ISO/TC 321 via SIS. It is not an ISO standard.

Target host: `https://sandbox.standardagentcommerceprotocol.org`

## Paid access

Sandbox access is paid. It is not free anonymous access.

Public, no key:

- `GET /` landing and pricing overview
- `GET /.well-known/sacp.json`
- `GET /.well-known/jwks.json`

Paid key required (`Authorization: Bearer <key>` or `X-SACP-Sandbox-Key: <key>`):

- Mock merchant `/sacp/v1/...`
- Hosted mock agent `POST /agent/run`
- Webhook inspector
- Conformance runner `POST /conformance/run`

A missing, invalid or expired key answers HTTP 402 `application/problem+json` with code `sandbox_access_required` and `checkout_url` `https://standardagentcommerceprotocol.org/#verify`.

Keys are issued after payment at https://standardagentcommerceprotocol.org, bundled with the 10 USD/year Verification Mark or a paid sandbox license. The worker accepts:

- `SACP_SANDBOX_ADMIN_KEY` (test/admin path for QA)
- HMAC license tokens `sacp_sbx.<payload>.<sig>` signed with `SACP_SANDBOX_LICENSE_SECRET`
- Optional KV binding `SANDBOX_KEYS` or D1 binding `SANDBOX_DB`

Never commit those secrets.

## Local run

```
SACP_SANDBOX_ADMIN_KEY=local-qa-admin PORT=8788 node sandbox/src/server.mjs
```

## Deploy

```
cd sandbox
npx wrangler secret put SACP_SANDBOX_ADMIN_KEY
npx wrangler secret put SACP_SANDBOX_LICENSE_SECRET
npx wrangler secret put SANDBOX_SIGNING_JWK
npx wrangler deploy
```

Point DNS `sandbox.standardagentcommerceprotocol.org` at the Worker. Production merchants MUST reject the sandbox JWKS keys.

## Scenarios

Use header `X-SACP-Sandbox-Scenario` or the magic SKU: `SACP-SBX-OK-100`, `SACP-SBX-PRICE-DRIFT`, `SACP-SBX-OOS`, `SACP-SBX-OVER-LIMIT`, `SACP-SBX-RET-ONCE`, `SACP-SBX-RESTRICTED`, `SACP-SBX-BAD-SIG`, `SACP-SBX-REPLAY`, `SACP-SBX-STALE-ETAG`, `SACP-SBX-RATE-LIMIT`, `SACP-SBX-TRANSIENT`, `SACP-SBX-DISPUTE`, `SACP-SBX-CUSTOMS-DDP`, `SACP-SBX-FULFILLMENT`.
