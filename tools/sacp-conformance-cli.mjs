#!/usr/bin/env node
/** Probe a SACP store. Open draft 1.5.0. Not an ISO standard. */
const args = process.argv.slice(2);
function flag(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : "";
}
const target = (flag("--url") || args[0] || "").replace(/\/$/, "");
const key = flag("--key") || process.env.SACP_SANDBOX_KEY || "";
if (!target) {
  console.error("usage: node tools/sacp-conformance-cli.mjs --url https://shop.example [--key SANDBOX_KEY]");
  process.exit(2);
}
const headers = key ? { "X-SACP-Sandbox-Key": key, Authorization: "Bearer " + key, "content-type": "application/json" } : { "content-type": "application/json" };
const checks = [];
async function probe(name, fn) {
  try {
    checks.push({ name, pass: !!(await fn()) });
  } catch (err) {
    checks.push({ name, pass: false, error: String(err.message || err) });
  }
}
await probe("discovery", async () => {
  const r = await fetch(target + "/.well-known/sacp.json");
  const d = await r.json();
  return r.ok && d.protocol === "sacp" && !!d.endpoints?.catalog_product;
});
await probe("jwks", async () => (await fetch(target + "/.well-known/jwks.json")).ok);
const discovery = await (await fetch(target + "/.well-known/sacp.json")).json();
const searchPath = discovery.endpoints?.catalog_search || "/sacp/v1/catalog/search";
await probe("catalog.search", async () => {
  const r = await fetch(target + searchPath, { method: "POST", headers, body: JSON.stringify({ query: "sacp" }) });
  return r.status !== 402 && r.ok;
});
const report = {
  target,
  pass: checks.every((c) => c.pass),
  checks,
  verification_mark: "https://standardagentcommerceprotocol.org/#verify",
  price: "10 USD per domain per year plus VAT",
  note: "SACP is an open draft. It is not an ISO standard.",
};
console.log(JSON.stringify(report, null, 2));
process.exit(report.pass ? 0 : 1);
