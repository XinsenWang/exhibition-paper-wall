/**
 * Cable-Driven Responsive Exhibition Wall Renderer (Layers 2, 3, 4 & 5)
 * - Auto-calculates papers per steel rail by viewport width (5-6 desktop, 3-4 tablet/laptop)
 * - Supports Continuous Rail flow and Year-Grouped Rails (with etched concrete year markers)
 * - Places stainless steel end standoffs and intermediate pass-through anchors every 3-4 papers
 * - Supports Scheme A (real PDF page 1 render) and Scheme B (high-fidelity two-column academic fallback)
 */
(function (ns) {
  "use strict";

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function computeColumnsForWidth(viewportWidth) {
    if (viewportWidth >= 1680) return 6;
    if (viewportWidth >= 1360) return 5;
    if (viewportWidth >= 1060) return 4;
    if (viewportWidth >= 768) return 3;
    if (viewportWidth >= 480) return 2;
    return 1;
  }

  /**
   * Partition papers into cable rail rows according to layoutMode and panoramic mode.
   */
  function buildRailGroups(papers, options) {
    const { layoutMode, panoramic, cols, includeAddSlot } = options;

    if (layoutMode === "year-grouped") {
      const byYear = new Map();
      for (const p of papers) {
        const y = p.year || "Archive";
        if (!byYear.has(y)) byYear.set(y, []);
        byYear.get(y).push(p);
      }
      const years = Array.from(byYear.keys()).sort((a, b) => Number(b) - Number(a));
      const rails = [];
      years.forEach((year, yIdx) => {
        const items = byYear.get(year);
        if (panoramic) {
          rails.push({
            label: String(year),
            subLabel: `${items.length} ${items.length > 1 ? "WORKS" : "WORK"}`,
            papers: items,
            showAddSlot: includeAddSlot && yIdx === years.length - 1,
          });
        } else {
          for (let i = 0; i < items.length; i += cols) {
            const chunk = items.slice(i, i + cols);
            const isLastOverall = yIdx === years.length - 1 && i + cols >= items.length;
            rails.push({
              label: i === 0 ? String(year) : `${year}·`,
              subLabel: i === 0 ? `${items.length} ${items.length > 1 ? "WORKS" : "WORK"}` : "CONT.",
              papers: chunk,
              showAddSlot: includeAddSlot && isLastOverall && chunk.length < cols,
            });
          }
        }
      });
      if (includeAddSlot && rails.length > 0) {
        const last = rails[rails.length - 1];
        if (!last.showAddSlot && !panoramic && last.papers.length >= cols) {
          rails.push({
            label: "NEW",
            subLabel: "RAIL",
            papers: [],
            showAddSlot: true,
          });
        }
      }
      return rails;
    }

    // Continuous flow across horizontal rails
    if (panoramic) {
      return [
        {
          label: papers.length ? String(papers[0].year || "01") : "01",
          subLabel: "PANORAMA",
          papers,
          showAddSlot: includeAddSlot,
        },
      ];
    }

    const rails = [];
    const totalItems = papers.length + (includeAddSlot ? 1 : 0);
    const numRails = Math.max(1, Math.ceil(totalItems / cols));
    for (let r = 0; r < numRails; r += 1) {
      const slice = papers.slice(r * cols, (r + 1) * cols);
      const isLast = r === numRails - 1;
      const yearsInRow = Array.from(new Set(slice.map((p) => p.year).filter(Boolean)));
      const label =
        yearsInRow.length === 1
          ? String(yearsInRow[0])
          : yearsInRow.length > 1
            ? `${yearsInRow[0]}`
            : `R·0${r + 1}`;
      rails.push({
        label,
        subLabel: `RAIL 0${r + 1}`,
        papers: slice,
        showAddSlot: includeAddSlot && isLast,
      });
    }
    return rails;
  }

  /**
   * Scheme B: High-fidelity simulated academic two-column first page fallback.
   */
  function renderAcademicFallbackHtml(paper) {
    const authors = (paper.authors || []).join(", ");
    const abstractText =
      paper.abstract ||
      "Accepted manuscript in press. Full formatted proof will replace this curatorial preview upon publication or PDF upload.";
    const kwText = (paper.keywords || []).slice(0, 4).join(" · ");
    const highlights = (paper.highlights || []).join(" ");
    const col1 =
      highlights ||
      abstractText.slice(0, Math.max(120, Math.floor(abstractText.length * 0.55)));
    const col2 =
      abstractText.length > 140
        ? abstractText.slice(Math.floor(abstractText.length * 0.42))
        : "1. Introduction — Architectural and analytical investigations presented in this study establish quantitative evidence across multi-scale benchmarks and reproducible physical modeling workflows.";

    return `
      <div class="paper-typeset-fallback" aria-hidden="true">
        <div class="typeset-masthead">
          <span>${escapeHtml(paper.journal)}</span>
          <span>${escapeHtml(paper.volume || String(paper.year))}</span>
        </div>
        <h4 class="typeset-title">${escapeHtml(paper.title)}</h4>
        <p class="typeset-authors">${escapeHtml(authors)}</p>
        ${paper.affiliation ? `<p class="typeset-affil">${escapeHtml(paper.affiliation)}</p>` : ""}
        <div class="typeset-abstract-box">
          <div class="typeset-abstract-label">Abstract</div>
          <p class="typeset-abstract-text">${escapeHtml(abstractText)}</p>
        </div>
        <div class="typeset-columns">
          <div>
            <h5 class="typeset-col-heading">1. Introduction</h5>
            <p class="typeset-col-body">${escapeHtml(col1)}</p>
          </div>
          <div>
            <h5 class="typeset-col-heading">2. Methodology</h5>
            <p class="typeset-col-body">${escapeHtml(col2)}</p>
          </div>
        </div>
        <div class="typeset-footer">
          <span>${escapeHtml(kwText || paper.publisher || "Academic Archive")}</span>
          <span>${escapeHtml(paper.doi ? `doi:${paper.doi}` : String(paper.year))}</span>
        </div>
      </div>
    `;
  }

  function renderPaperUnitHtml(paper) {
    const tilt = ns.Data.getDeterministicTilt(paper);
    const clipLeftRot = ns.Data.getClipSkew(paper, "L");
    const clipRightRot = ns.Data.getClipSkew(paper, "R");
    const publisherSvg = ns.Icons.getPublisherSvg(paper.publisher, paper.journal);
    const doiUrl = paper.doi
      ? `https://doi.org/${paper.doi.replace(/^https?:\/\/doi\.org\//i, "")}`
      : "";
    const qrSvg = doiUrl ? ns.Icons.generateQrSvg(doiUrl) : "";

    const badgesHtml = (paper.badges || [])
      .map((badge) => {
        const tone = badge.tone || "terracotta";
        const pos = badge.position || "top-right";
        return `<span class="washi-badge washi-badge--${escapeHtml(pos)} washi-badge--${escapeHtml(tone)}">${escapeHtml(badge.text)}</span>`;
      })
      .join("");

    const surfaceContent = paper.firstPageImg
      ? `<img class="paper-cover-image" src="${escapeHtml(paper.firstPageImg)}" alt="${escapeHtml(paper.title)}" loading="lazy" decoding="async" />`
      : renderAcademicFallbackHtml(paper);

    const citationLine = [paper.year, paper.volume].filter(Boolean).join(" · ");
    const partitionLine = [paper.partition, paper.impactFactor ? `IF ${paper.impactFactor}` : ""]
      .filter(Boolean)
      .join(" · ");

    return `
      <article class="paper-hang-unit" data-paper-id="${escapeHtml(paper.id)}">
        <!-- Layer 4: Twin matte-black binder clips clamped over steel rail -->
        <div class="binder-clips-group" aria-hidden="true">
          <img
            class="binder-clip binder-clip--left"
            src="./assets/hardware/clip-binder.png"
            alt=""
            style="--clip-left-rot: ${clipLeftRot}deg"
            draggable="false"
          />
          <img
            class="binder-clip binder-clip--right"
            src="./assets/hardware/clip-binder.png"
            alt=""
            style="--clip-right-rot: ${clipRightRot}deg"
            draggable="false"
          />
        </div>

        <!-- Layer 3: Physical A4 Printed Paper Sheet -->
        <button
          type="button"
          class="paper-sheet-button"
          data-action="open-paper"
          data-paper-id="${escapeHtml(paper.id)}"
          data-tilt="${tilt}"
          style="--paper-tilt: ${tilt}deg"
          aria-label="阅读论文：${escapeHtml(paper.title)}"
        >
          <div class="paper-print-surface">
            ${surfaceContent}
            <div class="paper-grain-overlay" aria-hidden="true"></div>
            <div class="paper-curvature-sheen" aria-hidden="true"></div>
            <span class="paper-read-hint" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
              取下精读
            </span>
          </div>
        </button>

        <!-- Layer 5a: Tilted Morandi Washi Tape Badges -->
        ${badgesHtml}

        <!-- Layer 5b: Museum Cardstock Plaque with Publisher SVG & Real DOI QR -->
        <div class="paper-plaque">
          <div class="plaque-meta">
            <span class="plaque-publisher-icon" title="${escapeHtml(paper.publisher || paper.journal)}">
              ${publisherSvg}
            </span>
            <div class="plaque-text">
              <div class="plaque-journal" title="${escapeHtml(paper.journal)}">${escapeHtml(paper.journal)}</div>
              <div class="plaque-citation-line">${escapeHtml(citationLine)}</div>
              ${partitionLine ? `<div class="plaque-partition-line">${escapeHtml(partitionLine)}</div>` : ""}
            </div>
          </div>
          ${
            qrSvg
              ? `<a class="plaque-qr-wrap" href="${escapeHtml(doiUrl)}" target="_blank" rel="noopener noreferrer" title="扫码或点击打开 DOI：${escapeHtml(paper.doi)}" aria-label="打开 DOI ${escapeHtml(paper.doi)}">${qrSvg}</a>`
              : ""
          }
        </div>
      </article>
    `;
  }

  function renderAddSlotHtml() {
    return `
      <button type="button" class="paper-add-slot" data-action="open-manager-add" aria-label="拖入 PDF 或新增论文上墙">
        <span class="paper-add-slot-icon" aria-hidden="true">+</span>
        <h4 class="paper-add-slot-title">挂上新论文</h4>
        <p class="paper-add-slot-sub">拖拽 PDF 至墙面自动渲染首页<br/>或导入 papers.json</p>
      </button>
    `;
  }

  /**
   * Compute intermediate stainless steel pass-through anchor positions every 3-4 papers.
   */
  function renderIntermediateAnchorsHtml(cols, itemCount, panoramic) {
    const anchors = [];
    if (panoramic) {
      for (let idx = 3; idx < itemCount; idx += 3) {
        const px = 96 + 44 + idx * 310 - 27;
        anchors.push(
          `<img class="cable-anchor cable-anchor--mid" src="./assets/hardware/cable-mount-mid.png" alt="" style="left: ${px}px" aria-hidden="true" draggable="false" />`
        );
      }
      return anchors.join("");
    }

    if (cols >= 4) {
      const splitCount = cols >= 6 ? [33.5, 66.5] : [50];
      for (const pct of splitCount) {
        anchors.push(
          `<img class="cable-anchor cable-anchor--mid" src="./assets/hardware/cable-mount-mid.png" alt="" style="left: calc(var(--concrete-width) + (100% - var(--concrete-width)) * ${(pct / 100).toFixed(3)})" aria-hidden="true" draggable="false" />`
        );
      }
    }
    return anchors.join("");
  }

  function renderWall(container, papers, options) {
    const cols = computeColumnsForWidth(options.viewportWidth || window.innerWidth);
    const showAddSlot = Boolean(options.showAddSlot);

    if (!papers.length && options.hasActiveFilter) {
      container.innerHTML = `
        <div class="gallery-empty-state">
          <h3>展墙上暂无匹配论文</h3>
          <p>当前检索或筛选条件下未找到对应成果，请尝试清空筛选条件或切换年份查看。</p>
          <button type="button" class="ui-btn ui-btn--primary" data-action="reset-filters">重置筛选</button>
        </div>
      `;
      return { cols, railCount: 0 };
    }

    const rails = buildRailGroups(papers, {
      layoutMode: options.layoutMode || "continuous",
      panoramic: Boolean(options.panoramic),
      cols,
      includeAddSlot: showAddSlot,
    });

    const html = rails
      .map((rail) => {
        const itemCount = rail.papers.length + (rail.showAddSlot ? 1 : 0);
        const midAnchors = renderIntermediateAnchorsHtml(cols, itemCount, Boolean(options.panoramic));
        const unitsHtml = rail.papers.map(renderPaperUnitHtml).join("");
        const addSlotHtml = rail.showAddSlot ? renderAddSlotHtml() : "";
        return `
          <section class="cable-rail-section" aria-label="展墙导轨 ${escapeHtml(rail.label)}">
            <!-- Etched concrete column marker -->
            <div class="concrete-rail-marker" aria-hidden="true">
              <span class="concrete-marker-year">${escapeHtml(rail.label)}</span>
              <span class="concrete-marker-sub">${escapeHtml(rail.subLabel)}</span>
            </div>

            <!-- Layer 2: Horizontal Stainless Steel Cable & Standoff Anchors -->
            <div class="steel-cable-track" aria-hidden="true"></div>
            <img class="cable-anchor cable-anchor--left" src="./assets/hardware/cable-mount.png" alt="" aria-hidden="true" draggable="false" />
            ${midAnchors}
            <img class="cable-anchor cable-anchor--right" src="./assets/hardware/cable-mount.png" alt="" aria-hidden="true" draggable="false" />

            <!-- Suspended Papers Along This Rail -->
            <div class="rail-papers-row" style="--rail-cols: ${cols}">
              ${unitsHtml}
              ${addSlotHtml}
            </div>
          </section>
        `;
      })
      .join("");

    container.innerHTML = html;
    return { cols, railCount: rails.length };
  }

  ns.WallRenderer = {
    computeColumnsForWidth,
    renderWall,
    renderAcademicFallbackHtml,
    escapeHtml,
  };
})(window.PaperWall = window.PaperWall || {});
