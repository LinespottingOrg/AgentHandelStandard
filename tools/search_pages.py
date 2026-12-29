# -*- coding: utf-8 -*-
"""English search pages and the moderated notes page.

A note is stored as pending. The public list shows approved notes only.
"""
import os
from sitelib import *

CATALOG_TITLE = LEAD_NAME + ": How an AI agent searches a shop catalog"
SIGNED_TITLE = LEAD_NAME + ": What a shop checks on a signed agent request"
WOO_TITLE = LEAD_NAME + ": WooCommerce checkout for an AI agent"
NOTES_TITLE = LEAD_NAME + ": Notes from shops and implementers"


def _pre(text):
    return "    <pre><code>%s</code></pre>" % esc(text)


def _page(path, title, desc, kicker, lede, body, h1, faq):
    out = page(
        "en", path, title, desc, kicker, lede, body,
        h1=h1, faq=faq, graph_name=title, site_name=LEAD_NAME,
        note="LineSpotting AB. Open draft %s, Apache 2.0. Contact: info@linespotting.com." % VERSION,
        alt={"en": EN_HOST + path, "x-default": EN_HOST + path},
    )
    wr(Z + path + "index.html", out)


def build_catalog():
    desc = (
        LEAD_NAME + ". How an AI agent reads shop discovery and searches the catalog "
        "before any checkout. Open draft %s, Apache 2.0."
    ) % VERSION
    faq = [
        ("how-search", "How does an AI agent search a shop catalog?",
         "The agent reads the shop discovery document, then sends POST catalog/search with agent_phase shopping. The path is the one named by that shop. The call lists items. It does not place an order."),
        ("does-search-buy", "Does a catalog search place an order?",
         "No. Catalog search is shopping. Shopping creates no financial obligation. Checkout is a later, signed call."),
        ("where-url", "Where does the agent find the search URL?",
         "In the shop discovery document, at /.well-known/sacp.json. The field endpoints.catalog_search is the path the agent calls."),
    ]
    body = """    <p class="disambiguation">%s</p>
    <h2 id="answer">Short answer</h2>
    <p>An AI agent searches a shop by reading discovery, then calling the catalog search endpoint while <code>agent_phase</code> is <code>shopping</code>. Search returns items. It does not start a payment and it does not create an order. Standard Agent Commerce Protocol (SACP) %s is an open draft under the Apache License 2.0.</p>
    <h2 id="discovery">1. Read discovery first</h2>
    <p>The shop publishes <code>GET /.well-known/sacp.json</code>. That document names the protocol, the draft it implements, and the endpoint paths. The agent uses <code>endpoints.catalog_search</code>. It does not guess a path from the shop homepage. A reference profile often uses <code>/wp-json/agent-commerce/v1/catalog/search</code>. Another shop may publish <code>/sacp/v1/catalog/search</code>. Both are valid when discovery says so.</p>
    <h2 id="search">2. Search while still shopping</h2>
    <p>The request carries <code>SACP-Agent-Id</code> and <code>SACP-Agent-Phase: shopping</code>. <code>limit</code> is an integer from 1 to 100. The default is 20. <code>cursor</code> is an opaque string copied from <code>next_cursor</code> on the previous page.</p>
    %s
    <p>The shop answers with an <code>items</code> array and a <code>next_cursor</code>. The full item shape, including offer fields, is in the <a href="/api/">REST profile</a>. This page does not repeat those fields.</p>
    <h2 id="not-checkout">3. Search is not checkout</h2>
    <p>Shopping covers discovery, catalog, product, shipping quote, negotiation, and item collection. None of those calls commit the buyer. A purchase starts later, at checkout, and checkout calls are signed. See <a href="/signed-agent-request/">what a shop checks on a signed agent request</a> and <a href="/phases/">Shopping and checkout</a>.</p>
    <h2 id="next">Where to go next</h2>
    <ul class="clean">
      <li><a href="/discovery/">Discovery</a></li>
      <li><a href="/woocommerce-ai-agent-checkout/">WooCommerce checkout for an AI agent</a></li>
      <li><a href="/files/example-well-known-sacp.json">Example discovery document</a></li>
    </ul>
""" % (
        DISAMBIGUATING,
        VERSION,
        _pre('{\n  "query": "trail running shoes",\n  "limit": 5\n}'),
    )
    _page(
        "/ai-agent-catalog-search/", CATALOG_TITLE, desc, "Catalog",
        "How an AI agent finds a shop catalog and searches it before any checkout.",
        body, "How an AI agent searches a shop catalog", faq,
    )


def build_signed():
    desc = (
        LEAD_NAME + ". What a shop checks on a signed agent request before checkout. "
        "An unsigned return is refused. Open draft %s, Apache 2.0."
    ) % VERSION
    faq = [
        ("unsigned", "Does an unsigned agent checkout succeed?",
         "No. Every call in the checkout phase must be signed with an HTTP Message Signature or sent with a client certificate. If the signature is missing, the shop answers 401 signature_required."),
        ("authority", "Is a valid signature permission to spend?",
         "No. A valid signature says which agent sent the call. Authority to commit the buyer is the separate signed mandate: principal, scope, limits, and approval thresholds."),
        ("returns", "What does signature_required mean on a return?",
         "The shop refused an unsigned goods-return call. The agent must send the signature the draft requires. The refusal is not a refund."),
    ]
    body = """    <p class="disambiguation">%s</p>
    <h2 id="answer">Short answer</h2>
    <p>A shop that follows Standard Agent Commerce Protocol (SACP) %s refuses a checkout call that has no signature. The check is an HTTP Message Signature (RFC 9421) or a client certificate. An unsigned <code>POST /returns</code> is answered <code>401</code> with <code>signature_required</code>. A signature that verifies is still not permission to spend.</p>
    <h2 id="when">Which calls must be signed</h2>
    <p>Every call in the <code>checkout</code> phase must be signed. That covers prepare, status, confirm, cancel, and the goods-return request. A shop may also require signatures on shopping calls. If a shopping call carries a signature, the shop verifies it and rejects a bad one.</p>
    <h2 id="checks">What the shop checks</h2>
    <ul class="clean">
      <li>The signature covers the method, the target URI, the content type, the content digest when there is a body, and <code>sacp-agent-id</code>.</li>
      <li>The signature window is at most 300 seconds, with 60 seconds of clock skew. Outside that window the answer is <code>401 signature_expired</code>.</li>
      <li>The key id is the thumbprint of a key the shop has accepted for that agent id. A mismatch is <code>401 signature_invalid</code>.</li>
      <li>The shop computes the body digest over the bytes it received and compares. A mismatch fails the call.</li>
    </ul>
    <p>A worked example with the signature base and the public key is published at <a href="/files/example-signed-request.json">example-signed-request.json</a>. The private key for that example was discarded. This page does not add another key.</p>
    <h2 id="not-authority">A signature is not authority</h2>
    <p>Identification says which agent is calling. Authority says what that agent may commit. Authority is the <a href="/authority/">signed mandate</a>. The merchant checklist on that page is the shop's check. Spending limits stay in the mandate. See also <a href="/security/">Security</a>.</p>
    <h2 id="next">Where to go next</h2>
    <ul class="clean">
      <li><a href="/api/">REST profile</a></li>
      <li><a href="/ai-agent-catalog-search/">How an AI agent searches a shop catalog</a></li>
      <li><a href="/woocommerce-ai-agent-checkout/">WooCommerce checkout for an AI agent</a></li>
    </ul>
""" % (DISAMBIGUATING, VERSION)
    _page(
        "/signed-agent-request/", SIGNED_TITLE, desc, "Signature",
        "Checkout calls are signed. An unsigned return is refused. A valid signature is not permission to spend.",
        body, "What a shop checks on a signed agent request", faq,
    )


def build_woo():
    desc = (
        LEAD_NAME + ". How a WooCommerce shop can accept an AI agent checkout handoff. "
        "Open draft %s, Apache 2.0."
    ) % VERSION
    faq = [
        ("woo", "Can a WooCommerce shop accept an AI agent order?",
         "Yes, if the shop implements the SACP REST profile and advertises it in discovery. The agent prepares a checkout. The shop returns a handoff URL. A person completes payment with the merchant."),
        ("password", "Does the agent receive the WordPress password?",
         "No. The agent calls the shop HTTP API named in discovery. It does not log in to WordPress and it does not receive the shop password."),
        ("who-charges", "Who charges the buyer?",
         "The merchant. The reference plugins return a checkout URL. They do not create an order by themselves and they do not charge a card. The API does not carry a card number."),
    ]
    body = """    <p class="disambiguation">%s</p>
    <h2 id="answer">Short answer</h2>
    <p>A WooCommerce shop can accept an AI agent by implementing Standard Agent Commerce Protocol (SACP) %s and publishing discovery. The agent searches the catalog, asks for a shipping quote, and calls checkout prepare. The shop returns a handoff URL. A person pays the merchant. The agent does not receive the WordPress password.</p>
    <h2 id="plugin">The reference plugin</h2>
    <p>The shop plugins are closed software. They are listed on the <a href="/plugins/">plugins</a> page and they are not part of the open draft. The open draft is the specification, the schemas, and the examples. A shop can also implement the REST profile itself.</p>
    <h2 id="flow">What the agent does</h2>
    <ol class="layers">
      <li><b>Discovery</b><span>Read <code>/.well-known/sacp.json</code> and use the paths it names.</span></li>
      <li><b>Catalog</b><span>Search while <code>agent_phase</code> is <code>shopping</code>. See <a href="/ai-agent-catalog-search/">catalog search</a>.</span></li>
      <li><b>Shipping</b><span>Ask for a quote. A quote is still shopping. It does not commit the buyer.</span></li>
      <li><b>Prepare</b><span>Send a signed checkout prepare call. The shop returns a handoff URL.</span></li>
      <li><b>Handoff</b><span>A person completes Swish, IBAN, card, or another rail the shop named. The merchant stays merchant of record.</span></li>
    </ol>
    <p>Checkout calls are signed. Read <a href="/signed-agent-request/">what a shop checks on a signed agent request</a>. Swish and IBAN handoffs are described on <a href="/swish-iban-agent-checkout/">Swish and IBAN agent checkout</a>.</p>
    <h2 id="not">What this does not do</h2>
    <p>The draft does not move money by itself. It does not make LineSpotting AB the merchant of record. It does not mean every WooCommerce shop already offers this route. A listed implementation is not a conformance pass. See <a href="/implementations/">Implementations</a>.</p>
""" % (DISAMBIGUATING, VERSION)
    _page(
        "/woocommerce-ai-agent-checkout/", WOO_TITLE, desc, "Shop",
        "How a WooCommerce shop can expose the REST profile and return a checkout handoff to an AI agent.",
        body, "WooCommerce checkout for an AI agent", faq,
    )


def build_reviews():
    script_path = os.path.join(ROOT, "tools", "review_form.js")
    script = rd(script_path).strip()
    if "</script>" in script.lower():
        raise SystemExit("review_form.js would close the script element")
    desc = (
        LEAD_NAME + ". Notes from shops and implementers. A note is shown only after it is approved. "
        "Open draft %s, Apache 2.0."
    ) % VERSION
    faq = [
        ("when", "When is a note published?",
         "A note is stored as pending. It is not shown on this page until a person approves it. The public list contains approved notes only."),
        ("photo", "Can I attach a photo?",
         "Yes. The photo is optional. The page compresses it to a JPEG before upload. It is shown only if the note is approved."),
        ("certificate", "Is a note a certificate or a conformance result?",
         "No. A note is a comment from a shop or an implementer. It is not a verification mark, not a conformance pass, and not a promise about search ranking."),
    ]
    body = """    <p class="disambiguation">%s</p>
    <h2 id="answer">Short answer</h2>
    <p>This page collects notes from people who run a shop or implement Standard Agent Commerce Protocol (SACP) %s. Nothing is published until it is approved. A note is not a certificate and it is not a conformance result.</p>
    <h2 id="published">Published notes</h2>
    <div id="review-list"><p>Loading published notes.</p></div>
    <h2 id="write">Send a note</h2>
    <p>The note is reviewed before it is shown. Your email is kept for the reviewer and is not shown on this page. The privacy policy is <a href="https://linespotting.com/privacy-policy/">linespotting.com/privacy-policy/</a>.</p>
    <form id="review-form" class="review" method="post" action="/reviews/">
      <fieldset>
        <legend>Rating</legend>
        <div class="choice">
          <label><input type="radio" name="rating" value="1" required> 1</label>
          <label><input type="radio" name="rating" value="2"> 2</label>
          <label><input type="radio" name="rating" value="3"> 3</label>
          <label><input type="radio" name="rating" value="4"> 4</label>
          <label><input type="radio" name="rating" value="5"> 5</label>
        </div>
      </fieldset>
      <label>Name<input name="display_name" required minlength="2" maxlength="60" autocomplete="name"></label>
      <label>Organisation, optional<input name="organisation" maxlength="80" autocomplete="organization"></label>
      <label>Role
        <select name="role">
          <option value="">Choose one</option>
          <option value="shop">Shop</option>
          <option value="implementer">Implementer</option>
          <option value="agent">Agent</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label>Note<textarea name="comment" required minlength="40" maxlength="1500"></textarea></label>
      <label>Email, optional, not published<input name="email" type="email" maxlength="120" autocomplete="email"></label>
      <label>Photo, optional<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <label class="check"><input name="consent" type="checkbox" value="yes" required> I agree that this note may be published on this site after it is approved. My email is kept for the reviewer and is not shown.</label>
      <label class="hp">Company URL<input name="company_url" tabindex="-1" autocomplete="off"></label>
      <button type="submit">Send note</button>
      <p id="review-status" class="review-status" role="status"></p>
    </form>
    <noscript><p>Thank you. This note is not public yet. It is reviewed before it is shown. This form needs a browser that can run the page script. You can also write to info@linespotting.com.</p></noscript>
    <h2 id="guides">Shop questions</h2>
    <ul class="clean">
      <li><a href="/ai-agent-catalog-search/">How an AI agent searches a shop catalog</a></li>
      <li><a href="/signed-agent-request/">What a shop checks on a signed agent request</a></li>
      <li><a href="/woocommerce-ai-agent-checkout/">WooCommerce checkout for an AI agent</a></li>
    </ul>
    <script>%s</script>
""" % (DISAMBIGUATING, VERSION, script)
    _page(
        "/reviews/", NOTES_TITLE, desc, "Notes",
        "A note from a shop or an implementer is shown only after it is approved.",
        body, "Notes from shops and implementers", faq,
    )


def build():
    build_catalog()
    build_signed()
    build_woo()
    build_reviews()
