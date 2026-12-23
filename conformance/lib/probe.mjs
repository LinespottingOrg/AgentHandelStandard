/** Live five-layer probe against a SACP shop URL. */
import { validateNamed } from "./schema.mjs";

function joinUrl(base, path) {
  if (!path) return base;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return base.replace(/\/$/, "") + path;
}

async function fetchJson(url, opts = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal, headers: { accept: "application/json", ...(opts.headers || {}) } });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { res, json, text };
  } finally {
    clearTimeout(t);
  }
}

function check(id, layer, level, status, detail) {
  return { id, layer, level, status, detail };
}

export async function probeShop(baseUrl, registry, options = {}) {
  const checks = [];
  const timeoutMs = options.timeoutMs || 15000;
  const agent = {
    id: "agent:sacp-conformance",
    name: "SACP conformance CLI",
    agent_phase: "shopping",
  };
  const headers = {
    "content-type": "application/json",
    "SACP-Agent-Id": agent.id,
    "SACP-Agent-Phase": "shopping",
    "SACP-Version": "1.5.0-draft",
  };

  let discovery = null;
  try {
    const { res, json } = await fetchJson(joinUrl(baseUrl, "/.well-known/sacp.json"), {}, timeoutMs);
    if (!res.ok || !json) {
      checks.push(check("discovery.document", "discovery", 1, "fail", "HTTP " + res.status + " or non-JSON"));
    } else {
      const errors = validateNamed(json, "discovery.schema.json", null, registry);
      discovery = json;
      checks.push(
        check(
          "discovery.document",
          "discovery",
          1,
          errors.length ? "fail" : "pass",
          errors.length ? errors[0] : "discovery document matches discovery.schema.json",
        ),
      );
      if (json.version && json.version !== "1.5.0-draft") {
        checks.push(check("discovery.version", "discovery", 1, "warn", "shop advertises " + json.version + "; suite targets 1.5.0-draft"));
      } else if (json.version === "1.5.0-draft") {
        checks.push(check("discovery.version", "discovery", 1, "pass", "version 1.5.0-draft"));
      }
    }
  } catch (err) {
    checks.push(check("discovery.document", "discovery", 1, "fail", String(err.message || err)));
  }

  const jwksPath = discovery?.extensions?.rest?.jwks_uri || discovery?.endpoints?.jwks || "/.well-known/jwks.json";
  try {
    const { res, json } = await fetchJson(joinUrl(baseUrl, jwksPath), {}, timeoutMs);
    if (!res.ok || !json) {
      checks.push(check("discovery.jwks", "discovery", 2, discovery?.extensions?.rest ? "fail" : "skip", "JWKS HTTP " + res.status));
    } else {
      const errors = validateNamed(json, "rest.schema.json", "/$defs/Jwks", registry);
      checks.push(check("discovery.jwks", "discovery", 2, errors.length ? "fail" : "pass", errors.length ? errors[0] : "JWKS matches rest.schema.json Jwks"));
    }
  } catch (err) {
    checks.push(check("discovery.jwks", "discovery", 2, "warn", String(err.message || err)));
  }

  const searchPath = discovery?.endpoints?.catalog_search;
  let productId = options.productId || "";
  if (!searchPath) {
    checks.push(check("catalog.search", "catalog", 1, "fail", "discovery.endpoints.catalog_search missing"));
  } else {
    try {
      const { res, json } = await fetchJson(
        joinUrl(baseUrl, searchPath),
        { method: "POST", headers, body: JSON.stringify({ agent, query: options.query || "sacp", limit: 5 }) },
        timeoutMs,
      );
      if (res.status === 401 || res.status === 402 || res.status === 403) {
        checks.push(check("catalog.search", "catalog", 1, "skip", "HTTP " + res.status + " (auth or paid sandbox)"));
      } else if (!res.ok || !json) {
        checks.push(check("catalog.search", "catalog", 1, "fail", "HTTP " + res.status));
      } else {
        const errors = validateNamed(json, "rest.schema.json", "/$defs/ProductList", registry);
        checks.push(check("catalog.search", "catalog", 1, errors.length ? "fail" : "pass", errors.length ? errors[0] : "ProductList valid"));
        if (!productId && json.items && json.items[0] && json.items[0].id) productId = json.items[0].id;
        if (json.next_cursor !== null && typeof json.next_cursor !== "string") {
          checks.push(check("catalog.pagination", "catalog", 1, "fail", "next_cursor must be string or null"));
        } else {
          checks.push(check("catalog.pagination", "catalog", 1, "pass", "pagination field present"));
        }
      }
    } catch (err) {
      checks.push(check("catalog.search", "catalog", 1, "fail", String(err.message || err)));
    }
  }

  const productTpl = discovery?.endpoints?.catalog_product;
  if (!productTpl) {
    checks.push(check("catalog.product", "catalog", 1, "fail", "discovery.endpoints.catalog_product missing"));
  } else if (!productId) {
    checks.push(check("catalog.product", "catalog", 1, "skip", "no product id from search"));
  } else {
    try {
      const path = productTpl.replace("{id}", encodeURIComponent(productId));
      const { res, json } = await fetchJson(joinUrl(baseUrl, path), { headers }, timeoutMs);
      if (!res.ok || !json) {
        checks.push(check("catalog.product", "catalog", 1, "fail", "HTTP " + res.status));
      } else {
        const errors = validateNamed(json, "rest.schema.json", "/$defs/Product", registry);
        const priceOk = json.price && typeof json.price.amount === "string" && typeof json.price.currency === "string";
        checks.push(
          check(
            "catalog.product",
            "catalog",
            1,
            errors.length || !priceOk ? "fail" : "pass",
            errors.length ? errors[0] : priceOk ? "Product valid, price is Money" : "price is not a Money object",
          ),
        );
      }
    } catch (err) {
      checks.push(check("catalog.product", "catalog", 1, "fail", String(err.message || err)));
    }
  }

  const shipPath = discovery?.endpoints?.shipping_quote;
  if (!shipPath) {
    checks.push(check("shipping.quote", "shipping", 1, "fail", "discovery.endpoints.shipping_quote missing"));
  } else if (!productId) {
    checks.push(check("shipping.quote", "shipping", 1, "skip", "no product id for quote"));
  } else {
    try {
      const { res, json } = await fetchJson(
        joinUrl(baseUrl, shipPath),
        {
          method: "POST",
          headers,
          body: JSON.stringify({ agent, items: [{ id: productId, qty: 1 }], destination: { country: options.country || "SE" } }),
        },
        timeoutMs,
      );
      if (res.status === 401 || res.status === 402 || res.status === 403) {
        checks.push(check("shipping.quote", "shipping", 1, "skip", "HTTP " + res.status));
      } else if (!res.ok || !json) {
        checks.push(check("shipping.quote", "shipping", 1, "fail", "HTTP " + res.status));
      } else {
        const errors = validateNamed(json, "rest.schema.json", "/$defs/ShippingQuoteResponse", registry);
        checks.push(check("shipping.quote", "shipping", 1, errors.length ? "fail" : "pass", errors.length ? errors[0] : "ShippingQuoteResponse valid"));
      }
    } catch (err) {
      checks.push(check("shipping.quote", "shipping", 1, "fail", String(err.message || err)));
    }
  }

  const preparePath = discovery?.endpoints?.checkout_prepare;
  if (!preparePath) {
    checks.push(check("handoff.prepare", "handoff", 1, "skip", "checkout_prepare not advertised"));
    checks.push(check("handoff.schema", "handoff", 1, "skip", "checkout not advertised"));
  } else {
    const checkoutHeaders = {
      ...headers,
      "SACP-Agent-Phase": "checkout",
      "SACP-Checkout-Mode": "human_handoff",
      "Idempotency-Key": "conformance-" + Date.now(),
    };
    const body = {
      agent: { ...agent, agent_phase: "checkout", checkout_mode: "human_handoff" },
      items: productId ? [{ id: productId, qty: 1 }] : [],
    };
    try {
      const { res, json } = await fetchJson(
        joinUrl(baseUrl, preparePath),
        { method: "POST", headers: checkoutHeaders, body: JSON.stringify(body) },
        timeoutMs,
      );
      if (res.status === 401 || res.status === 403) {
        checks.push(check("handoff.prepare", "handoff", 2, "skip", "HTTP " + res.status + ": checkout requires a signature or mandate"));
        checks.push(check("handoff.schema", "handoff", 1, "skip", "unsigned prepare was refused; schema checked offline with vectors"));
        checks.push(check("handoff.signature_required", "handoff", 2, "pass", "shop refused unsigned checkout"));
      } else if (res.status === 402) {
        checks.push(check("handoff.prepare", "handoff", 1, "skip", "HTTP 402"));
        checks.push(check("handoff.schema", "handoff", 1, "skip", "HTTP 402"));
      } else if (!json) {
        checks.push(check("handoff.prepare", "handoff", 1, "fail", "HTTP " + res.status + " non-JSON"));
        checks.push(check("handoff.schema", "handoff", 1, "fail", "no checkout body"));
      } else {
        const errors = validateNamed(json, "rest.schema.json", "/$defs/Checkout", registry);
        checks.push(check("handoff.prepare", "handoff", 1, res.ok ? "pass" : "warn", "HTTP " + res.status));
        checks.push(check("handoff.schema", "handoff", 1, errors.length ? "fail" : "pass", errors.length ? errors[0] : "Checkout valid"));
        const rails = discovery.payment_handoff || [];
        const local = rails.filter((r) => r === "swish" || r === "iban");
        if (json.handoff && json.handoff.type) {
          const known = rails.includes(json.handoff.type) || ["swish", "iban", "card", "crypto"].includes(json.handoff.type);
          checks.push(check("handoff.rail", "handoff", 1, known ? "pass" : "warn", "handoff type " + json.handoff.type));
        } else {
          checks.push(check("handoff.rail", "handoff", 1, "warn", "no handoff object on this response"));
        }
        if (local.length) {
          checks.push(check("handoff.local_rails", "handoff", 1, "pass", "advertised local rails: " + local.join(", ")));
        } else {
          checks.push(check("handoff.local_rails", "handoff", 1, "skip", "shop did not advertise swish or iban"));
        }
        if (json.terms_hash) {
          checks.push(check("handoff.terms_hash", "handoff", 3, /^sha256:[0-9a-f]{64}$/.test(json.terms_hash) ? "pass" : "fail", "terms_hash format"));
        } else {
          checks.push(check("handoff.terms_hash", "handoff", 3, "skip", "terms_hash absent"));
        }
        if (json.agent_reference) {
          checks.push(check("handoff.agent_reference", "handoff", 3, "pass", "agent_reference present"));
        } else {
          checks.push(check("handoff.agent_reference", "handoff", 3, "warn", "agent_reference absent"));
        }
      }
    } catch (err) {
      checks.push(check("handoff.prepare", "handoff", 1, "fail", String(err.message || err)));
      checks.push(check("handoff.schema", "handoff", 1, "fail", String(err.message || err)));
    }
  }

  if (!discovery) {
    checks.push(check("extensions.namespace", "extensions", 1, "skip", "no discovery document"));
  } else {
    const caps = discovery.capabilities || [];
    const bad = caps.filter((c) => !/^[a-z]+(\.[a-z_]+)+$/.test(c));
    checks.push(check("extensions.capabilities", "extensions", 1, bad.length ? "fail" : "pass", bad.length ? "bad capability " + bad[0] : "capability names match the discovery schema"));
    const rest = discovery.extensions && discovery.extensions.rest;
    if (!rest) {
      checks.push(check("extensions.rest", "extensions", 1, "warn", "extensions.rest absent"));
    } else if (!["rest-core", "rest-checkout", "rest-enterprise"].includes(rest.level)) {
      checks.push(check("extensions.rest", "extensions", 1, "fail", "unknown rest.level"));
    } else {
      checks.push(check("extensions.rest", "extensions", 1, "pass", "rest.level " + rest.level));
    }
    const versionOk = typeof discovery.version === "string" && /^[0-9]+\.[0-9]+\.[0-9]+(-draft)?$/.test(discovery.version);
    checks.push(check("extensions.version", "extensions", 1, versionOk ? "pass" : "fail", "discovery.version format"));
  }

  if (discovery?.capabilities?.includes("authority.mandate")) {
    checks.push(check("security.authority_advertised", "handoff", 3, "pass", "authority.mandate advertised"));
  } else {
    checks.push(check("security.authority_advertised", "handoff", 3, "skip", "authority.mandate not advertised"));
  }
  if (discovery?.capabilities?.includes("payments.disputes") || discovery?.endpoints?.disputes) {
    checks.push(check("lifecycle.disputes", "handoff", 3, "pass", "disputes endpoint or capability advertised"));
  } else {
    checks.push(check("lifecycle.disputes", "handoff", 3, "skip", "disputes not advertised"));
  }
  if (discovery?.capabilities?.includes("returns.create")) {
    checks.push(check("lifecycle.returns", "handoff", 3, "pass", "returns.create advertised"));
  } else {
    checks.push(check("lifecycle.returns", "handoff", 3, "skip", "returns.create not advertised"));
  }

  return checks;
}
