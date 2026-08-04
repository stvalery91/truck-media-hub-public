#!/usr/bin/env python3
"""Generate Truck Media Hub app icons from refer/image.jpg (TMH mark)."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "refer" / "image.jpg"
OUT_DIR = ROOT / "src-tauri" / "icons"
MASTER = ROOT / "refer" / "app-icon-master.png"

# Tauri / Windows sizes
PNG_SIZES = {
    "32x32.png": 32,
    "128x128.png": 128,
    "128x128@2x.png": 256,
    "icon.png": 512,
    "Square30x30Logo.png": 30,
    "Square44x44Logo.png": 44,
    "Square71x71Logo.png": 71,
    "Square89x89Logo.png": 89,
    "Square107x107Logo.png": 107,
    "Square142x142Logo.png": 142,
    "Square150x150Logo.png": 150,
    "Square284x284Logo.png": 284,
    "Square310x310Logo.png": 310,
    "StoreLogo.png": 50,
}

ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]


def crop_logo_square(im: Image.Image) -> Image.Image:
    """Center-crop to square around the TMH badge (logo is mid-frame)."""
    w, h = im.size
    # Logo sits in middle third vertically; crop square using width as side if possible
    side = min(w, h)
    left = (w - side) // 2
    # Bias crop slightly upward to keep badge centered (more black below in ref)
    top = max(0, (h - side) // 2 - int(h * 0.04))
    if top + side > h:
        top = h - side
    return im.crop((left, top, left + side, top + side))


def polish(im: Image.Image, size: int = 1024) -> Image.Image:
    """Upscale, contrast/color, soft neon glow for a premium app icon."""
    im = im.convert("RGB")
    im = im.resize((size, size), Image.Resampling.LANCZOS)
    im = ImageEnhance.Contrast(im).enhance(1.12)
    im = ImageEnhance.Color(im).enhance(1.18)
    im = ImageEnhance.Sharpness(im).enhance(1.35)
    # Soft outer glow: blur bright parts onto deep black
    rgba = im.convert("RGBA")
    glow = rgba.filter(ImageFilter.GaussianBlur(radius=max(2, size // 80)))
    base = Image.new("RGBA", (size, size), (8, 9, 12, 255))
    # Screen-like mix of glow under sharp icon
    mixed = Image.blend(base, glow, 0.45)
    out = Image.alpha_composite(mixed, rgba)
    return out.convert("RGB")


def draw_vector_icon(size: int = 1024) -> Image.Image:
    """
    Fallback / companion: clean geometric TMH mark matching reference style
    (red→orange gradient, rounded square ring, black field).
    """
    im = Image.new("RGBA", (size, size), (10, 12, 16, 255))
    draw = ImageDraw.Draw(im)

    # Margins ~12% for taskbar readability
    m = int(size * 0.11)
    x0, y0, x1, y1 = m, m, size - m, size - m
    radius = int(size * 0.18)
    stroke = max(2, int(size * 0.028))

    def grad_color(t: float) -> tuple[int, int, int]:
        # red (#ff2a1a) → orange (#ff9a1a)
        t = max(0.0, min(1.0, t))
        r = int(255)
        g = int(42 + (154 - 42) * t)
        b = int(26 + (26 - 26) * t)
        return (r, g, b)

    # Rounded rect ring via many thin arcs approximation
    # Draw filled black inner, then ring as gradient samples on outline
    pad = stroke // 2
    # Outer rounded rect mask
    mask = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([x0, y0, x1, y1], radius=radius, outline=255, width=stroke)

    # Paint gradient along horizontal for ring pixels
    ring = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = ring.load()
    mp = mask.load()
    for y in range(size):
        for x in range(size):
            if mp[x, y] > 0:
                t = (x - x0) / max(1, (x1 - x0))
                r, g, b = grad_color(t)
                px[x, y] = (r, g, b, 255)

    im = Image.alpha_composite(im, ring)

    # TMH letterforms as simple block geometry (readable at 32px)
    # Layout: T | M | H in monogram with shared middle stem of M
    draw = ImageDraw.Draw(im)
    # Bounding box for letters
    lx0 = int(size * 0.22)
    lx1 = int(size * 0.78)
    ly0 = int(size * 0.32)
    ly1 = int(size * 0.70)
    box_w = lx1 - lx0
    box_h = ly1 - ly0
    third = box_w / 3
    thick = max(3, int(size * 0.075))
    # slightly thinner for M middle

    def fill_grad_rect(x, y, w, h):
        for i in range(max(1, int(w))):
            t = ((x + i) - lx0) / max(1, box_w)
            c = grad_color(t)
            draw.rectangle([x + i, y, x + i, y + h - 1], fill=c + (255,))

    # --- T ---
    tw = third * 0.92
    tx = lx0
    fill_grad_rect(tx, ly0, tw, thick)  # top bar
    stem_x = tx + (tw - thick) / 2
    fill_grad_rect(stem_x, ly0, thick, box_h)

    # --- M ---
    mx = lx0 + third
    mw = third * 0.95
    fill_grad_rect(mx, ly0, thick, box_h)  # left
    fill_grad_rect(mx + mw - thick, ly0, thick, box_h)  # right
    # diagonal peaks of M (two legs to center)
    mid_x = mx + mw / 2
    mid_y = ly0 + box_h * 0.55
    for i in range(int(box_h * 0.55)):
        t = i / max(1, box_h * 0.55)
        # left diagonal
        x = mid_x - (mw / 2 - thick) * (1 - t) - thick / 2
        fill_grad_rect(x, ly0 + i, thick * 0.85, 2)
        # right diagonal
        x2 = mid_x + (mw / 2 - thick) * (1 - t) - thick / 2
        fill_grad_rect(x2, ly0 + i, thick * 0.85, 2)

    # --- H ---
    hx = lx0 + 2 * third
    hw = third * 0.92
    fill_grad_rect(hx, ly0, thick, box_h)
    fill_grad_rect(hx + hw - thick, ly0, thick, box_h)
    bar_y = ly0 + (box_h - thick) / 2
    fill_grad_rect(hx, bar_y, hw, thick)

    # Soft glow: composite blurred copy of colored parts
    glow = im.filter(ImageFilter.GaussianBlur(radius=size * 0.012))
    base = Image.new("RGBA", (size, size), (10, 12, 16, 255))
    out = Image.blend(base, glow, 0.35)
    out = Image.alpha_composite(out, im)
    return out.convert("RGB")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    if REF.exists():
        raw = Image.open(REF)
        cropped = crop_logo_square(raw)
        master = polish(cropped, 1024)
        print(f"Using reference crop from {REF}")
    else:
        master = draw_vector_icon(1024)
        print("Reference missing — vector fallback")

    # Also save a pure vector companion for comparison
    vector = draw_vector_icon(1024)
    vector_path = ROOT / "refer" / "app-icon-vector.png"
    vector.save(vector_path, "PNG")
    print(f"Wrote {vector_path}")

    # Prefer reference polish as master if it's strong; blend slightly with vector? No — use ref
    master.save(MASTER, "PNG", optimize=True)
    print(f"Master: {MASTER}")

    # Export PNGs
    for name, s in PNG_SIZES.items():
        path = OUT_DIR / name
        img = master.resize((s, s), Image.Resampling.LANCZOS)
        img.save(path, "PNG", optimize=True)
        print(f"  {name} ({s})")

    # ICO multi-size (Pillow embeds listed sizes from the largest)
    ico_path = OUT_DIR / "icon.ico"
    ico_imgs = []
    for s in sorted(ICO_SIZES):
        ico_imgs.append(master.resize((s, s), Image.Resampling.LANCZOS))
    ico_imgs[-1].save(
        ico_path,
        format="ICO",
        sizes=[(im.width, im.height) for im in ico_imgs],
        append_images=ico_imgs[:-1],
    )
    print(f"  icon.ico sizes={ICO_SIZES}")

    # Windows: icon.icns unused; keep existing file if present
    print("Note: icon.icns not regenerated on Windows (macOS only).")
    print("Done.")


if __name__ == "__main__":
    main()
