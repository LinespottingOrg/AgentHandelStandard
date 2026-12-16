# -*- coding: utf-8 -*-
"""The seal version must match the spec version's major.minor.

VERSION is the spec (for example 1.4.0-draft). assets/mark/mark.json names the
canonical PNG and the major.minor printed on that seal. This fails when they differ,
or when the PNG bytes are not the file mark.json names.
"""
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERSION_PATH = os.path.join(ROOT, 'VERSION')
MARK_JSON = os.path.join(ROOT, 'assets', 'mark', 'mark.json')
SERVED = os.path.join(ROOT, 'zite_deployment', 'assets', 'mark')


def fail(msg):
    print('FAIL', msg)
    sys.exit(1)


def major_minor(version):
    match = re.match(r'(\d+)\.(\d+)', version.strip())
    if not match:
        fail('VERSION has no major.minor: %r' % version)
    return match.group(1) + '.' + match.group(2)


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    spec = open(VERSION_PATH, encoding='utf-8').read().strip()
    want = major_minor(spec)
    try:
        mark = json.load(open(MARK_JSON, encoding='utf-8'))
    except Exception as err:
        fail('assets/mark/mark.json: %s' % err)
    got = str(mark.get('version', '')).strip()
    if got != want:
        fail('mark.json version %s does not match spec %s (VERSION %s)' % (got, want, spec))
    name = mark.get('file')
    if not name or os.path.basename(name) != name or not name.endswith('.png'):
        fail('mark.json file must be a PNG name in assets/mark/')
    canonical = os.path.join(ROOT, 'assets', 'mark', name)
    if not os.path.isfile(canonical):
        fail('missing canonical mark ' + name)
    digest = sha256(canonical)
    if digest != mark.get('sha256'):
        fail('mark.json sha256 does not match %s' % name)
    served = os.path.join(SERVED, name)
    if not os.path.isfile(served) or sha256(served) != digest:
        fail('site copy zite_deployment/assets/mark/%s does not match the canonical mark' % name)
    print('ok   seal %s matches spec %s (%s)' % (got, want, spec))


if __name__ == '__main__':
    main()
