"""SACP 1.5.0-draft client SDK. Open draft. Apache-2.0. Not an ISO standard."""

from .client import SacpClient
from .errors import SacpError, problem_body
from .headers import (
    agent_lane_headers,
    checkout_agent,
    default_user_agent,
    idempotency_key,
    mandate_headers,
    shopping_agent,
)
from .merchant import IdempotencyStore, NonceStore, discovery_document, parse_agent_lane, require_checkout_signature
from .signing import content_digest, generate_ed25519, sign_request, terms_hash, thumbprint, verify_request
from .canonical import canonicalize

SACP_VERSION = "1.5.0-draft"

__all__ = [
    "SACP_VERSION",
    "SacpClient",
    "SacpError",
    "problem_body",
    "agent_lane_headers",
    "checkout_agent",
    "default_user_agent",
    "idempotency_key",
    "mandate_headers",
    "shopping_agent",
    "IdempotencyStore",
    "NonceStore",
    "discovery_document",
    "parse_agent_lane",
    "require_checkout_signature",
    "content_digest",
    "generate_ed25519",
    "sign_request",
    "terms_hash",
    "thumbprint",
    "verify_request",
    "canonicalize",
]
