#!/usr/bin/env python3
"""Deterministic pure-stdlib PNG icon generator for Dark Mode for Google Docs."""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

SIZES = (16, 32, 48, 128)
OUT_DIR = Path(__file__).resolve().parent.parent / "extension" / "icons"


def clamp(value: float, lo: float = 0.0, hi: float = 1.0) -> float:
    if value < lo:
        return lo
    if value > hi:
        return hi
    return value


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = clamp((x - edge0) / (edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def mix(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def blend_over(
    dst: tuple[float, float, float, float],
    src: tuple[float, float, float, float],
) -> tuple[float, float, float, float]:
    sr, sg, sb, sa = src
    dr, dg, db, da = dst
    out_a = sa + da * (1.0 - sa)
    if out_a <= 1e-6:
        return (0.0, 0.0, 0.0, 0.0)
    out_r = (sr * sa + dr * da * (1.0 - sa)) / out_a
    out_g = (sg * sa + dg * da * (1.0 - sa)) / out_a
    out_b = (sb * sa + db * da * (1.0 - sa)) / out_a
    return (out_r, out_g, out_b, out_a)


def sd_rounded_box(
    px: float, py: float, cx: float, cy: float, hw: float, hh: float, r: float
) -> float:
    qx = abs(px - cx) - (hw - r)
    qy = abs(py - cy) - (hh - r)
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    inside = min(max(qx, qy), 0.0)
    return outside + inside - r


def sd_circle(px: float, py: float, cx: float, cy: float, r: float) -> float:
    return math.hypot(px - cx, py - cy) - r


def sample_pixel(u: float, v: float, aa: float) -> tuple[float, float, float, float]:
    color = (0.0, 0.0, 0.0, 0.0)

    # 1. Outer dark rounded-square badge
    badge_d = sd_rounded_box(u, v, 0.5, 0.5, 0.44, 0.44, 0.14)
    badge_cov = 1.0 - smoothstep(-aa, aa, badge_d)
    if badge_cov > 0.0:
        grad_t = clamp((v - 0.06) / 0.88)
        bg_r = mix(32.0, 17.0, grad_t) / 255.0
        bg_g = mix(34.0, 19.0, grad_t) / 255.0
        bg_b = mix(39.0, 23.0, grad_t) / 255.0
        color = blend_over(color, (bg_r, bg_g, bg_b, badge_cov))

        # Subtle inner rim border
        rim_d = abs(badge_d + 0.015) - 0.014
        rim_cov = (1.0 - smoothstep(-aa, aa, rim_d)) * badge_cov
        if rim_cov > 0.0:
            color = blend_over(color, (72.0 / 255.0, 78.0 / 255.0, 90.0 / 255.0, rim_cov * 0.65))

    # 2. Inner document sheet
    doc_d = sd_rounded_box(u, v, 0.44, 0.52, 0.23, 0.28, 0.045)
    doc_cov = 1.0 - smoothstep(-aa, aa, doc_d)
    if doc_cov > 0.0:
        color = blend_over(color, (40.0 / 255.0, 43.0 / 255.0, 50.0 / 255.0, doc_cov))
        doc_rim = abs(doc_d + 0.008) - 0.008
        doc_rim_cov = (1.0 - smoothstep(-aa, aa, doc_rim)) * doc_cov
        if doc_rim_cov > 0.0:
            color = blend_over(
                color, (84.0 / 255.0, 91.0 / 255.0, 105.0 / 255.0, doc_rim_cov * 0.6)
            )

    # 3. Document lines (blue header accent + two crisp light lines)
    lines = (
        (0.41, 0.37, 0.135, 0.028, (138.0 / 255.0, 180.0 / 255.0, 248.0 / 255.0, 0.96)),
        (0.425, 0.48, 0.15, 0.024, (226.0 / 255.0, 230.0 / 255.0, 236.0 / 255.0, 0.92)),
        (0.425, 0.58, 0.15, 0.024, (176.0 / 255.0, 183.0 / 255.0, 195.0 / 255.0, 0.85)),
        (0.39, 0.68, 0.115, 0.024, (154.0 / 255.0, 160.0 / 255.0, 166.0 / 255.0, 0.78)),
    )
    for cx, cy, hw, hh, line_rgba in lines:
        ld = sd_rounded_box(u, v, cx, cy, hw, hh, hh)
        l_cov = (1.0 - smoothstep(-aa, aa, ld)) * doc_cov
        if l_cov > 0.0:
            lr, lg, lb, la = line_rgba
            color = blend_over(color, (lr, lg, lb, la * l_cov))

    # 4. Crescent moon badge with protective dark halo in top-right
    moon_outer = sd_circle(u, v, 0.67, 0.34, 0.165)
    moon_cut = sd_circle(u, v, 0.745, 0.285, 0.135)
    crescent_d = max(moon_outer, -moon_cut)

    halo_d = crescent_d - 0.036
    halo_cov = 1.0 - smoothstep(-aa, aa, halo_d)
    if halo_cov > 0.0:
        color = blend_over(color, (20.0 / 255.0, 22.0 / 255.0, 26.0 / 255.0, halo_cov * 0.92))

    moon_cov = 1.0 - smoothstep(-aa, aa, crescent_d)
    if moon_cov > 0.0:
        moon_t = clamp((v - 0.18) / 0.30)
        mr = mix(174.0, 118.0, moon_t) / 255.0
        mg = mix(203.0, 169.0, moon_t) / 255.0
        mb = mix(250.0, 246.0, moon_t) / 255.0
        color = blend_over(color, (mr, mg, mb, moon_cov))

    return color


def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def render_png(size: int) -> bytes:
    samples = 4 if size <= 48 else 3
    aa = 0.85 / size
    rows = bytearray()

    for y in range(size):
        rows.append(1)  # PNG Sub filter
        prev_r = prev_g = prev_b = prev_a = 0
        for x in range(size):
            acc_r = acc_g = acc_b = acc_a = 0.0
            for sy in range(samples):
                for sx in range(samples):
                    u = (x + (sx + 0.5) / samples) / size
                    v = (y + (sy + 0.5) / samples) / size
                    sr, sg, sb, sa = sample_pixel(u, v, aa)
                    acc_r += sr * sa
                    acc_g += sg * sa
                    acc_b += sb * sa
                    acc_a += sa
            inv = 1.0 / (samples * samples)
            aa_a = acc_a * inv
            if aa_a > 1e-6:
                r = int(round(clamp(acc_r * inv / aa_a) * 255.0))
                g = int(round(clamp(acc_g * inv / aa_a) * 255.0))
                b = int(round(clamp(acc_b * inv / aa_a) * 255.0))
                a = int(round(clamp(aa_a) * 255.0))
            else:
                r = g = b = a = 0

            rows.append((r - prev_r) & 0xFF)
            rows.append((g - prev_g) & 0xFF)
            rows.append((b - prev_b) & 0xFF)
            rows.append((a - prev_a) & 0xFF)
            prev_r, prev_g, prev_b, prev_a = r, g, b, a

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(rows), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", idat)
        + png_chunk(b"IEND", b"")
    )


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        target = OUT_DIR / f"icon{size}.png"
        target.write_bytes(render_png(size))
        print(f"Generated {target.relative_to(OUT_DIR.parent.parent)} ({target.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
