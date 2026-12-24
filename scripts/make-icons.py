"""Generate the PWA icons: an open progress ring around a focus dot, in the Dash accent.
Run: python scripts/make-icons.py   (needs Pillow). Writes icons/*.png and icons/favicon.svg.
Colors mirror --card, --accent and --ink-1 in css/style.css."""
from math import cos, radians, sin
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
BG, RING, DOT = "#1c1b19", "#f0924a", "#f1eee9"
SS = 4  # supersampling
START, END = -90, 210  # degrees, clockwise from 3 o'clock
R, WIDTH, DOT_R = 17, 6, 5  # on a 64-unit box


def draw_icon(size, maskable=False):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=BG)  # full bleed, the OS applies the mask
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 15 / 64), fill=BG)
    u = s / 64 * (0.78 if maskable else 1)  # maskable: well inside the 80% safe zone
    c = s / 2

    def disc(x, y, r, fill):
        d.ellipse([x - r, y - r, x + r, y + r], fill=fill)

    outer = (R + WIDTH / 2) * u
    d.arc([c - outer, c - outer, c + outer, c + outer], START, END, fill=RING, width=round(WIDTH * u))
    for a in (START, END):
        disc(c + R * u * cos(radians(a)), c + R * u * sin(radians(a)), WIDTH / 2 * u, RING)
    disc(c, c, DOT_R * u, DOT)
    return img.resize((size, size), Image.LANCZOS)


def svg():
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="15" fill="{BG}"/>
<path d="M32 15A17 17 0 1 1 17.28 23.5" fill="none" stroke="{RING}" stroke-width="{WIDTH}" stroke-linecap="round"/>
<circle cx="32" cy="32" r="{DOT_R}" fill="{DOT}"/>
</svg>
"""


OUT.mkdir(exist_ok=True)
draw_icon(192).save(OUT / "icon-192.png")
draw_icon(512).save(OUT / "icon-512.png")
draw_icon(512, maskable=True).save(OUT / "maskable-512.png")
draw_icon(180, maskable=True).save(OUT / "apple-touch-icon.png")  # iOS rounds it itself; keep full bleed
(OUT / "favicon.svg").write_text(svg(), encoding="utf-8", newline="\n")
print("icons written to", OUT)
