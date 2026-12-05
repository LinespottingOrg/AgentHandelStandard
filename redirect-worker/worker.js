/**
 * Redirect-only Worker. Every request on the alias domains gets a 301 to the
 * same path and query on the canonical home https://agentictradestandard.org
 * (agenttradestandard.org, standardagentcommerceprotocol.org and their www hosts).
 */
export default {
  async fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = "agentictradestandard.org";
    url.port = "";
    return new Response(null, {
      status: 301,
      headers: { location: url.toString(), "cache-control": "public, max-age=3600" },
    });
  },
};
