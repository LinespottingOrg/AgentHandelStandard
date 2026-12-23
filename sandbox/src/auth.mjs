import { hmacVerify, timingSafeEqual } from "./crypto.mjs";

export const CHECKOUT_URL = "https://standardagentcommerceprotocol.org/#verify";

export function extractKey(request) {
  const header = request.headers.get("X-SACP-Sandbox-Key");
  if (header) return header.trim();
  const auth = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  return m ? m[1].trim() : "";
}

export function paymentRequired() {
  return new Response(
    JSON.stringify({
      type: "https://standardagentcommerceprotocol.org/api/#err-sandbox_access_required",
      title: "Sandbox access required",
      status: 402,
      code: "sandbox_access_required",
      retryable: false,
      checkout_url: CHECKOUT_URL,
      detail: "Sandbox access requires a paid license or verified domain key. Discovery, JWKS and the landing page stay public.",
    }),
    { status: 402, headers: { "content-type": "application/problem+json", "cache-control": "no-store", "SACP-Version": "1.5" } }
  );
}

async function tokenOk(token, env) {
  const secret = env.SACP_SANDBOX_LICENSE_SECRET;
  if (!secret || !token.startsWith("sacp_sbx.")) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const payload = parts[1];
  const sig = parts[2];
  if (!(await hmacVerify(secret, payload, sig))) return false;
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (json.exp && Date.now() / 1000 > json.exp) return false;
    return json.plan === "sandbox" || json.plan === "verification";
  } catch {
    return false;
  }
}

export async function authorize(request, env) {
  const key = extractKey(request);
  if (!key) return false;
  if (env.SACP_SANDBOX_ADMIN_KEY && timingSafeEqual(key, env.SACP_SANDBOX_ADMIN_KEY)) return true;
  if (await tokenOk(key, env)) return true;
  if (env.SANDBOX_KEYS) {
    const row = await env.SANDBOX_KEYS.get(key);
    if (row) {
      try {
        const parsed = JSON.parse(row);
        if (parsed.exp && Date.now() / 1000 > parsed.exp) return false;
      } catch {
        /* opaque active key */
      }
      return true;
    }
  }
  if (env.SANDBOX_DB) {
    const row = await env.SANDBOX_DB.prepare("SELECT key, exp FROM sandbox_keys WHERE key = ?").bind(key).first();
    if (row && (!row.exp || Date.now() / 1000 <= Number(row.exp))) return true;
  }
  return false;
}

export function isPublic(pathname) {
  return (
    pathname === "/" ||
    pathname === "/pricing" ||
    pathname === "/.well-known/sacp.json" ||
    pathname === "/.well-known/sacp" ||
    pathname === "/.well-known/agent-commerce" ||
    pathname === "/.well-known/jwks.json" ||
    pathname === "/sandbox/agent-jwks.json" ||
    pathname === "/health"
  );
}
