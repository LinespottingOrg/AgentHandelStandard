# -*- coding: utf-8 -*-
"""One version constant (the VERSION file) drives every place that states the current draft.

Usage: python tools/sync_version.py [--check]
Rewrites the home pages' meta description, Open Graph and Twitter descriptions and the JSON-LD
description, the version badge on every page, the README status line and the discovery version in
worker.js. With --check it only reports drift and exits 1.
"""
import re, sys
from sitelib import *

DESC_EN = ('Standard Agent Commerce Protocol (SACP) is an independent open draft (%s, Apache 2.0) '
           'for AI agents that buy from online shops. Also called Agentic Trade Standard. '
           'Handoffs are Swish, IBAN, card, and crypto. Not an ISO standard.') % VERSION
DESC_SV = ('Standard Agent Commerce Protocol (SACP), även kallad Agentic Trade Standard (Agenthandelstandard '
           'på svenska): öppet utkast %s för AI-agenter som köper från webbutiker. Överlämning sker med Swish, '
           'IBAN, kort och krypto. Inte en ISO-standard.') % SEMVER


def apply(path, fn):
    old = rd(path)
    new = fn(old)
    return path, old, new


def home(desc):
    def fn(s):
        s = re.sub(r'(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*(")',
                   lambda m: m.group(1) + esc(desc) + m.group(2), s)
        s = re.sub(r'("@type":"TechArticle".*?"description":")[^"]*(")',
                   lambda m: m.group(1) + desc.replace('"', '\\"') + m.group(2), s, count=1, flags=re.S)
        return s
    return fn


def badge(s):
    return re.sub(r'(<span class="draft">SACP · )[0-9][^<]*(</span>)', r'\g<1>%s\2' % VERSION, s)


def readme(s):
    s = re.sub(r'(Draft )\d+\.\d+\.\d+(\. Not an ISO standard\. Version 1\.1\.0)', r'\g<1>%s\2' % SEMVER, s)
    s = re.sub(r'(Version `)\d+\.\d+\.\d+-draft(`\. Not an ISO standard)', r'\g<1>%s\2' % VERSION, s)
    return s


def worker(s):
    return re.sub(r'(protocol: "sacp",\n  version: ")[^"]+(")', r'\g<1>%s\2' % VERSION, s)


def main():
    check = '--check' in sys.argv
    jobs = [(Z + '/index.html', lambda s: home(DESC_EN)(badge(s))), (Z + '/sv/index.html', lambda s: home(DESC_SV)(badge(s)))]
    jobs += [(f, badge) for f in all_html() if not f.endswith(('/zite_deployment/index.html', '/sv/index.html'))]
    jobs += [(ROOT + '/README.md', readme), (ROOT + '/worker.js', worker)]
    drift = []
    for p, fn in jobs:
        _, old, new = apply(p, fn)
        if old != new:
            drift.append(os.path.relpath(p, ROOT))
            if not check:
                wr(p, new)
    if check and drift:
        print('Version drift in:', *drift, sep='\n  ')
        sys.exit(1)
    print(('drift: ' if check else 'updated: ') + (', '.join(drift) or 'none'))


if __name__ == '__main__':
    main()
