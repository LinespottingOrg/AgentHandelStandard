# -*- coding: utf-8 -*-
"""Idempotent site build step that runs after the page generators.

    python tools/build_site.py [stage ...]      stages: home faq nav versions index (default: all)

It never needs the network. CI runs it and fails if it changes any committed file.
"""
import os, re, sys
from sitelib import *
import sync_version

# ----------------------------------------------------------------------------- home pages
def build_home():
    # English home: public name next to the long name.
    p = Z + '/index.html'
    s = rd(p)
    title = 'Standard Agent Commerce Protocol (SACP)'
    s = re.sub(r'<title>.*?</title>', '<title>%s</title>' % esc(title), s, count=1)
    s = re.sub(r'(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*(")', lambda m: m.group(1) + esc(title) + m.group(2), s)
    s = s.replace('<h1>Agentic Trade Standard</h1>', '<h1>Standard Agent Commerce Protocol (SACP)</h1>')
    s = s.replace('<h1>AgentHandel Standard</h1>', '<h1>Standard Agent Commerce Protocol (SACP)</h1>')
    s = s.replace('<h1>Standard Agent Commerce Protocol</h1>', '<h1>Standard Agent Commerce Protocol (SACP)</h1>')
    s = s.replace('"name":"Agentic Trade Standard"', '"name":"Standard Agent Commerce Protocol"')
    s = s.replace('"name":"AgentHandel Standard"', '"name":"Standard Agent Commerce Protocol"')
    s = s.replace('"headline":"Agentic Trade Standard"', '"headline":"Standard Agent Commerce Protocol"')
    s = s.replace('"headline":"AgentHandel Standard"', '"headline":"Standard Agent Commerce Protocol"')
    s = s.replace('"alternateName":["Standard Agent Commerce Protocol","SACP","AgentHandel Standard"]',
                  '"alternateName":["SACP","Agentic Trade Standard","Agenthandelstandard"]')
    s = s.replace('<meta property="og:site_name" content="Agentic Trade Standard">',
                  '<meta property="og:site_name" content="Standard Agent Commerce Protocol (SACP)">')
    s = s.replace('<meta property="og:site_name" content="AgentHandel Standard">',
                  '<meta property="og:site_name" content="Standard Agent Commerce Protocol (SACP)">')
    s = s.replace('<meta property="og:site_name" content="Standard Agent Commerce Protocol">',
                  '<meta property="og:site_name" content="Standard Agent Commerce Protocol (SACP)">')
    s = s.replace('The Swedish edition is called AgentHandel Standard.',
                  'The Swedish edition is called Agenthandelstandard.')
    s = s.replace('>AgentHandel</a>', '>SACP</a>')
    s = s.replace('content="Agentic Trade Standard, Standard Agent Commerce Protocol. An open draft so an AI agent can buy on its own. No prices."',
                  'content="Standard Agent Commerce Protocol (SACP). An open draft so an AI agent can buy on its own. No prices."')
    s = s.replace('The public host is https://standardagentcommerceprotocol.org.</p>',
                  'The main site is https://standardagentcommerceprotocol.org. The Swedish edition is at <a href="https://agenthandelstandard.se/sv/">agenthandelstandard.se/sv/</a>. Questions and answers are on the <a href="/faq/">FAQ</a>. Every version is listed on <a href="/versions/">Versions</a>.</p>')
    if 'class="disambiguation"' not in s:
        s = s.replace('</h1>\n    <p class="lede">',
                      '</h1>\n    <p class="disambiguation">%s</p>\n    <p class="lede">' % DISAMBIGUATING, 1)
    s = s.replace('<li><a href="/nwip/"><small>01</small><strong>NWIP for SIS</strong><span>Proposed title, scope, and the path into ISO/TC 321.</span></a></li>',
                  '<li><a href="/nwip/"><small>01</small><strong>ISO/TC 321 NWIP proposal</strong><span>Is there an ISO standard for agentic commerce? SACP is an open draft proposed to ISO/TC 321 via SIS. It is not an ISO standard.</span></a></li>')
    s = s.replace('<a href="/aeo/">AEO</a>', '<a href="/aeo/">AEO (Answer Engine Optimization)</a>')
    s = s.replace('Proposed as a New Work Item to ISO/TC 321 via SIS.',
                  'Proposed as a New Work Item to ISO/TC 321 via SIS (Swedish Institute for Standards).')
    s = s.replace('ISO proposal: Proposed via SIS to ISO/TC 321. NWIP stage. Not an approved ISO standard.',
                  'ISO proposal: Proposed via SIS (Swedish Institute for Standards) to ISO/TC 321. NWIP (New Work Item Proposal) stage. Not an approved ISO standard.')
    s = s.replace('Recruiting external TSC members.',
                  'Recruiting external TSC (Technical Steering Committee) members.')
    s = s.replace('Agent id, JWKS URL and kid are optional.',
                  'Agent id, JWKS (JSON Web Key Set) URL and kid are optional.')
    if 'href="/sacp-vs-acp/"' not in s.split('<ul class="cards">', 1)[-1]:
        s = s.replace(
            '    <h2>Five layers</h2>',
            '    <h2>Compare and implement</h2>\n'
            '    <ul class="cards">\n'
            '      <li><a href="/sacp-vs-acp/"><small>Compare</small><strong>SACP vs ACP, UCP, AP2, x402, and MPP</strong><span>Factual differences between Standard Agent Commerce Protocol (SACP) and the other named protocols.</span></a></li>\n'
            '      <li><a href="/swish-iban-agent-checkout/"><small>Checkout</small><strong>Swish and IBAN agent checkout</strong><span>How a European or Swedish shop can accept AI agent orders with Swish and IBAN handoffs.</span></a></li>\n'
            '      <li><a href="/nwip/"><small>ISO</small><strong>ISO/TC 321 NWIP proposal</strong><span>SACP is an open draft proposed as a New Work Item. It is not an approved ISO standard.</span></a></li>\n'
            '    </ul>\n'
            '    <h2>Five layers</h2>')
    s = sync_org_same_as(s)
    s = sync_protocol_jsonld(s)
    s = sync_home_date_modified(s)
    s = sync_home_og_image(s)
    guide_cards = (
        '      <li><a href="/ai-agent-catalog-search/"><small>Catalog</small><strong>How an AI agent searches a shop catalog</strong><span>Discovery and catalog search before any checkout.</span></a></li>\n'
        '      <li><a href="/signed-agent-request/"><small>Signature</small><strong>What a shop checks on a signed agent request</strong><span>Checkout calls are signed. An unsigned return is refused.</span></a></li>\n'
        '      <li><a href="/woocommerce-ai-agent-checkout/"><small>Shop</small><strong>WooCommerce checkout for an AI agent</strong><span>The shop advertises the REST profile and returns a checkout handoff.</span></a></li>\n'
        '      <li><a href="/reviews/"><small>Notes</small><strong>Notes from shops and implementers</strong><span>A note is shown only after it is approved.</span></a></li>\n'
    )
    needle = '      <li><a href="/nwip/"><small>ISO</small>'
    if 'href="/ai-agent-catalog-search/"' not in s and needle in s:
        s = s.replace(needle, guide_cards + needle, 1)
    wr(p, s)

    # Swedish home: plugin status as on the English page, footer note names the main site.
    p = Z + '/sv/index.html'
    s = rd(p)
    s = s.replace('      <li>Referensimplementation planeras som ett tillägg till WordPress / WooCommerce.</li>\n',
                  '      <li>De tio butiksinsticksprogrammen (referensimplementationer för tio plattformar) är sluten programvara. Vart och ett kostar %s och säljs bara på <a href="https://standardagentcommerceprotocol.org/plugins/">standardagentcommerceprotocol.org</a>.</li>\n'
                  '      <li>Verifieringsmärket kostar %s och utfärdas bara på standardagentcommerceprotocol.org. Ett certifikat gäller bara så länge den webbplatsen listar dess id.</li>\n' % (PRICE_SV_COPY, PRICE_SV_COPY))
    s = s.replace('      <li>Licens: <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache License 2.0</a>. Version 1.3.0-draft. December 2026.</li>',
                  '      <li>Licens: <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache License 2.0</a>. Version %s. December 2026. Inte en ISO-standard.</li>' % VERSION)
    s = s.replace('Det publika värdnamnet är agenthandelstandard.se.</p>',
                  'Huvudsajten är <a href="https://standardagentcommerceprotocol.org/">standardagentcommerceprotocol.org</a>. Den svenska utgåvan finns på agenthandelstandard.se/sv/. Alla versioner listas på <a href="/sv/versioner/">Versioner</a>.</p>')
    s = s.replace('<h1>AgentHandel Standard</h1>', '<h1>Agenthandelstandard</h1>')
    s = s.replace('>AgentHandel</a>', '>Agenthandelstandard</a>')
    s = s.replace('<meta property="og:site_name" content="AgentHandel Standard">',
                  '<meta property="og:site_name" content="Agenthandelstandard">')
    s = s.replace('AgentHandel (SACP)', 'Agenthandelstandard (SACP)')
    s = s.replace('(AgentHandel Standard på svenska)', '(Agenthandelstandard på svenska)')
    s = s.replace('"headline":"AgentHandel Standard"', '"headline":"Agenthandelstandard"')
    s = s.replace('"name":"AgentHandel Standard"', '"name":"Agenthandelstandard"')
    s = sync_org_same_as(s)
    s = sync_home_date_modified(s)
    s = sync_home_og_image(s)
    wr(p, s)


# ----------------------------------------------------------------------------- FAQ
FAQ = [
 ('what-is-sacp', 'What is the Standard Agent Commerce Protocol (SACP)?',
  'Standard Agent Commerce Protocol (SACP) is an independent open draft specification (%s, Apache 2.0) published by LineSpotting AB. An AI agent calls a shop\'s API to search a catalog, get a shipping quote, negotiate, collect items and start a purchase. The purchase is a checkout handoff for Swish, IBAN, card or crypto. The Swedish edition is called Agenthandelstandard. An alternate English name is Agentic Trade Standard. %s' % (VERSION, DISAMBIGUATING)),
 ('acp-difference', 'How is SACP different from the Agentic Commerce Protocol (ACP) by Stripe and OpenAI?',
  'They are separate protocols from different publishers, and SACP is not affiliated with Stripe or OpenAI. The <a href="https://github.com/agentic-commerce-protocol/agentic-commerce-protocol">Agentic Commerce Protocol (ACP)</a> is described by its maintainers as an open standard, maintained by OpenAI and Stripe, under the Apache 2.0 license; it powers Instant Checkout in ChatGPT and is built so that an agent passes a secure payment token to the business. In SACP the purchase is a checkout handoff: the API returns a checkout URL, carries no card number, creates no order, and a person confirms the payment unless a shop offers autonomous checkout under a signed mandate. See the <a href="/sacp-vs-acp/">SACP vs ACP comparison</a> and <a href="/related-standards/protocols/">related standards</a>.'),
 ('iso', 'Is there an ISO standard for agentic commerce?',
  'No approved ISO standard currently covers agentic commerce protocols. Standard Agent Commerce Protocol (SACP) is an open Apache 2.0 draft (%s) proposed as a New Work Item Proposal (NWIP) to ISO/TC 321 via SIS, the Swedish Institute for Standards. It is not an approved ISO standard. Read the <a href="/nwip/">ISO/TC 321 NWIP proposal</a>.' % VERSION),
 ('swish-iban', 'How can a European online shop accept orders from AI agents with Swish or IBAN?',
  'A shop that implements Standard Agent Commerce Protocol (SACP) %s can advertise Swish and IBAN as checkout handoff names. The agent prepares a checkout, the shop returns a handoff URL, and a person completes Swish or an IBAN bank transfer with the merchant. The API does not carry a card number. See <a href="/swish-iban-agent-checkout/">Swish and IBAN agent checkout</a>.' % VERSION),
 ('license', 'What is the license?',
  'The specification, schemas and examples are licensed under the <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache License 2.0</a>. The ten shop plugins are closed software and are not part of the open draft.'),
 ('capability-is-not-authority', 'Can an agent that can call checkout commit the buyer?',
  'No. Calling the API is capability. Authority is the signed mandate already specified at <a href="/authority/">authority</a>: principal, scope, limits and approval thresholds. The <a href="/authority/#merchant-checklist">merchant checklist</a> is the shop\'s check. There is no second mandate model. Spending limits stay in the mandate\'s limits fields.'),
 ('checkout-completed', 'Does a SACP handoff have a completed state?',
  'The successful end of a checkout is <code>confirmed</code>, which means an order exists. There is no <code>completed</code> alias. <code>abandoned</code> means the person left a human handoff without cancelling. <code>expired</code> and <code>cancelled</code> are different. A later refund or chargeback is a dispute, not a new checkout state. See the <a href="/api/#checkout">checkout resource</a>.'),
 ('feedback', 'How do I give feedback?',
  'Open an issue or a pull request at <a href="https://github.com/LinespottingOrg/AgentHandelStandard">LinespottingOrg/AgentHandelStandard</a>, or write to info@linespotting.com. Every released draft is listed on <a href="/versions/">Versions</a>.'),
 ('governance', 'Who governs SACP?',
  'LineSpotting AB currently stewards the open draft. An open governance framework is published at <a href="/governance/">Governance</a>. Independent TSC seats are not filled. SACP is not an ISO standard.'),
 ('implementations', 'Who has implemented SACP?',
  'First-party LineSpotting AB reference implementations and checked independent listings are at <a href="/implementations/">Implementations</a>. x402delivery recorded Interop Test #1 PASS on 2026-12-24. Other listed independent shops are not a conformance pass. International adoption is not yet established.'),
 ('conformance-levels', 'What are the SACP conformance levels?',
  'Level 1 is SACP Compatible. Level 2 is SACP Verified. Level 3 is SACP Trusted Commerce. The suite is documented in the repository. A self-run report is not independent certification. See <a href="/governance/#levels">Governance</a>.'),
 ('verification-seo', VISIBILITY_Q_EN, VISIBILITY_EN),
 ('paid-registration', 'How does paid SACP registration work?',
  'PayPal is first, then Stripe. The verification payment is 10 USD per domain per year plus VAT. The status link is shown on screen immediately after payment and sent by email. The status page then asks for the shop URL, the discovery URL and the test article <code>SACP-TEST-USD-1</code> at 1.00 USD (100 minor units). Test settlement (<code>settlement: "test"</code>, the <code>test_settlement</code> extension) is what <code>agent:sacp-verifier</code> uses on reference and sandbox shops, including shop.linespotting.com: the signed prepare, confirm, capture and <code>POST /sacp/v1/returns</code> flow moves no real money. A production shop without <code>test_settlement</code> uses a live refundable 1.00 USD capture, refunded at once through the same returns call. When the check succeeds, the shop and the agent key are registered and the certificate stays active. See the <a href="/verification/guide/">partner guide</a>. SACP is an open draft. It is not an ISO standard.'),
]

FAQ_SV = [
 ('verifiering-seo', VISIBILITY_Q_SV, VISIBILITY_SV),
 ('betald-registrering', 'Hur fungerar betald registrering?',
  'PayPal kommer först, sedan Stripe. Verifieringen kostar 10 USD per domän och år plus moms. Statuslänken visas på skärmen direkt efter betalningen och skickas med e-post. Statussidan frågar efter butiksadress, upptäcktsadress och testartikeln <code>SACP-TEST-USD-1</code> för 1.00 USD (100 minorenheter). Testavslut (<code>settlement: "test"</code>, tillägget <code>test_settlement</code>) är det <code>agent:sacp-verifier</code> använder på referens- och sandboxbutiker, inklusive shop.linespotting.com: det signerade flödet prepare, confirm, capture och <code>POST /sacp/v1/returns</code> flyttar inga riktiga pengar. En produktionsbutik utan <code>test_settlement</code> använder ett återbetalningsbart köp på 1.00 USD som återbetalas genast via samma returanrop. När kontrollen lyckas är butiken och agentnyckeln registrerade och certifikatet aktivt. Se <a href="/verification/guide/">partnerguiden</a>. SACP är ett öppet utkast. Det är inte en ISO-standard.'),
]


def build_faq():
    body = []
    for i, q, a in FAQ:
        body.append('    <h2 id="%s">%s</h2>\n    <p>%s</p>' % (i, esc(q), a))
    desc = ('Standard Agent Commerce Protocol (SACP) FAQ: what the independent open draft is, how it differs '
            'from the Agentic Commerce Protocol by OpenAI and Stripe, that it is not an ISO standard, Swish and IBAN handoffs, license and feedback.')
    out = page('en', '/faq/', 'Standard Agent Commerce Protocol (SACP): FAQ', desc, 'Questions',
               'Short answers about Standard Agent Commerce Protocol (SACP). An alternate English name is Agentic Trade Standard. An open draft. Not an ISO standard.',
               '\n'.join(body), h1='Standard Agent Commerce Protocol (SACP) FAQ', faq=FAQ, graph_name='Standard Agent Commerce Protocol (SACP) FAQ', site_name=LEAD_NAME,
               note='LineSpotting AB · %s. Open draft. Not an ISO standard.' % VERSION,
               alt={'en': EN_HOST + '/faq/', 'sv': SV_HOST + '/sv/faq/', 'x-default': EN_HOST + '/faq/'})
    wr(Z + '/faq/index.html', out)

    body = []
    for i, q, a in FAQ_SV:
        body.append('    <h2 id="%s">%s</h2>\n    <p>%s</p>' % (i, esc(q), a))
    body.append('    <p>Övriga frågor och svar finns på den engelska <a href="%s/faq/">FAQ-sidan</a>.</p>' % EN_HOST)
    desc_sv = ('Förbättrar verifiering SEO/AEO? Verifiering är utformad för att förbättra synligheten i AI-svar och sök. '
               'Det hjälper svarsmotoroptimering (AEO) och SEO. Det lovar ingen placering, ingen trafik och inget annat resultat. '
               'SACP är ett öppet utkast. Det är inte en ISO-standard.')
    out = page('sv', '/sv/faq/', 'Frågor — Agenthandelstandard (SACP)', desc_sv, 'Frågor',
               'Kort svar om verifiering och synlighet i AI-svar och sök. SACP är ett öppet utkast. Det är inte en ISO-standard.',
               '\n'.join(body), h1='Frågor', faq=FAQ_SV, graph_name='Agenthandelstandard FAQ',
               note='LineSpotting AB · Öppet utkast. Inte en ISO-standard.',
               alt={'en': EN_HOST + '/faq/', 'sv': SV_HOST + '/sv/faq/', 'x-default': EN_HOST + '/faq/'})
    wr(Z + '/sv/faq/index.html', out)


# ----------------------------------------------------------------------------- nav and footer links on every page
def build_nav():
    for f in all_html():
        s = rd(f)
        o = s
        sv = is_sv(f)
        if sv:
            if not re.search(r'Ändringslogg</a>\n[ ]*<a href="/sv/versioner/">', s):
                s = re.sub(r'(\n[ ]*)(<a href="/sv/changelog/"[^>]*>Ändringslogg</a>)', r'\1\2\1<a href="/sv/versioner/">Versioner</a>', s, count=1)
            if not re.search(r'<a href="/sv/versioner/">Versioner</a>\n[ ]*<a href="/sv/tos/">', s):
                s = re.sub(r'(\n[ ]*)(<a href="/sv/tos/">Villkor</a>)', r'\1<a href="/sv/versioner/">Versioner</a>\1\2', s, count=1)
            if 'href="/sv/faq/"' not in s:
                s2, n = re.subn(r'(<a href="/sv/versioner/"[^>]*>Versioner</a>)(\s*</nav>)',
                                r'\1\n    <a href="/sv/faq/">Frågor</a>\2', s, count=1)
                if n:
                    s = s2
            # English switch goes straight to the main site
            s = re.sub(r'<a href="(/[^"]*)" lang="en" hreflang="en"', lambda m: '<a href="%s%s" lang="en" hreflang="en"' % (EN_HOST, m.group(1)), s)
        else:
            if not re.search(r'Changelog</a>\n[ ]*<a href="/versions/"[^>]*>Versions</a>', s):
                s = re.sub(r'(\n[ ]*)(<a href="/changelog/"[^>]*>Changelog</a>)', r'\1\2\1<a href="/versions/">Versions</a>\1<a href="/faq/">FAQ</a>', s, count=1)
            if not re.search(r'<a href="/versions/">Versions</a>\n[ ]*<a href="/tos/">', s):
                s = re.sub(r'(\n[ ]*)(<a href="/tos/">Terms</a>)', r'\1<a href="/versions/">Versions</a>\1\2', s, count=1)
            s = re.sub(r'<a href="(/sv/[^"]*)" lang="sv" hreflang="sv"', lambda m: '<a href="%s%s" lang="sv" hreflang="sv"' % (SV_HOST, m.group(1)), s)
            if not is_frozen_snapshot(f):
                s = s.replace('<a href="/nwip/">NWIP</a>', '<a href="/nwip/">ISO proposal</a>')
                s = s.replace('<a href="/nwip/" aria-current="page">NWIP</a>', '<a href="/nwip/" aria-current="page">ISO proposal</a>')
                if 'href="/sacp-vs-acp/"' not in s and 'aria-label="Documents"' in s:
                    extra = '\n    <a href="/sacp-vs-acp/">SACP vs ACP</a>\n    <a href="/swish-iban-agent-checkout/">Swish and IBAN</a>'
                    s2, n = re.subn(r'(<a href="/faq/"[^>]*>FAQ</a>)', r'\1' + extra, s, count=1)
                    if n:
                        s = s2
                    else:
                        s = s.replace('  </nav>', extra + '\n  </nav>', 1)
                if 'aria-label="Documents"' in s and 'href="/security/"' not in s:
                    extra = '\n    <a href="/security/">Security</a>\n    <a href="/conformance/">Conformance</a>'
                    s2, n = re.subn(r'(<a href="/implementations/"[^>]*>Implementations</a>)', r'\1' + extra, s, count=1)
                    if n:
                        s = s2
                    elif 'href="/test-shops/"' in s:
                        s2, n = re.subn(r'(<a href="/test-shops/"[^>]*>Test shops</a>)', r'\1' + extra, s, count=1)
                        if n:
                            s = s2
                nav_m = re.search(r'<nav aria-label="Documents">.*?</nav>', s, re.S)
                if nav_m and 'href="/reviews/"' not in nav_m.group(0):
                    current = ' aria-current="page"' if f.endswith('/reviews/index.html') else ''
                    link = '<a href="/reviews/"%s>Reviews</a>' % current
                    nav = nav_m.group(0)
                    for swish in (
                        '<a href="/swish-iban-agent-checkout/" aria-current="page">Swish and IBAN</a>',
                        '<a href="/swish-iban-agent-checkout/">Swish and IBAN</a>',
                    ):
                        if swish in nav:
                            nav = nav.replace(swish, swish + '\n    ' + link, 1)
                            break
                    if nav != nav_m.group(0):
                        s = s[:nav_m.start()] + nav + s[nav_m.end():]
        # Frozen snapshots stay as published. Refreshing the dialog here rewrites them.
        if not is_frozen_snapshot(f):
            s = ensure_verify_ui(s, 'sv' if sv else 'en')
            s = ensure_visible_badge(s, 'sv' if sv else 'en')
            s = use_verification_mark(s)
            s = sync_org_same_as(s)
        if s != o:
            wr(f, s)


def build_versions():
    import build_versions as bv
    bv.build_pages()


def build_standardization():
    import build_standardization_pages as bsp
    bsp.build_governance()
    bsp.build_implementations()
    bsp.build_security()
    bsp.build_conformance()
    bsp.build_current_draft()
    _ensure_en_only_hreflang('/test-shops/')


def _ensure_en_only_hreflang(path):
    """English-only pages emit en and x-default. Do not add sv without a Swedish equivalent."""
    dest = Z + path + 'index.html'
    if not os.path.isfile(dest):
        return
    s = rd(dest)
    if 'rel="alternate" hreflang="en"' in s:
        return
    canon = EN_HOST + path
    tags = ('<link rel="alternate" hreflang="en" href="%s">\n'
            '<link rel="alternate" hreflang="x-default" href="%s">\n') % (canon, canon)
    s = s.replace('<link rel="canonical" href="%s">\n' % canon,
                  '<link rel="canonical" href="%s">\n%s' % (canon, tags), 1)
    wr(dest, s)


# ----------------------------------------------------------------------------- sitemap and llms.txt
def build_index():
    import json as _j
    versions = [v['version'] for v in _j.load(open(ROOT + '/tools/versions.json'))['versions']]
    sm = rd(Z + '/sitemap.xml')
    def entry(loc, en, sv):
        return ('  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n' % (loc, TODAY) +
                ('    <xhtml:link rel="alternate" hreflang="en" href="%s"/>\n    <xhtml:link rel="alternate" hreflang="sv" href="%s"/>\n'
                 '    <xhtml:link rel="alternate" hreflang="x-default" href="%s"/>\n' % (en, sv, en) if en else '') + '  </url>\n')
    add = []
    pairs = [(EN_HOST + '/versions/', EN_HOST + '/versions/', SV_HOST + '/sv/versioner/'),
             (SV_HOST + '/sv/versioner/', EN_HOST + '/versions/', SV_HOST + '/sv/versioner/'),
             (EN_HOST + '/faq/', None, None),
             (EN_HOST + '/sacp-vs-acp/', None, None),
             (EN_HOST + '/swish-iban-agent-checkout/', None, None),
             (EN_HOST + '/governance/', None, None),
             (EN_HOST + '/implementations/', None, None),
             (EN_HOST + '/security/', None, None),
             (EN_HOST + '/conformance/', None, None),
             (EN_HOST + '/versions/1.5.0-draft/', None, None),
             (EN_HOST + '/ai-agent-catalog-search/', None, None),
             (EN_HOST + '/signed-agent-request/', None, None),
             (EN_HOST + '/woocommerce-ai-agent-checkout/', None, None),
             (EN_HOST + '/reviews/', None, None),
             (SV_HOST + '/sv/faq/', EN_HOST + '/faq/', SV_HOST + '/sv/faq/'),
             (EN_HOST + '/verification/guide/', EN_HOST + '/verification/guide/', SV_HOST + '/verification/guide/'),
             (SV_HOST + '/verification/guide/', EN_HOST + '/verification/guide/', SV_HOST + '/verification/guide/')]
    pairs += [(EN_HOST + '/versions/%s/' % v, None, None) for v in versions]
    for loc, en, sv in pairs:
        if '<loc>%s</loc>' % loc not in sm:
            add.append(entry(loc, en, sv))
    if add:
        sm = sm.replace('</urlset>', ''.join(add) + '</urlset>')
        wr(Z + '/sitemap.xml', sm)
    ll = rd(Z + '/llms.txt')
    items = [
        ('- [Versions](%s/versions/): Every released draft with status, date, changelog, git tag and SHA-256 checksums. Frozen, permanent copies of the specification files. Machine-readable: %s/versions/versions.json.' % (EN_HOST, EN_HOST)),
        ('- [Versioner (Svenska)](%s/sv/versioner/): Alla utgivna utkast med status, datum, ändringslogg, git-tagg och SHA-256-kontrollsummor.' % SV_HOST),
        ('- [FAQ](%s/faq/): What Standard Agent Commerce Protocol (SACP) is, how it differs from the Agentic Commerce Protocol by OpenAI and Stripe, that it is not an ISO standard, license and feedback.' % EN_HOST),
        ('- [SACP vs ACP](%s/sacp-vs-acp/): Standard Agent Commerce Protocol (SACP) compared with ACP, UCP, AP2, x402, and MPP. SACP is an independent open draft, not those protocols.' % EN_HOST),
        ('- [Swish and IBAN agent checkout](%s/swish-iban-agent-checkout/): How a European or Swedish shop can accept AI agent orders with Swish and IBAN handoffs in SACP %s.' % (EN_HOST, VERSION)),
        ('- [ISO/TC 321 NWIP proposal](%s/nwip/): Is there an ISO standard for agentic commerce? SACP is an open draft proposed as a New Work Item to ISO/TC 321 via SIS. It is not an approved ISO standard.' % EN_HOST),
        ('- [Governance](%s/governance/): Open governance framework. ISO proposal: Proposed via SIS, not an approved ISO standard. Independent governance: framework published, recruiting TSC members. International adoption: not yet established.' % EN_HOST),
        ('- [Implementations](%s/implementations/): First-party LineSpotting AB reference implementations and checked independent listings. x402delivery recorded Interop Test #1 PASS on 2026-12-24. Other listed independent shops are not a conformance pass. Open call for submissions.' % EN_HOST),
        ('- [Security](%s/security/): SACP security and consumer protection. Open draft 1.5.0-draft. Merchant of record. RFC 9421 signed handoff. Responsible disclosure: info@linespotting.com.' % EN_HOST),
        ('- [Conformance](%s/conformance/): Conformance CLI, test vectors, and Interop Test #1 template. A self-run report is not a certificate.' % EN_HOST),
        ('- [AI agent catalog search](%s/ai-agent-catalog-search/): How an agent reads discovery and searches a shop catalog in SACP %s before any checkout.' % (EN_HOST, VERSION)),
        ('- [Signed agent request](%s/signed-agent-request/): What a shop checks on a signed checkout call. An unsigned return is refused. Open draft %s, Apache 2.0.' % (EN_HOST, VERSION)),
        ('- [WooCommerce AI agent checkout](%s/woocommerce-ai-agent-checkout/): How a WooCommerce shop can expose the SACP REST profile and a checkout handoff.' % EN_HOST),
        ('- [Reviews](%s/reviews/): Notes from shops and implementers. A note is shown only after it is approved.' % EN_HOST),
        ('- [1.5.0-draft](%s/versions/1.5.0-draft/): Current open draft snapshot. Living specification, implementations registry, and source repository. Not an ISO standard.' % EN_HOST),
        ('- [Verification and SEO/AEO](%s/faq/#verification-seo): Verification is designed to improve visibility in AI answers and search. It helps answer-engine optimization (AEO) and SEO. It does not promise a ranking, traffic, or any other result. SACP is an open draft. It is not an ISO standard.' % EN_HOST),
        ('- [Frågor (Svenska)](%s/sv/faq/): Förbättrar verifiering SEO/AEO? Verifiering hjälper synlighet i AI-svar och sök. Den lovar ingen placering, ingen trafik och inget annat resultat. SACP är ett öppet utkast. Det är inte en ISO-standard.' % SV_HOST),
    ]
    ll = ll.replace('- [New Work Item Proposal for SIS](https://standardagentcommerceprotocol.org/nwip/)',
                    '- [ISO/TC 321 NWIP proposal](https://standardagentcommerceprotocol.org/nwip/): Is there an ISO standard for agentic commerce? SACP is an open draft proposed as a New Work Item to ISO/TC 321 via SIS. It is not an approved ISO standard.')
    ll = ll.replace(
        '- [Implementations](https://standardagentcommerceprotocol.org/implementations/): First-party LineSpotting AB reference implementations and checked independent listings. A listing is not a conformance pass. Open call for submissions.',
        '- [Implementations](https://standardagentcommerceprotocol.org/implementations/): First-party LineSpotting AB reference implementations and checked independent listings. x402delivery recorded Interop Test #1 PASS on 2026-12-24. Other listed independent shops are not a conformance pass. Open call for submissions.',
    )
    miss = [i for i in items if i not in ll]
    if miss:
        ll = ll.replace('## Docs\n\n', '## Docs\n\n' + '\n'.join(miss) + '\n', 1)
    wr(Z + '/llms.txt', ll)
    # robots: nothing to change


def build_explainers():
    import explainers
    explainers.build()


def build_search():
    import search_pages
    search_pages.build()


def _lead_title(title):
    t = title.replace(' — ', ': ').replace('—', ': ').strip()
    if t.startswith(LEAD_NAME):
        return t
    for suffix in (': Standard Agent Commerce Protocol (SACP)', ': Standard Agent Commerce Protocol',
                   ': SACP'):
        if t.endswith(suffix):
            t = t[:-len(suffix)].strip()
            break
    if t in (LEAD_NAME, 'Standard Agent Commerce Protocol'):
        return LEAD_NAME
    return LEAD_NAME + ': ' + t


def _lead_h1(h1, path):
    if path == '/':
        return LEAD_NAME
    if path == '/nwip/':
        return 'Is There an ISO Standard for Agentic Commerce? (ISO/TC 321 NWIP Proposal)'
    if LEAD_NAME in h1 or h1.startswith('Is There an ISO Standard'):
        return h1
    return LEAD_NAME + ': ' + h1


def build_identity():
    """Living English pages lead with Standard Agent Commerce Protocol (SACP). Frozen copies stay."""
    for f in all_html():
        if is_sv(f) or is_frozen_snapshot(f) or f.endswith('/privacypolicy/index.html'):
            continue
        rel = os.path.relpath(f, Z).replace(os.sep, '/')
        path = '/' + (rel[:-len('index.html')] if rel.endswith('index.html') else rel)
        s = rd(f)
        o = s
        title_m = re.search(r'<title>(.*?)</title>', s, re.S)
        if path == '/nwip/':
            new_title = 'Is There an ISO Standard for Agentic Commerce? (ISO/TC 321 NWIP Proposal)'
        elif path == '/':
            new_title = LEAD_NAME
        elif title_m:
            new_title = _lead_title(html_unescape(title_m.group(1)))
        else:
            new_title = None
        if new_title:
            s = re.sub(r'<title>.*?</title>', '<title>%s</title>' % esc(new_title), s, count=1)
            s = re.sub(r'(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*(")',
                       lambda m: m.group(1) + esc(new_title) + m.group(2), s)
        s = s.replace('<meta property="og:site_name" content="Standard Agent Commerce Protocol">',
                      '<meta property="og:site_name" content="%s">' % LEAD_NAME)
        def desc_fix(m):
            content = html_unescape(m.group(2)).replace(' — ', ': ').replace('—', '-')
            if path != '/nwip/' and not content.startswith(LEAD_NAME):
                content = LEAD_NAME + '. ' + content
            return m.group(1) + esc(content) + m.group(3)
        s = re.sub(r'(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")([^"]*)(")',
                   desc_fix, s)
        if new_title:
            s = re.sub(r'("headline":")[^"]*(")',
                       lambda m: m.group(1) + new_title.replace('\\', '\\\\').replace('"', '\\"') + m.group(2), s)
        h1_m = re.search(r'<h1>(.*?)</h1>', s, re.S)
        if h1_m:
            new_h1 = _lead_h1(html_unescape(re.sub(r'<[^>]+>', '', h1_m.group(1))), path)
            s = s.replace(h1_m.group(0), '<h1>%s</h1>' % esc(new_h1), 1)
        s = sync_org_same_as(s)
        s = sync_protocol_jsonld(s)
        s = s.replace(' — ', ': ').replace('—', '-')
        if path == '/':
            s = sync_home_date_modified(s)
            s = sync_home_og_image(s)
        if s != o:
            wr(f, s)


def html_unescape(s):
    import html as _html
    return _html.unescape(s)


STAGES = ["home", "nav", "faq", "versions", "explainers", "search", "standardization", "nav", "identity", "index"]

def main():
    stages = sys.argv[1:] or STAGES
    sync_version.main_quiet = True
    for st in stages:
        fn = globals().get('build_' + st)
        if fn is None:
            raise SystemExit('unknown stage ' + st)
        print('stage', st)
        fn()
    sys.argv = [sys.argv[0]]
    sync_version.main()


if __name__ == '__main__':
    main()
