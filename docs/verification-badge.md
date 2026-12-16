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

## Where the mark sits

PayPal, Visa, Trustpilot, and Norton put the mark in the page chrome. It stays visible. The click opens the issuer's own page. A window the visitor can drag is a chat widget. Trust marks do not do that.

On this site the seal is in the header and the footer of the living pages, including the homepage. Both copies link to `/verification/`. The Get Verified item in the document list still opens the short dialog. The seal itself does not.

Frozen copies under `/versions/` keep the text they were published with.

## Integration

The mark is one image: the SACP Verification Mark for this open draft. It is not an ISO standard. Alt text is `SACP Verification Mark – Agentic Shopping Verification, open draft 1.4`.

The file in this repository is `assets/mark/sacp-verification-mark.png`. The site serves it at `/assets/mark/sacp-verification-mark.png`, with PNG and WebP copies at 512, 256, 128 and 64.

### Embeddable badge

`/mark/{id}.svg` stays the badge URL. The SVG shows the mark and, as before, the certificate id and the status (`Verified` or `Not verified`).

```html
<a href="https://standardagentcommerceprotocol.org/verify/AH-0123456789abcdef">
  <img src="https://standardagentcommerceprotocol.org/mark/AH-0123456789abcdef.svg"
       alt="SACP Verification Mark – Agentic Shopping Verification, open draft 1.4"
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
