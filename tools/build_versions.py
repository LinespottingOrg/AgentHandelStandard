# -*- coding: utf-8 -*-
"""Frozen, permanent copies of every released draft, plus the /versions/ and /sv/versioner/ pages.

A frozen copy is written once (from the git commit named in tools/versions.json) and never
rewritten: files that exist are kept, so the published checksums cannot change by accident.
`check_frozen()` verifies every stored file against the git blob at that commit and against SHA256SUMS.
"""
import gzip, hashlib, io, json, os, re, subprocess, sys, tarfile
from sitelib import *

SPEC_PREFIXES = ('openapi/', 'schemas/', 'discovery/', 'examples/')
SPEC_FILES = ('CHANGELOG.md', 'LICENSE')
VDIR = Z + '/versions'


def load():
    return json.load(open(os.path.join(ROOT, 'tools', 'versions.json'), encoding='utf-8'))


def git(*args, binary=False):
    return subprocess.check_output(['git', '-C', ROOT] + list(args), text=not binary)


def spec_paths(commit):
    out = []
    for p in git('ls-tree', '-r', '--name-only', commit).splitlines():
        if p in SPEC_FILES or p.startswith(SPEC_PREFIXES) or (p.startswith('docs/') and p.endswith('.md')):
            out.append(p)
    return sorted(out)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def freeze(v):
    ver, commit = v['version'], v['commit']
    base = '%s/%s' % (VDIR, ver)
    sums_path = base + '/SHA256SUMS'
    if os.path.exists(sums_path):          # frozen: never rewritten
        return
    paths = spec_paths(commit)
    lines, mtime = [], int(git('log', '-1', '--format=%ct', commit).strip())
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode='w', format=tarfile.PAX_FORMAT) as tar:
        for p in paths:
            data = git('show', '%s:%s' % (commit, p), binary=True)
            wr_bin(base + '/files/' + p, data)
            lines.append('%s  files/%s' % (sha(data), p))
            ti = tarfile.TarInfo('sacp-%s/%s' % (ver, p))
            ti.size, ti.mtime, ti.mode, ti.uid, ti.gid, ti.uname, ti.gname = len(data), mtime, 0o644, 0, 0, '', ''
            tar.addfile(ti, io.BytesIO(data))
    gz = io.BytesIO()
    with gzip.GzipFile(fileobj=gz, mode='wb', mtime=0, compresslevel=9) as g:
        g.write(buf.getvalue())
    bundle = 'sacp-%s.tar.gz' % ver
    wr_bin(base + '/' + bundle, gz.getvalue())
    lines.append('%s  %s' % (sha(gz.getvalue()), bundle))
    wr(sums_path, '\n'.join(lines) + '\n')


def wr_bin(p, data):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'wb') as f:
        f.write(data)


def read_sums(ver):
    rows = []
    for ln in rd('%s/%s/SHA256SUMS' % (VDIR, ver)).splitlines():
        h, p = ln.split('  ', 1)
        rows.append((h, p))
    return rows


def check_frozen():
    bad = 0
    for v in load()['versions']:
        base = '%s/%s' % (VDIR, v['version'])
        sums = dict((p, h) for h, p in read_sums(v['version']))
        want = set('files/' + p for p in spec_paths(v['commit']))
        have = set(p for p in sums if p.startswith('files/'))
        if want != have:
            print('FAIL %s file list differs from git' % v['version'], sorted(want ^ have)[:5]); bad += 1
        for p, h in sums.items():
            with open(base + '/' + p, 'rb') as f:
                data = f.read()
            if sha(data) != h:
                print('FAIL %s %s checksum' % (v['version'], p)); bad += 1
            if p.startswith('files/') and git('show', '%s:%s' % (v['commit'], p[6:]), binary=True) != data:
                print('FAIL %s %s differs from git %s' % (v['version'], p, v['commit'][:7])); bad += 1
    print('frozen copies: ' + ('FAILED %d' % bad if bad else 'all match git and SHA256SUMS'))
    return bad == 0


# ------------------------------------------------------------------------------ pages
def current_href(cur):
    if os.path.isfile('%s/%s/SHA256SUMS' % (VDIR, cur)):
        return '/versions/%s/' % cur
    return '/changelog/#v' + cur.split('-')[0].replace('.', '-')


def status(v, cur, lang):
    if v['version'] == cur:
        return 'Current draft' if lang == 'en' else 'Aktuellt utkast'
    return 'Superseded' if lang == 'en' else 'Ersatt'


def tag_url(v):
    return '%s/releases/tag/v%s' % (GH, v['version'])


def bundle_sha(ver):
    return dict((p, h) for h, p in read_sums(ver))['sacp-%s.tar.gz' % ver]


def archive_seal_src(ver):
    """Archive seal for a frozen draft. 1.4 uses the sized 1.4-256.png asset."""
    mm = '.'.join(ver.split('.')[:2])
    if mm == '1.4':
        return '/assets/mark/versions/1.4-256.png', mm
    return '/assets/mark/versions/%s.png' % mm, mm


def apply_archive_seal(html, ver):
    """Superseded frozen landing pages show that draft's archive seal, not the living 1.5 mark."""
    src, mm = archive_seal_src(ver)
    alt = 'SACP Verification Mark – Agentic Shopping Verification, open draft %s' % mm
    header = '<a class="verify-badge" href="/verification/"><img src="%s" width="64" height="64" alt="%s"></a>' % (src, alt)
    footer = '<a class="verify-badge verify-badge-footer" href="/verification/"><img src="%s" width="96" height="96" alt="%s"></a>' % (src, alt)
    modal = '<img class="verify-seal" src="%s" width="96" height="96" alt="%s">' % (src, alt)
    html = re.sub(
        r'<a class="verify-badge" href="/verification/">(?:<picture>.*?</picture>|<img\b[^>]*>)</a>',
        header, html, count=1, flags=re.S)
    html = re.sub(
        r'<a class="verify-badge verify-badge-footer" href="/verification/">(?:<picture>.*?</picture>|<img\b[^>]*>)</a>',
        footer, html, count=1, flags=re.S)
    html = re.sub(
        r'(?:<picture><source type="image/webp" srcset="[^"]+"><img class="verify-seal"[^>]*></picture>|<img class="verify-seal"[^>]*>)',
        modal, html, count=1)
    return html


def build_pages():
    d = load()
    cur = d['current']
    assert cur == VERSION, 'tools/versions.json current differs from VERSION'
    for v in d['versions']:
        freeze(v)
    # machine-readable list
    manifest = {'name': 'Standard Agent Commerce Protocol (SACP) versions', 'publisher': 'LineSpotting AB', 'license': 'Apache-2.0',
                'iso_standard': False, 'note': 'Open draft. Not an ISO standard.', 'current': cur, 'versions': []}
    for v in d['versions']:
        ver = v['version']
        manifest['versions'].append({
            'version': ver, 'status': 'current-draft' if ver == cur else 'superseded', 'date': v['date'],
            'tag': 'v' + ver, 'tag_url': tag_url(v), 'commit': v['commit'], 'snapshot_url': '%s/versions/%s/' % (EN_HOST, ver),
            'bundle_url': '%s/versions/%s/sacp-%s.tar.gz' % (EN_HOST, ver, ver), 'bundle_sha256': bundle_sha(ver),
            'checksums_url': '%s/versions/%s/SHA256SUMS' % (EN_HOST, ver), 'changelog': v['summary_en']})
    wr(VDIR + '/versions.json', json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')

    for lang in ('en', 'sv'):
        rows = []
        for v in d['versions']:
            ver = v['version']
            link = '/versions/%s/' % ver
            sumtxt = ('Checksums and files' if lang == 'en' else 'Kontrollsummor och filer')
            summ = esc(v['summary_' + lang]) + (' <em>%s</em>' % esc(v['note_' + lang]) if v['note_' + lang] else '')
            rows.append('<tr><td><strong>%s</strong></td><td>%s</td><td>%s</td><td>%s</td>'
                        '<td><a href="%s"><code>v%s</code></a></td><td><a href="%s">%s</a><br><code class="hash">%s</code></td></tr>'
                        % (ver, status(v, cur, lang), v['date'], summ, tag_url(v), ver, EN_HOST + link, sumtxt, bundle_sha(ver)))
        if lang == 'en':
            head = ['Version', 'Status', 'Date', 'Changes', 'Git tag', 'Frozen copy and SHA-256 of the bundle']
            intro = ('Every released draft of the Standard Agent Commerce Protocol (SACP), also called the Agentic Trade Standard. '
                     'Each version has a frozen, permanent copy of the specification files, a git tag and a GitHub release. '
                     'The checksums are SHA-256. These are open drafts and not ISO standards.')
            how_t, how = 'How to verify a copy', ('Download <code>SHA256SUMS</code> and the files from a version page, then run '
                                                   '<code>sha256sum -c SHA256SUMS</code> in that directory. The same files exist in git at the tagged commit. '
                                                   'A frozen copy is never edited; a change becomes a new version.')
            stamp_t, stamp = 'Verification stamp holders', ('No verification stamp holders are listed yet. When a shop or agent holds a '
                                                              'Verification Mark, it will be listed here with its certificate id and the version it was checked against. '
                                                              'See <a href="/verification/">Verification mark</a>.')
            mach_t, mach = 'For machines', 'The same list as JSON: <a href="/versions/versions.json"><code>/versions/versions.json</code></a>.'
        else:
            head = ['Version', 'Status', 'Datum', 'Ändringar', 'Git-tagg', 'Fryst kopia och SHA-256 för paketet']
            intro = ('Alla utgivna utkast av Standard Agent Commerce Protocol (SACP), även kallad Agentic Trade Standard. '
                     'Varje version har en fryst, permanent kopia av specifikationsfilerna, en git-tagg och en GitHub-release. '
                     'Kontrollsummorna är SHA-256. Det här är öppna utkast och inte ISO-standarder. Den engelska texten är den som gäller.')
            how_t, how = 'Så verifierar du en kopia', ('Hämta <code>SHA256SUMS</code> och filerna från en versionssida och kör sedan '
                                                       '<code>sha256sum -c SHA256SUMS</code> i den katalogen. Samma filer finns i git vid den taggade incheckningen. '
                                                       'En fryst kopia ändras aldrig; en ändring blir en ny version.')
            stamp_t, stamp = 'Innehavare av verifieringsstämpel', ('Inga innehavare av verifieringsstämpel är listade ännu. När en butik eller agent har ett '
                                                                   'verifieringsmärke listas den här med certifikat-id och den version den kontrollerats mot. '
                                                                   'Se <a href="/verification/">Verifieringsmärke</a>.')
            mach_t, mach = 'För maskiner', 'Samma lista som JSON: <a href="/versions/versions.json"><code>/versions/versions.json</code></a>.'
        table = ('    <table class="versions">\n      <thead><tr>' + ''.join('<th scope="col">%s</th>' % h for h in head) +
                 '</tr></thead>\n      <tbody>\n        ' + '\n        '.join(rows) + '\n      </tbody>\n    </table>')
        body = '%s\n    <h2 id="verify">%s</h2>\n    <p>%s</p>\n    <h2 id="stamp-holders">%s</h2>\n    <p>%s</p>\n    <h2 id="machines">%s</h2>\n    <p>%s</p>' % (
            table, how_t, how, stamp_t, stamp, mach_t, mach)
        if lang == 'en':
            out = page('en', '/versions/', 'Standard Agent Commerce Protocol (SACP): Versions',
                       'All released drafts of the Standard Agent Commerce Protocol (SACP), also called Agentic Trade Standard: status, date, changelog, git tag and SHA-256 checksums of the frozen specification files.',
                       'Version history', intro, body, h1='Versions', graph_name='SACP versions', site_name='Standard Agent Commerce Protocol',
                       alt={'en': EN_HOST + '/versions/', 'sv': SV_HOST + '/sv/versioner/', 'x-default': EN_HOST + '/versions/'},
                       note='LineSpotting AB · Open draft. Not an ISO standard. License: Apache License 2.0.')
            wr(Z + '/versions/index.html', out)
        else:
            out = page('sv', '/sv/versioner/', 'Versioner — Standard Agent Commerce Protocol (SACP)',
                       'Alla utgivna utkast av Standard Agent Commerce Protocol (SACP), även kallad Agentic Trade Standard: status, datum, ändringslogg, git-tagg och SHA-256-kontrollsummor för de frysta specifikationsfilerna.',
                       'Versionshistorik', intro, body, h1='Versioner', graph_name='SACP-versioner',
                       alt={'en': EN_HOST + '/versions/', 'sv': SV_HOST + '/sv/versioner/', 'x-default': EN_HOST + '/versions/'},
                       note='LineSpotting AB · Öppet utkast. Inte en ISO-standard. Licens: Apache License 2.0.')
            wr(Z + '/sv/versioner/index.html', out)

    # one page per frozen version (English; checksums are language independent)
    for v in d['versions']:
        ver = v['version']
        rows = []
        for h, p in read_sums(ver):
            # Blob length, not the working-tree size. Windows checkout adds CR and would rewrite this column.
            if p.startswith('files/'):
                size = len(git('show', '%s:%s' % (v['commit'], p[len('files/'):]), binary=True))
            else:
                size = os.path.getsize('%s/%s/%s' % (VDIR, ver, p))
            rows.append('<tr><td><a href="/versions/%s/%s"><code>%s</code></a></td><td>%d</td><td><code class="hash">%s</code></td></tr>' % (ver, p, esc(p), size, h))
        table = ('    <table class="versions">\n      <thead><tr><th scope="col">File</th><th scope="col">Bytes</th><th scope="col">SHA-256</th></tr></thead>\n      <tbody>\n        '
                 + '\n        '.join(rows) + '\n      </tbody>\n    </table>')
        meta = ('    <ul class="clean">\n      <li>Status: %s.</li>\n      <li>Date: %s.</li>\n      <li>Git tag: <a href="%s"><code>v%s</code></a>, commit <a href="%s/commit/%s"><code>%s</code></a>.</li>\n'
                '      <li>Download everything: <a href="/versions/%s/sacp-%s.tar.gz"><code>sacp-%s.tar.gz</code></a>, and the list of checksums <a href="/versions/%s/SHA256SUMS"><code>SHA256SUMS</code></a>.</li>\n'
                '      <li>Changes: %s%s</li>\n    </ul>') % (
            status(v, cur, 'en').lower(), v['date'], tag_url(v), ver, GH, v['commit'], v['commit'][:7], ver, ver, ver, ver, esc(v['summary_en']),
            (' ' + esc(v['note_en'])) if v['note_en'] else '')
        warn = ('' if ver == cur else '    <p class="note">This version is superseded. The current draft is <a href="%s">%s</a>.</p>\n' % (current_href(cur), cur))
        body = '%s%s\n    <h2 id="files">Files and SHA-256 checksums</h2>\n%s\n    <p><a href="/versions/">All versions</a></p>' % (warn, meta, table)
        out = page('en', '/versions/%s/' % ver, 'Frozen copy of %s — Standard Agent Commerce Protocol (SACP)' % ver,
                   'Frozen, permanent copy of the Standard Agent Commerce Protocol (SACP) %s with SHA-256 checksums of every specification file. Open draft. Not an ISO standard.' % ver,
                   'Frozen copy · %s' % status(v, cur, 'en'),
                   'A permanent copy of the specification files of %s, as committed at the tagged commit. It is never edited. Open draft. Not an ISO standard.' % ver,
                   body, h1=ver, graph_name='SACP %s frozen copy' % ver, site_name='Standard Agent Commerce Protocol',
                   alt={'en': EN_HOST + '/versions/%s/' % ver},
                   note='LineSpotting AB · Apache License 2.0.')
        dest = '%s/%s/index.html' % (VDIR, ver)
        # A published frozen landing page stays as it was, including its seal.
        # A version that does not have a page yet still gets one.
        # 1.4.0-draft is superseded: keep the 1.4 archive seal on that landing page.
        if ver != cur:
            out = apply_archive_seal(out, ver)
        if not os.path.isfile(dest):
            wr(dest, out)
        elif ver == '1.4.0-draft':
            published = rd(dest)
            sealed = apply_archive_seal(published, ver)
            if sealed != published:
                wr(dest, sealed)


if __name__ == '__main__':
    if '--check' in sys.argv:
        sys.exit(0 if check_frozen() else 1)
    build_pages()
