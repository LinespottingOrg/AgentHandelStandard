from __future__ import annotations

import time
from typing import Any

from .errors import problem_body
from .signing import verify_request


def parse_agent_lane(
    headers: dict[str, str],
    body: dict[str, Any] | None = None,
    require_lane: bool = False,
    expected_phase: str | None = None,
) -> dict[str, Any]:
    def get(name: str) -> str:
        for key, value in headers.items():
            if key.lower() == name.lower():
                return value
        return ""

    body_agent = (body or {}).get("agent") or {}
    header_phase = get("SACP-Agent-Phase")
    if body_agent.get("agent_phase") and header_phase and body_agent.get("agent_phase") != header_phase:
        return {"ok": False, "problem": problem_body(400, "phase_conflict", "Phase conflict")}
    phase = body_agent.get("agent_phase") or header_phase
    if require_lane and not phase:
        return {"ok": False, "problem": problem_body(400, "phase_undeclared", "Phase undeclared")}
    if expected_phase and phase and phase != expected_phase:
        return {"ok": False, "problem": problem_body(400, "phase_mismatch", "Phase mismatch")}
    checkout_mode = body_agent.get("checkout_mode") or get("SACP-Checkout-Mode") or None
    if phase == "checkout" and not checkout_mode:
        return {"ok": False, "problem": problem_body(400, "invalid_request", "Invalid request")}
    return {
        "ok": True,
        "agent": {
            "id": body_agent.get("id") or get("SACP-Agent-Id") or None,
            "name": body_agent.get("name"),
            "agent_phase": phase or "shopping",
            "checkout_mode": checkout_mode,
        },
    }


class IdempotencyStore:
    def __init__(self) -> None:
        self.rows: dict[str, dict[str, Any]] = {}

    def fingerprint(self, method: str, path: str, body: str) -> str:
        return method.upper() + " " + path + " " + body

    def begin(self, agent_key: str, idempotency_key: str, fingerprint: str) -> dict[str, Any]:
        key = agent_key + "\n" + idempotency_key
        row = self.rows.get(key)
        if not row:
            self.rows[key] = {"fingerprint": fingerprint, "status": 0, "body": None, "inflight": True}
            return {"kind": "fresh"}
        if row["inflight"]:
            return {"kind": "conflict", "problem": problem_body(409, "idempotency_in_progress", "Idempotency in progress")}
        if row["fingerprint"] != fingerprint:
            return {"kind": "conflict", "problem": problem_body(422, "idempotency_key_reuse", "Idempotency-Key reused")}
        return {"kind": "replay", "status": row["status"], "body": row["body"]}

    def finish(self, agent_key: str, idempotency_key: str, status: int, body: Any) -> None:
        key = agent_key + "\n" + idempotency_key
        row = self.rows.get(key)
        if not row:
            return
        if status >= 500:
            del self.rows[key]
            return
        row["status"] = status
        row["body"] = body
        row["inflight"] = False


class NonceStore:
    def __init__(self) -> None:
        self.seen: dict[str, int] = {}

    def remember(self, keyid: str, nonce: str, expires: int, now: int | None = None) -> bool:
        now = int(time.time()) if now is None else now
        for key, until in list(self.seen.items()):
            if until < now:
                del self.seen[key]
        key = keyid + ":" + nonce
        if key in self.seen:
            return False
        self.seen[key] = expires + 60
        return True


def require_checkout_signature(
    method: str,
    url: str,
    headers: dict[str, str],
    body: str,
    public_jwk: dict[str, Any],
    nonces: NonceStore | None = None,
) -> dict[str, Any]:
    verified = verify_request(method, url, headers, body, public_jwk)
    if not verified.get("ok"):
        code = verified.get("code") or "signature_invalid"
        return {"ok": False, "problem": problem_body(401, code, code.replace("_", " ").title())}
    if nonces and not nonces.remember(verified["keyid"], verified["nonce"], verified["expires"]):
        return {"ok": False, "problem": problem_body(401, "replay_detected", "Replay detected")}
    return {"ok": True, "keyid": verified["keyid"]}


def discovery_document(name: str, base_path: str = "/sacp/v1", environment: str = "sandbox") -> dict[str, Any]:
    return {
        "protocol": "sacp",
        "version": "1.5.0-draft",
        "name": name,
        "environment": environment,
        "capabilities": [
            "catalog.search",
            "catalog.product",
            "shipping.quote",
            "negotiation.offer",
            "collection.items",
            "checkout.handoff",
            "checkout.status",
            "terms.binding",
            "agent.lane",
            "rest.profile",
            "returns.create",
            "returns.read",
            "payments.disputes",
            "orders.fulfillment",
        ],
        "endpoints": {
            "catalog_search": base_path + "/catalog/search",
            "catalog_product": base_path + "/catalog/product/{id}",
            "shipping_quote": base_path + "/shipping/quote",
            "negotiation_offer": base_path + "/negotiation/offer",
            "collection_items": base_path + "/collection/items",
            "checkout_prepare": base_path + "/checkout/prepare",
            "checkout_status": base_path + "/checkout/{checkout_id}",
            "checkout_cancel": base_path + "/checkout/{checkout_id}/cancel",
            "returns_create": base_path + "/returns",
            "returns_read": base_path + "/returns/{return_id}",
            "disputes": base_path + "/payments/disputes",
            "dispute": base_path + "/payments/disputes/{dispute_id}",
            "order_fulfillment": base_path + "/orders/{order_id}/fulfillment",
            "jwks": "/.well-known/jwks.json",
        },
        "payment_handoff": ["swish", "iban", "card", "crypto"],
        "identity_handoff": ["bankid"],
        "extensions": {
            "rest": {
                "profile": "1.5",
                "level": "rest-checkout",
                "versions": ["1"],
                "jwks_uri": "/.well-known/jwks.json",
                "signature": {
                    "algorithms": ["ed25519", "ecdsa-p256-sha256"],
                    "required_for": ["checkout"],
                    "max_clock_skew_seconds": 60,
                    "max_validity_seconds": 300,
                    "mtls": False,
                },
                "idempotency": {"retention_seconds": 86400},
                "pagination": {"default_limit": 20, "max_limit": 100},
                "max_body_bytes": 1048576,
                "webhooks": False,
            }
        },
    }
