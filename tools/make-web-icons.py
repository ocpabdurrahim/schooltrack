#!/usr/bin/env python
"""
The website's icons, drawn from the SAME mortarboard as the Android launcher.

The phone app and the installed website end up side by side on a home screen,
so they had better be the same mark. The glyph here is a transcription of
android/app/src/main/res/drawable/ic_launcher_foreground.xml, in that file's
108-unit viewport, on the green from values/colors.xml -- one source, two
platforms, no redrawing by eye.

    python -I tools/make-web-icons.py

Rerun it if the launcher icon changes. The PNGs are committed, so a normal
build does not need Python.
"""
import io, os
from PIL import Image, ImageDraw

GREEN, WHITE, VIEW, SS = '#0a7d55', '#ffffff', 108.0, 4   # SS = supersample

CAP   = [(54, 30), (78, 42), (54, 54), (30, 42)]
BODY  = [(38, 52), (54, 60), (70, 52), (70, 66)]
CURVE = ((70, 66), (54, 76), (38, 66))                    # quadratic: end,ctrl,end


def quad(p0, c, p1, steps=48):
    """The Q in the original path, sampled -- PIL has no bezier."""
    out = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        out.append((u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0],
                    u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]))
    return out


def draw(size, scale=1.0, radius=0.0):
    """One icon. `scale` grows the glyph about the centre; `radius` rounds the
    corners (0 = full bleed, which is what maskable and iOS both want)."""
    px = size * SS
    img = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if radius > 0:
        d.rounded_rectangle([0, 0, px - 1, px - 1], radius=radius * px, fill=GREEN)
    else:
        d.rectangle([0, 0, px, px], fill=GREEN)

    k = px / VIEW
    def pt(p):
        return ((p[0] - 54) * scale * k + px / 2, (p[1] - 54) * scale * k + px / 2)

    d.polygon([pt(p) for p in CAP], fill=WHITE)
    d.polygon([pt(p) for p in BODY] + [pt(p) for p in quad(*CURVE)], fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '..', 'web', 'public')
os.makedirs(os.path.join(out, 'icons'), exist_ok=True)

# "any": the glyph a little larger, because nothing crops these.
for s in (192, 512):
    draw(s, scale=1.28).save(os.path.join(out, 'icons', f'icon-{s}.png'))
# "maskable": the original proportions, which already sit inside the safe zone
# Android crops to. Scaling up here is exactly how a maskable icon loses its
# edges to a circle mask.
draw(512, scale=1.0).save(os.path.join(out, 'icons', 'icon-maskable-512.png'))
# iOS does not mask, but it does round -- and it puts no background behind a
# transparent icon, so this one is full bleed too.
draw(180, scale=1.28).save(os.path.join(out, 'apple-touch-icon.png'))
draw(32, scale=1.28, radius=0.18).save(os.path.join(out, 'favicon-32.png'))

svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">'
       '<rect width="108" height="108" rx="18" fill="#0a7d55"/>'
       '<path fill="#fff" d="M54,30 L78,42 L54,54 L30,42 Z '
       'M38,52 L54,60 L70,52 L70,66 Q54,76 38,66 Z"/></svg>\n')
io.open(os.path.join(out, 'favicon.svg'), 'w', encoding='utf-8', newline='\n').write(svg)

for f in ('icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
          'apple-touch-icon.png', 'favicon-32.png', 'favicon.svg'):
    p = os.path.join(out, f)
    print(f'  {f:34} {os.path.getsize(p):>7,} bytes')
