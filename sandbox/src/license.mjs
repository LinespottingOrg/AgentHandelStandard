import { b64url, hmacSign } from "./crypto.mjs";

const te = new TextEncoder();
const YEAR_SECONDS = 365 * 24 * 60 * 60;

export function sandboxLicenseExpiry(paidUntil) {
  if (paidUntil && /^\d{4}-\d{2}-\d{2}$/.test(String(paidUntil))) {
    const unix = Math.floor(Date.parse(String(paidUntil) + "T23:59:59Z") / 1000);
    if (Number.isFinite(unix) && unix > 0) return unix;
  }
  return Math.floor(Date.now() / 1000) + YEAR_SECONDS;
}

export async function mintSandboxLicense(secret, claims = {}) {
  if (!secret) return "";
  const payloadObj = {
    plan: claims.plan === "sandbox" ? "sandbox" : "verification",
    exp: Number(claims.exp) || sandboxLicenseExpiry(claims.paid_until),
  };
  if (claims.domain) payloadObj.domain = String(claims.domain);
  if (claims.certificate_id) payloadObj.certificate_id = String(claims.certificate_id);
  const payload = b64url(te.encode(JSON.stringify(payloadObj)));
  const sig = await hmacSign(secret, payload);
  return "sacp_sbx." + payload + "." + sig;
}
