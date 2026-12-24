# SACP Python SDK

Client SDK and merchant schema helpers for the Standard Agent Commerce Protocol open draft `1.5.0-draft` (Apache 2.0). Python 3.10 or later. SACP is an open draft. It is not an ISO standard.

**Implement once. Sell to every AI agent.**

## Install

Runtime HTTP uses the standard library. RFC 9421 signing needs the optional `cryptography` extra. `httpx` is optional and unused unless you pass your own opener.

```bash
cd sdks/python
pip install -e ".[sign,dev]"
python -m pytest
```

You can also run `python -m unittest tests.test_sdk`.

## Quickstart

```python
from sacp_sdk import SacpClient, generate_ed25519

keys = generate_ed25519()
client = SacpClient(
    "https://shop.example.se",
    "agent:buyer-agent-7",
    agent_name="Example Buyer Agent",
    private_jwk=keys["private_jwk"],
)

discovery = client.discover()
catalog = client.get_catalog({"query": "trail running shoes"})
quotes = client.get_shipping_quotes(
    [{"id": catalog["items"][0]["id"], "qty": 1}],
    {"country": "SE"},
)
handoff = client.create_handoff({
    "items": [{"id": catalog["items"][0]["id"], "qty": 1}],
    "shipping": {"method": quotes["options"][0]["method"], "destination": {"country": "SE"}},
    "payment_handoff": (discovery.get("payment_handoff") or ["swish"])[0],
})
```

`create_handoff()` signs with RFC 9421, sends `Idempotency-Key`, and declares the checkout phase. A human handoff returns `awaiting_human` and a merchant `handoff` URL. The API does not carry a card number or a private key.

## Layers covered by tests

1. Discovery (`/.well-known/sacp.json`)
2. Catalog search and product read
3. Shipping quote
4. Checkout handoff, status and idempotent replay
5. Cancel and problem+json errors

Helpers: `sign_request`, `verify_request`, `idempotency_key`, `mandate_headers`, `discovery_document`, `parse_agent_lane`.

## Adapter interoperability with UCP and ACP

SACP keeps its own REST calls. UCP and ACP stay independently governed external adapters. This package does not implement those message formats.

Contact: info@linespotting.com
