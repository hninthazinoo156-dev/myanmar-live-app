#!/usr/bin/env python3
"""Generate binary image assets by drawing the Myanmar Live logo.

The GitHub repository stores only text files, so launcher icons, splash
screens and store graphics are drawn here with Pillow (dark green badge,
red live pulse, gold "2D LIVE" — same motif as www/assets/logo.svg).
The GitHub Actions workflow runs this before building; run it manually
after cloning if you build locally:

    pip install pillow
    python3 scripts/prepare-assets.py
"""

import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GREEN = (6, 40, 28)         # #06281C
GREEN_DARK = (4, 21, 14)    # #04150E
GREEN_LIGHT = (11, 77, 51)  # #0B4D33
GOLD = (201, 150, 46)       # #C9962E
GOLD_LIGHT = (246, 214, 124)  # #F6D67C
CREAM = (253, 248, 236)     # #FDF8EC
RED = (230, 57, 70)         # #E63946
SS = 4  # supersampling factor for smooth edges

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]


def font(size_px):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size_px)
    return ImageFont.load_default()


def draw_logo(size):
    """Draw the logo badge at `size`x`size` (RGBA, transparent corners)."""
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    u = s / 512.0  # design units (matches logo.svg viewBox)

    def box(x0, y0, x1, y1):
        return [x0 * u, y0 * u, x1 * u, y1 * u]

    # badge with vertical dark-green gradient
    badge = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    bd = ImageDraw.Draw(badge)
    for y in range(s):
        t = y / max(s - 1, 1)
        col = tuple(int(GREEN_LIGHT[i] + (GREEN_DARK[i] - GREEN_LIGHT[i]) * t)
                    for i in range(3)) + (255,)
        bd.line([(0, y), (s, y)], fill=col)
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box(16, 16, 496, 496), radius=108 * u, fill=255)
    img.paste(badge, (0, 0), mask)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(box(16, 16, 496, 496), radius=108 * u,
                        outline=GOLD + (255,), width=max(2, int(10 * u)))

    # live pulse: red dot with fading rings
    cx, cy = 256, 150
    for r, alpha, w in [(70, 72, 8), (46, 140, 10)]:
        d.ellipse(box(cx - r, cy - r, cx + r, cy + r),
                  outline=RED + (alpha,), width=max(2, int(w * u)))
    d.ellipse(box(cx - 26, cy - 26, cx + 26, cy + 26), fill=RED + (255,))

    # "2D" in gold, "LIVE" in cream (letterspaced)
    d.text((256 * u, 310 * u), "2D", font=font(int(190 * u)),
           fill=GOLD_LIGHT + (255,), anchor="mm")
    live = "L I V E"
    d.text((256 * u, 432 * u), live, font=font(int(46 * u)),
           fill=CREAM + (255,), anchor="mm")

    return img.resize((size, size), Image.LANCZOS)


def save(img, *parts):
    path = os.path.join(ROOT, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print("wrote", os.path.relpath(path, ROOT), img.size, img.mode)


def round_icon(logo, size):
    img = logo.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size, size), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def foreground(logo, size):
    # Adaptive-icon foreground: logo centered in the safe zone (~66%).
    inner = int(size * 0.66)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    small = logo.resize((inner, inner), Image.LANCZOS)
    out.paste(small, ((size - inner) // 2, (size - inner) // 2), small)
    return out


def splash(logo, width, height):
    out = Image.new("RGBA", (width, height), GREEN + (255,))
    side = int(min(width, height) * 0.45)
    badge = logo.resize((side, side), Image.LANCZOS)
    out.paste(badge, ((width - side) // 2, (height - side) // 2), badge)
    return out.convert("RGB")


def main():
    logo = draw_logo(1024)
    res = os.path.join("android", "app", "src", "main", "res")

    densities = {
        "mdpi": (48, 108),
        "hdpi": (72, 162),
        "xhdpi": (96, 216),
        "xxhdpi": (144, 324),
        "xxxhdpi": (192, 432),
    }
    for name, (icon, fg) in densities.items():
        folder = os.path.join(res, f"mipmap-{name}")
        save(logo.resize((icon, icon), Image.LANCZOS), folder, "ic_launcher.png")
        save(round_icon(logo, icon), folder, "ic_launcher_round.png")
        save(foreground(logo, fg), folder, "ic_launcher_foreground.png")

    splashes = {
        "drawable": (480, 320),
        "drawable-land-mdpi": (480, 320),
        "drawable-land-hdpi": (800, 480),
        "drawable-land-xhdpi": (1280, 720),
        "drawable-land-xxhdpi": (1600, 960),
        "drawable-land-xxxhdpi": (1920, 1280),
        "drawable-port-mdpi": (320, 480),
        "drawable-port-hdpi": (480, 800),
        "drawable-port-xhdpi": (720, 1280),
        "drawable-port-xxhdpi": (960, 1600),
        "drawable-port-xxxhdpi": (1280, 1920),
    }
    for folder, (w, h) in splashes.items():
        save(splash(logo, w, h), res, folder, "splash.png")

    save(logo.resize((512, 512), Image.LANCZOS), "store-assets", "icon-512.png")
    save(splash(logo, 1024, 500), "store-assets", "feature-graphic-1024x500.png")
    print("done")


if __name__ == "__main__":
    main()
