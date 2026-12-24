/**
 * Company A independent agent. It talks only SACP 1.5.0-draft REST calls.
 * It has no custom integration with Company B beyond the discovery document.
 */
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sdk = await import(pathToFileURL(join(here, "../../sdks/typescript/dist/index.js")).href);

export async function runIndependentAgent(options) {
  const client = new sdk.SacpClient({
    origin: options.origin,
    agentId: options.agentId || "agent:company-a",
    agentName: options.agentName || "Company A independent agent",
    privateKey: options.privateKey,
  });

  const discovery = await client.discover();
  const catalog = await client.getCatalog({ query: options.query || "trail" });
  if (!catalog.items.length) {
    throw new Error("Catalog search returned no items");
  }
  const item = catalog.items[0];
  const quotes = await client.getShippingQuotes({
    items: [{ id: item.id, qty: 1 }],
    destination: { country: options.country || "SE" },
  });
  const prepared = await client.createHandoff({
    items: [{ id: item.id, qty: 1 }],
    shipping: { method: quotes.options[0].method, destination: { country: options.country || "SE" } },
    payment_handoff: discovery.payment_handoff?.[0] || "swish",
  });

  const report = {
    discovery: { protocol: discovery.protocol, version: discovery.version, environment: discovery.environment || "production" },
    catalog_item: { id: item.id, name: item.name, price: item.price },
    shipping: quotes.options[0],
    handoff: prepared.body,
    notes: [
      "SACP 1.5.0-draft is an open draft. It is not an ISO standard.",
      "human_handoff: the person completes payment with the merchant. The agent polls GET /checkout/{checkout_id}.",
      "POST /returns asks for goods to come back. It does not refund money.",
      "A money refund is the dispute resource when the shop advertises payments.disputes.",
      "Confirm is optional and exists only for autonomous checkout.",
    ],
  };

  if (options.completeHandoff) {
    await options.completeHandoff(prepared.body.checkout_id);
    const status = await client.getCheckout(prepared.body.checkout_id);
    report.order_status = status.body;
    if (status.body.order?.order_id && discovery.endpoints.order_fulfillment) {
      report.fulfillment = await client.getFulfillment(status.body.order.order_id);
    }
    if (discovery.capabilities.includes("returns.create")) {
      const created = await client.createReturn({
        checkout_id: prepared.body.checkout_id,
        order_id: status.body.order?.order_id,
        items: [{ id: item.id, qty: 1, reason: "size" }],
      });
      report.goods_return = created.body;
      if (discovery.endpoints.returns_read) {
        report.goods_return_status = await client.getReturn(created.body.return_id);
      }
    }
    if (options.recordRefund) {
      await options.recordRefund(prepared.body.checkout_id);
    }
    if (discovery.capabilities.includes("payments.disputes")) {
      const list = await client.listDisputes();
      const rows = list.disputes || list.items || [];
      report.refunds = rows.filter((row) => row.type === "refund");
    }
  }

  const cancelPrepared = await client.createHandoff({
    items: [{ id: item.id, qty: 1 }],
    shipping: { method: quotes.options[0].method, destination: { country: options.country || "SE" } },
    payment_handoff: "iban",
  });
  const cancelled = await client.cancelCheckout(cancelPrepared.body.checkout_id, { reason: "buyer changed mind" });
  report.cancelled = cancelled.body;
  return report;
}

export async function runLiveReadOnly(origin) {
  const client = new sdk.SacpClient({
    origin,
    agentId: "agent:company-a-live-readonly",
    agentName: "Company A independent agent",
  });
  const discovery = await client.discover();
  const catalog = await client.getCatalog({ query: "", limit: 5 });
  return {
    origin,
    discovery: {
      protocol: discovery.protocol,
      version: discovery.version,
      capabilities: discovery.capabilities,
      endpoints: discovery.endpoints,
    },
    catalog_count: catalog.items.length,
    first_item: catalog.items[0] || null,
    note: "Read-only discovery and catalog check. No order was placed. SACP is an open draft. It is not an ISO standard.",
  };
}
