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


def build_promo_small_440x280() -> Image.Image:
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
    icon = Image.open(ICON_128).convert("RGBA").resize((28 * S, 28 * S), Image.Resampling.LANCZOS)
    canvas.paste(icon, (30 * S, 36 * S), icon)

    f_eyebrow = load_font(11 * S, bold=True)
    f_title = load_font(30 * S, bold=True)
    f_sub = load_font(14 * S, bold=False)
    f_meta = load_font(11 * S, bold=False)

    draw.text((66 * S, 43 * S), "FOR GOOGLE DOCS", font=f_eyebrow, fill=(142, 150, 164))

    draw.text((30 * S, 84 * S), "True Docs", font=f_title, fill=(244, 246, 248))
    draw.text((30 * S, 120 * S), "Dark Mode", font=f_title, fill=(138, 180, 248))

    draw.text((30 * S, 170 * S), "Clean dark pages.", font=f_sub, fill=(182, 188, 198))
    draw.text((30 * S, 191 * S), "Real image colors.", font=f_sub, fill=(182, 188, 198))

    # Quiet 4-theme swatch row with clear label (reads as themes, not carousel dots)
    dots = [(30, 31, 34), (24, 30, 39), (19, 20, 24), (0, 0, 0)]
    for i, col in enumerate(dots):
        cx = (30 + i * 16) * S
        cy = 233 * S
        draw.ellipse(
            (cx, cy, cx + 11 * S, cy + 11 * S),
            fill=col,
            outline=(138, 180, 248) if i == 0 else (88, 95, 108),
            width=S,
        )
    draw.text((100 * S, 232 * S), "4 themes", font=f_meta, fill=(150, 157, 170))

    # Right column: Light / Dark split Google Docs sheet bleeding off right/bottom
    px, py = 224 * S, 24 * S
    pw, ph = 236 * S, 268 * S
    split_x = 332 * S  # Dead-center of the chart card and middle yellow bar

    # Soft matte shadow under the document sheet for crisp separation
    shadow_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    for step in range(8, 0, -1):
        alpha = int(16 * (9 - step) / 8)
        pad = step * 2 * S
        sd.rounded_rectangle(
            (px - pad, py - pad // 2, px + pw + pad, py + ph + pad),
            radius=(12 + step) * S,
            fill=(0, 0, 0, alpha),
        )
    canvas = Image.alpha_composite(canvas.convert("RGBA"), shadow_layer).convert("RGB")
    draw = ImageDraw.Draw(canvas)

    def render_doc_card(dark: bool) -> Image.Image:
        card = Image.new("RGB", (pw, ph), (31, 33, 37) if dark else (255, 255, 255))
        cd = ImageDraw.Draw(card)

        # Top Google Docs chrome + toolbar pill
        chrome_bg = (22, 23, 27) if dark else (249, 251, 253)
        cd.rectangle((0, 0, pw, 40 * S), fill=chrome_bg)
        tb_bg = (39, 42, 48) if dark else (237, 242, 250)
        cd.rounded_rectangle((12 * S, 11 * S, pw - 10 * S, 29 * S), radius=9 * S, fill=tb_bg)

        # Varied minimalist toolbar controls (looks like Docs toolbar, not identical dashes)
        tb_accent = (138, 180, 248) if dark else (26, 115, 232)
        tb_icon = (138, 144, 156) if dark else (104, 112, 124)
        cd.rounded_rectangle((22 * S, 17 * S, 32 * S, 23 * S), radius=2 * S, fill=tb_accent)
        for bx, bw in [(40, 14), (60, 24), (92, 8), (106, 8), (120, 8), (138, 16), (160, 16)]:
            cd.rounded_rectangle((bx * S, 17 * S, (bx + bw) * S, 23 * S), radius=2 * S, fill=tb_icon)

        # Crisp hairline under toolbar
        line_col = (52, 56, 65) if dark else (226, 231, 238)
        cd.line((0, 40 * S, pw, 40 * S), fill=line_col, width=S)

        # Document title bar
        head_col = (138, 180, 248) if dark else (26, 115, 232)
        cd.rounded_rectangle((20 * S, 58 * S, 148 * S, 68 * S), radius=3 * S, fill=head_col)

        # Body text lines
        text_col = (212, 216, 224) if dark else (68, 71, 70)
        muted_col = (132, 138, 150) if dark else (154, 160, 166)
        for row, (w_bar, col) in enumerate([
            (176, text_col),
            (160, text_col),
            (126, muted_col),
        ]):
            ry = (82 + row * 15) * S
            cd.rounded_rectangle((20 * S, ry, (20 + w_bar) * S, ry + 6 * S), radius=2 * S, fill=col)

        # Embedded colorful chart card (IDENTICAL uninverted colors on both halves)
        img_x, img_y, img_w, img_h = 20 * S, 136 * S, 178 * S, 76 * S
        img_bg = (39, 43, 52) if dark else (243, 246, 251)
        img_border = (58, 63, 75) if dark else (222, 228, 238)
        cd.rounded_rectangle(
            (img_x, img_y, img_x + img_w, img_y + img_h),
            radius=7 * S,
            fill=img_bg,
            outline=img_border,
            width=S,
        )
        # Subtle chart baseline
        base_y = img_y + img_h - 11 * S
        grid_col = (64, 70, 82) if dark else (210, 217, 228)
        cd.line((img_x + 12 * S, base_y, img_x + img_w - 12 * S, base_y), fill=grid_col, width=S)

        # 5 vibrant chart bars (true colors preserved across light & dark)
        bars = [
            (18, 30, (66, 133, 244)),   # Google Blue
            (48, 44, (52, 168, 83)),    # Google Green
            (78, 36, (251, 188, 4)),    # Google Yellow
            (108, 48, (234, 67, 53)),   # Google Red
            (138, 38, (161, 66, 244)),  # Purple
        ]
        for bx_off, bh, bcol in bars:
            bx0 = img_x + bx_off * S
            by0 = base_y - bh * S
            cd.rounded_rectangle((bx0, by0, bx0 + 20 * S, base_y - S), radius=3 * S, fill=bcol)

        # Bottom text lines
        for row, w_bar in enumerate([168, 142]):
            ry = (226 + row * 15) * S
            cd.rounded_rectangle((20 * S, ry, (20 + w_bar) * S, ry + 6 * S), radius=2 * S, fill=text_col)

        return card

    light_card = render_doc_card(False)
    dark_card = render_doc_card(True)

    # Combine left (Light) + right (Dark) onto one rounded card
    combined = Image.new("RGB", (pw, ph), (31, 33, 37))
    local_split = split_x - px
    combined.paste(light_card.crop((0, 0, local_split, ph)), (0, 0))
    combined.paste(dark_card.crop((local_split, 0, pw, ph)), (local_split, 0))

    # Crisp outer frame + rounded top-left corner
    draw.rounded_rectangle((px - S, py - S, px + pw + S, py + ph + S), radius=13 * S, outline=(58, 63, 74), width=S)
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw - 1, ph - 1), radius=12 * S, fill=255)
    canvas.paste(combined, (px, py), mask)

    # Crisp vertical split divider line + sleek minimalist slider handle (zero chart overlap)
    draw.line((split_x, py, split_x, H), fill=(138, 180, 248), width=2 * S)
    knob_y = 114 * S
    kr = 9 * S
    draw.ellipse((split_x - kr, knob_y - kr, split_x + kr, knob_y + kr), fill=(22, 24, 29), outline=(138, 180, 248), width=2 * S)
    draw.polygon([(split_x - 5 * S, knob_y), (split_x - 2 * S, knob_y - 3 * S), (split_x - 2 * S, knob_y + 3 * S)], fill=(238, 240, 244))
    draw.polygon([(split_x + 5 * S, knob_y), (split_x + 2 * S, knob_y - 3 * S), (split_x + 2 * S, knob_y + 3 * S)], fill=(238, 240, 244))

    return canvas.resize((440, 280), Image.Resampling.LANCZOS)


def build_promo_marquee_1400x560(editor_src: pathlib.Path) -> Image.Image:
    canvas = make_gradient_bg(1400, 560)
    draw = ImageDraw.Draw(canvas)

    icon = Image.open(ICON_128).convert("RGBA").resize((76, 76), Image.Resampling.LANCZOS)
    canvas.paste(icon, (80, 82), icon)

    f_title = load_font(48, bold=True)
    f_sub = load_font(22, bold=False)
    f_pill = load_font(16, bold=True)

    draw.text((80, 184), "True Docs Dark Mode", font=f_title, fill=TEXT_PRIMARY)
    draw.text((80, 248), "True canvas-level dark mode for Google Docs.", font=f_sub, fill=TEXT_MUTED)
    draw.text((80, 280), "Zero image inversion. Instant switching. 100% local.", font=f_sub, fill=TEXT_MUTED)

    pills = ["4 Themes + OLED", "Auto OS Sync", "Print/PDF Safe", "Open Source"]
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

    ed = Image.open(editor_src).convert("RGB")
    pw, ph = 640, 360
    ed_resized = ed.resize((pw, ph), Image.Resampling.LANCZOS)
    rx, ry = 695, 100
    draw.rounded_rectangle((rx - 3, ry - 3, rx + pw + 3, ry + ph + 3), radius=14, outline=BORDER, width=2)
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw - 1, ph - 1), radius=11, fill=255)
    canvas.paste(ed_resized, (rx, ry), mask)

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
        build_promo_small_440x280(),
        STORE_DIR / "promo-small-440x280.png",
    )
    save_clean_rgb_png(
        build_promo_marquee_1400x560(SCREENSHOTS_DIR / "docs-editor-dark.png"),
        STORE_DIR / "promo-marquee-1400x560.png",
    )


if __name__ == "__main__":
    main()
