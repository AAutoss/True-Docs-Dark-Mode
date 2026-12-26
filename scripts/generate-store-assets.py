#!/usr/bin/env python3
"""Generate Chrome Web Store screenshots (1280x800) and promo tiles (440x280, 1400x560).

All outputs are 24-bit RGB PNGs (no alpha channel) with all non-critical PNG metadata
chunks stripped, matching Chrome Web Store Developer Dashboard requirements.
"""

import pathlib
import struct
from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
SCREENSHOTS_DIR = ROOT_DIR / "docs" / "screenshots"
STORE_DIR = ROOT_DIR / "docs" / "store"
ICON_128 = ROOT_DIR / "extension" / "icons" / "icon128.png"
E2E_POPUP = ROOT_DIR / "dist" / "e2e-screenshots" / "06-popup-ui.png"

BG_DARK = (19, 20, 23)        # #131417
BG_CARD = (30, 31, 34)        # #1e1f22
BG_ELEV = (37, 39, 44)        # #25272c
BORDER = (58, 62, 71)         # #3a3e47
TEXT_PRIMARY = (230, 232, 236)  # #e6e8ec
TEXT_MUTED = (154, 160, 166)    # #9aa0a6
ACCENT = (138, 180, 248)        # #8ab4f8
ACCENT_BG = (32, 46, 68)


def load_font(size: int, bold: bool = False):
    candidates = (
        [
            "segoeuib.ttf",
            "C:/Windows/Fonts/segoeuib.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ]
        if bold
        else [
            "segoeui.ttf",
            "C:/Windows/Fonts/segoeui.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/System/Library/Fonts/Supplemental/Arial.ttf",
        ]
    )
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def save_clean_rgb_png(im: Image.Image, out_path: pathlib.Path):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_path.with_suffix(".tmp.png")
    im.convert("RGB").save(tmp, format="PNG", optimize=True)
    raw = tmp.read_bytes()
    assert raw[:8] == b"\x89PNG\r\n\x1a\n"
    out = bytearray(raw[:8])
    pos = 8
    while pos + 12 <= len(raw):
        ln = struct.unpack(">I", raw[pos : pos + 4])[0]
        ctype = raw[pos + 4 : pos + 8]
        chunk = raw[pos : pos + 12 + ln]
        pos += 12 + ln
        if ctype in (b"IHDR", b"IDAT", b"IEND"):
            out.extend(chunk)
    out_path.write_bytes(out)
    tmp.unlink()
    print(f"Wrote {out_path.relative_to(ROOT_DIR)} ({im.size[0]}x{im.size[1]}, {len(out)} bytes)")


def crop_popup_card(src_path: pathlib.Path) -> Image.Image:
    im = Image.open(src_path).convert("RGB")
    # E2E popup viewport is 320x520 while popup width is 280px; crop tightly to content height
    w, h = im.size
    crop_w = min(280, w)
    # Find last non-background row below footer
    last_y = h - 1
    while last_y > 200:
        row_non_bg = any(im.getpixel((x, last_y)) != BG_DARK for x in range(10, crop_w - 10))
        if row_non_bg:
            break
        last_y -= 1
    crop_h = min(h, last_y + 18)
    return im.crop((0, 0, crop_w, crop_h))


def fit_screenshot_1280x800(src_path: pathlib.Path) -> Image.Image:
    src = Image.open(src_path).convert("RGB")
    # Crop slightly from sides or letterbox cleanly onto #131417 so top/bottom UI stays crisp and uncropped
    canvas = Image.new("RGB", (1280, 800), BG_DARK)
    scale = min(1280 / src.width, 800 / src.height)
    nw, nh = round(src.width * scale), round(src.height * scale)
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((1280 - nw) // 2, (800 - nh) // 2))
    return canvas


def build_popup_showcase_1280x800(popup_im: Image.Image) -> Image.Image:
    canvas = Image.new("RGB", (1280, 800), BG_DARK)
    draw = ImageDraw.Draw(canvas)

    # Subtle accent glow panel on right behind popup
    draw.rounded_rectangle((740, 110, 1170, 690), radius=24, fill=BG_CARD, outline=BORDER, width=1)

    # Left column: icon, headline, feature list
    icon = Image.open(ICON_128).convert("RGBA").resize((72, 72), Image.Resampling.LANCZOS)
    canvas.paste(icon, (110, 145), icon)

    f_title = load_font(44, bold=True)
    f_sub = load_font(22, bold=False)
    f_item = load_font(20, bold=False)
    f_pill = load_font(16, bold=True)

    draw.text((110, 240), "True Docs Dark Mode", font=f_title, fill=TEXT_PRIMARY)
    draw.text((110, 300), "Distortion-free dark mode for Google Docs", font=f_sub, fill=TEXT_MUTED)

    bullets = [
        "4 Surface Themes: Charcoal, Slate, Midnight & OLED",
        "Auto mode follows OS dark and light theme",
        "Preserves photos, charts, diagrams & emojis",
        "Print & Save as PDF safe (auto light reset)",
        "100% local, zero tracking, storage-only MV3",
    ]
    y = 385
    for b in bullets:
        draw.ellipse((114, y + 8, 124, y + 18), fill=ACCENT)
        draw.text((140, y), b, font=f_item, fill=TEXT_PRIMARY)
        y += 46

    # Preset pills along bottom-left
    presets = [
        ("Charcoal", (30, 31, 34)),
        ("Slate", (24, 30, 39)),
        ("Midnight", (19, 20, 24)),
        ("OLED", (0, 0, 0)),
    ]
    px = 110
    for name, swatch in presets:
        tw = int(draw.textlength(name, font=f_pill))
        bw = tw + 44
        draw.rounded_rectangle((px, 635, px + bw, 673), radius=19, fill=BG_ELEV, outline=BORDER, width=1)
        draw.ellipse((px + 12, 646, px + 28, 662), fill=swatch, outline=BORDER, width=1)
        draw.text((px + 36, 644), name, font=f_pill, fill=TEXT_PRIMARY)
        px += bw + 12

    # Right column: scaled popup card (crisp 1.15x)
    pw, ph = popup_im.size
    scale = min(360 / pw, 520 / ph)
    nw, nh = round(pw * scale), round(ph * scale)
    pop_scaled = popup_im.resize((nw, nh), Image.Resampling.LANCZOS)
    px0 = 740 + (430 - nw) // 2
    py0 = 110 + (580 - nh) // 2
    draw.rounded_rectangle((px0 - 2, py0 - 2, px0 + nw + 2, py0 + nh + 2), radius=14, outline=ACCENT, width=2)
    canvas.paste(pop_scaled, (px0, py0))

    return canvas


def build_promo_small_440x280() -> Image.Image:
    canvas = Image.new("RGB", (440, 280), BG_DARK)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((16, 16, 424, 264), radius=18, fill=BG_CARD, outline=BORDER, width=1)

    icon = Image.open(ICON_128).convert("RGBA").resize((68, 68), Image.Resampling.LANCZOS)
    canvas.paste(icon, ((440 - 68) // 2, 42), icon)

    f_title = load_font(24, bold=True)
    f_sub = load_font(14, bold=False)

    title = "True Docs Dark Mode"
    tw = draw.textlength(title, font=f_title)
    draw.text(((440 - tw) / 2, 126), title, font=f_title, fill=TEXT_PRIMARY)

    sub = "Distortion-free dark mode for Google Docs"
    sw = draw.textlength(sub, font=f_sub)
    draw.text(((440 - sw) / 2, 162), sub, font=f_sub, fill=TEXT_MUTED)

    # 4 preset dots
    dots = [(30, 31, 34), (24, 30, 39), (19, 20, 24), (0, 0, 0)]
    start_x = 440 // 2 - 48
    for i, c in enumerate(dots):
        cx = start_x + i * 28
        draw.ellipse((cx, 206, cx + 18, 224), fill=c, outline=ACCENT if i == 0 else BORDER, width=2 if i == 0 else 1)

    return canvas


def build_promo_marquee_1400x560(editor_src: pathlib.Path) -> Image.Image:
    canvas = Image.new("RGB", (1400, 560), BG_DARK)
    draw = ImageDraw.Draw(canvas)

    # Left side copy
    icon = Image.open(ICON_128).convert("RGBA").resize((76, 76), Image.Resampling.LANCZOS)
    canvas.paste(icon, (80, 82), icon)

    f_title = load_font(48, bold=True)
    f_sub = load_font(22, bold=False)
    f_pill = load_font(16, bold=True)

    draw.text((80, 184), "True Docs Dark Mode", font=f_title, fill=TEXT_PRIMARY)
    draw.text((80, 248), "True canvas-level dark mode for Google Docs.", font=f_sub, fill=TEXT_MUTED)
    draw.text((80, 280), "Zero image inversion. Instant switching. 100% local.", font=f_sub, fill=TEXT_MUTED)

    pills = ["4 Themes + OLED", "Auto OS Sync", "Print/PDF Safe", "Zero Tracking"]
    px, py = 80, 355
    for label in pills:
        tw = int(draw.textlength(label, font=f_pill))
        bw = tw + 30
        if px + bw > 640:
            px = 80
            py += 48
        draw.rounded_rectangle((px, py, px + bw, py + 36), radius=18, fill=ACCENT_BG, outline=ACCENT, width=1)
        draw.text((px + 15, py + 8), label, font=f_pill, fill=ACCENT)
        px += bw + 12

    # Right side framed editor preview
    ed = Image.open(editor_src).convert("RGB")
    pw, ph = 640, 360
    ed_resized = ed.resize((pw, ph), Image.Resampling.LANCZOS)
    rx, ry = 695, 100
    draw.rounded_rectangle((rx - 3, ry - 3, rx + pw + 3, ry + ph + 3), radius=14, outline=BORDER, width=2)
    canvas.paste(ed_resized, (rx, ry))

    return canvas


def main():
    if E2E_POPUP.exists():
        popup_im = crop_popup_card(E2E_POPUP)
        save_clean_rgb_png(popup_im, SCREENSHOTS_DIR / "popup-controls.png")
    else:
        popup_im = Image.open(SCREENSHOTS_DIR / "popup-controls.png").convert("RGB")

    save_clean_rgb_png(
        fit_screenshot_1280x800(SCREENSHOTS_DIR / "docs-editor-dark.png"),
        STORE_DIR / "screenshot-editor-1280x800.png",
    )
    save_clean_rgb_png(
        fit_screenshot_1280x800(SCREENSHOTS_DIR / "docs-home-dark.png"),
        STORE_DIR / "screenshot-home-1280x800.png",
    )
    save_clean_rgb_png(
        build_popup_showcase_1280x800(popup_im),
        STORE_DIR / "screenshot-popup-1280x800.png",
    )
    save_clean_rgb_png(
        build_promo_small_440x280(),
        STORE_DIR / "promo-small-440x280.png",
    )
    save_clean_rgb_png(
        build_promo_marquee_1400x560(SCREENSHOTS_DIR / "docs-editor-dark.png"),
        STORE_DIR / "promo-marquee-1400x560.png",
    )


if __name__ == "__main__":
    main()
