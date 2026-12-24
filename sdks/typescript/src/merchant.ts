import { problemBody } from "./errors.js";
import { contentDigest, termsHash, verifyRequest } from "./signing.js";
import type { AgentLane, JsonWebKeyOkp, Problem } from "./types.js";
import type { KeyObject } from "node:crypto";

export { contentDigest, termsHash, verifyRequest, problemBody };

export type AgentLaneCheck =
  | { ok: true; agent: AgentLane }
  | { ok: false; problem: Problem };

export function parseAgentLane(
  headers: Headers | Record<string, string | undefined>,
  body?: { agent?: AgentLane },
  options: { requireLane?: boolean; expectedPhase?: "shopping" | "checkout" } = {},
): AgentLaneCheck {
  const get = (name: string): string => {
    if (typeof (headers as Headers).get === "function") return (headers as Headers).get(name) || "";
    const rec = headers as Record<string, string | undefined>;
    return rec[name] || rec[name.toLowerCase()] || "";
  };
  const headerPhase = get("SACP-Agent-Phase") || get("sacp-agent-phase");
  const headerId = get("SACP-Agent-Id") || get("sacp-agent-id");
  const headerMode = get("SACP-Checkout-Mode") || get("sacp-checkout-mode");
  const bodyAgent = body?.agent;
  if (bodyAgent && headerPhase && bodyAgent.agent_phase !== headerPhase) {
    return { ok: false, problem: problemBody(400, "phase_conflict", "Phase conflict") };
  }
  const phase = (bodyAgent?.agent_phase || headerPhase) as AgentLane["agent_phase"] | "";
  if (options.requireLane && !phase) {
    return { ok: false, problem: problemBody(400, "phase_undeclared", "Phase undeclared") };
  }
  if (options.expectedPhase && phase && phase !== options.expectedPhase) {
    return { ok: false, problem: problemBody(400, "phase_mismatch", "Phase mismatch") };
  }
  const checkout_mode = (bodyAgent?.checkout_mode || headerMode || undefined) as AgentLane["checkout_mode"];
  if (phase === "checkout" && !checkout_mode) {
    return { ok: false, problem: problemBody(400, "invalid_request", "Invalid request", { detail: "checkout_mode is required" }) };
  }
  return {
    ok: true,
    agent: {
      id: bodyAgent?.id || headerId || undefined,
      name: bodyAgent?.name,
      agent_phase: (phase || "shopping") as AgentLane["agent_phase"],
      checkout_mode,
    },
  };
}

export class IdempotencyStore {
  private readonly rows = new Map<string, { fingerprint: string; status: number; body: unknown; inflight: boolean }>();

  fingerprint(method: string, path: string, body: string): string {
    return method.toUpperCase() + " " + path + " " + body;
  }

  begin(agentKey: string, idempotencyKey: string, fingerprint: string):
    | { kind: "fresh" }
    | { kind: "replay"; status: number; body: unknown }
    | { kind: "conflict"; problem: Problem } {
    const key = agentKey + "\n" + idempotencyKey;
    const row = this.rows.get(key);
    if (!row) {
      this.rows.set(key, { fingerprint, status: 0, body: null, inflight: true });
      return { kind: "fresh" };
    }
    if (row.inflight) {
      return { kind: "conflict", problem: problemBody(409, "idempotency_in_progress", "Idempotency in progress") };
    }
    if (row.fingerprint !== fingerprint) {
      return { kind: "conflict", problem: problemBody(422, "idempotency_key_reuse", "Idempotency-Key reused") };
    }
    return { kind: "replay", status: row.status, body: row.body };
  }

  finish(agentKey: string, idempotencyKey: string, status: number, body: unknown): void {
    const key = agentKey + "\n" + idempotencyKey;
    const row = this.rows.get(key);
    if (!row) return;
    if (status >= 500) {
      this.rows.delete(key);
      return;
    }
    row.status = status;
    row.body = body;
    row.inflight = false;
  }
}

export class NonceStore {
  private readonly seen = new Map<string, number>();

  remember(keyid: string, nonce: string, expires: number, now = Math.floor(Date.now() / 1000)): boolean {
    this.gc(now);
    const key = keyid + ":" + nonce;
    if (this.seen.has(key)) return false;
    this.seen.set(key, expires + 60);
    return true;
  }

  private gc(now: number): void {
    for (const [key, until] of this.seen) {
      if (until < now) this.seen.delete(key);
    }
  }
}

export function requireCheckoutSignature(input: {
  method: string;
  url: string;
  headers: Headers | Record<string, string | undefined>;
  body?: string;
  publicKey: KeyObject | JsonWebKeyOkp;
  nonces?: NonceStore;
}): { ok: true; keyid: string } | { ok: false; problem: Problem } {
  const verified = verifyRequest(input);
  if (!verified.ok) {
    const title = verified.code.replace(/_/g, " ");
    return { ok: false, problem: problemBody(401, verified.code, title.charAt(0).toUpperCase() + title.slice(1)) };
  }
  if (input.nonces && !input.nonces.remember(verified.keyid, verified.nonce, verified.expires)) {
    return { ok: false, problem: problemBody(401, "replay_detected", "Replay detected") };
  }
  return { ok: true, keyid: verified.keyid };
}

export function discoveryDocument(input: {
  origin: string;
  name: string;
  basePath?: string;
  environment?: "production" | "sandbox";
}): Record<string, unknown> {
  const base = input.basePath || "/sacp/v1";
  return {
    protocol: "sacp",
    version: "1.5.0-draft",
    name: input.name,
    environment: input.environment || "sandbox",
    capabilities: [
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
    endpoints: {
      catalog_search: base + "/catalog/search",
      catalog_product: base + "/catalog/product/{id}",
      shipping_quote: base + "/shipping/quote",
      negotiation_offer: base + "/negotiation/offer",
      collection_items: base + "/collection/items",
      checkout_prepare: base + "/checkout/prepare",
      checkout_status: base + "/checkout/{checkout_id}",
      checkout_cancel: base + "/checkout/{checkout_id}/cancel",
      returns_create: base + "/returns",
      returns_read: base + "/returns/{return_id}",
      disputes: base + "/payments/disputes",
      dispute: base + "/payments/disputes/{dispute_id}",
      order_fulfillment: base + "/orders/{order_id}/fulfillment",
      jwks: "/.well-known/jwks.json",
    },
    payment_handoff: ["swish", "iban", "card", "crypto"],
    identity_handoff: ["bankid"],
    extensions: {
      rest: {
        profile: "1.5",
        level: "rest-checkout",
        versions: ["1"],
        jwks_uri: "/.well-known/jwks.json",
        signature: {
          algorithms: ["ed25519", "ecdsa-p256-sha256"],
          required_for: ["checkout"],
          max_clock_skew_seconds: 60,
          max_validity_seconds: 300,
          mtls: false,
        },
        idempotency: { retention_seconds: 86400 },
        pagination: { default_limit: 20, max_limit: 100 },
        max_body_bytes: 1048576,
        webhooks: false,
      },
    },
  };
}
