from __future__ import annotations

import base64
import hashlib
import json
import os
import time
from typing import Any

from .canonical import canonicalize

try:
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
    from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat, PublicFormat
except ImportError:  # pragma: no cover
    Ed25519PrivateKey = None  # type: ignore
    Ed25519PublicKey = None  # type: ignore


def _require_crypto() -> None:
    if Ed25519PrivateKey is None:
        raise RuntimeError("RFC 9421 signing needs the optional extra: pip install sacp-sdk[sign]")


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def b64url_decode(text: str) -> bytes:
    pad = "=" * ((4 - len(text) % 4) % 4)
    return base64.urlsafe_b64decode(text + pad)


def sha256(data: bytes | str) -> bytes:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).digest()


def content_digest(body: str) -> str:
    return "sha-256=:" + b64(sha256(body)) + ":"


def terms_hash(snapshot: Any) -> str:
    return "sha256:" + sha256(canonicalize(snapshot)).hex()


def thumbprint(jwk: dict[str, Any]) -> str:
    canon = json.dumps({"crv": jwk["crv"], "kty": jwk["kty"], "x": jwk["x"]}, separators=(",", ":"))
    return b64url(sha256(canon))


def generate_ed25519() -> dict[str, Any]:
    _require_crypto()
    private = Ed25519PrivateKey.generate()
    public = private.public_key()
    x = b64url(public.public_bytes(Encoding.Raw, PublicFormat.Raw))
    d = b64url(private.private_bytes(Encoding.Raw, PrivateFormat.Raw, NoEncryption()))
    public_jwk = {"kty": "OKP", "crv": "Ed25519", "x": x, "use": "sig", "alg": "EdDSA"}
    kid = thumbprint(public_jwk)
    public_jwk["kid"] = kid
    private_jwk = {"kty": "OKP", "crv": "Ed25519", "x": x, "d": d, "kid": kid}
    return {"public_jwk": public_jwk, "private_jwk": private_jwk, "kid": kid}


def _private_key(jwk: dict[str, Any]):
    _require_crypto()
    return Ed25519PrivateKey.from_private_bytes(b64url_decode(jwk["d"]))


def _public_key(jwk: dict[str, Any]):
    _require_crypto()
    return Ed25519PublicKey.from_public_bytes(b64url_decode(jwk["x"]))


def signature_base(
    method: str,
    url: str,
    headers: dict[str, str],
    created: int,
    expires: int,
    nonce: str,
    keyid: str,
    tag: str,
    has_body: bool,
) -> tuple[str, str]:
    covered = ["@method", "@target-uri"]
    if has_body:
        covered.extend(["content-type", "content-digest"])
    covered.append("sacp-agent-id")
    if headers.get("idempotency-key"):
        covered.append("idempotency-key")
    if headers.get("if-match"):
        covered.append("if-match")
    lines = []
    for component in covered:
        if component == "@method":
            lines.append('"@method": ' + method.upper())
        elif component == "@target-uri":
            lines.append('"@target-uri": ' + url)
        else:
            lines.append('"' + component + '": ' + headers[component])
    params = (
        "("
        + " ".join('"' + c + '"' for c in covered)
        + ");created="
        + str(created)
        + ";expires="
        + str(expires)
        + ';nonce="'
        + nonce
        + '";keyid="'
        + keyid
        + '";alg="ed25519";tag="'
        + tag
        + '"'
    )
    lines.append('"@signature-params": ' + params)
    return "\n".join(lines), params


def sign_request(
    method: str,
    url: str,
    body: str,
    agent_id: str,
    private_jwk: dict[str, Any],
    idempotency_key: str | None = None,
    if_match: str | None = None,
    created: int | None = None,
    expires: int | None = None,
    nonce: str | None = None,
    tag: str = "sacp-1",
) -> dict[str, str]:
    created = int(time.time()) if created is None else created
    expires = created + 240 if expires is None else expires
    if expires - created > 300:
        raise ValueError("expires minus created must not exceed 300 seconds")
    nonce = nonce or ("n-" + b64url(os.urandom(12)))
    has_body = bool(body)
    digest = content_digest(body) if has_body else ""
    lower = {"sacp-agent-id": agent_id}
    if has_body:
        lower["content-type"] = "application/json"
        lower["content-digest"] = digest
    if idempotency_key:
        lower["idempotency-key"] = idempotency_key
    if if_match:
        lower["if-match"] = if_match
    keyid = private_jwk.get("kid") or thumbprint(private_jwk)
    base, params = signature_base(method, url, lower, created, expires, nonce, keyid, tag, has_body)
    signature = _private_key(private_jwk).sign(base.encode("utf-8"))
    headers = {
        "SACP-Agent-Id": agent_id,
        "Signature-Input": "sacp1=" + params,
        "Signature": "sacp1=:" + b64(signature) + ":",
    }
    if has_body:
        headers["Content-Type"] = "application/json"
        headers["Content-Digest"] = digest
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key
    if if_match:
        headers["If-Match"] = if_match
    return headers


def _header(headers: dict[str, str], name: str) -> str:
    if name in headers:
        return headers[name]
    lower = name.lower()
    for key, value in headers.items():
        if key.lower() == lower:
            return value
    return ""


def verify_request(
    method: str,
    url: str,
    headers: dict[str, str],
    body: str,
    public_jwk: dict[str, Any],
    tag: str = "sacp-1",
    now: int | None = None,
) -> dict[str, Any]:
    sig_input = _header(headers, "Signature-Input")
    sig = _header(headers, "Signature")
    if not sig_input or not sig:
        return {"ok": False, "code": "signature_required"}
    import re

    match = re.search(
        r'created=(\d+);expires=(\d+);nonce="([^"]+)";keyid="([^"]+)";alg="ed25519";tag="([^"]+)"',
        sig_input,
    )
    if not match or match.group(5) != tag:
        return {"ok": False, "code": "signature_invalid"}
    created = int(match.group(1))
    expires = int(match.group(2))
    now = int(time.time()) if now is None else now
    if expires - created > 300 or now > expires + 60 or now < created - 60:
        return {"ok": False, "code": "signature_expired"}
    has_body = bool(body)
    digest = _header(headers, "Content-Digest")
    if has_body and digest != content_digest(body):
        return {"ok": False, "code": "signature_invalid"}
    lower = {"sacp-agent-id": _header(headers, "SACP-Agent-Id")}
    if has_body:
        lower["content-type"] = _header(headers, "Content-Type") or "application/json"
        lower["content-digest"] = digest
    idem = _header(headers, "Idempotency-Key")
    if_match = _header(headers, "If-Match")
    if idem:
        lower["idempotency-key"] = idem
    if if_match:
        lower["if-match"] = if_match
    base, _params = signature_base(
        method, url, lower, created, expires, match.group(3), match.group(4), tag, has_body
    )
    raw = re.search(r":([A-Za-z0-9+/=]+):", sig)
    if not raw:
        return {"ok": False, "code": "signature_invalid"}
    try:
        _public_key(public_jwk).verify(base64.b64decode(raw.group(1)), base.encode("utf-8"))
    except Exception:
        return {"ok": False, "code": "signature_invalid"}
    return {"ok": True, "nonce": match.group(3), "keyid": match.group(4), "expires": expires}
