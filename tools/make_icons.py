# Kindlewood app icons: a pine over an ember glow on smoked glass. Needs Pillow.
# Usage: python tools/make_icons.py [out_dir]
import os, sys
from PIL import Image, ImageDraw, ImageFilter

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "public", "icons")

def icon(size, maskable):
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = 0 if maskable else int(S * 0.04)
    r = 0 if maskable else int(S * 0.22)
    d.rounded_rectangle([pad, pad, S - pad, S - pad], r, fill=(20, 15, 11, 255))
    # ember glow
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy, gr = S * 0.5, S * 0.72, S * 0.26
    gd.ellipse([cx - gr, cy - gr * 0.7, cx + gr, cy + gr * 0.7], fill=(255, 140, 40, 150))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.07))
    img = Image.alpha_composite(img, glow)
    d = ImageDraw.Draw(img)
    # content scale: maskable icons keep to the middle 70%
    k = 0.72 if maskable else 0.9
    def P(x, y):
        return (S / 2 + (x - 32) / 64 * S * k, S / 2 + (y - 32) / 64 * S * k)
    d.rectangle([*P(29, 42), *P(35, 54)], fill=(138, 90, 51, 255))
    for pts, col in [
        ([(32, 6), (19, 24), (45, 24)], (111, 186, 98, 255)),
        ([(32, 14), (15, 34), (49, 34)], (95, 174, 90, 255)),
        ([(32, 22), (11, 45), (53, 45)], (78, 150, 76, 255)),
    ]:
        d.polygon([P(*p) for p in pts], fill=col)
    # ember at the foot of the tree
    ex, ey = P(32, 55)
    er = S * k * 0.045
    d.ellipse([ex - er, ey - er, ex + er, ey + er], fill=(255, 181, 74, 255))
    if not maskable:
        # brass hairline
        w = max(2, S // 160)
        d.rounded_rectangle([pad + w, pad + w, S - pad - w, S - pad - w], r - w, outline=(201, 160, 99, 150), width=w)
    return img.resize((size, size), Image.LANCZOS)

for size in (192, 512):
    icon(size, False).save(f"{out}/icon-{size}.png")
    icon(size, True).save(f"{out}/maskable-{size}.png")
icon(180, True).convert("RGB").save(f"{out}/apple-touch-icon.png")
print("ok")
