# Security and consumer protection checklist

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

This checklist is for implementers. It is not a certificate and not an independent audit.

Vulnerability reports: [SECURITY.md](../SECURITY.md). Contact: info@linespotting.com.

## Agent identity and authentication

- Identify the agent with a stable agent id.
- When the REST profile is advertised, authenticate signed calls with HTTP Message Signatures or mutual TLS.
- Publish verification keys at the JWKS URI named in discovery.
- A valid signature identifies a key. It is not authority to buy.

## User authorization and spending limits

- Record who delegated authority, the scope, the limits, and the validity window.
- Check the mandate against the exact checkout terms before commit.
- A standing mandate may allow autonomous checkout only inside the saved policy. Anything outside escalates to human handoff.

## Cryptographic signing and key rotation

- Use the algorithms advertised in discovery.
- Rotate keys by publishing the new key in JWKS before retiring the old key.
- A production merchant must reject keys published only by a sandbox JWKS.

## Replay protection

- Bound signature validity. The REST profile draft default is at most 300 seconds.
- Use a one-time nonce or equivalent replay cache for signed checkout calls.
- Reject a reused nonce inside the validity window.

## Transaction idempotency

- Require `Idempotency-Key` on state-changing checkout calls.
- Return the first answer for the same key and the same request.
- Reject the same key with a different request.

## Price and shipping change handling

- Bind approved terms with a terms hash when terms binding is advertised.
- Re-quote at checkout.
- If price, stock, shipping, or merchant changed beyond tolerance, return a diff and do not commit.

## Cancellation and refund guarantees

- Allow cancel of a checkout that is not confirmed.
- A goods-return request (`POST /returns`) asks for goods to come back. It does not by itself refund money.
- A money refund is a dispute or refund resource on the order when the shop advertises that capability.
- Current first-party reference plugins return a checkout URL. They do not complete the full order, cancellation, and refund lifecycle directly. Do not claim Level 3 from a checkout URL alone.

## Audit trails and receipts

- Keep the agent reference (`key_id`, `mandate_id`, `checkout_id`) on checkout answers, orders, and webhooks.
- Persist that reference through settlement and reconciliation.
- Give the buyer a receipt from the merchant of record. The merchant stays merchant of record.

## Fraud and liability allocation

- Score agent shopping and agent checkout separately.
- A missing or mismatched `agent_phase` is a risk signal.
- Liability for the sale stays with the merchant of record and the payment provider under their own rules. SACP does not move that liability to the protocol publisher.

## Privacy and data retention

- Do not send a card number or a private key on the SACP API.
- Destination for a quote is country, and postcode only when the carrier needs it. A street address is not required for a quote.
- Keep idempotency and audit records only as long as the shop's legal and fraud duties require.
- Privacy policy for LineSpotting AB: https://linespotting.com/privacy-policy/

## Technical ability versus legal authority

- Technical ability: the agent can call the shop API.
- Legal authority: a person or organization with the right to bind the buyer has authorized this purchase, within limits, for these terms.
- Capability is not authority. See [docs/authority.md](authority.md).

## How to test

Run the conformance CLI in [conformance/README.md](../conformance/README.md). A local pass is evidence of a test run. Independent certification is not established.
