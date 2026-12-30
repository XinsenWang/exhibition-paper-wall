"""Headless Chromium Playwright E2E tests verifying BOTH launch modes:
1. Zero-server direct double-click mode (`file:///.../index.html`) — no Python/HTTP server at all!
2. Static HTTP / GitHub Pages deployment mode (`http://127.0.0.1:<port>/`)
"""

from __future__ import annotations

import functools
import threading
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

from gallery import ExhibitionHandler, ReusableTCPServer

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def http_server_url():
    handler = functools.partial(ExhibitionHandler, directory=str(ROOT))
    httpd = ReusableTCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{port}/"
    httpd.shutdown()
    httpd.server_close()


def _run_full_gallery_checks(target_url: str) -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []
    failed_requests: list[str] = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.on(
            "response",
            lambda res: failed_requests.append(f"{res.status} {res.url}")
            if res.status >= 400 and "fonts.googleapis.com" not in res.url and "fonts.gstatic.com" not in res.url
            else None,
        )

        page.route(
            "https://fonts.googleapis.com/**",
            lambda route: route.fulfill(status=200, content_type="text/css", body=""),
        )
        page.route(
            "https://fonts.gstatic.com/**",
            lambda route: route.fulfill(status=200, content_type="font/woff2", body=b""),
        )

        page.goto(target_url, wait_until="load")
        page.wait_for_selector('.paper-sheet-button[data-paper-id="paper-2026-01"]')
        page.wait_for_timeout(250)

        # 1. Verify images, strict A4 aspect ratio, and scannable DOI QR code
        img_status = page.evaluate(
            """() => Array.from(document.images).map(img => ({
                src: img.getAttribute('src'),
                complete: img.complete,
                naturalWidth: img.naturalWidth
            }))"""
        )
        assert len(img_status) >= 5
        for info in img_status:
            assert info["complete"] and info["naturalWidth"] > 0, f"Broken image: {info}"

        sheet_box = page.locator('.paper-sheet-button[data-paper-id="paper-2026-01"]').bounding_box()
        assert sheet_box is not None
        assert abs((sheet_box["width"] / sheet_box["height"]) - (210 / 297)) < 0.02

        qr_path_d = page.locator(".plaque-qr-wrap svg path").first.get_attribute("d")
        assert qr_path_d and len(qr_path_d) > 200

        # 2. Click paper -> Silky FLIP take-down & full 19-page PDF.js reader
        page.locator('.paper-sheet-button[data-paper-id="paper-2026-01"]').click()
        page.wait_for_selector("#reader-overlay.is-open.is-settled", timeout=5000)

        page.wait_for_function(
            """() => {
                const total = document.getElementById('reader-page-total')?.textContent || '';
                const canvas = document.querySelector('.reader-page-frame[data-page="1"] canvas');
                const preview = document.querySelector('.reader-page-frame[data-page="1"] .reader-page-preview');
                return total.includes('19') && canvas && canvas.width > 200 && preview && preview.classList.contains('is-faded');
            }""",
            timeout=20000,
        )

        non_white_ratio = page.evaluate(
            """() => {
                const c = document.querySelector('.reader-page-frame[data-page="1"] canvas');
                const ctx = c.getContext('2d');
                const data = ctx.getImageData(0, 0, c.width, c.height).data;
                let dark = 0;
                for (let i = 0; i < data.length; i += 16) {
                    if (data[i] < 220 || data[i+1] < 220 || data[i+2] < 220) dark++;
                }
                return dark / (data.length / 16);
            }"""
        )
        assert non_white_ratio > 0.03, f"PDF page 1 canvas appears blank ({non_white_ratio})"

        # Academic Dossier & Citation switching
        assert "Xinsen Wang" in page.locator(".dossier-author-self").inner_text()
        assert "results in engineering" in page.locator("#dossier-venue").inner_text().lower()
        page.locator('[data-cite-style="apa"]').click()
        assert "(2026)." in page.locator("#citation-code").inner_text()
        page.locator('[data-cite-style="gbt"]').click()
        assert "[J]." in page.locator("#citation-code").inner_text()

        # Single-page flip mode to page 2
        page.locator("#reader-mode-single").click()
        page.locator("#reader-next-page").click()
        page.wait_for_function(
            """() => {
                const val = document.getElementById('reader-page-input')?.value;
                const c2 = document.querySelector('.reader-page-frame[data-page="2"] canvas');
                return val === '2' && c2 && c2.width > 200;
            }""",
            timeout=10000,
        )

        # Reverse FLIP close restores paper cleanly under binder clips
        page.locator("#dossier-close-btn").click()
        page.wait_for_function(
            """() => !document.getElementById('reader-overlay').classList.contains('is-open')
                && !document.querySelector('.paper-hang-unit').classList.contains('is-detached')""",
            timeout=5000,
        )

        # Capsule controls & Scheme B academic fallback
        page.locator("#toggle-lighting").click()
        assert page.evaluate("document.documentElement.getAttribute('data-lighting')") == "daylight-museum"
        page.locator("#toggle-lighting").click()

        page.locator("#open-manager").click()
        page.wait_for_selector("#manager-backdrop.is-open")
        page.locator("#manager-new-paper").click()
        page.fill("#f-title", "In-Press Test Manuscript")
        page.fill("#f-authors", "Xinsen Wang, Co-Author")
        page.fill("#f-journal", "Building and Environment")
        page.fill("#f-publisher", "Elsevier")
        page.fill("#f-year", "2025")
        page.click('button[type="submit"][form="manager-paper-form"]')
        page.locator("#manager-close-btn").click()
        assert page.locator(".paper-typeset-fallback").count() == 1

        browser.close()

    assert not console_errors, f"Console errors on {target_url}: {console_errors}"
    assert not page_errors, f"Page errors on {target_url}: {page_errors}"
    assert not failed_requests, f"Failed HTTP requests on {target_url}: {failed_requests}"


def test_direct_double_click_file_protocol() -> None:
    """Verify opening index.html directly via file:// with ZERO server & ZERO terminal."""
    file_url = (ROOT / "index.html").resolve().as_uri()
    _run_full_gallery_checks(file_url)


def test_static_http_github_pages_mode(http_server_url: str) -> None:
    """Verify serving the exact same consolidated directory over HTTP / GitHub Pages."""
    _run_full_gallery_checks(http_server_url)


def test_promotional_showcase_page_interactive() -> None:
    """Verify showcase.html opens cleanly on file:// with zero errors, bilingual toggle, and 3D layer inspector."""
    console_errors: list[str] = []
    page_errors: list[str] = []
    url = (ROOT / "showcase.html").resolve().as_uri()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        page = context.new_page()
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.route(
            "https://fonts.googleapis.com/**",
            lambda route: route.fulfill(status=200, content_type="text/css", body=""),
        )
        page.route(
            "https://fonts.gstatic.com/**",
            lambda route: route.fulfill(status=200, content_type="font/woff2", body=b""),
        )

        page.goto(url, wait_until="load")
        page.wait_for_timeout(250)

        # Verify all showcase images loaded cleanly
        imgs = page.evaluate(
            """() => Array.from(document.images).map(i => ({
                src: i.getAttribute('src'),
                complete: i.complete,
                w: i.naturalWidth
            }))"""
        )
        assert len(imgs) >= 6
        for item in imgs:
            assert item["complete"] and item["w"] > 0, f"Broken showcase image: {item}"

        # Test bilingual switch ZH -> EN -> ZH
        page.locator("#lang-toggle").click()
        assert "Private Gallery" in page.locator(".hero-title").inner_text()
        page.locator("#lang-toggle").click()
        assert "私人美术馆" in page.locator(".hero-title").inner_text()

        # Test hero screenshot switcher
        page.locator('.showcase-tab[data-shot="reader"]').click()
        assert page.locator("#shot-reader").evaluate("el => el.classList.contains('is-active')")

        # Test 7-layer interactive 3D exploded inspector
        page.locator('.layer-row[data-layer="5"]').click()
        assert "LAYER 05" in page.locator("#iso-active-label").inner_text()
        page.locator("#iso-explode-toggle").click()
        assert page.locator("#iso-stack").evaluate("el => el.classList.contains('is-collapsed')")

        browser.close()

    assert not console_errors, f"Showcase console errors: {console_errors}"
    assert not page_errors, f"Showcase page errors: {page_errors}"

