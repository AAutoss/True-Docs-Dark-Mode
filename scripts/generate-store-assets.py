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


def make_matte_bg(w: int, h: int) -> Image.Image:
    canvas = Image.new("RGB", (w, h), (15, 16, 19))
    draw = ImageDraw.Draw(canvas)
    for y in range(h):
        t = y / max(1, h - 1)
        draw.line((0, y, w, y), fill=(int(16 - 3 * t), int(17 - 3 * t), int(20 - 3 * t)))
    return canvas


def make_studio_slate_bg(w: int, h: int) -> Image.Image:
    canvas = Image.new("RGB", (w, h), (22, 25, 33))
    draw = ImageDraw.Draw(canvas)
    for y in range(h):
        t = y / max(1, h - 1)
        draw.line((0, y, w, y), fill=(int(28 - 10 * t), int(32 - 12 * t), int(42 - 14 * t)))
    return canvas


def paste_rounded_shadow_card(
    canvas: Image.Image,
    card: Image.Image,
    x: int,
    y: int,
    radius: int = 18,
    outline: tuple[int, int, int] | None = (74, 82, 98),
    shadow_alpha: int = 28,
) -> Image.Image:
    W, H = canvas.size
    pw, ph = card.size
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    for step in range(14, 0, -1):
        pad = step * 3
        a = int(shadow_alpha * (15 - step) / 14)
        sd.rounded_rectangle(
            (x - pad, y - pad // 3 + step * 2, x + pw + pad, y + ph + pad + step * 2),
            radius=radius + step,
            fill=(0, 0, 0, a),
        )
    canvas = Image.alpha_composite(canvas.convert("RGBA"), shadow).convert("RGB")
    draw = ImageDraw.Draw(canvas)
    if outline:
        draw.rounded_rectangle((x - 1, y - 1, x + pw + 1, y + ph + 1), radius=radius + 1, outline=outline, width=1)
    mask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw - 1, ph - 1), radius=radius, fill=255)
    canvas.paste(card, (x, y), mask)
    return canvas


def build_split_showcase_1280x800(light_src: pathlib.Path, dark_src: pathlib.Path) -> Image.Image:
    W, H = 1280, 800
    fw, fh = 1080, 650
    fx, fy = 100, 166

    src_l = Image.open(light_src).convert("RGB")
    src_d = Image.open(dark_src).convert("RGB")
    scale = max(fw / src_l.width, fh / src_l.height)
    nw, nh = int(round(src_l.width * scale)), int(round(src_l.height * scale))
    light_card = src_l.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, fw, fh))
    dark_card = src_d.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, fw, fh))

    # Align split cleanly to the word space between "Sunrise Skies:" and "Hot Air Balloons" (local x=461 in 1124px split sheet)
    local_split = int(round(461 * scale))
    split_x = fx + local_split

    # Dramatic Daylight-to-Night full-height split backdrop
    canvas = Image.new("RGB", (W, H), (14, 16, 21))
    draw = ImageDraw.Draw(canvas)
    for y in range(H):
        t = y / max(1, H - 1)
        draw.line((0, y, split_x, y), fill=(int(240 - 10 * t), int(244 - 10 * t), int(250 - 8 * t)))
        draw.line((split_x, y, W, y), fill=(int(17 - 4 * t), int(19 - 4 * t), int(24 - 4 * t)))

    # Swiss split-axis typography: zero sliced letters!
    f_big = load_font(54, bold=True)
    f_sub = load_font(20, bold=False)

    left_title = "True Docs"
    left_sub = "Standard bright page"
    right_title = "Dark Mode"
    right_sub = "Clean dark UI. Real photo colors."

    ltw = draw.textlength(left_title, font=f_big)
    lsw = draw.textlength(left_sub, font=f_sub)
    draw.text((split_x - 24 - ltw, 32), left_title, font=f_big, fill=(22, 26, 34))
    draw.text((split_x - 24 - lsw, 102), left_sub, font=f_sub, fill=(92, 102, 118))

    draw.text((split_x + 24, 32), right_title, font=f_big, fill=(246, 248, 252))
    draw.text((split_x + 24, 102), right_sub, font=f_sub, fill=(164, 174, 190))

    combined = Image.new("RGB", (fw, fh), (30, 31, 35))
    combined.paste(light_card.crop((0, 0, local_split, fh)), (0, 0))
    combined.paste(dark_card.crop((local_split, 0, fw, fh)), (local_split, 0))
    canvas = paste_rounded_shadow_card(canvas, combined, fx, fy, radius=18, outline=None, shadow_alpha=28)

    # Full-height crisp split divider + sleek slider handle in open sky
    draw = ImageDraw.Draw(canvas)
    draw.line((split_x + 2, 0, split_x + 2, H), fill=(18, 20, 26), width=2)
    draw.line((split_x, 0, split_x, H), fill=(255, 255, 255), width=3)
    ky, kr = 636, 22
    draw.ellipse((split_x - kr - 2, ky - kr - 2, split_x + kr + 2, ky + kr + 2), fill=(18, 20, 26))
    draw.ellipse((split_x - kr, ky - kr, split_x + kr, ky + kr), fill=(22, 25, 32), outline=(255, 255, 255), width=3)
    draw.polygon([(split_x - 10, ky), (split_x - 4, ky - 6), (split_x - 4, ky + 6)], fill=(255, 255, 255))
    draw.polygon([(split_x + 10, ky), (split_x + 4, ky - 6), (split_x + 4, ky + 6)], fill=(255, 255, 255))

    return canvas


def build_editorial_showcase_1280x800(
    src_path: pathlib.Path,
    eyebrow: str,
    title_lines: list[tuple[str, tuple[int, int, int]]],
    body_lines: list[str],
    callouts: list[tuple[str, str]],
    crop_box: tuple[int, int, int, int] | None = None,
) -> Image.Image:
    W, H = 1280, 800
    canvas = make_studio_slate_bg(W, H)
    draw = ImageDraw.Draw(canvas)

    f_eyebrow = load_font(15, bold=True)
    f_h1 = load_font(52, bold=True)
    f_body = load_font(20, bold=False)
    f_item_t = load_font(18, bold=True)
    f_item_s = load_font(15, bold=False)

    draw.text((68, 92), eyebrow, font=f_eyebrow, fill=(138, 180, 248))
    ty = 132
    for text, color in title_lines:
        draw.text((68, ty), text, font=f_h1, fill=color)
        ty += 64

    by = ty + 28
    for line in body_lines:
        draw.text((68, by), line, font=f_body, fill=(178, 186, 200))
        by += 30

    iy = 500
    for title, desc in callouts:
        draw.rounded_rectangle((68, iy + 4, 72, iy + 42), radius=2, fill=(138, 180, 248))
        draw.text((88, iy), title, font=f_item_t, fill=(238, 242, 248))
        draw.text((88, iy + 25), desc, font=f_item_s, fill=(148, 156, 172))
        iy += 74

    # Right stage: huge zoomed-in real UI bleeding cleanly off right & bottom
    src = Image.open(src_path).convert("RGB")
    if crop_box:
        src = src.crop(crop_box)
    # Optional vertical blank-margin tighten (for pages with tall 1in top margin)
    px, py = 496, 42
    pw, ph = 810, 774
    sc = max(pw / src.width, ph / src.height)
    nw, nh = int(round(src.width * sc)), int(round(src.height * sc))
    card = src.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, pw, ph))

    return paste_rounded_shadow_card(canvas, card, px, py, radius=18, outline=(74, 82, 98), shadow_alpha=32)


def build_popup_showcase_1280x800(
    charcoal_src: pathlib.Path,
    slate_src: pathlib.Path,
    oled_src: pathlib.Path,
    popup_im: Image.Image,
) -> Image.Image:
    W, H = 1280, 800
    canvas = make_studio_slate_bg(W, H)
    draw = ImageDraw.Draw(canvas)

    f_eyebrow = load_font(15, bold=True)
    f_h1 = load_font(50, bold=True)
    f_sub = load_font(19, bold=False)
    f_tag = load_font(14, bold=True)

    # Top-left clean editorial header
    draw.text((64, 48), "4 SURFACE THEMES  \u00b7  AUTO OS SYNC", font=f_eyebrow, fill=(138, 180, 248))
    draw.text((64, 78), "Pick your perfect dark.", font=f_h1, fill=(246, 248, 252))
    draw.text((64, 142), "Charcoal, Slate, Midnight & pure OLED Black. Press Alt+Shift+D anytime.", font=f_sub, fill=(168, 176, 192))

    # Main stage: 3-way real theme showcase (Charcoal | Slate | OLED Black) bleeding softly at bottom
    fx, fy, fw, fh = 64, 198, 960, 620
    def prep_theme(path: pathlib.Path) -> Image.Image:
        src = Image.open(path).convert("RGB").crop((265, 44, 1060, 694))
        sc = max(fw / src.width, fh / src.height)
        nw, nh = int(round(src.width * sc)), int(round(src.height * sc))
        return src.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, fw, fh))

    c_im = prep_theme(charcoal_src)
    s_im = prep_theme(slate_src)
    o_im = prep_theme(oled_src)

    t1, t2 = 316, 626
    tri = Image.new("RGB", (fw, fh), (15, 16, 19))
    tri.paste(c_im.crop((0, 0, t1, fh)), (0, 0))
    tri.paste(s_im.crop((t1, 0, t2, fh)), (t1, 0))
    tri.paste(o_im.crop((t2, 0, fw, fh)), (t2, 0))

    td = ImageDraw.Draw(tri)
    td.line((t1, 0, t1, fh), fill=(104, 114, 132), width=2)
    td.line((t2, 0, t2, fh), fill=(104, 114, 132), width=2)

    # Crisp theme labels placed cleanly near top-left of each page area (below ruler, above heading)
    for band_x, label in [(18, "Charcoal"), (t1 + 18, "Slate"), (t2 + 18, "OLED Black")]:
        lw = int(td.textlength(label, font=f_tag))
        td.rounded_rectangle((band_x, 88, band_x + lw + 20, 114), radius=6, fill=(14, 16, 21), outline=(82, 90, 106), width=1)
        td.text((band_x + 10, 93), label, font=f_tag, fill=(236, 240, 246))

    canvas = paste_rounded_shadow_card(canvas, tri, fx, fy, radius=18, outline=(74, 82, 98), shadow_alpha=30)

    # Tactile real extension popup floating naturally over the right side of the browser window
    pw, ph = popup_im.size
    scale = min(312 / pw, 540 / ph)
    nw, nh = round(pw * scale), round(ph * scale)
    pop_scaled = popup_im.resize((nw, nh), Image.Resampling.LANCZOS)
    px0 = W - nw - 56
    py0 = 156
    canvas = paste_rounded_shadow_card(canvas, pop_scaled, px0, py0, radius=16, outline=(104, 136, 186), shadow_alpha=40)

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

    # Aspect-preserving scale of real Light & Dark Google Docs screenshots (crop x=66..920 -> 854x894 for small tile)
    def fit_real_doc(path: pathlib.Path) -> Image.Image:
        src = Image.open(path).convert("RGB")
        src = src.crop((66, 0, 920, src.height))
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

    draw.text((68, 326), "Clean dark pages. Real image colors.", font=f_sub, fill=(196, 202, 212))
    draw.text((68, 360), "Instant switching. 100% local.", font=f_sub, fill=(144, 152, 166))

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

    # Right hero stage: full complete Google Docs page (uncut lines + full balloons) bleeding off right/bottom
    px, py = 592, 26
    pw, ph = 828, 550

    src_l = Image.open(light_src).convert("RGB")
    src_d = Image.open(dark_src).convert("RGB")
    scale = max(pw / src_l.width, ph / src_l.height)
    nw, nh = int(round(src_l.width * scale)), int(round(src_l.height * scale))
    light_card = src_l.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, pw, ph))
    dark_card = src_d.resize((nw, nh), Image.Resampling.LANCZOS).crop((0, 0, pw, ph))

    # Exact word space between "Sunrise Skies:" and "Hot Air Balloons" (raw x=877 -> local x=461 in 1124px sheet)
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
    ky, kr = 416, 15
    draw.ellipse((split_x - kr - 2, ky - kr - 2, split_x + kr + 2, ky + kr + 2), fill=(18, 20, 24))
    draw.ellipse((split_x - kr, ky - kr, split_x + kr, ky + kr), fill=(24, 26, 31), outline=(242, 245, 250), width=3)
    draw.polygon([(split_x - 7, ky), (split_x - 2, ky - 4), (split_x - 2, ky + 4)], fill=(242, 245, 250))
    draw.polygon([(split_x + 7, ky), (split_x + 2, ky - 4), (split_x + 2, ky + 4)], fill=(242, 245, 250))

    return canvas


def main():
    if E2E_POPUP.exists():
        popup_im = crop_popup_card(E2E_POPUP)
        save_clean_rgb_png(popup_im, SCREENSHOTS_DIR / "popup-controls.png")
    else:
        popup_im = Image.open(SCREENSHOTS_DIR / "popup-controls.png").convert("RGB")

    save_clean_rgb_png(
        build_split_showcase_1280x800(
            SCREENSHOTS_DIR / "docs-split-light.png",
            SCREENSHOTS_DIR / "docs-split-dark.png",
        ),
        STORE_DIR / "screenshot-editor-1280x800.png",
    )
    save_clean_rgb_png(
        build_editorial_showcase_1280x800(
            SCREENSHOTS_DIR / "docs-showcase-formatting.png",
            eyebrow="SMART WCAG CONTRAST",
            title_lines=[
                ("Tables, colors", (246, 248, 252)),
                ("& emojis stay", (246, 248, 252)),
                ("razor-sharp.", (138, 180, 248)),
            ],
            body_lines=[
                "Every text color, highlight, and",
                "table border is adapted on the",
                "canvas for effortless reading.",
            ],
            callouts=[
                ("True emoji & icon colors", "Zero hue distortion or muddy outlines"),
                ("Readable highlights", "Pastel markers adapt without blinding glare"),
                ("Clean status chips", "Dropdowns and tables keep full hierarchy"),
            ],
            crop_box=(344, 44, 932, 694),
        ),
        STORE_DIR / "screenshot-formatting-1280x800.png",
    )
    save_clean_rgb_png(
        build_popup_showcase_1280x800(
            SCREENSHOTS_DIR / "docs-showcase-charcoal.png",
            SCREENSHOTS_DIR / "docs-showcase-slate.png",
            SCREENSHOTS_DIR / "docs-showcase-oled.png",
            popup_im,
        ),
        STORE_DIR / "screenshot-popup-1280x800.png",
    )
    save_clean_rgb_png(
        build_editorial_showcase_1280x800(
            SCREENSHOTS_DIR / "docs-showcase-oled.png",
            eyebrow="2027 GOOGLE DOCS  \u00b7  100% LOCAL",
            title_lines=[
                ("Pure OLED", (246, 248, 252)),
                ("Black.", (246, 248, 252)),
                ("Zero tracking.", (138, 180, 248)),
            ],
            body_lines=[
                "Pages, Pageless, Document Tabs,",
                "Rulers & Gemini controls tuned",
                "for 2027 Google Docs.",
            ],
            callouts=[
                ("Print & PDF safe", "Auto-restores light colors during export"),
                ("Storage-only permission", "Never reads or transmits your documents"),
                ("Open source (Apache 2.0)", "Lightweight MV3 with zero external calls"),
            ],
            crop_box=(265, 44, 960, 694),
        ),
        STORE_DIR / "screenshot-home-1280x800.png",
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
