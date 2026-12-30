<div align="center">

# Exhibition Paper Wall

**Hang Every Published Paper in Your Own Architectural Gallery**

[![GitHub Pages](https://img.shields.io/badge/Deploy-GitHub%20Pages-1a1816?style=flat-square&logo=github)](./.github/workflows/deploy-pages.yml)
[![Zero Backend](https://img.shields.io/badge/Architecture-Zero%20Backend%20Static-99553a?style=flat-square)](#quick-start)
[![PDF.js + QR](https://img.shields.io/badge/Reader-PDF.js%20%2B%20Real%20DOI%20QR-4b6476?style=flat-square)](#key-features)
[![License: MIT](https://img.shields.io/badge/License-MIT-687d69?style=flat-square)](./LICENSE)

[简体中文](./README.md) · [English](./README_EN.md) · [Promotional Showcase (`showcase.html`)](./showcase.html) · [Live Gallery (`index.html`)](./index.html)

</div>

---

## Previews

| Exhibition Wall (Gallery Warm 4300K) | Silky FLIP Multi-Page PDF Reader |
| :---: | :---: |
| ![Wall Preview](./docs/screenshots/wall-gallery-warm.png) | ![Reader Preview](./docs/screenshots/reader-silky-pdf.png) |

![Promotional Showcase](./docs/screenshots/promo-landing.png)

---

## Key Features

- **7-Layer Physical Exhibition Architecture (`Z-00` → `Z-100`)**:
  1. **Wall & Structural Column**: 512×512 toroidally seamless matte mineral plaster wall + fair-faced Shimizu concrete column with 1px expansion joint & 12px ambient shadow.
  2. **75° Track Spotlight Field**: Unified overhead spotlight falloff with instant toggle between **Gallery Warm (4300K)** and **Daylight Museum (5400K)**.
  3. **Stainless Steel Cable Rails**: Braided metallic CSS wire casting a 1.5 cm standoff shadow, anchored with true-alpha stainless hardware PNGs.
  4. **Physical A4 Paper Sheets**: Locked `210 / 297` ratio, deterministic `±0.55°` human tilt, 3-layer shadows + flared bottom-corner gravity curl shadows, and `100gsm` cellulose grain `multiply` overlay.
  5. **Matte-Black Binder Clips**: Twin SDF-shaded metallic clips biting the top edge with wire handles crossing the steel cable and top-pivoted pendulum hover physics.
  6. **Museum Plaque, Washi Badges & Real DOI QR**: Cardstock plaque featuring 10 publisher SVG emblems, live scannable SVG DOI QR code, and torn-edge Morandi washi tape labels.
  7. **Minimal Frosted Glass Capsule**: Single-row dock with search, year/partition filters, 60%–140% zoom, continuous/year-grouped rails, panoramic drag-pan, and one-click Clean Photography Mode.
- **Silky GPU FLIP Take-Down & Multi-Page PDF Reader**:
  - Clicking a paper leaves the twin binder clips clamped to the steel wire while smoothly gliding the sheet into a dark museum reading desk.
  - Zero-flash handoff from high-res WebP cover to 2× retina PDF.js canvases: Scroll & Single-Page Flip modes, thumbnail sidebar, zoom (`70%–240%` + `Ctrl+Wheel`), interactive **2.5× Magnifier Loupe**, Focus Read mode (`F`), and one-click **BibTeX / APA / GB/T 7714** citation copy.
- **Dual Content Strategy**: Automatic 2× PDF page-1 rendering (Scheme A) plus a high-fidelity two-column academic typesetting fallback for In-Press manuscripts (Scheme B).
- **Zero-Backend Local & Cloud Workflow**: Drag-and-drop `.pdf` (persisted via IndexedDB) or `.json` directly onto the wall, or manage via `gallery.py`.

---

## Quick Start

1. **Zero-Server Double-Click**: Open [`index.html`](./index.html) (or [`showcase.html`](./showcase.html)) directly in any modern browser — zero Python, zero Node, zero server required.
2. **Windows Borderless App Window**: Double-click [`论文展示墙.vbs`](./论文展示墙.vbs) to launch silently in Edge/Chrome `--app` mode with no terminal window.
3. **GitHub Pages Auto-Deploy**: Fork this repository → enable **Settings → Pages → Source: GitHub Actions** → add your papers and push to `main`.

```bash
pip install numpy pillow pymupdf

# Add a new PDF paper (copies PDF, renders 2x WebP cover, updates papers.json & rebuilds index.html)
python gallery.py add path/to/paper.pdf --journal "Nature Energy" --partition "JCR Q1" --badge "Top"

# Rebuild consolidated index.html after editing src/ or papers.json
python gallery.py build

# Run full lint + asset + dual-mode (file:// & HTTP) Playwright tests
pip install -e ".[dev]"
ruff check gallery.py tests && pytest -v
```

## License

[MIT License](./LICENSE).
