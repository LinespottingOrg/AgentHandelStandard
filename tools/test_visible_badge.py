# -*- coding: utf-8 -*-
"""The verification seal is visible in the header and the footer, and it links to /verification/."""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sitelib import Z, ROOT, all_html, is_frozen_snapshot, rd

errors = []


def fail(msg):
    errors.append(msg)
    print('FAIL', msg)


def chrome(html):
    """Page chrome only. The dialog copy of the seal does not count."""
    return html.split('id="get-verified"', 1)[0]


ALT = 'SACP Verification Mark – Agentic Shopping Verification, open draft 1.4'
HEADER_SRC = '/assets/mark/sacp-verification-mark-128.png'
FOOTER_SRC = '/assets/mark/sacp-verification-mark-256.png'


def require_badge(path, html, lang):
    del lang
    visible = chrome(html)
    header = re.search(r'<header class="top">.*?</header>', visible, re.S)
    footer = re.search(r'<footer>.*?</footer>', visible, re.S)
    if not header or 'class="verify-badge"' not in header.group(0):
        fail(path + ': header has no visible seal')
    elif 'href="/verification/"' not in header.group(0) or ('src="%s"' % HEADER_SRC) not in header.group(0):
        fail(path + ': header seal does not link to /verification/')
    elif ALT not in header.group(0):
        fail(path + ': header seal alt text')
    if not footer or 'verify-badge-footer' not in footer.group(0):
        fail(path + ': footer has no visible seal')
    elif 'href="/verification/"' not in footer.group(0) or ('src="%s"' % FOOTER_SRC) not in footer.group(0):
        fail(path + ': footer seal does not link to /verification/')


home_en = rd(Z + '/index.html')
home_sv = rd(Z + '/sv/index.html')
require_badge('index.html', home_en, 'en')
require_badge('sv/index.html', home_sv, 'sv')

living = 0
for f in all_html():
    rel = os.path.relpath(f, Z).replace(os.sep, '/')
    html = rd(f)
    if is_frozen_snapshot(f):
        continue
    if '<header class="top">' not in html or '<footer>' not in html:
        continue
    living += 1
    require_badge(rel, html, 'sv' if rel.startswith('sv/') else 'en')

for dirpath, _, names in os.walk(os.path.join(Z, 'versions')):
    for name in names:
        if name.endswith(('.html', '.css', '.js')):
            continue
        raw = open(os.path.join(dirpath, name), 'rb').read()
        if b'verify-badge' in raw or b'seal.svg' in raw:
            fail(os.path.relpath(os.path.join(dirpath, name), Z) + ': frozen specification file mentions the seal')

worker = rd(ROOT + '/worker.js')
if worker.count('class="verify-badge"') < 1 or 'verify-badge-footer' not in worker:
    fail('worker.js verification pages are missing the header or footer seal')

css = rd(Z + '/css/site.css')
rule = re.search(r'\.verify-badge\s*\{[^}]*\}', css, re.S)
if rule is None or '.verify-badge-footer' not in css:
    fail('site.css is missing the seal rules')
elif 'position: fixed' in rule.group(0) or 'position:fixed' in rule.group(0):
    fail('seal is position:fixed')

if errors:
    print('%d problem(s)' % len(errors))
    sys.exit(1)
print('ok   visible seal on %d living pages, homepage header and footer, worker pages' % living)
