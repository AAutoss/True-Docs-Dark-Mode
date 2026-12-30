#!/usr/bin/env python3
"""Generate Chrome Web Store screenshots (1280x800) and promo tiles (440x280, 1400x560).

All outputs are 24-bit RGB PNGs (no alpha channel) with all non-critical PNG metadata
chunks stripped, matching Chrome Web Store Developer Dashboard requirements.
"""

import io
import pathlib
import struct
from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
SCREENSHOTS_DIR = ROOT_DIR / "docs" / "screenshots"
STORE_DIR = ROOT_DIR / "docs" / "store"
ICON_128 = ROOT_DIR / "extension" / "icons" / "icon128.png"
E2E_POPUP = ROOT_DIR / "dist" / "e2e-screenshots" / "06-popup-ui.png"

BG_DARK = (15, 17, 21)          # #0f1115
BG_CARD = (26, 28, 33)          # #1a1c21
BG_ELEV = (37, 39, 44)          # #25272c
BORDER = (58, 62, 71)           # #3a3e47
TEXT_PRIMARY = (234, 236, 240)  # #eaecef
TEXT_MUTED = (154, 160, 166)    # #9aa0a6
ACCENT = (138, 180, 248)        # #8ab4f8
ACCENT_BG = (28, 42, 64)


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
    buf = io.BytesIO()
    im.convert("RGB").save(buf, format="PNG", optimize=True)
    raw = buf.getvalue()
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
    print(f"Wrote {out_path.relative_to(ROOT_DIR)} ({im.size[0]}x{im.size[1]}, {len(out)} bytes)")


def make_gradient_bg(w: int, h: int) -> Image.Image:
    im = Image.new("RGB", (w, h), BG_DARK)
    draw = ImageDraw.Draw(im)
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(14 + 8 * t)
        g = int(16 + 8 * t)
        b = int(22 + 9 * t)
        draw.line((0, y, w, y), fill=(r, g, b))
    return im


def crop_popup_card(src_path: pathlib.Path) -> Image.Image:
    im = Image.open(src_path).convert("RGB")
    w, h = im.size
    crop_w = min(280, w)
    last_y = h - 1
    while last_y > 200:
        row_non_bg = any(im.getpixel((x, last_y)) != (19, 20, 23) for x in range(10, crop_w - 10))
        if row_non_bg:
            break
        last_y -= 1
    crop_h = min(h, last_y + 18)
    return im.crop((0, 0, crop_w, crop_h))


def build_framed_showcase_1280x800(
    src_path: pathlib.Path,
    headline: str,
    subtitle: str,
    pills: list[str],
) -> Image.Image:
    canvas = make_gradient_bg(1280, 800)
    draw = ImageDraw.Draw(canvas)

    f_title = load_font(40, bold=True)
    f_sub = load_font(20, bold=False)
    f_pill = load_font(15, bold=True)

    tw = draw.textlength(headline, font=f_title)
    draw.text(((1280 - tw) / 2, 26), headline, font=f_title, fill=TEXT_PRIMARY)

    sw = draw.textlength(subtitle, font=f_sub)
    draw.text(((1280 - sw) / 2, 78), subtitle, font=f_sub, fill=TEXT_MUTED)

    # Centered accent pills
    pill_widths = [int(draw.textlength(p, font=f_pill)) + 28 for p in pills]
    gap = 12
    total_w = sum(pill_widths) + gap * (len(pills) - 1)
    px = (1280 - total_w) // 2
    for label, bw in zip(pills, pill_widths):
        draw.rounded_rectangle((px, 118, px + bw, 150), radius=16, fill=ACCENT_BG, outline=ACCENT, width=1)
        draw.text((px + 14, 125), label, font=f_pill, fill=ACCENT)
        px += bw + gap

    # Framed screenshot card (16:9 exact fit -> 1056x594 centered at bottom)
    src = Image.open(src_path).convert("RGB")
    fw, fh = 1056, 594
    resized = src.resize((fw, fh), Image.Resampling.LANCZOS)
    fx, fy = (1280 - fw) // 2, 174

    # Outer subtle frame border + rounded mask
    draw.rounded_rectangle((fx - 3, fy - 3, fx + fw + 3, fy + fh + 3), radius=14, fill=BG_CARD, outline=BORDER, width=2)
    mask = Image.new("L", (fw, fh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, fw - 1, fh - 1), radius=11, fill=255)
    canvas.paste(resized, (fx, fy), mask)

    return canvas


def build_popup_showcase_1280x800(popup_im: Image.Image) -> Image.Image:
    canvas = make_gradient_bg(1280, 800)
    draw = ImageDraw.Draw(canvas)

    draw.rounded_rectangle((740, 104, 1170, 696), radius=24, fill=BG_CARD, outline=BORDER, width=1)

    icon = Image.open(ICON_128).convert("RGBA").resize((72, 72), Image.Resampling.LANCZOS)
    canvas.paste(icon, (110, 140), icon)

    f_title = load_font(44, bold=True)
    f_sub = load_font(22, bold=False)
    f_item = load_font(20, bold=False)
    f_pill = load_font(16, bold=True)

    draw.text((110, 236), "True Docs Dark Mode", font=f_title, fill=TEXT_PRIMARY)
    draw.text((110, 296), "4 Surface Themes + Auto OS Theme Sync", font=f_sub, fill=TEXT_MUTED)

    bullets = [
        "Charcoal, Slate, Midnight & true OLED Black (#000)",
        "Auto mode follows OS dark and light theme",
        "Preserves photos, charts, diagrams & emojis",
        "Print & Save as PDF safe (auto light reset)",
        "100% local, open-source, storage-only MV3",
    ]
    y = 380
    for b in bullets:
        draw.ellipse((114, y + 8, 124, y + 18), fill=ACCENT)
        draw.text((140, y), b, font=f_item, fill=TEXT_PRIMARY)
        y += 46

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
        draw.rounded_rectangle((px, 632, px + bw, 670), radius=19, fill=BG_ELEV, outline=BORDER, width=1)
        draw.ellipse((px + 12, 643, px + 28, 659), fill=swatch, outline=BORDER, width=1)
        draw.text((px + 36, 641), name, font=f_pill, fill=TEXT_PRIMARY)
        px += bw + 12

    pw, ph = popup_im.size
    scale = min(360 / pw, 520 / ph)
    nw, nh = round(pw * scale), round(ph * scale)
    pop_scaled = popup_im.resize((nw, nh), Image.Resampling.LANCZOS)
    px0 = 740 + (430 - nw) // 2
    py0 = 104 + (592 - nh) // 2
    draw.rounded_rectangle((px0 - 2, py0 - 2, px0 + nw + 2, py0 + nh + 2), radius=14, outline=ACCENT, width=2)
    canvas.paste(pop_scaled, (px0, py0))

    return canvas


def build_promo_small_440x280(light_src: pathlib.Path, dark_src: pathlib.Path) -> Image.Image:
    # Supersample at 2x (880x560) and downsample with LANCZOS for razor-sharp edges
    S = 2
    W, H = 440 * S, 280 * S
    canvas = Image.new("RGB", (W, H), (15, 16, 19))  # #0f1013 matte obsidian
    draw = ImageDraw.Draw(canvas)

    # Barely perceptible vertical matte depth (zero neon/AI glow)
    for y in range(H):
        t = y / max(1, H - 1)
        c = (int(16 - 3 * t), int(17 - 3 * t), int(20 - 3 * t))
        draw.line((0, y, W, y), fill=c)

    # Left column: tight editorial hierarchy anchored cleanly
    icon = Image.open(ICON_128).convert("RGBA").resize((26 * S, 26 * S), Image.Resampling.LANCZOS)
    canvas.paste(icon, (24 * S, 32 * S), icon)

    f_eyebrow = load_font(12 * S, bold=False)
    f_title = load_font(28 * S, bold=True)
    f_sub = load_font(13 * S, bold=False)
    f_meta = load_font(10.5 * S, bold=False)

    draw.text((58 * S, 36 * S), "Google Docs", font=f_eyebrow, fill=(154, 162, 176))

    draw.text((24 * S, 80 * S), "True Docs", font=f_title, fill=(246, 248, 250))
    draw.text((24 * S, 114 * S), "Dark Mode", font=f_title, fill=(138, 180, 248))

    draw.text((24 * S, 164 * S), "Clean dark pages.", font=f_sub, fill=(184, 190, 200))
    draw.text((24 * S, 184 * S), "Real image colors.", font=f_sub, fill=(184, 190, 200))

    # Quiet 4-theme swatch row with clear label
    dots = [(30, 31, 34), (24, 30, 39), (19, 20, 24), (0, 0, 0)]
    for i, col in enumerate(dots):
        cx = (24 + i * 16) * S
        cy = 232 * S
        draw.ellipse(
            (cx, cy, cx + 11 * S, cy + 11 * S),
            fill=col,
            outline=(138, 180, 248) if i == 0 else (92, 99, 112),
            width=S,
        )
    draw.text((94 * S, 231 * S), "4 themes", font=f_meta, fill=(150, 158, 172))

    # Right column: REAL Google Docs window (toolbar + ruler + workspace + page) bleeding off right/bottom
    px, py = 192 * S, 18 * S
    pw, ph = 260 * S, 272 * S
    split_x = 313 * S  # Lands cleanly between "Sunrise Skies:" and "Hot Air Balloons"

    # Soft matte elevation shadow under the real document window
    shadow_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    for step in range(8, 0, -1):
        alpha = int(18 * (9 - step) / 8)
        pad = step * 2 * S
        sd.rounded_rectangle(
            (px - pad, py - pad // 2, px + pw + pad, py + ph + pad),
            radius=(11 + step) * S,
            fill=(0, 0, 0, alpha),
        )
    canvas = Image.alpha_composite(canvas.convert("RGBA"), shadow_layer).convert("RGB")
    draw = ImageDraw.Draw(canvas)

    # Aspect-preserving scale of real Light & Dark Google Docs screenshots (crop x=66..end -> 854x900 for small tile)
    def fit_real_doc(path: pathlib.Path) -> Image.Image:
        src = Image.open(path).convert("RGB")
        src = src.crop((66, 0, src.width, src.height))
        scale = max(pw / src.width, ph / src.height)
        nw, nh = int(round(src.width * scale)), int(round(src.height * scale))
        resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
        return resized.crop((0, 0, pw, ph))

    light_card = fit_real_doc(light_src)
    dark_card = fit_real_doc(dark_src)

    combined = Image.new("RGB", (pw, ph), (31, 33, 37))
    local_split = split_x - px
    combined.paste(light_card.crop((0, 0, local_split, ph)), (0, 0))
    combined.paste(dark_card.crop((local_split, 0, pw, ph)), (local_split, 0))

    # Crisp outer frame + rounded top-left corner
    draw.rounded_rectangle((px - S, py - S, px + pw + S, py + ph + S), radius=11 * S, outline=(62, 67, 78), width=S)
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw - 1, ph - 1), radius=10 * S, fill=255)
    canvas.paste(combined, (px, py), mask)

    # Crisp vertical split divider (high contrast across white page, dark page, and blue sky)
    draw.line((split_x + S, py, split_x + S, H), fill=(18, 20, 24), width=S)
    draw.line((split_x, py, split_x, H), fill=(242, 245, 250), width=int(1.5 * S))
    knob_y = 186 * S
    kr = 8 * S
    draw.ellipse((split_x - kr - S, knob_y - kr - S, split_x + kr + S, knob_y + kr + S), fill=(18, 20, 24))
    draw.ellipse((split_x - kr, knob_y - kr, split_x + kr, knob_y + kr), fill=(24, 26, 31), outline=(242, 245, 250), width=int(1.5 * S))
    draw.polygon([(split_x - 4 * S, knob_y), (split_x - 1.5 * S, knob_y - 2.5 * S), (split_x - 1.5 * S, knob_y + 2.5 * S)], fill=(242, 245, 250))
    draw.polygon([(split_x + 4 * S, knob_y), (split_x + 1.5 * S, knob_y - 2.5 * S), (split_x + 1.5 * S, knob_y + 2.5 * S)], fill=(242, 245, 250))

    return canvas.resize((440, 280), Image.Resampling.LANCZOS)


def build_promo_marquee_1400x560(light_src: pathlib.Path, dark_src: pathlib.Path) -> Image.Image:
    W, H = 1400, 560
    canvas = Image.new("RGB", (W, H), (15, 16, 19))  # #0f1013 matte obsidian
    draw = ImageDraw.Draw(canvas)

    # Barely perceptible vertical matte depth (matches 440x280 tile, zero AI glow)
    for y in range(H):
        t = y / max(1, H - 1)
        draw.line((0, y, W, y), fill=(int(16 - 3 * t), int(17 - 3 * t), int(20 - 3 * t)))

    # Left editorial column
    icon = Image.open(ICON_128).convert("RGBA").resize((46, 46), Image.Resampling.LANCZOS)
    canvas.paste(icon, (68, 70), icon)

    f_eyebrow = load_font(20, bold=False)
    f_title = load_font(62, bold=True)
    f_sub = load_font(22, bold=False)
    f_meta = load_font(16, bold=False)

    draw.text((128, 79), "Google Docs", font=f_eyebrow, fill=(154, 162, 176))
    draw.text((68, 152), "True Docs", font=f_title, fill=(246, 248, 250))
    draw.text((68, 224), "Dark Mode", font=f_title, fill=(138, 180, 248))

    draw.text((68, 326), "Clean dark pages. Real image colors.", font=f_sub, fill=(184, 190, 200))
    draw.text((68, 360), "Instant switching. 100% local.", font=f_sub, fill=(154, 162, 176))

    # Quiet 4-theme swatch row + concise feature metadata (zero pill clutter)
    dots = [(30, 31, 34), (24, 30, 39), (19, 20, 24), (0, 0, 0)]
    for i, col in enumerate(dots):
        cx = 68 + i * 26
        cy = 458
        draw.ellipse(
            (cx, cy, cx + 18, cy + 18),
            fill=col,
            outline=(138, 180, 248) if i == 0 else (92, 99, 112),
            width=2,
        )
    draw.text((184, 456), "4 themes  \u00b7  Auto OS sync  \u00b7  Print safe", font=f_meta, fill=(150, 158, 172))

    # Right hero stage: REAL Google Docs window (toolbar + ruler + workspace + page) bleeding off right/bottom
    px, py = 626, 28
    pw, ph = 794, 548

    src_l = Image.open(light_src).convert("RGB")
    src_d = Image.open(dark_src).convert("RGB")
    scale = max(pw / src_l.width, ph / src_l.height)
    nw, nh = int(round(src_l.width * scale)), int(round(src_l.height * scale))
    light_card = src_l.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, pw, ph))
    dark_card = src_d.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, pw, ph))

    # Exact word space between "Sunrise Skies:" and "Hot Air Balloons" (raw x=877 -> local x=461 in 920px sheet)
    split_x = px + int(round(461 * scale))

    # Soft matte drop shadow
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    for step in range(10, 0, -1):
        pad = step * 3
        sd.rounded_rectangle(
            (px - pad, py - pad // 2, px + pw + pad, py + ph + pad),
            radius=14 + step,
            fill=(0, 0, 0, int(18 * (11 - step) / 10)),
        )
    canvas = Image.alpha_composite(canvas.convert("RGBA"), shadow).convert("RGB")
    draw = ImageDraw.Draw(canvas)

    combined = Image.new("RGB", (pw, ph), (31, 33, 37))
    local_split = split_x - px
    combined.paste(light_card.crop((0, 0, local_split, ph)), (0, 0))
    combined.paste(dark_card.crop((local_split, 0, pw, ph)), (local_split, 0))

    draw.rounded_rectangle((px - 1, py - 1, px + pw + 1, py + ph + 1), radius=15, outline=(62, 67, 78), width=1)
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw - 1, ph - 1), radius=14, fill=255)
    canvas.paste(combined, (px, py), mask)

    # High-contrast vertical split divider + sleek slider handle in open blue sky
    draw.line((split_x + 2, py, split_x + 2, H), fill=(18, 20, 24), width=2)
    draw.line((split_x, py, split_x, H), fill=(242, 245, 250), width=3)
    ky, kr = 446, 16
    draw.ellipse((split_x - kr - 2, ky - kr - 2, split_x + kr + 2, ky + kr + 2), fill=(18, 20, 24))
    draw.ellipse((split_x - kr, ky - kr, split_x + kr, ky + kr), fill=(24, 26, 31), outline=(242, 245, 250), width=3)
    draw.polygon([(split_x - 8, ky), (split_x - 3, ky - 5), (split_x - 3, ky + 5)], fill=(242, 245, 250))
    draw.polygon([(split_x + 8, ky), (split_x + 3, ky - 5), (split_x + 3, ky + 5)], fill=(242, 245, 250))

    return canvas


def main():
    if E2E_POPUP.exists():
        popup_im = crop_popup_card(E2E_POPUP)
        save_clean_rgb_png(popup_im, SCREENSHOTS_DIR / "popup-controls.png")
    else:
        popup_im = Image.open(SCREENSHOTS_DIR / "popup-controls.png").convert("RGB")

    save_clean_rgb_png(
        build_framed_showcase_1280x800(
            SCREENSHOTS_DIR / "docs-editor-dark.png",
            "True Dark Mode for Google Docs",
            "Canvas-level color math keeps photos, charts, and emojis untouched.",
            ["Zero Image Inversion", "Instant Toggle (Alt+Shift+D)", "Print & PDF Safe"],
        ),
        STORE_DIR / "screenshot-editor-1280x800.png",
    )
    save_clean_rgb_png(
        build_framed_showcase_1280x800(
            SCREENSHOTS_DIR / "docs-home-dark.png",
            "Full 2026 Google Docs UI Coverage",
            "Pages, Pageless, Document Tabs, Templates, Rulers & Gemini controls.",
            ["100% Local & Offline", "Storage-Only Permission", "Open Source (Apache 2.0)"],
        ),
        STORE_DIR / "screenshot-home-1280x800.png",
    )
    save_clean_rgb_png(
        build_popup_showcase_1280x800(popup_im),
        STORE_DIR / "screenshot-popup-1280x800.png",
    )
    save_clean_rgb_png(
        build_promo_small_440x280(
            SCREENSHOTS_DIR / "docs-split-light.png",
            SCREENSHOTS_DIR / "docs-split-dark.png",
        ),
        STORE_DIR / "promo-small-440x280.png",
    )
    save_clean_rgb_png(
        build_promo_marquee_1400x560(
            SCREENSHOTS_DIR / "docs-split-light.png",
            SCREENSHOTS_DIR / "docs-split-dark.png",
        ),
        STORE_DIR / "promo-marquee-1400x560.png",
    )


if __name__ == "__main__":
    main()
