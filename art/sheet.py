import sys, os, json
from PIL import Image, ImageDraw, ImageFont
out, src, kind = sys.argv[1], sys.argv[2], sys.argv[3]  # kind: sticker | banner | banner728
man = json.load(open(os.path.join(src, 'manifest.json')))
langs = [l for l in man['languages']]
only = sys.argv[4].split(',') if len(sys.argv) > 4 else None
if only: langs = [l for l in langs if l['lang'] in only]
key = {'sticker': 'sticker_600', 'banner': 'banner_1200x400', 'banner728': 'banner_728x90'}[kind]
tw, th = {'sticker': (300, 300), 'banner': (600, 200), 'banner728': (728, 90)}[kind]
cols = {'sticker': 6, 'banner': 3, 'banner728': 2}[kind]
lab = 26
rows = (len(langs) + cols - 1) // cols
img = Image.new('RGB', (cols * (tw + 20) + 20, rows * (th + lab + 20) + 70), 'white')
d = ImageDraw.Draw(img)
fnt = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18) if os.path.exists('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') else ImageFont.load_default()
d.text((20, 20), 'SACP %s verification stamp, %s, %d languages (%s)' % (man['version'], man['month'], len(langs), kind), fill='#12305A', font=fnt)
for i, l in enumerate(langs):
    r, c = divmod(i, cols)
    x, y = 20 + c * (tw + 20), 60 + r * (th + lab + 20)
    im = Image.open(os.path.join(src, l['lang'], l['files'][key])).convert('RGBA')
    im.thumbnail((tw, th))
    img.paste(im, (x, y + lab), im)
    d.text((x, y), '%d. %s (%s)%s' % (i + 1, l['name'], l['lang'], '' if l['top32'] else ' +extra'), fill='#12305A', font=fnt)
img.save(out)
print(out, img.size)
