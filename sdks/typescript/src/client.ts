import type { KeyObject } from "node:crypto";
import { SacpError, readProblem } from "./errors.js";
import {
  agentLaneHeaders,
  checkoutAgent,
  defaultUserAgent,
  idempotencyKey,
  shoppingAgent,
} from "./headers.js";
import { signRequest } from "./signing.js";
import {
  DISCOVERY_PATH,
  SACP_VERSION_HEADER,
  type AgentLane,
  type AuthorityPresentation,
  type CancelRequest,
  type Checkout,
  type ConfirmRequest,
  type DiscoveryDocument,
  type Dispute,
  type DisputeList,
  type Fulfillment,
  type GoodsReturn,
  type JsonWebKeyOkp,
  type PrepareRequest,
  type Product,
  type ProductList,
  type ReturnRequest,
  type SacpResponse,
  type SearchRequest,
  type ShippingQuoteRequest,
  type ShippingQuoteResponse,
} from "./types.js";

export type SacpClientOptions = {
  origin: string;
  agentId: string;
  agentName?: string;
  privateKey?: KeyObject | JsonWebKeyOkp;
  userAgent?: string;
  fetch?: typeof fetch;
  signShopping?: boolean;
};

export class SacpClient {
  readonly origin: string;
  readonly agentId: string;
  readonly agentName?: string;
  private readonly privateKey?: KeyObject | JsonWebKeyOkp;
  private readonly userAgent: string;
  private readonly fetchImpl: typeof fetch;
  private readonly signShopping: boolean;
  private discoveryDoc: DiscoveryDocument | null = null;

  constructor(options: SacpClientOptions) {
    this.origin = options.origin.replace(/\/$/, "");
    this.agentId = options.agentId;
    this.agentName = options.agentName;
    this.privateKey = options.privateKey;
    this.userAgent = options.userAgent || defaultUserAgent(options.agentId);
    this.fetchImpl = options.fetch || fetch;
    this.signShopping = Boolean(options.signShopping);
  }

  async discover(): Promise<DiscoveryDocument> {
    const url = this.origin + DISCOVERY_PATH;
    const response = await this.fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": this.userAgent,
        "SACP-Version": SACP_VERSION_HEADER,
        ...agentLaneHeaders(shoppingAgent(this.agentId, this.agentName)),
      },
    });
    if (!response.ok) throw new SacpError(await readProblem(response));
    const doc = (await response.json()) as DiscoveryDocument;
    if (doc.protocol !== "sacp") {
      throw new SacpError({
        type: "https://standardagentcommerceprotocol.org/api/#err-invalid_request",
        title: "Invalid request",
        status: 400,
        code: "invalid_request",
        detail: "Discovery document protocol is not sacp",
      });
    }
    this.discoveryDoc = doc;
    return doc;
  }

  async getCatalog(query: SearchRequest = {}): Promise<ProductList> {
    const discovery = await this.ensureDiscovery();
    const agent = shoppingAgent(this.agentId, this.agentName);
    const body: SearchRequest = { ...query, agent };
    return (await this.request<ProductList>("POST", this.endpoint(discovery, "catalog_search"), body, {
      phase: "shopping",
      sign: this.shouldSignShopping(discovery),
    })).body;
  }

  async getProduct(id: string): Promise<Product> {
    const discovery = await this.ensureDiscovery();
    const path = this.endpoint(discovery, "catalog_product").replace("{id}", encodeURIComponent(id));
    return (await this.request<Product>("GET", path, undefined, {
      phase: "shopping",
      sign: this.shouldSignShopping(discovery),
    })).body;
  }

  async getShippingQuotes(request: ShippingQuoteRequest): Promise<ShippingQuoteResponse> {
    const discovery = await this.ensureDiscovery();
    const body: ShippingQuoteRequest = {
      ...request,
      agent: shoppingAgent(this.agentId, this.agentName),
    };
    return (await this.request<ShippingQuoteResponse>("POST", this.endpoint(discovery, "shipping_quote"), body, {
      phase: "shopping",
      sign: this.shouldSignShopping(discovery),
    })).body;
  }

  async createHandoff(
    request: PrepareRequest,
    options: { idempotencyKey?: string; checkoutMode?: "human_handoff" | "autonomous" } = {},
  ): Promise<SacpResponse<Checkout>> {
    const discovery = await this.ensureDiscovery();
    const mode = options.checkoutMode || request.agent?.checkout_mode || "human_handoff";
    const body: PrepareRequest = {
      ...request,
      agent: checkoutAgent(this.agentId, mode, this.agentName),
    };
    return this.request<Checkout>("POST", this.endpoint(discovery, "checkout_prepare"), body, {
      phase: "checkout",
      checkoutMode: mode,
      sign: true,
      idempotency: true,
      idempotencyKey: options.idempotencyKey,
    });
  }

  async getCheckout(checkoutId: string): Promise<SacpResponse<Checkout>> {
    const discovery = await this.ensureDiscovery();
    const path = this.endpoint(discovery, "checkout_status").replace(
      "{checkout_id}",
      encodeURIComponent(checkoutId),
    );
    return this.request<Checkout>("GET", path, undefined, {
      phase: "checkout",
      checkoutMode: "human_handoff",
      sign: true,
    });
  }

  async confirmCheckout(
    checkoutId: string,
    request: ConfirmRequest,
    options: { idempotencyKey?: string; ifMatch: string },
  ): Promise<SacpResponse<Checkout>> {
    const discovery = await this.ensureDiscovery();
    const confirmPath = discovery.endpoints.checkout_confirm
      ? discovery.endpoints.checkout_confirm.replace("{checkout_id}", encodeURIComponent(checkoutId))
      : this.endpoint(discovery, "checkout_status").replace("{checkout_id}", encodeURIComponent(checkoutId)) +
        "/confirm";
    const body: ConfirmRequest = {
      ...request,
      agent: checkoutAgent(this.agentId, "autonomous", this.agentName),
    };
    return this.request<Checkout>("POST", confirmPath, body, {
      phase: "checkout",
      checkoutMode: "autonomous",
      sign: true,
      idempotency: true,
      idempotencyKey: options.idempotencyKey,
      ifMatch: options.ifMatch,
    });
  }

  async cancelCheckout(
    checkoutId: string,
    request: CancelRequest = {},
    options: { idempotencyKey?: string } = {},
  ): Promise<SacpResponse<Checkout>> {
    const discovery = await this.ensureDiscovery();
    const path = this.endpoint(discovery, "checkout_cancel").replace(
      "{checkout_id}",
      encodeURIComponent(checkoutId),
    );
    const body: CancelRequest = {
      ...request,
      agent: checkoutAgent(this.agentId, "human_handoff", this.agentName),
    };
    return this.request<Checkout>("POST", path, body, {
      phase: "checkout",
      checkoutMode: "human_handoff",
      sign: true,
      idempotency: true,
      idempotencyKey: options.idempotencyKey,
    });
  }

  async createReturn(
    request: ReturnRequest,
    options: { idempotencyKey?: string } = {},
  ): Promise<SacpResponse<GoodsReturn>> {
    const discovery = await this.ensureDiscovery();
    const body: ReturnRequest = {
      ...request,
      agent: checkoutAgent(this.agentId, "human_handoff", this.agentName),
    };
    return this.request<GoodsReturn>("POST", this.endpoint(discovery, "returns_create"), body, {
      phase: "checkout",
      checkoutMode: "human_handoff",
      sign: true,
      idempotency: true,
      idempotencyKey: options.idempotencyKey,
    });
  }

  async getReturn(returnId: string): Promise<GoodsReturn> {
    const discovery = await this.ensureDiscovery();
    const path = this.endpoint(discovery, "returns_read").replace("{return_id}", encodeURIComponent(returnId));
    return (await this.request<GoodsReturn>("GET", path, undefined, {
      phase: "checkout",
      checkoutMode: "human_handoff",
      sign: true,
    })).body;
  }

  async listDisputes(): Promise<DisputeList> {
    const discovery = await this.ensureDiscovery();
    return (await this.request<DisputeList>("GET", this.endpoint(discovery, "disputes"), undefined, {
      phase: "checkout",
      checkoutMode: "human_handoff",
      sign: true,
    })).body;
  }

  async getDispute(disputeId: string): Promise<Dispute> {
    const discovery = await this.ensureDiscovery();
    const path = this.endpoint(discovery, "dispute").replace("{dispute_id}", encodeURIComponent(disputeId));
    return (await this.request<Dispute>("GET", path, undefined, {
      phase: "checkout",
      checkoutMode: "human_handoff",
      sign: true,
    })).body;
  }

  async getFulfillment(orderId: string): Promise<Fulfillment> {
    const discovery = await this.ensureDiscovery();
    const path = this.endpoint(discovery, "order_fulfillment").replace(
      "{order_id}",
      encodeURIComponent(orderId),
    );
    return (await this.request<Fulfillment>("GET", path, undefined, {
      phase: "checkout",
      checkoutMode: "human_handoff",
      sign: true,
    })).body;
  }

  presentMandate(authority: AuthorityPresentation): AuthorityPresentation {
    return authority;
  }

  private async ensureDiscovery(): Promise<DiscoveryDocument> {
    return this.discoveryDoc || this.discover();
  }

  private endpoint(discovery: DiscoveryDocument, key: string): string {
    const path = discovery.endpoints[key];
    if (!path) {
      throw new SacpError({
        type: "https://standardagentcommerceprotocol.org/api/#err-not_found",
        title: "Not found",
        status: 404,
        code: "not_found",
        detail: "Discovery document has no endpoint " + key,
      });
    }
    return path;
  }

  private shouldSignShopping(discovery: DiscoveryDocument): boolean {
    if (this.signShopping) return true;
    const rest = discovery.extensions?.rest as { signature?: { required_for?: string[] } } | undefined;
    return Boolean(rest?.signature?.required_for?.includes("shopping"));
  }

  private resolveUrl(path: string): string {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return this.origin + path;
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown,
    options: {
      phase: "shopping" | "checkout";
      checkoutMode?: "human_handoff" | "autonomous";
      sign?: boolean;
      idempotency?: boolean;
      idempotencyKey?: string;
      ifMatch?: string;
    },
  ): Promise<SacpResponse<T>> {
    const url = this.resolveUrl(path);
    const agent: AgentLane =
      options.phase === "checkout"
        ? checkoutAgent(this.agentId, options.checkoutMode || "human_handoff", this.agentName)
        : shoppingAgent(this.agentId, this.agentName);
    const raw = body === undefined ? "" : JSON.stringify(body);
    const headers: Record<string, string> = {
      Accept: "application/json, application/problem+json",
      "User-Agent": this.userAgent,
      ...agentLaneHeaders(agent),
    };
    if (raw) headers["Content-Type"] = "application/json";
    let idem: string | undefined;
    if (options.idempotency) {
      idem = idempotencyKey(options.idempotencyKey);
      headers["Idempotency-Key"] = idem;
    }
    if (options.ifMatch) headers["If-Match"] = options.ifMatch;
    if (options.sign) {
      if (!this.privateKey) {
        throw new SacpError({
          type: "https://standardagentcommerceprotocol.org/api/#err-signature_required",
          title: "Signature required",
          status: 401,
          code: "signature_required",
          detail: "Checkout calls must be signed. Pass privateKey to SacpClient.",
        });
      }
      Object.assign(
        headers,
        signRequest({
          method,
          url,
          body: raw,
          agentId: this.agentId,
          privateKey: this.privateKey,
          idempotencyKey: idem,
          ifMatch: options.ifMatch,
        }),
      );
    }
    const response = await this.fetchImpl(url, {
      method,
      headers,
      body: raw || undefined,
    });
    if (!response.ok && response.status !== 304) {
      throw new SacpError(await readProblem(response));
    }
    const text = await response.text();
    const parsed = (text ? JSON.parse(text) : {}) as T;
    return {
      status: response.status,
      headers: response.headers,
      body: parsed,
      etag: response.headers.get("ETag"),
      replayed: response.headers.get("Idempotent-Replayed") === "true",
    };
  }
}
