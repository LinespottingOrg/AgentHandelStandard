#!/usr/bin/env node
import { startMockMerchant } from "./mock-merchant.mjs";
import { runIndependentAgent, runLiveReadOnly } from "./agent.mjs";

function arg(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] || "";
}

const live = arg("--live");
if (live) {
  const report = await runLiveReadOnly(live.replace(/\/$/, ""));
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

const merchant = await startMockMerchant();
try {
  const report = await runIndependentAgent({
    origin: merchant.origin,
    privateKey: merchant.agentKeys.privateJwk,
    completeHandoff: async (checkoutId) => {
      const response = await fetch(merchant.origin + "/_demo/complete-handoff/" + checkoutId, { method: "POST" });
      if (!response.ok) throw new Error("demo handoff completion failed");
    },
    recordRefund: async (checkoutId) => {
      const response = await fetch(merchant.origin + "/_demo/record-refund/" + checkoutId, { method: "POST" });
      if (!response.ok) throw new Error("demo refund record failed");
    },
  });
  console.log(JSON.stringify(report, null, 2));
} finally {
  await merchant.close();
}
