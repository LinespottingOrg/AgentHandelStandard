import { SacpError, readProblem } from "./errors.js";
import { agentLaneHeaders, checkoutAgent, defaultUserAgent, idempotencyKey, shoppingAgent, } from "./headers.js";
import { signRequest } from "./signing.js";
import { DISCOVERY_PATH, SACP_VERSION_HEADER, } from "./types.js";
export class SacpClient {
    origin;
    agentId;
    agentName;
    privateKey;
    userAgent;
    fetchImpl;
    signShopping;
    discoveryDoc = null;
    constructor(options) {
        this.origin = options.origin.replace(/\/$/, "");
        this.agentId = options.agentId;
        this.agentName = options.agentName;
        this.privateKey = options.privateKey;
        this.userAgent = options.userAgent || defaultUserAgent(options.agentId);
        this.fetchImpl = options.fetch || fetch;
        this.signShopping = Boolean(options.signShopping);
    }
    async discover() {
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
        if (!response.ok)
            throw new SacpError(await readProblem(response));
        const doc = (await response.json());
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
    async getCatalog(query = {}) {
        const discovery = await this.ensureDiscovery();
        const agent = shoppingAgent(this.agentId, this.agentName);
        const body = { ...query, agent };
        return (await this.request("POST", this.endpoint(discovery, "catalog_search"), body, {
            phase: "shopping",
            sign: this.shouldSignShopping(discovery),
        })).body;
    }
    async getProduct(id) {
        const discovery = await this.ensureDiscovery();
        const path = this.endpoint(discovery, "catalog_product").replace("{id}", encodeURIComponent(id));
        return (await this.request("GET", path, undefined, {
            phase: "shopping",
            sign: this.shouldSignShopping(discovery),
        })).body;
    }
    async getShippingQuotes(request) {
        const discovery = await this.ensureDiscovery();
        const body = {
            ...request,
            agent: shoppingAgent(this.agentId, this.agentName),
        };
        return (await this.request("POST", this.endpoint(discovery, "shipping_quote"), body, {
            phase: "shopping",
            sign: this.shouldSignShopping(discovery),
        })).body;
    }
    async createHandoff(request, options = {}) {
        const discovery = await this.ensureDiscovery();
        const mode = options.checkoutMode || request.agent?.checkout_mode || "human_handoff";
        const body = {
            ...request,
            agent: checkoutAgent(this.agentId, mode, this.agentName),
        };
        return this.request("POST", this.endpoint(discovery, "checkout_prepare"), body, {
            phase: "checkout",
            checkoutMode: mode,
            sign: true,
            idempotency: true,
            idempotencyKey: options.idempotencyKey,
        });
    }
    async getCheckout(checkoutId) {
        const discovery = await this.ensureDiscovery();
        const path = this.endpoint(discovery, "checkout_status").replace("{checkout_id}", encodeURIComponent(checkoutId));
        return this.request("GET", path, undefined, {
            phase: "checkout",
            checkoutMode: "human_handoff",
            sign: true,
        });
    }
    async confirmCheckout(checkoutId, request, options) {
        const discovery = await this.ensureDiscovery();
        const confirmPath = discovery.endpoints.checkout_confirm
            ? discovery.endpoints.checkout_confirm.replace("{checkout_id}", encodeURIComponent(checkoutId))
            : this.endpoint(discovery, "checkout_status").replace("{checkout_id}", encodeURIComponent(checkoutId)) +
                "/confirm";
        const body = {
            ...request,
            agent: checkoutAgent(this.agentId, "autonomous", this.agentName),
        };
        return this.request("POST", confirmPath, body, {
            phase: "checkout",
            checkoutMode: "autonomous",
            sign: true,
            idempotency: true,
            idempotencyKey: options.idempotencyKey,
            ifMatch: options.ifMatch,
        });
    }
    async cancelCheckout(checkoutId, request = {}, options = {}) {
        const discovery = await this.ensureDiscovery();
        const path = this.endpoint(discovery, "checkout_cancel").replace("{checkout_id}", encodeURIComponent(checkoutId));
        const body = {
            ...request,
            agent: checkoutAgent(this.agentId, "human_handoff", this.agentName),
        };
        return this.request("POST", path, body, {
            phase: "checkout",
            checkoutMode: "human_handoff",
            sign: true,
            idempotency: true,
            idempotencyKey: options.idempotencyKey,
        });
    }
    async createReturn(request, options = {}) {
        const discovery = await this.ensureDiscovery();
        const body = {
            ...request,
            agent: checkoutAgent(this.agentId, "human_handoff", this.agentName),
        };
        return this.request("POST", this.endpoint(discovery, "returns_create"), body, {
            phase: "checkout",
            checkoutMode: "human_handoff",
            sign: true,
            idempotency: true,
            idempotencyKey: options.idempotencyKey,
        });
    }
    async getReturn(returnId) {
        const discovery = await this.ensureDiscovery();
        const path = this.endpoint(discovery, "returns_read").replace("{return_id}", encodeURIComponent(returnId));
        return (await this.request("GET", path, undefined, {
            phase: "checkout",
            checkoutMode: "human_handoff",
            sign: true,
        })).body;
    }
    async listDisputes() {
        const discovery = await this.ensureDiscovery();
        return (await this.request("GET", this.endpoint(discovery, "disputes"), undefined, {
            phase: "checkout",
            checkoutMode: "human_handoff",
            sign: true,
        })).body;
    }
    async getDispute(disputeId) {
        const discovery = await this.ensureDiscovery();
        const path = this.endpoint(discovery, "dispute").replace("{dispute_id}", encodeURIComponent(disputeId));
        return (await this.request("GET", path, undefined, {
            phase: "checkout",
            checkoutMode: "human_handoff",
            sign: true,
        })).body;
    }
    async getFulfillment(orderId) {
        const discovery = await this.ensureDiscovery();
        const path = this.endpoint(discovery, "order_fulfillment").replace("{order_id}", encodeURIComponent(orderId));
        return (await this.request("GET", path, undefined, {
            phase: "checkout",
            checkoutMode: "human_handoff",
            sign: true,
        })).body;
    }
    presentMandate(authority) {
        return authority;
    }
    async ensureDiscovery() {
        return this.discoveryDoc || this.discover();
    }
    endpoint(discovery, key) {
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
    shouldSignShopping(discovery) {
        if (this.signShopping)
            return true;
        const rest = discovery.extensions?.rest;
        return Boolean(rest?.signature?.required_for?.includes("shopping"));
    }
    resolveUrl(path) {
        if (path.startsWith("http://") || path.startsWith("https://"))
            return path;
        return this.origin + path;
    }
    async request(method, path, body, options) {
        const url = this.resolveUrl(path);
        const agent = options.phase === "checkout"
            ? checkoutAgent(this.agentId, options.checkoutMode || "human_handoff", this.agentName)
            : shoppingAgent(this.agentId, this.agentName);
        const raw = body === undefined ? "" : JSON.stringify(body);
        const headers = {
            Accept: "application/json, application/problem+json",
            "User-Agent": this.userAgent,
            ...agentLaneHeaders(agent),
        };
        if (raw)
            headers["Content-Type"] = "application/json";
        let idem;
        if (options.idempotency) {
            idem = idempotencyKey(options.idempotencyKey);
            headers["Idempotency-Key"] = idem;
        }
        if (options.ifMatch)
            headers["If-Match"] = options.ifMatch;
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
            Object.assign(headers, signRequest({
                method,
                url,
                body: raw,
                agentId: this.agentId,
                privateKey: this.privateKey,
                idempotencyKey: idem,
                ifMatch: options.ifMatch,
            }));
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
        const parsed = (text ? JSON.parse(text) : {});
        return {
            status: response.status,
            headers: response.headers,
            body: parsed,
            etag: response.headers.get("ETag"),
            replayed: response.headers.get("Idempotent-Replayed") === "true",
        };
    }
}
//# sourceMappingURL=client.js.map