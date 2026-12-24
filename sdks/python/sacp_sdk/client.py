from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Callable

from .errors import SacpError, problem_body
from .headers import (
    SACP_VERSION_HEADER,
    agent_lane_headers,
    checkout_agent,
    default_user_agent,
    idempotency_key,
    shopping_agent,
)
from .signing import sign_request

DISCOVERY_PATH = "/.well-known/sacp.json"


class SacpClient:
    def __init__(
        self,
        origin: str,
        agent_id: str,
        agent_name: str | None = None,
        private_jwk: dict[str, Any] | None = None,
        user_agent: str | None = None,
        opener: Callable[..., Any] | None = None,
        sign_shopping: bool = False,
    ):
        self.origin = origin.rstrip("/")
        self.agent_id = agent_id
        self.agent_name = agent_name
        self.private_jwk = private_jwk
        self.user_agent = user_agent or default_user_agent(agent_id)
        self.opener = opener
        self.sign_shopping = sign_shopping
        self._discovery: dict[str, Any] | None = None

    def discover(self) -> dict[str, Any]:
        status, _headers, body = self._http("GET", DISCOVERY_PATH, None, shopping=True, sign=False)
        if body.get("protocol") != "sacp":
            raise SacpError(problem_body(400, "invalid_request", "Invalid request", {"detail": "protocol is not sacp"}))
        self._discovery = body
        return body

    def get_catalog(self, query: dict[str, Any] | None = None) -> dict[str, Any]:
        discovery = self._ensure()
        payload = dict(query or {})
        payload["agent"] = shopping_agent(self.agent_id, self.agent_name)
        _status, _headers, body = self._http(
            "POST",
            self._endpoint(discovery, "catalog_search"),
            payload,
            shopping=True,
            sign=self._should_sign_shopping(discovery),
        )
        return body

    def get_product(self, product_id: str) -> dict[str, Any]:
        discovery = self._ensure()
        path = self._endpoint(discovery, "catalog_product").replace("{id}", product_id)
        _status, _headers, body = self._http("GET", path, None, shopping=True, sign=self._should_sign_shopping(discovery))
        return body

    def get_shipping_quotes(self, items: list[dict[str, Any]], destination: dict[str, Any]) -> dict[str, Any]:
        discovery = self._ensure()
        payload = {
            "agent": shopping_agent(self.agent_id, self.agent_name),
            "items": items,
            "destination": destination,
        }
        _status, _headers, body = self._http(
            "POST",
            self._endpoint(discovery, "shipping_quote"),
            payload,
            shopping=True,
            sign=self._should_sign_shopping(discovery),
        )
        return body

    def create_handoff(self, request: dict[str, Any], idempotency: str | None = None, checkout_mode: str = "human_handoff") -> dict[str, Any]:
        discovery = self._ensure()
        payload = dict(request)
        payload["agent"] = checkout_agent(self.agent_id, checkout_mode, self.agent_name)
        status, headers, body = self._http(
            "POST",
            self._endpoint(discovery, "checkout_prepare"),
            payload,
            shopping=False,
            sign=True,
            idempotency=True,
            idempotency_value=idempotency,
            checkout_mode=checkout_mode,
        )
        return {"status": status, "headers": headers, "body": body, "etag": headers.get("ETag") or headers.get("etag"), "replayed": (headers.get("Idempotent-Replayed") or headers.get("idempotent-replayed")) == "true"}

    def get_checkout(self, checkout_id: str) -> dict[str, Any]:
        discovery = self._ensure()
        path = self._endpoint(discovery, "checkout_status").replace("{checkout_id}", checkout_id)
        status, headers, body = self._http("GET", path, None, shopping=False, sign=True, checkout_mode="human_handoff")
        return {"status": status, "headers": headers, "body": body, "etag": headers.get("ETag") or headers.get("etag")}

    def cancel_checkout(self, checkout_id: str, reason: str | None = None, idempotency: str | None = None) -> dict[str, Any]:
        discovery = self._ensure()
        path = self._endpoint(discovery, "checkout_cancel").replace("{checkout_id}", checkout_id)
        payload: dict[str, Any] = {"agent": checkout_agent(self.agent_id, "human_handoff", self.agent_name)}
        if reason:
            payload["reason"] = reason
        status, headers, body = self._http(
            "POST", path, payload, shopping=False, sign=True, idempotency=True, idempotency_value=idempotency, checkout_mode="human_handoff"
        )
        return {"status": status, "headers": headers, "body": body}

    def create_return(self, request: dict[str, Any], idempotency: str | None = None) -> dict[str, Any]:
        discovery = self._ensure()
        payload = dict(request)
        payload["agent"] = checkout_agent(self.agent_id, "human_handoff", self.agent_name)
        status, headers, body = self._http(
            "POST",
            self._endpoint(discovery, "returns_create"),
            payload,
            shopping=False,
            sign=True,
            idempotency=True,
            idempotency_value=idempotency,
            checkout_mode="human_handoff",
        )
        return {"status": status, "headers": headers, "body": body}

    def get_return(self, return_id: str) -> dict[str, Any]:
        discovery = self._ensure()
        path = self._endpoint(discovery, "returns_read").replace("{return_id}", return_id)
        _status, _headers, body = self._http("GET", path, None, shopping=False, sign=True, checkout_mode="human_handoff")
        return body

    def list_disputes(self) -> dict[str, Any]:
        discovery = self._ensure()
        _status, _headers, body = self._http("GET", self._endpoint(discovery, "disputes"), None, shopping=False, sign=True, checkout_mode="human_handoff")
        return body

    def get_dispute(self, dispute_id: str) -> dict[str, Any]:
        discovery = self._ensure()
        path = self._endpoint(discovery, "dispute").replace("{dispute_id}", dispute_id)
        _status, _headers, body = self._http("GET", path, None, shopping=False, sign=True, checkout_mode="human_handoff")
        return body

    def get_fulfillment(self, order_id: str) -> dict[str, Any]:
        discovery = self._ensure()
        path = self._endpoint(discovery, "order_fulfillment").replace("{order_id}", order_id)
        _status, _headers, body = self._http("GET", path, None, shopping=False, sign=True, checkout_mode="human_handoff")
        return body

    def _ensure(self) -> dict[str, Any]:
        return self._discovery or self.discover()

    def _endpoint(self, discovery: dict[str, Any], key: str) -> str:
        path = (discovery.get("endpoints") or {}).get(key)
        if not path:
            raise SacpError(problem_body(404, "not_found", "Not found", {"detail": "Discovery document has no endpoint " + key}))
        return path

    def _should_sign_shopping(self, discovery: dict[str, Any]) -> bool:
        if self.sign_shopping:
            return True
        rest = ((discovery.get("extensions") or {}).get("rest") or {})
        required = ((rest.get("signature") or {}).get("required_for") or [])
        return "shopping" in required

    def _http(
        self,
        method: str,
        path: str,
        body: dict[str, Any] | None,
        *,
        shopping: bool,
        sign: bool,
        idempotency: bool = False,
        idempotency_value: str | None = None,
        checkout_mode: str = "human_handoff",
    ) -> tuple[int, dict[str, str], dict[str, Any]]:
        url = path if path.startswith("http") else self.origin + path
        raw = "" if body is None else json.dumps(body, separators=(",", ":"), ensure_ascii=False)
        agent = shopping_agent(self.agent_id, self.agent_name) if shopping else checkout_agent(self.agent_id, checkout_mode, self.agent_name)
        headers = {
            "Accept": "application/json, application/problem+json",
            "User-Agent": self.user_agent,
            **agent_lane_headers(agent),
        }
        if raw:
            headers["Content-Type"] = "application/json"
        idem = None
        if idempotency:
            idem = idempotency_key(idempotency_value)
            headers["Idempotency-Key"] = idem
        if sign:
            if not self.private_jwk:
                raise SacpError(problem_body(401, "signature_required", "Signature required", {"detail": "Checkout calls must be signed."}))
            headers.update(
                sign_request(method, url, raw, self.agent_id, self.private_jwk, idempotency_key=idem)
            )
        status, resp_headers, text = self._send(method, url, headers, raw)
        parsed: dict[str, Any]
        try:
            parsed = json.loads(text) if text else {}
        except json.JSONDecodeError:
            parsed = problem_body(status, "invalid_request", "Invalid request", {"detail": text[:200]})
        if status >= 400:
            if "code" not in parsed:
                parsed = problem_body(status, "invalid_request", "Invalid request", {"detail": text[:200]})
            raise SacpError(parsed)
        return status, resp_headers, parsed

    def _send(self, method: str, url: str, headers: dict[str, str], raw: str) -> tuple[int, dict[str, str], str]:
        if self.opener:
            return self.opener(method, url, headers, raw)
        data = raw.encode("utf-8") if raw else None
        request = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(request) as response:
                text = response.read().decode("utf-8")
                return response.status, {k: v for k, v in response.headers.items()}, text
        except urllib.error.HTTPError as err:
            text = err.read().decode("utf-8")
            return err.code, {k: v for k, v in err.headers.items()}, text
