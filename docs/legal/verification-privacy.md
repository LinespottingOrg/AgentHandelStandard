# SACP Verification Privacy Notice

Version 2026-12-05. This notice explains how we process personal data when you order, pay for and use the SACP Verification Stamp on https://agentictradestandard.org. It is written to meet Articles 13 and 14 of the EU General Data Protection Regulation (GDPR, Regulation (EU) 2016/679), the UK GDPR and the Swedish Data Protection Act (2018:218).

## 1. Controller

LineSpotting AB, organisation number 559090-0253, Sweden. Contact for all data protection questions: info@linespotting.com. We have not appointed a data protection officer because the law does not require one for this processing.

## 2. What we process, why, and on which legal basis

| Data | Purpose | Legal basis | Kept for |
|---|---|---|---|
| Legal name, organisation number, VAT number, country, postal address | Contract, invoicing, VAT treatment, VIES check | Contract, Art. 6(1)(b); legal obligation, Art. 6(1)(c) (bookkeeping and VAT law) | 7 years after the end of the calendar year of the order (Swedish Accounting Act 1999:1078, chapter 7) |
| Contact name, email, phone | Running the order, sending the result, notices about the stamp | Contract, Art. 6(1)(b) | While the stamp is valid plus 24 months, then erased |
| Payment data from PayPal: order id, capture id, payer id, payer email, amount, currency, time | Proving payment, refunds, chargebacks, bookkeeping | Contract, Art. 6(1)(b); legal obligation, Art. 6(1)(c) | 7 years as above |
| Acceptance records: document, version, hash, time, IP address, user agent, name and email of the person who accepted | Proving which terms were agreed | Legitimate interest, Art. 6(1)(f) (to establish and defend legal claims) | 10 years after the order (general Swedish limitation period, Limitation Act 1981:130) |
| Shop domain, test product id, check reports, payment check evidence (order id, amount, VAT, receipt reference; never card data) | Performing the verification and issuing the stamp | Contract, Art. 6(1)(b) | While the stamp is valid plus 24 months |
| Public stamp record: organisation name, domain, version, levels, dates, status | Letting anyone, including AI agents, confirm a stamp | Contract, Art. 6(1)(b) | While valid plus 24 months; revocations stay listed for that period |
| Data subject requests | Handling your rights | Legal obligation, Art. 6(1)(c) | 3 years after the request is closed |

We do not use the data for marketing, profiling or automated decisions with legal or similarly significant effect. The PASS or FAIL result is an automated technical test of your servers, not a decision about a person. You may ask for a human review of any result.

The public stamp record contains no contact details. For a sole trader, the organisation name may be a person's name; you can ask us to show a trading name instead.

## 3. Where the data comes from

From you when you order, from PayPal when you pay, from the EU VIES service when we check a VAT number, and from your own servers when our agent runs the check.

## 4. Recipients and processors

| Recipient | Role | What | Transfer outside the EU/EEA |
|---|---|---|---|
| Cloudflare, Inc. and Cloudflare Ltd | Processor: hosting, database (D1), network security | All data in this notice | Possible. Covered by the EU-US Data Privacy Framework and the EU Standard Contractual Clauses in Cloudflare's data processing addendum |
| PayPal (Europe) S.à r.l. et Cie, S.C.A., Luxembourg | Independent controller for the payment | Payment data | Under PayPal's own privacy statement and transfer safeguards |
| European Commission (VIES) | Public authority service | VAT number and country | No |
| Swedish Tax Agency, auditors, courts | When the law requires | Accounting and contract data | No |

We do not sell personal data and do not share it for cross-context behavioural advertising.

## 5. Your rights

You have the right of access (Art. 15), rectification (Art. 16), erasure (Art. 17), restriction (Art. 18), data portability (Art. 20) and to object to processing based on legitimate interest (Art. 21). Erasure removes the contact person's name, email and phone at once. We keep invoicing and payment records as the law requires (Art. 17(3)(b), Swedish Accounting Act) and the acceptance records needed to establish or defend legal claims (Art. 17(3)(e)) until their retention periods in section 2 end.

How to use them:

1. Self-service: on your order page (the link with your order key) you can download all data about your order as JSON and erase your contact data.
2. Request form: https://agentictradestandard.org/verification/privacy-request/
3. Email: info@linespotting.com.

We answer within one month (Art. 12(3)). We may ask you to confirm your identity, normally by answering from the email address in the order.

## 6. Complaints

You can complain to the Swedish Authority for Privacy Protection (Integritetsskyddsmyndigheten, IMY), Box 8114, 104 20 Stockholm, https://www.imy.se, or to the data protection authority of the EU/EEA country where you live, work or where the alleged infringement took place (list: https://edpb.europa.eu/about-edpb/about-edpb/members_en). In the United Kingdom you can complain to the Information Commissioner's Office (ICO), https://ico.org.uk. We would appreciate the chance to resolve it first at info@linespotting.com.

## 7. United Kingdom

For UK customers this notice applies under the UK GDPR and the Data Protection Act 2018. Transfers from the UK rely on the UK adequacy regulations for the EEA and the UK Extension to the EU-US Data Privacy Framework or the UK International Data Transfer Addendum.

## 8. California (CCPA/CPRA) and other US states

We collect the categories in section 2 (identifiers, commercial information, internet activity limited to IP address and user agent at acceptance) for the business purposes in section 2. We do not sell or share personal information and do not use sensitive personal information. California residents may request to know, delete and correct their personal information, and will not be discriminated against for doing so. Use the channels in section 5.

## 9. Security

Data is encrypted in transit (TLS) and at rest at Cloudflare. Admin access requires a secret token kept in our password vault. Card data never reaches us. Personal data is never shown on public verification pages or in the public API.

## 10. Changes

We publish new versions on this page with a new version date. The version you saw when ordering is stored with your order.
