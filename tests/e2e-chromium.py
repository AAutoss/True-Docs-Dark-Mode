#!/usr/bin/env python3
"""Real-Chromium E2E verification for Dark Mode for Google Docs."""

import functools
import http.server
import os
import pathlib
import socketserver
import struct
import tempfile
import threading
import zlib

from playwright.sync_api import sync_playwright

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
UNPACKED_EXT_DIR = ROOT_DIR / "dist" / "unpacked"
SCREENSHOT_DIR = pathlib.Path(
    os.environ.get("E2E_SCREENSHOT_DIR", str(ROOT_DIR / "dist" / "e2e-screenshots"))
)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT_DIR))
    server = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def parse_rgba(css_color: str):
    if not css_color or css_color == "transparent":
        return (0, 0, 0, 0.0)
    s = css_color.strip()
    if s.startswith("rgba(") and s.endswith(")"):
        parts = [p.strip() for p in s[5:-1].split(",")]
        return (int(float(parts[0])), int(float(parts[1])), int(float(parts[2])), float(parts[3]))
    if s.startswith("rgb(") and s.endswith(")"):
        parts = [p.strip() for p in s[4:-1].split(",")]
        return (int(float(parts[0])), int(float(parts[1])), int(float(parts[2])), 1.0)
    raise AssertionError(f"Unrecognized computed color: {css_color}")


def is_bright_white(rgba):
    r, g, b, a = rgba
    return r > 220 and g > 220 and b > 220 and a > 0.5


def decode_png_rgba(png_bytes: bytes):
    """Decode RGBA/RGB PNG bytes via stdlib into (width, height, bpp, rows)."""
    assert png_bytes[:8] == b"\x89PNG\r\n\x1a\n"
    pos = 8
    width = height = bit_depth = color_type = 0
    idat_chunks = []
    while pos + 12 <= len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        ctype = png_bytes[pos + 4 : pos + 8]
        data = png_bytes[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type = struct.unpack(">IIBB", data[:10])
        elif ctype == b"IDAT":
            idat_chunks.append(data)
        elif ctype == b"IEND":
            break
    assert bit_depth == 8 and color_type in (2, 6), f"Unsupported PNG format: {bit_depth}/{color_type}"
    bpp = 3 if color_type == 2 else 4
    stride = width * bpp
    raw = zlib.decompress(b"".join(idat_chunks))
    prev = bytearray(stride)
    rows = []
    idx = 0
    for _ in range(height):
        filt = raw[idx]
        idx += 1
        row = bytearray(raw[idx : idx + stride])
        idx += stride
        if filt == 1:
            for i in range(bpp, stride):
                row[i] = (row[i] + row[i - bpp]) & 0xFF
        elif filt == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif filt == 3:
            for i in range(stride):
                a = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif filt == 4:
            for i in range(stride):
                a = row[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                row[i] = (row[i] + pr) & 0xFF
        rows.append(row)
        prev = row
    return width, height, bpp, rows


def max_png_pixel_chroma(png_bytes: bytes) -> int:
    width, height, bpp, rows = decode_png_rgba(png_bytes)
    max_chroma = 0
    for row in rows:
        for x in range(0, width * bpp, bpp):
            r, g, b = row[x], row[x + 1], row[x + 2]
            ch = max(r, g, b) - min(r, g, b)
            if ch > max_chroma:
                max_chroma = ch
    return max_chroma


def assert_not_white_box(page, selector, label=None):
    bg = page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            return getComputedStyle(el).backgroundColor;
        }""",
        selector,
    )
    assert bg is not None, f"Missing element for selector: {selector}"
    rgba = parse_rgba(bg)
    assert not is_bright_white(rgba), (
        f"Bright white box detected on {label or selector}: {bg}"
    )
    return rgba


def main():
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
    server, port = start_local_server()
    base_url = f"http://127.0.0.1:{port}"
    user_data_dir = tempfile.mkdtemp(prefix="gddm-e2e-")
    ext_path = str(UNPACKED_EXT_DIR.resolve())

    try:
        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                user_data_dir,
                channel="chromium",
                headless=True,
                viewport={"width": 1440, "height": 900},
                args=[
                    f"--disable-extensions-except={ext_path}",
                    f"--load-extension={ext_path}",
                ],
            )
            try:
                # 1. Wait for MV3 service worker and discover extension ID
                page = context.pages[0] if context.pages else context.new_page()
                page.set_viewport_size({"width": 1440, "height": 900})
                for _ in range(20):
                    if context.service_workers:
                        break
                    page.wait_for_timeout(150)
                assert context.service_workers, "MV3 service worker did not activate"
                sw_url = context.service_workers[0].url
                ext_id = sw_url.split("/")[2]

                # 2. Verify real extension popup UI + chrome.storage.local
                popup_errors = []
                popup = context.new_page()
                popup.set_viewport_size({"width": 320, "height": 660})
                popup.on("pageerror", lambda e: popup_errors.append(str(e)))
                popup.on(
                    "console",
                    lambda m: popup_errors.append(m.text) if m.type == "error" else None,
                )
                popup.goto(f"chrome-extension://{ext_id}/popup/popup.html", wait_until="load")
                popup.wait_for_timeout(200)

                assert popup.get_attribute("#toggle-switch", "aria-checked") == "true"
                popup.click("#toggle-switch")
                popup.wait_for_timeout(150)
                assert popup.get_attribute("#toggle-switch", "aria-checked") == "false"
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["enabled"] is False

                popup.click("#toggle-switch")
                popup.click('.preset-card[data-preset="slate"]')
                popup.wait_for_timeout(150)
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["enabled"] is True and stored["preset"] == "slate"

                popup.click('.preset-card[data-preset="midnight"]')
                popup.wait_for_timeout(150)
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["preset"] == "midnight"

                popup.click('.preset-card[data-preset="oled"]')
                popup.wait_for_timeout(150)
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["preset"] == "oled"

                popup.click('.preset-card[data-preset="charcoal"]')
                popup.wait_for_timeout(150)
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["preset"] == "charcoal"

                # Verify 3-way Appearance Mode (Auto / On / Off)
                popup.click('.mode-btn[data-mode="auto"]')
                popup.wait_for_timeout(150)
                assert popup.inner_text("#status-label").strip() == "AUTO"
                assert popup.get_attribute('.mode-btn[data-mode="auto"]', "aria-checked") == "true"
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["mode"] == "auto"

                popup.click('.mode-btn[data-mode="on"]')
                popup.wait_for_timeout(150)
                assert popup.inner_text("#status-label").strip() == "ON"
                assert popup.get_attribute("#toggle-switch", "aria-checked") == "true"
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["mode"] == "on" and stored["enabled"] is True

                assert not popup_errors, f"Popup console/CSP errors: {popup_errors}"
                popup_i18n = popup.evaluate(
                    """() => ({
                        title: document.title,
                        lang: document.documentElement.lang,
                        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
                        i18nCount: document.querySelectorAll('[data-i18n]').length,
                        emptyI18n: Array.from(document.querySelectorAll('[data-i18n]')).filter(el => !el.textContent.trim()).length,
                    })"""
                )
                assert popup_i18n["title"] == "True Docs Dark Mode", f"Popup title mismatch: {popup_i18n}"
                assert popup_i18n["i18nCount"] >= 18 and popup_i18n["emptyI18n"] == 0, f"Popup i18n hydration failed: {popup_i18n}"
                assert not popup_i18n["overflowX"], f"Popup has horizontal overflow: {popup_i18n}"

                # Verify manual Language picker switches popup UI live and persists in chrome.storage.local
                popup.select_option("#lang-select", "th")
                popup.wait_for_function(
                    "() => document.getElementById('mode-heading').textContent.trim() === 'โหมดการแสดงผล'",
                    timeout=3000,
                )
                th_state = popup.evaluate(
                    """() => new Promise(r => chrome.storage.local.get(['lang'], it => r({
                        lang: it.lang,
                        htmlLang: document.documentElement.lang,
                        status: document.getElementById('status-label').textContent.trim(),
                        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
                    })))"""
                )
                assert th_state["lang"] == "th" and th_state["htmlLang"] == "th", f"Thai lang state mismatch: {th_state}"
                assert th_state["status"] == "เปิด", f"Thai status mismatch: {th_state}"
                assert not th_state["overflowX"], f"Thai popup has horizontal overflow: {th_state}"

                popup.select_option("#lang-select", "ja")
                popup.wait_for_function(
                    "() => document.getElementById('mode-heading').textContent.trim() === '外観モード'",
                    timeout=3000,
                )
                assert not popup.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth"), "Japanese popup overflowed horizontally"

                popup.select_option("#lang-select", "auto")
                popup.wait_for_function(
                    "() => document.getElementById('mode-heading').textContent.trim() === 'Appearance Mode'",
                    timeout=3000,
                )
                auto_stored = popup.evaluate("() => new Promise(r => chrome.storage.local.get(['lang'], r))")
                assert auto_stored["lang"] == "auto", f"Expected auto lang stored, got {auto_stored}"
                assert popup.inner_text("#status-label").strip() == "ON"
                assert not popup_errors, f"Popup console/CSP errors after lang switch: {popup_errors}"
                popup.screenshot(path=str(SCREENSHOT_DIR / "06-popup-ui.png"))
                popup.close()

                # 3. Verify visual-harness.html in Dark Pages mode
                harness_errors = []
                page.on("pageerror", lambda e: harness_errors.append(str(e)))
                page.on(
                    "console",
                    lambda m: harness_errors.append(m.text) if m.type == "error" else None,
                )
                page.goto(f"{base_url}/tests/visual-harness.html", wait_until="load")
                page.wait_for_function("() => window.__harnessReady === true", timeout=5000)
                page.wait_for_timeout(150)
                assert not harness_errors, f"Harness console errors: {harness_errors}"

                # Assert ZERO white boxes on toolbar, inner boxes, mode switcher, omnibox, comments, suggesting card
                for sel in [
                    "#docs-chrome",
                    "#docs-toolbar-wrapper",
                    "#docs-toolbar",
                    "#undoButton",
                    "#undoButton .goog-toolbar-button-outer-box",
                    "#undoButton .goog-toolbar-button-inner-box",
                    "#headingStyleSelect",
                    "#headingStyleSelect .goog-toolbar-menu-button-inner-box",
                    "#docs-font-family",
                    "#fontSizeSelect input",
                    "#docs-toolbar-mode-switcher",
                    "#docs-toolbar-mode-switcher .goog-toolbar-menu-button-inner-box",
                    ".docs-omnibox-autocomplete",
                    "input.docs-omnibox-input",
                    "#zoomSelect input",
                    ".docos-anchoreddocoview",
                    ".docos-input-textarea",
                    ".docos-replyview-suggest",
                    ".docos-accept-suggestion",
                ]:
                    assert_not_white_box(page, sel)

                # Assert single-pill Menus omnibox (transparent border-color, no layout shift), transparent inner toolbars, & seamless 100% zoom
                toolbar_polish = page.evaluate(
                    """() => {
                        const omniWrap = getComputedStyle(document.querySelector('#docs-omnibox-toolbar'));
                        const primary = getComputedStyle(document.querySelector('#docs-primary-toolbars'));
                        const toolbar = getComputedStyle(document.querySelector('#docs-toolbar'));
                        const side = getComputedStyle(document.querySelector('#docs-side-toolbar'));
                        const pill = getComputedStyle(document.querySelector('.docs-omnibox-autocomplete'));
                        const omniInput = getComputedStyle(document.querySelector('input.docs-omnibox-input'));
                        const zoomInput = getComputedStyle(document.querySelector('#zoomSelect input'));
                        const fontSizeInput = getComputedStyle(document.querySelector('#fontSizeSelect input'));
                        const mode = getComputedStyle(document.querySelector('#docs-toolbar-mode-switcher'));
                        return {
                            omniWrapBg: omniWrap.backgroundColor,
                            omniWrapOverflow: omniWrap.overflow,
                            primaryBg: primary.backgroundColor,
                            toolbarBg: toolbar.backgroundColor,
                            sideBg: side.backgroundColor,
                            pillBg: pill.backgroundColor,
                            pillRadius: parseFloat(pill.borderTopLeftRadius),
                            pillBorderW: parseFloat(pill.borderTopWidth),
                            pillBorderColor: pill.borderTopColor,
                            pillShadow: pill.boxShadow,
                            omniInputBg: omniInput.backgroundColor,
                            omniInputBorderW: parseFloat(omniInput.borderTopWidth),
                            omniInputBorderColor: omniInput.borderTopColor,
                            zoomInputBg: zoomInput.backgroundColor,
                            zoomInputBorderW: parseFloat(zoomInput.borderTopWidth),
                            zoomInputBorderColor: zoomInput.borderTopColor,
                            fontSizeInputBg: fontSizeInput.backgroundColor,
                            modeBg: mode.backgroundColor,
                            modeRadius: parseFloat(mode.borderTopLeftRadius),
                            modeBorderW: parseFloat(mode.borderTopWidth),
                            modeBorderColor: mode.borderTopColor,
                            modeShadow: mode.boxShadow,
                        };
                    }"""
                )
                for container_name, bg_key in [
                    ("#docs-omnibox-toolbar", "omniWrapBg"),
                    ("#docs-primary-toolbars", "primaryBg"),
                    ("#docs-toolbar", "toolbarBg"),
                    ("#docs-side-toolbar", "sideBg"),
                ]:
                    assert parse_rgba(toolbar_polish[bg_key])[3] == 0.0, (
                        f"{container_name} must be transparent, got {toolbar_polish[bg_key]}"
                    )
                assert toolbar_polish["omniWrapOverflow"] != "hidden", (
                    f"#docs-omnibox-toolbar must not clip pill, overflow={toolbar_polish['omniWrapOverflow']}"
                )
                assert toolbar_polish["pillRadius"] >= 16.0, (
                    f".docs-omnibox-autocomplete must be a pill (>=16px), got {toolbar_polish['pillRadius']}"
                )
                assert (
                    toolbar_polish["pillBorderW"] == 0.0
                    or parse_rgba(toolbar_polish["pillBorderColor"])[3] == 0.0
                ), f".docs-omnibox-autocomplete must have no visible border, got {toolbar_polish}"
                assert parse_rgba(toolbar_polish["pillBg"])[:3] == (30, 31, 34), (
                    f".docs-omnibox-autocomplete expected --gddm-bg-page #1e1f22, got {toolbar_polish['pillBg']}"
                )
                assert toolbar_polish["pillShadow"] == "none", (
                    f".docs-omnibox-autocomplete must have no idle border ring, got {toolbar_polish['pillShadow']}"
                )
                assert parse_rgba(toolbar_polish["omniInputBg"])[3] == 0.0, (
                    f"input.docs-omnibox-input must be transparent, got {toolbar_polish['omniInputBg']}"
                )
                assert (
                    toolbar_polish["omniInputBorderW"] == 0.0
                    or parse_rgba(toolbar_polish["omniInputBorderColor"])[3] == 0.0
                ), f"input.docs-omnibox-input must have no border, got {toolbar_polish}"
                assert parse_rgba(toolbar_polish["zoomInputBg"])[3] == 0.0, (
                    f"#zoomSelect input must be transparent, got {toolbar_polish['zoomInputBg']}"
                )
                assert (
                    toolbar_polish["zoomInputBorderW"] == 0.0
                    or parse_rgba(toolbar_polish["zoomInputBorderColor"])[3] == 0.0
                ), f"#zoomSelect input must have no visible border, got {toolbar_polish}"
                assert parse_rgba(toolbar_polish["fontSizeInputBg"])[3] == 0.0, (
                    f"#fontSizeSelect input must stay transparent when unfocused, got {toolbar_polish['fontSizeInputBg']}"
                )
                assert parse_rgba(toolbar_polish["modeBg"])[3] == 0.0, (
                    f"#docs-toolbar-mode-switcher must blend uniformly with toolbar when idle, got {toolbar_polish['modeBg']}"
                )
                assert toolbar_polish["modeRadius"] >= 16.0, (
                    f"#docs-toolbar-mode-switcher must be a pill (>=16px), got {toolbar_polish['modeRadius']}"
                )
                assert (
                    toolbar_polish["modeBorderW"] == 0.0
                    or parse_rgba(toolbar_polish["modeBorderColor"])[3] == 0.0
                ), f"#docs-toolbar-mode-switcher must have no visible border, got {toolbar_polish}"
                assert toolbar_polish["modeShadow"] == "none", (
                    f"#docs-toolbar-mode-switcher must have no idle shadow/border, got {toolbar_polish['modeShadow']}"
                )

                # Assert transparent #docs-branding-container (no 64x64 occlusion wall), native title label/focus behavior, & non-identity opacity(0.99) ClearType AA
                chrome_typo = page.evaluate(
                    """() => {
                        const cs = (s) => getComputedStyle(document.querySelector(s));
                        const chrome = cs('#docs-chrome');
                        const branding = cs('#docs-branding-container');
                        const header = cs('#docs-header');
                        const headerCont = cs('#docs-header-container');
                        const titleCont = cs('#docs-titlebar-container');
                        const titlebar = cs('#docs-titlebar');
                        const menubar = cs('#docs-menubar');
                        const buttons = cs('.docs-titlebar-buttons');
                        const widget = cs('#docs-title-widget');
                        const title = cs('.docs-title-input');
                        const label = cs('.docs-title-input-label');
                        const menuBtn = cs('#docs-menubar .menu-button');
                        return {
                            chromeFilter: chrome.filter,
                            chromeOpacity: parseFloat(chrome.opacity),
                            brandingBg: branding.backgroundColor,
                            headerBg: header.backgroundColor,
                            headerContBg: headerCont.backgroundColor,
                            titleContBg: titleCont.backgroundColor,
                            titlebarBg: titlebar.backgroundColor,
                            menubarBg: menubar.backgroundColor,
                            buttonsBg: buttons.backgroundColor,
                            widgetFilter: widget.filter,
                            widgetOpacity: parseFloat(widget.opacity),
                            menubarFilter: menubar.filter,
                            menubarOpacity: parseFloat(menubar.opacity),
                            titleFilter: title.filter,
                            menuBtnFilter: menuBtn.filter,
                            titleUnfocusedColor: title.color,
                            labelColor: label.color,
                        };
                    }"""
                )
                assert chrome_typo["chromeFilter"] == "none" and chrome_typo["chromeOpacity"] == 1.0, (
                    f"#docs-chrome must stay uncomposited (no fixed trap), got {chrome_typo}"
                )
                for k in ["brandingBg", "headerBg", "headerContBg", "titleContBg", "titlebarBg", "menubarBg"]:
                    assert parse_rgba(chrome_typo[k])[3] == 0.0, (
                        f"Header layer {k} must be transparent (no 64x64 occlusion wall), got {chrome_typo[k]}"
                    )
                assert parse_rgba(chrome_typo["buttonsBg"])[:3] == (19, 20, 23), (
                    f".docs-titlebar-buttons expected uniform workspace #131417 in Pages mode, got {chrome_typo['buttonsBg']}"
                )
                assert "opacity(0.99)" in chrome_typo["widgetFilter"] and abs(chrome_typo["widgetOpacity"] - 0.99) < 0.01, (
                    f"#docs-title-widget ClearType suppression invalid: {chrome_typo}"
                )
                assert "opacity(0.99)" in chrome_typo["menubarFilter"] and abs(chrome_typo["menubarOpacity"] - 0.99) < 0.01, (
                    f"#docs-menubar ClearType suppression invalid: {chrome_typo}"
                )
                assert chrome_typo["titleFilter"] == "none" and chrome_typo["menuBtnFilter"] == "none", (
                    f"Nested .docs-title-input/.menu-button must not duplicate filter: {chrome_typo}"
                )
                assert parse_rgba(chrome_typo["titleUnfocusedColor"])[3] == 0.0, (
                    f"Unfocused .docs-title-input must stay transparent to avoid double text, got {chrome_typo['titleUnfocusedColor']}"
                )
                assert parse_rgba(chrome_typo["labelColor"])[:3] == (230, 232, 236), (
                    f".docs-title-input-label expected #e6e8ec, got {chrome_typo['labelColor']}"
                )

                # Verify focused title input turns visible primary text on popup surface
                page.locator(".docs-title-input").focus()
                focused_title = page.evaluate(
                    "() => { const cs = getComputedStyle(document.querySelector('.docs-title-input')); return { color: cs.color, bg: cs.backgroundColor }; }"
                )
                assert parse_rgba(focused_title["color"])[:3] == (230, 232, 236), (
                    f"Focused .docs-title-input expected #e6e8ec, got {focused_title}"
                )
                assert parse_rgba(focused_title["bg"])[:3] == (43, 45, 51), (
                    f"Focused .docs-title-input expected #2b2d33, got {focused_title}"
                )
                page.evaluate("() => document.activeElement && document.activeElement.blur()")

                for label, locator in [
                    ("File menu", page.locator("#docs-file-menu")),
                    ("Title widget", page.locator("#docs-title-widget")),
                ]:
                    chroma_normal = max_png_pixel_chroma(locator.screenshot())
                    assert chroma_normal <= 25, f"{label} normal ClearType RGB fringing (max chroma={chroma_normal} > 25)"
                    locator.hover()
                    page.wait_for_timeout(50)
                    chroma_hover = max_png_pixel_chroma(locator.screenshot())
                    assert chroma_hover <= 25, f"{label} hovered ClearType RGB fringing (max chroma={chroma_hover} > 25)"

                # Assert .menu-button:hover uses translucent background and x=55..62 is unoccluded on hover
                page.locator("#docs-file-menu").hover()
                page.wait_for_timeout(50)
                file_hover_bg = parse_rgba(
                    page.evaluate("() => getComputedStyle(document.querySelector('#docs-file-menu')).backgroundColor")
                )
                assert 0.0 < file_hover_bg[3] < 1.0 and not is_bright_white(file_hover_bg), (
                    f"#docs-file-menu:hover must be translucent dark/light-tint, got {file_hover_bg}"
                )
                hdr_box = page.locator("#docs-header").bounding_box()
                file_box = page.locator("#docs-file-menu").bounding_box()
                hdr_png = page.locator("#docs-header").screenshot()
                _hw, _hh, hbpp, hrows = decode_png_rgba(hdr_png)
                fy = int(file_box["y"] - hdr_box["y"] + file_box["height"] / 2)
                overlap_file = [
                    (hrows[fy][x * hbpp], hrows[fy][x * hbpp + 1], hrows[fy][x * hbpp + 2])
                    for x in range(55, 63)
                ]
                assert any(rgb != (19, 20, 23) for rgb in overlap_file), (
                    f"#docs-branding-container occluded #docs-file-menu hover at x=55..62: {overlap_file}"
                )

                page.locator("input.docs-title-input").hover()
                page.wait_for_timeout(50)
                title_box = page.locator("input.docs-title-input").bounding_box()
                hdr_png2 = page.locator("#docs-header").screenshot()
                _hw2, _hh2, hbpp2, hrows2 = decode_png_rgba(hdr_png2)
                ty_top = int(title_box["y"] - hdr_box["y"])
                overlap_title = [
                    (hrows2[y][x * hbpp2], hrows2[y][x * hbpp2 + 1], hrows2[y][x * hbpp2 + 2])
                    for y in range(max(0, ty_top), min(len(hrows2), ty_top + 3))
                    for x in range(55, 63)
                ]
                assert any(rgb != (19, 20, 23) for rgb in overlap_title), (
                    f"#docs-branding-container occluded title hover border at x=55..62: {overlap_title}"
                )
                page.mouse.move(0, 0)

                # Assert Shadow DOM Document Tabs header & Tab 1 pill are dark
                shadow_info = page.evaluate(
                    """() => {
                        const host = document.getElementById('doc-tabs-shadow-host');
                        const sr = host.shadowRoot;
                        const root = sr.querySelector('.tabs-root');
                        const pill = sr.querySelector('.tab-pill');
                        const header = sr.querySelector('.tabs-header');
                        return {
                            sheetCount: sr.adoptedStyleSheets.length,
                            rootBg: getComputedStyle(root).backgroundColor,
                            pillBg: getComputedStyle(pill).backgroundColor,
                            pillColor: getComputedStyle(pill).color,
                            headerColor: getComputedStyle(header).color,
                        };
                    }"""
                )
                assert shadow_info["sheetCount"] >= 1, "ShadowRoot missing adoptedStyleSheets"
                assert not is_bright_white(parse_rgba(shadow_info["rootBg"])), (
                    f"Shadow DOM tabs root stayed white: {shadow_info['rootBg']}"
                )
                assert not is_bright_white(parse_rgba(shadow_info["pillBg"])), (
                    f"Shadow DOM Tab 1 pill stayed bright: {shadow_info['pillBg']}"
                )

                # Assert monochrome icon filters vs explicit preservation
                filters = page.evaluate(
                    """() => ({
                        undoIcon: getComputedStyle(document.querySelector('#undoButton .docs-icon-img-container.docs-icon-img')).filter,
                        addonsPlus: getComputedStyle(document.querySelector('[aria-label="Get add-ons"] .app-switcher-button-icon-container')).filter,
                        rulerFaceInner: getComputedStyle(document.querySelector('.docs-ruler-face-inner')).filter,
                        docsLogo: getComputedStyle(document.querySelector('.docs-branding-icon-img')).filter,
                        meetIcon: getComputedStyle(document.querySelector('.docs-icon-meet-2026-24x24')).filter,
                        avatar: getComputedStyle(document.querySelector('img.gb_4.gb_q')).filter,
                        rulerBlueHandle: getComputedStyle(document.querySelector('.docs-icon-ruler-first-indent-drag-blue500')).filter,
                        companionKeep: getComputedStyle(document.querySelector('#companion-keep-icon')).filter,
                        canvas: getComputedStyle(document.querySelector('canvas.kix-canvas-tile-content')).filter,
                        defaultColorBar: getComputedStyle(document.querySelector('#default-color-bar')).borderBottomColor,
                        customColorBar: getComputedStyle(document.querySelector('#custom-color-bar')).borderBottomColor,
                        userCaret: getComputedStyle(document.querySelector('#kix-current-user-cursor-caret')).borderLeftColor,
                        collabCaret: getComputedStyle(document.querySelector('#collaborator-cursor-caret')).borderLeftColor,
                    })"""
                )
                assert "invert" in filters["undoIcon"], f"Undo icon filter missing: {filters['undoIcon']}"
                assert "invert" in filters["addonsPlus"], f"Add-ons + filter missing: {filters['addonsPlus']}"
                assert "invert" in filters["meetIcon"], f"Meet monochrome icon must be brightened: {filters['meetIcon']}"
                assert "invert" in filters["rulerFaceInner"], f"Ruler face inner filter missing: {filters['rulerFaceInner']}"
                for kept in ["docsLogo", "avatar", "rulerBlueHandle", "companionKeep", "canvas"]:
                    assert filters[kept] == "none", f"{kept} must have filter: none, got {filters[kept]}"

                # Assert Editing & Share dropdown arrows, unified sidebar bg, chapter hover, and Tab 1 icon preservation
                ui_fixes = page.evaluate(
                    """() => {
                        const modeArrow = getComputedStyle(document.querySelector('#docs-toolbar-mode-switcher .goog-toolbar-menu-button-dropdown'));
                        const shareArrow = getComputedStyle(document.querySelector('#scb-quick-actions-menu-button .goog-flat-menu-button-dropdown'));
                        const sidebar = getComputedStyle(document.querySelector('.left-sidebar-container'));
                        const headerContents = getComputedStyle(document.querySelector('.outlines-widget-chaptered .kix-outlines-widget-header-contents'));
                        const tabIcon = getComputedStyle(document.querySelector('.chapter-item-icon .docs-icon-img'));
                        return {
                            modeArrowTop: modeArrow.borderTopColor,
                            shareArrowFilter: shareArrow.filter,
                            shareArrowTop: shareArrow.borderTopColor,
                            sidebarBg: sidebar.backgroundColor,
                            headerContentsBg: headerContents.backgroundColor,
                            tabIconFilter: tabIcon.filter,
                        };
                    }"""
                )
                assert parse_rgba(ui_fixes["modeArrowTop"])[:3] == (230, 232, 236), (
                    f"Mode switcher arrow invisible: {ui_fixes['modeArrowTop']}"
                )
                assert ui_fixes["shareArrowFilter"] == "none", (
                    f"Share dropdown arrow filter must be none, got {ui_fixes['shareArrowFilter']}"
                )
                assert parse_rgba(ui_fixes["shareArrowTop"])[:3] == (211, 227, 253), (
                    f"Share dropdown arrow expected #d3e3fd, got {ui_fixes['shareArrowTop']}"
                )
                assert parse_rgba(ui_fixes["sidebarBg"])[:3] == (19, 20, 23), (
                    f"Sidebar bg expected #131417, got {ui_fixes['sidebarBg']}"
                )
                assert parse_rgba(ui_fixes["headerContentsBg"])[:3] == (19, 20, 23), (
                    f"Header contents bg expected #131417, got {ui_fixes['headerContentsBg']}"
                )
                assert ui_fixes["tabIconFilter"] == "none", (
                    f"Tab 1 icon filter must be none, got {ui_fixes['tabIconFilter']}"
                )
                page.locator(".chapter-item").first.hover()
                page.wait_for_timeout(40)
                chapter_hover_bg = parse_rgba(
                    page.evaluate("() => getComputedStyle(document.querySelector('.chapter-item')).backgroundColor")
                )
                assert chapter_hover_bg[3] == 0.0, (
                    f".chapter-item:hover must stay transparent (no full-box hover), got {chapter_hover_bg}"
                )
                page.mouse.move(0, 0)
                assert filters["userCaret"] == "rgb(232, 240, 254)", f"User caret wrong: {filters['userCaret']}"
                assert filters["collabCaret"] == "rgb(26, 115, 232)", f"Collab caret altered: {filters['collabCaret']}"
                assert filters["defaultColorBar"] != "rgb(0, 0, 0)", "Default black color bar must brighten"
                assert filters["customColorBar"] == "rgb(217, 48, 37)", "Custom red color bar must stay red"

                # Capture dark canvas pixels (page, selection, embedded image, Path2D icons, Meeting Notes card & chips)
                dark_pixels = page.evaluate(
                    """() => {
                        const c = document.getElementById('doc-canvas');
                        const ctx = c.getContext('2d');
                        const px = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
                        return {
                            bg: px(12, 12),
                            sel: px(80, 125),
                            meetingIcon: px(224, 534),
                            hoverCard: px(400, 580),
                            dateChip: px(162, 634),
                            calChip: px(325, 634),
                            imgPatch: Array.from(ctx.getImageData(500, 366, 200, 100).data),
                        };
                    }"""
                )
                assert dark_pixels["bg"][:3] == [30, 31, 34], f"Dark page pixel expected #1e1f22, got {dark_pixels['bg']}"
                assert dark_pixels["sel"][:3] != dark_pixels["bg"][:3], "Canvas selection must be distinct from dark page"
                # Meeting notes Path2D dark-navy icon must be BRIGHT (NOT #101114 pitch black!)
                assert max(dark_pixels["meetingIcon"][:3]) >= 160, (
                    f"Meeting notes icon must be bright, got {dark_pixels['meetingIcon']}"
                )
                # Hover preview #f8f9fa card & #e8eaed Smart Chips must be DARK neutral (NOT washed-out #8e98a6!)
                for name in ["hoverCard", "dateChip", "calChip"]:
                    r, g, b = dark_pixels[name][:3]
                    chroma = max(r, g, b) - min(r, g, b)
                    assert r < 75 and g < 75 and b < 75, f"{name} too bright: {dark_pixels[name]}"
                    assert chroma <= 12, f"{name} has blue cast (chroma={chroma}): {dark_pixels[name]}"

                # Assert uniform Pages mode surfaces (chrome, ruler, sidebar match workspace #131417; ruler face inner/mask transparent; GM3 lowest surface matches page)
                pages_uniform = page.evaluate(
                    """() => {
                        const cs = (s) => {
                            const el = document.querySelector(s);
                            return el ? getComputedStyle(el) : null;
                        };
                        const root = getComputedStyle(document.documentElement);
                        return {
                            chromeBg: cs('#docs-chrome')?.backgroundColor,
                            rulerBg: cs('.docs-ruler-background')?.backgroundColor,
                            rulerFaceBg: cs('.docs-ruler-face')?.backgroundColor,
                            rulerInnerBg: cs('.docs-ruler-face-inner')?.backgroundColor,
                            rulerMaskOpacity: cs('.docs-ruler-mask') ? parseFloat(cs('.docs-ruler-mask').opacity) : 0,
                            companionBg: cs('.companion-app-switcher-container')?.backgroundColor,
                            companionSepBg: cs('.companion-app-switcher-separator')?.backgroundColor,
                            gm3Lowest: root.getPropertyValue('--gm3-sys-color-surface-container-lowest').trim(),
                            gm3Surface: root.getPropertyValue('--gm3-sys-color-surface').trim(),
                        };
                    }"""
                )
                assert parse_rgba(pages_uniform["chromeBg"])[:3] == (19, 20, 23), (
                    f"Pages #docs-chrome expected #131417, got {pages_uniform['chromeBg']}"
                )
                assert parse_rgba(pages_uniform["rulerBg"])[:3] == (19, 20, 23), (
                    f"Pages .docs-ruler-background expected #131417, got {pages_uniform['rulerBg']}"
                )
                assert parse_rgba(pages_uniform["rulerFaceBg"])[:3] == (19, 20, 23), (
                    f"Pages .docs-ruler-face expected #131417, got {pages_uniform['rulerFaceBg']}"
                )
                assert parse_rgba(pages_uniform["rulerInnerBg"])[3] == 0.0, (
                    f".docs-ruler-face-inner must stay transparent, got {pages_uniform['rulerInnerBg']}"
                )
                assert pages_uniform["rulerMaskOpacity"] == 0.0, (
                    f".docs-ruler-mask must be hidden (opacity 0), got {pages_uniform['rulerMaskOpacity']}"
                )
                if pages_uniform["companionBg"] is not None:
                    assert parse_rgba(pages_uniform["companionBg"])[:3] == (19, 20, 23), (
                        f"Pages .companion-app-switcher-container expected #131417, got {pages_uniform['companionBg']}"
                    )
                if pages_uniform["companionSepBg"] is not None:
                    assert parse_rgba(pages_uniform["companionSepBg"])[3] == 0.0, (
                        f".companion-app-switcher-separator must stay transparent, got {pages_uniform['companionSepBg']}"
                    )
                assert pages_uniform["gm3Lowest"] == pages_uniform["gm3Surface"], (
                    f"GM3 surface-container-lowest must match surface, got {pages_uniform}"
                )

                # Capture exact layout bounding rects in Dark Pages mode to prove 0px toggle shift
                rect_selectors = [
                    "#doc-canvas",
                    ".kix-page-paginated",
                    ".docs-omnibox-autocomplete",
                    "input.docs-omnibox-input",
                    "#zoomSelect input",
                    "#fontSizeSelect input",
                    "#docs-toolbar-mode-switcher",
                    "#docs-toolbar-wrapper",
                    "#kix-horizontal-ruler",
                    "#workspace-onegoogle-pep-container .javascriptMaterialdesignGm3WizButtonFilledTonal-button",
                ]
                read_layout_rects_js = """(sels) => {
                    const out = {};
                    for (const sel of sels) {
                        const r = document.querySelector(sel).getBoundingClientRect();
                        out[sel] = { x: r.x, y: r.y, width: r.width, height: r.height };
                    }
                    return out;
                }"""
                dark_layout_rects = page.evaluate(read_layout_rects_js, rect_selectors)

                # Verify Keep page white keeps 0px layout shift and transparent page border-color/outline-color (no 1px ring jump)
                charcoal_edge = page.evaluate("() => { const cs = getComputedStyle(document.querySelector('.kix-page-paginated')); return { shadow: cs.boxShadow, border: cs.borderTopColor, outline: cs.outlineColor }; }")
                assert "1px" not in charcoal_edge["shadow"], f"Charcoal page should not have a 1px outer ring, got {charcoal_edge}"
                assert parse_rgba(charcoal_edge["border"])[3] == 0.0 and parse_rgba(charcoal_edge["outline"])[3] == 0.0, f"Charcoal page border/outline should be transparent, got {charcoal_edge}"
                page.evaluate("() => document.documentElement.setAttribute('data-gddm-light-page', '1')")
                page.wait_for_timeout(100)
                lp_edge = page.evaluate("() => { const cs = getComputedStyle(document.querySelector('.kix-page-paginated')); return { shadow: cs.boxShadow, border: cs.borderTopColor, outline: cs.outlineColor }; }")
                lp_rects = page.evaluate(read_layout_rects_js, rect_selectors)
                assert lp_edge == charcoal_edge, f"Keep page white edge changed: dark={charcoal_edge}, lightPage={lp_edge}"
                assert lp_rects == dark_layout_rects, f"Keep page white caused layout shift: dark={dark_layout_rects}, lightPage={lp_rects}"
                page.evaluate("() => { document.documentElement.setAttribute('data-gddm-light-page', '0'); document.documentElement.setAttribute('data-gddm-preset', 'oled'); }")
                page.wait_for_timeout(100)
                oled_edge = page.evaluate("() => { const cs = getComputedStyle(document.querySelector('.kix-page-paginated')); return { border: cs.borderTopColor, outline: cs.outlineColor }; }")
                assert parse_rgba(oled_edge["border"])[:3] == (38, 41, 51) and parse_rgba(oled_edge["outline"])[:3] == (38, 41, 51), f"OLED dark page should keep subtle #262933 border/outline, got {oled_edge}"
                page.evaluate("() => document.documentElement.setAttribute('data-gddm-preset', 'charcoal')")
                page.wait_for_timeout(100)

                page.screenshot(path=str(SCREENSHOT_DIR / "01-dark-pages.png"))

                # 4. Pageless mode check (chrome, ruler, sidebar, and editor must all be uniform #1e1f22)
                page.click("#toggle-mode")
                page.wait_for_timeout(150)
                pageless_uniform = page.evaluate(
                    """() => {
                        const bg = (s) => {
                            const el = document.querySelector(s);
                            return el ? getComputedStyle(el).backgroundColor : null;
                        };
                        return {
                            editorBg: bg('.kix-appview-editor'),
                            chromeBg: bg('#docs-chrome'),
                            sidebarBg: bg('.left-sidebar-container'),
                            rulerBg: bg('.docs-ruler-background'),
                            rulerFaceBg: bg('.docs-ruler-face'),
                            companionBg: bg('.companion-app-switcher-container'),
                        };
                    }"""
                )
                for key, val in pageless_uniform.items():
                    if val is None:
                        continue
                    assert parse_rgba(val)[:3] == (30, 31, 34), (
                        f"Pageless {key} expected uniform #1e1f22, got {val}"
                    )
                # Also verify live Google Docs Pageless pattern (.kix-pageless-mode without body.docs-body-pageless)
                page.evaluate("() => document.body.classList.remove('docs-body-pageless')")
                page.wait_for_timeout(50)
                pageless_has = page.evaluate(
                    """() => {
                        const bg = (s) => {
                            const el = document.querySelector(s);
                            return el ? getComputedStyle(el).backgroundColor : null;
                        };
                        return {
                            chromeBg: bg('#docs-chrome'),
                            sidebarBg: bg('.left-sidebar-container'),
                            rulerBg: bg('.docs-ruler-background'),
                            rulerFaceBg: bg('.docs-ruler-face'),
                        };
                    }"""
                )
                for key, val in pageless_has.items():
                    assert parse_rgba(val)[:3] == (30, 31, 34), (
                        f"Live-Docs :has(.kix-pageless-mode) {key} expected #1e1f22, got {val}"
                    )
                page.evaluate("() => document.body.classList.add('docs-body-pageless')")
                page.screenshot(path=str(SCREENSHOT_DIR / "02-dark-pageless.png"))

                # Back to Pages + Portals & Dialogs ON
                page.click("#toggle-mode")
                page.click("#toggle-portals")
                page.wait_for_timeout(150)
                for psel in [
                    "#portal-file-menu",
                    "#portal-font-menu",
                    "#portal-color-palette",
                    "#portal-mode-menu",
                    "#portal-inline-fab",
                    "#portal-link-card",
                    "#portal-emoji-picker",
                    "#portal-smart-chips",
                    "#portal-find-bar",
                    "#portal-find-bar input",
                    "#portal-word-count",
                    "#portal-watermark-sheet",
                    "#portal-building-blocks",
                    "#portal-building-blocks .building-block-card-content-container",
                    "#portal-header-footer .appsKixClientUiWizHeaderFooterSurfaceHeaderFooterSurface",
                    "#portal-table-picker .goog-dimension-picker",
                    "#portal-table-picker .goog-dimension-picker-unhighlighted",
                ]:
                    assert_not_white_box(page, psel)
                swatch_filter = page.evaluate(
                    "() => getComputedStyle(document.querySelector('.docs-material-colorpalette-cell')).filter"
                )
                assert swatch_filter == "none", f"Color swatch filter must be none, got {swatch_filter}"
                page.locator("#portals-layer").scroll_into_view_if_needed()
                page.wait_for_timeout(100)
                page.screenshot(path=str(SCREENSHOT_DIR / "03-dark-portals-dialogs.png"), full_page=True)
                page.evaluate("() => window.scrollTo(0, 0)")
                page.click("#toggle-portals")

                # 5. Light mode toggled OFF -> verify #ffffff canvas + bit-exact drawImage pixels!
                page.click("#toggle-dark")
                page.wait_for_timeout(200)
                light_pixels = page.evaluate(
                    """() => {
                        const c = document.getElementById('doc-canvas');
                        const ctx = c.getContext('2d');
                        const bg = Array.from(ctx.getImageData(12, 12, 1, 1).data);
                        const imgPatch = Array.from(ctx.getImageData(500, 366, 200, 100).data);
                        return { bg, imgPatch };
                    }"""
                )
                assert light_pixels["bg"][:3] == [255, 255, 255], f"Light page expected #ffffff, got {light_pixels['bg']}"
                assert light_pixels["imgPatch"] == dark_pixels["imgPatch"], (
                    "Embedded drawImage pixels differed between Light and Dark mode!"
                )
                light_layout_rects = page.evaluate(read_layout_rects_js, rect_selectors)
                for sel in rect_selectors:
                    dr, lr = dark_layout_rects[sel], light_layout_rects[sel]
                    assert dr == lr, (
                        f"Layout shift detected on {sel} between Dark and Light mode: dark={dr}, light={lr}"
                    )
                page.screenshot(path=str(SCREENSHOT_DIR / "04-light-toggled-off.png"))

                # 6. Dark mode ON + Print emulation -> verify 0px toggle-back shift and #ffffff print backgrounds & canvas
                page.click("#toggle-dark")
                page.wait_for_timeout(150)
                dark_again_rects = page.evaluate(read_layout_rects_js, rect_selectors)
                for sel in rect_selectors:
                    assert dark_again_rects[sel] == light_layout_rects[sel], (
                        f"Layout shift detected on {sel} toggling back to Dark: dark={dark_again_rects[sel]}, light={light_layout_rects[sel]}"
                    )
                page.emulate_media(media="print")
                page.evaluate("() => window.dispatchEvent(new Event('beforeprint'))")
                page.wait_for_timeout(200)
                print_editor_bg = parse_rgba(
                    page.evaluate("() => getComputedStyle(document.querySelector('.kix-appview-editor')).backgroundColor")
                )
                print_canvas_bg = page.evaluate(
                    "() => Array.from(document.getElementById('doc-canvas').getContext('2d').getImageData(12, 12, 1, 1).data)"
                )
                assert print_editor_bg[:3] == (255, 255, 255), f"Print editor bg expected white, got {print_editor_bg}"
                assert print_canvas_bg[:3] == [255, 255, 255], f"Print canvas bg expected white, got {print_canvas_bg}"
                page.screenshot(path=str(SCREENSHOT_DIR / "05-print-preview.png"))

                print("E2E_CHROMIUM_ALL_PASSED")
            finally:
                context.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
