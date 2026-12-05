"""Generate the PWA icons (original design: three rounded bars on a dark square).
Run: python scripts/make-icons.py   (needs Pillow). Writes icons/*.png and icons/favicon.svg."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
BG = (19, 20, 17)  # #131411
BARS = [("#2563eb", 0.55), ("#16a34a", 0.80), ("#d97706", 0.38)]  # blue, green, amber heights (fraction of art box)
SS = 4  # supersampling


def draw_icon(size, maskable=False):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=BG + (255,))  # full bleed, the OS applies the mask
        art = 0.56  # art box as a fraction of the icon; well inside the 80% safe zone
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=BG + (255,))
        art = 0.62
    box = s * art
    x0 = (s - box) / 2
    y0 = (s - box) / 2
    bar_w = box * 0.24
    gap = (box - 3 * bar_w) / 2
    for i, (color, h) in enumerate(BARS):
        bh = box * h
        x = x0 + i * (bar_w + gap)
        d.rounded_rectangle([x, y0 + box - bh, x + bar_w, y0 + box], radius=bar_w / 2, fill=color)
    return img.resize((size, size), Image.LANCZOS)


def svg():
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
             '<rect width="64" height="64" rx="14" fill="#131411"/>']
    box, x0, y0 = 40, 12, 12
    bar_w = box * 0.24
    gap = (box - 3 * bar_w) / 2
    for i, (color, h) in enumerate(BARS):
        bh = box * h
        parts.append(f'<rect x="{x0 + i * (bar_w + gap):.2f}" y="{y0 + box - bh:.2f}" width="{bar_w:.2f}" height="{bh:.2f}" rx="{bar_w / 2:.2f}" fill="{color}"/>')
    parts.append("</svg>")
    return "\n".join(parts) + "\n"


OUT.mkdir(exist_ok=True)
draw_icon(192).save(OUT / "icon-192.png")
draw_icon(512).save(OUT / "icon-512.png")
draw_icon(512, maskable=True).save(OUT / "maskable-512.png")
draw_icon(180, maskable=True).save(OUT / "apple-touch-icon.png")  # iOS rounds it itself; keep full bleed
(OUT / "favicon.svg").write_text(svg(), encoding="utf-8")
print("icons written to", OUT)
