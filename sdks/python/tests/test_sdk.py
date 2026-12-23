from __future__ import annotations

import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from mock_merchant import MockMerchant
from sacp_sdk import (
    SacpClient,
    SacpError,
    content_digest,
    generate_ed25519,
    idempotency_key,
    mandate_headers,
    sign_request,
    terms_hash,
    verify_request,
)


class SigningTests(unittest.TestCase):
    def test_published_vector(self) -> None:
        vector = json.loads((REPO / "examples" / "example-signed-request.json").read_text())
        self.assertEqual(content_digest(vector["body"]), vector["headers"]["Content-Digest"])
        result = verify_request(
            vector["method"],
            vector["target_uri"],
            vector["headers"],
            vector["body"],
            vector["agent_public_jwk"],
            now=1796374870,
        )
        self.assertTrue(result["ok"])

    def test_sign_and_reject_tamper(self) -> None:
        keys = generate_ed25519()
        body = json.dumps({"items": [{"id": "sku-trail-43", "qty": 1}]}, separators=(",", ":"))
        key = idempotency_key("8e03978e-40d5-43e8-bc93-6894a57f9324")
        self.assertEqual(key, '"8e03978e-40d5-43e8-bc93-6894a57f9324"')
        headers = sign_request(
            "POST",
            "https://shop.example.se/sacp/v1/checkout/prepare",
            body,
            "agent:company-a",
            keys["private_jwk"],
            idempotency_key=key,
        )
        ok = verify_request(
            "POST",
            "https://shop.example.se/sacp/v1/checkout/prepare",
            headers,
            body,
            keys["public_jwk"],
        )
        self.assertTrue(ok["ok"])
        bad = verify_request(
            "POST",
            "https://shop.example.se/sacp/v1/checkout/prepare",
            headers,
            body + " ",
            keys["public_jwk"],
        )
        self.assertFalse(bad["ok"])
        self.assertEqual(bad["code"], "signature_invalid")

    def test_mandate_presentation(self) -> None:
        presented = mandate_headers({"mandate_ref": "https://authority.example.org/mandates/mnd_2026_12_0042"})
        self.assertEqual(presented["mandate_ref"], "https://authority.example.org/mandates/mnd_2026_12_0042")

    def test_terms_hash_shape(self) -> None:
        snapshot = json.loads((REPO / "examples" / "example-terms-snapshot.json").read_text())
        digest = terms_hash(snapshot)
        self.assertTrue(digest.startswith("sha256:"))
        self.assertEqual(len(digest), 71)


class ClientLayerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.merchant = MockMerchant()
        origin = cls.merchant.start()
        cls.client = SacpClient(
            origin,
            "agent:company-a",
            agent_name="Company A independent agent",
            private_jwk=cls.merchant.agent_keys["private_jwk"],
        )

    @classmethod
    def tearDownClass(cls) -> None:
        cls.merchant.stop()

    def test_layer_1_discovery(self) -> None:
        doc = self.client.discover()
        self.assertEqual(doc["protocol"], "sacp")
        self.assertEqual(doc["version"], "1.5.0-draft")
        self.assertEqual(doc["endpoints"]["catalog_search"], "/sacp/v1/catalog/search")

    def test_layer_2_catalog(self) -> None:
        page = self.client.get_catalog({"query": "trail"})
        self.assertEqual(page["items"][0]["id"], "sku-trail-43")
        self.assertEqual(page["items"][0]["price"]["amount"], "1290.00")
        product = self.client.get_product("sku-trail-43")
        self.assertEqual(product["gtin"], "7350012345678")

    def test_layer_3_shipping(self) -> None:
        quote = self.client.get_shipping_quotes([{"id": "sku-trail-43", "qty": 1}], {"country": "SE"})
        self.assertEqual(quote["options"][0]["method"], "home-delivery")
        with self.assertRaises(SacpError) as ctx:
            self.client.get_shipping_quotes([{"id": "sku-trail-43", "qty": 1}], {"country": "KP"})
        self.assertEqual(ctx.exception.code, "destination_restricted")

    def test_layer_4_handoff_and_idempotency(self) -> None:
        prepared = self.client.create_handoff(
            {
                "items": [{"id": "sku-trail-43", "qty": 1}],
                "shipping": {"method": "home-delivery", "destination": {"country": "SE"}},
                "payment_handoff": "swish",
            }
        )
        self.assertEqual(prepared["body"]["status"], "awaiting_human")
        self.assertEqual(prepared["body"]["handoff"]["type"], "swish")
        status = self.client.get_checkout(prepared["body"]["checkout_id"])
        self.assertEqual(status["body"]["agent_reference"]["key_id"], self.merchant.agent_keys["kid"])
        first = self.client.create_handoff(
            {
                "items": [{"id": "sku-trail-43", "qty": 1}],
                "shipping": {"method": "home-delivery", "destination": {"country": "SE"}},
                "payment_handoff": "swish",
            },
            idempotency="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        )
        second = self.client.create_handoff(
            {
                "items": [{"id": "sku-trail-43", "qty": 1}],
                "shipping": {"method": "home-delivery", "destination": {"country": "SE"}},
                "payment_handoff": "swish",
            },
            idempotency="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        )
        self.assertEqual(first["body"]["checkout_id"], second["body"]["checkout_id"])
        self.assertTrue(second["replayed"])

    def test_layer_5_cancel_and_errors(self) -> None:
        prepared = self.client.create_handoff(
            {
                "items": [{"id": "sku-trail-43", "qty": 1}],
                "shipping": {"method": "home-delivery", "destination": {"country": "SE"}},
                "payment_handoff": "iban",
            }
        )
        cancelled = self.client.cancel_checkout(prepared["body"]["checkout_id"], reason="buyer changed mind")
        self.assertEqual(cancelled["body"]["status"], "cancelled")
        with self.assertRaises(SacpError) as ctx:
            self.client.get_product("missing-sku")
        self.assertEqual(ctx.exception.status, 404)
        self.assertEqual(ctx.exception.code, "not_found")


if __name__ == "__main__":
    unittest.main()
