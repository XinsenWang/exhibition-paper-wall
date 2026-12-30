/**
 * Data store, IndexedDB PDF blob vault, localStorage persistence,
 * JSON import/export, and academic citation formatters (BibTeX / APA / GB/T 7714).
 */
(function (ns) {
  "use strict";

  const STORAGE_KEY = "paper_wall_gallery_v1";
  const IDB_NAME = "PaperWallPdfVault";
  const IDB_STORE = "pdfs";

  /**
   * Built-in default catalog mirrored from papers.json so opening index.html
   * even via file:// works immediately without blank state.
   */
  const DEFAULT_CATALOG = {
    galleryTitle: "Published Research Archive",
    gallerySubtitle: "Exhibition Wall · Architectural & Urban Energy Systems",
    owner: "Xinsen Wang",
    lightingMode: "gallery-warm",
    layoutMode: "continuous",
    papers: [
      {
        id: "paper-2026-01",
        title: "Occlusion-aware machine learning for climate-adaptive BIPV facade yield prediction",
        authors: [
          "Xinsen Wang",
          "Buyin Aoqier*",
          "Yunlei Liu",
          "Guo Li",
          "Guoqiang Xu",
        ],
        affiliation:
          "School of Architecture, Inner Mongolia University of Technology, Hohhot, 010051, China",
        journal: "Results in Engineering",
        publisher: "Elsevier",
        year: 2026,
        volume: "Vol. 32, 113363",
        pages: "19 pp.",
        partition: "CAS Q2 / JCR Q1",
        impactFactor: "6.0",
        badges: [{ text: "JCR Q1", tone: "terracotta", position: "top-right" }],
        doi: "10.1016/j.rineng.2026.113363",
        pdfUrl: "./pdfs/2026_bipv.pdf",
        firstPageImg: "./covers/2026_bipv_p1.webp",
        tiltDeg: -0.35,
        keywords: [
          "Building-integrated photovoltaics",
          "Facade photovoltaics",
          "Annual electricity yield prediction",
          "Floor-dependent shading",
          "Cross-city transfer",
          "Explainable machine learning",
        ],
        highlights: [
          "12,080 simulated and converted facade BIPV records spanning 41 countries, 62 cities, and four Köppen climate groups.",
          "ExtraTrees achieves 7.10% MAPE in five-fold city-grouped transfer (95% CI: 6.14%–8.28%) and 7.28% against Hohhot field measurements.",
          "Cold-start batch evaluation for 1,000 design alternatives runs 4.92–5.21× faster than the physical reference workflow.",
        ],
        abstract:
          "Low-carbon building retrofits require high-value photovoltaic facades to be identified at the design stage, but climatic differences and floor-dependent shading pose challenges for annual yield prediction and cross-city application. This study develops a building-integrated photovoltaics (BIPV) facade assessment framework that combines climate resources, module characteristics and explicit obstruction geometry. Using 12,080 simulated and converted records covering 41 countries and 62 cities, it compares nine regression models and conducts grouped transfer assessments, paired ablation experiments and feature-attribution analyses. ExtraTrees achieved a mean absolute percentage error (MAPE) of 9.57% in the original city-grouped holdout experiment and 7.10% in the added five-fold city-grouped evaluation (95% city-cluster interval: 6.14%–8.28%), with transfer performance varying across cities and climatic conditions. MAPE was 10.38% for the annual comparison against the pvlib reference in Hohhot and 7.28% for the comparison of the original short-term April–May series against field measurements. End-to-end timing showed that cold-start computation for 1000 alternatives, including feature preparation and model loading, was 4.92–5.21 times faster than the physical reference workflow.",
        bibtex:
          "@article{wang2026occlusion,\n  title     = {Occlusion-aware machine learning for climate-adaptive {BIPV} facade yield prediction},\n  author    = {Wang, Xinsen and Aoqier, Buyin and Liu, Yunlei and Li, Guo and Xu, Guoqiang},\n  journal   = {Results in Engineering},\n  volume    = {32},\n  pages     = {113363},\n  year      = {2026},\n  publisher = {Elsevier},\n  doi       = {10.1016/j.rineng.2026.113363}\n}",
      },
    ],
  };

  /* ---------------- Deterministic Pseudo-Random Helpers ---------------- */

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967295;
  }

  function getDeterministicTilt(paper) {
    if (typeof paper.tiltDeg === "number" && Number.isFinite(paper.tiltDeg)) {
      return Math.max(-0.55, Math.min(0.55, paper.tiltDeg));
    }
    const r = hashString(paper.id || paper.title || "paper");
    return Number(((r - 0.5) * 1.06).toFixed(2));
  }

  function getClipSkew(paper, side) {
    const r = hashString(`${paper.id || paper.title}:${side}`);
    return Number(((r - 0.5) * 2.9).toFixed(2)); // -1.45deg .. +1.45deg
  }

  /* ---------------- IndexedDB Binary PDF Vault ---------------- */

  function openPdfDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function savePdfBytes(id, arrayBuffer) {
    try {
      const db = await openPdfDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(arrayBuffer, id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_err) {
      return false;
    }
  }

  async function loadPdfBytes(id) {
    try {
      const db = await openPdfDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (_err) {
      return null;
    }
  }

  async function deletePdfBytes(id) {
    try {
      const db = await openPdfDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (_err) {
      return false;
    }
  }

  /* ---------------- Catalog Load / Save / Normalize ---------------- */

  function normalizePaper(raw, index) {
    const authors = Array.isArray(raw.authors)
      ? raw.authors.map((a) => String(a).trim()).filter(Boolean)
      : String(raw.authors || "")
          .split(/[,;，；]/)
          .map((a) => a.trim())
          .filter(Boolean);

    const badges = Array.isArray(raw.badges)
      ? raw.badges
          .filter((b) => b && b.text)
          .map((b) => ({
            text: String(b.text).trim(),
            tone: b.tone || "terracotta",
            position: b.position || "top-right",
          }))
      : [];

    const keywords = Array.isArray(raw.keywords)
      ? raw.keywords.map((k) => String(k).trim()).filter(Boolean)
      : String(raw.keywords || "")
          .split(/[,;，；]/)
          .map((k) => k.trim())
          .filter(Boolean);

    const highlights = Array.isArray(raw.highlights)
      ? raw.highlights.map((h) => String(h).trim()).filter(Boolean)
      : [];

    const id = raw.id || `paper-${raw.year || new Date().getFullYear()}-${String((index || 0) + 1).padStart(2, "0")}`;
    return {
      id,
      title: String(raw.title || "Untitled Manuscript").trim(),
      authors: authors.length ? authors : ["Unknown Author"],
      affiliation: String(raw.affiliation || "").trim(),
      journal: String(raw.journal || "Preprint / Working Paper").trim(),
      publisher: String(raw.publisher || "").trim(),
      year: Number(raw.year) || new Date().getFullYear(),
      volume: String(raw.volume || "").trim(),
      pages: String(raw.pages || "").trim(),
      partition: String(raw.partition || "").trim(),
      impactFactor: String(raw.impactFactor || "").trim(),
      badges,
      doi: String(raw.doi || "").trim(),
      pdfUrl: String(raw.pdfUrl || "").trim(),
      hasLocalPdfBlob: Boolean(raw.hasLocalPdfBlob),
      firstPageImg: String(raw.firstPageImg || "").trim(),
      tiltDeg: typeof raw.tiltDeg === "number" ? raw.tiltDeg : undefined,
      keywords,
      highlights,
      abstract: String(raw.abstract || "").trim(),
      bibtex: String(raw.bibtex || "").trim(),
    };
  }

  function normalizeCatalog(raw) {
    const base = raw && typeof raw === "object" ? raw : {};
    const papers = Array.isArray(base.papers)
      ? base.papers.map((p, idx) => normalizePaper(p, idx))
      : DEFAULT_CATALOG.papers.map((p, idx) => normalizePaper(p, idx));
    return {
      galleryTitle: String(base.galleryTitle || DEFAULT_CATALOG.galleryTitle),
      gallerySubtitle: String(base.gallerySubtitle || DEFAULT_CATALOG.gallerySubtitle),
      owner: String(base.owner || DEFAULT_CATALOG.owner),
      lightingMode: base.lightingMode === "daylight-museum" ? "daylight-museum" : "gallery-warm",
      layoutMode: base.layoutMode === "year-grouped" ? "year-grouped" : "continuous",
      papers,
    };
  }

  async function fetchBaseJson() {
    if (window.location && window.location.protocol === "file:") {
      if (window.__PAPER_WALL_CATALOG__) {
        return normalizeCatalog(window.__PAPER_WALL_CATALOG__);
      }
      return normalizeCatalog(DEFAULT_CATALOG);
    }
    try {
      const resp = await fetch("./papers.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return normalizeCatalog(await resp.json());
    } catch (_err) {
      if (window.__PAPER_WALL_CATALOG__) {
        return normalizeCatalog(window.__PAPER_WALL_CATALOG__);
      }
      return normalizeCatalog(DEFAULT_CATALOG);
    }
  }

  async function loadCatalog() {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        return normalizeCatalog(JSON.parse(saved));
      } catch (_err) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }
    return fetchBaseJson();
  }

  function saveCatalog(catalog) {
    const clean = normalizeCatalog(catalog);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      return true;
    } catch (_err) {
      // If a huge dataURL cover exceeded localStorage quota, save without oversized dataURL
      const trimmed = {
        ...clean,
        papers: clean.papers.map((p) =>
          p.firstPageImg && p.firstPageImg.length > 450000
            ? { ...p, firstPageImg: "" }
            : p
        ),
      };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
        return true;
      } catch (_err2) {
        return false;
      }
    }
  }

  function clearSavedCatalog() {
    window.localStorage.removeItem(STORAGE_KEY);
  }

  function exportCatalogJson(catalog) {
    const clean = normalizeCatalog(catalog);
    const json = JSON.stringify(clean, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "papers.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------------- Academic Citation Formatters ---------------- */

  function cleanAuthorName(raw) {
    return String(raw || "").replace(/[*†‡#]+/g, "").trim();
  }

  function splitName(full) {
    const cleaned = cleanAuthorName(full);
    if (cleaned.includes(",")) {
      const [last, first] = cleaned.split(",").map((s) => s.trim());
      return { first: first || "", last: last || cleaned };
    }
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return { first: "", last: cleaned };
    return {
      first: parts.slice(0, -1).join(" "),
      last: parts[parts.length - 1],
    };
  }

  function initials(firstName) {
    return firstName
      .split(/[\s-]+/)
      .filter(Boolean)
      .map((part) => `${part[0].toUpperCase()}.`)
      .join(" ");
  }

  function formatBibtex(paper) {
    if (paper.bibtex && paper.bibtex.trim().startsWith("@")) {
      return paper.bibtex.trim();
    }
    const firstLast = splitName(paper.authors[0] || "author").last.toLowerCase().replace(/[^a-z0-9]/g, "") || "paper";
    const firstWord = (paper.title || "study").toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/)[0] || "work";
    const key = `${firstLast}${paper.year || ""}${firstWord}`;
    const authorsBib = (paper.authors || [])
      .map((a) => {
        const { first, last } = splitName(a);
        return first ? `${last}, ${first}` : last;
      })
      .join(" and ");

    const lines = [
      `@article{${key},`,
      `  title     = {${paper.title}},`,
      `  author    = {${authorsBib}},`,
      `  journal   = {${paper.journal}},`,
    ];
    if (paper.volume) lines.push(`  volume    = {${paper.volume}},`);
    lines.push(`  year      = {${paper.year}},`);
    if (paper.publisher) lines.push(`  publisher = {${paper.publisher}},`);
    if (paper.doi) lines.push(`  doi       = {${paper.doi}},`);
    // remove trailing comma on last field
    lines[lines.length - 1] = lines[lines.length - 1].replace(/,$/, "");
    lines.push("}");
    return lines.join("\n");
  }

  function formatAPA(paper) {
    const formatted = (paper.authors || []).map((a) => {
      const { first, last } = splitName(a);
      return first ? `${last}, ${initials(first)}` : last;
    });
    let authorStr = formatted.join(", ");
    if (formatted.length > 1) {
      authorStr = `${formatted.slice(0, -1).join(", ")}, & ${formatted[formatted.length - 1]}`;
    }
    const vol = paper.volume ? `, ${paper.volume}` : "";
    const doi = paper.doi ? ` https://doi.org/${paper.doi.replace(/^https?:\/\/doi\.org\//i, "")}` : "";
    return `${authorStr} (${paper.year}). ${paper.title}. ${paper.journal}${vol}.${doi}`;
  }

  function formatGBT7714(paper) {
    const list = (paper.authors || []).map((a) => {
      const { first, last } = splitName(a);
      const init = first
        .split(/[\s-]+/)
        .filter(Boolean)
        .map((p) => p[0].toUpperCase())
        .join(" ");
      return init ? `${last.toUpperCase()} ${init}` : last.toUpperCase();
    });
    const authorsStr = list.length > 3 ? `${list.slice(0, 3).join(", ")}, et al` : list.join(", ");
    const vol = paper.volume ? `, ${paper.volume}` : "";
    const doi = paper.doi ? ` DOI:${paper.doi.replace(/^https?:\/\/doi\.org\//i, "")}.` : "";
    return `${authorsStr}. ${paper.title}[J]. ${paper.journal}, ${paper.year}${vol}.${doi}`;
  }

  function formatCitation(paper, style) {
    if (style === "apa") return formatAPA(paper);
    if (style === "gbt") return formatGBT7714(paper);
    return formatBibtex(paper);
  }

  ns.Data = {
    DEFAULT_CATALOG,
    loadCatalog,
    fetchBaseJson,
    saveCatalog,
    clearSavedCatalog,
    exportCatalogJson,
    normalizeCatalog,
    normalizePaper,
    savePdfBytes,
    loadPdfBytes,
    deletePdfBytes,
    getDeterministicTilt,
    getClipSkew,
    formatCitation,
    cleanAuthorName,
  };
})(window.PaperWall = window.PaperWall || {});
