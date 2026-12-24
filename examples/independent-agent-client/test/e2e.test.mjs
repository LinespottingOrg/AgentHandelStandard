import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startMockMerchant } from "../mock-merchant.mjs";
import { runIndependentAgent } from "../agent.mjs";

describe("independent agent and mock merchant", () => {
  let merchant;

  before(async () => {
    merchant = await startMockMerchant();
  });

  after(async () => {
    await merchant.close();
  });

  it("completes discovery, catalog, shipping, handoff, status, cancel, return and refund reads", async () => {
    const report = await runIndependentAgent({
      origin: merchant.origin,
      privateKey: merchant.agentKeys.privateJwk,
      completeHandoff: async (checkoutId) => {
        const response = await fetch(merchant.origin + "/_demo/complete-handoff/" + checkoutId, { method: "POST" });
        assert.equal(response.ok, true);
      },
      recordRefund: async (checkoutId) => {
        const response = await fetch(merchant.origin + "/_demo/record-refund/" + checkoutId, { method: "POST" });
        assert.equal(response.ok, true);
      },
    });

    assert.equal(report.discovery.protocol, "sacp");
    assert.equal(report.discovery.version, "1.5.0-draft");
    assert.equal(report.catalog_item.id, "sku-trail-43");
    assert.equal(report.shipping.method, "home-delivery");
    assert.equal(report.handoff.status, "awaiting_human");
    assert.equal(report.handoff.handoff.type, "swish");
    assert.equal(report.order_status.status, "confirmed");
    assert.ok(report.order_status.order.order_id);
    assert.equal(report.fulfillment.status, "in_transit");
    assert.equal(report.goods_return.status, "requested");
    assert.equal(report.goods_return_status.return_id, report.goods_return.return_id);
    assert.equal(report.refunds[0].type, "refund");
    assert.equal(report.refunds[0].status, "refunded");
    assert.equal(report.cancelled.status, "cancelled");
    assert.ok(report.notes.some((line) => line.includes("does not refund money")));
  });

  it("refuses an unsigned goods-return request", async () => {
    const response = await fetch(merchant.origin + "/sacp/v1/returns", {
      method: "POST",
      headers: { "content-type": "application/json", "SACP-Agent-Id": "agent:company-a", "SACP-Agent-Phase": "checkout", "SACP-Checkout-Mode": "human_handoff" },
      body: JSON.stringify({ checkout_id: "co_missing", items: [{ id: "sku-trail-43", qty: 1, reason: "size" }] }),
    });
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.code, "signature_required");
  });
});
