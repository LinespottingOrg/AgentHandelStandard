/** SACP 1.5.0-draft types. Field names match the OpenAPI 3.1 document and JSON Schemas. */
export declare const SACP_VERSION = "1.5.0-draft";
export declare const SACP_VERSION_HEADER = "1.5";
export declare const DISCOVERY_PATH = "/.well-known/sacp.json";
export type Money = {
    amount: string;
    currency: string;
};
export type Destination = {
    country: string;
    postcode?: string;
};
export type ItemRef = {
    id: string;
    qty: number;
};
export type AgentPhase = "shopping" | "checkout";
export type CheckoutMode = "human_handoff" | "autonomous";
export type AgentLane = {
    id?: string;
    name?: string;
    agent_phase: AgentPhase;
    checkout_mode?: CheckoutMode;
};
export type OfferKind = "item" | "service" | "hotel";
export type Product = {
    id: string;
    name: string;
    description?: string;
    gtin?: string;
    price: Money;
    availability: "in_stock" | "out_of_stock" | "preorder" | "unknown";
    url?: string;
    offer_kind?: OfferKind;
    stay?: {
        check_in?: string;
        check_out?: string;
        guests?: number;
        rooms?: number;
    };
    attributes?: Record<string, string | number | boolean>;
};
export type SearchRequest = {
    agent?: AgentLane;
    query?: string;
    offer_kind?: OfferKind;
    max_price?: Money | number;
    limit?: number;
    cursor?: string;
};
export type ProductList = {
    items: Product[];
    next_cursor: string | null;
    total_estimate?: number;
};
export type ShippingOption = {
    method: string;
    carrier?: string;
    cost: Money;
    eta_date?: string;
    duties_minor?: number;
    import_tax_minor?: number;
    incoterm?: string;
    hs_code?: string;
    country_of_origin?: string;
};
export type ShippingQuoteRequest = {
    agent?: AgentLane;
    items: ItemRef[];
    destination: Destination;
};
export type ShippingQuoteResponse = {
    options: ShippingOption[];
    valid_until?: string;
};
export type DiscoveryDocument = {
    protocol: "sacp";
    version: string;
    name?: string;
    capabilities: string[];
    endpoints: Record<string, string>;
    payment_handoff?: string[];
    identity_handoff?: string[];
    environment?: "production" | "sandbox";
    sandbox?: Record<string, unknown>;
    extensions?: Record<string, unknown>;
    [key: string]: unknown;
};
export type TermsSnapshot = {
    sacp_terms_version: "1.1";
    quote_id: string;
    merchant: {
        id: string;
        name: string;
        origin: string;
    };
    items: Array<{
        id: string;
        name: string;
        qty: number;
        unit_price: string;
        line_total: string;
        availability: "in_stock" | "backorder" | "made_to_order";
        available_from?: string;
    }>;
    currency: string;
    settlement_currency: string;
    fx?: Record<string, unknown>;
    subtotal: string;
    taxes: Array<{
        type: string;
        rate: string;
        amount: string;
        included: boolean;
    }>;
    shipping: {
        method: string;
        carrier?: string;
        cost: string;
        eta_date?: string;
        destination?: {
            country: string;
            postcode_area?: string;
        };
    };
    total: string;
    valid_from: string;
    valid_until: string;
    tolerance?: Record<string, unknown>;
    landed_cost?: Record<string, unknown>;
};
export type ApprovedTerms = {
    snapshot: TermsSnapshot;
    terms_hash: string;
    quote_signature?: string;
};
export type AuthorityPresentation = {
    mandate?: string;
    mandate_ref?: string;
    approvals?: string[];
};
export type PrepareRequest = {
    agent?: AgentLane;
    collection_id?: string;
    items: ItemRef[];
    shipping?: {
        method: string;
        destination: Destination;
        duties_minor?: number;
        import_tax_minor?: number;
        incoterm?: string;
        hs_code?: string;
        country_of_origin?: string;
    };
    stay?: Product["stay"];
    payment_handoff?: string;
    approved_terms?: ApprovedTerms;
    authority?: AuthorityPresentation;
    payment_splits?: unknown[];
    webhook?: {
        url: string;
        events?: string[];
    };
};
export type AgentReference = {
    key_id: string;
    mandate_id?: string;
    checkout_id: string;
    ref: string;
};
export type Handoff = {
    type: string;
    url: string;
    expires_at: string;
    status_url: string;
};
export type CheckoutStatus = "awaiting_human" | "ready_to_confirm" | "confirmed" | "expired" | "cancelled" | "failed" | "abandoned";
export type Checkout = {
    checkout_id: string;
    status: CheckoutStatus;
    created_at?: string;
    expires_at?: string;
    terms_hash?: string;
    terms?: TermsSnapshot;
    order?: {
        order_id: string;
        confirmed_at: string;
        agent_reference: AgentReference;
    };
    agent_reference?: AgentReference;
    handoff?: Handoff;
    terms_check?: Record<string, unknown>;
    authority_check?: Record<string, unknown>;
    payment_splits?: unknown[];
    [key: string]: unknown;
};
export type ConfirmRequest = {
    agent?: AgentLane;
    terms_hash: string;
    authority?: AuthorityPresentation;
};
export type CancelRequest = {
    agent?: AgentLane;
    reason?: string;
};
export type ReturnLine = {
    id: string;
    qty: number;
    reason: string;
};
export type ReturnRequest = {
    agent?: AgentLane;
    checkout_id: string;
    order_id?: string;
    items: ReturnLine[];
};
export type GoodsReturn = {
    return_id: string;
    status: "requested" | "approved" | "in_transit" | "received" | "refunded" | "rejected" | "awaiting_human";
    handoff?: {
        type: string;
        url: string;
    };
    checkout_id: string;
    order_id?: string;
    items: ReturnLine[];
    created_at: string;
    agent_reference: AgentReference;
    updated_at?: string;
};
export type Dispute = {
    dispute_id: string;
    type: "refund" | "chargeback" | "dispute";
    status: "open" | "won" | "lost" | "refunded" | "cancelled";
    amount: Money;
    order_id: string;
    checkout_id?: string;
    agent_reference: AgentReference;
    psp_reference?: string;
    opened_at: string;
    reason?: string;
    resolved_at?: string;
};
export type DisputeList = {
    disputes?: Dispute[];
    items?: Dispute[];
    next_cursor?: string | null;
};
export type Fulfillment = {
    order_id: string;
    checkout_id?: string;
    status: "pending" | "packed" | "shipped" | "in_transit" | "delivered" | "exception" | "returned";
    carrier?: string;
    tracking_number?: string;
    tracking_url?: string;
    updated_at: string;
    agent_reference: AgentReference;
};
export type Problem = {
    type: string;
    title: string;
    status: number;
    code: string;
    detail?: string;
    retryable?: boolean;
    retry_after_seconds?: number;
    trace_id?: string;
    [key: string]: unknown;
};
export type JsonWebKeyOkp = {
    kty: "OKP";
    crv: "Ed25519";
    x: string;
    d?: string;
    kid?: string;
    use?: "sig";
    alg?: string;
};
export type SacpResponse<T> = {
    status: number;
    headers: Headers;
    body: T;
    etag: string | null;
    replayed: boolean;
};
//# sourceMappingURL=types.d.ts.map