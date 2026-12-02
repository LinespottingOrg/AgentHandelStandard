/**
 * Docs site Worker for AgentHandel Standard / SACP.
 *
 * Canonical origin used in the static tree (sitemap, robots, canonical,
 * og:url, JSON-LD, llms.txt): https://sacp.linespotting.com
 *
 * Intended origin: https://agenthandelstandard.se
 *
 * Keep sacp.linespotting.com as the public canonical until the .se zone
 * is active on Cloudflare. The domain is registered at Strato and today
 * still uses Strato nameservers, so https://agenthandelstandard.se is a
 * registrar parking page (not this site). Canonicalising to that host
 * would send crawlers and social previews to the wrong page. The Worker
 * custom domains and the Cloudflare zone already exist (zone status:
 * pending). After Strato nameservers are changed to
 * arely.ns.cloudflare.com and matias.ns.cloudflare.com, and the zone
 * becomes active, point the static canonicals, sitemap, robots, og:url,
 * JSON-LD, well-known URLs and llms.txt at https://agenthandelstandard.se
 * and redeploy.
 *
 * Static page views are served from Assets (free and unlimited) with
 * headers from zite_deployment/_headers. This Worker only runs first
 * for /.well-known/* (see wrangler.jsonc) and for requests that do not
 * match an asset, including the www hostname redirect.
 */
const SPEC_DISCOVERY = {
  protocol: "sacp",
  version: "1.0.0-draft",
  name: "AgentHandel Standard",
  role: "specification",
  description:
    "Online API trade standard so an AI agent can buy on its own. Draft 1.0.0, not an ISO standard. This host publishes the specification, not a merchant catalog. Checkout is a handoff URL. It does not create an order and it does not charge a card.",
  specification: {
    html: "https://sacp.linespotting.com/",
    html_sv: "https://sacp.linespotting.com/sv/",
    openapi: "https://sacp.linespotting.com/openapi/sacp-v1.yaml",
    discovery_example:
      "https://sacp.linespotting.com/files/example-well-known-sacp.json",
    llms: "https://sacp.linespotting.com/llms.txt",
    aeo: "https://sacp.linespotting.com/aeo/",
    plugins: "https://sacp.linespotting.com/plugins/",
    related_standards: "https://sacp.linespotting.com/related-standards/",
    repository: "https://github.com/LinespottingOrg/AgentHandelStandard",
  },
  publisher: {
    name: "LineSpotting AB",
    email: "info@linespotting.com",
    url: "https://linespotting.com",
  },
  license: "Apache-2.0",
  contact: "info@linespotting.com",
  intended_host: "https://agenthandelstandard.se",
};

const WELL_KNOWN = new Set([
  "/.well-known/sacp.json",
  "/.well-known/sacp",
  "/.well-known/agent-commerce",
]);

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "cache-control": "public, max-age=300, must-revalidate",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000; includeSubDomains; preload",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.hostname === "www.agenthandelstandard.se") {
      url.hostname = "agenthandelstandard.se";
      return Response.redirect(url.toString(), 301);
    }
    if (WELL_KNOWN.has(url.pathname)) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: JSON_HEADERS });
      }
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { allow: "GET, HEAD, OPTIONS" },
        });
      }
      const body = request.method === "HEAD" ? null : JSON.stringify(SPEC_DISCOVERY);
      return new Response(body, { status: 200, headers: JSON_HEADERS });
    }

    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    if (!headers.has("Link")) {
      headers.set("Link", '</llms.txt>; rel="describedby"');
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
