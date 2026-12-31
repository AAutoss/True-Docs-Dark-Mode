"""Generate crisp, high-contrast True Docs Dark Mode icons (16/32/48/128px).

Uses 4x supersampling + LANCZOS downsampling and strips all non-critical PNG chunks.
"""

import io
import pathlib
import struct
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "extension" / "icons"


def _strip_png_chunks(raw: bytes) -> bytes:
    out = bytearray(raw[:8])
    pos = 8
    while pos < len(raw):
        length = struct.unpack(">I", raw[pos : pos + 4])[0]
        ctype = raw[pos + 4 : pos + 8]
        chunk = raw[pos : pos + 12 + length]
        if ctype in (b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND"):
            out.extend(chunk)
        pos += 12 + length
    return bytes(out)


def save_clean_rgba_png(im: Image.Image, out_path: pathlib.Path) -> None:
    rgba = im.convert("RGBA")
    buf_rgba = io.BytesIO()
    rgba.save(buf_rgba, format="PNG", optimize=True, compress_level=9)
    best = _strip_png_chunks(buf_rgba.getvalue())

    buf_pal = io.BytesIO()
    rgba.quantize(colors=256, method=Image.Quantize.FASTOCTREE).save(
        buf_pal, format="PNG", optimize=True, compress_level=9
    )
    pal = _strip_png_chunks(buf_pal.getvalue())
    if len(pal) < len(best):
        best = pal
    out_path.write_bytes(best)


def render_icon(size: int) -> Image.Image:
    # Supersample 4x for razor-sharp antialiasing even at 16px
    S = 4
    W = size * S
    im = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    pad = max(1, round(W * 0.055))
    rad = max(2, round(W * 0.22))
    rim_w = max(S, round(W * 0.032))

    # Outer matte dark tile with crisp cool-slate rim (pops on both dark & light toolbars)
    d.rounded_rectangle(
        (pad, pad, W - pad - 1, W - pad - 1),
        radius=rad,
        fill=(24, 27, 34, 255),
        outline=(84, 94, 114, 255),
        width=rim_w,
    )

    # Inner document sheet (distinct elevated slate so silhouette reads clearly at 16px)
    dx0 = round(W * 0.20)
    dy0 = round(W * 0.21)
    dx1 = round(W * 0.71)
    dy1 = round(W * 0.81)
    doc_rad = max(2, round(W * 0.075))
    d.rounded_rectangle(
        (dx0, dy0, dx1, dy1),
        radius=doc_rad,
        fill=(43, 49, 62, 255),
        outline=(104, 116, 140, 255),
        width=max(1, round(W * 0.022)),
    )

    # Crisp document text lines (3 bold lines at 16px, 4 clean lines at >=32px)
    line_h = max(2, round(W * (0.072 if size <= 16 else 0.062)))
    lx0 = round(W * 0.275)
    rows = (
        [(0.34, 0.56, (138, 180, 248, 255)), (0.50, 0.63, (241, 245, 249, 255)), (0.66, 0.52, (186, 196, 212, 255))]
        if size <= 16
        else [
            (0.32, 0.54, (138, 180, 248, 255)),
            (0.45, 0.63, (241, 245, 249, 255)),
            (0.58, 0.60, (200, 209, 224, 255)),
            (0.70, 0.49, (156, 168, 188, 255)),
        ]
    )
    for ry_f, rx1_f, col in rows:
        ly0 = round(W * ry_f)
        lx1 = round(W * rx1_f)
        d.rounded_rectangle((lx0, ly0, lx1, ly0 + line_h), radius=line_h // 2, fill=col)

    # Crisp blue crescent moon anchored cleanly inside top-right corner with matte cutout ring
    mx = round(W * 0.69)
    my = round(W * 0.31)
    mr = round(W * 0.175)
    cut_pad = max(2, round(W * 0.04))

    # Matte halo ring separating moon cleanly from doc corner (stays strictly inside outer tile border)
    d.ellipse((mx - mr - cut_pad, my - mr - cut_pad, mx + mr + cut_pad, my + mr + cut_pad), fill=(24, 27, 34, 255))

    # Draw crescent onto temporary alpha mask for crisp geometry
    moon = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    md = ImageDraw.Draw(moon)
    md.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=(138, 180, 248, 255))
    # Bite out inner circle offset toward top-right to form classic crisp crescent
    bx = mx + round(mr * 0.44)
    by = my - round(mr * 0.30)
    br = round(mr * 0.84)
    md.ellipse((bx - br, by - br, bx + br, by + br), fill=(0, 0, 0, 0))
    im = Image.alpha_composite(im, moon)

    return im.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    for size in (16, 32, 48, 128):
        out = ICONS_DIR / f"icon{size}.png"
        save_clean_rgba_png(render_icon(size), out)
        print(f"Wrote {out.relative_to(ROOT)} ({size}x{size}, {out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
