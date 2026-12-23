from __future__ import annotations

import json
import os
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlparse

from sacp_sdk.errors import problem_body
from sacp_sdk.merchant import IdempotencyStore, NonceStore, discovery_document, parse_agent_lane, require_checkout_signature
from sacp_sdk.signing import generate_ed25519, terms_hash


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _id(prefix: str) -> str:
    return prefix + os.urandom(16).hex()


class MockMerchant:
    def __init__(self) -> None:
        self.keys = generate_ed25519()
        self.agent_keys = generate_ed25519()
        self.idem = IdempotencyStore()
        self.nonces = NonceStore()
        self.checkouts: dict[str, dict[str, Any]] = {}
        self.returns: dict[str, dict[str, Any]] = {}
        self.httpd: ThreadingHTTPServer | None = None
        self.thread: threading.Thread | None = None
        self.origin = ""

    def start(self) -> str:
        merchant = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:  # noqa: A003
                return

            def _read(self) -> str:
                length = int(self.headers.get("Content-Length") or 0)
                return self.rfile.read(length).decode("utf-8") if length else ""

            def _send(self, status: int, body: dict[str, Any], extra: dict[str, str] | None = None) -> None:
                payload = json.dumps(body).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/problem+json" if status >= 400 else "application/json")
                self.send_header("SACP-Version", "1.5")
                if extra:
                    for key, value in extra.items():
                        self.send_header(key, value)
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def do_GET(self) -> None:  # noqa: N802
                self._handle()

            def do_POST(self) -> None:  # noqa: N802
                self._handle()

            def _handle(self) -> None:
                parsed = urlparse(self.path)
                raw = self._read()
                body: dict[str, Any] = {}
                if raw:
                    try:
                        body = json.loads(raw)
                    except json.JSONDecodeError:
                        self._send(400, problem_body(400, "invalid_request", "Invalid request"))
                        return
                path = parsed.path
                if self.command == "GET" and path == "/.well-known/sacp.json":
                    self._send(200, discovery_document("Mock Company B Merchant"))
                    return
                if self.command == "GET" and path == "/.well-known/jwks.json":
                    self._send(200, {"keys": [merchant.keys["public_jwk"]]})
                    return
                checkout_phase = (
                    path.startswith("/sacp/v1/checkout")
                    or path == "/sacp/v1/returns"
                    or path.startswith("/sacp/v1/returns/")
                    or "/fulfillment" in path
                    or "/disputes" in path
                )
                headers = {k: v for k, v in self.headers.items()}
                if checkout_phase:
                    url = merchant.origin + path
                    signed = require_checkout_signature(
                        self.command, url, headers, raw, merchant.agent_keys["public_jwk"], merchant.nonces
                    )
                    if not signed["ok"]:
                        self._send(signed["problem"]["status"], signed["problem"])
                        return
                    lane = parse_agent_lane(headers, body, require_lane=True, expected_phase="checkout")
                    if not lane["ok"]:
                        self._send(lane["problem"]["status"], lane["problem"])
                        return
                if self.command == "POST" and path == "/sacp/v1/catalog/search":
                    items = [
                        {
                            "id": "sku-trail-43",
                            "name": "Trail running shoes, size 43",
                            "gtin": "7350012345678",
                            "price": {"amount": "1290.00", "currency": "SEK"},
                            "availability": "in_stock",
                            "offer_kind": "item",
                        }
                    ]
                    self._send(200, {"items": items, "next_cursor": None})
                    return
                if self.command == "GET" and path.startswith("/sacp/v1/catalog/product/"):
                    product_id = path.rsplit("/", 1)[-1]
                    if product_id != "sku-trail-43":
                        self._send(404, problem_body(404, "not_found", "Not found"))
                        return
                    self._send(
                        200,
                        {
                            "id": "sku-trail-43",
                            "name": "Trail running shoes, size 43",
                            "gtin": "7350012345678",
                            "price": {"amount": "1290.00", "currency": "SEK"},
                            "availability": "in_stock",
                        },
                    )
                    return
                if self.command == "POST" and path == "/sacp/v1/shipping/quote":
                    if (body.get("destination") or {}).get("country") == "KP":
                        self._send(422, problem_body(422, "destination_restricted", "Destination restricted"))
                        return
                    self._send(
                        200,
                        {
                            "options": [
                                {
                                    "method": "home-delivery",
                                    "carrier": "Example Carrier",
                                    "cost": {"amount": "59.00", "currency": "SEK"},
                                    "eta_date": "2026-12-30",
                                }
                            ],
                            "valid_until": "2026-12-30T00:00:00Z",
                        },
                    )
                    return
                if self.command == "POST" and path == "/sacp/v1/checkout/prepare":
                    key = self.headers.get("Idempotency-Key")
                    if not key:
                        self._send(400, problem_body(400, "idempotency_key_missing", "Idempotency-Key missing"))
                        return
                    begun = merchant.idem.begin(merchant.agent_keys["kid"], key, merchant.idem.fingerprint("POST", path, raw))
                    if begun["kind"] == "conflict":
                        self._send(begun["problem"]["status"], begun["problem"])
                        return
                    if begun["kind"] == "replay":
                        self._send(begun["status"], begun["body"], {"Idempotent-Replayed": "true"})
                        return
                    checkout_id = _id("co_")
                    expires = "2026-12-30T00:00:00Z"
                    snapshot = {
                        "sacp_terms_version": "1.1",
                        "quote_id": _id("q_"),
                        "merchant": {"id": "mock-b.example", "name": "Mock Company B Merchant", "origin": "https://mock-b.example"},
                        "items": [
                            {
                                "id": "sku-trail-43",
                                "name": "Trail running shoes, size 43",
                                "qty": 1,
                                "unit_price": "1290.00",
                                "line_total": "1290.00",
                                "availability": "in_stock",
                            }
                        ],
                        "currency": "SEK",
                        "settlement_currency": "SEK",
                        "subtotal": "1290.00",
                        "taxes": [{"type": "vat", "rate": "0.25", "amount": "269.80", "included": True}],
                        "shipping": {
                            "method": "home-delivery",
                            "carrier": "Example Carrier",
                            "cost": "59.00",
                            "eta_date": "2026-12-30",
                            "destination": {"country": "SE"},
                        },
                        "total": "1349.00",
                        "valid_from": _now(),
                        "valid_until": expires,
                    }
                    digest = terms_hash(snapshot)
                    agent_reference = {
                        "key_id": merchant.agent_keys["kid"],
                        "checkout_id": checkout_id,
                        "ref": merchant.agent_keys["kid"] + "/-/" + checkout_id,
                    }
                    checkout = {
                        "checkout_id": checkout_id,
                        "status": "awaiting_human",
                        "created_at": _now(),
                        "expires_at": expires,
                        "terms_hash": digest,
                        "handoff": {
                            "type": body.get("payment_handoff") or "swish",
                            "url": "https://mock-b.example/pay/" + checkout_id,
                            "expires_at": expires,
                            "status_url": merchant.origin + "/sacp/v1/checkout/" + checkout_id,
                        },
                        "agent_reference": agent_reference,
                    }
                    etag = '"etag-' + checkout_id + '"'
                    merchant.checkouts[checkout_id] = checkout
                    merchant.idem.finish(merchant.agent_keys["kid"], key, 200, checkout)
                    self._send(200, checkout, {"ETag": etag})
                    return
                if self.command == "GET" and path.startswith("/sacp/v1/checkout/") and path.count("/") == 4:
                    checkout_id = path.rsplit("/", 1)[-1]
                    checkout = merchant.checkouts.get(checkout_id)
                    if not checkout:
                        self._send(404, problem_body(404, "not_found", "Not found"))
                        return
                    self._send(200, checkout)
                    return
                if self.command == "POST" and path.endswith("/cancel"):
                    checkout_id = path.split("/")[-2]
                    checkout = merchant.checkouts.get(checkout_id)
                    if not checkout:
                        self._send(404, problem_body(404, "not_found", "Not found"))
                        return
                    checkout["status"] = "cancelled"
                    self._send(200, checkout)
                    return
                self._send(404, problem_body(404, "not_found", "Not found"))

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        host, port = self.httpd.server_address
        self.origin = "http://%s:%s" % (host, port)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        return self.origin

    def stop(self) -> None:
        if self.httpd:
            self.httpd.shutdown()
            self.httpd.server_close()
