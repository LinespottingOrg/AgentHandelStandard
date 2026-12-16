# -*- coding: utf-8 -*-
"""The seal version must match the spec version's major.minor.

VERSION is the spec (for example 1.4.0-draft). assets/mark/mark.json names the
canonical PNG and the major.minor printed on that seal. This fails when they differ,
or when the PNG bytes are not the file mark.json names.

mark.json versions[] lists each paid seal. The canonical PNG of the current
version is the marketing seal. Older versions stay as per-version assets.

The old marks were deleted. No file may reference ai-agent-approved,
"Suggested verification logo", or seal.svg. tools/check_mark.py itself
is the exception, because it names those strings in order to reject them.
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
    versions = mark.get('versions')
    if not isinstance(versions, list) or not versions:
        fail('mark.json versions must list each paid seal')
    sizes = mark.get('sizes')
    if sizes != [512, 256, 128, 64]:
        fail('mark.json sizes must be 512, 256, 128, 64')
    seen = set()
    current_listed = False
    for entry in versions:
        if not isinstance(entry, dict):
            fail('mark.json version entry must be an object')
        ver = str(entry.get('version', '')).strip()
        if not re.match(r'^\d+\.\d+$', ver) or ver in seen:
            fail('mark.json version must be a unique major.minor: %r' % ver)
        seen.add(ver)
        rel = entry.get('file')
        if not isinstance(rel, str) or rel != 'versions/%s.png' % ver:
            fail('mark.json version %s file must be versions/%s.png' % (ver, ver))
        path = os.path.join(ROOT, 'assets', 'mark', rel)
        if not os.path.isfile(path):
            fail('missing per-version seal ' + rel)
        digest_v = sha256(path)
        if digest_v != entry.get('sha256'):
            fail('mark.json sha256 does not match %s' % rel)
        served_v = os.path.join(SERVED, rel)
        if not os.path.isfile(served_v) or sha256(served_v) != digest_v:
            fail('site copy zite_deployment/assets/mark/%s does not match' % rel)
        if ver == got:
            current_listed = True
            if digest_v != digest:
                fail('current seal %s does not match the marketing file %s' % (rel, name))
        for size in sizes:
            for ext in ('png', 'webp'):
                sized = 'versions/%s-%s.%s' % (ver, size, ext)
                left = os.path.join(ROOT, 'assets', 'mark', sized)
                right = os.path.join(SERVED, sized)
                if not os.path.isfile(left) or not os.path.isfile(right) or sha256(left) != sha256(right):
                    fail('web size %s is missing or the site copy differs' % sized)
    if not current_listed:
        fail('mark.json versions does not include the current seal ' + got)
    reject_deleted_seal()
    print('ok   seal %s matches spec %s (%s); versions %s' % (got, want, spec, ' '.join(sorted(seen))))


# Contiguous byte strings. The checker file names them and is skipped.
FORBIDDEN_MARKS = (
    b'ai-agent-approved',
    'Suggested verification logo'.encode('utf-8'),
    b'seal.svg',
)
MARK_CHECK_SKIP = {os.path.normpath('tools/check_mark.py')}


def reject_deleted_seal():
    skip_dirs = {'.git', 'node_modules'}
    hits = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [name for name in dirnames if name not in skip_dirs]
        for name in filenames:
            path = os.path.join(dirpath, name)
            rel = os.path.normpath(os.path.relpath(path, ROOT))
            if rel in MARK_CHECK_SKIP:
                continue
            blob = name.encode('utf-8', 'surrogateescape')
            try:
                with open(path, 'rb') as handle:
                    blob += b'\n' + handle.read()
            except OSError:
                pass
            if any(needle in blob for needle in FORBIDDEN_MARKS):
                hits.append(rel.replace(os.sep, '/'))
    if hits:
        fail('deleted seal is still referenced: ' + ', '.join(hits[:8]))


if __name__ == '__main__':
    main()
