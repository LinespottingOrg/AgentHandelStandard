# SACP / AgentHandel Verification Badge

Clickable trust mark for shops that implement the Standard Agent Commerce Protocol.

## Not authority

This mark shows that a shop status page is active. It does not issue a mandate, approve a purchase, or prove that an external review record was applied. An adapter that only submits a terms hash does not earn this mark.

## Purpose

- Signal to visitors and agents that the shop supports machine-readable catalog, shipping quotes and checkout handoff.
- Link every mark to a live status page on our domain so the verification cannot be easily spoofed by simply copying an image.
- Show verification version, status, last check and supported capabilities.

## Status page

Each verified shop receives a unique verification URL:

```
https://standardagentcommerceprotocol.org/verify/{shop-domain-or-id}
```

or

```
https://agenthandelstandard.se/verify/{shop-domain-or-id}
```

The page displays:

- Shop name and domain
- Verification status (Active / Expired / Not verified)
- Standard version implemented (e.g. 1.4.0)
- Last successful check timestamp
- Capabilities (catalog.search, shipping.quote, checkout.handoff, authority.mandate, …)
- Payment handoff methods supported (Swish, BankID session, checkout URL, Klarna, …)

## Upgrading the advertised draft

Discovery `version` is the draft the shop advertises. Moving it from an older draft to the current draft is an upgrade. The shop keeps the older version until both of these are done for the draft it wants to advertise. Each later draft requires both again. A payment or a passed test for an older draft does not cover the next draft.

- The verification mark is paid for that upgrade.
- A test of the shop flow has passed. The test reads `/.well-known/sacp.json`, searches the catalog, and checks that an unsigned `POST /returns` is refused with 401 `signature_required`. It does not place an order and does not sign a checkout.

Writing a newer version into discovery without both is not an upgrade. The open draft stays free to read. The payment is not an ISO audit.

## The 1.00 USD registration article

`SACP-TEST-USD-1` costs 1.00 USD (100 minor units) and has no delivery. The yearly verification payment is separate: 10 USD per domain per year plus VAT. PayPal is the first checkout button. Stripe (card) is the second.

Two settlement modes apply, and only the one the shop supports is used:

- **Test settlement** (`settlement: "test"`). This is the SACP `test_settlement` extension. `agent:sacp-verifier` uses it on reference and sandbox shops, including shop.linespotting.com for `SACP-TEST-USD-1`. The signed flow is `prepare`, then `confirm`, then `capture`, then `POST /sacp/v1/returns`. No real money moves. The automated check on this site sends `settlement: "test"`.
- **Live refundable 1.00 USD**. A production merchant shop that does not offer `test_settlement` uses this mode. The same signed calls capture a real refundable 1.00 USD order. `POST /sacp/v1/returns` refunds that order immediately.

The status link is shown on screen immediately after payment and sent by email. A customer can open it again at `/verification/status/` with the registration id (`RG-...`) and the payment reference. SACP is an open draft. It is not an ISO standard.

## Where the mark sits

PayPal, Visa, Trustpilot, and Norton put the mark in the page chrome. It stays visible. The click opens the issuer's own page. A window the visitor can drag is a chat widget. Trust marks do not do that.

On this site the seal is in the header and the footer of the living pages, including the homepage. Both copies link to `/verification/`. The Get Verified item in the document list still opens the short dialog. The seal itself does not.

Frozen copies under `/versions/` keep the text they were published with.

## Integration

The mark on the marketing pages and the shop is the current open draft. It is not an ISO standard. Alt text for that current seal is `SACP Verification Mark – Agentic Shopping Verification, open draft 1.5`.

The file in this repository is `assets/mark/sacp-verification-mark.png`. The site serves it at `/assets/mark/sacp-verification-mark.png`, with PNG and WebP copies at 512, 256, 128 and 64. Each paid version also has its own file under `assets/mark/versions/`, for example `versions/1.3.png` and `versions/1.4.png`.

A certificate shows the seal of the spec version it paid for. A yearly renewal keeps that version and keeps the renewal date. When the paid version is older than the current draft, the certificate page says that an upgrade is available. The displayed version stays on the paid seal until the one-time upgrade payment is confirmed.

### Embeddable badge

`/mark/{id}.svg` stays the badge URL. The SVG shows the paid version's seal, that version number, the certificate id, and the status (`Verified` or `Not verified`).

The verify JSON adds `spec_version`, `current_version`, and `upgrade_available`. Plugins read the paid version from that JSON. They do not hardcode a seal version.

`POST /api/upgrade/checkout` with `{ "certificate_id", "provider" }` starts the one-time upgrade. `provider` is `paypal` or `stripe`. PayPal is the first button on the certificate page. The price is 10 USD per domain plus VAT, from `UPGRADE_CENTS` in `pricing.mjs`. Stripe Checkout uses `mode=payment` and `allow_promotion_codes=true`. A confirmed payment sets `spec_version` to the current draft and leaves `paid_until` unchanged. The same payment id is a no-op the second time.

```html
<a href="https://standardagentcommerceprotocol.org/verify/AH-0123456789abcdef">
  <img src="https://standardagentcommerceprotocol.org/mark/AH-0123456789abcdef.svg"
       alt="SACP Verification Mark – Agentic Shopping Verification, open draft 1.5"
       width="240" height="320">
</a>
```

A saved copy of that image is not a certificate. The public check is `/verify/` plus the id.

## Anti-copy measures

- The image itself can be copied, but the **clickable link** always points to our domain.
- Status page is the single source of truth.
- Optional: shop-specific signed image URLs or token in query string.
- Domain ownership verification during onboarding.

## Klarna partnership angle

Klarna already operates in the agentic commerce space (Agentic Product Protocol for discovery, support for UCP/AP2, Nordics identity + payments).

Position SACP as the complementary full-flow layer (catalog + shipping + structured checkout handoff with BankID/Swish) that works alongside Klarna's product graph and payment methods.

Suggested outreach: technical integration for handoff methods + co-branded verification mark for shops using both.
