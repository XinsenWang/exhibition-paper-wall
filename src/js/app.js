/**
 * Main Application Orchestrator for the Realistic Exhibition Paper Wall.
 */
(function (ns) {
  "use strict";

  let catalog = null;
  const state = {
    query: "",
    yearFilter: "all",
    partitionFilter: "all",
    lightingMode: "gallery-warm",
    layoutMode: "continuous",
    panoramic: false,
    cleanMode: false,
  };

  let panZoom = null;
  let reader = null;
  let manager = null;
  let toastTimer = null;

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(message) {
    const el = $("gallery-toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600);
  }

  function getFilteredPapers() {
    if (!catalog) return [];
    const q = state.query.trim().toLowerCase();
    return catalog.papers.filter((p) => {
      if (state.yearFilter !== "all" && String(p.year) !== state.yearFilter) return false;
      if (state.partitionFilter !== "all") {
        const hay = `${p.partition} ${p.journal} ${(p.badges || []).map((b) => b.text).join(" ")}`.toLowerCase();
        if (!hay.includes(state.partitionFilter.toLowerCase())) return false;
      }
      if (q) {
        const hay = [
          p.title,
          (p.authors || []).join(" "),
          p.journal,
          p.publisher,
          p.year,
          p.doi,
          p.partition,
          (p.keywords || []).join(" "),
          p.abstract,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function populateFilterOptions() {
    const yearSelect = $("filter-year");
    const partSelect = $("filter-partition");
    const prevYear = yearSelect.value;
    const prevPart = partSelect.value;

    const years = Array.from(new Set(catalog.papers.map((p) => String(p.year)).filter(Boolean))).sort(
      (a, b) => Number(b) - Number(a)
    );
    yearSelect.innerHTML =
      `<option value="all">全部年份</option>` +
      years.map((y) => `<option value="${y}">${y}</option>`).join("");
    yearSelect.value = years.includes(prevYear) ? prevYear : "all";
    state.yearFilter = yearSelect.value;

    const journalsOrParts = Array.from(
      new Set(
        catalog.papers
          .flatMap((p) => [p.partition, p.journal])
          .map((s) => String(s || "").trim())
          .filter(Boolean)
      )
    );
    partSelect.innerHTML =
      `<option value="all">全部期刊 / 分区</option>` +
      journalsOrParts
        .map((val) => `<option value="${ns.WallRenderer.escapeHtml(val)}">${ns.WallRenderer.escapeHtml(val)}</option>`)
        .join("");
    partSelect.value = journalsOrParts.includes(prevPart) ? prevPart : "all";
    state.partitionFilter = partSelect.value;
  }

  function applyAtmosphereAndChrome() {
    document.documentElement.setAttribute("data-lighting", state.lightingMode);
    document.body.classList.toggle("is-clean-mode", state.cleanMode);

    const lightBtn = $("toggle-lighting");
    lightBtn.textContent = state.lightingMode === "gallery-warm" ? "暖光美术馆" : "日光展厅";
    lightBtn.classList.toggle("is-active", state.lightingMode === "daylight-museum");

    const groupBtn = $("toggle-grouping");
    groupBtn.textContent = state.layoutMode === "year-grouped" ? "年份分轨" : "连续导轨";
    groupBtn.classList.toggle("is-active", state.layoutMode === "year-grouped");

    const panoBtn = $("toggle-panoramic");
    panoBtn.classList.toggle("is-active", state.panoramic);

    $("curatorial-title").textContent = catalog.galleryTitle;
    $("curatorial-kicker").textContent = catalog.gallerySubtitle || "Exhibition Wall";
  }

  function renderGallery() {
    const filtered = getFilteredPapers();
    const hasFilter =
      Boolean(state.query.trim()) || state.yearFilter !== "all" || state.partitionFilter !== "all";

    const info = ns.WallRenderer.renderWall($("exhibition-rails"), filtered, {
      viewportWidth: window.innerWidth,
      layoutMode: state.layoutMode,
      panoramic: state.panoramic,
      showAddSlot: !hasFilter,
      hasActiveFilter: hasFilter,
    });

    $("stat-count").textContent = `${filtered.length} / ${catalog.papers.length} WORKS`;
    $("stat-rails").textContent = `${info.railCount} ${info.railCount > 1 ? "RAILS" : "RAIL"}`;
  }

  function bindWallInteractions() {
    // Event delegation for clicking hung papers, add-slot, or filter reset
    $("exhibition-rails").addEventListener("click", (e) => {
      if (panZoom && panZoom.didDrag) {
        panZoom.didDrag = false;
        return;
      }

      const openBtn = e.target.closest('[data-action="open-paper"]');
      if (openBtn) {
        const paperId = openBtn.dataset.paperId;
        const paper = catalog.papers.find((p) => p.id === paperId);
        if (paper) {
          reader.open(paper, openBtn, catalog.owner);
        }
        return;
      }

      const addBtn = e.target.closest('[data-action="open-manager-add"]');
      if (addBtn) {
        manager.open(catalog, true);
        return;
      }

      const resetBtn = e.target.closest('[data-action="reset-filters"]');
      if (resetBtn) {
        state.query = "";
        state.yearFilter = "all";
        state.partitionFilter = "all";
        $("search-input").value = "";
        $("filter-year").value = "all";
        $("filter-partition").value = "all";
        renderGallery();
      }
    });

    // Floating Capsule Controls
    $("search-input").addEventListener("input", (e) => {
      state.query = e.target.value;
      renderGallery();
    });

    $("filter-year").addEventListener("change", (e) => {
      state.yearFilter = e.target.value;
      renderGallery();
    });

    $("filter-partition").addEventListener("change", (e) => {
      state.partitionFilter = e.target.value;
      renderGallery();
    });

    $("zoom-slider").addEventListener("input", (e) => {
      const val = Number(e.target.value) / 100;
      panZoom.setScale(val);
    });

    $("toggle-lighting").addEventListener("click", () => {
      state.lightingMode =
        state.lightingMode === "gallery-warm" ? "daylight-museum" : "gallery-warm";
      catalog.lightingMode = state.lightingMode;
      ns.Data.saveCatalog(catalog);
      applyAtmosphereAndChrome();
      showToast(state.lightingMode === "gallery-warm" ? "已切换：暖光美术馆（4300K）" : "已切换：日光展厅（5400K）");
    });

    $("toggle-grouping").addEventListener("click", () => {
      state.layoutMode = state.layoutMode === "continuous" ? "year-grouped" : "continuous";
      catalog.layoutMode = state.layoutMode;
      ns.Data.saveCatalog(catalog);
      applyAtmosphereAndChrome();
      renderGallery();
    });

    $("toggle-panoramic").addEventListener("click", () => {
      state.panoramic = !state.panoramic;
      panZoom.setPanoramic(state.panoramic);
      applyAtmosphereAndChrome();
      renderGallery();
      showToast(state.panoramic ? "已进入全景横向漫游（按住拖拽平移 / Ctrl+滚轮缩放）" : "已返回标准纵向导轨视图");
    });

    $("open-manager").addEventListener("click", () => {
      manager.open(catalog, false);
    });

    $("toggle-clean-mode").addEventListener("click", () => {
      state.cleanMode = true;
      applyAtmosphereAndChrome();
    });

    $("restore-clean-mode").addEventListener("click", () => {
      state.cleanMode = false;
      applyAtmosphereAndChrome();
    });

    // Global Drag & Drop for instant .pdf hanging or .json wall refresh
    let dragDepth = 0;
    const curtain = $("wall-drop-curtain");

    window.addEventListener("dragenter", (e) => {
      if ($("manager-backdrop").classList.contains("is-open")) return;
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes("Files")) return;
      e.preventDefault();
      dragDepth += 1;
      curtain.classList.add("is-visible");
    });

    window.addEventListener("dragover", (e) => {
      if ($("manager-backdrop").classList.contains("is-open")) return;
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes("Files")) return;
      e.preventDefault();
    });

    window.addEventListener("dragleave", () => {
      if (dragDepth > 0) dragDepth -= 1;
      if (dragDepth === 0) curtain.classList.remove("is-visible");
    });

    window.addEventListener("drop", async (e) => {
      if ($("manager-backdrop").classList.contains("is-open")) return;
      dragDepth = 0;
      curtain.classList.remove("is-visible");
      const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
      if (!files.length) return;
      e.preventDefault();

      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".json")) {
          manager.catalog = catalog;
          await manager.importJsonFile(file);
        } else if (lower.endsWith(".pdf")) {
          manager.catalog = catalog;
          await manager.handlePdfFile(file, true);
        }
      }
    });

    // Debounced responsive rail recalculation
    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => renderGallery(), 120);
    });
  }

  async function init() {
    catalog = await ns.Data.loadCatalog();
    state.lightingMode = catalog.lightingMode || "gallery-warm";
    state.layoutMode = catalog.layoutMode || "continuous";

    panZoom = new ns.PanZoom($("gallery-viewport"), $("gallery-canvas"), (scale) => {
      const pct = Math.round(scale * 100);
      $("zoom-slider").value = String(pct);
      $("zoom-readout").textContent = `${pct}%`;
    });

    reader = new ns.ReaderModal(
      {
        overlay: $("reader-overlay"),
        shell: $("reader-shell"),
        stage: $("reader-stage"),
        thumbs: $("reader-thumbs"),
        pagesViewport: $("reader-pages-viewport"),
        loupe: $("reader-loupe"),
        loupeCanvas: $("reader-loupe-canvas"),
        closeBtn: $("dossier-close-btn"),
        toolbarCloseBtn: $("reader-toolbar-close"),
        modeScrollBtn: $("reader-mode-scroll"),
        modeSingleBtn: $("reader-mode-single"),
        thumbsToggleBtn: $("reader-toggle-thumbs"),
        loupeToggleBtn: $("reader-toggle-loupe"),
        focusToggleBtn: $("reader-toggle-focus"),
        zoomOutBtn: $("reader-zoom-out"),
        zoomInBtn: $("reader-zoom-in"),
        zoomResetBtn: $("reader-zoom-reset"),
        zoomReadout: $("reader-zoom-readout"),
        prevPageBtn: $("reader-prev-page"),
        nextPageBtn: $("reader-next-page"),
        sidePrevBtn: $("reader-side-prev"),
        sideNextBtn: $("reader-side-next"),
        pageInput: $("reader-page-input"),
        pageTotal: $("reader-page-total"),
        dossierVenue: $("dossier-venue"),
        dossierTitle: $("dossier-title"),
        dossierAuthors: $("dossier-authors"),
        dossierAffil: $("dossier-affiliation"),
        dossierMetrics: $("dossier-metrics"),
        doiLinkBtn: $("dossier-doi-link"),
        pdfDownloadBtn: $("dossier-pdf-download"),
        dossierHighlightsWrap: $("dossier-highlights-wrap"),
        dossierHighlights: $("dossier-highlights"),
        dossierAbstract: $("dossier-abstract"),
        dossierKeywordsWrap: $("dossier-keywords-wrap"),
        dossierKeywords: $("dossier-keywords"),
        dossierDoiCard: $("dossier-doi-card"),
        dossierDoiQr: $("dossier-doi-qr"),
        dossierDoiText: $("dossier-doi-text"),
        citationTabs: Array.from(document.querySelectorAll("[data-cite-style]")),
        citationCopyBtn: $("citation-copy-btn"),
        citationCode: $("citation-code"),
      },
      { onToast: showToast }
    );

    manager = new ns.ManagerModal(
      {
        backdrop: $("manager-backdrop"),
        closeBtn: $("manager-close-btn"),
        newPaperBtn: $("manager-new-paper"),
        exportJsonBtn: $("manager-export-json"),
        importJsonBtn: $("manager-import-json"),
        resetJsonBtn: $("manager-reset-json"),
        jsonInput: $("manager-json-input"),
        pdfDropzone: $("manager-pdf-dropzone"),
        pdfInput: $("manager-pdf-input"),
        pdfStatus: $("manager-pdf-status"),
        paperList: $("manager-paper-list"),
        form: $("manager-paper-form"),
        deleteBtn: $("manager-delete-paper"),
      },
      {
        onCatalogChange: (nextCatalog) => {
          catalog = nextCatalog;
          populateFilterOptions();
          applyAtmosphereAndChrome();
          renderGallery();
        },
        onToast: showToast,
      }
    );

    populateFilterOptions();
    applyAtmosphereAndChrome();
    bindWallInteractions();
    renderGallery();
  }

  document.addEventListener("DOMContentLoaded", init);
})(window.PaperWall = window.PaperWall || {});
