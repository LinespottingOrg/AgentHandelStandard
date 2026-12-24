import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";
import { canonicalize } from "./canonical.js";
import type { JsonWebKeyOkp } from "./types.js";

export type SignRequestInput = {
  method: string;
  url: string;
  body?: string;
  agentId: string;
  privateKey: KeyObject | JsonWebKeyOkp;
  idempotencyKey?: string;
  ifMatch?: string;
  created?: number;
  expires?: number;
  nonce?: string;
  tag?: string;
};

export type SignedHeaders = Record<string, string>;

export function b64(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf).toString("base64");
}

export function b64url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf).toString("base64url");
}

export function sha256(data: string | Buffer | Uint8Array): Buffer {
  return createHash("sha256").update(data).digest();
}

export function contentDigest(body: string): string {
  return "sha-256=:" + sha256(body).toString("base64") + ":";
}

export function termsHash(snapshot: unknown): string {
  return "sha256:" + sha256(canonicalize(snapshot)).toString("hex");
}

export function thumbprint(jwk: JsonWebKeyOkp): string {
  const canon = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x });
  return b64url(sha256(canon));
}

export function generateEd25519(): {
  publicJwk: JsonWebKeyOkp;
  privateJwk: JsonWebKeyOkp;
  kid: string;
  privateKey: KeyObject;
  publicKey: KeyObject;
} {
  const pair = generateKeyPairSync("ed25519");
  const publicJwk = pair.publicKey.export({ format: "jwk" }) as JsonWebKeyOkp;
  const privateJwk = pair.privateKey.export({ format: "jwk" }) as JsonWebKeyOkp;
  const kid = thumbprint(publicJwk);
  publicJwk.kid = kid;
  publicJwk.use = "sig";
  publicJwk.alg = "EdDSA";
  privateJwk.kid = kid;
  return {
    publicJwk,
    privateJwk,
    kid,
    privateKey: pair.privateKey,
    publicKey: pair.publicKey,
  };
}

export function importPrivateJwk(jwk: JsonWebKeyOkp): KeyObject {
  return createPrivateKey({ key: jwk, format: "jwk" });
}

export function importPublicJwk(jwk: JsonWebKeyOkp): KeyObject {
  return createPublicKey({
    key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x },
    format: "jwk",
  });
}

function isJwk(key: KeyObject | JsonWebKeyOkp): key is JsonWebKeyOkp {
  return typeof key === "object" && key !== null && "kty" in key;
}

function asPrivateKey(key: KeyObject | JsonWebKeyOkp): KeyObject {
  return isJwk(key) ? importPrivateJwk(key) : key;
}

function asPublicKey(key: KeyObject | JsonWebKeyOkp): KeyObject {
  return isJwk(key) ? importPublicJwk(key) : key;
}

function publicJwkFrom(key: KeyObject | JsonWebKeyOkp): JsonWebKeyOkp {
  if (isJwk(key)) {
    if (key.x) return key;
    const exported = importPrivateJwk(key).export({ format: "jwk" }) as JsonWebKeyOkp;
    return exported;
  }
  return key.export({ format: "jwk" }) as JsonWebKeyOkp;
}

export function signatureBase(input: {
  method: string;
  url: string;
  headers: Record<string, string>;
  created: number;
  expires: number;
  nonce: string;
  keyid: string;
  tag: string;
  hasBody: boolean;
}): { base: string; params: string; covered: string[] } {
  const covered = ["@method", "@target-uri"];
  if (input.hasBody) {
    covered.push("content-type", "content-digest");
  }
  covered.push("sacp-agent-id");
  if (input.headers["idempotency-key"]) covered.push("idempotency-key");
  if (input.headers["if-match"]) covered.push("if-match");
  const lines: string[] = [];
  for (const component of covered) {
    if (component === "@method") lines.push('"@method": ' + input.method.toUpperCase());
    else if (component === "@target-uri") lines.push('"@target-uri": ' + input.url);
    else lines.push('"' + component + '": ' + input.headers[component]);
  }
  const params =
    "(" +
    covered.map((c) => '"' + c + '"').join(" ") +
    ");created=" +
    input.created +
    ";expires=" +
    input.expires +
    ';nonce="' +
    input.nonce +
    '";keyid="' +
    input.keyid +
    '";alg="ed25519";tag="' +
    input.tag +
    '"';
  lines.push('"@signature-params": ' + params);
  return { base: lines.join("\n"), params, covered };
}

export function signRequest(input: SignRequestInput): SignedHeaders {
  const created = input.created ?? Math.floor(Date.now() / 1000);
  const expires = input.expires ?? created + 240;
  if (expires - created > 300) {
    throw new Error("expires minus created must not exceed 300 seconds");
  }
  const nonce = input.nonce || "n-" + b64url(randomBytes(12));
  const tag = input.tag || "sacp-1";
  const body = input.body ?? "";
  const hasBody = body.length > 0;
  const digest = hasBody ? contentDigest(body) : "";
  const lower: Record<string, string> = {
    "sacp-agent-id": input.agentId,
  };
  if (hasBody) {
    lower["content-type"] = "application/json";
    lower["content-digest"] = digest;
  }
  if (input.idempotencyKey) lower["idempotency-key"] = input.idempotencyKey;
  if (input.ifMatch) lower["if-match"] = input.ifMatch;

  const privateKey = asPrivateKey(input.privateKey);
  const publicJwk = publicJwkFrom(input.privateKey);
  const keyid = publicJwk.kid || thumbprint({ kty: "OKP", crv: "Ed25519", x: publicJwk.x });
  const { base, params } = signatureBase({
    method: input.method,
    url: input.url,
    headers: lower,
    created,
    expires,
    nonce,
    keyid,
    tag,
    hasBody,
  });
  const signature = sign(null, Buffer.from(base), privateKey);
  const headers: SignedHeaders = {
    "SACP-Agent-Id": input.agentId,
    "Signature-Input": "sacp1=" + params,
    Signature: "sacp1=:" + b64(signature) + ":",
  };
  if (hasBody) {
    headers["Content-Type"] = "application/json";
    headers["Content-Digest"] = digest;
  }
  if (input.idempotencyKey) headers["Idempotency-Key"] = input.idempotencyKey;
  if (input.ifMatch) headers["If-Match"] = input.ifMatch;
  return headers;
}

function headerGet(headers: Headers | Record<string, string | undefined>, name: string): string {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) || "";
  }
  const rec = headers as Record<string, string | undefined>;
  return rec[name] || rec[name.toLowerCase()] || "";
}

export function verifyRequest(input: {
  method: string;
  url: string;
  headers: Headers | Record<string, string | undefined>;
  body?: string;
  publicKey: KeyObject | JsonWebKeyOkp;
  tag?: string;
  now?: number;
}): { ok: true; nonce: string; keyid: string; expires: number } | { ok: false; code: string } {
  const get = (name: string) => headerGet(input.headers, name);
  const sigInput = get("Signature-Input") || get("signature-input");
  const sig = get("Signature") || get("signature");
  if (!sigInput || !sig) return { ok: false, code: "signature_required" };
  const match =
    /created=(\d+);expires=(\d+);nonce="([^"]+)";keyid="([^"]+)";alg="ed25519";tag="([^"]+)"/.exec(
      sigInput,
    );
  const tag = input.tag || "sacp-1";
  if (!match || match[5] !== tag) return { ok: false, code: "signature_invalid" };
  const created = Number(match[1]);
  const expires = Number(match[2]);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (expires - created > 300 || now > expires + 60 || now < created - 60) {
    return { ok: false, code: "signature_expired" };
  }
  const body = input.body ?? "";
  const hasBody = body.length > 0;
  const digest = get("Content-Digest") || get("content-digest");
  if (hasBody && digest !== contentDigest(body)) {
    return { ok: false, code: "signature_invalid" };
  }
  const lower: Record<string, string> = {
    "sacp-agent-id": get("SACP-Agent-Id") || get("sacp-agent-id"),
  };
  if (hasBody) {
    lower["content-type"] = get("Content-Type") || get("content-type") || "application/json";
    lower["content-digest"] = digest;
  }
  const idem = get("Idempotency-Key") || get("idempotency-key");
  const ifMatch = get("If-Match") || get("if-match");
  if (idem) lower["idempotency-key"] = idem;
  if (ifMatch) lower["if-match"] = ifMatch;
  const { base } = signatureBase({
    method: input.method,
    url: input.url,
    headers: lower,
    created,
    expires,
    nonce: match[3] as string,
    keyid: match[4] as string,
    tag,
    hasBody,
  });
  const raw = /:([A-Za-z0-9+/=]+):/.exec(sig);
  if (!raw) return { ok: false, code: "signature_invalid" };
  const ok = verify(
    null,
    Buffer.from(base),
    asPublicKey(input.publicKey),
    Buffer.from(raw[1] as string, "base64"),
  );
  if (!ok) return { ok: false, code: "signature_invalid" };
  return { ok: true, nonce: match[3] as string, keyid: match[4] as string, expires };
}
