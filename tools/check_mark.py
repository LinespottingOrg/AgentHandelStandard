# -*- coding: utf-8 -*-
"""The seal version must match the spec version's major.minor.

VERSION is the spec (for example 1.5.0-draft). assets/mark/mark.json names the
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
    check_variants(mark)
    print('ok   seal %s matches spec %s (%s); versions %s; round badges light (Option B, default) and dark (Option A), transparent' % (got, want, spec, ' '.join(sorted(seen))))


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


# Round badge variants (2026-12-25). Option B (light, White & Navy Trust Seal) is the
# default and is also served under the sacp-verification-mark names. Option A (dark,
# Navy & Emerald Medallion) is the alternative. Every PNG and WebP must keep a
# transparent background, so the corners must have alpha 0.
VARIANTS = {
    'light': ('B', 'White & Navy Trust Seal', True),
    'dark': ('A', 'Navy & Emerald Medallion', False),
}
DEFAULT_NAMES = ['sacp-verification-mark.png'] + [
    'sacp-verification-mark-%d.%s' % (size, ext) for size in (512, 256, 128, 64) for ext in ('png', 'webp')
]


def png_corner_alpha(path):
    """Alpha of the four corners of an 8-bit RGBA or grey+alpha PNG, without Pillow."""
    import struct
    import zlib
    data = open(path, 'rb').read()
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        return None
    pos, idat, width = 8, b'', 0
    depth = color = None
    while pos < len(data):
        length, kind = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + length]
        if kind == b'IHDR':
            width, height, depth, color = struct.unpack('>IIBB', body[:10])
        elif kind == b'IDAT':
            idat += body
        elif kind == b'IEND':
            break
        pos += 12 + length
    if depth != 8 or color not in (4, 6):
        return 'no-alpha'
    channels = 2 if color == 4 else 4
    raw = zlib.decompress(idat)
    stride = width * channels
    rows, prev, at = [], bytearray(stride), 0
    for _ in range(height):
        filt = raw[at]
        line = bytearray(raw[at + 1:at + 1 + stride])
        at += 1 + stride
        for i in range(stride):
            a = line[i - channels] if i >= channels else 0
            b = prev[i]
            c = prev[i - channels] if i >= channels else 0
            if filt == 1:
                line[i] = (line[i] + a) & 255
            elif filt == 2:
                line[i] = (line[i] + b) & 255
            elif filt == 3:
                line[i] = (line[i] + (a + b) // 2) & 255
            elif filt == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pred = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[i] = (line[i] + pred) & 255
        rows.append(line)
        prev = line
    alpha = channels - 1
    return [rows[0][alpha], rows[0][(width - 1) * channels + alpha],
            rows[-1][alpha], rows[-1][(width - 1) * channels + alpha]]


def webp_has_alpha(path):
    data = open(path, 'rb').read()
    if data[:4] != b'RIFF' or data[8:12] != b'WEBP':
        return False
    if data[12:16] == b'VP8X':
        return bool(data[20] & 0x10)
    if data[12:16] == b'VP8L' and len(data) > 24 and data[20] == 0x2f:
        bits = int.from_bytes(data[21:25], 'little')
        return bool((bits >> 28) & 1)
    return b'ALPH' in data[:64]


def require_transparent(rel):
    for base in (os.path.join(ROOT, 'assets', 'mark'), SERVED):
        path = os.path.join(base, rel)
        if not os.path.isfile(path):
            fail('missing badge file ' + rel)
        if rel.endswith('.png'):
            corners = png_corner_alpha(path)
            if corners != [0, 0, 0, 0]:
                fail('%s must have a transparent background (corner alpha %r)' % (rel, corners))
        elif rel.endswith('.webp') and not webp_has_alpha(path):
            fail('%s must keep an alpha channel' % rel)
    left = os.path.join(ROOT, 'assets', 'mark', rel)
    if sha256(left) != sha256(os.path.join(SERVED, rel)):
        fail('site copy zite_deployment/assets/mark/%s does not match' % rel)


def check_variants(mark):
    variants = mark.get('variants')
    if not isinstance(variants, dict) or sorted(variants) != ['dark', 'light']:
        fail('mark.json variants must list light and dark')
    if mark.get('default_variant') != 'light':
        fail('mark.json default_variant must be light (Option B)')
    for key, (option, name, default) in VARIANTS.items():
        entry = variants[key]
        if entry.get('option') != option or entry.get('name') != name or entry.get('default') is not default:
            fail('mark.json variant %s must be option %s, %s' % (key, option, name))
        files = [(entry.get('svg'), entry.get('svg_sha256')), (entry.get('png'), entry.get('png_sha256'))]
        sizes = entry.get('sizes') or {}
        for size in ('512', '256', '128', '64'):
            sized = sizes.get(size)
            if not isinstance(sized, dict):
                fail('mark.json variant %s is missing size %s' % (key, size))
            files += [(sized.get('png'), sized.get('png_sha256')), (sized.get('webp'), sized.get('webp_sha256'))]
        for rel, digest in files:
            if not isinstance(rel, str) or os.path.basename(rel) != rel or not rel.startswith('sacp-round-badge-%s' % key):
                fail('mark.json variant %s has a bad file name %r' % (key, rel))
            for base in (os.path.join(ROOT, 'assets', 'mark'), SERVED):
                path = os.path.join(base, rel)
                if not os.path.isfile(path) or sha256(path) != digest:
                    fail('mark.json sha256 does not match %s' % rel)
            if not rel.endswith('.svg'):
                require_transparent(rel)
    for rel in DEFAULT_NAMES:
        require_transparent(rel)
    for size in (512, 256, 128, 64):
        for ext in ('png', 'webp'):
            rel = 'versions/1.5-%d.%s' % (size, ext)
            require_transparent(rel)
    require_transparent('versions/1.5.png')
    # The default names serve Option B.
    for size, src in ((512, 'sacp-round-badge-light.png'), (256, 'sacp-round-badge-light-256.png'),
                      (128, 'sacp-round-badge-light-128.png')):
        if sha256(os.path.join(ROOT, 'assets', 'mark', 'sacp-verification-mark-%d.png' % size)) != sha256(os.path.join(ROOT, 'assets', 'mark', src)):
            fail('sacp-verification-mark-%d.png must be the Option B file %s' % (size, src))


if __name__ == '__main__':
    main()
