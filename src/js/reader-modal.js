/**
 * Silky FLIP Take-Down Choreography & Interactive Archival Multi-Page PDF Reader
 *
 * Physical sequence on click:
 *   1. Record exact DOMRect & tiltDeg of the clicked paper sheet on the wall
 *   2. Leave twin black binder clips hanging on the steel cable; detach paper into GPU FLIP clone
 *   3. Smoothly dim & blur the gallery wall while flying the paper into the left reading desk
 *   4. Cross-fade seamlessly from instant WebP cover to ultra-crisp PDF.js retina canvases
 *   5. Support Continuous Scroll, Single-Page Flip, Zoom (70%-240%), 2.5x Magnifier Loupe,
 *      Collapsible Page Thumbnails, Focus Reading Mode, and Minimalist White Academic Dossier
 *   6. On close, reverse-FLIP smoothly glides the paper right back into its binder clips!
 */
(function (ns) {
  "use strict";

  const FLIP_OPEN_MS = 520;
  const FLIP_CLOSE_MS = 420;

  class ReaderModalController {
    constructor(elements, callbacks) {
      this.el = elements;
      this.callbacks = callbacks || {};
      this.activePaper = null;
      this.activeUnitEl = null;
      this.pdfDoc = null;
      this.totalPages = 1;
      this.currentPage = 1;
      this.zoom = 1.0; // relative to fit-width baseline
      this.viewMode = "scroll"; // "scroll" | "single"
      this.citationStyle = "bibtex";
      this.loupeEnabled = false;
      this.thumbsOpen = false;
      this.focusRead = false;
      this.isAnimating = false;
      this.renderedPages = new Set();
      this.pageObserver = null;
      this.pageFrames = [];
      this.ownerName = "";
      this.renderGeneration = 0;

      this._bindEvents();
    }

    _bindEvents() {
      const { el } = this;

      el.closeBtn.addEventListener("click", () => this.close());
      el.toolbarCloseBtn.addEventListener("click", () => this.close());
      el.overlay.addEventListener("click", (e) => {
        if (e.target === el.overlay || e.target === el.pagesViewport) {
          this.close();
        }
      });

      // Reading controls
      el.modeScrollBtn.addEventListener("click", () => this.setViewMode("scroll"));
      el.modeSingleBtn.addEventListener("click", () => this.setViewMode("single"));
      el.thumbsToggleBtn.addEventListener("click", () => this.toggleThumbs());
      el.loupeToggleBtn.addEventListener("click", () => this.toggleLoupe());
      el.focusToggleBtn.addEventListener("click", () => this.toggleFocusRead());

      el.zoomOutBtn.addEventListener("click", () => this.setZoom(this.zoom - 0.15));
      el.zoomInBtn.addEventListener("click", () => this.setZoom(this.zoom + 0.15));
      el.zoomResetBtn.addEventListener("click", () => this.setZoom(1.0));

      el.prevPageBtn.addEventListener("click", () => this.goToPage(this.currentPage - 1));
      el.nextPageBtn.addEventListener("click", () => this.goToPage(this.currentPage + 1));
      el.sidePrevBtn.addEventListener("click", () => this.goToPage(this.currentPage - 1));
      el.sideNextBtn.addEventListener("click", () => this.goToPage(this.currentPage + 1));

      el.pageInput.addEventListener("change", () => {
        const val = parseInt(el.pageInput.value, 10);
        if (Number.isFinite(val)) {
          this.goToPage(val);
        } else {
          el.pageInput.value = String(this.currentPage);
        }
      });

      // Ctrl + Wheel zoom inside PDF viewport
      el.pagesViewport.addEventListener(
        "wheel",
        (e) => {
          if (!this.activePaper) return;
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.12 : -0.12;
            this.setZoom(this.zoom + delta);
          }
        },
        { passive: false }
      );

      // Interactive 2.5x Magnifier Loupe tracking
      el.pagesViewport.addEventListener("mousemove", (e) => this._updateLoupe(e));
      el.pagesViewport.addEventListener("mouseleave", () => {
        el.loupe.classList.remove("is-visible");
      });

      // Citation tabs & one-click copy
      el.citationTabs.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.citationStyle = btn.dataset.citeStyle || "bibtex";
          this._renderCitation();
        });
      });

      el.citationCopyBtn.addEventListener("click", async () => {
        if (!this.activePaper) return;
        const text = ns.Data.formatCitation(this.activePaper, this.citationStyle);
        try {
          await navigator.clipboard.writeText(text);
          this._toast(`已复制 ${this.citationStyle.toUpperCase()} 引用格式`);
        } catch (_err) {
          // Fallback selection copy
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
          this._toast(`已复制 ${this.citationStyle.toUpperCase()} 引用格式`);
        }
      });

      // Keyboard navigation while reading
      window.addEventListener("keydown", (e) => {
        if (!this.activePaper) return;
        if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;

        if (e.key === "Escape") {
          e.preventDefault();
          this.close();
        } else if (e.key === "ArrowRight" || e.key === "PageDown") {
          e.preventDefault();
          this.goToPage(this.currentPage + 1);
        } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
          e.preventDefault();
          this.goToPage(this.currentPage - 1);
        } else if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          this.setZoom(this.zoom + 0.15);
        } else if (e.key === "-") {
          e.preventDefault();
          this.setZoom(this.zoom - 0.15);
        } else if (e.key === "0") {
          e.preventDefault();
          this.setZoom(1.0);
        } else if (e.key.toLowerCase() === "f") {
          e.preventDefault();
          this.toggleFocusRead();
        } else if (e.key.toLowerCase() === "l") {
          e.preventDefault();
          this.toggleLoupe();
        }
      });
    }

    _toast(msg) {
      if (this.callbacks.onToast) this.callbacks.onToast(msg);
    }

    _computePageDisplayWidth() {
      const avail = this.el.pagesViewport.clientWidth - 76;
      const base = Math.max(320, Math.min(avail, 860));
      return Math.round(base * this.zoom);
    }

    /**
     * Silky FLIP open choreography from exact paper DOMRect to reading desk.
     */
    async open(paper, sourceButtonEl, ownerName) {
      if (this.isAnimating) return;
      this.isAnimating = true;
      this.renderGeneration += 1;
      const gen = this.renderGeneration;

      this.activePaper = paper;
      this.ownerName = ownerName || "";
      this.activeUnitEl = sourceButtonEl ? sourceButtonEl.closest(".paper-hang-unit") : null;
      this.pdfDoc = null;
      this.totalPages = 1;
      this.currentPage = 1;
      this.zoom = 1.0;
      this.viewMode = "scroll";
      this.loupeEnabled = false;
      this.focusRead = false;
      this.renderedPages.clear();
      this._disconnectObserver();

      // Update toolbar buttons & dossier metadata immediately
      this._syncToolbarState();
      this._populateDossier(paper);

      // Prepare stage frame & measure exact destination rectangle before showing
      const sourceRect = sourceButtonEl ? sourceButtonEl.getBoundingClientRect() : null;
      const sourceTilt = sourceButtonEl ? parseFloat(sourceButtonEl.dataset.tilt || "0") : 0;

      this.el.shell.classList.remove("is-focus-read");
      this.el.thumbs.classList.add("is-collapsed");
      this.thumbsOpen = false;
      this.el.loupe.classList.remove("is-visible");
      this.el.loupeToggleBtn.classList.remove("is-active");
      this.el.thumbsToggleBtn.classList.remove("is-active");
      this.el.focusToggleBtn.classList.remove("is-active");

      // Show overlay & render initial instant page-1 preview shell
      document.body.classList.add("is-reader-open");
      this.el.overlay.classList.add("is-open");
      this.el.overlay.setAttribute("aria-hidden", "false");
      this.el.pagesViewport.classList.add("is-hidden-for-flip");

      this._buildInitialPageShell(paper);
      this.el.pagesViewport.scrollTop = 0;
      const dossierScroll = this.el.overlay.querySelector(".dossier-scroll");
      if (dossierScroll) dossierScroll.scrollTop = 0;

      const targetFrame = this.pageFrames[0];
      const targetRect = targetFrame ? targetFrame.getBoundingClientRect() : null;

      // Detach original paper on wall (twin binder clips stay pinned to the cable!)
      if (this.activeUnitEl) {
        this.activeUnitEl.classList.add("is-detached");
      }

      // Kick off PDF.js document load concurrently during FLIP flight!
      const pdfPromise = ns.PdfEngine.openDocument(paper).catch(() => null);

      if (sourceRect && targetRect && targetRect.width > 40) {
        await this._runFlipAnimation({
          paper,
          fromRect: sourceRect,
          toRect: targetRect,
          fromRotate: sourceTilt,
          toRotate: 0,
          duration: FLIP_OPEN_MS,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          onMidway: () => {
            this.el.overlay.classList.add("is-settled");
          },
        });
      } else {
        this.el.overlay.classList.add("is-settled");
      }

      if (gen !== this.renderGeneration) return;
      this.el.pagesViewport.classList.remove("is-hidden-for-flip");
      this.isAnimating = false;

      // Seamless handoff to multi-page PDF.js rendering once loaded
      const pdfDoc = await pdfPromise;
      if (gen !== this.renderGeneration) return;

      if (pdfDoc) {
        this.pdfDoc = pdfDoc;
        this.totalPages = pdfDoc.numPages;
        this._syncToolbarState();
        await this._upgradeToFullPdfPages(gen);
        this._buildThumbnails(gen);
      }
    }

    async close() {
      if (!this.activePaper || this.isAnimating) return;
      this.isAnimating = true;
      this.renderGeneration += 1;

      const paper = this.activePaper;
      const unitEl = this.activeUnitEl;
      const destBtn = unitEl ? unitEl.querySelector(".paper-sheet-button") : null;
      const currentFrame = this.pageFrames[this.currentPage - 1] || this.pageFrames[0];

      this.el.loupe.classList.remove("is-visible");
      this.el.overlay.classList.remove("is-settled");

      const fromRect = currentFrame ? currentFrame.getBoundingClientRect() : null;
      const destRect = destBtn ? destBtn.getBoundingClientRect() : null;
      const destTilt = destBtn ? parseFloat(destBtn.dataset.tilt || "0") : 0;

      const destInViewport =
        destRect &&
        destRect.width > 20 &&
        destRect.bottom > -40 &&
        destRect.top < window.innerHeight + 40;

      if (fromRect && destInViewport) {
        this.el.pagesViewport.classList.add("is-hidden-for-flip");
        document.body.classList.remove("is-reader-open");
        this.el.overlay.classList.remove("is-open");

        await this._runFlipAnimation({
          paper,
          fromRect,
          toRect: destRect,
          fromRotate: 0,
          toRotate: destTilt,
          duration: FLIP_CLOSE_MS,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          captureCanvas: currentFrame.querySelector("canvas"),
        });
      } else {
        document.body.classList.remove("is-reader-open");
        this.el.overlay.classList.remove("is-open");
        await new Promise((r) => setTimeout(r, 260));
      }

      if (unitEl) {
        unitEl.classList.remove("is-detached");
      }

      this._disconnectObserver();
      this.el.overlay.setAttribute("aria-hidden", "true");
      this.el.pagesViewport.classList.remove("is-hidden-for-flip");
      this.el.pagesViewport.innerHTML = "";
      this.el.thumbs.innerHTML = "";
      this.pageFrames = [];
      this.activePaper = null;
      this.activeUnitEl = null;
      this.pdfDoc = null;
      this.isAnimating = false;
    }

    _runFlipAnimation({ paper, fromRect, toRect, fromRotate, toRotate, duration, easing, onMidway, captureCanvas }) {
      return new Promise((resolve) => {
        const clone = document.createElement("div");
        clone.className = "flip-flying-sheet";
        clone.style.left = `${fromRect.left}px`;
        clone.style.top = `${fromRect.top}px`;
        clone.style.width = `${fromRect.width}px`;
        clone.style.height = `${fromRect.height}px`;

        if (captureCanvas && captureCanvas.width > 0 && captureCanvas.height > 0) {
          try {
            const img = document.createElement("img");
            img.src = captureCanvas.toDataURL("image/jpeg", 0.86);
            clone.appendChild(img);
          } catch (_err) {
            if (paper.firstPageImg) {
              clone.innerHTML = `<img src="${ns.WallRenderer.escapeHtml(paper.firstPageImg)}" alt="" />`;
            }
          }
        } else if (paper.firstPageImg) {
          clone.innerHTML = `<img src="${ns.WallRenderer.escapeHtml(paper.firstPageImg)}" alt="" />`;
        } else {
          clone.innerHTML = ns.WallRenderer.renderAcademicFallbackHtml(paper);
        }

        const grain = document.createElement("div");
        grain.className = "paper-grain-overlay";
        clone.appendChild(grain);
        document.body.appendChild(clone);

        const dx = toRect.left - fromRect.left;
        const dy = toRect.top - fromRect.top;
        const sx = toRect.width / Math.max(1, fromRect.width);
        const sy = toRect.height / Math.max(1, fromRect.height);

        const midwayTimer = onMidway ? setTimeout(onMidway, Math.round(duration * 0.42)) : null;

        if (typeof clone.animate === "function") {
          const anim = clone.animate(
            [
              { transform: `translate3d(0px, 0px, 0) scale(1, 1) rotate(${fromRotate}deg)` },
              { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy}) rotate(${toRotate}deg)` },
            ],
            { duration, easing, fill: "forwards" }
          );
          anim.onfinish = () => {
            if (midwayTimer) clearTimeout(midwayTimer);
            if (onMidway) onMidway();
            clone.remove();
            resolve();
          };
          anim.oncancel = () => {
            if (midwayTimer) clearTimeout(midwayTimer);
            clone.remove();
            resolve();
          };
        } else {
          if (midwayTimer) clearTimeout(midwayTimer);
          if (onMidway) onMidway();
          clone.remove();
          resolve();
        }
      });
    }

    _buildInitialPageShell(paper) {
      const displayW = this._computePageDisplayWidth();
      const displayH = Math.round(displayW * (297 / 210));
      this.el.pagesViewport.innerHTML = "";

      const frame = document.createElement("div");
      frame.className = "reader-page-frame";
      frame.dataset.page = "1";
      frame.style.width = `${displayW}px`;
      frame.style.height = `${displayH}px`;

      const canvas = document.createElement("canvas");
      canvas.className = "reader-page-canvas";
      frame.appendChild(canvas);

      if (paper.firstPageImg) {
        const preview = document.createElement("img");
        preview.className = "reader-page-preview";
        preview.src = paper.firstPageImg;
        preview.alt = paper.title;
        frame.appendChild(preview);
      } else {
        const fallbackWrap = document.createElement("div");
        fallbackWrap.className = "reader-page-preview";
        fallbackWrap.innerHTML = ns.WallRenderer.renderAcademicFallbackHtml(paper);
        frame.appendChild(fallbackWrap);
      }

      const grain = document.createElement("div");
      grain.className = "reader-page-grain";
      frame.appendChild(grain);

      const badge = document.createElement("span");
      badge.className = "reader-page-badge";
      badge.textContent = "1 / 1";
      frame.appendChild(badge);

      this.el.pagesViewport.appendChild(frame);
      this.pageFrames = [frame];
    }

    async _upgradeToFullPdfPages(gen) {
      if (!this.pdfDoc) return;
      const page1 = await this.pdfDoc.getPage(1);
      if (gen !== this.renderGeneration) return;

      const vp = page1.getViewport({ scale: 1 });
      const ratio = vp.height / vp.width;
      const displayW = this._computePageDisplayWidth();
      const displayH = Math.round(displayW * ratio);

      // Keep frame 1 in place so there is ZERO flicker while upgrading it to retina PDF canvas!
      const frame1 = this.pageFrames[0];
      frame1.style.width = `${displayW}px`;
      frame1.style.height = `${displayH}px`;
      const badge1 = frame1.querySelector(".reader-page-badge");
      if (badge1) badge1.textContent = `1 / ${this.totalPages}`;

      // Create remaining page frames (2..N) lazily rendered via IntersectionObserver
      for (let p = 2; p <= this.totalPages; p += 1) {
        const frame = document.createElement("div");
        frame.className = "reader-page-frame";
        frame.dataset.page = String(p);
        frame.style.width = `${displayW}px`;
        frame.style.height = `${displayH}px`;

        const skeleton = document.createElement("div");
        skeleton.className = "reader-page-skeleton";
        skeleton.textContent = `Loading Page ${p}…`;
        frame.appendChild(skeleton);

        const canvas = document.createElement("canvas");
        canvas.className = "reader-page-canvas";
        frame.appendChild(canvas);

        const grain = document.createElement("div");
        grain.className = "reader-page-grain";
        frame.appendChild(grain);

        const badge = document.createElement("span");
        badge.className = "reader-page-badge";
        badge.textContent = `${p} / ${this.totalPages}`;
        frame.appendChild(badge);

        this.el.pagesViewport.appendChild(frame);
        this.pageFrames.push(frame);
      }

      this._applyViewModeVisibility();
      this._setupPageObserver(gen);

      // Immediately render page 1 and pre-render page 2 for instant silky scrolling
      await this._renderSinglePage(1, gen);
      if (this.totalPages >= 2 && gen === this.renderGeneration) {
        this._renderSinglePage(2, gen);
      }
    }

    async _renderSinglePage(pageNum, gen) {
      if (!this.pdfDoc || pageNum < 1 || pageNum > this.totalPages) return;
      const key = `${pageNum}@${Math.round(this.zoom * 100)}`;
      if (this.renderedPages.has(key)) return;
      this.renderedPages.add(key);

      const frame = this.pageFrames[pageNum - 1];
      if (!frame) return;
      const canvas = frame.querySelector("canvas");
      const displayW = this._computePageDisplayWidth();

      try {
        const dim = await ns.PdfEngine.renderPageToCanvas(this.pdfDoc, pageNum, canvas, displayW);
        if (gen !== this.renderGeneration) return;

        frame.style.width = `${dim.width}px`;
        frame.style.height = `${dim.height}px`;

        const preview = frame.querySelector(".reader-page-preview");
        if (preview) preview.classList.add("is-faded");
        const skeleton = frame.querySelector(".reader-page-skeleton");
        if (skeleton) skeleton.remove();
      } catch (_err) {
        this.renderedPages.delete(key);
      }
    }

    _setupPageObserver(gen) {
      this._disconnectObserver();
      if (!("IntersectionObserver" in window)) return;

      this.pageObserver = new IntersectionObserver(
        (entries) => {
          let topVisiblePage = null;
          let maxRatio = 0;

          for (const entry of entries) {
            const p = Number(entry.target.dataset.page);
            if (entry.isIntersecting) {
              this._renderSinglePage(p, gen);
              if (p + 1 <= this.totalPages) this._renderSinglePage(p + 1, gen);
              if (entry.intersectionRatio > maxRatio) {
                maxRatio = entry.intersectionRatio;
                topVisiblePage = p;
              }
            }
          }

          if (this.viewMode === "scroll" && topVisiblePage && topVisiblePage !== this.currentPage) {
            this.currentPage = topVisiblePage;
            this._syncToolbarState();
          }
        },
        {
          root: this.el.pagesViewport,
          rootMargin: "320px 0px",
          threshold: [0.05, 0.35, 0.65],
        }
      );

      this.pageFrames.forEach((f) => this.pageObserver.observe(f));
    }

    _disconnectObserver() {
      if (this.pageObserver) {
        this.pageObserver.disconnect();
        this.pageObserver = null;
      }
    }

    async _buildThumbnails(gen) {
      if (!this.pdfDoc) return;
      this.el.thumbs.innerHTML = "";
      const frag = document.createDocumentFragment();

      for (let p = 1; p <= this.totalPages; p += 1) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `reader-thumb-item${p === this.currentPage ? " is-active" : ""}`;
        item.dataset.page = String(p);
        item.innerHTML = `<canvas class="reader-thumb-canvas"></canvas><span class="reader-thumb-num">${p}</span>`;
        item.addEventListener("click", () => this.goToPage(p));
        frag.appendChild(item);
      }
      this.el.thumbs.appendChild(frag);

      // Render thumbnails sequentially in small batches to stay 60fps responsive
      const canvases = this.el.thumbs.querySelectorAll(".reader-thumb-canvas");
      for (let i = 0; i < canvases.length; i += 1) {
        if (gen !== this.renderGeneration) return;
        try {
          await ns.PdfEngine.renderPageToCanvas(this.pdfDoc, i + 1, canvases[i], 108);
        } catch (_err) {
          // ignore individual thumb errors
        }
      }
    }

    setViewMode(mode) {
      this.viewMode = mode === "single" ? "single" : "scroll";
      this._applyViewModeVisibility();
      this._syncToolbarState();
      if (this.viewMode === "single") {
        this._renderSinglePage(this.currentPage, this.renderGeneration);
        if (this.currentPage + 1 <= this.totalPages) {
          this._renderSinglePage(this.currentPage + 1, this.renderGeneration);
        }
      } else {
        const target = this.pageFrames[this.currentPage - 1];
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

    _applyViewModeVisibility() {
      const isSingle = this.viewMode === "single";
      this.el.stage.classList.toggle("is-single-mode", isSingle);
      this.el.pagesViewport.classList.toggle("is-single-mode", isSingle);

      this.pageFrames.forEach((frame, idx) => {
        if (!isSingle) {
          frame.style.display = "";
          frame.classList.remove("is-entering");
        } else {
          const active = idx + 1 === this.currentPage;
          frame.style.display = active ? "" : "none";
          if (active) {
            frame.classList.remove("is-entering");
            void frame.offsetWidth;
            frame.classList.add("is-entering");
          }
        }
      });
    }

    goToPage(pageNum) {
      const clamped = Math.max(1, Math.min(this.totalPages, pageNum));
      this.currentPage = clamped;
      this._syncToolbarState();

      if (this.viewMode === "single") {
        this._applyViewModeVisibility();
        this.el.pagesViewport.scrollTop = 0;
        this._renderSinglePage(clamped, this.renderGeneration);
        if (clamped + 1 <= this.totalPages) {
          this._renderSinglePage(clamped + 1, this.renderGeneration);
        }
      } else {
        const frame = this.pageFrames[clamped - 1];
        if (frame) {
          frame.scrollIntoView({ behavior: "smooth", block: "start" });
          this._renderSinglePage(clamped, this.renderGeneration);
        }
      }
    }

    setZoom(nextZoom) {
      const clamped = Math.max(0.7, Math.min(2.4, Number(nextZoom.toFixed(2))));
      if (clamped === this.zoom) return;
      this.zoom = clamped;
      this.renderedPages.clear();
      this._syncToolbarState();

      const displayW = this._computePageDisplayWidth();
      this.pageFrames.forEach((frame) => {
        const curW = parseFloat(frame.style.width) || displayW;
        const curH = parseFloat(frame.style.height) || Math.round(displayW * (297 / 210));
        const ratio = curH / Math.max(1, curW);
        frame.style.width = `${displayW}px`;
        frame.style.height = `${Math.round(displayW * ratio)}px`;
      });

      if (this.pdfDoc) {
        const gen = this.renderGeneration;
        this._renderSinglePage(this.currentPage, gen);
        if (this.currentPage + 1 <= this.totalPages) this._renderSinglePage(this.currentPage + 1, gen);
        if (this.currentPage - 1 >= 1) this._renderSinglePage(this.currentPage - 1, gen);
      }
    }

    toggleThumbs() {
      this.thumbsOpen = !this.thumbsOpen;
      this.el.thumbs.classList.toggle("is-collapsed", !this.thumbsOpen);
      this.el.thumbsToggleBtn.classList.toggle("is-active", this.thumbsOpen);
    }

    toggleLoupe() {
      this.loupeEnabled = !this.loupeEnabled;
      this.el.loupeToggleBtn.classList.toggle("is-active", this.loupeEnabled);
      if (!this.loupeEnabled) {
        this.el.loupe.classList.remove("is-visible");
      } else {
        this._toast("已开启高清放大镜，移动鼠标细看公式与图表");
      }
    }

    toggleFocusRead() {
      this.focusRead = !this.focusRead;
      this.el.shell.classList.toggle("is-focus-read", this.focusRead);
      this.el.focusToggleBtn.classList.toggle("is-active", this.focusRead);
      // Re-fit page width subtly after transition completes
      setTimeout(() => {
        if (this.pdfDoc && this.zoom === 1.0) {
          this.renderedPages.clear();
          this._renderSinglePage(this.currentPage, this.renderGeneration);
        }
      }, 380);
    }

    _updateLoupe(event) {
      if (!this.loupeEnabled) return;
      const frame = event.target.closest(".reader-page-frame");
      if (!frame) {
        this.el.loupe.classList.remove("is-visible");
        return;
      }

      const canvas = frame.querySelector("canvas");
      const previewImg = frame.querySelector("img.reader-page-preview");
      const source = canvas && canvas.width > 10 ? canvas : previewImg;
      if (!source) return;

      const rect = frame.getBoundingClientRect();
      const relX = (event.clientX - rect.left) / rect.width;
      const relY = (event.clientY - rect.top) / rect.height;
      if (relX < 0 || relX > 1 || relY < 0 || relY > 1) {
        this.el.loupe.classList.remove("is-visible");
        return;
      }

      const loupeSize = 210;
      const zoomFactor = 2.4;
      const loupeCanvas = this.el.loupeCanvas;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      loupeCanvas.width = loupeSize * dpr;
      loupeCanvas.height = loupeSize * dpr;

      const ctx = loupeCanvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, loupeCanvas.width, loupeCanvas.height);

      const srcW = source.naturalWidth || source.width;
      const srcH = source.naturalHeight || source.height;
      const sampleW = srcW / zoomFactor * (loupeSize / rect.width);
      const sampleH = srcH / zoomFactor * (loupeSize / rect.height);
      const sx = relX * srcW - sampleW / 2;
      const sy = relY * srcH - sampleH / 2;

      ctx.drawImage(source, sx, sy, sampleW, sampleH, 0, 0, loupeCanvas.width, loupeCanvas.height);

      this.el.loupe.style.left = `${Math.min(window.innerWidth - loupeSize - 14, Math.max(14, event.clientX - loupeSize / 2))}px`;
      this.el.loupe.style.top = `${Math.min(window.innerHeight - loupeSize - 14, Math.max(14, event.clientY - loupeSize - 18))}px`;
      this.el.loupe.classList.add("is-visible");
    }

    _syncToolbarState() {
      const { el } = this;
      el.pageInput.value = String(this.currentPage);
      el.pageTotal.textContent = `/ ${this.totalPages}`;
      el.zoomReadout.textContent = `${Math.round(this.zoom * 100)}%`;

      el.prevPageBtn.disabled = this.currentPage <= 1;
      el.nextPageBtn.disabled = this.currentPage >= this.totalPages;
      el.sidePrevBtn.disabled = this.currentPage <= 1;
      el.sideNextBtn.disabled = this.currentPage >= this.totalPages;

      el.modeScrollBtn.classList.toggle("is-active", this.viewMode === "scroll");
      el.modeSingleBtn.classList.toggle("is-active", this.viewMode === "single");

      el.thumbs.querySelectorAll(".reader-thumb-item").forEach((item) => {
        item.classList.toggle("is-active", Number(item.dataset.page) === this.currentPage);
      });
    }

    _populateDossier(paper) {
      const { el } = this;
      const esc = ns.WallRenderer.escapeHtml;
      const ownerLower = (this.ownerName || "").toLowerCase();

      el.dossierVenue.innerHTML = `${ns.Icons.getPublisherSvg(paper.publisher, paper.journal)}<span>${esc(paper.journal)} · ${esc(paper.year)}</span>`;
      el.dossierTitle.textContent = paper.title;

      // Authors with highlighted owner & corresponding author marker
      el.dossierAuthors.innerHTML = (paper.authors || [])
        .map((author) => {
          const isCorr = author.includes("*");
          const clean = ns.Data.cleanAuthorName(author);
          const isSelf = ownerLower && clean.toLowerCase().includes(ownerLower);
          const cls = isSelf ? "dossier-author-self" : isCorr ? "dossier-author-corr" : "";
          return `<span class="${cls}">${esc(author)}</span>`;
        })
        .join("");

      el.dossierAffil.textContent = paper.affiliation || "";
      el.dossierAffil.style.display = paper.affiliation ? "" : "none";

      // Metrics cards
      const metrics = [
        { label: "Journal / Venue", value: paper.journal },
        { label: "Volume & Year", value: [paper.volume, paper.year].filter(Boolean).join(" · ") || String(paper.year) },
        { label: "Ranking / Partition", value: paper.partition || "—" },
        { label: "Impact Factor", value: paper.impactFactor ? `IF ${paper.impactFactor}` : paper.pages || "—" },
      ];
      el.dossierMetrics.innerHTML = metrics
        .map(
          (m) => `
          <div class="dossier-metric-card">
            <div class="dossier-metric-label">${esc(m.label)}</div>
            <div class="dossier-metric-value">${esc(m.value)}</div>
          </div>`
        )
        .join("");

      // Primary actions (DOI & PDF download/open)
      const doiUrl = paper.doi ? `https://doi.org/${paper.doi.replace(/^https?:\/\/doi\.org\//i, "")}` : "";
      if (doiUrl) {
        el.doiLinkBtn.href = doiUrl;
        el.doiLinkBtn.style.display = "";
      } else {
        el.doiLinkBtn.style.display = "none";
      }

      if (paper.pdfUrl) {
        el.pdfDownloadBtn.href = paper.pdfUrl;
        el.pdfDownloadBtn.download = `${paper.id || "paper"}.pdf`;
        el.pdfDownloadBtn.style.display = "";
      } else if (paper.hasLocalPdfBlob) {
        el.pdfDownloadBtn.href = "#";
        el.pdfDownloadBtn.style.display = "";
        el.pdfDownloadBtn.onclick = async (e) => {
          e.preventDefault();
          const bytes = await ns.Data.loadPdfBytes(paper.id);
          if (!bytes) return;
          const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
          window.open(url, "_blank", "noopener");
        };
      } else {
        el.pdfDownloadBtn.style.display = "none";
      }

      // Highlights
      if (paper.highlights && paper.highlights.length) {
        el.dossierHighlightsWrap.style.display = "";
        el.dossierHighlights.innerHTML = paper.highlights.map((h) => `<li>${esc(h)}</li>`).join("");
      } else {
        el.dossierHighlightsWrap.style.display = "none";
      }

      // Abstract
      el.dossierAbstract.textContent = paper.abstract || "暂无摘要信息。";

      // Keywords
      if (paper.keywords && paper.keywords.length) {
        el.dossierKeywordsWrap.style.display = "";
        el.dossierKeywords.innerHTML = paper.keywords
          .map((kw) => `<span class="dossier-keyword-pill">${esc(kw)}</span>`)
          .join("");
      } else {
        el.dossierKeywordsWrap.style.display = "none";
      }

      // DOI QR box
      if (doiUrl) {
        el.dossierDoiCard.style.display = "";
        el.dossierDoiQr.innerHTML = ns.Icons.generateQrSvg(doiUrl);
        el.dossierDoiText.textContent = doiUrl;
      } else {
        el.dossierDoiCard.style.display = "none";
      }

      this._renderCitation();
    }

    _renderCitation() {
      if (!this.activePaper) return;
      this.el.citationTabs.forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.citeStyle === this.citationStyle);
      });
      this.el.citationCode.textContent = ns.Data.formatCitation(this.activePaper, this.citationStyle);
    }
  }

  ns.ReaderModal = ReaderModalController;
})(window.PaperWall = window.PaperWall || {});
