"""Unified CLI for the Exhibition Paper Wall.

Consolidates asset generation, single-entry index.html bundling, zero-server
file:// offline data/PDF bundle synchronization, adding new PDFs, and optional
HTTP preview into one clean script.

Usage:
    python gallery.py build              # Bundle src/ into index.html + sync offline file:// packs
    python gallery.py add paper.pdf      # Ingest a PDF, render WebP cover, update papers.json & rebuild
    python gallery.py assets             # Regenerate seamless textures, hardware PNGs & publisher SVGs
    python gallery.py serve [--open]     # Optional local HTTP preview server (for GitHub Pages parity)
"""

from __future__ import annotations

import argparse
import base64
import functools
import http.server
import json
import mimetypes
import re
import shutil
import socketserver
import webbrowser
from pathlib import Path
from typing import ClassVar

import numpy as np
import pymupdf
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent
ARTIFACT_DIR = Path(
    r"C:\Users\u1328\.gemini\antigravity\brain\17794123-fea0-4bab-8461-8da01678b78c"
)

CSS_ORDER = [
    "tokens.css",
    "wall.css",
    "paper.css",
    "reader.css",
    "controls.css",
]

JS_ORDER = [
    "publisher-icons.js",
    "data.js",
    "pdf-engine.js",
    "wall-renderer.js",
    "reader-modal.js",
    "pan-zoom.js",
    "manager-modal.js",
    "app.js",
]

TEXTURE_SOURCES = {
    "wall-plaster": ARTIFACT_DIR / "gallery_plaster_wall_texture_1798634092706.jpg",
    "wall-concrete": ARTIFACT_DIR / "shimizu_concrete_seamless_1798634092701.jpg",
    "paper-grain": ARTIFACT_DIR / "warm_white_archival_paper_texture_1798634090763.jpg",
}


# ---------------------------------------------------------------------------
# 1. Physical Texture, Hardware & Cover Asset Pipeline
# ---------------------------------------------------------------------------


def equalize_illumination(arr: np.ndarray, sigma_ratio: float = 0.14) -> np.ndarray:
    """Remove low-frequency lighting gradient across tile borders while keeping grain."""
    h, w, _c = arr.shape
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    radius = max(16, int(min(h, w) * sigma_ratio))
    blurred = np.asarray(img.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32)
    mean_color = arr.mean(axis=(0, 1), keepdims=True)
    return np.clip(arr - blurred + mean_color, 0, 255)


def make_toroidal_seamless(img: Image.Image, target_size: int = 512, blend_frac: float = 0.25) -> Image.Image:
    """Produce a mathematically seamless tile using half-offset cosine blending."""
    img = img.convert("RGB")
    side = min(img.size)
    left = (img.width - side) // 2
    top = (img.height - side) // 2
    img = img.crop((left, top, left + side, top + side))
    if side > target_size * 2:
        img = img.resize((target_size * 2, target_size * 2), Image.Resampling.LANCZOS)
    elif side < target_size:
        img = img.resize((target_size, target_size), Image.Resampling.LANCZOS)

    arr = equalize_illumination(np.asarray(img, dtype=np.float32))
    n = arr.shape[0]
    half = n // 2
    shifted = np.roll(np.roll(arr, half, axis=0), half, axis=1)

    axis = np.linspace(-1.0, 1.0, n, dtype=np.float32)
    yy, xx = np.meshgrid(axis, axis, indexing="ij")
    border_dist = np.minimum(1.0 - np.abs(xx), 1.0 - np.abs(yy))
    mask = np.clip(border_dist / max(blend_frac, 0.05), 0.0, 1.0)
    mask = (0.5 - 0.5 * np.cos(np.pi * mask))[..., None]

    blended = arr * mask + shifted * (1.0 - mask)
    out = Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8))
    if out.width != target_size:
        out = out.resize((target_size, target_size), Image.Resampling.LANCZOS)
    return out


def _eval_cubic_bezier(p0, p1, p2, p3, n: int = 120) -> np.ndarray:
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)[:, None]
    u = 1.0 - t
    return (u**3) * p0 + 3 * (u**2) * t * p1 + 3 * u * (t**2) * p2 + (t**3) * p3


def _render_chrome_wire_sdf(
    w: int,
    h: int,
    polyline: np.ndarray,
    radius: float,
    brightness: float = 1.0,
) -> Image.Image:
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    pts = polyline.astype(np.float32)
    a, b = pts[:-1], pts[1:]
    ab = b - a
    ab_len2 = np.sum(ab * ab, axis=1) + 1e-8

    x0 = max(0, int(pts[:, 0].min() - radius - 4))
    x1 = min(w, int(pts[:, 0].max() + radius + 5))
    y0 = max(0, int(pts[:, 1].min() - radius - 4))
    y1 = min(h, int(pts[:, 1].max() + radius + 5))

    sub_x, sub_y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
    sub_d2 = np.full(sub_x.shape, 1e12, dtype=np.float32)
    sub_nx = np.zeros(sub_x.shape, dtype=np.float32)
    sub_ny = np.zeros(sub_x.shape, dtype=np.float32)
    sub_tg = np.zeros(sub_x.shape, dtype=np.float32)

    n_seg = len(a)
    for i in range(n_seg):
        ax, ay = a[i]
        abx, aby = ab[i]
        px, py = sub_x - ax, sub_y - ay
        proj = np.clip((px * abx + py * aby) / ab_len2[i], 0.0, 1.0)
        dx, dy = px - proj * abx, py - proj * aby
        d2 = dx * dx + dy * dy
        closer = d2 < sub_d2
        if np.any(closer):
            sub_d2[closer] = d2[closer]
            sub_nx[closer] = dx[closer]
            sub_ny[closer] = dy[closer]
            sub_tg[closer] = (i + proj[closer]) / n_seg

    min_d2 = np.full((h, w), 1e12, dtype=np.float32)
    best_nx = np.zeros((h, w), dtype=np.float32)
    best_ny = np.zeros((h, w), dtype=np.float32)
    best_tg = np.zeros((h, w), dtype=np.float32)
    min_d2[y0:y1, x0:x1] = sub_d2
    best_nx[y0:y1, x0:x1] = sub_nx
    best_ny[y0:y1, x0:x1] = sub_ny
    best_tg[y0:y1, x0:x1] = sub_tg

    dist = np.sqrt(min_d2)
    alpha = np.clip((radius + 0.85 - dist) / 1.7, 0.0, 1.0)
    r_norm = np.clip(dist / max(radius, 1e-4), 0.0, 0.999)
    nx = best_nx / max(radius, 1e-4)
    ny = best_ny / max(radius, 1e-4)
    nz = np.sqrt(np.clip(1.0 - r_norm * r_norm, 0.0, 1.0))

    ndotl1 = np.clip(nx * -0.28 + ny * -0.78 + nz * 0.56, 0.0, 1.0)
    ndotl2 = np.clip(nx * 0.62 + ny * -0.20 + nz * 0.76, 0.0, 1.0)
    spec = np.power(np.clip(nx * -0.35 + ny * -0.60 + nz * 0.72, 0.0, 1.0), 14.0)
    spec2 = np.power(np.clip(nx * 0.55 + ny * -0.25 + nz * 0.80, 0.0, 1.0), 22.0)
    brush = 1.0 + 0.04 * np.sin(best_tg * 95.0)
    rim_dark = 0.42 + 0.58 * np.power(nz, 0.55)

    val = (58.0 + 132.0 * ndotl1 + 42.0 * ndotl2 + 115.0 * spec + 48.0 * spec2) * rim_dark * brush * brightness
    rgba = np.stack(
        [np.clip(val * 0.985, 0, 255), np.clip(val * 0.995, 0, 255), np.clip(val * 1.025, 0, 255), alpha * 255.0],
        axis=-1,
    ).astype(np.uint8)
    return Image.fromarray(rgba)


def render_binder_clip(dst_path: Path, target_height: int = 340) -> None:
    """Render an SDF-shaded matte-black spring steel + brushed stainless binder clip PNG."""
    W, H = 560, 760
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    def make_wire_curve(y_shift: float = 0.0, x_spread: float = 1.0) -> np.ndarray:
        cx = W / 2.0
        left_leg = _eval_cubic_bezier(
            np.array([cx - 64 * x_spread, 495 + y_shift]),
            np.array([cx - 56 * x_spread, 370 + y_shift]),
            np.array([cx - 98 * x_spread, 220 + y_shift]),
            np.array([cx - 88 * x_spread, 146 + y_shift]),
            n=90,
        )
        top_arch = _eval_cubic_bezier(
            np.array([cx - 88 * x_spread, 146 + y_shift]),
            np.array([cx - 76 * x_spread, 64 + y_shift]),
            np.array([cx + 76 * x_spread, 64 + y_shift]),
            np.array([cx + 88 * x_spread, 146 + y_shift]),
            n=90,
        )
        right_leg = _eval_cubic_bezier(
            np.array([cx + 88 * x_spread, 146 + y_shift]),
            np.array([cx + 98 * x_spread, 220 + y_shift]),
            np.array([cx + 56 * x_spread, 370 + y_shift]),
            np.array([cx + 64 * x_spread, 495 + y_shift]),
            n=90,
        )
        return np.vstack([left_leg, top_arch[1:], right_leg[1:]])

    canvas.alpha_composite(_render_chrome_wire_sdf(W, H, make_wire_curve(-16.0, 0.95), 10.5, 0.72))
    canvas.alpha_composite(_render_chrome_wire_sdf(W, H, make_wire_curve(0.0, 1.0), 11.8, 1.02))

    body_mask = Image.new("L", (W, H), 0)
    bm = ImageDraw.Draw(body_mask)
    bm.rounded_rectangle((146, 456, 260, 514), radius=25, fill=255)
    bm.rounded_rectangle((300, 456, 414, 514), radius=25, fill=255)
    bm.rectangle((240, 472, 320, 514), fill=255)
    bm.polygon([(152, 488), (408, 488), (452, 694), (108, 694)], fill=255)
    bm.rounded_rectangle((106, 678, 454, 706), radius=11, fill=255)
    body_mask = body_mask.filter(ImageFilter.GaussianBlur(0.8))

    rng = np.random.default_rng(42)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v_norm = np.clip((yy - 456.0) / (706.0 - 456.0), 0.0, 1.0)
    luma = (
        25.0
        + 44.0 * np.exp(-((v_norm - 0.08) / 0.055) ** 2)
        - 12.0 * np.exp(-((v_norm - 0.185) / 0.025) ** 2)
        + 21.0 * np.exp(-((v_norm - 0.44) / 0.28) ** 2)
        + 34.0 * np.exp(-((v_norm - 0.925) / 0.032) ** 2)
    )
    h_norm = (xx - W / 2.0) / 172.0
    luma = np.clip(luma - 8.5 * np.clip(h_norm * h_norm, 0, 1.5) + rng.normal(0.0, 1.8, size=(H, W)), 10, 108)
    body_rgb = np.stack([luma * 0.98, luma * 0.99, luma * 1.03], axis=-1).astype(np.uint8)
    body_img = Image.fromarray(body_rgb).convert("RGBA")
    body_img.putalpha(body_mask)
    canvas.alpha_composite(body_img)

    detail = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(detail)
    dd.rounded_rectangle((196, 466, 236, 496), radius=7, fill=(11, 12, 14, 225))
    dd.rounded_rectangle((324, 466, 364, 496), radius=7, fill=(11, 12, 14, 225))
    dd.line([(208, 474), (224, 474)], fill=(192, 198, 206, 170), width=4)
    dd.line([(336, 474), (352, 474)], fill=(192, 198, 206, 170), width=4)
    dd.line([(158, 504), (402, 504)], fill=(8, 9, 11, 225), width=4)
    dd.line([(162, 509), (398, 509)], fill=(96, 100, 108, 115), width=2)
    dd.line([(152, 498), (112, 686)], fill=(102, 106, 114, 130), width=3)
    dd.line([(408, 498), (448, 686)], fill=(48, 50, 56, 145), width=3)
    dd.line([(114, 682), (446, 682)], fill=(8, 8, 10, 230), width=4)
    dd.line([(112, 694), (448, 694)], fill=(118, 122, 130, 140), width=2)
    canvas.alpha_composite(detail.filter(ImageFilter.GaussianBlur(0.5)))

    bbox = canvas.getbbox()
    if bbox:
        pad = 12
        canvas = canvas.crop(
            (max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(W, bbox[2] + pad), min(H, bbox[3] + pad))
        )
    scale = target_height / canvas.height
    out = canvas.resize((max(1, round(canvas.width * scale)), target_height), Image.Resampling.LANCZOS)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    out.save(dst_path, "PNG", optimize=True)


def render_pdf_cover(pdf_path: Path, dst_path: Path, target_width: int = 880) -> int:
    """Render PDF page 1 into a razor-sharp WebP cover and return total page count."""
    doc = pymupdf.open(pdf_path)
    num_pages = len(doc)
    page = doc[0]
    scale = target_width / page.rect.width
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale * 1.5, scale * 1.5), alpha=False)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    target_height = round(target_width * (pix.height / pix.width))
    img = img.resize((target_width, target_height), Image.Resampling.LANCZOS)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(dst_path, "WEBP", quality=92, method=6)
    doc.close()
    return num_pages


def regenerate_assets() -> None:
    tex_dir = ROOT / "assets" / "textures"
    tex_dir.mkdir(parents=True, exist_ok=True)
    if TEXTURE_SOURCES["wall-plaster"].exists():
        plaster = make_toroidal_seamless(Image.open(TEXTURE_SOURCES["wall-plaster"]), 512, 0.28)
        arr = np.asarray(plaster, dtype=np.float32)
        arr = np.clip(arr + (np.array([239.0, 236.0, 230.0]) - arr.mean(axis=(0, 1))) * 0.55, 0, 255)
        Image.fromarray(arr.astype(np.uint8)).save(tex_dir / "wall-plaster.webp", "WEBP", quality=88)
    if TEXTURE_SOURCES["wall-concrete"].exists():
        make_toroidal_seamless(Image.open(TEXTURE_SOURCES["wall-concrete"]), 512, 0.25).save(
            tex_dir / "wall-concrete.webp", "WEBP", quality=88
        )
    if TEXTURE_SOURCES["paper-grain"].exists():
        paper = make_toroidal_seamless(Image.open(TEXTURE_SOURCES["paper-grain"]), 512, 0.28)
        arr = np.asarray(paper, dtype=np.float32)
        centered = (arr - arr.mean(axis=(0, 1))) * 1.45 + np.array([245.0, 243.0, 238.0])
        Image.fromarray(np.clip(centered, 200, 255).astype(np.uint8)).save(
            tex_dir / "paper-grain.webp", "WEBP", quality=90
        )

    sheet = ROOT / "images" / "Gemini_Generated_Image_cfd6a85fdf54bbab.jpeg"
    hw_dir = ROOT / "assets" / "hardware"
    hw_dir.mkdir(parents=True, exist_ok=True)
    if sheet.exists():
        im = Image.open(sheet).convert("RGBA")
        for name, box, size in (
            ("cable-mount.png", (78, 76, 475, 384), (160, 160)),
            ("cable-mount-mid.png", (78, 639, 434, 951), (160, 160)),
            ("cable-coupler.png", (145, 449, 381, 578), (140, 140)),
        ):
            crop = im.crop(box)
            crop.thumbnail(size, Image.Resampling.LANCZOS)
            crop.save(hw_dir / name, "PNG", optimize=True)

    render_binder_clip(hw_dir / "clip-binder.png")

    # Export standalone publisher SVG icons
    icons_src = (ROOT / "src" / "js" / "publisher-icons.js").read_text(encoding="utf-8")
    icon_dir = ROOT / "assets" / "icons"
    icon_dir.mkdir(parents=True, exist_ok=True)
    for name, svg in re.findall(r"(\w+):\s*`(<svg[\s\S]*?</svg>)`", icons_src):
        (icon_dir / f"{name}.svg").write_text(
            svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1) + "\n",
            encoding="utf-8",
        )
    print("Assets regenerated cleanly.")


# ---------------------------------------------------------------------------
# 2. Single-Entry index.html Bundler + Zero-Server file:// Offline Packs
# ---------------------------------------------------------------------------


def sync_offline_bundles() -> None:
    """Sync papers-bundle.js and lazy pdfs/*.pdf.js packs so double-clicking index.html works 100% offline."""
    papers_path = ROOT / "papers.json"
    catalog = json.loads(papers_path.read_text(encoding="utf-8"))

    data_dir = ROOT / "assets" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    bundle_js = (
        "// Auto-generated from papers.json by gallery.py build (used only on file:// direct open)\n"
        f"window.__PAPER_WALL_CATALOG__ = {json.dumps(catalog, ensure_ascii=False, indent=2)};\n"
    )
    (data_dir / "papers-bundle.js").write_text(bundle_js, encoding="utf-8")

    # Build lazy-loaded <pdf>.js pack for each local PDF referenced in papers.json
    synced_pdfs = 0
    for paper in catalog.get("papers", []):
        rel_pdf = str(paper.get("pdfUrl") or "").strip()
        if not rel_pdf or rel_pdf.startswith(("http://", "https://")):
            continue
        pdf_file = (ROOT / rel_pdf.lstrip("./")).resolve()
        if not pdf_file.exists():
            continue

        # Ensure WebP cover exists if missing
        rel_cov = str(paper.get("firstPageImg") or "").strip()
        if rel_cov and not rel_cov.startswith(("http://", "https://", "data:")):
            cov_file = ROOT / rel_cov.lstrip("./")
            if not cov_file.exists():
                render_pdf_cover(pdf_file, cov_file)

        out_js = pdf_file.with_name(f"{pdf_file.name}.js")
        # Rebuild only when PDF is newer or JS pack missing
        if not out_js.exists() or out_js.stat().st_mtime < pdf_file.stat().st_mtime:
            b64 = base64.b64encode(pdf_file.read_bytes()).decode("ascii")
            pid = json.dumps(paper["id"], ensure_ascii=False)
            purl = json.dumps(rel_pdf, ensure_ascii=False)
            payload = (
                "(function(){var s=window.__PAPER_WALL_PDF_BUNDLES__=window.__PAPER_WALL_PDF_BUNDLES__||{};"
                f"var d={json.dumps(b64)};s[{pid}]=d;s[{purl}]=d;}})();\n"
            )
            out_js.write_text(payload, encoding="utf-8")
        synced_pdfs += 1

    print(f"Synced offline catalog bundle + {synced_pdfs} lazy PDF pack(s) for zero-server file:// direct open.")


def build_consolidated_index() -> None:
    """Inline modular src/styles/*.css & src/js/*.js cleanly into consolidated root index.html."""
    css_chunks = []
    for name in CSS_ORDER:
        raw = (ROOT / "src" / "styles" / name).read_text(encoding="utf-8")
        # Adjust relative asset paths from src/styles/ -> project root
        rewritten = raw.replace("../../assets/", "./assets/")
        css_chunks.append(f"/* --- {name} --- */\n{rewritten}")
    combined_css = "\n\n".join(css_chunks)

    js_chunks = []
    for name in JS_ORDER:
        raw = (ROOT / "src" / "js" / name).read_text(encoding="utf-8")
        js_chunks.append(f"// --- {name} ---\n{raw}")
    combined_js = "\n\n".join(js_chunks)

    template = (ROOT / "src" / "template.html").read_text(encoding="utf-8")
    out_html = (
        template.replace("<!--__INLINE_STYLES__-->", f"<style>\n{combined_css}\n  </style>")
        .replace("<!--__INLINE_SCRIPTS__-->", f"<script>\n{combined_js}\n  </script>")
    )
    (ROOT / "index.html").write_text(out_html, encoding="utf-8")
    sync_offline_bundles()
    print(f"Built consolidated index.html ({len(out_html):,} chars).")


# ---------------------------------------------------------------------------
# 3. One-Command PDF Ingestion CLI (`python gallery.py add <file.pdf>`)
# ---------------------------------------------------------------------------


def add_pdf_to_wall(pdf_src: Path, journal: str, publisher: str, partition: str, impact_factor: str, badge: str) -> None:
    if not pdf_src.exists():
        raise FileNotFoundError(f"PDF not found: {pdf_src}")

    doc = pymupdf.open(pdf_src)
    meta = doc.metadata or {}
    first_text = doc[0].get_text("text") if len(doc) else ""
    num_pages = len(doc)
    doc.close()

    doi_m = re.search(r"\b(10\.\d{4,9}/[-._;()/:A-Za-z0-9]+)\b", f"{meta.get('subject', '')} {first_text}")
    year_m = re.search(r"\b(20[0-3]\d)\b", f"{meta.get('subject', '')} {meta.get('creationDate', '')} {first_text}")
    year = int(year_m.group(1)) if year_m else 2026
    slug = re.sub(r"[^a-z0-9]+", "_", pdf_src.stem.lower()).strip("_")[:32] or f"paper_{year}"

    dst_pdf = ROOT / "pdfs" / f"{year}_{slug}.pdf"
    dst_pdf.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(pdf_src, dst_pdf)

    dst_cov = ROOT / "covers" / f"{year}_{slug}_p1.webp"
    render_pdf_cover(dst_pdf, dst_cov)

    papers_path = ROOT / "papers.json"
    catalog = json.loads(papers_path.read_text(encoding="utf-8"))
    new_id = f"paper-{year}-{len(catalog['papers']) + 1:02d}"
    title = (meta.get("title") or "").strip() or pdf_src.stem
    authors = [a.strip() for a in re.split(r"[,;]+", meta.get("author") or "") if a.strip()] or ["Author"]
    keywords = [k.strip() for k in re.split(r"[,;]+", meta.get("keywords") or "") if k.strip()]

    entry = {
        "id": new_id,
        "title": title,
        "authors": authors,
        "journal": journal or "Academic Journal",
        "publisher": publisher or (meta.get("creator") or ""),
        "year": year,
        "volume": "",
        "pages": f"{num_pages} pp.",
        "partition": partition,
        "impactFactor": impact_factor,
        "badges": [{"text": badge, "tone": "terracotta", "position": "top-right"}] if badge else [],
        "doi": doi_m.group(1).rstrip(".,;)") if doi_m else "",
        "pdfUrl": f"./pdfs/{dst_pdf.name}",
        "firstPageImg": f"./covers/{dst_cov.name}",
        "keywords": keywords,
        "highlights": [],
        "abstract": "",
    }
    catalog["papers"].insert(0, entry)
    papers_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    build_consolidated_index()
    print(f"Added '{title}' -> {dst_pdf.name} ({num_pages} pp.) and synced exhibition wall.")


# ---------------------------------------------------------------------------
# 4. Optional Local HTTP Server (for testing GitHub Pages deployment parity)
# ---------------------------------------------------------------------------


class ExhibitionHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map: ClassVar[dict[str, str]] = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".mjs": "application/javascript",
        ".js": "application/javascript",
        ".json": "application/json",
        ".pdf": "application/pdf",
        ".bcmap": "application/octet-stream",
    }

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class ReusableTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def serve_http(host: str, port: int, open_browser: bool) -> None:
    mimetypes.init()
    handler = functools.partial(ExhibitionHandler, directory=str(ROOT))
    with ReusableTCPServer((host, port), handler) as httpd:
        url = f"http://{host}:{port}/"
        print(f"Exhibition Paper Wall serving {ROOT} at {url}")
        if open_browser:
            webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Unified Exhibition Paper Wall toolchain.")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("build", help="Consolidate src/ into index.html and sync file:// offline packs")
    sub.add_parser("assets", help="Regenerate seamless textures, hardware PNGs, and publisher SVGs")

    p_add = sub.add_parser("add", help="Add a PDF paper, render WebP cover, update papers.json & rebuild")
    p_add.add_argument("pdf", type=Path, help="Path to PDF file")
    p_add.add_argument("--journal", default="", help="Journal name")
    p_add.add_argument("--publisher", default="", help="Publisher name")
    p_add.add_argument("--partition", default="", help="Partition e.g. 'CAS Q1 / JCR Q1'")
    p_add.add_argument("--impact-factor", default="", help="Impact Factor e.g. '6.0'")
    p_add.add_argument("--badge", default="", help="Washi corner badge e.g. 'JCR Q1'")

    p_srv = sub.add_parser("serve", help="Optional local HTTP preview server")
    p_srv.add_argument("--host", default="127.0.0.1")
    p_srv.add_argument("--port", type=int, default=8765)
    p_srv.add_argument("--open", action="store_true")

    args = parser.parse_args()
    if args.command == "build":
        build_consolidated_index()
    elif args.command == "assets":
        regenerate_assets()
        build_consolidated_index()
    elif args.command == "add":
        add_pdf_to_wall(args.pdf, args.journal, args.publisher, args.partition, args.impact_factor, args.badge)
    elif args.command == "serve":
        serve_http(args.host, args.port, args.open)


if __name__ == "__main__":
    main()
