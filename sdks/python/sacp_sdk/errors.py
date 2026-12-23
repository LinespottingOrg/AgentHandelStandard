from __future__ import annotations

from typing import Any


class SacpError(Exception):
    def __init__(self, problem: dict[str, Any]):
        super().__init__(problem.get("detail") or problem.get("title") or problem.get("code"))
        self.problem = problem
        self.status = int(problem.get("status") or 0)
        self.code = str(problem.get("code") or "invalid_request")
        self.retryable = bool(problem.get("retryable"))


def problem_body(status: int, code: str, title: str, extra: dict[str, Any] | None = None) -> dict[str, Any]:
    body = {
        "type": "https://standardagentcommerceprotocol.org/api/#err-" + code,
        "title": title,
        "status": status,
        "code": code,
        "retryable": status in (429, 503) or code == "signature_expired",
    }
    if extra:
        body.update(extra)
    return body
