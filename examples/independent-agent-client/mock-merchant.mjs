/**
 * Local mock merchant for the independent agent demo.
 * Company B in this demo is a fictional local process, not a live shop.
 * Spec calls follow SACP 1.5.0-draft. Two demo-only routes simulate a person
 * completing a human handoff and a merchant recording a refund dispute.
 * Those demo routes are not part of the SACP draft.
 */
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sdk = await import(pathToFileURL(join(here, "../../sdks/typescript/dist/index.js")).href);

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
  const keys = sdk.generateEd25519();
  const agentKeys = options.agentKeys || sdk.generateEd25519();
  const idem = new sdk.IdempotencyStore();
  const nonces = new sdk.NonceStore();
  const checkouts = new Map();
  const returns = new Map();
  const disputes = new Map();
  const fulfillment = new Map();
  const returnedQty = new Map();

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
    const host = req.headers.host || "127.0.0.1";
    const url = new URL(req.url || "/", "http://" + host);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = {};
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        return send(res, 400, sdk.problemBody(400, "invalid_request", "Invalid request"));
      }
    }

    if (req.method === "GET" && (url.pathname === "/.well-known/sacp.json" || url.pathname === "/.well-known/sacp" || url.pathname === "/.well-known/agent-commerce")) {
      return send(res, 200, sdk.discoveryDocument({ origin: "http://" + host, name: "Mock Company B Merchant", environment: "sandbox" }));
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
      const signed = sdk.requireCheckoutSignature({
        method: req.method || "GET",
        url: "http://" + host + url.pathname,
        headers: req.headers,
        body: raw,
        publicKey: agentKeys.publicJwk,
        nonces,
      });
      if (!signed.ok) return send(res, signed.problem.status, signed.problem);
      const lane = sdk.parseAgentLane(req.headers, body, { requireLane: true, expectedPhase: "checkout" });
      if (!lane.ok) return send(res, lane.problem.status, lane.problem);
    }

    if (req.method === "POST" && url.pathname === "/sacp/v1/catalog/search") {
      const q = String(body.query || "").toLowerCase();
      const items = catalog.filter((item) => !q || item.name.toLowerCase().includes(q));
      return send(res, 200, { items, next_cursor: null });
    }
    const product = /^\/sacp\/v1\/catalog\/product\/([^/]+)$/.exec(url.pathname);
    if (req.method === "GET" && product) {
      const item = catalog.find((row) => row.id === product[1]);
      if (!item) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      return send(res, 200, item);
    }
    if (req.method === "POST" && url.pathname === "/sacp/v1/shipping/quote") {
      if (body.destination?.country === "KP") {
        return send(res, 422, sdk.problemBody(422, "destination_restricted", "Destination restricted"));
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
      if (!key) return send(res, 400, sdk.problemBody(400, "idempotency_key_missing", "Idempotency-Key missing"));
      const begun = idem.begin(agentKeys.kid, String(key), idem.fingerprint("POST", url.pathname, raw));
      if (begun.kind === "conflict") return send(res, begun.problem.status, begun.problem);
      if (begun.kind === "replay") return send(res, begun.status, begun.body, { "Idempotent-Replayed": "true" });
      const checkoutId = id("co_");
      const expires = "2026-12-30T00:00:00Z";
      const snapshot = {
        sacp_terms_version: "1.1",
        quote_id: id("q_"),
        merchant: { id: "mock-b.example", name: "Mock Company B Merchant", origin: "https://mock-b.example" },
        items: [{ id: "sku-trail-43", name: "Trail running shoes, size 43", qty: 1, unit_price: "1290.00", line_total: "1290.00", availability: "in_stock" }],
        currency: "SEK",
        settlement_currency: "SEK",
        subtotal: "1290.00",
        taxes: [{ type: "vat", rate: "0.25", amount: "269.80", included: true }],
        shipping: { method: body.shipping?.method || "home-delivery", carrier: "Example Carrier", cost: "59.00", eta_date: "2026-12-30", destination: { country: body.shipping?.destination?.country || "SE" } },
        total: "1349.00",
        valid_from: nowZ(),
        valid_until: expires,
      };
      const hash = sdk.termsHash(snapshot);
      const agent_reference = { key_id: agentKeys.kid, checkout_id: checkoutId, ref: agentKeys.kid + "/-/" + checkoutId };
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
          status_url: "http://" + host + "/sacp/v1/checkout/" + checkoutId,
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
      if (!checkout) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      return send(res, 200, checkout, { ETag: checkout.etag });
    }

    const cancelMatch = /^\/sacp\/v1\/checkout\/([^/]+)\/cancel$/.exec(url.pathname);
    if (req.method === "POST" && cancelMatch) {
      const key = req.headers["idempotency-key"];
      if (!key) return send(res, 400, sdk.problemBody(400, "idempotency_key_missing", "Idempotency-Key missing"));
      const checkout = checkouts.get(cancelMatch[1]);
      if (!checkout) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      if (checkout.status !== "awaiting_human" && checkout.status !== "ready_to_confirm") {
        return send(res, 409, sdk.problemBody(409, "checkout_state_conflict", "Checkout state conflict"));
      }
      checkout.status = "cancelled";
      return send(res, 200, checkout, { ETag: checkout.etag });
    }

    if (req.method === "POST" && url.pathname === "/sacp/v1/returns") {
      const key = req.headers["idempotency-key"];
      if (!key) return send(res, 400, sdk.problemBody(400, "idempotency_key_missing", "Idempotency-Key missing"));
      const checkout = checkouts.get(body.checkout_id);
      if (!checkout) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      for (const line of body.items || []) {
        const qtyKey = body.checkout_id + ":" + line.id;
        const already = returnedQty.get(qtyKey) || 0;
        const bought = (checkout.items || []).find((item) => item.id === line.id)?.qty || 1;
        if (already + line.qty > bought) {
          return send(res, 409, sdk.problemBody(409, "return_quantity_exceeded", "Return quantity exceeded"));
        }
        returnedQty.set(qtyKey, already + line.qty);
      }
      const ret = {
        return_id: id("ret_"),
        status: "requested",
        handoff: { type: "merchant", url: "https://mock-b.example/returns/handoff" },
        checkout_id: body.checkout_id,
        order_id: checkout.order?.order_id,
        items: body.items,
        created_at: nowZ(),
        agent_reference: checkout.agent_reference,
      };
      returns.set(ret.return_id, ret);
      return send(res, 200, ret);
    }
    const retGet = /^\/sacp\/v1\/returns\/([^/]+)$/.exec(url.pathname);
    if (req.method === "GET" && retGet) {
      const ret = returns.get(retGet[1]);
      if (!ret) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      return send(res, 200, ret);
    }
    const ful = /^\/sacp\/v1\/orders\/([^/]+)\/fulfillment$/.exec(url.pathname);
    if (req.method === "GET" && ful) {
      const row = fulfillment.get(ful[1]);
      if (!row) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      return send(res, 200, row);
    }
    if (req.method === "GET" && url.pathname === "/sacp/v1/payments/disputes") {
      return send(res, 200, { disputes: [...disputes.values()], next_cursor: null });
    }
    const dsp = /^\/sacp\/v1\/payments\/disputes\/([^/]+)$/.exec(url.pathname);
    if (req.method === "GET" && dsp) {
      const row = disputes.get(dsp[1]);
      if (!row) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      return send(res, 200, row);
    }

    // Demo-only: a person completed the merchant handoff. Not a SACP endpoint.
    const complete = /^\/_demo\/complete-handoff\/([^/]+)$/.exec(url.pathname);
    if (req.method === "POST" && complete) {
      const checkout = checkouts.get(complete[1]);
      if (!checkout) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      const orderId = id("ord_");
      checkout.status = "confirmed";
      checkout.order = { order_id: orderId, confirmed_at: nowZ(), agent_reference: checkout.agent_reference };
      fulfillment.set(orderId, {
        order_id: orderId,
        checkout_id: checkout.checkout_id,
        status: "in_transit",
        carrier: "Example Carrier",
        tracking_number: "TRK123",
        tracking_url: "https://mock-b.example/track/TRK123",
        updated_at: nowZ(),
        agent_reference: checkout.agent_reference,
      });
      return send(res, 200, { demo: true, checkout_id: checkout.checkout_id, order_id: orderId });
    }

    // Demo-only: merchant records a refund dispute after goods come back. Not a SACP write API.
    const refund = /^\/_demo\/record-refund\/([^/]+)$/.exec(url.pathname);
    if (req.method === "POST" && refund) {
      const checkout = checkouts.get(refund[1]);
      if (!checkout?.order) return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
      const disputeId = id("dsp_");
      const dispute = {
        dispute_id: disputeId,
        type: "refund",
        status: "refunded",
        amount: { amount: "1349.00", currency: "SEK" },
        order_id: checkout.order.order_id,
        checkout_id: checkout.checkout_id,
        agent_reference: checkout.agent_reference,
        opened_at: nowZ(),
        resolved_at: nowZ(),
        reason: "goods returned",
      };
      disputes.set(disputeId, dispute);
      checkout.dispute_id = disputeId;
      return send(res, 200, { demo: true, dispute });
    }

    return send(res, 404, sdk.problemBody(404, "not_found", "Not found"));
  });

  await new Promise((resolve) => server.listen(options.port || 0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    origin: "http://127.0.0.1:" + port,
    keys,
    agentKeys,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const merchant = await startMockMerchant();
  console.log("Mock Company B merchant listening on " + merchant.origin);
  console.log("SACP 1.5.0-draft open draft. Not an ISO standard.");
}
