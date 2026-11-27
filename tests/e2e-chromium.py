#!/usr/bin/env python3
"""Real-Chromium E2E verification for Dark Mode for Google Docs."""

import functools
import http.server
import os
import pathlib
import socketserver
import tempfile
import threading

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
                popup.set_viewport_size({"width": 320, "height": 420})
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

                popup.click('.preset-card[data-preset="charcoal"]')
                popup.wait_for_timeout(150)
                stored = popup.evaluate(
                    "() => new Promise(r => chrome.storage.local.get(null, r))"
                )
                assert stored["preset"] == "charcoal"
                assert not popup_errors, f"Popup console/CSP errors: {popup_errors}"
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

                # Assert single-pill Menus omnibox (inset box-shadow, 0px border), transparent inner toolbars, & seamless 100% zoom
                toolbar_polish = page.evaluate(
                    """() => {
                        const omniWrap = getComputedStyle(document.querySelector('#docs-omnibox-toolbar'));
                        const primary = getComputedStyle(document.querySelector('#docs-primary-toolbars'));
                        const toolbar = getComputedStyle(document.querySelector('#docs-toolbar'));
                        const side = getComputedStyle(document.querySelector('#docs-side-toolbar'));
                        const pill = getComputedStyle(document.querySelector('.docs-omnibox-autocomplete'));
                        const omniInput = getComputedStyle(document.querySelector('input.docs-omnibox-input'));
                        const zoomInput = getComputedStyle(document.querySelector('#zoomSelect input'));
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
                            pillShadow: pill.boxShadow,
                            omniInputBg: omniInput.backgroundColor,
                            omniInputBorderW: parseFloat(omniInput.borderTopWidth),
                            omniInputBorderColor: omniInput.borderTopColor,
                            zoomInputBg: zoomInput.backgroundColor,
                            zoomInputBorderW: parseFloat(zoomInput.borderTopWidth),
                            zoomInputBorderColor: zoomInput.borderTopColor,
                            modeRadius: parseFloat(mode.borderTopLeftRadius),
                            modeBorderW: parseFloat(mode.borderTopWidth),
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
                assert toolbar_polish["pillBorderW"] == 0.0, (
                    f".docs-omnibox-autocomplete must have 0px border (use inset box-shadow), got {toolbar_polish['pillBorderW']}"
                )
                assert "inset" in toolbar_polish["pillShadow"], (
                    f".docs-omnibox-autocomplete must use inset box-shadow, got {toolbar_polish['pillShadow']}"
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
                assert toolbar_polish["modeRadius"] >= 16.0, (
                    f"#docs-toolbar-mode-switcher must be a pill (>=16px), got {toolbar_polish['modeRadius']}"
                )
                assert toolbar_polish["modeBorderW"] == 0.0, (
                    f"#docs-toolbar-mode-switcher must have 0px border, got {toolbar_polish['modeBorderW']}"
                )
                assert "inset" in toolbar_polish["modeShadow"], (
                    f"#docs-toolbar-mode-switcher must use inset box-shadow, got {toolbar_polish['modeShadow']}"
                )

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
                assert "invert" in filters["rulerFaceInner"], f"Ruler face inner filter missing: {filters['rulerFaceInner']}"
                for kept in ["docsLogo", "meetIcon", "avatar", "rulerBlueHandle", "companionKeep", "canvas"]:
                    assert filters[kept] == "none", f"{kept} must have filter: none, got {filters[kept]}"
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

                page.screenshot(path=str(SCREENSHOT_DIR / "01-dark-pages.png"))

                # 4. Pageless mode check
                page.click("#toggle-mode")
                page.wait_for_timeout(150)
                pageless_bg = parse_rgba(
                    page.evaluate("() => getComputedStyle(document.querySelector('.kix-appview-editor')).backgroundColor")
                )
                assert pageless_bg[:3] == (30, 31, 34), f"Pageless editor bg expected #1e1f22, got {pageless_bg}"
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
                page.screenshot(path=str(SCREENSHOT_DIR / "04-light-toggled-off.png"))

                # 6. Dark mode ON + Print emulation -> verify #ffffff backgrounds & canvas
                page.click("#toggle-dark")
                page.wait_for_timeout(150)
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
