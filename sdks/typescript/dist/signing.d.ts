import { type KeyObject } from "node:crypto";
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
export declare function b64(buf: Buffer | Uint8Array): string;
export declare function b64url(buf: Buffer | Uint8Array): string;
export declare function sha256(data: string | Buffer | Uint8Array): Buffer;
export declare function contentDigest(body: string): string;
export declare function termsHash(snapshot: unknown): string;
export declare function thumbprint(jwk: JsonWebKeyOkp): string;
export declare function generateEd25519(): {
    publicJwk: JsonWebKeyOkp;
    privateJwk: JsonWebKeyOkp;
    kid: string;
    privateKey: KeyObject;
    publicKey: KeyObject;
};
export declare function importPrivateJwk(jwk: JsonWebKeyOkp): KeyObject;
export declare function importPublicJwk(jwk: JsonWebKeyOkp): KeyObject;
export declare function signatureBase(input: {
    method: string;
    url: string;
    headers: Record<string, string>;
    created: number;
    expires: number;
    nonce: string;
    keyid: string;
    tag: string;
    hasBody: boolean;
}): {
    base: string;
    params: string;
    covered: string[];
};
export declare function signRequest(input: SignRequestInput): SignedHeaders;
export declare function verifyRequest(input: {
    method: string;
    url: string;
    headers: Headers | Record<string, string | undefined>;
    body?: string;
    publicKey: KeyObject | JsonWebKeyOkp;
    tag?: string;
    now?: number;
}): {
    ok: true;
    nonce: string;
    keyid: string;
    expires: number;
} | {
    ok: false;
    code: string;
};
//# sourceMappingURL=signing.d.ts.map