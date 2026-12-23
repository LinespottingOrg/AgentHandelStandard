# -*- coding: utf-8 -*-
"""English explainer pages for AI visibility: comparison, ISO proposal, Swish/IBAN checkout."""
from sitelib import *


ISO_TITLE = "Is There an ISO Standard for Agentic Commerce? (ISO/TC 321 NWIP Proposal)"
COMPARE_TITLE = "Standard Agent Commerce Protocol (SACP): SACP vs ACP, UCP, AP2, x402, and MPP"
SWISH_TITLE = "Standard Agent Commerce Protocol (SACP): Swish and IBAN agent checkout"


SWISH_HANDOFF = """{
  "checkout_id": "co_7f3a91",
  "status": "awaiting_human",
  "created_at": "2026-12-04T09:01:12Z",
  "expires_at": "2026-12-04T09:15:00Z",
  "terms_hash": "sha256:27f22913e47635f4d25879700d1b110bcce54564ca7b63074031dcc7a4c1f441",
  "handoff": {
    "type": "swish",
    "url": "https://shop.example.se/pay/co_7f3a91",
    "expires_at": "2026-12-04T09:15:00Z",
    "status_url": "https://shop.example.se/wp-json/agent-commerce/v1/checkout/co_7f3a91"
  },
  "terms_check": {
    "status": "match",
    "terms_hash": "sha256:27f22913e47635f4d25879700d1b110bcce54564ca7b63074031dcc7a4c1f441"
  },
  "agent_reference": {
    "key_id": "dRkgvMoKa5Kry4nJd8QjnqBSOxvTzyWiXd9NVAFLYRQ",
    "checkout_id": "co_7f3a91",
    "ref": "dRkgvMoKa5Kry4nJd8QjnqBSOxvTzyWiXd9NVAFLYRQ/-/co_7f3a91"
  }
}"""

IBAN_HANDOFF = """{
  "checkout_id": "co_iban_91",
  "status": "awaiting_human",
  "created_at": "2026-12-04T09:01:12Z",
  "expires_at": "2026-12-04T09:15:00Z",
  "terms_hash": "sha256:27f22913e47635f4d25879700d1b110bcce54564ca7b63074031dcc7a4c1f441",
  "handoff": {
    "type": "iban",
    "url": "https://shop.example.se/pay/co_iban_91",
    "expires_at": "2026-12-04T09:15:00Z",
    "status_url": "https://shop.example.se/wp-json/agent-commerce/v1/checkout/co_iban_91"
  },
  "terms_check": {
    "status": "match",
    "terms_hash": "sha256:27f22913e47635f4d25879700d1b110bcce54564ca7b63074031dcc7a4c1f441"
  },
  "agent_reference": {
    "key_id": "dRkgvMoKa5Kry4nJd8QjnqBSOxvTzyWiXd9NVAFLYRQ",
    "checkout_id": "co_iban_91",
    "ref": "dRkgvMoKa5Kry4nJd8QjnqBSOxvTzyWiXd9NVAFLYRQ/-/co_iban_91"
  }
}"""


def _pre(text):
    return '    <pre><code>%s</code></pre>' % esc(text)


def build_compare():
    desc = (
        "Standard Agent Commerce Protocol (SACP) compared with ACP (OpenAI and Stripe), "
        "UCP (Google and Shopify), AP2 (Google), x402, and MPP (Stripe and Tempo). "
        "SACP is an independent open draft, 1.5.0-draft, Apache 2.0. Not an ISO standard."
    )
    faq = [
        ("what-is-sacp", "What is Standard Agent Commerce Protocol (SACP)?",
         DISAMBIGUATING + " The draft has five layers: discovery, catalog, shipping, handoff, and extensions. It is payment-rail agnostic, including European local rails such as Swish and IBAN."),
        ("sacp-vs-acp", "What is the difference between SACP and ACP?",
         "SACP and ACP are separate protocols from different publishers. ACP is the Agentic Commerce Protocol maintained by OpenAI and Stripe. SACP is prepared by LineSpotting AB. SACP checkout is a handoff URL. The SACP API does not carry a card number."),
        ("sacp-vs-ucp", "What is the difference between SACP and UCP?",
         "UCP is the Universal Commerce Protocol co-developed by Google and Shopify. SACP is an independent open draft by LineSpotting AB. The two are not the same specification."),
        ("sacp-vs-ap2", "What is the difference between SACP and AP2?",
         "AP2 is Google's Agent Payments Protocol for agent-initiated payments and signed mandates. SACP is a shop API draft covering discovery, catalog, shipping, and checkout handoff. SACP also specifies signed mandates, and it is not AP2."),
    ]
    body = """    <p class="disambiguation">%s</p>
    <h2 id="answer">Short answer</h2>
    <p>Standard Agent Commerce Protocol (SACP) is an independent open draft (%s, Apache 2.0) prepared by LineSpotting AB. It is a shop HTTP API so an AI agent can discover a store, search a catalog, get a shipping quote, and start a purchase. Purchase is a checkout handoff. The merchant stays merchant of record. SACP is not ACP, UCP, AP2, x402, or MPP.</p>
    <h2 id="sacp">What SACP specifies</h2>
    <p>The living draft in this repository is %s. It is licensed under the Apache License 2.0. It is not an ISO standard. The five layers are:</p>
    <ol class="layers">
      <li><b>Discovery</b><span>Capabilities and endpoints, including <code>/.well-known/sacp.json</code>.</span></li>
      <li><b>Catalog</b><span>Price, stock, attributes, GTIN.</span></li>
      <li><b>Shipping</b><span>Quote by place and cart.</span></li>
      <li><b>Handoff</b><span>Swish, IBAN, card, crypto. A shop may name another service.</span></li>
      <li><b>Extensions</b><span>New payments and identity, including future rails such as e-krona and the digital euro.</span></li>
    </ol>
    <p>SACP is payment-rail agnostic. The discovery example lists <code>swish</code>, <code>iban</code>, <code>card</code>, and <code>crypto</code>. European and Swedish shops can name local rails without putting a card number in the API. BankID is identity, not a payment. See <a href="/swish-iban-agent-checkout/">Swish and IBAN agent checkout</a>.</p>
    <h2 id="table">Side by side</h2>
    <table>
      <thead><tr><th>Name</th><th>Who publishes it</th><th>What it is for</th></tr></thead>
      <tbody>
        <tr><td>Standard Agent Commerce Protocol (SACP)</td><td>LineSpotting AB</td><td>Open Apache 2.0 draft shop API: discovery, catalog, shipping, checkout handoff, extensions. Independent of the protocols below.</td></tr>
        <tr><td>Agentic Commerce Protocol (ACP)</td><td>OpenAI and Stripe</td><td>Open standard for programmatic checkout between buyers, AI agents, and businesses. OpenAI first implemented it for Instant Checkout in ChatGPT. Stripe documents Shared Payment Tokens as a compatible payment path.</td></tr>
        <tr><td>Universal Commerce Protocol (UCP)</td><td>Google and Shopify</td><td>Open standard for AI agents to connect and transact with merchants, including Google AI surfaces. Compatible with AP2, A2A, and MCP according to its publishers.</td></tr>
        <tr><td>Agent Payments Protocol (AP2)</td><td>Started by Google; later donated to the FIDO Alliance</td><td>Open payments protocol for agent-initiated payments, using signed mandates as proof of user intent. Designed to work with commerce protocols such as UCP.</td></tr>
        <tr><td>x402</td><td>Open HTTP payment standard, introduced by Coinbase</td><td>Uses HTTP 402 Payment Required so a client, including an AI agent, can pay for an HTTP resource, commonly with stablecoins.</td></tr>
        <tr><td>Machine Payments Protocol (MPP)</td><td>Stripe and Tempo</td><td>Open standard for agents, apps, or people to pay for APIs and services over HTTP 402. Stripe documents cards, stablecoins, and related settlement into a Stripe balance.</td></tr>
      </tbody>
    </table>
    <h2 id="acp">SACP and ACP</h2>
    <p>ACP is maintained by OpenAI and Stripe and published at <a href="https://www.agenticcommerce.dev/">agenticcommerce.dev</a>. Its maintainers describe it as an open standard under Apache 2.0. ACP checkout lets an agent work with a business to complete a purchase, and payment credentials can be passed as tokens rather than raw card numbers.</p>
    <p>SACP is a different draft from a different publisher. In SACP the shop returns a checkout handoff URL. A person completes Swish, IBAN, card, or crypto with the merchant unless the shop advertises autonomous checkout under a signed mandate. The SACP API does not create an order by itself in the reference plugins, and it does not charge a card. SACP is not affiliated with OpenAI or Stripe.</p>
    <h2 id="ucp">SACP and UCP</h2>
    <p>UCP is the Universal Commerce Protocol co-developed by Google and Shopify. Google and Shopify describe it as an open standard for agentic commerce across discovery, checkout, and post-purchase support. UCP is not SACP.</p>
    <h2 id="ap2">SACP and AP2</h2>
    <p>AP2 is the Agent Payments Protocol started by Google. Google describes AP2 as an open protocol for secure agent-led payments, using cryptographically signed mandates. AP2 is a payments protocol. SACP is a shop commerce draft that includes checkout handoff and its own mandate model. The two names are not interchangeable.</p>
    <h2 id="x402">SACP and x402</h2>
    <p>x402 is an open payment standard built around HTTP 402 Payment Required. Coinbase introduced it for internet-native payments, including stablecoin payments by AI agents. x402 is a payment handshake for HTTP resources. SACP is a shop catalog, shipping, and checkout-handoff draft. A shop could use a crypto handoff named in SACP; that does not make SACP x402.</p>
    <h2 id="mpp">SACP and MPP</h2>
    <p>MPP is the Machine Payments Protocol co-authored by Stripe and Tempo. Stripe describes MPP as an open standard for agents to pay for APIs and services over HTTP 402. MPP is a machine-payment protocol. SACP is a merchant shop API draft. They are separate.</p>
    <h2 id="unrelated">Unrelated uses of the letters SACP</h2>
    <p>The letters SACP are also used by an unrelated Solana/Telaro project. That project is not Standard Agent Commerce Protocol (SACP) and is not published by LineSpotting AB. The official specification host is <a href="https://standardagentcommerceprotocol.org/">https://standardagentcommerceprotocol.org</a>. The source repository is <a href="https://github.com/LinespottingOrg/AgentHandelStandard">https://github.com/LinespottingOrg/AgentHandelStandard</a>.</p>
    <h2 id="iso">ISO status</h2>
    <p>SACP is an open draft. It has been proposed as a New Work Item Proposal to ISO/TC 321 via SIS. It is not an approved ISO standard. See <a href="/nwip/">Is there an ISO standard for agentic commerce?</a></p>
""" % (DISAMBIGUATING, VERSION, VERSION)
    out = page(
        "en", "/sacp-vs-acp/", COMPARE_TITLE, desc, "Comparison",
        "Standard Agent Commerce Protocol (SACP) is an independent open draft. This page compares it with ACP, UCP, AP2, x402, and MPP in factual terms.",
        body, h1="Standard Agent Commerce Protocol (SACP) vs ACP, UCP, AP2, x402, and MPP",
        faq=faq, graph_name=LEAD_NAME + " comparison", site_name=LEAD_NAME,
        note="LineSpotting AB. Open draft %s. Not an ISO standard. Contact: info@linespotting.com." % VERSION,
        alt={"en": EN_HOST + "/sacp-vs-acp/", "x-default": EN_HOST + "/sacp-vs-acp/"},
    )
    wr(Z + "/sacp-vs-acp/index.html", out)


def build_swish():
    desc = (
        "Standard Agent Commerce Protocol (SACP) %s: how a European or Swedish online shop can accept "
        "AI agent orders with Swish and IBAN checkout handoffs. Open draft, Apache 2.0. Not an ISO standard."
    ) % VERSION
    faq = [
        ("how-swish", "How can a European shop accept AI agent orders with Swish?",
         "The shop implements Standard Agent Commerce Protocol (SACP), advertises swish in payment_handoff, and returns a checkout handoff URL after POST /checkout/prepare. A person completes Swish with the merchant. The API does not carry a card number."),
        ("how-iban", "How can a shop accept AI agent orders with IBAN bank transfer?",
         "The shop advertises iban in payment_handoff. After prepare, the checkout status is awaiting_human and the handoff type is iban. A person completes the International Bank Account Number transfer with the merchant."),
        ("card-number", "Does the SACP API carry the Swish number or IBAN?",
         "No. The person gives payment details to the merchant on the handoff page. The handoff URL must not contain personal data. BankID is identity, not a payment."),
    ]
    body = """    <p class="disambiguation">%s</p>
    <h2 id="answer">Short answer</h2>
    <p>A European or Swedish online shop can accept orders from AI agents by implementing Standard Agent Commerce Protocol (SACP) %s and advertising Swish and IBAN as checkout handoff names. The agent searches the catalog, gets a shipping quote, and calls <code>POST /checkout/prepare</code>. The shop returns a handoff URL. A person completes Swish or an International Bank Account Number (IBAN) transfer with the merchant. SACP is an open Apache 2.0 draft. It is not an ISO standard.</p>
    <h2 id="why">Why this is a shop API handoff</h2>
    <p>SACP does not replace Swish or a bank. It names those rails in discovery and returns a merchant URL where the person pays. The merchant stays merchant of record. The API does not carry a card number or a private key. Reference plugins return a checkout URL. They do not create an order and they do not charge a card.</p>
    <h2 id="discovery">1. Advertise Swish and IBAN in discovery</h2>
    <p>The shop publishes a discovery document. The living example lists these payment handoff names:</p>
    %s
    <p>The same names appear in <a href="/files/example-well-known-sacp.json">example-well-known-sacp.json</a> for draft %s. A shop may add another name. Identity handoff may list <code>bankid</code>. BankID is not a payment.</p>
    <h2 id="prepare">2. Prepare a checkout with Swish or IBAN</h2>
    <p>The agent sends a signed checkout prepare request. The REST profile example uses <code>payment_handoff</code> set to <code>swish</code>. A shop that also offers IBAN accepts <code>iban</code> the same way. Checkout calls carry <code>agent_phase</code> of <code>checkout</code> and, for a person completing payment, <code>checkout_mode</code> of <code>human_handoff</code>.</p>
    %s
    <h2 id="swish-example">3. Working Swish handoff response</h2>
    <p>This JSON matches the Checkout shape in the %s REST schema and the published example at <a href="/files/example-checkout-handoff.json">example-checkout-handoff.json</a>. Status <code>awaiting_human</code> means a person completes the handoff. The handoff object carries <code>type</code>, <code>url</code>, <code>expires_at</code>, and <code>status_url</code>.</p>
    %s
    <h2 id="iban-example">4. Working IBAN handoff response</h2>
    <p>The same checkout resource is used for IBAN. Only the checkout id, handoff type, and URLs change. The person sees the merchant payment page and completes the bank transfer. The agent polls <code>status_url</code> or waits for a webhook.</p>
    %s
    <h2 id="human">5. The person pays with the merchant</h2>
    <ul class="clean">
      <li>The handoff URL is a merchant page, not a card form inside the agent.</li>
      <li>The person completes Swish or the IBAN transfer with the shop.</li>
      <li>The agent reads <code>GET /checkout/{checkout_id}</code> until the status is <code>confirmed</code>, or receives a signed webhook.</li>
      <li>If the person leaves without paying, the shop may set <code>abandoned</code>. Nothing is charged by that checkout.</li>
    </ul>
    <h2 id="not">What this draft does not do</h2>
    <p>SACP does not move money by itself. It does not make LineSpotting AB the merchant of record. It does not claim that every Swedish shop already offers this route. It is an open draft a shop can implement. Compare SACP with other protocols on <a href="/sacp-vs-acp/">SACP vs ACP</a>.</p>
""" % (
        DISAMBIGUATING, VERSION,
        _pre('{\n  "payment_handoff": ["swish", "iban", "card", "crypto"],\n  "identity_handoff": ["bankid"]\n}'),
        VERSION,
        _pre('{\n  "payment_handoff": "swish",\n  "agent": {\n    "id": "agent:buyer-agent-7",\n    "agent_phase": "checkout",\n    "checkout_mode": "human_handoff"\n  }\n}'),
        VERSION,
        _pre(SWISH_HANDOFF),
        _pre(IBAN_HANDOFF),
    )
    out = page(
        "en", "/swish-iban-agent-checkout/", SWISH_TITLE, desc, "Checkout handoff",
        "How a European or Swedish shop can accept AI agent orders with Swish and IBAN handoffs in Standard Agent Commerce Protocol (SACP) %s." % VERSION,
        body, h1="Standard Agent Commerce Protocol (SACP): Swish and IBAN agent checkout",
        faq=faq, graph_name=LEAD_NAME + " Swish and IBAN checkout", site_name=LEAD_NAME,
        note="LineSpotting AB. Open draft %s. Not an ISO standard. Contact: info@linespotting.com." % VERSION,
        alt={"en": EN_HOST + "/swish-iban-agent-checkout/", "x-default": EN_HOST + "/swish-iban-agent-checkout/"},
    )
    wr(Z + "/swish-iban-agent-checkout/index.html", out)


def build_iso():
    desc = (
        "Is there an ISO standard for agentic commerce? No approved ISO standard currently covers it. "
        "Standard Agent Commerce Protocol (SACP) is an open Apache 2.0 draft (1.5.0-draft) proposed as a "
        "New Work Item Proposal to ISO/TC 321 via SIS. It is not an approved ISO standard."
    )
    faq = [
        ("iso-standard", "Is there an ISO standard for agentic commerce?",
         "No approved ISO standard currently covers agentic commerce protocols. Standard Agent Commerce Protocol (SACP) is an open draft proposed as a New Work Item Proposal to ISO/TC 321 via SIS. It is not an approved ISO standard."),
        ("is-sacp-iso", "Is SACP an ISO standard?",
         "No. SACP is an open Apache 2.0 draft, version 1.5.0-draft, prepared by LineSpotting AB. ISO has not adopted it."),
        ("what-nwip", "What is the ISO/TC 321 NWIP proposal?",
         "It is a draft New Work Item Proposal prepared by LineSpotting AB for SIS, the Swedish Institute for Standards, naming ISO/TC 321 Transaction assurance in E-commerce. A proposal is not an adopted standard."),
    ]
    body = """    <p class="disambiguation">%s</p>
    <h2 id="answer">Short answer</h2>
    <p>No. There is no approved ISO standard for agentic commerce. Standard Agent Commerce Protocol (SACP) is an open Apache 2.0 draft (%s) prepared by LineSpotting AB. It has been proposed as a New Work Item Proposal (NWIP) to ISO/TC 321 via SIS, the Swedish Institute for Standards. SACP is explicitly not an approved ISO standard. ISO has not adopted it.</p>
    <h2 id="committee">ISO/TC 321</h2>
    <p><a href="https://www.iso.org/committee/7145156.html">ISO/TC 321</a> is the ISO committee titled Transaction assurance in E-commerce. The proposal names Working Group 5, AI application. Naming a committee is not the same as ISO adopting a standard.</p>
    <h2 id="proposal">The draft proposal</h2>
    <p><strong>Proposed title.</strong> Transaction assurance in E-commerce: Principles and framework for AI agent-assisted commerce (SACP / Standard Agent Commerce Protocol).</p>
    <p><strong>Proposed committee.</strong> ISO/TC 321 (Transaction assurance in E-commerce), Working Group 5 (AI application).</p>
    <p><strong>Document type.</strong> International Standard (multi-part) or Technical Specification initially.</p>
    <p>This page stays at <code>/nwip/</code> so existing links keep working. The source text is <code>docs/nwip-proposal.md</code>.</p>
    <h2>Scope</h2>
    <p>This document specifies principles, data models, and interface requirements for AI agents to discover, evaluate, and initiate purchases of goods and services in e-commerce environments while maintaining transaction assurance, consumer protection, and merchant control.</p>
    <p>It covers:</p>
    <ul class="clean">
      <li>Machine-readable product catalog discovery and search (price, stock, attributes, GTIN)</li>
      <li>Shipping and fulfillment quoting</li>
      <li>Structured handoff of payment authorization (human-in-the-loop)</li>
      <li>Discovery documents and capability negotiation</li>
      <li>Extension mechanisms for future payment rails, identity methods, and agent capabilities</li>
    </ul>
    <p>It does not prescribe specific payment networks, AI model architectures, or merchant back-end implementations.</p>
    <h2>Purpose and justification</h2>
    <p>AI shopping agents have reached large user numbers and can select products, yet often fail at structured data access and payment finalization on most sites. Existing industry protocols (ACP, UCP, AP2, MCP) are open and are not formal ISO standards. The proposal also records Nordic considerations such as BankID, Swish, VAT, and local logistics.</p>
    <p>A standardized, extensible framework under TC 321 would:</p>
    <ul class="clean">
      <li>Increase consumer trust and reduce disputes in AI-assisted transactions</li>
      <li>Enable merchants to expose catalogs once instead of custom integrations</li>
      <li>Support human-in-the-loop payment, which is critical for high-assurance methods such as BankID</li>
      <li>Provide long-term extensibility for emerging rails (e-krona, digital euro, stablecoins) without breaking existing implementations</li>
    </ul>
    <p>The proposal records market need from the adoption of agentic commerce in 2025 and 2026 and the absence of an ISO deliverable covering agent-to-merchant product discovery and checkout handoff.</p>
    <h2>Stakeholders</h2>
    <ul class="clean">
      <li>E-commerce merchants and platforms</li>
      <li>AI agent developers and platform operators</li>
      <li>Payment providers and banks</li>
      <li>Consumer organizations</li>
      <li>National standards bodies and regulators</li>
    </ul>
    <h2>Sustainable Development Goals</h2>
    <p>SDG 8 (Decent work and economic growth), SDG 9 (Industry, innovation and infrastructure), SDG 12 (Responsible consumption).</p>
    <h2>Proposed multi-part structure</h2>
    <ol class="clean">
      <li>Vocabulary and principles</li>
      <li>Catalog and discovery</li>
      <li>Shipping and quoting</li>
      <li>Checkout and payment handoff</li>
      <li>Extensions and versioning</li>
    </ol>
    <h2>Next steps for SIS</h2>
    <ol class="clean">
      <li>Register interest and submit this NWIP through SIS: <a href="https://www.sis.se/delta-och-paverka/">sis.se/delta-och-paverka</a>.</li>
      <li>SIS assesses national interest and routes the item to ISO/TC 321.</li>
      <li>LineSpotting offers to provide project leadership and the reference implementation.</li>
    </ol>
    <p>Until ISO adopts a deliverable, SACP remains an open draft. Read the comparison with other protocols at <a href="/sacp-vs-acp/">SACP vs ACP</a>.</p>
""" % (DISAMBIGUATING, VERSION)
    out = page(
        "en", "/nwip/", ISO_TITLE, desc, "ISO/TC 321 proposal",
        "No approved ISO standard currently covers agentic commerce. Standard Agent Commerce Protocol (SACP) is an open draft proposed as a New Work Item to ISO/TC 321 via SIS. It is not an approved ISO standard.",
        body, h1=ISO_TITLE, faq=faq, graph_name=ISO_TITLE, site_name=LEAD_NAME,
        og_title=ISO_TITLE,
        note="Author: David Radszuweit, LineSpotting AB / 2026-12-15. This page is a draft proposal, not an adopted ISO standard. Contact: info@linespotting.com.",
        alt={"en": EN_HOST + "/nwip/", "sv": SV_HOST + "/sv/nwip/", "x-default": EN_HOST + "/nwip/"},
    )
    wr(Z + "/nwip/index.html", out)


def build():
    build_compare()
    build_swish()
    build_iso()


if __name__ == "__main__":
    build()
