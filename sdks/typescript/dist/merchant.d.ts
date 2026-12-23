import { problemBody } from "./errors.js";
import { contentDigest, termsHash, verifyRequest } from "./signing.js";
import type { AgentLane, JsonWebKeyOkp, Problem } from "./types.js";
import type { KeyObject } from "node:crypto";
export { contentDigest, termsHash, verifyRequest, problemBody };
export type AgentLaneCheck = {
    ok: true;
    agent: AgentLane;
} | {
    ok: false;
    problem: Problem;
};
export declare function parseAgentLane(headers: Headers | Record<string, string | undefined>, body?: {
    agent?: AgentLane;
}, options?: {
    requireLane?: boolean;
    expectedPhase?: "shopping" | "checkout";
}): AgentLaneCheck;
export declare class IdempotencyStore {
    private readonly rows;
    fingerprint(method: string, path: string, body: string): string;
    begin(agentKey: string, idempotencyKey: string, fingerprint: string): {
        kind: "fresh";
    } | {
        kind: "replay";
        status: number;
        body: unknown;
    } | {
        kind: "conflict";
        problem: Problem;
    };
    finish(agentKey: string, idempotencyKey: string, status: number, body: unknown): void;
}
export declare class NonceStore {
    private readonly seen;
    remember(keyid: string, nonce: string, expires: number, now?: number): boolean;
    private gc;
}
export declare function requireCheckoutSignature(input: {
    method: string;
    url: string;
    headers: Headers | Record<string, string | undefined>;
    body?: string;
    publicKey: KeyObject | JsonWebKeyOkp;
    nonces?: NonceStore;
}): {
    ok: true;
    keyid: string;
} | {
    ok: false;
    problem: Problem;
};
export declare function discoveryDocument(input: {
    origin: string;
    name: string;
    basePath?: string;
    environment?: "production" | "sandbox";
}): Record<string, unknown>;
//# sourceMappingURL=merchant.d.ts.map