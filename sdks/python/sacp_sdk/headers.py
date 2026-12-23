from __future__ import annotations

import uuid
from typing import Any

SACP_VERSION_HEADER = "1.5"


def idempotency_key(value: str | None = None) -> str:
    raw = value or str(uuid.uuid4())
    if raw.startswith('"') and raw.endswith('"'):
        return raw
    if len(raw) < 16 or len(raw) > 255:
        raise ValueError("Idempotency-Key must be 16 to 255 characters before quoting")
    return '"' + raw + '"'


def shopping_agent(agent_id: str, name: str | None = None) -> dict[str, Any]:
    agent = {"id": agent_id, "agent_phase": "shopping"}
    if name:
        agent["name"] = name
    return agent


def checkout_agent(agent_id: str, checkout_mode: str = "human_handoff", name: str | None = None) -> dict[str, Any]:
    agent = {"id": agent_id, "agent_phase": "checkout", "checkout_mode": checkout_mode}
    if name:
        agent["name"] = name
    return agent


def agent_lane_headers(agent: dict[str, Any]) -> dict[str, str]:
    headers = {
        "SACP-Agent-Phase": agent["agent_phase"],
        "SACP-Version": SACP_VERSION_HEADER,
    }
    if agent.get("id"):
        headers["SACP-Agent-Id"] = agent["id"]
    if agent.get("checkout_mode"):
        headers["SACP-Checkout-Mode"] = agent["checkout_mode"]
    return headers


def mandate_headers(authority: dict[str, Any]) -> dict[str, Any]:
    """Build the authority presentation. A signature is never authority."""
    out: dict[str, Any] = {}
    if authority.get("mandate"):
        out["mandate"] = authority["mandate"]
    if authority.get("mandate_ref"):
        out["mandate_ref"] = authority["mandate_ref"]
    if authority.get("approvals"):
        out["approvals"] = authority["approvals"]
    return out


def default_user_agent(agent_id: str, contact: str = "info@linespotting.com") -> str:
    return "SACP-SDK/1.5.0-draft (" + agent_id + "; " + contact + ")"
