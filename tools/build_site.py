# -*- coding: utf-8 -*-
"""Idempotent site build step that runs after the page generators.

    python tools/build_site.py [stage ...]      stages: home faq nav versions index (default: all)

It never needs the network. CI runs it and fails if it changes any committed file.
"""
import re, sys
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
    s = s.replace('<h1>Agentic Trade Standard</h1>', '<h1>Standard Agent Commerce Protocol</h1>')
    s = s.replace('<h1>AgentHandel Standard</h1>', '<h1>Standard Agent Commerce Protocol</h1>')
    s = s.replace('"name":"Agentic Trade Standard"', '"name":"Standard Agent Commerce Protocol"')
    s = s.replace('"name":"AgentHandel Standard"', '"name":"Standard Agent Commerce Protocol"')
    s = s.replace('"headline":"Agentic Trade Standard"', '"headline":"Standard Agent Commerce Protocol"')
    s = s.replace('"headline":"AgentHandel Standard"', '"headline":"Standard Agent Commerce Protocol"')
    s = s.replace('"alternateName":["Standard Agent Commerce Protocol","SACP","AgentHandel Standard"]',
                  '"alternateName":["SACP","Agentic Trade Standard","Agenthandelstandard"]')
    s = s.replace('<meta property="og:site_name" content="Agentic Trade Standard">',
                  '<meta property="og:site_name" content="Standard Agent Commerce Protocol">')
    s = s.replace('<meta property="og:site_name" content="AgentHandel Standard">',
                  '<meta property="og:site_name" content="Standard Agent Commerce Protocol">')
    s = s.replace('The Swedish edition is called AgentHandel Standard.',
                  'The Swedish edition is called Agenthandelstandard.')
    s = s.replace('>AgentHandel</a>', '>SACP</a>')
    s = s.replace('content="Agentic Trade Standard, Standard Agent Commerce Protocol. An open draft so an AI agent can buy on its own. No prices."',
                  'content="Standard Agent Commerce Protocol (SACP). An open draft so an AI agent can buy on its own. No prices."')
    s = s.replace('The public host is https://standardagentcommerceprotocol.org.</p>',
                  'The main site is https://standardagentcommerceprotocol.org. The Swedish edition is at <a href="https://agenthandelstandard.se/sv/">agenthandelstandard.se/sv/</a>. Questions and answers are on the <a href="/faq/">FAQ</a>. Every version is listed on <a href="/versions/">Versions</a>.</p>')
    s = sync_org_same_as(s)
    s = sync_home_date_modified(s)
    s = sync_home_og_image(s)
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
  'SACP, also called the Agentic Trade Standard, is an open draft specification published by LineSpotting AB. An AI agent calls a shop\'s API to search a catalog, get a shipping quote, negotiate, collect items and start a purchase. The purchase is a checkout handoff for Swish, IBAN, card or crypto. The current draft is %s. The Swedish edition is called Agenthandelstandard.' % VERSION),
 ('acp-difference', 'How is SACP different from the Agentic Commerce Protocol (ACP) by Stripe and OpenAI?',
  'They are separate protocols from different publishers, and SACP is not affiliated with Stripe or OpenAI. The <a href="https://github.com/agentic-commerce-protocol/agentic-commerce-protocol">Agentic Commerce Protocol (ACP)</a> is described by its maintainers as an open standard, maintained by OpenAI and Stripe, under the Apache 2.0 license; it powers Instant Checkout in ChatGPT and is built so that an agent passes a secure payment token to the business. In SACP the purchase is a checkout handoff: the API returns a checkout URL, carries no card number, creates no order, and a person confirms the payment unless a shop offers autonomous checkout under a signed mandate. See <a href="/related-standards/protocols/">related standards</a>.'),
 ('iso', 'Is SACP an ISO standard?',
  'No. SACP is an open draft by LineSpotting AB. It has not been adopted by ISO. It is proposed as a New Work Item to ISO/TC 321 through the Swedish Institute for Standards (SIS); the proposal text is a draft in the <a href="/nwip/">NWIP page</a> and the repository.'),
 ('license', 'What is the license?',
  'The specification, schemas and examples are licensed under the <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache License 2.0</a>. The ten shop plugins are closed software and are not part of the open draft.'),
 ('capability-is-not-authority', 'Can an agent that can call checkout commit the buyer?',
  'No. Calling the API is capability. Authority is the signed mandate already specified at <a href="/authority/">authority</a>: principal, scope, limits and approval thresholds. The <a href="/authority/#merchant-checklist">merchant checklist</a> is the shop\'s check. There is no second mandate model. Spending limits stay in the mandate\'s limits fields.'),
 ('checkout-completed', 'Does a SACP handoff have a completed state?',
  'The successful end of a checkout is <code>confirmed</code>, which means an order exists. There is no <code>completed</code> alias. <code>abandoned</code> means the person left a human handoff without cancelling. <code>expired</code> and <code>cancelled</code> are different. A later refund or chargeback is a dispute, not a new checkout state. See the <a href="/api/#checkout">checkout resource</a>.'),
 ('feedback', 'How do I give feedback?',
  'Open an issue or a pull request at <a href="https://github.com/LinespottingOrg/AgentHandelStandard">LinespottingOrg/AgentHandelStandard</a>, or write to info@linespotting.com. Every released draft is listed on <a href="/versions/">Versions</a>.'),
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
    desc = ('Answers about the Standard Agent Commerce Protocol (SACP), also called Agentic Trade Standard: what it is, how it differs '
            'from the Agentic Commerce Protocol by Stripe and OpenAI, that it is not an ISO standard, its license and how to give feedback.')
    out = page('en', '/faq/', 'FAQ — Standard Agent Commerce Protocol (SACP)', desc, 'Questions',
               'Short answers about the Standard Agent Commerce Protocol (SACP), also called the Agentic Trade Standard. An open draft. Not an ISO standard.',
               '\n'.join(body), h1='FAQ', faq=FAQ, graph_name='SACP FAQ', site_name='Standard Agent Commerce Protocol',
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
        ('- [FAQ](%s/faq/): What SACP (Agentic Trade Standard) is, how it differs from the Agentic Commerce Protocol by Stripe and OpenAI, that it is not an ISO standard, license and feedback.' % EN_HOST),
        ('- [Verification and SEO/AEO](%s/faq/#verification-seo): Verification is designed to improve visibility in AI answers and search. It helps answer-engine optimization (AEO) and SEO. It does not promise a ranking, traffic, or any other result. SACP is an open draft. It is not an ISO standard.' % EN_HOST),
        ('- [Frågor (Svenska)](%s/sv/faq/): Förbättrar verifiering SEO/AEO? Verifiering hjälper synlighet i AI-svar och sök. Den lovar ingen placering, ingen trafik och inget annat resultat. SACP är ett öppet utkast. Det är inte en ISO-standard.' % SV_HOST),
    ]
    miss = [i for i in items if i not in ll]
    if miss:
        ll = ll.replace('## Docs\n\n', '## Docs\n\n' + '\n'.join(miss) + '\n', 1)
        wr(Z + '/llms.txt', ll)
    # robots: nothing to change


STAGES = ["home", "nav", "faq", "versions", "nav", "index"]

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
