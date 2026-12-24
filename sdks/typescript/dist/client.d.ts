import type { KeyObject } from "node:crypto";
import { type AuthorityPresentation, type CancelRequest, type Checkout, type ConfirmRequest, type DiscoveryDocument, type Dispute, type DisputeList, type Fulfillment, type GoodsReturn, type JsonWebKeyOkp, type PrepareRequest, type Product, type ProductList, type ReturnRequest, type SacpResponse, type SearchRequest, type ShippingQuoteRequest, type ShippingQuoteResponse } from "./types.js";
export type SacpClientOptions = {
    origin: string;
    agentId: string;
    agentName?: string;
    privateKey?: KeyObject | JsonWebKeyOkp;
    userAgent?: string;
    fetch?: typeof fetch;
    signShopping?: boolean;
};
export declare class SacpClient {
    readonly origin: string;
    readonly agentId: string;
    readonly agentName?: string;
    private readonly privateKey?;
    private readonly userAgent;
    private readonly fetchImpl;
    private readonly signShopping;
    private discoveryDoc;
    constructor(options: SacpClientOptions);
    discover(): Promise<DiscoveryDocument>;
    getCatalog(query?: SearchRequest): Promise<ProductList>;
    getProduct(id: string): Promise<Product>;
    getShippingQuotes(request: ShippingQuoteRequest): Promise<ShippingQuoteResponse>;
    createHandoff(request: PrepareRequest, options?: {
        idempotencyKey?: string;
        checkoutMode?: "human_handoff" | "autonomous";
    }): Promise<SacpResponse<Checkout>>;
    getCheckout(checkoutId: string): Promise<SacpResponse<Checkout>>;
    confirmCheckout(checkoutId: string, request: ConfirmRequest, options: {
        idempotencyKey?: string;
        ifMatch: string;
    }): Promise<SacpResponse<Checkout>>;
    cancelCheckout(checkoutId: string, request?: CancelRequest, options?: {
        idempotencyKey?: string;
    }): Promise<SacpResponse<Checkout>>;
    createReturn(request: ReturnRequest, options?: {
        idempotencyKey?: string;
    }): Promise<SacpResponse<GoodsReturn>>;
    getReturn(returnId: string): Promise<GoodsReturn>;
    listDisputes(): Promise<DisputeList>;
    getDispute(disputeId: string): Promise<Dispute>;
    getFulfillment(orderId: string): Promise<Fulfillment>;
    presentMandate(authority: AuthorityPresentation): AuthorityPresentation;
    private ensureDiscovery;
    private endpoint;
    private shouldSignShopping;
    private resolveUrl;
    private request;
}
//# sourceMappingURL=client.d.ts.map