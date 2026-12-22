const te = new TextEncoder();

export function b64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function b64url(buf) {
  return b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function b64urlDecode(s) {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(pad + "===".slice((pad.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256(data) {
  const bytes = typeof data === "string" ? te.encode(data) : data;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

export async function contentDigest(body) {
  const hash = await sha256(typeof body === "string" ? body : body || "");
  return "sha-256=:" + b64(hash) + ":";
}

export async function thumbprint(jwk) {
  const canon = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
  return b64url(await sha256(canon));
}

export async function generateEd25519() {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const priv = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const kid = await thumbprint(pub);
  pub.kid = kid;
  pub.use = "sig";
  pub.alg = "EdDSA";
  priv.kid = kid;
  return { publicJwk: pub, privateJwk: priv, kid };
}

export async function importPrivate(jwk) {
  return crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["sign"]);
}

export async function importPublic(jwk) {
  return crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["verify"]);
}

export function signatureBase({ method, url, headers, created, expires, nonce, keyid, tag }) {
  const covered = ["@method", "@target-uri", "content-type", "content-digest", "sacp-agent-id"];
  if (headers["idempotency-key"]) covered.push("idempotency-key");
  if (headers["if-match"]) covered.push("if-match");
  const lines = [];
  for (const c of covered) {
    if (c === "@method") lines.push(`"@method": ${method}`);
    else if (c === "@target-uri") lines.push(`"@target-uri": ${url}`);
    else lines.push(`"${c}": ${headers[c]}`);
  }
  const params = `(${covered.map((c) => `"${c}"`).join(" ")});created=${created};expires=${expires};nonce="${nonce}";keyid="${keyid}";alg="ed25519";tag="${tag}"`;
  lines.push(`"@signature-params": ${params}`);
  return { base: lines.join("\n"), params, covered };
}

export async function signRequest({ method, url, body, agentId, idempotencyKey, ifMatch, privateJwk, tag = "sacp-1" }) {
  const created = Math.floor(Date.now() / 1000);
  const expires = created + 240;
  const nonce = "n-" + b64url(crypto.getRandomValues(new Uint8Array(12)));
  const digest = body ? await contentDigest(body) : await contentDigest("");
  const headers = {
    "content-type": "application/json",
    "content-digest": digest,
    "sacp-agent-id": agentId,
  };
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
  if (ifMatch) headers["if-match"] = ifMatch;
  const kid = privateJwk.kid || (await thumbprint(privateJwk));
  const { base, params } = signatureBase({ method, url, headers, created, expires, nonce, keyid: kid, tag });
  const key = await importPrivate(privateJwk);
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, key, te.encode(base));
  return {
    "Content-Type": "application/json",
    "Content-Digest": digest,
    "SACP-Agent-Id": agentId,
    "Signature-Input": "sacp1=" + params,
    Signature: "sacp1=:" + b64(sig) + ":",
    ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    ...(ifMatch ? { "If-Match": ifMatch } : {}),
  };
}

export async function verifyRequest(request, body, publicJwk, tag = "sacp-1") {
  const sigInput = request.headers.get("Signature-Input") || "";
  const sig = request.headers.get("Signature") || "";
  if (!sigInput || !sig) return { ok: false, code: "signature_required" };
  const m = /created=(\d+);expires=(\d+);nonce="([^"]+)";keyid="([^"]+)";alg="ed25519";tag="([^"]+)"/.exec(sigInput);
  if (!m || m[5] !== tag) return { ok: false, code: "signature_invalid" };
  const created = Number(m[1]);
  const expires = Number(m[2]);
  const now = Math.floor(Date.now() / 1000);
  if (expires - created > 300 || now > expires + 60 || now < created - 60) return { ok: false, code: "signature_expired" };
  const digest = request.headers.get("Content-Digest") || "";
  if (body) {
    const expect = await contentDigest(body);
    if (digest !== expect) return { ok: false, code: "signature_invalid" };
  }
  const headers = {
    "content-type": request.headers.get("Content-Type") || "application/json",
    "content-digest": digest,
    "sacp-agent-id": request.headers.get("SACP-Agent-Id") || "",
  };
  const idem = request.headers.get("Idempotency-Key");
  const match = request.headers.get("If-Match");
  if (idem) headers["idempotency-key"] = idem;
  if (match) headers["if-match"] = match;
  const { base } = signatureBase({
    method: request.method,
    url: request.url,
    headers,
    created,
    expires,
    nonce: m[3],
    keyid: m[4],
    tag,
  });
  const raw = /:([A-Za-z0-9+/=]+):/.exec(sig);
  if (!raw) return { ok: false, code: "signature_invalid" };
  const key = await importPublic(publicJwk);
  const ok = await crypto.subtle.verify({ name: "Ed25519" }, key, Uint8Array.from(atob(raw[1]), (c) => c.charCodeAt(0)), te.encode(base));
  if (!ok) return { ok: false, code: "signature_invalid" };
  return { ok: true, nonce: m[3], keyid: m[4], expires };
}

export async function hmacSign(secret, payload) {
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, te.encode(payload));
  return b64url(sig);
}

export async function hmacVerify(secret, payload, sig) {
  const expect = await hmacSign(secret, payload);
  if (expect.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

export function timingSafeEqual(a, b) {
  const aa = String(a || "");
  const bb = String(b || "");
  const len = Math.max(aa.length, bb.length);
  let diff = aa.length === bb.length ? 0 : 1;
  for (let i = 0; i < len; i++) diff |= (aa.charCodeAt(i) || 0) ^ (bb.charCodeAt(i) || 0);
  return diff === 0;
}
