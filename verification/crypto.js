// Ed25519 helpers for the SACP verification service: JWS (stamp records), JWKS,
// RFC 7638 thumbprints and RFC 9421 request signatures (the checker agent).
const enc = new TextEncoder();

export function b64url(bytes) {
  let s = "";
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function b64(bytes) {
  let s = "";
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s);
}
export function b64urlDecode(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export async function sha256(data) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));
}
export async function sha256hex(data) {
  return [...(await sha256(data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function thumbprint(jwk) {
  return b64url(await sha256(`{"crv":"Ed25519","kty":"OKP","x":"${jwk.x}"}`));
}
export function publicJwk(jwk, use = "sig") {
  return { kty: "OKP", crv: "Ed25519", x: jwk.x, kid: jwk.kid, use, alg: "EdDSA" };
}
function parseJwk(secret) {
  if (!secret) return null;
  try {
    const j = typeof secret === "string" ? JSON.parse(secret) : secret;
    return j && j.kty === "OKP" && j.crv === "Ed25519" && j.d && j.x ? j : null;
  } catch {
    return null;
  }
}
const keyCache = new Map();
async function signingKey(jwk) {
  const id = jwk.x;
  if (!keyCache.has(id)) {
    keyCache.set(id, crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: jwk.x, d: jwk.d }, { name: "Ed25519" }, false, ["sign"]));
  }
  return keyCache.get(id);
}
export async function loadKey(secret, purpose) {
  const jwk = parseJwk(secret);
  if (!jwk) return null;
  const kid = jwk.kid || (await thumbprint(jwk));
  return { jwk: { ...jwk, kid }, kid, purpose };
}
export async function signRaw(key, bytes) {
  return new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, await signingKey(key.jwk), bytes));
}
// Compact JWS (RFC 7515), EdDSA (RFC 8037).
export async function jws(key, payload, typ = "sacp-stamp+jws") {
  const header = { alg: "EdDSA", kid: key.kid, typ };
  const h = b64url(enc.encode(JSON.stringify(header)));
  const p = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await signRaw(key, enc.encode(h + "." + p));
  return h + "." + p + "." + b64url(sig);
}
export async function verifyJws(publicJwkObj, token) {
  const [h, p, s] = String(token).split(".");
  const k = await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x: publicJwkObj.x }, { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify({ name: "Ed25519" }, k, b64urlDecode(s), enc.encode(h + "." + p));
}
// RFC 9421 HTTP Message Signature as profiled by SACP 1.3 (tag sacp-1).
export async function signRequest(key, { method, url, headers, body }) {
  const h = { ...headers };
  const comps = ['"@method"', '"@target-uri"'];
  const lines = [`"@method": ${method.toUpperCase()}`, `"@target-uri": ${url}`];
  if (body !== undefined && body !== null) {
    h["Content-Digest"] = "sha-256=:" + b64(await sha256(body)) + ":";
    comps.push('"content-type"', '"content-digest"');
    lines.push(`"content-type": ${h["Content-Type"]}`, `"content-digest": ${h["Content-Digest"]}`);
  }
  comps.push('"sacp-agent-id"');
  lines.push(`"sacp-agent-id": ${h["SACP-Agent-Id"]}`);
  for (const name of ["Idempotency-Key", "If-Match"]) {
    if (h[name]) {
      comps.push(`"${name.toLowerCase()}"`);
      lines.push(`"${name.toLowerCase()}": ${h[name]}`);
    }
  }
  const created = Math.floor(Date.now() / 1000);
  const nonce = "n-" + b64url(crypto.getRandomValues(new Uint8Array(12)));
  const params = `(${comps.join(" ")});created=${created};expires=${created + 300};nonce="${nonce}";keyid="${key.kid}";alg="ed25519";tag="sacp-1"`;
  lines.push(`"@signature-params": ${params}`);
  const sig = await signRaw(key, enc.encode(lines.join("\n")));
  h["Signature-Input"] = "sacp1=" + params;
  h["Signature"] = "sacp1=:" + b64(sig) + ":";
  return h;
}
export function randomId(prefix, n = 12) {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  let s = "";
  for (const b of bytes) s += alphabet[b & 31];
  return prefix + s.match(/.{1,4}/g).join("-");
}
export function randomToken(n = 24) {
  return b64url(crypto.getRandomValues(new Uint8Array(n)));
}
export async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
