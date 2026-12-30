"""Render 2x-supersampled Chrome Web Store 1280x800 screenshots via headless Chromium.

100% local & offline (zero external network calls). Uses local stripped PNGs from
docs/screenshots/ and writes 24-bit RGB, metadata-stripped PNGs to docs/store/.
"""

import base64
import io
import pathlib
import struct
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCREENSHOTS = ROOT / "docs" / "screenshots"
STORE = ROOT / "docs" / "store"
ICON_128 = ROOT / "extension" / "icons" / "icon128.png"


def b64_uri(path: pathlib.Path) -> str:
    raw = path.read_bytes()
    return "data:image/png;base64," + base64.b64encode(raw).decode("ascii")


def save_clean_rgb_png(im: Image.Image, out_path: pathlib.Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    im.convert("RGB").save(buf, format="PNG", optimize=True)
    raw = buf.getvalue()
    out = bytearray(raw[:8])
    pos = 8
    while pos < len(raw):
        length = struct.unpack(">I", raw[pos : pos + 4])[0]
        ctype = raw[pos + 4 : pos + 8]
        chunk = raw[pos : pos + 12 + length]
        if ctype in (b"IHDR", b"IDAT", b"IEND"):
            out.extend(chunk)
        pos += 12 + length
    out_path.write_bytes(bytes(out))
    print(f"Wrote {out_path.relative_to(ROOT)} ({im.size[0]}x{im.size[1]}, {out_path.stat().st_size} bytes)")


COMMON_CSS = """
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: 1280px; height: 800px; overflow: hidden;
  font-family: "Segoe UI Variable Display", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif;
  -webkit-font-smoothing: antialiased;
  text-rendering: geometricPrecision;
}
.window-bar {
  height: 36px; display: flex; align-items: center; padding: 0 16px; gap: 8px;
  border-bottom: 1px solid rgba(255,255,255,0.06);
  position: relative;
}
.window-bar.light {
  background: #f1f4f9; border-bottom-color: rgba(15,23,42,0.08);
}
.window-bar.dark {
  background: #17191e;
}
.window-bar.oled {
  background: #08090b; border-bottom-color: rgba(255,255,255,0.08);
}
.dot { width: 10px; height: 10px; border-radius: 50%; }
.dot-r { background: #ff5f57; }
.dot-y { background: #febc2e; }
.dot-g { background: #28c840; }
.url-pill {
  position: absolute; left: 50%; transform: translateX(-50%);
  font-size: 11.5px; font-weight: 500; letter-spacing: 0.01em;
  padding: 3px 16px; border-radius: 6px;
}
.url-pill.dark { background: rgba(255,255,255,0.05); color: rgba(226,232,240,0.65); }
.url-pill.light { background: rgba(15,23,42,0.05); color: rgba(15,23,42,0.6); }
"""


def html_slide1_split(light_uri: str, dark_uri: str, icon_uri: str) -> str:
    # Split aligned precisely to word space between "Sunrise Skies:" and "Hot Air Balloons"
    # Window is 1080px wide at left=100; in 1124px split sheet, space is at 461/1124 = 41.01% -> 443px -> page x = 543px
    split_x = 543
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
{COMMON_CSS}
body {{
  position: relative;
  background: #0c0e13;
}}
.bg-left {{
  position: absolute; inset: 0 auto 0 0; width: {split_x}px;
  background: linear-gradient(180deg, #f5f7fb 0%, #e7ecf4 100%);
}}
.bg-right {{
  position: absolute; inset: 0 0 0 {split_x}px;
  background:
    radial-gradient(640px 420px at 58% 12%, rgba(96, 150, 248, 0.11), transparent 70%),
    linear-gradient(180deg, #12151d 0%, #090b0f 100%);
}}
.header {{
  position: relative; z-index: 5; height: 158px; width: 1280px;
}}
.h-left {{
  position: absolute; right: {1280 - split_x + 28}px; top: 34px; text-align: right;
}}
.h-right {{
  position: absolute; left: {split_x + 28}px; top: 34px; text-align: left;
}}
.h-title {{
  font-size: 52px; font-weight: 800; letter-spacing: -0.04em; line-height: 1.05;
}}
.h-left .h-title {{ color: #12161f; }}
.h-right .h-title {{ color: #f8fafc; }}
.h-sub {{
  margin-top: 10px; font-size: 18px; font-weight: 500; letter-spacing: -0.01em;
}}
.h-left .h-sub {{ color: #5b6577; }}
.h-right .h-sub {{ color: #9aa7bc; }}

.stage {{
  position: absolute; left: 100px; top: 156px; width: 1080px; height: 676px;
  border-radius: 18px 18px 0 0; overflow: hidden; z-index: 4;
  box-shadow:
    0 34px 90px rgba(0,0,0,0.48),
    0 10px 28px rgba(0,0,0,0.28),
    0 0 0 1px rgba(255,255,255,0.10);
}}
.pane {{
  position: absolute; inset: 0; overflow: hidden;
}}
.pane-light {{
  clip-path: inset(0 {1080 - (split_x - 100)}px 0 0);
  background: #ffffff;
}}
.pane-dark {{
  clip-path: inset(0 0 0 {split_x - 100}px);
  background: #131417;
}}
.pane img {{
  display: block; width: 1080px; height: auto;
}}
.badge {{
  position: absolute; top: 8px; z-index: 6;
  font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
  padding: 3px 10px; border-radius: 999px;
}}
.badge-light {{
  left: 72px;
  background: rgba(15,23,42,0.06); color: #475569;
  border: 1px solid rgba(15,23,42,0.10);
}}
.badge-dark {{
  right: 16px;
  background: rgba(138,180,248,0.14); color: #93c5fd;
  border: 1px solid rgba(147,197,253,0.28);
}}
.seam {{
  position: absolute; left: {split_x - 1}px; top: 156px; bottom: 0; width: 2px; z-index: 10;
  background: rgba(255,255,255,0.95);
  box-shadow: 0 0 16px rgba(0,0,0,0.65);
}}
.seam-top {{
  position: absolute; left: {split_x}px; top: 0; height: 156px; width: 1px; z-index: 3;
  background: rgba(148,163,184,0.25);
}}
.knob {{
  position: absolute; left: {split_x}px; top: 618px; transform: translate(-50%, -50%);
  width: 46px; height: 46px; border-radius: 50%; z-index: 12;
  background: rgba(17, 20, 27, 0.92);
  border: 2.5px solid #ffffff;
  box-shadow: 0 8px 24px rgba(0,0,0,0.55);
  display: flex; align-items: center; justify-content: center;
}}
</style></head><body>
  <div class="bg-left"></div>
  <div class="bg-right"></div>
  <div class="seam-top"></div>

  <div class="header">
    <div class="h-left">
      <div class="h-title">True Docs</div>
      <div class="h-sub">Original bright page</div>
    </div>
    <div class="h-right">
      <div class="h-title">Dark Mode</div>
      <div class="h-sub">Clean dark UI. Real photo colors.</div>
    </div>
  </div>

  <div class="stage">
    <div class="pane pane-light">
      <div class="window-bar light">
        <span class="dot dot-r"></span><span class="dot dot-y"></span><span class="dot dot-g"></span>
        <span class="url-pill light">docs.google.com/document</span>
      </div>
      <img src="{light_uri}" />
    </div>
    <div class="pane pane-dark">
      <div class="window-bar dark">
        <span class="dot dot-r"></span><span class="dot dot-y"></span><span class="dot dot-g"></span>
        <span class="url-pill dark">docs.google.com/document</span>
      </div>
      <img src="{dark_uri}" />
    </div>
    <div class="badge badge-light">Before</div>
    <div class="badge badge-dark">True Dark</div>
  </div>

  <div class="seam"></div>
  <div class="knob">
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <path d="M7.5 6L3.5 10L7.5 14" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M12.5 6L16.5 10L12.5 14" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  </div>
</body></html>"""


def html_slide2_formatting(fmt_uri: str) -> str:
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
{COMMON_CSS}
body {{
  background:
    radial-gradient(760px 520px at 78% 18%, rgba(124, 156, 245, 0.16), transparent 68%),
    radial-gradient(520px 420px at 16% 85%, rgba(99, 102, 241, 0.10), transparent 70%),
    linear-gradient(180deg, #161a24 0%, #0d1017 100%);
  position: relative;
}}
.top-copy {{
  position: absolute; left: 0; right: 0; top: 34px; text-align: center;
}}
.title {{
  font-size: 48px; font-weight: 800; letter-spacing: -0.04em; color: #f8fafc; line-height: 1.08;
}}
.title span {{ color: #8ab4f8; }}
.sub {{
  margin-top: 10px; font-size: 19px; font-weight: 450; color: #9aa7bc; letter-spacing: -0.01em;
}}
.window {{
  position: absolute; left: 96px; top: 152px; width: 1088px; height: 676px;
  border-radius: 18px 18px 0 0; overflow: hidden;
  background: #131417;
  box-shadow:
    0 36px 96px rgba(0,0,0,0.62),
    0 10px 28px rgba(0,0,0,0.40),
    0 0 0 1px rgba(255,255,255,0.11);
}}
.viewport {{
  width: 1088px; height: 640px; overflow: hidden; position: relative;
}}
.viewport img {{
  position: absolute; left: 0; top: -40px; width: 1088px; height: auto;
}}
</style></head><body>
  <div class="top-copy">
    <div class="title">Crisp tables, colors <span>&amp; emojis.</span></div>
    <div class="sub">Smart contrast keeps every heading, highlight, and status chip effortless to read.</div>
  </div>
  <div class="window">
    <div class="window-bar dark">
      <span class="dot dot-r"></span><span class="dot dot-y"></span><span class="dot dot-g"></span>
      <span class="url-pill dark">Color, Table &amp; Emoji Showcase - Google Docs</span>
    </div>
    <div class="viewport">
      <img src="{fmt_uri}" />
    </div>
  </div>
</body></html>"""


def html_slide3_themes(charcoal_uri: str, slate_uri: str, oled_uri: str, popup_uri: str) -> str:
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
{COMMON_CSS}
body {{
  background:
    radial-gradient(680px 480px at 80% 50%, rgba(138, 180, 248, 0.14), transparent 70%),
    radial-gradient(560px 420px at 18% 15%, rgba(96, 165, 250, 0.08), transparent 68%),
    linear-gradient(180deg, #171b26 0%, #0d1017 100%);
  position: relative;
}}
.copy {{
  position: absolute; left: 64px; top: 44px; z-index: 5;
}}
.eyebrow {{
  font-size: 13px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
  color: #8ab4f8; margin-bottom: 8px;
}}
.title {{
  font-size: 48px; font-weight: 800; letter-spacing: -0.04em; color: #f8fafc; line-height: 1.06;
}}
.sub {{
  margin-top: 8px; font-size: 18px; color: #9aa7bc;
}}

/* Overlapping studio fan of 3 real theme cards (ZERO awkward text-slicing vertical cuts!) */
.theme-card {{
  position: absolute; width: 640px; height: 472px;
  border-radius: 16px; overflow: hidden;
  box-shadow:
    0 28px 72px rgba(0,0,0,0.62),
    0 8px 20px rgba(0,0,0,0.40),
    0 0 0 1px rgba(255,255,255,0.12);
}}
.theme-card .card-head {{
  height: 32px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 14px; font-size: 12px; font-weight: 700; letter-spacing: 0.04em;
  border-bottom: 1px solid rgba(255,255,255,0.07);
}}
.theme-card .dots {{ display: flex; gap: 6px; }}
.theme-card .dots span {{ width: 8px; height: 8px; border-radius: 50%; background: rgba(255,255,255,0.22); }}
.theme-card .crop {{
  width: 640px; height: 440px; overflow: hidden; position: relative;
}}
.theme-card .crop img {{
  position: absolute; left: -222px; top: -44px; width: 1020px; height: auto;
}}

.card-charcoal {{ left: 64px; top: 196px; z-index: 2; background: #1e1f22; }}
.card-charcoal .card-head {{ background: #17181c; color: #cbd5e1; }}

.card-slate {{ left: 168px; top: 264px; z-index: 3; background: #171e28; }}
.card-slate .card-head {{ background: #11161f; color: #93c5fd; }}

.card-oled {{ left: 272px; top: 332px; z-index: 4; background: #000000; }}
.card-oled .card-head {{ background: #07080a; color: #ffffff; }}

.popup-wrap {{
  position: absolute; right: 56px; top: 138px; width: 326px; z-index: 10;
  border-radius: 18px; overflow: hidden;
  box-shadow:
    0 38px 96px rgba(0,0,0,0.72),
    0 12px 30px rgba(0,0,0,0.48),
    0 0 0 1px rgba(138, 180, 248, 0.35);
}}
.popup-wrap img {{ display: block; width: 100%; height: auto; }}
</style></head><body>
  <div class="copy">
    <div class="eyebrow">4 Surface Themes &middot; Auto OS Sync</div>
    <div class="title">Pick your perfect dark.</div>
    <div class="sub">Switch instantly or follow your system theme automatically.</div>
  </div>

  <div class="theme-card card-charcoal">
    <div class="card-head">
      <div class="dots"><span></span><span></span><span></span></div>
      <div>CHARCOAL</div>
    </div>
    <div class="crop"><img src="{charcoal_uri}" /></div>
  </div>

  <div class="theme-card card-slate">
    <div class="card-head">
      <div class="dots"><span></span><span></span><span></span></div>
      <div>SLATE</div>
    </div>
    <div class="crop"><img src="{slate_uri}" /></div>
  </div>

  <div class="theme-card card-oled">
    <div class="card-head">
      <div class="dots"><span></span><span></span><span></span></div>
      <div>OLED BLACK (#000)</div>
    </div>
    <div class="crop"><img src="{oled_uri}" /></div>
  </div>

  <div class="popup-wrap">
    <img src="{popup_uri}" />
  </div>
</body></html>"""


def html_slide4_oled(oled_uri: str, icon_uri: str) -> str:
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
{COMMON_CSS}
body {{
  background:
    radial-gradient(640px 520px at 72% 45%, rgba(138, 180, 248, 0.14), transparent 68%),
    linear-gradient(145deg, #1a1e29 0%, #0e1118 100%);
  position: relative;
}}
.left {{
  position: absolute; left: 68px; top: 96px; width: 390px; z-index: 5;
}}
.brand {{
  display: flex; align-items: center; gap: 12px; margin-bottom: 34px;
}}
.brand img {{ width: 36px; height: 36px; border-radius: 9px; }}
.brand span {{ font-size: 15px; font-weight: 600; color: #9aa7bc; letter-spacing: 0.02em; }}

.title {{
  font-size: 58px; font-weight: 800; letter-spacing: -0.045em; line-height: 1.04; color: #f8fafc;
}}
.title .accent {{ color: #8ab4f8; }}
.sub {{
  margin-top: 22px; font-size: 20px; line-height: 1.48; color: #a3b0c4; font-weight: 450;
}}

.chips {{
  margin-top: 44px; display: flex; flex-direction: column; gap: 14px;
}}
.chip {{
  display: flex; align-items: center; gap: 12px;
  font-size: 16px; font-weight: 600; color: #e2e8f0;
}}
.chip .check {{
  width: 24px; height: 24px; border-radius: 50%;
  background: rgba(138, 180, 248, 0.14);
  border: 1px solid rgba(138, 180, 248, 0.35);
  display: flex; align-items: center; justify-content: center;
  color: #8ab4f8; font-size: 13px; flex-shrink: 0;
}}

.window {{
  position: absolute; left: 486px; top: 44px; width: 840px; height: 780px;
  border-radius: 18px 0 0 0; overflow: hidden;
  background: #000000;
  box-shadow:
    -24px 32px 96px rgba(0,0,0,0.72),
    0 10px 28px rgba(0,0,0,0.50),
    0 0 0 1px rgba(255,255,255,0.13);
}}
.viewport {{
  width: 840px; height: 744px; overflow: hidden; position: relative;
}}
.viewport img {{
  position: absolute; left: -310px; top: -48px; width: 1340px; height: auto;
}}
</style></head><body>
  <div class="left">
    <div class="brand">
      <img src="{icon_uri}" />
      <span>2027 Google Docs &middot; 100% Local</span>
    </div>
    <div class="title">Pure OLED<br/><span class="accent">Black.</span></div>
    <div class="sub">Pages, Pageless, Document Tabs, Rulers &amp; Gemini controls.</div>
    <div class="chips">
      <div class="chip"><span class="check">&#10003;</span>Print &amp; PDF export safe</div>
      <div class="chip"><span class="check">&#10003;</span>Storage-only permission</div>
      <div class="chip"><span class="check">&#10003;</span>Zero tracking &middot; Open source</div>
    </div>
  </div>
  <div class="window">
    <div class="window-bar oled">
      <span class="dot dot-r"></span><span class="dot dot-y"></span><span class="dot dot-g"></span>
      <span class="url-pill dark">OLED Black (#000000) - Google Docs</span>
    </div>
    <div class="viewport">
      <img src="{oled_uri}" />
    </div>
  </div>
</body></html>"""


def main() -> None:
    uris = {
        "split_light": b64_uri(SCREENSHOTS / "docs-split-light.png"),
        "split_dark": b64_uri(SCREENSHOTS / "docs-split-dark.png"),
        "fmt": b64_uri(SCREENSHOTS / "docs-showcase-formatting.png"),
        "charcoal": b64_uri(SCREENSHOTS / "docs-showcase-charcoal.png"),
        "slate": b64_uri(SCREENSHOTS / "docs-showcase-slate.png"),
        "oled": b64_uri(SCREENSHOTS / "docs-showcase-oled.png"),
        "popup": b64_uri(SCREENSHOTS / "popup-controls.png"),
        "icon": b64_uri(ICON_128),
    }

    jobs = [
        ("screenshot-editor-1280x800.png", html_slide1_split(uris["split_light"], uris["split_dark"], uris["icon"])),
        ("screenshot-formatting-1280x800.png", html_slide2_formatting(uris["fmt"])),
        ("screenshot-popup-1280x800.png", html_slide3_themes(uris["charcoal"], uris["slate"], uris["oled"], uris["popup"])),
        ("screenshot-home-1280x800.png", html_slide4_oled(uris["oled"], uris["icon"])),
    ]

    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
        page = context.new_page()
        for filename, html in jobs:
            page.set_content(html, wait_until="load")
            raw_png = page.screenshot(type="png")
            im = Image.open(io.BytesIO(raw_png)).convert("RGB")
            im = im.resize((1280, 800), Image.Resampling.LANCZOS)
            save_clean_rgb_png(im, STORE / filename)
        browser.close()


if __name__ == "__main__":
    main()
