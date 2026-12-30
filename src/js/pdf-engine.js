/**
 * PDF.js Engine Wrapper (Dual-Mode: Zero-Server file:// + Standard HTTP/GitHub Pages):
 * - On http(s)://: streams ./pdfs/*.pdf via true Web Worker + offline CMaps
 * - On file:// (direct double-click index.html): loads pdf.worker.min.js in-page via <script>
 *   and lazy-loads ./pdfs/<name>.pdf.js base64 bundle on first click -> zero CORS, zero server!
 * - Always supports user-dragged local PDFs via File.arrayBuffer() + IndexedDB persistence
 */
(function (ns) {
  "use strict";

  const CMAP_URL = "./assets/vendor/pdfjs/cmaps/";
  const WORKER_URL = "./assets/vendor/pdfjs/pdf.worker.min.js";
  const docCache = new Map();
  const loadedScripts = new Map();

  function isFileProtocol() {
    return Boolean(window.location && window.location.protocol === "file:");
  }

  function loadScriptOnce(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
      document.head.appendChild(script);
    });
    loadedScripts.set(src, promise);
    return promise;
  }

  function base64ToUint8Array(b64) {
    const binary = window.atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function ensurePdfJs() {
    if (!window.pdfjsLib) {
      throw new Error("PDF.js library not loaded");
    }
    if (isFileProtocol()) {
      // Load worker script into window.pdfjsWorker so PDF.js runs cleanly on file:// without new Worker() CORS error
      if (!window.pdfjsWorker) {
        await loadScriptOnce(WORKER_URL);
      }
    } else if (window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_URL;
    }
    return window.pdfjsLib;
  }

  async function loadFileProtocolPdfBytes(paper) {
    const store = (window.__PAPER_WALL_PDF_BUNDLES__ = window.__PAPER_WALL_PDF_BUNDLES__ || {});
    if (paper.id && store[paper.id]) {
      return base64ToUint8Array(store[paper.id]);
    }
    if (!paper.pdfUrl) return null;

    const bundleUrl = paper.pdfUrl.endsWith(".pdf")
      ? `${paper.pdfUrl}.js`
      : `${paper.pdfUrl}.pdf.js`;
    try {
      await loadScriptOnce(bundleUrl);
      const b64 = store[paper.id] || store[paper.pdfUrl];
      if (b64) {
        return base64ToUint8Array(b64);
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  async function openDocument(paper) {
    const lib = await ensurePdfJs();
    const cacheKey = paper.id || paper.pdfUrl;
    if (docCache.has(cacheKey)) {
      return docCache.get(cacheKey);
    }

    let source = null;
    if (paper.hasLocalPdfBlob && paper.id) {
      const bytes = await ns.Data.loadPdfBytes(paper.id);
      if (bytes) {
        source = { data: bytes instanceof ArrayBuffer ? new Uint8Array(bytes.slice(0)) : bytes };
      }
    }

    if (!source && paper.pdfUrl) {
      if (isFileProtocol()) {
        const bytes = await loadFileProtocolPdfBytes(paper);
        if (bytes) {
          source = { data: bytes };
        }
      } else {
        source = { url: paper.pdfUrl };
      }
    }

    if (!source) {
      return null;
    }

    const docOptions = isFileProtocol()
      ? { ...source, enableXfa: false, disableFontFace: false }
      : { ...source, cMapUrl: CMAP_URL, cMapPacked: true, enableXfa: false };

    const loadingTask = lib.getDocument(docOptions);
    const pdfDoc = await loadingTask.promise;
    docCache.set(cacheKey, pdfDoc);
    return pdfDoc;
  }

  function invalidateCache(paperId) {
    if (docCache.has(paperId)) {
      const old = docCache.get(paperId);
      docCache.delete(paperId);
      try {
        old.destroy();
      } catch (_err) {
        // ignore
      }
    }
  }

  async function renderPageToCanvas(pdfDoc, pageNumber, canvas, displayWidth) {
    const page = await pdfDoc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
    const cssScale = displayWidth / baseViewport.width;
    const renderViewport = page.getViewport({ scale: cssScale * dpr });

    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    canvas.style.width = `${Math.round(displayWidth)}px`;
    canvas.style.height = `${Math.round(baseViewport.height * cssScale)}px`;

    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({ canvasContext: ctx, viewport: renderViewport });
    await renderTask.promise;
    return {
      width: Math.round(displayWidth),
      height: Math.round(baseViewport.height * cssScale),
      aspect: baseViewport.width / baseViewport.height,
    };
  }

  async function ingestPdfFile(file) {
    const lib = await ensurePdfJs();
    const arrayBuffer = await file.arrayBuffer();
    const docOptions = isFileProtocol()
      ? { data: new Uint8Array(arrayBuffer.slice(0)), enableXfa: false }
      : { data: new Uint8Array(arrayBuffer.slice(0)), cMapUrl: CMAP_URL, cMapPacked: true, enableXfa: false };

    const pdfDoc = await lib.getDocument(docOptions).promise;

    const page1 = await pdfDoc.getPage(1);
    const baseVp = page1.getViewport({ scale: 1 });
    const targetWidth = 840;
    const vp = page1.getViewport({ scale: targetWidth / baseVp.width });

    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page1.render({ canvasContext: ctx, viewport: vp }).promise;

    let coverDataUrl = "";
    try {
      coverDataUrl = canvas.toDataURL("image/webp", 0.88);
    } catch (_err) {
      coverDataUrl = canvas.toDataURL("image/jpeg", 0.88);
    }

    let info = {};
    try {
      const meta = await pdfDoc.getMetadata();
      info = (meta && meta.info) || {};
    } catch (_err) {
      info = {};
    }

    let pageText = "";
    try {
      const textContent = await page1.getTextContent();
      pageText = textContent.items.map((it) => it.str).join(" ");
    } catch (_err) {
      pageText = "";
    }

    const doiMatch = `${info.Subject || ""} ${pageText}`.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/);
    const yearMatch = `${info.Subject || ""} ${info.CreationDate || ""} ${pageText}`.match(/\b(20[0-3]\d)\b/);
    const abstractMatch = pageText.match(/ABSTRACT\s+([\s\S]{80,900}?)(?:Keywords|1\.\s*Introduction|Nomenclature)/i);

    const fallbackTitle = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
    const title = info.Title && info.Title.trim().length > 6 ? info.Title.trim() : fallbackTitle;
    const authors = info.Author
      ? info.Author.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
      : ["Author"];
    const keywords = info.Keywords
      ? info.Keywords.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
      : [];

    const numPages = pdfDoc.numPages;
    try {
      pdfDoc.destroy();
    } catch (_err) {
      // ignore
    }

    return {
      arrayBuffer,
      firstPageImg: coverDataUrl,
      numPages,
      suggested: {
        title,
        authors,
        publisher: info.Creator || "",
        year: yearMatch ? Number(yearMatch[1]) : new Date().getFullYear(),
        doi: doiMatch ? doiMatch[1].replace(/[.,;)]+$/, "") : "",
        keywords,
        abstract: abstractMatch ? abstractMatch[1].replace(/\s+/g, " ").trim() : "",
        pages: `${numPages} pp.`,
      },
    };
  }

  ns.PdfEngine = {
    openDocument,
    invalidateCache,
    renderPageToCanvas,
    ingestPdfFile,
  };
})(window.PaperWall = window.PaperWall || {});
