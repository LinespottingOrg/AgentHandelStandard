# -*- coding: utf-8 -*-
"""Shared helpers for the site tools. Standard library only."""
import glob, html, json, os, re, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Z = os.path.join(ROOT, 'zite_deployment')
EN_HOST = 'https://standardagentcommerceprotocol.org'
SV_HOST = 'https://agenthandelstandard.se'
GH = 'https://github.com/LinespottingOrg/AgentHandelStandard'
VERSION = open(os.path.join(ROOT, 'VERSION'), encoding='utf-8').read().strip()
SEMVER = VERSION.split('-')[0]          # 1.3.0
TODAY = '2026-12-15'
HOME_DATE_MODIFIED = '2026-12-23'
# Query string so social crawlers fetch the live 1.5 white OG image instead of a cached copy.
HOME_OG_IMAGE = EN_HOST + '/og.png?v=1.5.0-white'
AUTHOR_EN = 'Author: David Radszuweit, LineSpotting AB / 2026-12-15'
AUTHOR_SV = 'Författare: David Radszuweit, LineSpotting AB / 2026-12-15'

# Official profiles for Organization JSON-LD sameAs. Frozen version pages keep the list they were published with.
ORG_SAME_AS = [
    "https://standardagentcommerceprotocol.org/",
    "https://github.com/LinespottingOrg",
    "https://github.com/LinespottingOrg/AgentHandelStandard",
    "https://www.linkedin.com/company/agenthandelstandard/",
    "https://www.youtube.com/@standardagentcommerceprotocol",
    "https://dev.to/linespotting",
    "https://www.reddit.com/user/LineSpotting",
    "https://substack.com/@linespotting",
]
PROTOCOL_SAME_AS = [
    "https://standardagentcommerceprotocol.org/",
    "https://github.com/LinespottingOrg/AgentHandelStandard",
    "https://www.linkedin.com/company/agenthandelstandard/",
]
LEAD_NAME = "Standard Agent Commerce Protocol (SACP)"
SITE_ALTERNATE_NAMES = ["SACP", "Agentic Trade Standard", "Agenthandelstandard"]
DISAMBIGUATING = (
    "Standard Agent Commerce Protocol (SACP) is an independent open draft (1.5.0-draft, Apache 2.0) "
    "prepared by LineSpotting AB, separate from OpenAI and Stripe's Agentic Commerce Protocol (ACP), "
    "Google and Shopify's Universal Commerce Protocol (UCP), Google's Agent Payments Protocol (AP2), "
    "and Solana/Telaro's unrelated SACP project."
)
_ORG_SAME_AS_JSON = json.dumps(ORG_SAME_AS, ensure_ascii=False, separators=(',', ':'))
_ORG_SAME_AS_RE = re.compile(r'"sameAs":\[[^\]]*\]')


def rd(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def price_config():
    """The phrases in pricing.mjs. Python does not keep a second copy of the numbers."""
    r = subprocess.run(
        ['node', '--input-type=module', '-e',
         'import * as p from "./pricing.mjs";'
         'process.stdout.write(JSON.stringify({en:p.PRICE_EN,sv:p.PRICE_SV,en_copy:p.PRICE_EN_COPY,'
         'sv_copy:p.PRICE_SV_COPY,label:p.PRICE_LABEL,'
         'cents:p.PRICE_CENTS,currency:p.PRICE_CURRENCY,period:p.PRICE_PERIOD,amount:p.PRICE_AMOUNT,'
         'value:p.PRICE_VALUE}))'],
        cwd=ROOT, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit('pricing.mjs: ' + (r.stderr or r.stdout).strip())
    return json.loads(r.stdout)


PRICE = price_config()
PRICE_EN = PRICE['en']
PRICE_SV = PRICE['sv']
PRICE_EN_COPY = PRICE['en_copy']
PRICE_SV_COPY = PRICE['sv_copy']
PRICE_LABEL = PRICE['label']

# The seal on the mark is this open draft. Alt text is the same on both hosts.
MARK_ALT = 'SACP Verification Mark – Agentic Shopping Verification, open draft 1.5'
MARK_PATH = '/assets/mark/sacp-verification-mark.png'


def wr(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(s)


def esc(s):
    return html.escape(s, quote=True)


def all_html():
    return sorted(glob.glob(Z + '/**/*.html', recursive=True))


def is_sv(path):
    rel = os.path.relpath(path, Z).replace(os.sep, '/')
    return rel.startswith('sv/')


# ---------------------------------------------------------------- page template
def _extract(src, pattern):
    m = re.search(pattern, src, re.S)
    if not m:
        raise SystemExit('template part not found: ' + pattern)
    return m.group(0)


def nav_block(lang):
    """The Documents nav of the home page, without aria-current."""
    src = rd(Z + ('/sv/index.html' if lang == 'sv' else '/index.html'))
    nav = _extract(src, r'  <nav aria-label="(?:Documents|Dokument)">.*?</nav>')
    return nav.replace(' aria-current="page"', '')


def footer_block(lang):
    src = rd(Z + ('/sv/index.html' if lang == 'sv' else '/index.html'))
    return _extract(src, r'<footer>.*?</footer>')


# The verification checkout lives on /verification/ for both hosts. There is no /sv/verification/ page.
VERIFY_HREF = '/verification/'

# Careful visibility copy. Say "helps" or "designed to improve". Do not promise a ranking,
# traffic, or any other result. The same sentences are repeated in worker.js; check_site.py
# fails if that copy drifts.
VISIBILITY_HEADING_EN = 'Better visibility in AI answers and search'
VISIBILITY_HEADING_SV = 'Bättre synlighet i AI-svar och sök'
VISIBILITY_Q_EN = 'Does verification improve SEO/AEO?'
VISIBILITY_Q_SV = 'Förbättrar verifiering SEO/AEO?'
VISIBILITY_EN = (
    'Verification is designed to improve visibility in AI answers and search. '
    'A shop that follows this open draft can publish machine-readable discovery, catalog and shipping data. '
    'Checkout calls in that draft are signed. '
    'AI assistants and search engines can read the published data directly and check, on this site, that a certificate belongs to the shop\'s domain. '
    'That helps answer-engine optimization (AEO) and SEO. '
    'It does not promise a ranking, traffic, or any other result. '
    'SACP is an open draft. It is not an ISO standard.'
)
VISIBILITY_SV = (
    'Verifiering är utformad för att förbättra synligheten i AI-svar och sök. '
    'En butik som följer det här öppna utkastet kan publicera maskinläsbar upptäcktsdata, katalogdata och fraktdata. '
    'Kassaanrop i det utkastet är signerade. '
    'AI-assistenter och sökmotorer kan läsa den publicerade datan direkt och kontrollera på den här webbplatsen att ett certifikat hör till butikens domän. '
    'Det hjälper svarsmotoroptimering (AEO) och SEO. '
    'Det lovar ingen placering, ingen trafik och inget annat resultat. '
    'SACP är ett öppet utkast. Det är inte en ISO-standard.'
)
MODAL_LINE_EN = 'Verification helps AI assistants and search engines check that a certificate belongs to your domain.'
MODAL_LINE_SV = 'Verifiering hjälper AI-assistenter och sökmotorer att kontrollera att ett certifikat hör till din domän.'


def verify_nav_link(lang):
    """Nav item beside Overview. The href is the no-JS fallback; the script opens the dialog."""
    label = 'Bli verifierad' if lang == 'sv' else 'Get Verified'
    return ('<a class="get-verified" href="%s" data-get-verified aria-haspopup="dialog" '
            'aria-controls="get-verified" aria-expanded="false">%s</a>' % (VERIFY_HREF, label))


def verify_modal(lang):
    """Accessible dialog. The image is the SACP Verification Mark for this open draft.

    The price sentence states plus VAT. The steps say what to type and which button to use.
    The visibility line and link stay.
    """
    seal = mark_img('200', 512, 'verify-seal')
    if lang == 'sv':
        title, close = 'Bli verifierad', 'Stäng'
        body = ('Verifieringsmärket kostar %s. '
                'SACP är ett öppet utkast. Det är inte en ISO-standard.' % PRICE_SV_COPY)
        lead = 'Fem steg. Du betalar på den här webbplatsen. Sedan kör webbplatsen det signerade testköpet och återbetalningen.'
        heading = 'Det här gör du'
        steps = (
            ('Betala.', 'Betala %s. PayPal kommer först, Stripe (kort) som andra. Tryck på Betala med PayPal. Det är den första knappen. Du godkänner betalningen på nästa sida. Ingenting dras förrän du godkänner den. Knappen under den betalar med Stripe (kort).' % PRICE_SV_COPY),
            ('Ange uppgifterna.', 'Ange butikens adress, SACP-upptäcktsadressen och testartikelns id SACP-TEST-USD-1. Agent-id, JWKS-adress och kid är valfria.'),
            ('Testköp.', 'Webbplatsen kör ett automatiskt signerat testköp på 1 USD: prepare, sedan confirm, sedan capture.'),
            ('Återbetalning.', 'Webbplatsen kör en automatisk återbetalning på 1 USD med POST /sacp/v1/returns.'),
            ('Registrerad.', 'Butiken och agentnyckeln är aktiva i registret, och certifikatet är utfärdat.'),
        )
        line, link = MODAL_LINE_SV, VISIBILITY_HEADING_SV
        href = VERIFY_HREF + '#synlighet'
        cta = 'Gå till formuläret'
    else:
        title, close = 'Get Verified', 'Close'
        body = ('The Verification Mark costs %s. '
                'SACP is an open draft. It is not an ISO standard.' % PRICE_EN_COPY)
        lead = 'Five steps. Pay on this site, then this site runs the signed test buy and the refund.'
        heading = 'What you do'
        steps = (
            ('Pay.', 'Pay %s. PayPal is first, Stripe (card) is second. Press Pay with PayPal. That is the first button. You approve the payment on the next page. Nothing is charged until you approve it. The button under it pays with Stripe (card).' % PRICE_EN_COPY),
            ('Enter the shop details.', 'Enter the shop URL, the SACP discovery URL, and the test article id SACP-TEST-USD-1. Agent id, JWKS (JSON Web Key Set) URL and kid are optional.'),
            ('Test buy.', 'This site runs an automated signed 1 USD test buy: prepare, then confirm, then capture.'),
            ('Refund.', 'This site runs an automated 1 USD refund with POST /sacp/v1/returns.'),
            ('Registered.', 'The shop and the agent key are active in the registry, and the certificate is issued.'),
        )
        line, link = MODAL_LINE_EN, VISIBILITY_HEADING_EN
        href = VERIFY_HREF + '#visibility'
        cta = 'Continue to the form'
    items = ''.join('<li><strong>%s</strong> %s</li>' % (esc(title), esc(detail)) for title, detail in steps)
    return '''<div id="get-verified" class="verify-modal" role="dialog" aria-modal="true" aria-labelledby="get-verified-title" hidden>
  <div class="verify-modal-panel">
    <button type="button" class="verify-close" data-close aria-label="%s">×</button>
    %s
    <h2 id="get-verified-title">%s</h2>
    <p>%s</p>
    <p class="verify-lead">%s</p>
    <h3>%s</h3>
    <ol class="verify-steps">%s</ol>
    <p>%s</p>
    <p><a href="%s">%s</a></p>
    <a class="verify-cta" href="%s">%s</a>
  </div>
</div>
<script src="/js/get-verified.js"></script>
''' % (esc(close), seal, esc(title), esc(body), esc(lead), esc(heading), items, esc(line), esc(href), esc(link), VERIFY_HREF, esc(cta))


_MODAL_RE = re.compile(
    r'<div id="get-verified" class="verify-modal"[\s\S]*?<script src="/js/get-verified.js"></script>\n?'
)


def ensure_verify_ui(s, lang):
    """Insert the nav item and dialog once, and refresh dialog copy. Pages without an Overview link are left alone."""
    if 'data-get-verified' not in s:
        if lang == 'sv':
            s2, n = re.subn(r'(<a href="/sv/"[^>]*>Översikt</a>)',
                            lambda m: m.group(1) + '\n    ' + verify_nav_link('sv'), s, count=1)
        else:
            s2, n = re.subn(r'(<a href="/"([^>]*)>Overview</a>)',
                            lambda m: m.group(1) + '\n    ' + verify_nav_link('en'), s, count=1)
        if n:
            s = s2
    modal = verify_modal(lang)
    if 'id="get-verified"' in s:
        s2, n = _MODAL_RE.subn(lambda m: modal, s, count=1)
        if n:
            s = s2
    elif 'data-get-verified' in s:
        s = s.replace('</body>', modal + '</body>', 1)
    return s


def mark_img(width, src_px, css=''):
    """PNG fallback plus a WebP source. width is the displayed size in CSS pixels."""
    png = '/assets/mark/sacp-verification-mark-%d.png' % int(src_px)
    webp = '/assets/mark/sacp-verification-mark-%d.webp' % int(src_px)
    cls = (' class="%s"' % css) if css else ''
    return ('<picture><source type="image/webp" srcset="%s">'
            '<img%s src="%s" width="%s" height="%s" alt="%s"></picture>'
            % (webp, cls, png, width, width, esc(MARK_ALT)))


_SEAL_IMG = re.compile(
    r'<img(?: class="([^"]*)")? src="/seal\.svg" width="(\d+)" height="\d+" alt="[^"]*">'
)
_MARK_SRC = {'64': 128, '96': 256, '160': 256, '240': 512}


def use_verification_mark(s):
    """Replace stand-in seals on a living page. Do not pass a frozen snapshot."""
    def repl(match):
        css, width = match.group(1) or '', match.group(2)
        return mark_img(width, _MARK_SRC.get(width, 256), css)
    s = _SEAL_IMG.sub(repl, s)
    old = '"image":"%s/og.png"' % EN_HOST
    new = '"image":"%s%s"' % (EN_HOST, MARK_PATH)
    return s.replace(old, new)


def use_current_mark(s):
    """Header and footer seals are the current 1.5 mark, whether the page still has an old image."""
    header = mark_img('64', 128)
    footer = mark_img('96', 256)
    s = re.sub(
        r'(<a class="verify-badge" href="/verification/">)(?:<picture>.*?</picture>|<img\b[^>]*>)',
        lambda m: m.group(1) + header,
        s, count=1, flags=re.S)
    s = re.sub(
        r'(<a class="verify-badge verify-badge-footer" href="/verification/">)(?:<picture>.*?</picture>|<img\b[^>]*>)',
        lambda m: m.group(1) + footer,
        s, count=1, flags=re.S)
    return s


def verify_badge(lang, footer=False):
    """Visible seal. Click goes to the verification page. It is not a dialog and not draggable."""
    del lang
    cls = 'verify-badge verify-badge-footer' if footer else 'verify-badge'
    size, src = ('96', 256) if footer else ('64', 128)
    return '<a class="%s" href="%s">%s</a>' % (cls, VERIFY_HREF, mark_img(size, src))


def is_frozen_snapshot(path):
    """Version snapshots stay as published. The living pages are the ones that show the seal."""
    rel = os.path.relpath(path, Z).replace(os.sep, '/')
    if rel.startswith('versions/%s/' % VERSION):
        return False
    return rel.startswith('versions/') and not rel.startswith('versions/index.html')


def sync_org_same_as(s):
    """Keep Organization JSON-LD sameAs on a living page aligned with ORG_SAME_AS."""
    if '"@type":"Organization"' not in s or '"sameAs":' not in s:
        return s
    return _ORG_SAME_AS_RE.sub('"sameAs":' + _ORG_SAME_AS_JSON, s, count=1)


def protocol_node():
    """JSON-LD CreativeWork for the protocol itself, so engines can separate SACP from ACP."""
    return {
        "@type": "CreativeWork",
        "@id": EN_HOST + "/#sacp",
        "name": LEAD_NAME,
        "alternateName": list(SITE_ALTERNATE_NAMES),
        "disambiguatingDescription": DISAMBIGUATING,
        "url": EN_HOST + "/",
        "sameAs": list(PROTOCOL_SAME_AS),
        "license": "https://www.apache.org/licenses/LICENSE-2.0",
        "version": VERSION,
        "inLanguage": "en",
        "publisher": {"@id": "https://linespotting.com/#organization"},
        "isPartOf": {"@id": EN_HOST + "/#website"},
    }


def enrich_jsonld(data):
    """Add sameAs, alternateName and disambiguatingDescription on living English JSON-LD."""
    if not isinstance(data, dict):
        return data
    graph = data.get("@graph")
    nodes = graph if isinstance(graph, list) else [data]
    has_protocol = False
    for node in nodes:
        if not isinstance(node, dict):
            continue
        types = node.get("@type")
        types = types if isinstance(types, list) else [types]
        if "Organization" in types:
            node["sameAs"] = list(ORG_SAME_AS)
            node["disambiguatingDescription"] = (
                "LineSpotting AB publishes the Standard Agent Commerce Protocol (SACP), "
                "an independent open draft. It is not OpenAI, Stripe, Google, Shopify, Solana, or Telaro."
            )
        if "WebSite" in types:
            node["name"] = LEAD_NAME
            node["alternateName"] = list(SITE_ALTERNATE_NAMES)
            node["disambiguatingDescription"] = DISAMBIGUATING
            node["sameAs"] = list(PROTOCOL_SAME_AS)
        if "TechArticle" in types or "CreativeWork" in types:
            node.setdefault("alternateName", list(SITE_ALTERNATE_NAMES))
            if node.get("@id") == EN_HOST + "/#sacp" or node.get("name") == LEAD_NAME and "CreativeWork" in types and "TechArticle" not in types:
                has_protocol = True
            if "TechArticle" in types:
                node["about"] = {"@id": EN_HOST + "/#sacp"}
                node["disambiguatingDescription"] = DISAMBIGUATING
        if node.get("@id") == EN_HOST + "/#sacp":
            has_protocol = True
    if isinstance(graph, list) and not has_protocol:
        graph.append(protocol_node())
    elif graph is None and data.get("@type") in ("TechArticle", "FAQPage"):
        data.setdefault("about", {"@id": EN_HOST + "/#sacp"})
        if data.get("@type") == "TechArticle":
            data["disambiguatingDescription"] = DISAMBIGUATING
            data["sameAs"] = list(PROTOCOL_SAME_AS)
            data["alternateName"] = list(SITE_ALTERNATE_NAMES)
    return data


_LD_RE = re.compile(r'(<script type="application/ld\+json">)(.*?)(</script>)', re.S)


def sync_protocol_jsonld(s):
    """Rewrite living-page JSON-LD so SACP is named and disambiguated."""
    def repl(match):
        try:
            data = json.loads(match.group(2))
        except Exception:
            return match.group(0)
        data = enrich_jsonld(data)
        return match.group(1) + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + match.group(3)
    return _LD_RE.sub(repl, s)


def sync_home_date_modified(s):
    """Homepage TechArticle dateModified. Other pages keep the dates they already publish."""
    return re.sub(
        r'("@type":"TechArticle".*?"dateModified":")[^"]*(")',
        lambda m: m.group(1) + HOME_DATE_MODIFIED + m.group(2),
        s, count=1, flags=re.S)


def sync_home_og_image(s):
    """Homepage Open Graph and Twitter image URLs. Other pages keep /og.png."""
    s = re.sub(r'(<meta property="og:image" content=")[^"]*(")',
               lambda m: m.group(1) + HOME_OG_IMAGE + m.group(2), s, count=1)
    s = re.sub(r'(<meta name="twitter:image" content=")[^"]*(")',
               lambda m: m.group(1) + HOME_OG_IMAGE + m.group(2), s, count=1)
    return s


def ensure_visible_badge(s, lang):
    """Put one seal in the header and one in the footer. Leave a page alone when the header shape differs."""
    header = re.search(r'<header class="top">.*?</header>', s, re.S)
    if header and 'class="verify-badge"' not in header.group(0):
        s2, n = re.subn(
            r'(<header class="top">\s*<a class="brand"[^>]*>.*?</a>)',
            lambda m: m.group(1) + '\n  ' + verify_badge(lang, False),
            s, count=1, flags=re.S)
        if n:
            s = s2
    footer = re.search(r'<footer>.*?</footer>', s, re.S)
    if footer and 'verify-badge-footer' not in footer.group(0):
        s2, n = re.subn(r'<footer>', '<footer>\n  ' + verify_badge(lang, True), s, count=1)
        if n:
            s = s2
    return use_current_mark(s)


def page(lang, path, title, desc, kicker, lede, body, *, h1=None, alt=None, faq=None, graph_name=None, note='', og_title=None,
         site_name=None):
    """Render a page in the same template as the generated pages. `alt` maps hreflang -> absolute URL."""
    host = SV_HOST if lang == 'sv' else EN_HOST
    canon = host + path
    nav = nav_block(lang).replace('<a href="%s">' % path, '<a href="%s" aria-current="page">' % path)
    nav_label = 'Dokument' if lang == 'sv' else 'Documents'
    skip = 'Hoppa till innehållet' if lang == 'sv' else 'Skip to content'
    home = '/sv/' if lang == 'sv' else '/'
    brand = 'Agenthandelstandard' if lang == 'sv' else 'SACP'
    if site_name is None:
        site_name = 'Agenthandelstandard' if lang == 'sv' else LEAD_NAME
    t = og_title or title
    og_alt = ('Agenthandelstandard. En online-API-handelsstandard så att en AI-agent kan köpa på egen hand. Utkast. Inga priser.'
              if lang == 'sv' else
              'Standard Agent Commerce Protocol (SACP). A LineSpotting AB draft. Catalog, shipping, and payment handoff. No prices.')
    alts = ''
    if alt:
        alts = '\n'.join('<link rel="alternate" hreflang="%s" href="%s">' % (k, v) for k, v in alt.items()) + '\n'
    org = {"@type": "Organization", "@id": "https://linespotting.com/#organization", "name": "LineSpotting AB",
           "url": "https://linespotting.com", "email": "info@linespotting.com", "logo": EN_HOST + "/apple-touch-icon.png",
           "sameAs": list(ORG_SAME_AS),
           "disambiguatingDescription": (
               "LineSpotting AB publishes the Standard Agent Commerce Protocol (SACP), "
               "an independent open draft. It is not OpenAI, Stripe, Google, Shopify, Solana, or Telaro.")}
    site = {"@type": "WebSite", "@id": EN_HOST + "/#website", "name": LEAD_NAME if lang == "en" else "Agenthandelstandard",
            "alternateName": list(SITE_ALTERNATE_NAMES), "url": EN_HOST + "/",
            "disambiguatingDescription": DISAMBIGUATING, "sameAs": list(PROTOCOL_SAME_AS),
            "inLanguage": ["en", "sv"], "publisher": {"@id": "https://linespotting.com/#organization"}}
    art = {"@type": "TechArticle", "@id": canon + "#article", "headline": title, "name": graph_name or title, "description": desc,
           "url": canon, "inLanguage": lang, "datePublished": TODAY, "dateModified": TODAY, "isAccessibleForFree": True,
           "license": "https://www.apache.org/licenses/LICENSE-2.0", "image": EN_HOST + MARK_PATH,
           "author": {"@id": "https://linespotting.com/#organization"}, "publisher": {"@id": "https://linespotting.com/#organization"},
           "isPartOf": {"@id": EN_HOST + "/#website"}, "about": {"@id": EN_HOST + "/#sacp"},
           "disambiguatingDescription": DISAMBIGUATING}
    lds = [{"@context": "https://schema.org", "@graph": [org, site, art, protocol_node()]}]
    if faq:
        lds.append({"@context": "https://schema.org", "@type": "FAQPage",
                    "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": re.sub(r'<[^>]+>', '', a)}}
                                   for _, q, a in faq]})
    ld = '\n'.join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False, separators=(',', ':')) + '</script>' for x in lds)
    cur_en = '/' if lang == 'en' else None
    if lang == 'sv':
        en_href = (alt or {}).get('en', EN_HOST + '/')
        langs = ('<a href="%s" lang="en" hreflang="en">English</a>\n      <a href="%s" lang="sv" hreflang="sv" aria-current="page">Svenska</a>'
                 % (en_href, path))
        locale, loc_alt, lang_label = 'sv_SE', 'en_GB', 'Språk'
    else:
        sv_href = (alt or {}).get('sv', SV_HOST + '/sv/')
        langs = ('<a href="%s" lang="en" hreflang="en" aria-current="page">English</a>\n      <a href="%s" lang="sv" hreflang="sv">Svenska</a>'
                 % (path, sv_href))
        locale, loc_alt, lang_label = 'en_GB', 'sv_SE', 'Language'
    note_html = '\n    <p class="note">%s</p>' % note if note else ''
    return '''<!DOCTYPE html>
<html lang="%(lang)s">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%(t_esc)s</title>
<meta name="description" content="%(d_esc)s">
<meta name="author" content="David Radszuweit, LineSpotting AB">
<link rel="canonical" href="%(canon)s">
%(alts)s<link rel="license" href="https://www.apache.org/licenses/LICENSE-2.0">
<meta property="og:title" content="%(t_esc)s">
<meta property="og:description" content="%(d_esc)s">
<meta property="og:image" content="%(en)s/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="%(og_alt)s">
<meta property="og:url" content="%(canon)s">
<meta property="og:type" content="article">
<meta property="og:site_name" content="%(site_name)s">
<meta property="og:locale" content="%(locale)s">
<meta property="og:locale:alternate" content="%(loc_alt)s">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="%(t_esc)s">
<meta name="twitter:description" content="%(d_esc)s">
<meta name="twitter:image" content="%(en)s/og.png">
<meta name="twitter:image:alt" content="%(og_alt)s">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#163A5F">
<link rel="stylesheet" href="/css/site.css">
%(ld)s
</head>
<body>
<a class="skip" href="#main">%(skip)s</a>
<header class="top">
  <a class="brand" href="%(home)s"><span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>%(brand)s</a>
  %(header_badge)s
  <div class="top-meta">
    <span class="draft">SACP · %(version)s</span>
    <span class="spec-author">%(author)s</span>
    <nav class="langs" aria-label="%(lang_label)s">
      %(langs)s
    </nav>
  </div>
</header>
<div class="sheet">
%(nav)s
  <main id="main">
    <p class="kicker">%(kicker)s</p>
    <h1>%(h1)s</h1>
    <p class="lede">%(lede)s</p>
%(body)s%(note_html)s
  </main>
</div>
%(footer)s
%(modal)s</body>
</html>
''' % dict(lang=lang, t_esc=esc(t), d_esc=esc(desc), canon=canon, alts=alts, en=EN_HOST, og_alt=og_alt, site_name=site_name, brand=brand,
           locale=locale, loc_alt=loc_alt, ld=ld, skip=skip, home=home, version=VERSION, lang_label=lang_label, langs=langs,
           author=AUTHOR_SV if lang == 'sv' else AUTHOR_EN,
           nav=nav, kicker=kicker, h1=html.escape(h1 or re.split(r' — |: ', title, maxsplit=1)[0]), lede=lede, body=body, note_html=note_html,
           header_badge=verify_badge(lang, False), footer=footer_block(lang), modal=verify_modal(lang))
