# -*- coding: utf-8 -*-
"""CI checks for the AgentHandelStandard repository.

Needs: python3, pyyaml, jsonschema (pip install pyyaml jsonschema). No network.
Checks: JSON files parse, every schema is valid, every example validates against its schema, the
OpenAPI document parses and carries the VERSION, no version drift, frozen version copies match git
and SHA256SUMS, HTML pages have the basics, every internal link and anchor resolves.
"""
import glob, json, os, re, subprocess, sys
from html.parser import HTMLParser
from sitelib import *

errors = []


def fail(msg):
    errors.append(msg)
    print('FAIL', msg)


def ok(msg):
    print('ok  ', msg)


# ---- JSON files parse
n = 0
for f in glob.glob(ROOT + '/**/*.json', recursive=True) + glob.glob(Z + '/.well-known/*'):
    if '/node_modules/' in f or '/.git/' in f:
        continue
    try:
        json.load(open(f, encoding='utf-8')); n += 1
    except Exception as e:
        fail('invalid JSON %s: %s' % (os.path.relpath(f, ROOT), e))
ok('%d JSON files parse' % n)

# ---- schemas and examples
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

reg = Registry()
for f in sorted(glob.glob(ROOT + '/schemas/*.schema.json')):
    d = json.load(open(f, encoding='utf-8'))
    try:
        Draft202012Validator.check_schema(d)
    except Exception as e:
        fail('schema invalid %s: %s' % (os.path.basename(f), e))
    reg = reg.with_resource(d['$id'], Resource.from_contents(d, DRAFT202012))
SID = EN_HOST + '/schemas/'
EXAMPLES = [  # (example file, schema file, $defs fragment)
    ('example-terms-snapshot', 'terms-snapshot.schema.json', None),
    ('example-terms-snapshot-fx', 'terms-snapshot.schema.json', None),
    ('example-dispute', 'payment-dispute.schema.json', 'Dispute'),
    ('example-mandate', 'mandate.schema.json', None),
    ('example-standing-mandate', 'mandate.schema.json', None), ('example-approval', 'approval.schema.json', None),
    ('example-agent-shopping', 'agent-lane.schema.json', None), ('example-agent-checkout', 'agent-lane.schema.json', None),
    ('example-phase-mismatch', 'problem.schema.json', None), ('example-terms-changed', 'problem.schema.json', None),
    ('example-checkout-prepared', 'rest.schema.json', 'Checkout'), ('example-checkout-handoff', 'rest.schema.json', 'Checkout'),
    ('example-checkout-split', 'rest.schema.json', 'Checkout'),
    ('example-checkout-confirmed', 'rest.schema.json', 'Checkout'), ('example-confirm-request', 'rest.schema.json', 'ConfirmRequest'),
    ('example-webhook-event', 'rest.schema.json', 'WebhookEvent'),
    ('example-webhook-dispute', 'rest.schema.json', 'WebhookEvent'),
    ('example-jwks', 'rest.schema.json', 'Jwks'),
    ('example-well-known-sacp', 'discovery.schema.json', None),
    ('example-fulfillment', 'rest.schema.json', 'Fulfillment'),
    ('example-odr-evidence', 'odr-evidence.schema.json', None),
    ('example-webhook-fulfillment', 'rest.schema.json', 'WebhookEvent'),
]
for name, sch, frag in EXAMPLES:
    p = '%s/examples/%s.json' % (ROOT, name)
    if not os.path.exists(p):
        fail('missing example ' + name); continue
    ref = SID + sch + ('#/$defs/' + frag if frag else '')
    errs = list(Draft202012Validator({'$ref': ref}, registry=reg).iter_errors(json.load(open(p, encoding='utf-8'))))
    if errs:
        fail('%s does not validate against %s: %s' % (name, sch, errs[0].message[:120]))
ok('%d examples validated against their schemas' % len(EXAMPLES))
for f in glob.glob(ROOT + '/examples/*.json'):
    twin = Z + '/files/' + os.path.basename(f)
    if os.path.exists(twin) and rd(twin) != rd(f):
        fail('site copy differs from examples/: ' + os.path.basename(f))

# ---- OpenAPI
import yaml
spec = yaml.safe_load(open(ROOT + '/openapi/sacp-v1.yaml', encoding='utf-8'))
if not str(spec.get('openapi', '')).startswith('3.1'):
    fail('openapi is not 3.1')
if spec['info']['version'] != VERSION:
    fail('openapi info.version %s != VERSION %s' % (spec['info']['version'], VERSION))
if yaml.safe_load(open(Z + '/openapi/sacp-v1.yaml', encoding='utf-8')) != spec:
    fail('site OpenAPI copy differs from openapi/sacp-v1.yaml')
ok('OpenAPI parses, version %s' % spec['info']['version'])

# ---- version drift, frozen copies
r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'sync_version.py'), '--check'], capture_output=True, text=True)
(ok if r.returncode == 0 else fail)('version drift check: ' + (r.stdout + r.stderr).strip().replace('\n', ' '))
if os.path.isdir(ROOT + '/.git'):
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'build_versions.py'), '--check'], capture_output=True, text=True)
    (ok if r.returncode == 0 else fail)('frozen copies: ' + (r.stdout + r.stderr).strip().replace('\n', ' | '))

# ---- HTML basics and links
class P(HTMLParser):
    def __init__(s):
        super().__init__(); s.links = []; s.ids = set(); s.h1 = 0; s.title = ''; s._t = False; s.meta = {}; s.canon = None; s.ld = []; s._ld = False
    def handle_starttag(s, t, a):
        a = dict(a)
        if 'id' in a: s.ids.add(a['id'])
        if t == 'a' and 'href' in a: s.links.append(a['href'])
        if t == 'link' and a.get('rel') in ('stylesheet', 'icon', 'manifest', 'apple-touch-icon') and a.get('href', '').startswith('/'): s.links.append(a['href'])
        if t == 'link' and a.get('rel') == 'canonical': s.canon = a.get('href')
        if t == 'h1': s.h1 += 1
        if t == 'title': s._t = True
        if t == 'meta' and 'name' in a: s.meta[a['name']] = a.get('content', '')
        if t == 'script' and a.get('type') == 'application/ld+json': s._ld = True; s.ld.append('')
    def handle_endtag(s, t):
        if t == 'title': s._t = False
        if t == 'script': s._ld = False
    def handle_data(s, d):
        if s._t: s.title += d
        if s._ld: s.ld[-1] += d

pages = {}
for f in all_html():
    rel = os.path.relpath(f, Z).replace(os.sep, '/')
    path = '/' + (rel[:-len('index.html')] if rel.endswith('index.html') else rel)
    p = P(); p.feed(rd(f)); pages[path] = p
# Routes the Worker serves (not static files)
DYNAMIC = re.compile(r'^/(\.well-known/|verify|api/|mark/|download/|plugins/(complete|order)|verification(?:/guide/?|/status(?:/[^/]*)?/?)?/?$|privacy|downloads/)')
SKIP = ('http://', 'https://', 'mailto:', 'tel:', '#')
bad = 0
for path, p in pages.items():
    if path in ('/404.html', '/privacypolicy/'):
        continue
    if not p.title.strip() or p.h1 != 1 or not p.meta.get('description') or not p.canon:
        fail('%s: needs a title, one h1, a description and a canonical (h1=%d)' % (path, p.h1)); bad += 1
    for blob in p.ld:
        try: json.loads(blob)
        except Exception: fail('%s: invalid JSON-LD' % path); bad += 1
    for h in p.links:
        if h.startswith(SKIP) and not h.startswith('#'):
            host = re.match(r'https://([^/]+)', h)
            if host and host.group(1) in ('standardagentcommerceprotocol.org', 'agenthandelstandard.se'):
                h = re.sub(r'^https://[^/]+', '', h) or '/'
            else:
                continue
        target, _, frag = h.partition('#')
        target = target.split('?')[0]
        if target == '':
            tp = path
        else:
            tp = target if target.startswith('/') else os.path.normpath(os.path.dirname(path) + '/' + target)
        if DYNAMIC.match(tp):
            continue
        if tp in pages or os.path.isfile(Z + tp) or (tp.endswith('/') and os.path.isfile(Z + tp + 'index.html')) or os.path.isdir(Z + tp.rstrip('/')) and tp.endswith('/') and tp + 'index.html' in pages:
            if frag and tp in pages and frag not in pages[tp].ids:
                fail('%s: anchor #%s missing on %s' % (path, frag, tp)); bad += 1
            continue
        fail('%s: broken internal link %s' % (path, h)); bad += 1
if not bad:
    ok('%d pages: basics, JSON-LD, internal links and anchors' % len(pages))

# ---- every sitemap URL must resolve to a published page or Worker route
SITEMAP_WORKER = {
    '/verification/',
    '/verification/guide/',
}
sm_bad = 0
sitemap = rd(Z + '/sitemap.xml')
if 'https://standardagentcommerceprotocol.org/versions/1.5.0-draft/' in sitemap:
    if not os.path.isfile(Z + '/versions/1.5.0-draft/index.html'):
        fail('sitemap.xml lists /versions/1.5.0-draft/, but that page is missing')
        sm_bad += 1
for loc in re.findall(r'<loc>(.*?)</loc>', sitemap):
    host = re.match(r'https://([^/]+)(/.*)?$', loc)
    if not host:
        fail('sitemap loc is not an https URL: %s' % loc); sm_bad += 1; continue
    path = host.group(2) or '/'
    if path in SITEMAP_WORKER:
        continue
    target = Z + (path + 'index.html' if path.endswith('/') else path)
    if path == '/':
        target = Z + '/index.html'
    if not os.path.isfile(target):
        fail('sitemap URL has no published file: %s' % loc); sm_bad += 1
if not sm_bad:
    ok('sitemap URLs resolve to published pages')

# ---- the draft must never claim to be an ISO standard
claim = re.compile(r'(?<![A-Za-z])(is|är|as|vara|becomes|become) (an? )?(adopted )?ISO[- ]standard', re.I)
for f in all_html() + [ROOT + '/README.md', Z + '/llms.txt', Z + '/llms-full.txt']:
    txt = re.sub(r'<[^>]+>', ' ', rd(f))
    for m in claim.finditer(txt):
        ctx = txt[max(0, m.start() - 40):m.end() + 5]
        if not re.search(r'\b(not|no|never|inte|ingen|isn\'t|whether|if)\b', ctx, re.I):
            fail('possible ISO claim in %s: %r' % (os.path.relpath(f, ROOT), ctx))

# ---- verification visibility copy stays careful, and the price sentence stays
copy_ok = True
for phrase, where in (
    (VISIBILITY_EN, Z + '/faq/index.html'),
    (VISIBILITY_Q_EN, Z + '/faq/index.html'),
    (VISIBILITY_SV, Z + '/sv/faq/index.html'),
    (VISIBILITY_Q_SV, Z + '/sv/faq/index.html'),
    (MODAL_LINE_EN, Z + '/index.html'),
    (VISIBILITY_HEADING_EN, Z + '/index.html'),
    ('The Verification Mark costs %s.' % PRICE_EN_COPY, Z + '/index.html'),
    (MODAL_LINE_SV, Z + '/sv/index.html'),
    (VISIBILITY_HEADING_SV, Z + '/sv/index.html'),
    ('Verifieringsmärket kostar %s.' % PRICE_SV_COPY, Z + '/sv/index.html'),
):
    if phrase not in rd(where):
        fail('missing visibility copy in %s' % os.path.relpath(where, ROOT))
        copy_ok = False
worker_txt = rd(ROOT + '/worker.js')
for phrase in (VISIBILITY_EN, VISIBILITY_SV, VISIBILITY_Q_EN, VISIBILITY_Q_SV,
               VISIBILITY_HEADING_EN, VISIBILITY_HEADING_SV, MODAL_LINE_EN,
               'from "./pricing.mjs"',
               'PRICE_CENTS',
               'Pay with PayPal',
               'Betala med PayPal',
               'Pay with Stripe (card)',
               'Betala med Stripe (kort)',
               'no_payment_required',
               'allow_promotion_codes',
               'payment_method_collection',
               'if_required'):
    if phrase not in worker_txt:
        fail('worker.js missing visibility or price copy')
        copy_ok = False
if 'guaranteed' in worker_txt.lower() or 'higher ranking' in worker_txt.lower():
    fail('worker.js promises a ranking')
    copy_ok = False
if copy_ok:
    ok('verification visibility copy')

# Living pages state the yearly price plus VAT. Frozen version copies stay as published.
vat_bad = 0
living_price_files = all_html() + [Z + '/llms.txt', Z + '/llms-full.txt', ROOT + '/README.md'] + glob.glob(ROOT + '/docs/**/*.md', recursive=True)
for f in living_price_files:
    if is_frozen_snapshot(f):
        continue
    text = rd(f)
    rel = os.path.relpath(f, ROOT)
    if 'no VAT' in text or 'ingen moms' in text or 'utan moms' in text:
        fail('stale no-VAT copy in %s' % rel)
        vat_bad += 1
    if PRICE_EN in text and PRICE_EN_COPY not in text and 'changelog' not in rel.replace('\\', '/'):
        fail('yearly English price is missing plus VAT in %s' % rel)
        vat_bad += 1
    if PRICE_SV in text and PRICE_SV_COPY not in text and 'changelog' not in rel.replace('\\', '/'):
        fail('yearly Swedish price is missing plus moms in %s' % rel)
        vat_bad += 1
if 'VAT_ENABLED' not in worker_txt or 'PAYPAL_MODE' not in worker_txt:
    fail('worker.js is missing VAT_ENABLED or PAYPAL_MODE')
    vat_bad += 1
if ', no VAT' in worker_txt or ', ingen moms' in worker_txt:
    fail('worker.js still has no-VAT copy')
    vat_bad += 1
if PRICE_EN_COPY not in worker_txt or PRICE_SV_COPY not in worker_txt:
    fail('worker.js is missing the plus VAT price copy')
    vat_bad += 1
if PRICE['cents'] != 1000 or PRICE['currency'] != 'USD' or PRICE['period'] != 'year':
    fail('pricing.mjs is not 10 USD per domain per year')
    vat_bad += 1
if PRICE_EN != '10 USD per domain per year' or PRICE_SV != '10 USD per domän och år' or PRICE_LABEL != '10 USD':
    fail('price phrases drifted from 10 USD per domain per year')
    vat_bad += 1
if PRICE_EN_COPY != '10 USD per domain per year plus VAT' or PRICE_SV_COPY != '10 USD per domän och år plus moms':
    fail('public price copy drifted from 10 USD per domain per year plus VAT')
    vat_bad += 1
if 'unit_amount"], "500"' in worker_txt or 'unit_amount"], "1000"' in worker_txt or '5 USD' in worker_txt:
    fail('worker.js still has a hardcoded checkout amount')
    vat_bad += 1
if '"PAYPAL_MODE": "live"' not in rd(ROOT + '/wrangler.jsonc'):
    fail('PAYPAL_MODE is not live')
    vat_bad += 1
paypal_at = worker_txt.find('Pay with PayPal')
stripe_at = worker_txt.find('Pay with Stripe (card)')
sv_paypal = worker_txt.find('Betala med PayPal')
sv_stripe = worker_txt.find('Betala med Stripe (kort)')
if paypal_at < 0 or stripe_at < 0 or paypal_at > stripe_at or sv_paypal < 0 or sv_stripe < 0 or sv_paypal > sv_stripe:
    fail('PayPal is not the primary checkout button')
    vat_bad += 1
for f in living_price_files:
    if is_frozen_snapshot(f):
        continue
    if '5 USD' in rd(f):
        fail('stale 5 USD price in %s' % os.path.relpath(f, ROOT))
        vat_bad += 1
plugins_html = rd(Z + '/plugins/index.html')
plugin_button = '>Pay ' + PRICE_EN_COPY + '<'
if plugins_html.count(plugin_button) != 10:
    fail('plugins page buttons are missing the shared yearly price')
    vat_bad += 1
if '5 USD' in plugins_html:
    fail('plugins page still says 5 USD')
    vat_bad += 1
if not vat_bad:
    ok('verification price is 10 USD per domain per year plus VAT, PayPal is live')

# ---- the seal version matches the spec major.minor
r = subprocess.run([sys.executable, ROOT + '/tools/check_mark.py'], capture_output=True, text=True)
if r.returncode != 0:
    fail('verification mark: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-500:])
else:
    ok('verification mark: ' + (r.stdout.strip().splitlines() or ['ok'])[-1])

# ---- worker syntax and host redirects
r = subprocess.run(['node', '--check', ROOT + '/worker.js'], capture_output=True, text=True)
(ok if r.returncode == 0 else fail)('worker.js syntax')
r = subprocess.run([sys.executable, ROOT + '/tools/test_visible_badge.py'], capture_output=True, text=True)
if r.returncode != 0:
    fail('visible badge: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-500:])
else:
    ok('visible badge: ' + [ln for ln in r.stdout.splitlines() if ln.startswith('ok')][-1])

r = subprocess.run(['node', ROOT + '/tools/test_subscription.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('subscription: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-800:])
else:
    ok('subscription: ' + [ln for ln in r.stdout.splitlines() if 'passed' in ln][-1])

r = subprocess.run(['node', ROOT + '/tools/test_registration.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('registration: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-800:])
else:
    ok('registration: ' + [ln for ln in r.stdout.splitlines() if 'passed' in ln][-1])

r = subprocess.run(['node', ROOT + '/tools/test_reviews.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('reviews: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-800:])
else:
    ok('reviews: ' + [ln for ln in r.stdout.splitlines() if 'passed' in ln][-1])

r = subprocess.run(['node', ROOT + '/tools/test_versions.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('versions: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-800:])
else:
    ok('versions: ' + [ln for ln in r.stdout.splitlines() if 'passed' in ln][-1])

# ---- /sv/ redirects must point at a page that exists. The worker test checks the 301s.
# Keep SV_ALIAS and WORKER_PAGES in sync with worker.js and tools/test_redirects.mjs.
SV_ALIAS = {
    '/sv/verification': '/verification/',
    '/sv/verification/': '/verification/',
    '/sv/about': '/sv/om/',
    '/sv/about/': '/sv/om/',
    '/sv/versions': '/sv/versioner/',
    '/sv/versions/': '/sv/versioner/',
}
WORKER_PAGES = {'/verification/', '/verify/'}


def published_pages():
    found = set()
    for f in all_html():
        rel = os.path.relpath(f, Z).replace(os.sep, '/')
        if rel in ('404.html', 'privacypolicy/index.html'):
            continue
        if rel.endswith('index.html'):
            found.add('/' + rel[:-len('index.html')])
        elif rel.endswith('.html'):
            found.add('/' + rel)
    return found


def expected_swedish_path(pathname, pages):
    if pathname == '/sv':
        return '/sv/'
    if pathname in SV_ALIAS:
        return SV_ALIAS[pathname]
    slashed = pathname if pathname.endswith('/') else pathname + '/'
    if slashed in pages and (slashed == '/sv/' or slashed.startswith('/sv/')):
        return slashed
    if pathname.startswith('/sv/'):
        stripped = slashed[3:]
        if stripped in pages or stripped in WORKER_PAGES:
            return stripped
    return None


sv_pages = published_pages()
if '/sv/verification/' in sv_pages:
    fail('/sv/verification/ is a static file; the Swedish verification page is /verification/')
sv_targets = []
sv_missing = 0
seen = set()
extra_paths = list(SV_ALIAS) + ['/sv/verify', '/sv/verify/']
for page in sorted(sv_pages) + extra_paths:
    candidates = []
    if page == '/sv/' or page.startswith('/sv/'):
        candidates = [page.rstrip('/') or '/sv', page]
    elif page != '/' and page.endswith('/'):
        prefixed = '/sv' + page
        candidates = [prefixed.rstrip('/'), prefixed]
    for path in candidates:
        target = expected_swedish_path(path, sv_pages)
        if not target or target in seen:
            continue
        seen.add(target)
        sv_targets.append((path, target))
        if target in WORKER_PAGES:
            continue
        target_file = Z + (target + 'index.html' if target.endswith('/') else target)
        if not os.path.isfile(target_file):
            fail('Swedish redirect target has no page: %s -> %s' % (path, target))
            sv_missing += 1
        if target.startswith('/sv/') and target not in sv_pages:
            fail('Swedish redirect target is a missing /sv path: %s' % target)
            sv_missing += 1
if not sv_missing and sv_targets:
    ok('%d /sv redirect targets exist' % len(seen))
    for _path, target in sorted(sv_targets, key=lambda item: item[1]):
        print('    https://agenthandelstandard.se' + target)

r = subprocess.run(['node', ROOT + '/tools/test_redirects.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('host redirects: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-500:])
else:
    ok('host redirects: ' + [ln for ln in r.stdout.splitlines() if ln.startswith('ok') or 'passed' in ln][-1])

r = subprocess.run(['node', ROOT + '/tools/test_plugin_license.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('plugin license: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-800:])
else:
    ok('plugin license: ' + [ln for ln in r.stdout.splitlines() if 'passed' in ln][-1])

r = subprocess.run(['node', ROOT + '/tools/test_plugin_zip.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('plugin zip: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-800:])
else:
    ok('plugin zip: ' + [ln for ln in r.stdout.splitlines() if 'passed' in ln][-1])

r = subprocess.run(['node', ROOT + '/tools/test_checkout_json.mjs'], capture_output=True, text=True)
if r.returncode != 0:
    fail('checkout json: ' + (r.stdout + r.stderr).strip().replace('\n', ' | ')[-800:])
else:
    ok('checkout json: ' + [ln for ln in r.stdout.splitlines() if 'passed' in ln][-1])

# ---- English-only living pages emit hreflang en and x-default, and sv only with a Swedish equivalent
href_bad = 0
for path in ('/governance/', '/implementations/', '/test-shops/', '/security/', '/conformance/', '/versions/1.5.0-draft/',
             '/ai-agent-catalog-search/', '/signed-agent-request/', '/woocommerce-ai-agent-checkout/', '/reviews/'):
    html = rd(Z + path + 'index.html')
    if 'hreflang="en"' not in html or 'hreflang="x-default"' not in html:
        fail('%s is missing hreflang en or x-default' % path)
        href_bad += 1
    if 'hreflang="sv"' in html.split('<body>', 1)[0]:
        fail('%s emits hreflang sv without a Swedish equivalent page' % path)
        href_bad += 1
home = rd(Z + '/index.html')
for phrase in (
    'NWIP (New Work Item Proposal)',
    'TSC (Technical Steering Committee)',
    'JWKS (JSON Web Key Set)',
    'SIS (Swedish Institute for Standards)',
    'AEO (Answer Engine Optimization)',
):
    if phrase not in home:
        fail('home page is missing first-use expansion: %s' % phrase)
        href_bad += 1
if not href_bad:
    ok('hreflang on English-only pages and home acronym expansions')

print('\n%d problem(s)' % len(errors))
sys.exit(1 if errors else 0)
