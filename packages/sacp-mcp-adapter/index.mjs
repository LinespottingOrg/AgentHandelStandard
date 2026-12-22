/** Zero-dependency SACP to MCP adapter. Open draft 1.5.0. Not an ISO standard. */

const TOOLS = [
  { name: "sacp_discover", description: "Read SACP discovery", method: "GET", path: "/.well-known/sacp.json", phase: "shopping" },
  { name: "sacp_search", description: "Search the catalog", method: "POST", path: "catalog_search", phase: "shopping" },
  { name: "sacp_product", description: "Read one product", method: "GET", path: "catalog_product", phase: "shopping" },
  { name: "sacp_shipping_quote", description: "Quote shipping", method: "POST", path: "shipping_quote", phase: "shopping" },
  { name: "sacp_negotiate", description: "Negotiate an offer", method: "POST", path: "negotiation_offer", phase: "shopping" },
  { name: "sacp_collect", description: "Collect items", method: "POST", path: "collection_items", phase: "shopping" },
  { name: "sacp_checkout_prepare", description: "Prepare checkout", method: "POST", path: "checkout_prepare", phase: "checkout" },
  { name: "sacp_checkout_status", description: "Read checkout", method: "GET", path: "checkout_status", phase: "checkout" },
  { name: "sacp_return_create", description: "Create a goods return", method: "POST", path: "returns_create", phase: "checkout" },
  { name: "sacp_return_get", description: "Read a return", method: "GET", path: "returns_read", phase: "checkout" },
  { name: "sacp_fulfillment", description: "Read fulfillment", method: "GET", path: "order_fulfillment", phase: "checkout" },
];

export async function discover(base, headers = {}) {
  const res = await fetch(base.replace(/\/$/, "") + "/.well-known/sacp.json", { headers });
  if (!res.ok) throw new Error("discovery failed " + res.status);
  return res.json();
}

export async function listTools(base, headers = {}) {
  const doc = await discover(base, headers);
  return TOOLS.filter((t) => t.name === "sacp_discover" || doc.endpoints?.[t.path] || doc.endpoints);
}

function fill(path, args) {
  return path.replace(/\{([^}]+)\}/g, (_, k) => encodeURIComponent(args[k] || ""));
}

export async function callTool(base, name, args = {}, headers = {}) {
  const doc = name === "sacp_discover" ? null : await discover(base, headers);
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error("unknown tool " + name);
  let path = tool.path.startsWith("/") ? tool.path : doc.endpoints[tool.path];
  if (!path) throw new Error("shop does not advertise " + tool.path);
  path = fill(path, args);
  const url = base.replace(/\/$/, "") + path;
  const init = { method: tool.method, headers: { ...headers, "content-type": "application/json", "SACP-Agent-Phase": tool.phase } };
  if (tool.method === "POST") init.body = JSON.stringify(args.body || args);
  const res = await fetch(url, init);
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, body: json };
}
