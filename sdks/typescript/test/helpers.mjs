import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import {
  discoveryDocument,
  generateEd25519,
  IdempotencyStore,
  NonceStore,
  parseAgentLane,
  problemBody,
  requireCheckoutSignature,
  termsHash,
} from "../dist/index.js";

function id(prefix) {
  return prefix + randomBytes(16).toString("hex");
}

function nowZ() {
  return new Date().toISOString().replace(/\.\d+Z$/, "Z");
}

function send(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": status >= 400 ? "application/problem+json" : "application/json",
    "SACP-Version": "1.5",
    ...headers,
  });
  res.end(payload);
}

export async function startMockMerchant(options = {}) {
  const keys = generateEd25519();
  const agentKeys = options.agentKeys || generateEd25519();
  const idem = new IdempotencyStore();
  const nonces = new NonceStore();
  const checkouts = new Map();
  const returns = new Map();
  const disputes = new Map();
  const fulfillment = new Map();
  const catalog = [
    {
      id: "sku-trail-43",
      name: "Trail running shoes, size 43",
      gtin: "7350012345678",
      price: { amount: "1290.00", currency: "SEK" },
      availability: "in_stock",
      offer_kind: "item",
    },
  ];

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = {};
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        return send(res, 400, problemBody(400, "invalid_request", "Invalid request"));
      }
    }

    if (req.method === "GET" && url.pathname === "/.well-known/sacp.json") {
      const doc = discoveryDocument({
        origin: "http://127.0.0.1",
        name: "Mock Company B Merchant",
        environment: "sandbox",
      });
      return send(res, 200, doc);
    }
    if (req.method === "GET" && url.pathname === "/.well-known/jwks.json") {
      return send(res, 200, { keys: [keys.publicJwk] });
    }

    const checkoutPhase =
      url.pathname.startsWith("/sacp/v1/checkout") ||
      url.pathname === "/sacp/v1/returns" ||
      url.pathname.startsWith("/sacp/v1/returns/") ||
      url.pathname.includes("/fulfillment") ||
      url.pathname.includes("/disputes");

    if (checkoutPhase) {
      const signed = requireCheckoutSignature({
        method: req.method || "GET",
        url: "http://127.0.0.1:" + server.address().port + url.pathname,
        headers: req.headers,
        body: raw,
        publicKey: agentKeys.publicJwk,
        nonces,
      });
      if (!signed.ok) return send(res, signed.problem.status, signed.problem);
      const lane = parseAgentLane(req.headers, body, { requireLane: true, expectedPhase: "checkout" });
      if (!lane.ok) return send(res, lane.problem.status, lane.problem);
    }

    if (req.method === "POST" && url.pathname === "/sacp/v1/catalog/search") {
      const q = String(body.query || "").toLowerCase();
      const items = catalog.filter((item) => !q || item.name.toLowerCase().includes(q) || item.id.includes(q));
      return send(res, 200, { items, next_cursor: null });
    }
    const product = /^\/sacp\/v1\/catalog\/product\/([^/]+)$/.exec(url.pathname);
    if (req.method === "GET" && product) {
      const item = catalog.find((row) => row.id === product[1]);
      if (!item) return send(res, 404, problemBody(404, "not_found", "Not found"));
      return send(res, 200, item);
    }
    if (req.method === "POST" && url.pathname === "/sacp/v1/shipping/quote") {
      if (body.destination?.country === "KP") {
        return send(res, 422, problemBody(422, "destination_restricted", "Destination restricted"));
      }
      return send(res, 200, {
        options: [
          {
            method: "home-delivery",
            carrier: "Example Carrier",
            cost: { amount: "59.00", currency: "SEK" },
            eta_date: "2026-12-30",
          },
        ],
        valid_until: "2026-12-30T00:00:00Z",
      });
    }

    if (req.method === "POST" && url.pathname === "/sacp/v1/checkout/prepare") {
      const key = req.headers["idempotency-key"];
      if (!key) return send(res, 400, problemBody(400, "idempotency_key_missing", "Idempotency-Key missing"));
      const begun = idem.begin(agentKeys.kid, String(key), idem.fingerprint("POST", url.pathname, raw));
      if (begun.kind === "conflict") return send(res, begun.problem.status, begun.problem);
      if (begun.kind === "replay") {
        return send(res, begun.status, begun.body, { "Idempotent-Replayed": "true" });
      }
      const checkoutId = id("co_");
      const expires = "2026-12-30T00:00:00Z";
      const snapshot = {
        sacp_terms_version: "1.1",
        quote_id: id("q_"),
        merchant: { id: "mock-b.example", name: "Mock Company B Merchant", origin: "https://mock-b.example" },
        items: [
          {
            id: "sku-trail-43",
            name: "Trail running shoes, size 43",
            qty: 1,
            unit_price: "1290.00",
            line_total: "1290.00",
            availability: "in_stock",
          },
        ],
        currency: "SEK",
        settlement_currency: "SEK",
        subtotal: "1290.00",
        taxes: [{ type: "vat", rate: "0.25", amount: "269.80", included: true }],
        shipping: {
          method: "home-delivery",
          carrier: "Example Carrier",
          cost: "59.00",
          eta_date: "2026-12-30",
          destination: { country: "SE" },
        },
        total: "1349.00",
        valid_from: nowZ(),
        valid_until: expires,
      };
      const hash = termsHash(snapshot);
      const agent_reference = {
        key_id: agentKeys.kid,
        checkout_id: checkoutId,
        ref: agentKeys.kid + "/-/" + checkoutId,
      };
      const checkout = {
        checkout_id: checkoutId,
        status: "awaiting_human",
        created_at: nowZ(),
        expires_at: expires,
        terms_hash: hash,
        terms: snapshot,
        handoff: {
          type: body.payment_handoff || "swish",
          url: "https://mock-b.example/pay/" + checkoutId,
          expires_at: expires,
          status_url: "http://127.0.0.1/sacp/v1/checkout/" + checkoutId,
        },
        terms_check: { status: "match", terms_hash: hash },
        agent_reference,
        items: body.items || [{ id: "sku-trail-43", qty: 1 }],
      };
      const etag = '"etag-' + checkoutId + '"';
      checkout.etag = etag;
      checkouts.set(checkoutId, checkout);
      idem.finish(agentKeys.kid, String(key), 200, checkout);
      return send(res, 200, checkout, { ETag: etag });
    }

    const statusMatch = /^\/sacp\/v1\/checkout\/([^/]+)$/.exec(url.pathname);
    if (req.method === "GET" && statusMatch) {
      const checkout = checkouts.get(statusMatch[1]);
      if (!checkout) return send(res, 404, problemBody(404, "not_found", "Not found"));
      return send(res, 200, checkout, { ETag: checkout.etag });
    }

    const cancelMatch = /^\/sacp\/v1\/checkout\/([^/]+)\/cancel$/.exec(url.pathname);
    if (req.method === "POST" && cancelMatch) {
      const key = req.headers["idempotency-key"];
      if (!key) return send(res, 400, problemBody(400, "idempotency_key_missing", "Idempotency-Key missing"));
      const checkout = checkouts.get(cancelMatch[1]);
      if (!checkout) return send(res, 404, problemBody(404, "not_found", "Not found"));
      if (checkout.status !== "awaiting_human" && checkout.status !== "ready_to_confirm") {
        return send(res, 409, problemBody(409, "checkout_state_conflict", "Checkout state conflict"));
      }
      checkout.status = "cancelled";
      return send(res, 200, checkout, { ETag: checkout.etag });
    }

    if (req.method === "POST" && url.pathname === "/sacp/v1/returns") {
      const key = req.headers["idempotency-key"];
      if (!key) return send(res, 400, problemBody(400, "idempotency_key_missing", "Idempotency-Key missing"));
      const checkout = checkouts.get(body.checkout_id);
      if (!checkout) return send(res, 404, problemBody(404, "not_found", "Not found"));
      const ret = {
        return_id: id("ret_"),
        status: "requested",
        handoff: { type: "merchant", url: "https://mock-b.example/returns/handoff" },
        checkout_id: body.checkout_id,
        items: body.items,
        created_at: nowZ(),
        agent_reference: checkout.agent_reference,
      };
      returns.set(ret.return_id, ret);
      return send(res, 200, ret);
    }

    return send(res, 404, problemBody(404, "not_found", "Not found"));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const origin = "http://127.0.0.1:" + port;

  function completeHandoff(checkoutId) {
    const checkout = checkouts.get(checkoutId);
    if (!checkout) throw new Error("missing checkout");
    const orderId = id("ord_");
    checkout.status = "confirmed";
    checkout.order = {
      order_id: orderId,
      confirmed_at: nowZ(),
      agent_reference: checkout.agent_reference,
    };
    fulfillment.set(orderId, {
      order_id: orderId,
      checkout_id: checkoutId,
      status: "in_transit",
      carrier: "Example Carrier",
      tracking_number: "TRK123",
      tracking_url: "https://mock-b.example/track/TRK123",
      updated_at: nowZ(),
      agent_reference: checkout.agent_reference,
    });
    const disputeId = id("dsp_");
    disputes.set(disputeId, {
      dispute_id: disputeId,
      type: "refund",
      status: "refunded",
      amount: { amount: "1349.00", currency: "SEK" },
      order_id: orderId,
      checkout_id: checkoutId,
      agent_reference: checkout.agent_reference,
      opened_at: nowZ(),
      resolved_at: nowZ(),
      reason: "goods returned",
    });
    checkout.dispute_id = disputeId;
    return checkout;
  }

  return {
    origin,
    keys,
    agentKeys,
    checkouts,
    completeHandoff,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
