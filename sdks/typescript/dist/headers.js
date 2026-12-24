import { randomUUID } from "node:crypto";
import { SACP_VERSION_HEADER } from "./types.js";
/** Idempotency-Key is a Structured Field String (RFC 9651) in double quotes. */
export function idempotencyKey(value) {
    const raw = value || randomUUID();
    if (raw.startsWith('"') && raw.endsWith('"'))
        return raw;
    if (raw.length < 16 || raw.length > 255) {
        throw new Error("Idempotency-Key must be 16 to 255 characters before quoting");
    }
    return '"' + raw + '"';
}
export function shoppingAgent(id, name) {
    return name ? { id, name, agent_phase: "shopping" } : { id, agent_phase: "shopping" };
}
export function checkoutAgent(id, checkout_mode = "human_handoff", name) {
    return name
        ? { id, name, agent_phase: "checkout", checkout_mode }
        : { id, agent_phase: "checkout", checkout_mode };
}
export function agentLaneHeaders(agent) {
    const headers = {
        "SACP-Agent-Phase": agent.agent_phase,
        "SACP-Version": SACP_VERSION_HEADER,
    };
    if (agent.id)
        headers["SACP-Agent-Id"] = agent.id;
    if (agent.checkout_mode)
        headers["SACP-Checkout-Mode"] = agent.checkout_mode;
    return headers;
}
/** Mandate presentation for POST /checkout/prepare or confirm. A signature is never authority. */
export function mandateHeaders(authority) {
    const out = {};
    if (authority.mandate)
        out.mandate = authority.mandate;
    if (authority.mandate_ref)
        out.mandate_ref = authority.mandate_ref;
    if (authority.approvals)
        out.approvals = authority.approvals;
    return out;
}
export function defaultUserAgent(agentId, contact = "info@linespotting.com") {
    return "SACP-SDK/1.5.0-draft (" + agentId + "; " + contact + ")";
}
//# sourceMappingURL=headers.js.map