"""Automated verification of consolidated assets, offline file:// packs, and papers.json schema."""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent


def test_seamless_textures_exist_and_tile_cleanly() -> None:
    for name in ("wall-plaster.webp", "wall-concrete.webp", "paper-grain.webp"):
        path = ROOT / "assets" / "textures" / name
        assert path.exists(), f"Missing texture {name}"
        img = Image.open(path)
        assert img.size == (512, 512), f"{name} expected 512x512, got {img.size}"

        arr = np.asarray(img.convert("RGB"), dtype=np.float32)
        h_delta = float(np.abs(arr[:, 0, :] - arr[:, -1, :]).mean())
        v_delta = float(np.abs(arr[0, :, :] - arr[-1, :, :]).mean())
        assert (h_delta + v_delta) / 2.0 < 8.0, f"{name} tile edges are not seamless"


def test_hardware_pngs_have_true_alpha_transparency() -> None:
    for name in ("clip-binder.png", "cable-mount.png", "cable-mount-mid.png", "cable-coupler.png"):
        path = ROOT / "assets" / "hardware" / name
        assert path.exists(), f"Missing hardware asset {name}"
        img = Image.open(path)
        assert img.mode == "RGBA", f"{name} must be RGBA transparent PNG"
        alpha_min, alpha_max = img.getextrema()[3]
        assert alpha_min == 0 and alpha_max == 255, f"{name} lacks true transparent background"


def test_publisher_svg_icons_valid_xml() -> None:
    expected = {"elsevier.svg", "nature.svg", "springer.svg", "ieee.svg", "mdpi.svg", "taylor.svg"}
    icon_dir = ROOT / "assets" / "icons"
    found = {p.name for p in icon_dir.glob("*.svg")}
    assert expected.issubset(found), f"Missing publisher icons: {expected - found}"
    for svg_path in icon_dir.glob("*.svg"):
        tree = ET.parse(svg_path)
        assert tree.getroot().tag.endswith("svg")


def test_consolidated_index_and_offline_bundles_present() -> None:
    index_html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert "<!--__INLINE_STYLES__-->" not in index_html
    assert "<!--__INLINE_SCRIPTS__-->" not in index_html
    assert "./assets/textures/wall-plaster.webp" in index_html
    assert "../../assets/" not in index_html

    assert (ROOT / "论文展示墙.vbs").exists()
    assert not (ROOT / "start_gallery.bat").exists()
    assert (ROOT / "assets" / "vendor" / "pdfjs" / "pdf.min.js").exists()
    assert (ROOT / "assets" / "vendor" / "pdfjs" / "pdf.worker.min.js").exists()
    assert (ROOT / "assets" / "vendor" / "qrcode.min.js").exists()
    assert (ROOT / "assets" / "data" / "papers-bundle.js").exists()
    assert len(list((ROOT / "assets" / "vendor" / "pdfjs" / "cmaps").glob("*.bcmap"))) > 100


def test_papers_json_and_real_bipv_pdf_integrity() -> None:
    data = json.loads((ROOT / "papers.json").read_text(encoding="utf-8"))
    assert data["galleryTitle"]
    assert len(data["papers"]) >= 1

    bipv = data["papers"][0]
    assert bipv["doi"] == "10.1016/j.rineng.2026.113363"
    assert bipv["journal"] == "Results in Engineering"
    assert bipv["year"] == 2026

    pdf_path = ROOT / bipv["pdfUrl"].lstrip("./")
    assert pdf_path.exists(), f"Missing linked PDF: {pdf_path}"
    assert pdf_path.with_name(f"{pdf_path.name}.js").exists(), "Missing lazy file:// PDF pack"
    doc = pymupdf.open(pdf_path)
    assert len(doc) == 19
    doc.close()

    cover_path = ROOT / bipv["firstPageImg"].lstrip("./")
    assert cover_path.exists(), f"Missing cover WebP: {cover_path}"
    cov = Image.open(cover_path)
    assert cov.width >= 700 and cov.height > cov.width


def test_github_repo_packaging_and_showcase_assets() -> None:
    required_files = [
        "README.md",
        "README_EN.md",
        "LICENSE",
        "pyproject.toml",
        ".gitignore",
        "CONTRIBUTING.md",
        "showcase.html",
        ".github/workflows/deploy-pages.yml",
        ".github/workflows/ci.yml",
        ".github/ISSUE_TEMPLATE/bug_report.md",
        ".github/ISSUE_TEMPLATE/feature_request.md",
        "docs/screenshots/wall-gallery-warm.png",
        "docs/screenshots/reader-silky-pdf.png",
        "docs/screenshots/promo-landing.png",
    ]
    for rel in required_files:
        assert (ROOT / rel).exists(), f"Missing GitHub repo file: {rel}"

