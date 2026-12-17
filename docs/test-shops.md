# Test shops

Live shops that speak Standard Agent Commerce Protocol draft 1.4.0. Checked 2026-12-16.

These shops advertise 1.4.0-draft. They do not advertise the optional 1.4 capabilities for split payments or disputes. An upgrade from an older advertised draft requires the verification payment for that draft and a passed test of the shop flow. Each later draft requires both again. A shop response is not a certificate. The merchant stays the merchant of record. Reading this list does not place an order.

Each shop serves `/.well-known/sacp.json`, `/.well-known/sacp`, and `/.well-known/agent-commerce`. The call prefix is `/sacp/v1`. The level is `rest-checkout`. `returns.create` is `POST /sacp/v1/returns`. That call is signed. It does not refund money.

The machine-readable list is [examples/test-shops.json](../examples/test-shops.json).

| Shop | Origin | Currency |
| --- | --- | --- |
| 3D Prints | https://3dprints.se | EUR |
| AI Adwords | https://aiadwords.com | SEK |
| ciscomeraki.systems | https://ciscomeraki.systems | USD |
| Click Training | https://clicktraining.org | EUR |
| CURE | https://cure.mt | SEK |
| Galleri Haga | https://gallerihaga.se | SEK |
| knivslip.org | https://www.knivslip.org | SEK |
| PostBoxPing | https://postboxping.com | USD |
| Sacred Valley Art | https://www.sacredvalley.art | EUR |
| LineSpotting shop | https://shop.linespotting.com | USD |

`SACP-TEST-USD-1` is the 1.00 USD registration article (100 minor units, no delivery). Two settlement modes apply:

- **Test settlement** (`settlement: "test"`, the SACP `test_settlement` extension). `agent:sacp-verifier` uses this on reference and sandbox shops, including shop.linespotting.com for `SACP-TEST-USD-1`. The signed `prepare`, `confirm`, `capture` and `POST /sacp/v1/returns` flow runs for 100 minor USD and no real money moves. The automated check on this site sends `settlement: "test"`.
- **Live refundable 1.00 USD**. A production merchant shop that does not offer `test_settlement` uses this mode. The same signed calls capture a real refundable 1.00 USD order, and `POST /sacp/v1/returns` refunds it immediately.

Galleri Haga can return an empty catalog. The other shops return products.

This list is not part of the normative draft. It is not an ISO standard.
