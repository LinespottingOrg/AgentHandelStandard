# -*- coding: utf-8 -*-
"""SACP verification stamp generator. Parameterised by language, version and issue month.
Text is shaped with HarfBuzz (Noto fonts) and written as outlined vector paths, so every SVG is
self-contained and renders identically without fonts installed. Usage:
  stamp.py --version 1.3 --month 2026-12 --domain agentictradestandard.org --out DIR
"""
import math, os, sys, json, argparse, datetime, re
import uharfbuzz as hb
from fontTools.ttLib import TTFont, TTCollection
sys.path.insert(0, os.path.dirname(__file__))
from langs import L, TOP32

HERE = os.path.dirname(os.path.abspath(__file__))
FD = os.path.join(HERE, '..', 'fonts')
CJK = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
FONTS = {
 'latn': (FD + '/NotoSans[wdth,wght].ttf', 0), 'cyrl': (FD + '/NotoSans[wdth,wght].ttf', 0),
 'arab': (FD + '/NotoSansArabic[wdth,wght].ttf', 0), 'deva': (FD + '/NotoSansDevanagari[wdth,wght].ttf', 0),
 'beng': (FD + '/NotoSansBengali[wdth,wght].ttf', 0), 'telu': (FD + '/NotoSansTelugu[wdth,wght].ttf', 0),
 'taml': (FD + '/NotoSansTamil[wdth,wght].ttf', 0), 'gujr': (FD + '/NotoSansGujarati[wdth,wght].ttf', 0),
 'knda': (FD + '/NotoSansKannada[wdth,wght].ttf', 0), 'guru': (FD + '/NotoSansGurmukhi[wdth,wght].ttf', 0),
 'thai': (FD + '/NotoSansThai[wdth,wght].ttf', 0), 'hebr': (FD + '/NotoSansHebrew[wdth,wght].ttf', 0),
 'ethi': (FD + '/NotoSansEthiopic[wdth,wght].ttf', 0),
 'jpan': (CJK, 0), 'kore': (CJK, 1), 'hans': (CJK, 2), 'hant': (CJK, 3),
}
HBTAG = {'latn':'Latn','cyrl':'Cyrl','arab':'Arab','deva':'Deva','beng':'Beng','telu':'Telu','taml':'Taml','gujr':'Gujr',
         'knda':'Knda','guru':'Guru','thai':'Thai','hebr':'Hebr','ethi':'Ethi','jpan':'Hani','kore':'Hang','hans':'Hani','hant':'Hani'}
NAVY, GREEN, WHITE, INK = '#0B2161', '#3AA357', '#FFFFFF', '#0B2161'
CARTC = '#3AA357'
_cache = {}
TRACK_OK = {'latn', 'cyrl', 'hebr', 'hans', 'hant', 'jpan', 'kore', 'ethi'}
MISSING = []

class F:
    def __init__(self, path, idx, wght):
        blob = hb.Blob.from_file_path(path)
        self.face = hb.Face(blob, idx)
        self.font = hb.Font(self.face)
        try: self.font.set_variations({'wght': wght})
        except Exception: pass
        self.upem = self.face.upem
        tt = TTCollection(path).fonts[idx] if path.endswith('.ttc') else TTFont(path, lazy=True)
        self.cmap = tt.getBestCmap()
def font(key, wght=700):
    k = (key, wght)
    if k not in _cache: _cache[k] = F(*FONTS[key], wght)
    return _cache[k]

class Pen:
    def __init__(self): self.d = []
    def moveTo(self, p): self.d.append('M%.1f %.1f' % p)
    def lineTo(self, p): self.d.append('L%.1f %.1f' % p)
    def qCurveTo(self, *pts):
        # TrueType implied on-curve points
        pts = list(pts)
        while len(pts) > 2:
            c = pts.pop(0); n = pts[0]
            self.d.append('Q%.1f %.1f %.1f %.1f' % (c + ((c[0]+n[0])/2, (c[1]+n[1])/2)))
        self.d.append('Q%.1f %.1f %.1f %.1f' % (pts[0] + pts[1]))
    def curveTo(self, a, b, c): self.d.append('C%.1f %.1f %.1f %.1f %.1f %.1f' % (a + b + c))
    def closePath(self): self.d.append('Z')
    def endPath(self): pass

def glyph_path(f, gid):
    pen = Pen()
    f.font.draw_glyph_with_pen(gid, pen)
    return ''.join(pen.d)

def runs(text, script):
    """Split into font runs: primary script font, fall back to Noto Sans for chars it lacks."""
    prim = font(script)
    out = []
    for ch in text:
        k = script if (ord(ch) in prim.cmap or ch in ' \u200c\u200d') else 'latn'
        if k == 'latn' and ord(ch) not in font('latn').cmap and ord(ch) in prim.cmap: k = script
        if out and out[-1][0] == k: out[-1][1] += ch
        else: out.append([k, ch])
    # neutral spaces between runs stay with the previous run
    return out

def bidi_runs(text):
    import unicodedata
    cls = []
    for ch in text:
        b = unicodedata.bidirectional(ch)
        cls.append('L' if b in ('L', 'EN') else ('R' if b in ('R', 'AL', 'AN') else 'N'))
    n = len(cls)
    for i in range(n):
        if cls[i] == 'N':
            p = next((cls[j] for j in range(i - 1, -1, -1) if cls[j] != 'N'), 'R')
            q = next((cls[j] for j in range(i + 1, n) if cls[j] != 'N'), 'R')
            cls[i] = 'L' if (p == 'L' and q == 'L') else 'R'
    out = []
    for ch, c in zip(text, cls):
        if out and out[-1][0] == c: out[-1][1] += ch
        else: out.append([c, ch])
    return out

def shape(text, script, size, wght=700, rtl=False, track=0.0, label=''):
    """Return list of glyphs in visual order and total width (px)."""
    glyphs = []
    if rtl:
        seq = [(d == 'R', t) for d, t in bidi_runs(text)][::-1]
    else:
        seq = [(False, text)]
    x = 0.0
    for is_r, part in seq:
        rs = runs(part, script)
        if is_r: rs = rs[::-1]
        for k, t in rs:
            f = font(k, wght)
            buf = hb.Buffer(); buf.add_str(t); buf.guess_segment_properties()
            buf.direction = 'rtl' if is_r else 'ltr'
            hb.shape(f.font, buf, {'kern': True, 'liga': True})
            s = size / f.upem
            for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
                if info.codepoint == 0:
                    MISSING.append((label, t))
                adv = pos.x_advance * s + (track * size if (pos.x_advance and k in TRACK_OK) else 0)
                glyphs.append((f, info.codepoint, x + pos.x_offset * s, pos.y_offset * s, s, adv))
                x += adv
    if track and glyphs: x -= track * size
    return glyphs, x

def text_line(text, script, size, cx, y, fill, wght=700, rtl=False, maxw=None, track=0.0, label='', anchor='middle'):
    g, w = shape(text, script, size, wght, rtl, track, label)
    if maxw and w > maxw:
        size *= maxw / w; g, w = shape(text, script, size, wght, rtl, track, label)
    x0 = cx - w / 2 if anchor == 'middle' else (cx if anchor == 'start' else cx - w)
    out = []
    for f, gid, x, yo, s, adv in g:
        d = glyph_path(f, gid)
        if d: out.append('<path transform="translate(%.1f %.1f) scale(%.4f %.4f)" d="%s"/>' % (x0 + x, y - yo, s, -s, d))
    return '<g fill="%s">%s</g>' % (fill, ''.join(out)), w, size

def arc_text(text, script, size, cx, cy, r, where, fill, wght=800, rtl=False, maxdeg=150, track=0.06, label=''):
    g, w = shape(text, script, size, wght, rtl, track, label)
    maxw = math.radians(maxdeg) * r
    if w > maxw:
        size *= maxw / w; g, w = shape(text, script, size, wght, rtl, track, label)
    out = []
    for f, gid, x, yo, s, adv in g:
        d = glyph_path(f, gid)
        if not d: continue
        mid = x + adv / 2 - w / 2          # signed arc distance of glyph centre from the arc centre
        if where == 'top':
            th = -math.pi / 2 + mid / r; rot = math.degrees(th) + 90
        else:
            th = math.pi / 2 - mid / r; rot = math.degrees(th) - 90
        px, py = cx + r * math.cos(th), cy + r * math.sin(th)
        out.append('<path transform="translate(%.2f %.2f) rotate(%.3f) translate(%.2f %.2f) scale(%.4f %.4f)" d="%s"/>'
                   % (px, py, rot, x - (x + adv / 2) + 0, -yo, s, -s, d) if False else
                   '<path transform="translate(%.2f %.2f) rotate(%.3f) translate(%.2f %.2f) scale(%.4f %.4f)" d="%s"/>'
                   % (px, py, rot, -adv / 2 + (x - x), -yo, s, -s, d))
    return '<g fill="%s">%s</g>' % (fill, ''.join(out)), size

def scallop(cx, cy, R, amp, n):
    pts = []
    for i in range(n * 16):
        t = 2 * math.pi * i / (n * 16)
        r = R - amp * (1 - abs(math.cos(n * t / 2)))
        pts.append('%.1f %.1f' % (cx + r * math.cos(t), cy + r * math.sin(t)))
    return 'M' + ' L'.join(pts) + ' Z'

def globe(cx, cy, r, color, sw):
    return ('<g fill="none" stroke="%s" stroke-width="%.1f"><circle cx="%.1f" cy="%.1f" r="%.1f"/>'
            '<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f"/><path d="M%.1f %.1f H%.1f M%.1f %.1f V%.1f M%.1f %.1f Q%.1f %.1f %.1f %.1f M%.1f %.1f Q%.1f %.1f %.1f %.1f"/></g>') % (
        color, sw, cx, cy, r, cx, cy, r * .45, r, cx - r, cy, cx + r, cx, cy - r, cy + r,
        cx - r * .9, cy - r * .45, cx, cy - r * .62, cx + r * .9, cy - r * .45, cx - r * .9, cy + r * .45, cx, cy + r * .62, cx + r * .9, cy + r * .45)

def shield(cx, top, w, h):
    """Navy-outlined white shield with a solid green shopping cart (as in the master seal)."""
    x0, x1 = cx - w / 2, cx + w / 2
    sw = w * 0.055
    sh = ('<path fill="#fff" stroke="%s" stroke-width="%.1f" stroke-linejoin="round" d="M%.1f %.1f L%.1f %.1f L%.1f %.1f Q%.1f %.1f %.1f %.1f Q%.1f %.1f %.1f %.1f L%.1f %.1f Z"/>' % (
        NAVY, sw, cx, top, x1 - sw / 2, top + h * .11, x1 - sw / 2, top + h * .52, x1 - sw / 2, top + h * .80, cx, top + h - sw * .4,
        x0 + sw / 2, top + h * .80, x0 + sw / 2, top + h * .52, x0 + sw / 2, top + h * .11))
    u = w / 100.0 * 0.78; ox, oy = cx - 4 * u - 40 * u + 4 * u, top + h * 0.5 - 26 * u
    P = lambda x, y: '%.1f %.1f' % (ox + x * u, oy + y * u)
    cart = ('<path fill="none" stroke="%s" stroke-width="%.1f" stroke-linecap="round" stroke-linejoin="round" d="M%s L%s L%s"/>' % (CARTC, 6 * u, P(-4, 2), P(12, 2), P(16, 10))
            + '<path fill="%s" d="M%s L%s L%s L%s Z"/>' % (CARTC, P(12, 12), P(88, 12), P(78, 42), P(22, 42))
            + '<path fill="none" stroke="%s" stroke-width="%.1f" stroke-linecap="round" d="M%s L%s"/>' % (CARTC, 6 * u, P(24, 48), P(80, 48))
            + '<circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s"/><circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s"/>' % (
                ox + 32 * u, oy + 60 * u, 6.5 * u, CARTC, ox + 70 * u, oy + 60 * u, 6.5 * u, CARTC))
    return sh + cart

def months(code, ym):
    from babel.dates import get_month_names
    y, m = map(int, ym.split('-'))
    loc = {'zh-Hans': 'zh_Hans', 'zh-Hant': 'zh_Hant', 'fil': 'fil'}.get(code, code.replace('-', '_'))
    if code in ('zh-Hans', 'zh-Hant', 'ja'): return '%d年%d月' % (y, m)
    if code == 'ko': return '%d년 %d월' % (y, m)
    name = get_month_names('wide', context='stand-alone', locale=loc)[m]
    s = '%s %d' % (name, y)
    if code in ('fa', 'ar', 'ur', 'he'): s = '%d %s' % (y, name) if False else s
    return s.upper() if code not in ('ar','fa','ur','he','hi','bn','mr','te','ta','gu','kn','pa','th','am') else s

def sticker(lang, version, ym, domain, size=1200):
    """Master seal by David (2026-12-05): scalloped white seal, AGENTIC SHOPPING arc, shield with green cart,
    outlined pill with VERSION / number / month, green VERIFICATION arc, black tagline arc, green AI line."""
    code, ename, sc, rtl, top, ribbon, tag, via, vword = lang
    C = 600
    p = []
    p.append('<path fill="#FFFFFF" stroke="#DDE2EA" stroke-width="3" d="%s"/>' % scallop(C, C, 596, 10, 64))
    p.append('<circle cx="600" cy="561" r="528" fill="none" stroke="%s" stroke-width="3" stroke-dasharray="6 7"/>' % NAVY)
    g, _ = arc_text(top, sc, 82, C, 561, 422, 'top', NAVY, 800, rtl, maxdeg=134, track=0.09, label=code + ' top'); p.append(g)
    p.append(shield(C, 179, 214, 250))
    # pill
    p.append('<rect x="253" y="440" width="694" height="366" rx="96" fill="#fff" stroke="%s" stroke-width="4"/>' % NAVY)
    g, _, _ = text_line(vword, sc, 66, C, 535, NAVY, 700, rtl, 420, 0.06, code + ' ver'); p.append(g)
    g, _, _ = text_line(version, 'latn', 172, C, 690, NAVY, 800, False, 400, 0.0, code + ' num'); p.append(g)
    p.append('<path d="M%d 712 H%d" stroke="%s" stroke-width="3"/>' % (C - 200, C + 200, NAVY))
    g, _, _ = text_line(months(code, ym), sc, 58, C, 776, NAVY, 700, rtl, 400, 0.05, code + ' month'); p.append(g)
    # green VERIFICATION arc, black tagline arc
    g, _ = arc_text(ribbon, sc, 100, C, 410, 562, 'bottom', GREEN, 800, rtl, maxdeg=80, track=0.1, label=code + ' ribbon'); p.append(g)
    if sc in ('latn', 'cyrl'): tag = tag.upper().rstrip('.')
    g, _ = arc_text(tag, sc, 46, C, 510, 536, 'bottom', '#111111', 700, rtl, maxdeg=78, track=0.07, label=code + ' tag'); p.append(g)
    # green AI VERIFICATION VIA + lowercase domain, one visual line on the outer bottom arc
    via_t = via.upper() if sc in ('latn', 'cyrl') else via
    segs = [(via_t, sc, True), ('\u00a0', 'latn', False), ('www.' + domain, 'latn', False)]
    if rtl: segs = segs[::-1]
    rb = 633; size_b = 56
    def measure(sz):
        return [(shape(t, s_, sz, 600, rtl and s_ == sc, 0.03, code + ' via')) + (t,) for t, s_, isv in segs]
    parts = measure(size_b); W = sum(x[1] for x in parts)
    maxw = math.radians(84) * rb
    if W > maxw:
        size_b *= maxw / W; parts = measure(size_b); W = sum(x[1] for x in parts)
    off = 0; out = []
    for gg, ww, t in parts:
        for f, gid, x, yo, s_, adv in gg:
            d = glyph_path(f, gid)
            if not d: continue
            mid = off + x + adv / 2 - W / 2; th = math.pi / 2 - mid / rb
            px, py = C + rb * math.cos(th), 502 + rb * math.sin(th)
            out.append('<path transform="translate(%.2f %.2f) rotate(%.3f) translate(%.2f %.2f) scale(%.4f %.4f)" d="%s"/>' % (px, py, math.degrees(th) - 90, -adv / 2, -yo, s_, -s_, d))
        off += ww
    p.append('<g fill="%s">%s</g>' % (GREEN, ''.join(out)))
    body = ''.join(p)
    meta = '<title>SACP %s verification stamp (%s)</title><desc>Agentic shopping verification, SACP version %s, issued %s. Verify at https://%s/verify/</desc>' % (version, ename, version, ym, domain)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="%d" height="%d" role="img" lang="%s">%s%s</svg>'
            % (size, size, code, meta, body))

def banner(lang, version, ym, domain, w=1200, h=400):
    code, ename, sc, rtl, top, ribbon, tag, via, vword = lang
    st = sticker(lang, version, ym, domain)
    inner = st[st.index('</desc>') + 7:-6]
    p = ['<rect width="%d" height="%d" fill="%s"/>' % (w, h, WHITE),
         '<rect x="2" y="2" width="%d" height="%d" rx="%d" fill="none" stroke="%s" stroke-width="4"/>' % (w - 4, h - 4, min(24, h // 6), NAVY)]
    if h >= 200:
        s = (h - 40) / 1200.0; sx = 20 if not rtl else w - 20 - 1200 * s
        p.append('<g transform="translate(%.1f 20) scale(%.4f)">%s</g>' % (sx, s, inner))
        tx0 = 20 + 1200 * s + 40 if not rtl else 40
        tw = w - (1200 * s) - 100
        anc = 'start' if not rtl else 'end'
        ax = tx0 if not rtl else w - 1200 * s - 60
        g, _, _ = text_line(top, sc, 66, ax, 120, NAVY, 800, rtl, tw, 0.03, code + ' b-top', anc); p.append(g)
        g, _, _ = text_line(ribbon, sc, 66, ax, 200, GREEN, 800, rtl, tw, 0.05, code + ' b-rib', anc); p.append(g)
        g, _, _ = text_line(tag, sc, 34, ax, 262, NAVY, 600, rtl, tw, 0, code + ' b-tag', anc); p.append(g)
        line = 'SACP %s · %s' % (version, domain)
        g, lw, _ = text_line(line, 'latn', 32, ax + (44 if not rtl else -44), 330, NAVY, 700, False, tw - 50, 0.02, code + ' b-dom', anc); p.append(g)
        gx = ax + 18 if not rtl else ax - 18
        p.append(globe(gx, 319, 15, GREEN, 3.5))
    else:
        s = (h - 12) / 1200.0; sx = 8 if not rtl else w - 8 - 1200 * s
        p.append('<g transform="translate(%.1f 6) scale(%.4f)">%s</g>' % (sx, s, inner))
        tw = w - 1200 * s - 40
        ax = 8 + 1200 * s + 16 if not rtl else w - 1200 * s - 24
        anc = 'start' if not rtl else 'end'
        line1 = (top + ' · ' + ribbon) if not rtl else (ribbon + ' · ' + top)
        g, _, _ = text_line(line1, sc, 30, ax, 42, NAVY, 800, rtl, tw, 0.02, code + ' s1', anc); p.append(g)
        g, _, _ = text_line('SACP %s · %s' % (version, domain), 'latn', 22, ax, 74, GREEN, 700, False, tw, 0.02, code + ' s2', anc); p.append(g)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img" lang="%s"><title>SACP %s verification banner (%s)</title>%s</svg>'
            % (w, h, w, h, code, version, ename, ''.join(p)))

def master_template():
    """Editable master: live text on paths with placeholders, for design tools. Not used for output."""
    return '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
<!-- SACP stamp master. Placeholders: {{TOP}} {{RIBBON}} {{TAGLINE}} {{VIA}} {{DOMAIN}} {{VERSION_WORD}} {{VERSION}} {{MONTH}}.
     Generated files outline all text with HarfBuzz (art/stamp.py); edit this only in a design tool. -->
<defs><path id="top" d="M132 600 A468 468 0 0 1 1068 600"/><path id="bot" d="M88 600 A512 512 0 0 0 1112 600"/>
<path id="rib" d="M386 657 A406 406 0 0 0 814 657"/></defs>
<circle cx="600" cy="600" r="596" fill="#fff" stroke="#12305A" stroke-width="4"/><circle cx="600" cy="600" r="548" fill="#12305A"/>
<circle cx="600" cy="600" r="438" fill="#fff"/><circle cx="600" cy="600" r="424" fill="none" stroke="#2E9E5B" stroke-width="8"/>
<g font-family="Noto Sans, sans-serif" font-weight="800" fill="#fff" text-anchor="middle">
<text font-size="74" letter-spacing="4"><textPath href="#top" startOffset="50%">{{TOP}}</textPath></text>
<text font-size="46" letter-spacing="2"><textPath href="#bot" startOffset="50%">{{VIA}} \U0001F310 {{DOMAIN}}</textPath></text>
<rect x="330" y="412" width="540" height="232" rx="116" fill="#12305A"/>
<text x="600" y="470" font-size="34" font-weight="700">SACP · {{VERSION_WORD}}</text>
<text x="600" y="582" font-size="128">{{VERSION}}</text>
<text x="600" y="620" font-size="32" font-weight="600" fill="#CFE3F5">{{MONTH}}</text>
<path d="M396 657 A386 386 0 0 0 804 657" fill="none" stroke="#2E9E5B" stroke-width="80" stroke-linecap="round"/>
<text font-size="52" letter-spacing="4"><textPath href="#rib" startOffset="50%">{{RIBBON}}</textPath></text>
<text x="600" y="822" font-size="34" font-weight="600" fill="#12305A">{{TAGLINE}}</text></g></svg>
'''

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--version', required=True); ap.add_argument('--month', required=True)
    ap.add_argument('--domain', default='agentictradestandard.org'); ap.add_argument('--out', required=True)
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    import cairosvg
    man = []
    for lang in L:
        code = lang[0]
        if a.only and code not in a.only.split(','): continue
        d = os.path.join(a.out, code); os.makedirs(d, exist_ok=True)
        base = 'sacp-%s-%s' % (a.version, code)
        files = {}
        s = sticker(lang, a.version, a.month, a.domain)
        open(f'{d}/{base}-sticker.svg', 'w').write(s); files['sticker_svg'] = f'{base}-sticker.svg'
        for px in (1200, 600):
            cairosvg.svg2png(bytestring=s.encode(), write_to=f'{d}/{base}-sticker-{px}.png', output_width=px, output_height=px)
            files['sticker_%d' % px] = f'{base}-sticker-{px}.png'
        for (w, h) in ((1200, 400), (728, 90)):
            b = banner(lang, a.version, a.month, a.domain, w, h)
            open(f'{d}/{base}-banner-{w}x{h}.svg', 'w').write(b)
            cairosvg.svg2png(bytestring=b.encode(), write_to=f'{d}/{base}-banner-{w}x{h}.png', output_width=w, output_height=h)
            files['banner_%dx%d' % (w, h)] = f'{base}-banner-{w}x{h}.png'; files['banner_%dx%d_svg' % (w, h)] = f'{base}-banner-{w}x{h}.svg'
        man.append({'lang': code, 'name': lang[1], 'rtl': bool(lang[3]), 'top32': code in TOP32, 'text': dict(zip(['top', 'ribbon', 'tagline', 'via', 'version_word'], lang[4:])), 'files': files})
        print('done', code, flush=True)
    open(os.path.join(a.out, 'sacp-stamp-master-template.svg'), 'w').write(master_template())
    json.dump({'version': a.version, 'month': a.month, 'domain': a.domain, 'languages': man, 'missing_glyphs': MISSING}, open(os.path.join(a.out, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
    print('MISSING GLYPHS:', MISSING)
