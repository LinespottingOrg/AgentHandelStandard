# Test shops

Live shops that speak Standard Agent Commerce Protocol draft 1.3.0. Checked 2026-12-13.

The current specification draft is 1.4.0. That draft is additive. These shops do not advertise the 1.4.0 capabilities. A shop response is not a certificate. The merchant stays the merchant of record. Reading this list does not place an order.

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

Galleri Haga can return an empty catalog. The other shops return products.

This list is not part of the normative draft. It is not an ISO standard.
