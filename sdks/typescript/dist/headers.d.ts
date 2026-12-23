import type { AgentLane, AuthorityPresentation, CheckoutMode } from "./types.js";
/** Idempotency-Key is a Structured Field String (RFC 9651) in double quotes. */
export declare function idempotencyKey(value?: string): string;
export declare function shoppingAgent(id: string, name?: string): AgentLane;
export declare function checkoutAgent(id: string, checkout_mode?: CheckoutMode, name?: string): AgentLane;
export declare function agentLaneHeaders(agent: AgentLane): Record<string, string>;
/** Mandate presentation for POST /checkout/prepare or confirm. A signature is never authority. */
export declare function mandateHeaders(authority: AuthorityPresentation): AuthorityPresentation;
export declare function defaultUserAgent(agentId: string, contact?: string): string;
//# sourceMappingURL=headers.d.ts.map