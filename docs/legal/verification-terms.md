# SACP Verification Terms

Version 2026-12-05. These terms apply to every order of the SACP Verification Stamp on https://agentictradestandard.org.

## 1. Who we are

The service is provided by LineSpotting AB, a Swedish limited company, organisation number 559090-0253 ("we"). Contact: info@linespotting.com.

## 2. What you buy

1. One verification of the shop domain(s) named in the order against the SACP version in force on the order date (now 1.3.0-draft).
2. The verification has three parts. (a) An automated conformance test of your discovery document and REST endpoints under the SACP REST profile: `rest-core` at minimum, and `rest-checkout` if you advertise it. (b) A shopping check: our verification agent finds your test product (about 1 USD, for example 1.00 USD or 10.00 SEK, with no shipping) and, if you advertise checkout, prepares a signed checkout through SACP with `human_handoff`. (c) A payment check, where checkout is offered: we complete that one test purchase through your own checkout by card (Stripe or equivalent) with our verification payment method, and record the order status read back through your API or webhook, the amount, currency, VAT, terms hash, the receipt email and the `agent_reference` in the order. You keep the test payment; it is not refunded and is not part of our price. Swish and other methods that need BankID are not used. We never receive or store card data from you. Until the payment check is automated it is a manual step by our staff; a stamp then shows the level `payment-verified` once it passes.
3. If the result is PASS, we issue a stamp with a unique id, the version tested, the levels passed, the issue date and an expiry date 12 months later. The stamp is valid only while https://agentictradestandard.org/verify/ lists it as valid.
4. If the result is FAIL, you get the test report. You may fix the findings and run the check again up to 4 more times within 30 days of payment at no extra cost.
5. `rest-enterprise` is not certified by the automated check. It needs a separate manual review.

## 3. What the stamp certifies, and what it does not

1. It certifies only that, on the check date, the named domain answered the listed SACP tests as the report shows.
2. It does not certify the shop's products, delivery, prices, solvency, security, data protection, legal compliance, payment handling or fraud controls. It is not an ISO certification, not a trust mark for consumers in any legal sense, and not an endorsement.
3. SACP 1.3.0 is a draft. Later versions may change the requirements. A stamp names the version it was tested against.

## 4. Price and payment

1. The price is 10.00 USD per verification order, plus VAT where it applies: Swedish VAT 25 % for customers in Sweden, reverse charge for EU businesses outside Sweden with a valid VAT number (checked in VIES), and VAT for other EU consumers as shown before payment. No EU VAT is charged outside the EU; local rules may apply.
2. Payment is made through PayPal to LineSpotting AB. We do not receive or store card numbers. We store the PayPal order id, capture id, payer id and payer email to prove the payment.
3. The receipt is shown on your order page and can be downloaded there.

## 5. Your obligations

1. You confirm that you are entitled to have the named domains tested, and that the test product and endpoints may be called by our agent.
2. The information you give (legal name, organisation and VAT number, address, contact) must be correct. You must tell us about changes.
3. You use the stamp only for the domain and period on its verification page, always linked to that page, and in line with the Stamp Licence (EULA).

## 6. Revocation

We may revoke a stamp, with a reason in the public revocation list, if: the stamp is used for another domain or after expiry; the artwork is altered or used misleadingly; the information in the order was false; the payment is reversed or charged back; or the domain stops answering the tested requirements and does not fix this within 14 days of our notice. Revocation is not a refund ground unless it was our error.

## 7. Right of withdrawal and refunds

1. Consumers in the EU/EEA have a 14 day right of withdrawal. By starting the check you ask us to perform the service at once and acknowledge that the right of withdrawal ends when the service has been fully performed (Article 16(a), Directive 2011/83/EU; Swedish Distance Contracts Act, 2005:59, chapter 2, section 11).
2. If no check has been run, we refund the full price on request within 14 days of payment.
3. If the check could not run because of an error on our side, we run it again or refund the full price.
4. A FAIL result is not a refund ground. Otherwise mandatory consumer rights are not limited.

## 8. Liability

1. We perform the check with reasonable care. The report reflects the answers your servers gave at that time.
2. To the extent the law allows, our total liability under one order is limited to the amount you paid for it. We are not liable for indirect loss, lost profit, lost data, or loss caused by third parties, including agents or shoppers relying on the stamp.
3. Nothing in these terms limits liability for intent or gross negligence, or a consumer's mandatory rights.

## 9. Personal data

We process personal data as described in the SACP Verification Privacy Notice. For business customers we act as an independent controller.

## 10. Changes, law and disputes

1. We may change these terms for future orders. The version you accepted, with its hash, is stored with your order.
2. Swedish law applies, without its conflict-of-law rules. A consumer keeps the protection of the mandatory law of their country of residence.
3. Disputes go to the Swedish general courts, with Stockholm District Court as first instance for business customers. Consumers in Sweden may also turn to the National Board for Consumer Disputes (ARN), and EU consumers to their national consumer bodies.
